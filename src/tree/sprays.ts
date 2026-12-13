// Foreground bunch layout adapted from Code Frames (c) 2026, MIT.
// See LICENSE-Code-Frames.txt. The eight canvas sprays have real stems here.
import { h01, type V3 } from './math.ts'
import { getSpecies } from './species.ts'
import type { Skeleton } from './grow.ts'

const bunches = [
  [296, 706, 26, 46, -2.4],
  [394, 730, 24, 40, -0.7],
  [346, 652, 22, 34, -1.6],
  [248, 754, 21, 32, -2.7],
  [450, 688, 22, 34, -0.4],
  [318, 786, 15, 20, -2.2],
  [412, 792, 14, 18, -0.9],
  [212, 668, 18, 26, -2.9],
]

/** Attach each foreground spray to nearby wood. The same centreline drives
 * both the tapered twig and the leaf anchors, including during growth replay. */
export function lowerSprays(tree: Skeleton) {
  const sp = getSpecies(tree.species)
  const { C, RX, RYB } = tree.envelope
  const { seed, nodes, metres: m } = tree
  const sites: { node: number; tip: V3; count: number; step: number }[] = []
  for (const [cx, cy, r, count, a] of bunches.slice(0, sp.bunches ?? 8)) {
    const x = C[0] + ((cx - 333) / 312) * RX + (seed ? (h01(seed + cx, 1.3) - 0.5) * 30 : 0)
    const y = C[1] + ((cy - 548) / 272) * RYB + (seed ? (h01(cy, seed + 2.1) - 0.5) * 24 : 0)
    const radius = r * (sp.ls ?? 1)
    const dx = radius * Math.cos(a),
      dy = radius * Math.sin(a)
    let node = -1,
      best = radius * 2.6
    for (let i = tree.fork + 1; i < nodes.length; i++) {
      const [u, v, z] = nodes[i].raw
      if (nodes[i].pipeWidth < 1.4 * m) continue
      const score =
        Math.hypot(u - x + dx * 1.1, v - y + dy * 1.1, Math.min(z, 0) * 0.35) - Math.max(0, z) * 0.04
      if (score < best) {
        node = i
        best = score
      }
    }
    if (node === -1) continue
    const tip: V3 = [x + dx * 0.6, y + dy * 0.6, nodes[node].raw[2] + radius * 0.8]
    sites.push({ node, tip, count, step: Math.min(tree.steps, Math.max(1, nodes[node].step + 1)) })
  }
  return sites
}
