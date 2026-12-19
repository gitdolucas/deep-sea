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
    grain = new Uint8Array(mask.length);
  const period = 32;
  const fine = noiseField(seed + 754, period);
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
  detail.wrapS = detail.wrapT = T.RepeatWrapping;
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
              1 - ((i - a) ** 2 + (j - b) ** 2) / (radius * radius),
            ) **
              2;
      }
  }
  return { bare, coverage: texture(mask, n), detail, shade };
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
      uniform sampler2D coverage,detail;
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
        vec2 uv=q+vec2(.47,-.61)*p.y;
        vec4 mass=texture2D(detail,uv*.037);
        vec4 rock=texture2D(detail,uv*vec2(.13,.084)+.011*mass.r);
        vec4 grain=texture2D(detail,q*.36);
        vec4 bed=texture2D(detail,vec2(.10*(q.x-q.y),.42*p.y+.023*q.y)+.006*mass.r);
        float route=smoothstep(.03,.91,m.r+.48*(mass.r-.55)+.17*(rock.r-.5));
        float stone=smoothstep(.20,.72,1.54*slope+.46*m.b+.54*mass.r+.23*rock.r-.25
                          +.095*max(p.y,0.))*(1.-route);
        vec2 bump=mix(.14*(grain.gb-.5),.53*(rock.gb-.5)+.37*(mass.gb-.5),stone);
        vec3 normal=normalize(N-vec3(bump.x,0.,bump.y));
        vec3 sun=normalize(vec3(-.72,.74,-.56));
        float diffuse=max(0.,dot(normal,sun));
        float band=sin(75.*p.y+2.4*q.x+3.*mass.r+bed.r*2.);
        float phase=62.*q.y+8.*sin(.85*q.x+.2*q.y)+9.*m.b+2.*mass.r;
        float ripple=sin(phase)*(1.-smoothstep(1.,3.8,fwidth(phase)))*smoothstep(.12,.72,m.b);
        float fleck=smoothstep(.7,.96,grain.a);
        vec3 sand=mix(vec3(.055,.15,.16),vec3(.29,.41,.33),smoothstep(.14,.78,m.b));
        sand=mix(sand,vec3(.51,.57,.42),route*.8);
        sand*=.69+.38*grain.a+.19*mass.r+.085*ripple+.14*fleck;
        vec3 basalt=mix(vec3(.009,.019,.04),vec3(.19,.28,.26),
                      smoothstep(.32,.84,mass.r*.55+rock.r*.45+.14*m.b));
        basalt*=.38+.48*bed.r+.42*rock.r+(.16*band+.48*(bed.r-.5))*slope;
        vec3 albedo=mix(sand,basalt,stone);
        float focus=1.-smoothstep(6.,18.,length(q-center));
        float t=clock*.14;
        vec2 a=q+.19*sin(q.yx*2.2+t)+.13*mass.r;
        float caustic=pow(max(0.,1.-abs(sin(a.x*3.+t)+cos(a.y*3.4-t)+.48*sin(a.y+a.x*4.))),5.);
        float ray=sin(q.x*.8-q.y*.4+m.b+t*.6);
        vec3 col=albedo*(.27+1.12*diffuse)*(.38+.53*focus+.17*ray+.19*caustic)
                  *vec3(.59,1.,1.14)*(.19+.81*mix(m.g,1.,.36*route));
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
