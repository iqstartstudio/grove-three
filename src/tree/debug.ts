import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  Points,
  ShaderMaterial,
  DoubleSide,
} from 'three'
import { treeWind, joint, type TreeWind } from '../wind.ts'
import { windGLSL } from '../windShader.ts'
import type { Skeleton } from './grow.ts'
import type { V3 } from './math.ts'

/** Trace sections of the same implicit surface used for attractor rejection.
 * Sampling vertical and horizontal planes keeps lobes and non-convex outlines.
 * Tier gaps and thinning are sampling rules, independent of this outer shell.
 */
function outline(tree: Skeleton) {
  const { C, RX, RYT, RYB, RZ, envD } = tree.envelope
  const data: number[] = []
  const N = 56
  function slice(point: (u: number, v: number) => V3) {
    const distances = new Float64Array((N + 1) ** 2)
    const sample = (x: number, y: number) => point((x / N) * 2 - 1, (y / N) * 2 - 1)
    for (let y = 0; y <= N; y++)
      for (let x = 0; x <= N; x++) distances[y * (N + 1) + x] = envD(sample(x, y)) - 1
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * (N + 1) + x
        const a = distances[i],
          b = distances[i + 1],
          c = distances[i + N + 2],
          d = distances[i + N + 1]
        if (a < 0 === b < 0 && a < 0 === c < 0 && a < 0 === d < 0) continue
        function cross(p: number, q: number, u: number, v: number, du: number, dv: number) {
          if (p < 0 === q < 0) return
          const fraction = p / (p - q)
          data.push(...tree.toWorld(sample(u + du * fraction, v + dv * fraction)))
        }
        cross(a, b, x, y, 1, 0)
        cross(b, c, x + 1, y, 0, 1)
        cross(c, d, x + 1, y + 1, -1, 0)
        cross(d, a, x, y + 1, 0, -1)
      }
  }
  const ry = Math.max(RYT, RYB)
  for (let i = -7; i <= 7; i++) {
    const y = C[1] + ((i < 0 ? RYT : RYB) * i) / 6
    slice((u, v) => [C[0] + RX * 1.66 * u, y, RZ * 1.42 * v])
  }
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 10
    slice((u, v) => [
      C[0] + RX * 1.65 * u * Math.cos(angle),
      C[1] + ry * 1.58 * v,
      RZ * 1.65 * u * Math.sin(angle),
    ])
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(data, 3))
  return new LineSegments(
    geometry,
    new LineBasicMaterial({ color: '#207961', transparent: true, opacity: 0.31, depthWrite: false }),
  )
}

// Screen-facing tapered strokes with a minimum pixel width for the tiniest twigs.
// This debug layer has no bark, tube geometry or physical shading.
function skeletonLines(tree: Skeleton, wind: TreeWind) {
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3))
  g.setIndex([0, 2, 1, 1, 2, 3])
  const joints: number[] = []
  const a: number[] = [],
    b: number[] = [],
    widths: number[] = [],
    colour: number[] = []
  const counts = new Int32Array(tree.steps + 1)
  const core = new Color('#392b2b'),
    tip = new Color('#316c55')
  tree.nodes.forEach((n, i) => {
    if (!i) return
    joints.push(...joint(tree, i))
    a.push(...tree.nodes[n.parent].position)
    b.push(...n.position)
    const wt = i <= tree.fork ? 1.2 + 0.65 * (1 - i / tree.fork) ** 4 : 1
    widths.push(n.baseWidth * wt, n.tipWidth * wt)
    const weight = Math.max(0, 1 - n.pipeWidth / (5 * tree.metres))
    colour.push(...core.clone().lerp(tip, weight).toArray())
    counts[n.step]++
  })
  for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1]
  for (const [name, values, size] of [
    ['windJoint', joints, 4],
    ['startPoint', a, 3],
    ['endPoint', b, 3],
    ['diameters', widths, 2],
    ['tint', colour, 3],
  ] as const)
    g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size))
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...wind.uniforms, pixels: { value: 1 }, ratio: { value: 1 } },
    vertexShader:
      windGLSL +
      `
     attribute vec4 windJoint;
     attribute vec3 startPoint, endPoint, tint;
     attribute vec2 diameters;
     uniform float pixels,ratio;
     varying vec3 vColor;
     void main(){
       vec4 a=modelViewMatrix*vec4(startPoint+windOffset(startPoint,windJoint),1.);
       vec4 b=modelViewMatrix*vec4(endPoint+windOffset(endPoint,windJoint),1.);
       vec4 p=mix(a,b,position.x);
       vec2 v=b.xy*a.z-a.xy*b.z;
       vec2 along=length(v)>0.000001 ? -normalize(v) : vec2(1.,0.);
       float diameter=mix(diameters.x,diameters.y,position.x);
       float minSize=-2.*p.z*ratio/(pixels*projectionMatrix[1][1]);
       float width=max(minSize*1.14,diameter);
       float cap=min(width*.34,length(b.xy-a.xy)*.48);
       p.xy+=along*(position.x*2.-1.)*cap+vec2(-along.y,along.x)*position.y*width*.5;
       vColor=tint;
       gl_Position=projectionMatrix*p;
     }`,
    fragmentShader: `
     varying vec3 vColor;
     void main(){
       gl_FragColor=vec4(vColor,1.);
       #include <colorspace_fragment>
     }`,
  })
  const mesh = new Mesh(g, material)
  mesh.frustumCulled = false
  return { mesh, counts }
}

function dots(points: V3[], color: string, size: number, alpha: number, wind?: TreeWind) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3))
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...wind?.uniforms,
      tint: { value: new Color(color) },
      size: { value: size },
      ratio: { value: 1 },
      opacity: { value: alpha },
    },
    vertexShader:
      (wind ? windGLSL : '') +
      `
     uniform float size,ratio;
     void main(){
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position${wind ? '+windOffset(position,vec4(0.,0.,0.,-1.))' : ''},1.);
       gl_PointSize=size*ratio;
     }`,
    fragmentShader: `
     uniform vec3 tint;
     uniform float opacity;
     void main(){
       float r=length(gl_PointCoord-.5);
       if(r>.5)discard;
       gl_FragColor=vec4(tint,(1.-smoothstep(.32,.5,r))*opacity);
       #include <colorspace_fragment>
     }`,
  })
  return new Points(geometry, material)
}

export function createDebugTree(tree: Skeleton, wind = treeWind(tree)) {
  const group = new Group()
  const { mesh: branches, counts } = skeletonLines(tree, wind)
  const envelope = outline(tree)
  const deathStep = (s: number) => (s < 0 ? tree.steps + 1 : s)
  const ordered = [...tree.attractionPoints].sort((a, b) => deathStep(a.killedAt) - deathStep(b.killedAt))
  const points = dots(
    ordered.map((p) => p.position),
    '#eb7133',
    4.4,
    0.85,
  )
  const pivotList = [...tree.pivots].sort(([a], [b]) => a - b)
  const pivots = dots(
    pivotList.map(([, id]) => tree.nodes[id].position),
    '#8242c0',
    8,
    1,
    wind,
  )
  pivots.material.depthTest = false
  pivots.renderOrder = 3
  points.renderOrder = 2
  group.add(branches, points, envelope, pivots)
  branches.geometry.instanceCount = counts[tree.steps]
  return {
    group,
    branches,
    points,
    envelope,
    pivots,
    resize(pixels: number, ratio: number) {
      branches.material.uniforms.pixels.value = pixels
      for (const obj of [branches, points, pivots]) obj.material.uniforms.ratio.value = ratio
    },
    reveal(step: number, remaining: boolean) {
      branches.geometry.instanceCount = counts[step]
      let first = 0
      if (remaining)
        while (first < ordered.length && ordered[first].killedAt >= 0 && ordered[first].killedAt <= step)
          first++
      points.geometry.setDrawRange(first, ordered.length - first)
      const pivotCount = pivotList.filter(([id]) => tree.nodes[id].step <= step).length
      pivots.geometry.setDrawRange(0, pivotCount)
      return { branches: counts[step] - tree.fork, points: ordered.length - first, pivots: pivotCount }
    },
    dispose() {
      group.removeFromParent()
      for (const obj of [branches, points, envelope, pivots]) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
      group.clear()
    },
  }
}
