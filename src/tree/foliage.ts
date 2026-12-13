import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { canopy, type LeafSample } from './leaves.ts'
import { makeLeafMasks, makeRamps, rampNames } from './leafTextures.ts'
import { getSpecies, type RampName } from './species.ts'
import type { Skeleton } from './grow.ts'
import { treeWind, joint } from '../wind.ts'
import { windGLSL, bladeGLSL } from '../windShader.ts'
import { h01 } from './math.ts'

const vertexShader =
  windGLSL +
  `
 attribute vec4 leafData; // baked value, fixed contribution, accent, rim
 attribute vec4 leafForm; // mask, layer, depth inside the crown, phase
 attribute vec3 bentNormal;
 varying vec3 blade, volumeNormal;
 varying vec4 lightData,form;
 uniform float leafScale;
 ${bladeGLSL}
 void main(){
   vec3 foot=instanceMatrix[3].xyz;
   vec3 local=mat3(instanceMatrix)*position;
   vec3 face=instanceMatrix[2].xyz;
   blowLeaf(foot,local,face);
   vec4 base=modelViewMatrix*vec4(foot,1.);
   vec3 offset=mat3(modelViewMatrix)*local;
   // Shortest rotation toward the viewer around the attached end. Ease
   // through edge-on views rather than abruptly flipping the card.
   vec3 n=normalize(normalMatrix*face);
   vec3 eye=isOrthographic ? vec3(0.,0.,1.) : normalize(-base.xyz);
   float facing=dot(n,eye);
   vec3 target=normalize(n+eye*1.24*clamp(9.*facing,-1.,1.));
   vec3 axis=cross(n,target);
   offset+=cross(axis,offset)+cross(axis,cross(axis,offset))/(1.+dot(n,target));
   gl_Position=projectionMatrix*(base+vec4(offset*leafScale,0.));
   volumeNormal=normalMatrix*bentNormal;
   blade=vec3(uv,leafForm.x);
   lightData=leafData;
   form=leafForm;
 }
`
const maskGLSL = `
 uniform highp sampler2DArray masks;
 varying vec3 blade;
 void cutout(){
   float alpha=texture(masks,blade).r;
   if(alpha<.4)discard;
 }
`
const fragmentShader =
  maskGLSL +
  `
 varying vec3 volumeNormal;
 varying vec4 lightData,form;
 varying float underside;
 uniform sampler2D ramps;
 uniform vec3 sun;
 uniform float primary,accent;
 uniform bool useRim, useCore;
 void main(){
   cutout();
   vec3 n=normalize(volumeNormal);
   float diffuse=dot(n,normalize(mat3(viewMatrix)*sun));
   float rim=lightData.w;
   float inside=form.z;
   // Retain the original patch, tier and underside values. Replace the
   // painter's fixed left/right and back shading with world-space lighting.
   float v=lightData.x-lightData.y+.36*diffuse;
   float core=useCore?inside:0.;
   v+=.036*smoothstep(.0,.6,diffuse);
   v-=.15*core+.075*(1.-smoothstep(-.6,.12,diffuse));
   if(form.y>.5 && form.y<1.5)v=lightData.x+.07*diffuse-.06*core;
   if(form.y>1.5)v=lightData.x+.18*diffuse;
   float tip=blade.x;
   float lit=smoothstep(.60,.72,v);
   float fleck=sin(11.*blade.x+form.w*42.)*sin(14.*blade.y+form.w*24.);
   v+=.05*(tip-.45)+lit*(.026+.038*fleck);
   float row=mix(primary,accent,lightData.z);
   vec3 col=texture2D(ramps,vec2(clamp(v,0.,1.),row)).rgb;
   col=mix(col,vec3(.007,.019,.072),core*.25*(1.-lit));
   if(useRim){
     float edge=smoothstep(.74,.99,tip)*smoothstep(.55,.95,diffuse)*rim;
     col=mix(col,vec3(.81,.76,.22),.32*edge);
   }
   // Small variations across a blade soften lit groups at close range.
   float midrib=1.-smoothstep(.0,.023+fwidth(blade.y),abs(blade.y-.5));
   float vein=midrib*(1.-smoothstep(.28,.82,tip))*(1.-smoothstep(.02,.095,fwidth(blade.y)));
   col*=1.+.085*(tip-.5)+.075*fleck*lit+.16*vein;
   col=mix(col,mix(col,vec3(.72,.78,.44),.64),underside);
   gl_FragColor=vec4(col,1.);
   #include <colorspace_fragment>
 }
`

function centers(tree: Skeleton, leaves: LeafSample[]) {
  const sums = new Map<number, Vector3>(),
    counts = new Map<number, number>()
  for (const l of leaves) {
    if (l.layer !== 'twig') continue
    const key = tree.nodes[l.node].cluster
    if (!sums.has(key)) sums.set(key, new Vector3())
    sums.get(key)!.add(new Vector3(...tree.toWorld(l.raw)))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const [key, v] of sums) v.divideScalar(counts.get(key)!)
  return sums
}

export interface FoliageSettings {
  step: number
  sun: Vector3
  ramp: RampName
  scale: number
  rim: boolean
  core: boolean
}

function row(name: RampName) {
  return (rampNames.indexOf(name) + 0.5) / rampNames.length
}

/** One cutout draw per canopy. Static attributes stay on the GPU during playback. */
export function createFoliage(tree: Skeleton, wind = treeWind(tree), stride = 1) {
  const { nodes, metres: m } = tree
  const sp = getSpecies(tree.species)
  const all = canopy(tree)
  const leaves = stride === 1 ? all : all.filter((_, i) => i % stride === 0)
  const centroids = centers(tree, all)
  const geometry = new PlaneGeometry(1, 1).translate(0.5, 0, 0)
  const masks = makeLeafMasks(),
    ramps = makeRamps()
  const uniforms = {
    ...wind.uniforms,
    masks: { value: masks },
    ramps: { value: ramps },
    leafScale: { value: 1 },
    primary: { value: row(sp.leaf) },
    accent: { value: row(sp.accent?.[0] ?? sp.leaf) },
    sun: { value: new Vector3(-0.55, 0.7, 0.55).normalize() },
    useRim: { value: true },
    useCore: { value: true },
  }
  const material = new ShaderMaterial({
    name: 'Grove • leaf',
    side: DoubleSide,
    alphaTest: 0.4,
    uniforms,
    vertexShader,
    fragmentShader,
  })
  const shadow = new ShaderMaterial({
    name: 'Grove • cutout shadow',
    side: DoubleSide,
    uniforms,
    vertexShader,
    fragmentShader:
      maskGLSL +
      `
      #include <packing>
      void main(){
        cutout();
        gl_FragColor=packDepthToRGBA(gl_FragCoord.z);
      }`,
  })
  const mesh = new InstancedMesh(geometry, material, leaves.length)
  mesh.name = tree.species + ' ' + tree.seed + ' foliage'
  mesh.customDepthMaterial = shadow
  mesh.castShadow = true
  const attr = (name: string, n: number) => {
    const a = new InstancedBufferAttribute(new Float32Array(leaves.length * n), n)
    geometry.setAttribute(name, a)
    return a
  }
  const data = attr('leafData', 4),
    form = attr('leafForm', 4),
    normal = attr('bentNormal', 3),
    pivot = attr('clusterPivot', 3),
    windJoint = attr('windJoint', 4),
    start = attr('anchorStart', 4),
    end = attr('anchorEnd', 4)
  const matrix = new Matrix4(),
    base = new Vector3(),
    forward = new Vector3(),
    side = new Vector3(),
    up = new Vector3()
  const bend = new Vector3(),
    local = new Vector3()
  const ends = new Uint32Array(tree.steps + 1),
    twigEnds = new Uint32Array(tree.steps + 1)
  leaves.forEach((l, i) => {
    const node = nodes[l.node],
      parent = nodes[node.parent]
    const [x, y] = l.raw
    const h = h01(x, y),
      kind = h < 0.25 ? 1 : h < 0.42 ? 2 : h < 0.54 ? 3 : 0
    const size = l.size * m * (l.layer === 'inner' ? 1.13 : 1.59 - 0.35 * l.rim)
    const length = 1.8 * size * (0.85 + 0.35 * h01(y, x)) * (sp.needle ? 1.5 : 1)
    const width = 2 * size * (sp.needle ? 0.3 : 0.74)
    windJoint.setXYZW(i, ...joint(tree, l.node))
    start.setXYZW(i, ...(l.sprayTip ? node : parent).position, l.t)
    end.setXYZW(i, ...(l.sprayTip ? tree.toWorld(l.sprayTip) : node.position), h01(x + 47, y + 8))
    if (l.sprayTip) base.fromArray(node.position).lerp(local.fromArray(tree.toWorld(l.sprayTip)), l.t)
    else base.fromArray(parent.position).lerp(local.fromArray(node.position), l.t)
    local.fromArray(tree.toWorld(l.raw)).sub(base).normalize()
    forward.set(
      Math.cos(l.angle),
      -Math.sin(l.angle),
      l.sprayTip ? (h01(y + 3, x) - 0.5) * 1.7 : local.z * 0.8,
    )
    if (l.layer === 'twig') forward.addScaledVector(local, 0.48)
    forward.normalize()
    side
      .set(-forward.y, forward.x, 0)
      .normalize()
      .applyAxisAngle(forward, (h01(y + 12, x) - 0.5) * 2.1)
    up.crossVectors(forward, side)
    matrix.makeBasis(forward.multiplyScalar(length), side.multiplyScalar(width), up.multiplyScalar(width))
    mesh.setMatrixAt(i, matrix.setPosition(base))
    if (l.sprayTip) local.copy(forward).normalize()
    else local.fromArray(tree.toWorld(l.raw)).sub(centroids.get(node.cluster)!).normalize()
    bend.fromArray(l.normal).multiplyScalar(0.74).addScaledVector(local, 0.26).normalize()
    normal.setXYZ(i, bend.x, bend.y, bend.z)
    pivot.setXYZ(i, ...(l.sprayTip ? node : nodes[tree.pivots.get(node.cluster)!]).position)
    data.setXYZW(i, l.value, l.fixed, Number(l.accent), l.rim)
    const depth = Math.max(0, 1 - tree.envelope.envD(l.raw))
    const phase = h01((l.sprayTip ? l.node : node.cluster) * 0.37, tree.seed + 0.5)
    form.setXYZW(i, kind, l.layer === 'twig' ? 0 : l.layer === 'inner' ? 1 : 2, depth, phase)
    ends[l.step]++
    if (l.layer === 'twig') twigEnds[l.step]++
  })
  for (let j = 1; j < ends.length; j++) {
    ends[j] += ends[j - 1]
    twigEnds[j] += twigEnds[j - 1]
  }
  mesh.computeBoundingSphere()
  // Account for card rotation and the largest scale offered by the viewer.
  if (leaves.length) mesh.boundingSphere!.radius += m * 55 + tree.height * 0.35
  return {
    mesh,
    wind,
    apply(settings: FoliageSettings) {
      const { step, scale, ramp } = settings
      if (!Number.isInteger(step) || step < 0 || step > tree.steps)
        throw new RangeError('Invalid growth step')
      if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('Invalid leaf scale')
      mesh.count = ends[step]
      uniforms.primary.value = row(ramp)
      uniforms.accent.value = row(sp.accent?.[0] ?? ramp)
      uniforms.sun.value.copy(settings.sun).normalize()
      uniforms.leafScale.value = scale
      uniforms.useRim.value = settings.rim
      uniforms.useCore.value = settings.core
      return { twigs: twigEnds[step], cards: mesh.count }
    },
    dispose() {
      mesh.removeFromParent()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
      shadow.dispose()
      masks.dispose()
      ramps.dispose()
    },
  }
}
