"""In-place FK clips baked from articulated, two-bone solves. Blender forward is -Y."""
import bpy
from math import sin, cos, pi, tau, sqrt
from mathutils import Vector as V, Matrix, Quaternion as Q

CLIPS = dict(Idle=96, Walk=30, Enraged=24, Spawn=45, Attack=48, Ability=30,
             Hit=15, Stun=48, Float=60, Death=54, Unarmed=30)
SIDES = ((1, ".L"), (-1, ".R"))
X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))


def ease(t, start=0, end=1):
    x = min(1, max(0, (t-start)/(end-start)))
    return x*x*(3-2*x)


def solve(a, goal, pole, upper, lower):
    axis = goal - a
    d = max(abs(upper-lower)+.001, min(axis.length, upper+lower-.0001))
    axis.normalize()
    bend = (pole - axis*pole.dot(axis)).normalized()
    h = (upper**2 - lower**2 + d*d)/(2*d)
    return a + axis*h + bend*sqrt(max(0, upper**2-h*h)), a + axis*d


def animate(rig):
    scene = bpy.context.scene
    bones = rig.data.bones
    pb = rig.pose.bones
    rig.animation_data_create()
    rest = {b.name:b.matrix_local.copy() for b in bones}
    inv = {n:m.inverted() for n,m in rest.items()}
    for name, duration in CLIPS.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        previous = {}
        for frame in range(duration+1):
            t = frame/duration
            p = tau*t
            seconds = frame/30
            walk = name in ("Walk","Enraged","Unarmed","Attack","Ability")
            stride = 1.26
            phase = seconds/(.8 if name == "Enraged" else 1) * tau if walk else p
            rage = float(name == "Enraged")
            idle = float(name == "Idle")
            floating = float(name == "Float")
            stunned = float(name == "Stun")
            hit = sin(pi*ease(t,0,.34)/2)*(1-ease(t,.34,1)) if name=="Hit" else 0
            rise = 1-ease(t,.06,.91) if name=="Spawn" else 0
            kneel = ease(t,.08,.49) if name=="Death" else 0
            fall = ease(t,.43,.9) if name=="Death" else 0
            attack = name in ("Attack","Ability")
            aim = ease(seconds,.04,.68) if attack else 0
            pull = ease(seconds,.55,.88)*(1-ease(seconds,.88,1)) if attack else 0
            throw = ease(seconds,.87,1.025) if name=="Attack" else 0
            release = ease(seconds,.967,1.16) if name=="Attack" else 0
            empty = 1 if name == "Unarmed" else ease(seconds,1,1.52) if name=="Attack" else 0
            sway = .046*sin(phase) if walk else .018*sin(p)
            lift = -.073 + (.031*sin(phase)**2 if walk else .009*sin(p))
            lift += .20*floating - .517*kneel - .23*rise - .10*stunned - .055*rage
            pose = {}

            def place(key, pos, q):
                pose[key] = Matrix.LocRotScale(pos, q @ rest[key].to_quaternion(), (1,1,1))

            def child(key, q=Q()):
                parent = bones[key].parent.name
                delta = pose[parent] @ inv[parent]
                place(key, delta @ bones[key].head_local, delta.to_quaternion() @ q)

            def limb(side, keys, goal, pole, tipQ):
                first, second, tip = [k+side for k in keys]
                parent = bones[first].parent.name
                a = pose[parent] @ inv[parent] @ bones[first].head_local
                b,c = solve(a, goal, pole, bones[first].length, bones[second].length)
                for k,u,v in ((first,a,b),(second,b,c)):
                    direction = bones[k].tail_local-bones[k].head_local
                    place(k, u, direction.rotation_difference(v-u))
                place(tip,c,tipQ)

            place("Root", V((0,0,-1.77*rise)), Q())
            hips = bones["Hips"].head_local + V((sway,.09*rise-.16*kneel,lift-1.77*rise))
            place("Hips",hips,Q(Z,.095*cos(phase)*walk) @ Q(Y,.05*sin(phase)))
            tilt = .25 + .14*rage + .15*stunned + .30*rise - .23*hit + 1.05*fall + .04*sin(phase)
            child("Spine", Q(X,tilt*.45))
            child("Chest", Q(X,tilt*.55) @ Q(Z,-.18*cos(phase)*walk+.17*aim*(1-empty)-.23*pull+.24*throw*(1-empty)))
            child("Neck",Q(X,-.14+.33*hit+.27*kneel))
            child("Head",Q(Z,.48*sin(p)*idle+.14*stunned*sin(p*2)) @ Q(X,-.09+.29*stunned+.14*fall+.045*sin(phase)))
            child("Jaw",Q(X,-.05-.12*hit-.10*rage-.04*sin(p)))
            child("Kelp",Q(X,.12*sin(phase-.6)-.9*fall) @ Q(Y,.14*cos(phase)))
            child("Fronds",Q(Y,.22*cos(phase-1)) @ Q(X,.16*sin(phase-1.3)))
            child("Sash",Q(X,-.14+.19*sin(phase)) @ Q(Y,-.08))
            for sign, side in SIDES:
                f = (phase/tau + (.5 if sign < 0 else 0)) % 1
                swing = max(0,(f-.5)*2)
                step = stride*(f-.25-ease(swing)) if walk else 0
                ankle = bones["Foot"+side].head_local.copy()
                ankle.y += step + .25*kneel + .13*floating*sin(phase+sign)
                ankle.z += .125*sin(pi*swing)**2 + .12*floating - 1.77*rise
                limb(side,("Thigh","Shin","Foot"),ankle,V((sign*.13,-1,0)),
                     Q(X,.27*sin(tau*swing)+.61*floating-.90*kneel))
                child("Toe"+side,Q(X,-.18*sin(pi*swing)))
                child("Clavicle"+side,Q(Y,sign*(.06+hit*.08-.12*aim)))
            # Keep the unloaded cork net below the shoulder, away from the elbow.
            mount = pose["Clavicle.R"] @ inv["Clavicle.R"] @ bones["Net"].head_local
            place("Net",mount,Q(Y,-.10+.045*sin(phase)) @ Q(X,-.09+.09*sin(phase-.45)))
            child("Floats",Q(X,.16*sin(phase-1)+.26*fall))

            # Rotation about the midpoint between the palms. Pull back then accelerate.
            angle = .17+.05*sin(phase)+aim*(pi/2-.19-.05*sin(phase))
            orientation = Q(Z,-.155*aim) @ Q(X,angle) @ Q(Y,.18*(1-aim))
            center = V((.093+sway,-.435+.026*cos(phase)*walk,1.245+lift+.02*sin(phase)-1.77*rise))
            center += V((.137*aim,-.076*aim+.086*pull-.157*throw,.245*aim+.042*pull))
            if name == "Spawn":
                # Plant the butt as the sailor pulls himself up from the fissure.
                center.z -= .195*ease(t,.66,.86)*(1-ease(t,.86,1))
            axis = orientation @ Z
            flight = max(0,seconds-1) if name=="Attack" else 0
            drop = ease(t,.22,.85) if name=="Death" else 0
            spear = center + V((-.85*flight, -flight*6, -1.4*flight**2))
            spear.z += (.055-spear.z)*drop
            place("Spear",spear, orientation.slerp(Q(Y,1.57),drop))
            child("Barb")
            for sign, side in SIDES:
                contact = center + axis*(sign*.137)
                # Grip closes about the shaft, thumb opposed to the four fingers.
                # Across the knuckles runs parallel to the shaft. Rest palm faces -Z.
                across = -axis
                tangent = orientation @ -Y
                outward = sign*tangent.cross(across)
                hand_q = Matrix((sign*tangent,across,outward)).transposed().to_quaternion()
                wrist = contact - tangent*.093 + outward*.051
                relaxed = hips + V((sign*.31,-.24+sign*.26*cos(phase),-.10+.45*fall))
                if attack and sign<0:
                    relaxed.y -= .34*(1-ease(seconds,1.23,1.58))
                    relaxed.z += .21*(1-ease(seconds,1.23,1.58))
                wrist = wrist.lerp(relaxed,max(empty,drop))
                hand_q = hand_q.slerp((sign*X).rotation_difference(V((0,-.15,-1))),max(empty,drop))
                limb(side,("UpperArm","Forearm","Hand"),wrist,V((sign*.68,.44,-1+.73*aim)),hand_q)
                for digit in ("Thumb","Index","Middle","Ring","Pinky"):
                    curl = 1.34-1.05*max(empty,drop,release)
                    child(digit+side, Q(Y,sign*curl*(.55 if digit=="Thumb" else 1)))
                    child(digit+"Tip"+side,Q(Y,sign*curl*1.05))
                anchor = pose["UpperArm"+side] @ inv["UpperArm"+side] @ bones["Sleeve"+side].head_local
                place("Sleeve"+side,anchor,Q(X,.18*sin(phase+sign)) @ Q(Y,-sign*.12))
            for key, mat in pose.items():
                bone = pb[key]
                parent = bone.parent
                local = inv[key] @ (rest[parent.name] @ pose[parent.name].inverted() @ mat if parent else mat)
                q = local.to_quaternion()
                if key in previous and previous[key].dot(q) < 0:
                    q.negate()
                previous[key] = q
                bone.rotation_quaternion = q
                bone.location = local.translation
                bone.keyframe_insert("rotation_quaternion",frame=frame,group=key)
                if key in ("Root","Hips","Spear"):
                    bone.keyframe_insert("location",frame=frame,group=key)
        rig.animation_data.action = None
    scene.frame_start, scene.frame_end = 0, CLIPS["Idle"]
    rig.animation_data.action = bpy.data.actions["Idle"]
    scene.frame_set(0)
