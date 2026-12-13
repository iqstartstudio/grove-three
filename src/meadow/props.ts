// Adapted from forest/meadowSet.ts by Code Frames, 2026 (MIT).
// The same gust functions drive every attachment in absolute scene time.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  Vector3,
} from 'three'
import { h01 } from '../tree/math.ts'
import { period, type WindField } from '../wind.ts'
import type { Surface } from './terrain.ts'

const up = new Vector3(0, 1, 0)
const anchors = [-1, 0.15, 1]
const ringCount = 25,
  sides = 5
function timber(count: number, round = false) {
  const material = new ShaderMaterial({
    defines: round ? { MAST: 1 } : {},
    vertexShader: `
  varying vec3 wood;
  varying float light,identity;
  void main(){
   vec3 n=normalize(mat3(instanceMatrix)*normal);
   light=dot(n,normalize(vec3(-.6,.8,-.34)));
   identity=float(gl_InstanceID);
   wood=position;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`,
    fragmentShader: `
  varying vec3 wood;
  varying float light,identity;
  void main(){
    float s=wood.x+.79*wood.z+identity*1.771;
    float y=wood.y;
    float u=s+.012*sin(6.*y+identity)+.004*sin(19.*y);
    float grain=sin(73.*u)+.6*sin(137.*u+7.*y)+.32*sin(243.*u);
    float split=(1.-smoothstep(.0,.018,abs(fract(u+.3)-.5)))*smoothstep(-.14,.4,y);
    vec3 shade=mix(vec3(77,68,64),vec3(171,151,123),smoothstep(-.56,.46,light));
    shade+=vec3(1.,.94,.79)*(grain*9.+8.*sin(identity*17.)-54.*split);
    if(abs(y)>.4999)shade=vec3(153,135,110)+12.*sin(length(wood.xz)*62.);
    #ifdef MAST
      shade=shade*vec3(.72,.76,.83)+vec3(5.,7.,12.);
    #endif
    gl_FragColor=sRGBTransferEOTF(vec4(shade/255.,1.));
    #include <colorspace_fragment>
  }`,
  })
  return new InstancedMesh(
    round ? new CylinderGeometry(0.42, 0.5, 1, 9) : new BoxGeometry(),
    material,
    count,
  )
}

// Fast, bent tubes with a transported radial frame. Only the positions change.
function wireGeometry() {
  const geo = new BufferGeometry(),
    indices: number[] = []
  for (let span = 0; span < 18; span++) {
    for (let i = 0; i < ringCount - 1; i++)
      for (let j = 0; j < sides; j++) {
        const start = (span * ringCount + i) * sides,
          a = start + j,
          b = start + ((j + 1) % sides)
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
  }
  geo.setIndex(indices)
  geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(18 * ringCount * sides * 3), 3))
  return geo
}
function makeCloth() {
  const geometry = new BufferGeometry(),
    colors: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= 14; i++) {
    for (const c of ['#f69776', '#be5446', '#8a3433']) colors.push(...new Color(c).toArray())
    if (i === 14) continue
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(45 * 3), 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
}

export function createProps(terrain: Surface) {
  const group = new Group(),
    fence = new Group(),
    poles = new Group()
  group.add(fence, poles)
  const base = (x: number, z: number) => new Vector3(x, (terrain.heightAt(x, z) ?? 0) - 0.08, z)
  const posts = [2.64, 2.08, 1.94, 2.24, 2.56, 2.43, 2.22, 2.47, 3.09, 3.47, 3.5, 3.56].map((x, i) =>
    base(x, 5.58 - i * 1.62),
  )
  const feet = [3.59, 3.97, 4.52, 4.49, 4.52, 3.66, 2.67].map((x, i) => base(x, 0.18 - 4.04 * i))
  const planks = timber(12 + 21),
    masts = timber(7, true),
    arms = timber(7)
  const ceramic = new InstancedMesh(
    new CylinderGeometry(0.51, 0.42, 1, 10),
    new MeshBasicMaterial({ color: '#52676a' }),
    21,
  )
  const caps = new InstancedMesh(
    new CylinderGeometry(0.5, 0.5, 1, 10),
    new MeshBasicMaterial({ color: '#bec8bc' }),
    21,
  )
  const knot = new Mesh(new BoxGeometry(0.157, 0.073, 0.157), new MeshBasicMaterial({ color: '#963c31' }))
  const rag = makeCloth()
  const wires = new Mesh(wireGeometry(), new MeshBasicMaterial({ color: '#414555', side: DoubleSide }))
  fence.add(planks, knot, rag)
  poles.add(masts, arms, ceramic, caps, wires)
  const moving = [planks, masts, arms, ceramic, caps, rag, wires]
  for (const obj of moving) obj.frustumCulled = false
  const dummy = new Object3D(),
    v = new Vector3()
  function beam(mesh: InstancedMesh, id: number, a: Vector3, b: Vector3, width: number, depth = width) {
    v.subVectors(b, a)
    dummy.position.lerpVectors(a, b, 0.5)
    dummy.scale.set(width, v.length(), depth)
    dummy.quaternion.setFromUnitVectors(up, v.normalize())
    dummy.updateMatrix()
    mesh.setMatrixAt(id, dummy.matrix)
  }
  const ends = posts.map(() => new Vector3()),
    joints = feet.map(() => anchors.map(() => new Vector3()))
  const line = Array.from({ length: ringCount }, () => new Vector3())
  const tangent = new Vector3(),
    across = new Vector3(),
    binormal = new Vector3(),
    side = new Vector3()
  const a = new Vector3(),
    b = new Vector3(),
    dir = new Vector3()
  function update(field: WindField, seconds: number) {
    const { t, mix } = field.clock(seconds)
    const wave = (freq: number, phase = 0) =>
      Math.sin(freq * t + phase) * (1 - mix) + Math.sin(freq * (t - period) + phase) * mix
    dir.set(field.axis.x, 0, field.axis.y)
    side.set(-dir.z, 0, dir.x)
    const wind = (p: Vector3) => field.at(p.x, p.z, t).fast
    for (const [i, p] of posts.entries()) {
      const g = wind(p),
        loose = h01(i, 7.7) < 0.4 ? 1 : 0.25
      const rock = loose * (0.012 * (g - 0.22) + 0.01 * g * wave(2.6 + h01(i, 1.1), i * 1.7))
      const h = 1.24 + 0.14 * h01(i, 1.7)
      ends[i]
        .copy(p)
        .addScaledVector(up, h)
        .addScaledVector(dir, rock * h)
      ends[i].x += h * (h01(i, 3.3) - 0.5) * 0.14
      beam(planks, i, p, ends[i], 0.14)
    }
    let id = posts.length
    for (let i = 0; i < posts.length - 1; i++)
      for (const f of [0.4, 0.8]) {
        if (i === 3 && f === 0.4) continue
        const g = wind(posts[i])
        a.lerpVectors(posts[i], ends[i], f)
        b.lerpVectors(posts[i + 1], ends[i + 1], f)
        a.x += 0.078
        b.x += 0.078
        if (i === 6 && f === 0.8) {
          const sw = -0.16 * (g - 0.22) + 0.14 * g * wave(2.3, 0.6) + 0.04 * wave(5.1) * field.strength
          v.subVectors(b, a)
          v.y = 0
          v.normalize()
          b.copy(a)
            .addScaledVector(v, 1.09 * Math.cos(0.58 + sw))
            .addScaledVector(up, -1.09 * Math.sin(0.58 + sw))
        }
        if (i === 5 && f === 0.4) b.y += wave(19) * 0.022 * Math.max(0, g - 0.5)
        // Orient the wide face vertically, with the thin edge against the post.
        v.subVectors(b, a)
        dummy.position.lerpVectors(a, b, 0.5)
        dummy.scale.set(0.065, v.length() + 0.07, 0.119)
        dummy.quaternion.setFromUnitVectors(up, v.normalize())
        dummy.updateMatrix()
        planks.setMatrixAt(id++, dummy.matrix)
      }
    knot.position.lerpVectors(posts[2], ends[2], 0.956)
    const g = wind(knot.position),
      lift = Math.min(1, Math.max(0, (g - 0.3) / 0.9))
    const angle = 1.35 - 1.41 * lift + 0.1 * wave(1.7) * field.strength
    const cloth = rag.geometry.getAttribute('position')
    a.copy(knot.position).addScaledVector(dir, 0.075)
    a.z += 0.047
    for (let k = 0; k <= 14; k++) {
      const u = k / 14
      const theta = angle + (0.25 * field.strength + 0.55 * g) * wave(8.8, -u * 7) * u
      const w = 0.081 * (1 - 0.55 * u) * (0.88 + 0.12 * wave(9, -u * 6))
      v.copy(dir)
        .multiplyScalar(Math.sin(theta))
        .addScaledVector(up, Math.cos(theta))
        .addScaledVector(side, 0.41 * wave(5.2, -u * 5))
        .normalize()
      for (let j = 0; j < 3; j++) {
        b.copy(a).addScaledVector(v, w * (1 - j))
        if (j === 1) b.addScaledVector(side, 0.011 * wave(7, -u * 5))
        cloth.setXYZ(3 * k + j, b.x, b.y, b.z)
      }
      a.addScaledVector(dir, 0.052 * Math.cos(theta))
        .addScaledVector(up, -0.052 * Math.sin(theta))
        .addScaledVector(side, 0.008 * g * wave(7, -u * 4))
    }
    cloth.needsUpdate = true
    for (const [i, p] of feet.entries()) {
      const g = wind(p),
        rock = 0.006 * (g - 0.22) + 0.004 * g * wave(1.9, i * 0.8)
      const h = 4.92 - 0.19 * i
      const top = a
        .copy(p)
        .addScaledVector(up, h)
        .addScaledVector(dir, rock * h)
      beam(masts, i, p, top, 0.148)
      const center = b.lerpVectors(p, top, 0.903)
      const size = h * 0.173
      const left = center.clone().addScaledVector(new Vector3(-1, 0, 0), size + 0.11)
      const right = center.clone().addScaledVector(new Vector3(1, 0, 0), size + 0.11)
      beam(arms, i, left, right, 0.098, 0.104)
      for (const [j, f] of anchors.entries()) {
        const point = joints[i][j].copy(center)
        point.x += f * size
        a.copy(point)
        point.y += 0.18
        beam(ceramic, 3 * i + j, a, point, 0.079)
        a.y += 0.11
        beam(caps, 3 * i + j, a, point, 0.116)
      }
    }
    const attr = wires.geometry.getAttribute('position')
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const start = joints[i][j],
          end = joints[i + 1][j]
        const g = (wind(start) + wind(end)) * 0.5
        const phase = i * 1.3 + anchors[j] * 2.1,
          span = start.distanceTo(end)
        for (let k = 0; k < ringCount; k++) {
          const u = k / (ringCount - 1),
            weight = 4 * u * (1 - u)
          const sag = span * 0.092 * (1 + 0.23 * g * wave(1.5, phase - u * 1.2))
          line[k]
            .lerpVectors(start, end, u)
            .addScaledVector(up, -sag * weight)
            .addScaledVector(dir, 0.044 * span * g * weight * wave(1.1, phase - u * 0.9))
        }
        across.set(1, 0, 0)
        for (let k = 0; k < ringCount; k++) {
          tangent.subVectors(line[Math.min(ringCount - 1, k + 1)], line[Math.max(0, k - 1)]).normalize()
          across.addScaledVector(tangent, -across.dot(tangent)).normalize()
          binormal.crossVectors(tangent, across)
          for (let r = 0; r < sides; r++) {
            const angle = (r * Math.PI * 2) / sides
            v.copy(line[k])
              .addScaledVector(across, 0.011 * Math.cos(angle))
              .addScaledVector(binormal, 0.011 * Math.sin(angle))
            attr.setXYZ(((i * 3 + j) * ringCount + k) * sides + r, v.x, v.y, v.z)
          }
        }
      }
    attr.needsUpdate = true
    for (const m of [planks, masts, arms, ceramic, caps]) m.instanceMatrix.needsUpdate = true
  }
  return {
    group,
    fence,
    poles,
    wires,
    rag,
    joints,
    posts,
    feet,
    update,
    dispose() {
      group.removeFromParent()
      for (const mesh of [...moving, knot]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
        if (mesh instanceof InstancedMesh) mesh.dispose()
      }
      group.clear()
    },
  }
}
