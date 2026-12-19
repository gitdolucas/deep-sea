import * as T from "three";
import { noiseField, type Field } from "./surface.js";

function texture(data: Uint8Array, n: number) {
  const tex = new T.DataTexture(data, n, n);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}

// Bake terrain coverage and contact shadows once. Surface detail tiles independently.
export function makeMaps(field: Field, seed: number) {
  const n = 512,
    size = 36,
    { w, h, distance, noise, height, edge } = field;
  const mask = new Uint8Array(n * n * 4),
    grain = new Uint8Array(mask.length),
    strata = new Uint8Array(mask.length);
  const period = 32;
  const fine = noiseField(seed + 754, period);
  const waves = noiseField(seed + 756, period / 4);
  const sediment = noiseField(seed + 757, period / 2);
  const poresNoise = noiseField(seed + 755);

  // One height sample per texel. Reuse this field for cast shadows and ambient
  // occlusion; bake geological detail separately so it stays sharp at zoom.
  const elevation = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * size + (w - 1) / 2,
        z = ((j + 0.5) / n - 0.5) * size + (h - 1) / 2;
      const k = (i + j * n) * 4;

      // Curve the visible sand bed inside the existing channel footprint.
      const d = edge(x, z) > 0.6 ? Infinity : distance(x, z);
      elevation[k / 4] = height(x, z, d);
      const drift = noise(x * 0.92, z * 0.92) - 0.5;
      const meander =
        d < 0.6
          ? distance(
              x + 0.33 * drift,
              z + 0.33 * (noise(z * 0.81, x * 0.81) - 0.5),
            )
          : d;
      const margin = meander + 0.08 * (noise(x * 4.8, z * 4.8) - 0.5);
      const banks = 1 - T.MathUtils.smoothstep(d, 0.34, 0.5);
      mask[k] = 255 * banks * (1 - T.MathUtils.smoothstep(margin, 0.045, 0.51));
      mask[k + 2] = 255 * noise(x * 0.44, z * 0.44);
      mask[k + 3] =
        255 *
        (1 -
          T.MathUtils.smoothstep(
            edge(x, z) + noise(x * 0.5, z * 0.5) * 1.7,
            -0.4,
            6,
          ));
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const t = i + j * n,
        y = elevation[t]!;
      const sample = (dx: number, dz: number) =>
        elevation[
          T.MathUtils.clamp(i + dx, 0, n - 1) +
            n * T.MathUtils.clamp(j + dz, 0, n - 1)
        ]! - y;
      const relief = Math.max(
        0,
        sample(-3, -2),
        sample(-8, -6) - 0.17,
        sample(-16, -12) - 0.54,
        0.48 * sample(4, 4),
        0.34 * sample(3, -4),
        0.34 * sample(-3, 4),
      );
      mask[t * 4 + 1] = 255 * Math.exp(-relief * 1.88);
    }
  // A periodic fracture field with warped Voronoi borders, porous aggregate
  // and a pair of finite differences for lighting cracks without extra passes.
  const relief = new Float32Array(n * n);
  const sites = Float32Array.from({ length: period * period }, (_, i) =>
    fine((i % period) * 7, Math.floor(i / period) * 7),
  );
  const site = (x: number, z: number) => sites[(x & 31) + period * (z & 31)]!;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = (i * period) / n,
        v = (j * period) / n;
      const x = u + 0.48 * fine(u * 2, v * 2) + 0.14 * fine(u * 8, v * 8);
      const z = v + 0.48 * fine(v * 2, u * 2) + 0.14 * fine(v * 8, u * 8);
      let first = 9,
        second = 9;
      for (let y = Math.floor(z) - 1; y <= Math.floor(z) + 1; y++)
        for (let a = Math.floor(x) - 1; a <= Math.floor(x) + 1; a++) {
          const d =
            (a + 0.12 + 0.76 * site(a, y) - x) ** 2 +
            (y + 0.12 + 0.76 * site(y + 3, a) - z) ** 2;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      const seam = T.MathUtils.smoothstep(
        Math.sqrt(second) - Math.sqrt(first),
        0,
        0.23,
      );
      const coarse = fine(u, v),
        pores = poresNoise(u * 16, v * 16);
      const t = i + j * n;
      relief[t] =
        0.32 * seam + 0.32 * coarse + 0.2 * fine(u * 4, v * 4) + 0.16 * pores;
      grain[4 * t] = 255 * relief[t];
      grain[4 * t + 3] = 255 * pores;

      // Four independent, seamless materials in a single mip chain. The warp
      // repeats on the same 32-site period, including the oblique wave fronts.
      const phase =
        Math.PI * (v + u / 4 + 1.5 * waves(u / 4, v / 4) + 0.22 * coarse);
      const blade = fine(8 * u + 3 * v + 1.6 * coarse, v * 2);
      const cup = Math.sqrt(first);
      strata[4 * t] = 127 + 90 * Math.sin(phase) + 28 * Math.sin(phase * 2);
      strata[4 * t + 1] =
        255 * (0.66 * blade + 0.34 * fine(5 * u - 2 * v, v + coarse));
      strata[4 * t + 2] =
        255 * (0.55 * Math.exp(-110 * (cup - 0.27) ** 2) + 0.45 * seam);
      strata[4 * t + 3] =
        255 * (0.6 * sediment(u / 2, v / 2) + 0.28 * coarse + 0.12 * pores);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const t = i + j * n;
      grain[t * 4 + 1] = T.MathUtils.clamp(
        128 +
          300 *
            (relief[((i + 1) % n) + j * n] - relief[((i + n - 1) % n) + j * n]),
        0,
        255,
      );
      grain[t * 4 + 2] = T.MathUtils.clamp(
        128 +
          300 *
            (relief[i + ((j + 1) % n) * n] - relief[i + ((j + n - 1) % n) * n]),
        0,
        255,
      );
    }
  const bare = texture(mask.slice(), n);
  const detail = texture(grain, n);
  const materials = texture(strata, n);
  materials.wrapS = materials.wrapT = T.RepeatWrapping;
  detail.wrapS = detail.wrapT = T.RepeatWrapping;
  // Keep encrusting algae separate from route coverage and lighting so the
  // lab can turn off the habitat without changing the underlying materials.
  const growth = new Uint8Array(n * n);
  const algae = new T.DataTexture(growth, n, n, T.RedFormat);
  algae.magFilter = T.LinearFilter;
  algae.minFilter = T.LinearMipmapLinearFilter;
  algae.generateMipmaps = algae.needsUpdate = true;
  function encrust(x: number, z: number, r: number) {
    const u = ((x - (w - 1) / 2) / size + 0.5) * n - 0.5;
    const v = ((z - (h - 1) / 2) / size + 0.5) * n - 0.5;
    const radius = (r * n) / size;
    for (
      let j = Math.max(0, Math.floor(v - radius));
      j < Math.min(n, v + radius);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(u - radius));
        i < Math.min(n, u + radius);
        i++
      ) {
        const falloff = 1 - ((i - u) ** 2 + (j - v) ** 2) / (radius * radius);
        const k = i + j * n;
        growth[k] = Math.max(growth[k], 255 * falloff);
      }
  }
  // Multiply the light mask at the footprint of each stone.
  function shade(x: number, z: number, r: number) {
    const a = ((x - (w - 1) / 2 + r * 0.26) / size + 0.5) * n,
      b = ((z - (h - 1) / 2 + r * 0.34) / size + 0.5) * n;
    const radius = ((r * n) / size) * 1.65;
    for (
      let j = Math.max(0, Math.floor(b - radius));
      j < Math.min(n, b + radius);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(a - radius));
        i < Math.min(n, a + radius);
        i++
      ) {
        const k = (j * n + i) * 4 + 1;
        mask[k] *=
          1 -
          0.8 *
            Math.max(
              0,
              1 - ((i + 0.5 - a) ** 2 + (j + 0.5 - b) ** 2) / (radius * radius),
            ) **
              2;
      }
  }
  return {
    bare,
    coverage: texture(mask, n),
    detail,
    materials,
    shade,
    algae,
    encrust,
  };
}

export function seabed(
  field: Field,
  maps: ReturnType<typeof makeMaps>,
  seismic = false,
) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: seismic ? { SEISMIC: 1 } : {},
    uniforms: {
      coverage: { value: maps.coverage },
      detail: { value: maps.detail },
      materials: { value: maps.materials },
      algae: { value: maps.algae },
      habitatOn: { value: true },
      center: { value: new T.Vector2((field.w - 1) / 2, (field.h - 1) / 2) },
      halfSize: { value: new T.Vector2(field.w / 2, field.h / 2) },
      clock: { value: 0 },
      grid: { value: false },
    },
    vertexShader: `
      varying vec3 p, norm;
      #ifdef SEISMIC
      attribute float wake;
      varying float tremor;
      #endif
      void main(){
        #ifdef SEISMIC
        tremor=wake;
        #endif
        p=position; norm=normal / vec3(1.,1.,modelMatrix[2][2]);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D coverage,detail,materials,algae;
      uniform bool habitatOn;
      uniform vec2 center,halfSize;
      uniform float clock;
      uniform bool grid;
      varying vec3 p,norm;
      #ifdef SEISMIC
      varying float tremor;
      #endif
      void main(){
        vec2 q=p.xz;
        vec4 m=texture2D(coverage,(q-center)/36.+.5);
        vec3 N=normalize(norm);
        float slope=1.-max(0.,N.y);
        // Project the rock along all three axes to keep fractures on steep walls.
        vec3 weights=N*N;
        weights*=weights;
        weights/=dot(weights,vec3(1.));
        vec4 mass=texture2D(detail,q*.037);
        vec3 uv=p*vec3(.107,.17,.107)+.026*mass.r;
        vec4 top=texture2D(detail,uv.xz);
        vec4 west=texture2D(detail,uv.zy);
        vec4 south=texture2D(detail,uv.xy);
        vec4 rock=top*weights.y+west*weights.x+south*weights.z;
        // Express the slope of each projected height map in world axes.
        vec3 facets=vec3(top.g-.5,0.,top.b-.5)*weights.y
                  +vec3(0.,west.b-.5,west.g-.5)*weights.x
                  +vec3(south.g-.5,south.b-.5,0.)*weights.z;
        vec3 chipUV=uv*4.83+.054*rock.r;
        vec4 chips=texture2D(detail,chipUV.xz)*weights.y
                  +texture2D(detail,chipUV.zy)*weights.x
                  +texture2D(detail,chipUV.xy)*weights.z;
        float cracks=smoothstep(.26,.54,rock.r+.28*(chips.r-.5));
        vec4 grain=texture2D(detail,q*.52);
        vec4 bed=texture2D(detail,vec2(.10*(q.x-q.y),.42*p.y+.023*q.y)+.006*mass.r);
        vec4 mat=texture2D(materials,q*.33+.025*mass.r);
        float crests=mix(.5,mat.r,smoothstep(.2,.74,mat.a)*(1.-.56*m.r));
        float cups=texture2D(materials,uv.xz*3.).b*weights.y
                  +texture2D(materials,uv.zy*3.).b*weights.x
                  +texture2D(materials,uv.xy*3.).b*weights.z;

        // Broad sediment patches break up the angle bands. Hold a pale lane
        // through every habitat, including steep sections of the north ramp.
        float route=smoothstep(.035,.86,m.r+.26*(mass.r-.55)+.14*(rock.r-.5));
        float drift=.27*(mat.a-.5)+.17*(mass.r-.55)+.08*(grain.r-.5);
        float incline=slope+drift;
        float stone=smoothstep(.075,.33,incline+.12*(m.b-.5));
        float meadow=smoothstep(.43,.69,m.b+drift*1.9+.16*(mat.g-.5))
                    *(1.-smoothstep(.05,.22,incline));
        float reef=smoothstep(.09,.26,incline)*(1.-smoothstep(.38,.64,incline))
                  *smoothstep(.27,.61,mat.a+.45*(m.b-.5));

        float fleck=smoothstep(.7,.96,grain.a);
        vec3 sand=mix(vec3(.115,.22,.22),vec3(.36,.415,.31),mat.a);
        sand=mix(sand,vec3(.60,.61,.44),route*.88);
        sand*=.57+.28*grain.a+.17*mass.r+.37*crests+.16*fleck;
        vec3 grass=mix(vec3(.006,.047,.056),vec3(.14,.30,.116),
                      smoothstep(.12,.87,mat.g*.7+mat.a*.3));
        grass*=.45+.76*grain.r+.33*mat.g;
        float band=sin(46.*p.y+2.4*q.x+5.*mass.r+bed.r*3.);
        float scaleBand=1.-smoothstep(.025,.09,length(fwidth(p)));
        vec3 basalt=mix(vec3(.008,.018,.042),vec3(.165,.25,.25),
                      smoothstep(.3,.85,mass.r*.42+rock.r*.58));
        basalt*=.29+.48*bed.r+.52*rock.r+(.08*band+.48*(bed.r-.5))*slope;
        basalt*=.43+.87*chips.r+.34*chips.a;
        basalt*=.36+.87*cracks;
        // Patches of pink crustose coralline algae hug exposed rock.
        float lime=smoothstep(.49,.78,rock.r*.38+mass.r*.38+chips.r*.24+.02*band)
                   *smoothstep(.22,.72,slope);
        basalt=mix(basalt,vec3(.33,.066,.122)*(.48+.76*cups+.34*chips.a),lime*.83);
        vec3 crust=mix(vec3(.066,.025,.061),vec3(.49,.168,.104),cups);
        crust*=(.22+.94*rock.r+.47*chips.a)*(.56+.58*cracks);
        vec3 albedo=mix(mix(sand,grass,meadow),basalt,stone);
        albedo=mix(mix(albedo,crust,reef*.88),sand,route);
        float bedMask=texture2D(algae,(q-center)/36.+.5).r;
        float colony=habitatOn?smoothstep(.04,.58,bedMask+.81*(chips.r-.63)+.27*(grain.a-.55))*(1.-route):0.;
        colony*=smoothstep(.0,.12,bedMask);
        vec3 limestone=mix(vec3(.023,.042,.061),vec3(.29,.098,.128),
                      smoothstep(.38,.77,grain.r*.71+.29*chips.r));
        albedo=mix(albedo,limestone*(.34+.87*cups+.49*chips.a),colony);
        vec3 sediment=vec3(grain.g-.5,0.,grain.b-.5)*(.13+.27*meadow);
        vec3 rockSlope=facets*1.35+vec3(chips.g-.5, chips.b-.5, chips.g-.5)*.56;
        rockSlope.y+=.12*band*scaleBand;
        rockSlope-=N*dot(N,rockSlope);
        vec3 normal=normalize(N-mix(sediment,rockSlope,max(stone,colony)*(1.-route)));
        vec3 sun=normalize(vec3(-.72,.74,-.56));
        float diffuse=max(0.,dot(normal,sun));
        // A cool fill reveals broken edges on the shaded side of the terrace.
        diffuse+=stone*(1.-route)*.54*max(0.,dot(normal,normalize(vec3(.42,.81,.76))));
        float focus=1.-smoothstep(6.,18.,length(q-center));
        float t=clock*.14;
        vec2 a=q+.19*sin(q.yx*2.2+t)+.13*mass.r;
        float caustic=pow(max(0.,1.-abs(sin(a.x*3.+t)+cos(a.y*3.4-t)+.48*sin(a.y+a.x*4.))),5.);
        float ray=sin(q.x*.8-q.y*.4+m.b+t*.6);
        vec3 col=albedo*(.27+1.12*diffuse)*(.38+.53*focus+.17*ray+.19*caustic)
                  *vec3(.59,1.,1.14)*(.19+.81*mix(m.g,1.,.36*route+.19*stone));
        float shaft=exp(-pow(abs(q.x-.32*q.y-5.+m.b)*.31,2.));
        col+=vec3(.011,.062,.071)*shaft*(.4+.6*mass.r);
        col+=vec3(.001,.011,.024)*(1.-route);
        col=mix(vec3(.002,.014,.036),col,m.a);
        #ifdef SEISMIC
        // Expose amber mineral flecks on the lifted crest, darken the trough.
        float pulse=max(0.,tremor);
        col*=1.+min(0.,tremor)*1.4;
        col+=vec3(1.,.39,.065)*pulse*pulse*(.24+.65*grain.a+.7*fleck);
        #endif
        if(grid && all(lessThanEqual(abs(q-center),halfSize)) && slope<.94){
          vec2 cell=abs(fract(q+.5)-.5);
          vec2 g=(.5-cell)/max(fwidth(q),vec2(.001));
          col=mix(col,vec3(.32,.98,.89),.64*(1.-smoothstep(.1,1.3,min(g.x,g.y))));
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
}
