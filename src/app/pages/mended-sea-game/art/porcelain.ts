import * as THREE from 'three';
import { GLSL_CAUSTIC, GLSL_NOISE, SEA } from './kit';

/**
 * Living porcelain.
 *
 * One shader does the whole life of a pot: it swims (the body bends), it cracks
 * along the borders of its shards, and it heals when gold runs into the same
 * cracks. The shards it falls into when it breaks (see `shatter`) use the same
 * borders, so the cracks you saw are the pieces you get.
 */
export const CELLS = 14;

export interface PorcelainUniforms {
  uSeeds: { value: THREE.Vector3[] };
  uSize: { value: number };
  /** Thickness of cracks and seams, in object units. */
  uGauge: { value: number };
  /** The eyes: x, y, z of one (the other is its mirror image) and how much room cracks leave around it. 0 for none. */
  uEye: { value: THREE.Vector4 };
  /** The lips: x, y and radius (0 for none), and 1 for a fish that is a ball. Then how far the mouth is open. */
  uMouth: { value: THREE.Vector4 };
  uGape: { value: number };
  /** Swimming: phase of the stroke, strength, sideways bend while turning, fin flutter, puffed-up amount. */
  uPhase: { value: number };
  uAmp: { value: number };
  uTurn: { value: number };
  uFin: { value: number };
  uPuff: { value: number };
  /** How cracked it is, 0 to 1. */
  uCrack: { value: number };
  /** Finished gold seams, 0 to 3, and how far the newest one has filled. */
  uSeams: { value: number };
  uFill: { value: number };
  /** Fresh gold still glows. */
  uGlow: { value: number };
  uFlash: { value: number };
  /** Used while a koi turns into light. */
  uAscend: { value: number };
  /** Dragon only: the curve the body follows. */
  uPath: { value: THREE.Vector3[] };
  uScale: { value: number };
}

const HEAD_VERTEX = /* glsl */ `
attribute vec4 aRig;
uniform float uPhase, uAmp, uTurn, uFin, uPuff, uSize, uGape; uniform vec4 uMouth, uEye;
varying vec3 vObj; varying vec4 vRig; varying vec3 vWorld; varying mat3 vTurn;
#ifdef SERPENT
uniform vec3 uPath[SERPENT]; uniform float uScale;
void serpent(float s, out vec3 c, out vec3 t){
  float f = clamp(s, 0., 1.) * float(SERPENT - 1); int i = int(min(floor(f), float(SERPENT - 2))); float u = f - float(i);
  vec3 a = uPath[max(i - 1, 0)], b = uPath[i], d = uPath[i + 1], e = uPath[min(i + 2, SERPENT - 1)];
  c = .5 * (2.*b + (d - a)*u + (2.*a - 5.*b + 4.*d - e)*u*u + (3.*b - a - 3.*d + e)*u*u*u);
  t = normalize(.5 * ((d - a) + 2.*(2.*a - 5.*b + 4.*d - e)*u + 3.*(3.*b - a - 3.*d + e)*u*u));
}
#endif
`;

const SWIM_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
float swimS = aRig.x;
float swimAng = uPhase - swimS * 3.4;
float swimA = uAmp * (.12 + swimS * swimS);
float swimDz = swimA * sin(swimAng) + uTurn * swimS * swimS;
#ifdef SERPENT
vec3 spineC, spineT; serpent(swimS, spineC, spineT);
// Keep the back up when it turns round: the body rolls over like a ribbon.
vec3 spineF = -spineT; vec3 spineN0 = normalize(cross(vec3(0., 0., 1.), spineF)); vec3 spineB0 = cross(spineF, spineN0);
float roll = (1. - clamp(spineF.x * 1.5, -1., 1.)) * 1.5708;
vec3 spineN = spineN0 * cos(roll) + spineB0 * sin(roll); vec3 spineB = cross(spineF, spineN);
objectNormal = normalize(-spineT * objectNormal.x + spineN * objectNormal.y + spineB * objectNormal.z);
#else
float swimSlope = (uAmp * (2. * swimS * sin(swimAng) - (.12 + swimS * swimS) * 3.4 * cos(swimAng)) + 2. * uTurn * swimS) / uSize;
objectNormal.x += swimSlope * objectNormal.z;
objectNormal = normalize(objectNormal);
#endif
`;

const SWIM_VERTEX = /* glsl */ `
vec3 transformed = position;
vObj = position; vRig = aRig;
#ifdef SERPENT
vObj.x -= swimS * uSize;
float flap = aRig.y * uFin * sin(uTimeV * 3.2 - aRig.z - swimS * 14.);
transformed = spineC + (spineN * position.y + spineB * (position.z + flap) + spineF * position.x) * uScale;
#else
// Puffing up blows up the body. Lips and eyes ride along on it, but keep their own size.
vec3 fromLips = position - vec3(uMouth.xy, 0.);
float lip = 1. - smoothstep(uMouth.z * 1.45, uMouth.z * 3.4, length(fromLips));
vec3 socket = vec3(uEye.xy, position.z < 0. ? -uEye.z : uEye.z);
float eye = 1. - smoothstep(uEye.w * .85, uEye.w * 1.3, length(position - socket));
vec3 swell = mix(normal, vec3(1., 0., 0.), lip);
if(uEye.w > 0.) swell = mix(swell, normalize(socket), eye);
// A ball grows evenly from its middle, and takes its spines and fins along.
transformed += mix(swell * (1. - aRig.w), normalize(position), uMouth.w) * uPuff * .22;
// Opening the mouth widens the lips and pushes them forward.
transformed += lip * uGape * vec3(uMouth.z * .55, fromLips.yz * 1.25);
transformed.z += swimDz;
transformed.z += aRig.y * uFin * sin(uPhase * .9 - aRig.z);
transformed.y += aRig.y * uFin * .35 * cos(uPhase * .7 - aRig.z * 1.3);
#endif
vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
vTurn = normalMatrix;
#ifdef SERPENT
vTurn = normalMatrix * mat3(-spineT, spineN, spineB);
#endif
`;

const HEAD_FRAGMENT = /* glsl */ `
uniform vec3 uSeeds[CELLS];
uniform float uCrack, uSeams, uFill, uGlow, uFlash, uAscend, uSize, uGauge, uTime, uCaustic, uBack;
uniform vec4 uEye;
uniform float uGape; uniform vec4 uMouth;
uniform vec3 uCausticColor, uRim;
varying vec3 vObj; varying vec4 vRig; varying vec3 vWorld; varying mat3 vTurn;
float gGold, gCrack, gEdge, gHot, gMouth; vec3 gAcross;
${GLSL_NOISE}
${GLSL_CAUSTIC}
void shardEdge(vec3 p, out float edge, out float level){
  float d1 = 1e9, d2 = 1e9; int i1 = 0, i2 = 0;
  for(int i = 0; i < CELLS; i++){
    vec3 q = uSeeds[i] - p; float d = dot(q, q);
    if(d < d1){ d2 = d1; i2 = i1; d1 = d; i1 = i; } else if(d < d2){ d2 = d; i2 = i; }
  }
  edge = (d2 - d1) / (2. * distance(uSeeds[i1], uSeeds[i2]));
  gAcross = normalize(uSeeds[i2] - uSeeds[i1]);
  int m = min(i1, i2);
  level = m < 2 ? 0. : (m < 5 ? 1. : 2.);
}
`;

const CRACKS = /* glsl */ `
#include <map_fragment>
{
  vec3 jag = vec3(noise3(vObj * 7. / uSize), noise3(vObj * 7. / uSize + 19.), noise3(vObj * 7. / uSize + 47.)) - .5;
  vec3 fine = vec3(noise3(vObj * 26. / uSize), noise3(vObj * 26. / uSize + 9.), 0.) - .5;
  float edge, level;
  // Cracks and seams bend around the eyes: everything within the eye counts as
  // its middle, and the space just outside is stretched to make up for it.
  vec3 at = vObj; float free = 1.;
  if(uEye.w > 0.){
    vec2 q = vObj.xy - uEye.xy; float d = max(length(q), 1e-4);
    free = clamp(1.5 * (d - uEye.w) / d, 0., 1.);
    at = vec3(uEye.xy + q * free, mix(sign(vObj.z) * uEye.z, vObj.z, free));
  }
  shardEdge(at + (jag * .16 + fine * .035) * uSize * free, edge, level);
  float aa = length(fwidth(vObj)) * .8 + .002;
  float reach = length(vObj - uSeeds[0]) / uSize;
  float grow = smoothstep(reach - .02, reach + .12, uCrack * 1.15);
  float mine = 1. - step(.5, abs(level - min(uSeams, 2.)));
  float rest = step(uSeams + .5, level) * smoothstep(.62, .95, uCrack);
  float w = uGauge * (.25 + .75 * uCrack) * (.35 + .9 * noise3(vObj * 14. / uSize));
  gCrack = (1. - smoothstep(w, w + aa, edge)) * max(mine * grow, rest) * step(.01, uCrack);
  float gw = uGauge * 1.25 * (.7 + .6 * noise3(vObj * 9. / uSize + 5.));
  float filled = level < uSeams - .5 ? 1. : 0.;
  float newest = 1. - step(.5, abs(level - (uSeams - 1.)));
  float front = smoothstep(reach - .06, reach, uFill * 1.3);
  filled *= mix(1., front, newest);
  gGold = (1. - smoothstep(gw, gw + aa, edge)) * filled * (1. - gCrack);
  gHot = newest * uGlow * (1. - smoothstep(0., .13, abs(uFill * 1.3 - reach)));
  gEdge = clamp(edge / gw, 0., 1.);
  // Chipped glaze next to an open crack shows the raw clay.
  float chip = (1. - smoothstep(w, w * 2.6 + aa, edge)) * max(mine * grow, rest) * step(.5, noise3(vObj * 11. / uSize + 3.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .5, .42), chip * .55 * step(.01, uCrack));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035, .02, .03), gCrack);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .66, .2), gGold);
  // A starving pot loses its colour.
  // Between the lips it is dark, as soon as they part.
  gMouth = (1. - smoothstep(uMouth.z * .58, uMouth.z * .74, length(vObj.yz - vec2(uMouth.y, 0.)))) * step(uMouth.x - uMouth.z * 2., vObj.x) * smoothstep(.04, .22, uGape);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .012, .02), gMouth);
  float grey = dot(diffuseColor.rgb, vec3(.3, .55, .15));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(.93, .95, 1.), (1. - gGold) * smoothstep(.15, 1., uCrack) * .55);
}
`;

const GLOW = /* glsl */ `
#include <emissivemap_fragment>
{
  float ember = gCrack * (1. - gEdge) * smoothstep(.5, 1., uCrack) * (.6 + .4 * sin(uTime * 11. + vObj.x * 6.));
  totalEmissiveRadiance += vec3(1., .2, .05) * ember * 1.3;
  totalEmissiveRadiance += vec3(1., .62, .16) * gGold * (.16 + uGlow * 1.6);
  totalEmissiveRadiance += vec3(1., .78, .36) * gHot * .9;
  totalEmissiveRadiance += diffuseColor.rgb * vRig.w * uBack * (1. - gGold);
  totalEmissiveRadiance += vec3(1., .93, .8) * uFlash;
  totalEmissiveRadiance += vec3(1., .72, .28) * uAscend * (1.1 + .5 * noise3(vObj * 5. - uTime * 2.));
}
`;

const LIGHT = /* glsl */ `
#include <lights_fragment_end>
{
  float up = clamp(dot(inverseTransformDirection(normal, viewMatrix), vec3(.1, .9, .3)) * .7 + .35, 0., 1.);
  float net = caustic(vWorld.xz * .16 + vWorld.y * vec2(.05, -.04), uTime * .55 + 23.);
  reflectedLight.directDiffuse += diffuseColor.rgb * uCausticColor * net * up * uCaustic * .55;
  float fres = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.2);
  reflectedLight.indirectSpecular += uRim * fres * .42;
}
`;

export function porcelainUniforms(seeds: THREE.Vector3[], size: number, eye = new THREE.Vector4(), mouth = new THREE.Vector4(1e3, 0, 0, 0)): PorcelainUniforms {
  return {
    uSeeds: { value: seeds }, uSize: { value: size }, uGauge: { value: 0.03 }, uEye: { value: eye },
    uMouth: { value: mouth }, uGape: { value: 0 },
    uPhase: { value: 0 }, uAmp: { value: 0.12 }, uTurn: { value: 0 }, uFin: { value: 1 }, uPuff: { value: 0 },
    uCrack: { value: 0 }, uSeams: { value: 0 }, uFill: { value: 1 }, uGlow: { value: 0 }, uFlash: { value: 0 },
    uAscend: { value: 0 }, uPath: { value: [] }, uScale: { value: 1 },
  };
}

export type Porcelain = THREE.MeshStandardMaterial & { u: PorcelainUniforms };

/** `serpent` is the number of points in the dragon's curve; leave it out for everything else. */
export function porcelain(map: THREE.Texture, seeds: THREE.Vector3[], size: number, opts: { serpent?: number; roughness?: number; eye?: THREE.Vector4; mouth?: THREE.Vector4 } = {}): Porcelain {
  const u = porcelainUniforms(seeds, size, opts.eye, opts.mouth);
  const m = new THREE.MeshStandardMaterial({
    map, roughness: opts.roughness ?? 0.16, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1,
  }) as Porcelain;
  m.u = u;
  m.defines = { ...m.defines, CELLS, ...(opts.serpent ? { SERPENT: opts.serpent } : {}) };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u, SEA, { uTimeV: SEA.uTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTimeV;\n${HEAD_VERTEX}`)
      .replace('#include <beginnormal_vertex>', SWIM_NORMAL)
      .replace('#include <begin_vertex>', SWIM_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD_FRAGMENT}`)
      .replace('#include <map_fragment>', CRACKS)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .24, gGold); roughnessFactor = mix(roughnessFactor, 1., max(gCrack, gMouth));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1., gGold);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // The gold sits on the glaze as a rounded bead.
        normal = normalize(normal + normalize(vTurn * gAcross) * gGold * gEdge * gEdge * 1.1);`)
      .replace('#include <emissivemap_fragment>', GLOW)
      .replace('#include <lights_fragment_end>', LIGHT);
  };
  m.customProgramCacheKey = () => `porcelain${opts.serpent ?? ''}`;
  return m;
}

// ---------------------------------------------------------------- breaking

/** Turn a shape into loose shards that the shader below throws apart. */
export function shardGeometry(source: THREE.BufferGeometry, seeds: THREE.Vector3[]): THREE.BufferGeometry {
  const g = source.toNonIndexed();
  const p = g.getAttribute('position');
  const cell = new Float32Array(p.count * 4);
  const mid = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    mid.set(0, 0, 0);
    for (let k = 0; k < 3; k++) mid.add(v.fromBufferAttribute(p, i + k));
    mid.multiplyScalar(1 / 3);
    let best = 0;
    for (let c = 1; c < seeds.length; c++) if (mid.distanceToSquared(seeds[c]) < mid.distanceToSquared(seeds[best])) best = c;
    for (let k = 0; k < 3; k++) cell.set([seeds[best].x, seeds[best].y, seeds[best].z, best], (i + k) * 4);
  }
  g.setAttribute('aCell', new THREE.BufferAttribute(cell, 4));
  return g;
}

export type ShardMaterial = THREE.MeshStandardMaterial & { u: { uBurst: { value: number }; uGoldBits: { value: number } } };

export function shardMaterial(map: THREE.Texture): ShardMaterial {
  const u = { uBurst: { value: 0 }, uGoldBits: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.25, side: THREE.DoubleSide, transparent: true }) as ShardMaterial;
  m.u = u;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aCell; uniform float uBurst; varying float vCell;
        float h1(float n){ return fract(sin(n * 91.7) * 4375.85); }
        mat3 spin(vec3 a, float t){ a = normalize(a); float s = sin(t), c = cos(t), o = 1. - c;
          return mat3(o*a.x*a.x+c, o*a.x*a.y-a.z*s, o*a.z*a.x+a.y*s, o*a.x*a.y+a.z*s, o*a.y*a.y+c, o*a.y*a.z-a.x*s, o*a.z*a.x-a.y*s, o*a.y*a.z+a.x*s, o*a.z*a.z+c); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float cid = aCell.w; vCell = cid;
        mat3 turnM = spin(vec3(h1(cid) - .5, h1(cid + 3.) - .5, h1(cid + 7.) - .5) + .01, uBurst * (2. + 5. * h1(cid + 1.)));
        objectNormal = turnM * objectNormal;`)
      .replace('#include <begin_vertex>', `
        float fly = 1. - exp(-uBurst * 3.4);
        vec3 away = normalize(aCell.xyz + vec3(h1(cid + 5.) - .5, h1(cid + 9.) - .3, h1(cid + 2.) - .5) * .7 + .001);
        vec3 transformed = turnM * (position - aCell.xyz) + aCell.xyz + away * fly * (.9 + 1.5 * h1(cid + 4.));
        transformed.y -= uBurst * uBurst * (.55 + .5 * h1(cid + 6.));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBurst, uGoldBits; varying float vCell;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        if(!gl_FrontFacing) diffuseColor.rgb = vec3(.93, .9, .86);
        diffuseColor.a *= 1. - smoothstep(1.3, 2.2, uBurst);`);
  };
  m.customProgramCacheKey = () => 'porcelain-shards';
  return m;
}
