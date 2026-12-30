import * as THREE from 'three';
import { GLSL_NOISE, SEA } from './kit';
import { Weather } from './mood';

/**
 * The far distance is an ink painting. The slow part (ridges, brush texture and
 * paper fibres) is painted once into a texture; colour, sun, mist and light
 * shafts are added live.
 */
const QUAD = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const PAINT = /* glsl */ `
varying vec2 vUv; ${GLSL_NOISE}
float ridge(float x, float seed, float rough){
  float h = 0., a = .5; float f = 1.;
  for(int i = 0; i < 6; i++){ float n = noise2(vec2(x * f + seed, seed * 3.1)); n = 1. - abs(n * 2. - 1.); h += a * n * n; a *= rough; f *= 2.07; }
  return h;
}
float wash(vec2 p, float h, float fade, float seed){
  float below = h - p.y;
  float edge = smoothstep(-.004, .012, below + (noise2(p * vec2(90., 60.) + seed) - .5) * .014);
  float body = exp(-max(below, 0.) * fade);
  float cun = noise2(vec2(p.x * 70. + p.y * 26., p.y * 9. + seed)) * .5 + noise2(vec2(p.x * 160. - p.y * 40., p.y * 16.)) * .5;
  float pool = fbm2(p * 5. + seed);
  return clamp(edge * body * (.7 + .55 * smoothstep(.3, .75, cun)) * (.75 + .7 * pool), 0., 1.);
}
void main(){
  vec2 p = vec2(vUv.x * 2.4, vUv.y);
  float far = wash(p, .3 + .46 * ridge(p.x * 1.7, 3.7, .5), 6.5, 1.);
  float mid = wash(p, .1 + .55 * ridge(p.x * 2.3, 11.2, .52), 6., 5.);
  float near = wash(p, .0 + .5 * ridge(p.x * 3.1, 23.9, .54), 4.5, 9.);
  vec2 q = vUv * vec2(1700., 850.);
  float fibre = noise2(q * vec2(.05, 1.1)) * noise2(q * vec2(.9, .06) + 7.) + .35 * noise2(q * .9);
  gl_FragColor = vec4(far, mid, near, fibre);
}`;

const SKY = /* glsl */ `
varying vec2 vUv; ${GLSL_NOISE}
uniform sampler2D uInk; uniform float uTime, uStars, uAspect, uShade; uniform vec2 uSun, uShift; uniform float uSunSize;
uniform vec3 uHigh, uMid, uDeep, uInkColor, uSunColor, uHalo;
void main(){
  vec2 uv = vUv;
  float y = uv.y;
  vec3 c = mix(uDeep, uMid, smoothstep(.02, .5, y)); c = mix(c, uHigh, smoothstep(.42, .98, y));
  // Uneven dye, like watercolour on wet paper.
  float dye = fbm2(uv * vec2(3. * uAspect, 3.) + vec2(uTime * .008, 0.));
  c *= .86 + .28 * dye;
  // Sun or moon: a stamped disc with a bleeding edge.
  vec2 d = (uv - uSun) * vec2(uAspect, 1.);
  float ang = atan(d.y, d.x);
  float r = length(d) / uSunSize + (noise2(vec2(ang * 3., uTime * .15)) - .5) * .045;
  c = mix(c, uHalo, exp(-r * r * .33) * .62);
  float disc = 1. - smoothstep(.97, 1.03, r);
  float bands = smoothstep(.0, .06, abs(fract((d.y / uSunSize + 1.) * 3.6 + .18 * sin(d.x * 24. + uTime * .5)) - .5) - .07 * smoothstep(.45, -1., d.y / uSunSize));
  c = mix(c, uSunColor * (.93 + .14 * dye), disc * mix(1., bands, smoothstep(.3, -.6, d.y / uSunSize)) * .94);
  // Star-like plankton at night.
  if(uStars > .01){ vec2 g = uv * vec2(70. * uAspect, 70.); vec2 id = floor(g); float h = hash21(id); vec2 f = fract(g) - .5 - (vec2(hash21(id + 3.), hash21(id + 9.)) - .5) * .7;
    c += uHalo * uStars * step(.9, h) * (1. - smoothstep(.02, .09, length(f))) * (.4 + .6 * sin(uTime * (1. + h * 2.) + h * 90.)); }
  // Three ranges of ink mountains with mist between them.
  float a = texture2D(uInk, vec2(uv.x * .5 + .02 + uShift.x * .2, uv.y * .98 + uShift.y * .2)).r;
  float b = texture2D(uInk, vec2(uv.x * .5 + .4 + uShift.x * .45, uv.y * 1.04 + uShift.y * .45)).g;
  float e = texture2D(uInk, vec2(uv.x * .5 + .1 + uShift.x * .8, uv.y * 1.12 + uShift.y * .8)).b;
  float mist = fbm2(vec2(uv.x * 2.6 - uTime * .018, uv.y * 6. + uTime * .006));
  c = mix(c, mix(uInkColor, uMid, .5), clamp(a * .85, 0., 1.));
  c = mix(c, uHigh, smoothstep(.45, .85, mist) * .22 * smoothstep(.75, .3, y));
  c = mix(c, mix(uInkColor, uMid, .24), clamp(b * .95, 0., 1.));
  c = mix(c, mix(uMid, uHigh, .35), smoothstep(.4, .8, fbm2(vec2(uv.x * 2. + uTime * .022, uv.y * 7.))) * .3 * smoothstep(.5, .1, y));
  c = mix(c, uInkColor, clamp(e, 0., 1.));
  // Shafts of light from the surface.
  vec2 o = vec2(uSun.x, 1.35); vec2 v = (uv - o) * vec2(uAspect, 1.); float an = atan(v.x, -v.y);
  float ray = noise2(vec2(an * 15., uTime * .12)) * .6 + noise2(vec2(an * 34. + 4., uTime * .2)) * .4;
  c += uHalo * smoothstep(.52, .95, ray) * smoothstep(1.7, .2, length(v)) * .34;
  float paper = texture2D(uInk, vUv * vec2(1., 1.) * 1.7).a;
  c *= .93 + .16 * paper;
  c = mix(c, c * c * vec3(.55, .5, .62), uShade);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;

export class Backdrop {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private ink: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ink = new THREE.WebGLRenderTarget(2048, 1024, { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    this.paint(renderer);

    const v = (x = 0, y = 0): { value: THREE.Vector2 } => ({ value: new THREE.Vector2(x, y) });
    const c = (): { value: THREE.Color } => ({ value: new THREE.Color() });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, .99999, 1.); }',
      fragmentShader: SKY, depthWrite: false, toneMapped: false,
      uniforms: {
        uInk: { value: this.ink.texture }, uNoise: SEA.uNoise, uTime: SEA.uTime, uStars: { value: 0 }, uAspect: { value: 1.6 }, uShade: { value: 0 }, uSun: v(0.3, 0.62), uShift: v(), uSunSize: { value: 0.17 },
        uHigh: c(), uMid: c(), uDeep: c(), uInkColor: c(), uSunColor: c(), uHalo: c(),
      },
    }));
    this.mesh.frustumCulled = false;
    // After everything solid, so only the pixels still open are painted.
    this.mesh.renderOrder = 100;
  }

  /** Paint the mountains once. Needed again when the browser has thrown the picture away. */
  paint(renderer: THREE.WebGLRenderer): void {
    const paint = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uNoise: SEA.uNoise }, vertexShader: QUAD, fragmentShader: PAINT, blending: THREE.NoBlending, depthTest: false }));
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.ink);
    renderer.render(paint, new THREE.Camera());
    renderer.setRenderTarget(before);
    paint.geometry.dispose();
    paint.material.dispose();
  }

  update(w: Weather, day: number, aspect: number, shiftX: number, shiftY: number): void {
    const u = this.mesh.material.uniforms;
    u['uHigh'].value.copy(w.color.high);
    u['uMid'].value.copy(w.color.mid);
    u['uDeep'].value.copy(w.color.deep);
    u['uInkColor'].value.copy(w.color.ink);
    u['uSunColor'].value.copy(w.color.sun);
    u['uHalo'].value.copy(w.color.halo);
    u['uStars'].value = w.value.stars;
    u['uAspect'].value = aspect;
    u['uShift'].value.set(shiftX, shiftY);
    // The sun crosses the sky in four minutes; then the moon takes over.
    const night = day > 3.84;
    const t = night ? 0.16 + (day - 3.84) * 0.3 : day / 4;
    u['uSun'].value.set(0.14 + 0.72 * t, (night ? 0.5 : 0.44) + 0.32 * Math.sin(Math.PI * Math.min(1, t * (night ? 1.4 : 1))) - (night ? 0 : Math.max(0, day - 3.5) * 1.3));
    if (night) u['uSun'].value.y = Math.min(0.72, 0.1 + (day - 3.84) * 1.7);
    u['uSunSize'].value = (night ? 0.13 : 0.185) * Math.min(1, 0.55 + aspect * 0.35);
  }

  set shade(v: number) { this.mesh.material.uniforms['uShade'].value = v; }
  dispose(): void { this.ink.dispose(); }
}
