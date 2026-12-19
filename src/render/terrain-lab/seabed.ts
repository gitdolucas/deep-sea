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
  const fine = noiseField(seed + 754);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * size + (w - 1 - size) / 2,
        z = ((j + 0.5) / n) * size + (h - 1 - size) / 2;
      const k = (i + j * n) * 4,
        y = height(x, z);
      const relief = Math.max(
        0,
        height(x - 0.32, z - 0.32) - y,
        height(x - 0.7, z - 0.8) - y - 0.2,
        0.48 * (height(x + 0.32, z + 0.32) - y),
      );
      mask[k] =
        255 *
        (1 -
          T.MathUtils.smoothstep(
            distance(x, z) + 0.09 * (noise(x * 3, z * 3) - 0.5),
            0.14,
            0.65,
          ));
      mask[k + 1] = 255 * Math.exp(-relief * 1.7);
      mask[k + 2] = 255 * noise(x * 0.44, z * 0.44);
      mask[k + 3] =
        255 *
        (1 -
          T.MathUtils.smoothstep(
            edge(x, z) + noise(x * 0.5, z * 0.5) * 1.7,
            -0.7,
            5,
          ));
      const u = i * 0.5,
        v = j * 0.5;
      grain[k] =
        255 *
        (fine(u, v) * 0.52 +
          fine(u * 2, v * 2) * 0.3 +
          fine(u * 4, v * 4) * 0.18);
      grain[k + 1] = 255 * fine(u * 2, v * 2);
      grain[k + 2] = 255 * fine(u, v);
      grain[k + 3] = 255;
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

export function seabed(field: Field, maps: ReturnType<typeof makeMaps>) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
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
      void main(){
        p=position; norm=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D coverage,detail;
      uniform vec2 center,halfSize;
      uniform float clock;
      uniform bool grid;
      varying vec3 p,norm;
      void main(){
        vec2 q=p.xz;
        vec4 m=texture2D(coverage,(q-center)/36.+.5);
        vec2 uv=q+vec2(.43,.73)*p.y;
        vec3 rock=texture2D(detail,uv*.012).rgb;
        vec3 grit=texture2D(detail,uv*.105).rgb;
        float strata=texture2D(detail,uv*vec2(.002,.006)+rock.r*.0008).r;
        float route=smoothstep(.0,1.,m.r+.63*(rock.r-.5)+.42*(strata-.5));
        vec3 N=normalize(norm);
        float wall=1.-abs(N.y);
        float stone=smoothstep(.24,.76, .85*wall+.42*strata+.52*rock.r+.34*m.b-.20+max(p.y,0.)*.07);
        float ripple=sin(28.*q.y+2.*sin(q.x*3.+q.y)+strata*4.);
        vec3 sand=mix(vec3(.048,.158,.17),vec3(.24,.39,.35),strata);
        vec3 shale=mix(vec3(.009,.026,.052),vec3(.07,.135,.155),rock.b);
        vec3 albedo=mix(sand,shale,stone);
        albedo=mix(albedo,vec3(.47,.59,.42),route*.83);
        albedo*=.48+.46*rock.r+.53*grit.g+.065*ripple*(1.-stone);
        float light=dot(N,normalize(vec3(-.5,.84,-.48)));
        float focus=1.-smoothstep(4.,17.,length(q-center));
        float t=clock*.19;
        vec2 a=q+strata*.44+.19*sin(q.yx*2.2+t);
        float caustic=pow(max(0.,1.-abs(sin(a.x*2.+t)+cos(a.y*2.4-t)+.48*sin(a.y+a.x*3.))),5.);
        float ray=sin(q.x*.8-q.y*.4+strata+t*.6);
        vec3 col=albedo*(.35+.73*max(0.,light))*(.33+.54*focus+.16*ray+.37*caustic)
                  *vec3(.53,.96,1.14)*(.16+.84*m.g);
        float shaft=exp(-pow(abs(q.x-.32*q.y-5.+strata)*.31,2.));
        col+=vec3(.012,.079,.077)*shaft*(.4+.6*strata);
        col+=vec3(.002,.014,.032)*(1.-route);
        col=mix(vec3(.002,.014,.036),col,m.a);
        if(grid && all(lessThanEqual(abs(q-center),halfSize)) && wall<.5){
          vec2 cell=abs(fract(q+.5)-.5);
          vec2 g=(.5-cell)/max(fwidth(q),vec2(.001));
          col=mix(col,vec3(.32,.98,.89),.64*(1.-smoothstep(.1,1.3,min(g.x,g.y))));
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
}
