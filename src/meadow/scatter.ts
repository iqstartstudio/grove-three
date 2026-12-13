import { Box3, Mesh, Vector3 } from 'three'
import { rng, vnoise3 } from '../tree/math.ts'
import type { Surface, Bounds, Mask, Shade } from './terrain.ts'

/** Index projected triangles once for vertical queries on arbitrary static
 * terrain meshes. When several triangles overlap the highest surface wins. */
export function meshSurface(mesh: Mesh): Surface {
  mesh.updateWorldMatrix(true, false)
  const box = new Box3().setFromObject(mesh, true)
  const minX = box.min.x,
    minZ = box.min.z,
    maxX = box.max.x,
    maxZ = box.max.z
  if (!(maxX > minX && maxZ > minZ)) throw new RangeError('Terrain needs area in XZ')
  const size = 48
  const ix = (x: number) => Math.max(0, Math.min(size - 1, Math.floor((size * (x - minX)) / (maxX - minX))))
  const iz = (z: number) => Math.max(0, Math.min(size - 1, Math.floor((size * (z - minZ)) / (maxZ - minZ))))
  type Face = { a: Vector3; b: Vector3; c: Vector3; det: number }
  const cells = Array.from({ length: size * size }, () => [] as Face[])
  const {
    index,
    attributes: { position },
  } = mesh.geometry
  const point = (i: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  for (let i = 0; i + 2 < (index?.count ?? position.count); i += 3) {
    const a = point(i),
      b = point(i + 1),
      c = point(i + 2)
    const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
    if (Math.abs(det) < 1e-12) continue
    const face = { a, b, c, det }
    for (let z = iz(Math.min(a.z, b.z, c.z)); z <= iz(Math.max(a.z, b.z, c.z)); z++)
      for (let x = ix(Math.min(a.x, b.x, c.x)); x <= ix(Math.max(a.x, b.x, c.x)); x++)
        cells[z * size + x].push(face)
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    heightAt(x, z) {
      let top: number | undefined
      for (const { a, b, c, det } of cells[iz(z) * size + ix(x)]) {
        const u = ((x - a.x) * (c.z - a.z) - (z - a.z) * (c.x - a.x)) / det
        const v = ((z - a.z) * (b.x - a.x) - (x - a.x) * (b.z - a.z)) / det
        if (u >= 0 && v >= 0 && u + v <= 1)
          top = Math.max(top ?? -Infinity, (1 - u - v) * a.y + u * b.y + v * c.y)
      }
      return top
    },
  }
}

export interface GrassOptions {
  terrain: Surface | Mesh
  bounds?: Bounds
  count?: number
  seed?: number
  density?: (x: number, z: number) => number
  exclude?: Mask
  shade?: Shade
  chunkSize?: number
}
export type Blade = {
  x: number
  y: number
  z: number
  height: number
  width: number
  kind: number
  phase: number
  lean: number
  flex: number
  dark: number
  tip: number
  shade: number
  white: boolean
}

// Blade proportions, colours and probabilities from hillside/grass.ts,
// Code Frames 2026, MIT. Clumps scatter in metres rather than canvas rows.
export function scatter(options: GrassOptions) {
  const { terrain, count = 16000, seed = 42, shade = () => 0, density = () => 1, chunkSize = 4 } = options
  const surface = terrain instanceof Mesh ? meshSurface(terrain) : terrain
  const exclude = options.exclude ?? surface.trail?.exclude ?? (() => false)
  const { minX, maxX, minZ, maxZ } = options.bounds ?? surface
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Number.isFinite(chunkSize) ||
    chunkSize <= 0 ||
    !Number.isFinite(maxX - minX + maxZ - minZ) ||
    !(maxX > minX && maxZ > minZ)
  )
    throw new RangeError('Invalid scatter dimensions')
  const chunks = new Map<string, Blade[]>(),
    kinds = [0, 0, 0, 0]
  const r = rng(21, seed)
  let made = 0,
    cx = 0,
    cz = 0,
    tuft = 0,
    spread = 0
  // A bounded rejection sampler allows empty masks without hanging.
  for (let attempt = 0; attempt < count * 24 && made < count; attempt++) {
    if (tuft-- <= 0) {
      cx = minX + (maxX - minX) * r()
      cz = minZ + (maxZ - minZ) * r()
      tuft = r() < 0.6 ? 0 : 3 + Math.floor(10 * r())
      spread = 0.09 + r() * 0.24
    }
    const x = cx + (r() + r() + r() - 1.5) * spread,
      z = cz + (r() + r() + r() - 1.5) * spread
    if (x < minX || x > maxX || z < minZ || z > maxZ || exclude(x, z) || !(r() < density(x, z))) continue
    const y = surface.heightAt(x, z)
    if (y === undefined || !Number.isFinite(y)) continue
    const q = r(),
      kind = q < 0.74 ? 0 : q < 0.9 ? 1 : q < 0.965 ? 2 : 3
    const patch = vnoise3(x * 0.96 + seed, z * 1.2)
    const sz = (0.21 + 0.19 * patch) * (0.73 + 0.27 * Math.abs(Math.sin(1.15 * x + seed)))
    const height = sz * (kind === 1 ? 0.7 : kind >= 2 ? 1.5 : 1) * (0.55 + 0.75 * r()) * 1.3
    const width = sz * (kind === 1 ? 0.14 : 0.06) * (0.7 + 0.6 * r())
    const blade = {
      x,
      y,
      z,
      height,
      width,
      kind,
      phase: r() * 6.283,
      lean: (r() - 0.5) * 0.3,
      flex: 0.2 + 0.25 * r(),
      dark: Math.floor(5 * r()),
      tip: Math.floor(6 * r()),
      shade: shade(x, z),
      white: r() >= 0.6,
    }
    const key = Math.floor((x - minX) / chunkSize) + ',' + Math.floor((z - minZ) / chunkSize)
    if (!chunks.has(key)) chunks.set(key, [])
    chunks.get(key)!.push(blade)
    made++
    kinds[kind]++
  }
  return { chunks, kinds, count: made, bounds: { minX, maxX, minZ, maxZ } }
}
