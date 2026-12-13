import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three'
import type { Skeleton } from './grow.ts'
import { getSpecies } from './species.ts'
import { canopy } from './leaves.ts'
import { RAMPS } from './leafTextures.ts'
import { palettes } from './bark.ts'
import { woodPaths } from './paths.ts'

// Rasterise the actual seeded skeleton and leaf samples into four azimuth
// views. A small depth buffer preserves gaps between clusters and the trunk.
// No renderer readback, reference image or DOM is needed.
export function bakeImpostor(tree: Skeleton, girth?: number) {
  const n = 192,
    sp = getSpecies(tree.species)
  const extent = tree.height * 1.44,
    px = n / extent
  const cards = canopy(tree).map((l) => ({
    p: tree.toWorld(l.raw),
    r: Math.max(0.72, l.size * tree.metres * px * 1.24),
    color: parseInt(
      RAMPS[l.accent && sp.accent ? sp.accent[0] : sp.leaf][
        Math.min(8, Math.max(0, Math.round(9 * l.value)))
      ].slice(1),
      16,
    ),
  }))
  const bark = parseInt(palettes[sp.bark][3].slice(1), 16)
  const paths = woodPaths(tree, girth)
  const geometry = new PlaneGeometry(extent, extent).translate(0, tree.height * 0.51, 0)
  const maps = Array.from({ length: 4 }, (_, i) => {
    const data = new Uint8Array(n * n * 4),
      depth = new Float32Array(n * n).fill(-Infinity)
    const angle = (i * Math.PI) / 4,
      c = Math.cos(angle),
      s = Math.sin(angle)
    function stamp(x: number, y: number, z: number, r: number, color: number) {
      const u = (x * c - z * s) * px + n / 2,
        v = (y - tree.height * 0.51) * px + n / 2,
        w = x * s + z * c
      for (let b = Math.max(0, Math.ceil(v - r)); b <= Math.min(n - 1, v + r); b++) {
        for (let a = Math.max(0, Math.ceil(u - r)); a <= Math.min(n - 1, u + r); a++) {
          const k = b * n + a
          if ((a - u) ** 2 + (b - v) ** 2 > r * r || depth[k] >= w) continue
          depth[k] = w
          data[k * 4] = color >> 16
          data[k * 4 + 1] = color >> 8
          data[k * 4 + 2] = color
          data[k * 4 + 3] = 255
        }
      }
    }
    for (const { sections } of paths)
      for (let j = 1; j < sections.length; j++) {
        const a = sections[j - 1],
          b = sections[j],
          d = Math.ceil(a.center.distanceTo(b.center) * px * 1.6)
        if (a.radius * px < 0.13) continue
        for (let k = 0; k <= d; k++) {
          const f = k / (d || 1),
            p = a.center.clone().lerp(b.center, f)
          stamp(p.x, p.y, p.z, Math.max(0.68, (a.radius + (b.radius - a.radius) * f) * px), bark)
        }
      }
    for (const leaf of cards) stamp(...leaf.p, leaf.r, leaf.color)
    const map = new DataTexture(data, n, n)
    map.colorSpace = SRGBColorSpace
    map.generateMipmaps = true
    map.minFilter = LinearMipmapLinearFilter
    map.magFilter = LinearFilter
    map.needsUpdate = true
    return map
  })
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: maps[0], alphaTest: 0.38, side: DoubleSide }))
  mesh.name = tree.species + ' distant crown'
  return {
    mesh,
    maps,
    dispose() {
      geometry.dispose()
      mesh.material.dispose()
      for (const map of maps) map.dispose()
    },
  }
}
