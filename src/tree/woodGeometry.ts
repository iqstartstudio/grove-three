import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three'
import { joint } from '../wind.ts'
import type { Skeleton } from './grow.ts'
import { h01, vnoise3 } from './math.ts'
import { woodPaths, type WoodPath } from './paths.ts'

type Ring = { start: number; sides: number }
type TimedCap = { start: number; end: number; faces: number[] }

// The lower and upper polygon can have different resolutions. Walk them in
// angular order, sharing vertices at all edges, including the closing seam.
function stitch(a: Ring, b: Ring, faces: number[]) {
  let i = 0,
    j = 0
  while (i < a.sides || j < b.sides) {
    const v = a.start + (i % a.sides),
      w = b.start + (j % b.sides)
    if ((i + 1) * b.sides <= (j + 1) * a.sides) {
      faces.push(v, a.start + (++i % a.sides), w)
    } else {
      faces.push(v, b.start + (++j % b.sides), w)
    }
  }
}
function cap(r: Ring, reverse: boolean) {
  const faces: number[] = []
  for (let i = 1; i < r.sides - 1; i++) {
    const a = r.start + i,
      b = a + 1
    faces.push(r.start, reverse ? b : a, reverse ? a : b)
  }
  return faces
}

/** Build a single indexed wood mesh. The normal frame rotates by the smallest
 * rotation between adjacent tangents, so curved limbs don't spin their grain. */
export function buildWoodGeometry(tree: Skeleton, girth?: number) {
  const geometry = new BufferGeometry()
  const centers: number[] = [],
    joints: number[] = []
  const positions: number[] = [],
    normals: number[] = [],
    grain: number[] = [],
    data: number[] = []
  const batches = Array.from({ length: tree.steps + 1 }, () => [] as number[])
  const temporary: TimedCap[] = []
  const m = tree.metres
  const radial = new Vector3(),
    normal = new Vector3(),
    shift = new Vector3()
  const rotation = new Quaternion()
  function sweep({ sections, kind, ids }: WoodPath, pathIndex: number) {
    const along = new Vector3(),
      across = new Vector3(0, 0, 1),
      binormal = new Vector3()
    let previous: Ring | undefined
    let length = 0
    const last = sections.length - 1
    const phase = kind === 'limb' && ids[0] === 0 ? 0 : h01(pathIndex + 7, tree.seed) * 80
    for (let i = 0; i <= last; i++) {
      const section = sections[i]
      const windJoint = joint(tree, section.node ?? 0)
      const { radius, center, sides, trunk, step } = section
      const a = sections[Math.max(0, i - 1)],
        b = sections[Math.min(last, i + 1)]
      const incoming = center.clone().sub(a.center)
      const outgoing = b.center.clone().sub(center)
      const span = incoming.length() + outgoing.length()
      length += incoming.length() / m
      const tangent = incoming.normalize().add(outgoing.normalize()).normalize()
      // Ease out of a horizontal footprint so wide, leaning trunks never fold below ground.
      if (trunk !== undefined && trunk < 0.14)
        tangent.lerp(new Vector3(0, 1, 0), 1 - trunk / 0.14).normalize()
      if (!i) {
        if (Math.abs(across.dot(tangent)) > 0.92) across.set(1, 0, 0)
      } else across.applyQuaternion(rotation.setFromUnitVectors(along, tangent))
      along.copy(tangent)
      across.addScaledVector(along, -across.dot(along)).normalize()
      binormal.crossVectors(along, across)
      const slope = (b.radius - a.radius) / Math.max(1e-8, span)
      const ring = { start: positions.length / 3, sides }
      for (let s = 0; s < sides; s++) {
        const theta = (s * 2 * Math.PI) / sides
        const u = Math.cos(theta),
          v = Math.sin(theta)
        radial.copy(across).multiplyScalar(u).addScaledVector(binormal, v)
        let r = radius
        if (trunk !== undefined) {
          // Original two dents, fine edge noise and shallow root flutes.
          const h = trunk * 214
          const dent =
            Math.max(0, 1 - Math.abs(h - 98) / 8) * Math.max(0, -v) ** 6 * 2.6 +
            Math.max(0, 1 - Math.abs(h - 161) / 8) * Math.max(0, v) ** 6 * 3.2
          const edge = vnoise3(h / 10, tree.seed + s * 3.7) - 0.5
          r *=
            1 +
            (0.065 * edge -
              (0.11 * dent) / 3.2 +
              0.1 * (1 - trunk) ** 4 * Math.sin(5 * theta + trunk * 3)) *
              Math.min(1, 8 * (1 - trunk))
        } else if (kind === 'root') {
          r *= 1 + 0.1 * Math.sin(3 * theta + i * 0.3)
        }
        shift.copy(radial).multiplyScalar(r)
        if (kind === 'root') shift.y *= 0.84
        centers.push(center.x, center.y, center.z)
        joints.push(...windJoint)
        positions.push(center.x + shift.x, center.y + shift.y, center.z + shift.z)
        normal.copy(radial).addScaledVector(along, -slope).normalize()
        normals.push(normal.x, normal.y, normal.z)
        grain.push(u, v, length + phase)
        // Radius in source units, trunk height, surface root, cut-face weight.
        data.push(radius / m, trunk ?? (kind === 'stub' ? 0.6 : 1), kind === 'root' ? 1 : 0, 0)
      }
      if (previous) stitch(previous, ring, batches[step])
      else batches[step].push(...cap(ring, true))
      if (i === last && kind === 'stub') {
        // Edge vertices are shared. Only the cap centre carries the cut flag.
        const tip = positions.length / 3
        centers.push(center.x, center.y, center.z)
        joints.push(...windJoint)
        positions.push(...center.toArray())
        normals.push(...tangent.toArray())
        grain.push(0, 0, length + phase)
        data.push(radius / m, 0.6, 0, 1)
        for (let j = 0; j < sides; j++)
          batches[step].push(tip, ring.start + j, ring.start + ((j + 1) % sides))
      } else if (i === last) batches[step].push(...cap(ring, false))
      else if (i > 0 && step < b.step) temporary.push({ start: step, end: b.step, faces: cap(ring, false) })
      previous = ring
    }
  }
  const paths = woodPaths(tree, girth)
  paths.forEach(sweep)
  geometry.setAttribute('windCenter', new Float32BufferAttribute(centers, 3))
  geometry.setAttribute('windJoint', new Float32BufferAttribute(joints, 4))
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('grain', new Float32BufferAttribute(grain, 3))
  geometry.setAttribute('barkData', new Float32BufferAttribute(data, 4))
  const ends: number[] = []
  const flat: number[] = []
  for (const batch of batches) {
    for (const index of batch) flat.push(index)
    ends.push(flat.length)
  }
  geometry.setIndex(flat)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  geometry.boundingSphere!.radius += tree.height * 0.35
  const index = geometry.getIndex()!
  const full = index.array.slice()
  let shown = tree.steps
  let overwritten = 0

  // The invisible tail of the index buffer holds temporary cut planes during
  // replay. Restore it before the next seek, including backwards scrubs.
  function reveal(step: number) {
    if (!Number.isInteger(step) || step < 0 || step > tree.steps)
      throw new RangeError('Invalid growth step')
    if (step === shown) return
    if (overwritten) index.array.set(full.subarray(ends[shown], ends[shown] + overwritten), ends[shown])
    let cursor = ends[step]
    for (const item of temporary)
      if (step >= item.start && step < item.end) {
        index.array.set(item.faces, cursor)
        cursor += item.faces.length
      }
    overwritten = cursor - ends[step]
    shown = step
    geometry.setDrawRange(0, cursor)
    index.needsUpdate = true
  }
  geometry.setDrawRange(0, full.length)
  return {
    geometry,
    reveal,
    pathCount: paths.length,
    rootCount: paths.filter((p) => p.kind === 'root').length,
  }
}
