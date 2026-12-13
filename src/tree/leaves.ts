// Growth and light samples adapted from paintTree2.ts, (c) 2026 Code Frames.
// MIT licence in LICENSE-Code-Frames.txt.
import { lowerSprays } from './sprays.ts'
import { rng, norm, vnoise3, type V3 } from './math.ts'
import { getSpecies } from './species.ts'
import type { Skeleton } from './grow.ts'

function isAccent(tree: Skeleton, x: number, y: number) {
  const accent = getSpecies(tree.species).accent
  return (
    !!accent &&
    vnoise3(x / 58 + tree.seed * 3.1 + 7, y / 52 + 2.3) * 0.75 +
      vnoise3(x / 23, y / 21 + tree.seed) * 0.25 <
      0.2 + accent[1] * 0.62
  )
}
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const sun = norm([-0.55, -0.7, 0.55])
export type LeafSample = {
  node: number
  step: number
  sprayTip?: V3
  t: number
  raw: V3
  size: number
  angle: number
  value: number
  /** Fixed 2D lighting removed from value when shading the 3D crown. */
  fixed: number
  accent: boolean
  rim: number
  normal: V3
  layer: 'twig' | 'inner' | 'spray'
}

/** Reproduce the painter's ordered leaf stream, retaining its attachment
 * fraction along the twig so the 3D cards can grow out of the actual wood. */
export function growLeaves(tree: Skeleton) {
  const { nodes, fork, envelope } = tree
  const sp = getSpecies(tree.species)
  const { C, RX, RYB, RZ, envD, tierFrac } = envelope
  const r = rng(tree.leafSeed)
  const leaves: LeafSample[] = []
  for (let i = fork + 1; i < nodes.length; i++) {
    const node = nodes[i],
      p = node.raw,
      a = nodes[node.parent].raw
    if (node.pipeWidth >= 2.2 * tree.metres || p[1] >= (sp.stems ? 1060 : sp.fork - 24)) continue
    const dx = p[0] - a[0],
      dy = p[1] - a[1],
      ang = Math.atan2(dy, dx)
    const rim = smooth(0.82, 0.98, envD(p))
    const count = Math.round((node.children === 0 ? 6 : 4) * (1 + rim * 1.2))
    for (let k = 0; k < count; k++) {
      const t = r(),
        bx = a[0] + dx * t,
        by = a[1] + dy * t
      const side = ang + (r() < 0.5 ? 1 : -1) * (0.3 + r() * 1.3)
      const size = (3.4 + r() * 3.2) * (1 - rim * 0.42) * (sp.ls ?? 1)
      const offset = size * (0.4 + r() * 1.3)
      const x = bx + Math.cos(side) * offset + (r() - 0.5) * 4
      const y = by + Math.sin(side) * offset + (r() - 0.5) * 4
      const z = p[2] + (r() - 0.5) * 10
      const angle = side + (r() - 0.5) * 1.2
      const raw: V3 = [x, y, z]
      const e = envD(raw)
      const [nx, ny, nz] = norm([(x - C[0]) / RX, (y - C[1]) / (RYB * 0.993), z / RZ])
      const patch = vnoise3(x / 34, y / 30) * 0.65 + vnoise3(x / 13, y / 12) * 0.35
      const tv = (smooth(0.4, 0.62, patch) - 0.5) * 0.2
      const light = 0.3 * (nx * sun[0] + ny * sun[1] + nz * sun[2])
      const back = smooth(0, -0.5, z / RZ) * 0.14
      const inside = (1 - Math.min(1, e)) * 0.34 * smooth(0.15, -0.45, z / RZ)
      const right = smooth(C[0] + 0.087 * RX, C[0] + 1.02 * RX, x) * 0.08
      let value = 0.5 + light + tv * 1.5 - back + (Math.sin(side) < 0 ? 1 : -1) * 0.05 + (r() - 0.5) * 0.05
      value -= inside
      value -= smooth(C[1] + 0.34 * RYB, C[1] + 0.93 * RYB, y) * 0.08
      value -= smooth(0.82, 1.02, e) * 0.16
      value -= right
      if (sp.tiers) value += 0.4 * (0.32 - tierFrac(raw))
      const accent = isAccent(tree, x, y)
      leaves.push({
        node: i,
        step: node.step,
        t,
        raw,
        size,
        angle,
        value,
        fixed: light - back - inside - right,
        accent,
        rim,
        normal: [nx, -ny, nz],
        layer: 'twig',
      })
    }
  }
  return leaves
}

export function canopy(tree: Skeleton) {
  const leaves = growLeaves(tree)
  const sp = getSpecies(tree.species)
  const { C, RX, RYT, RYB, envD, tierFrac } = tree.envelope
  const { seed } = tree
  const count = leaves.length
  const inner = rng(4242, seed)
  const prob =
    (2600 * (sp.dens ?? 1) * Math.min(1.5, Math.max(0.5, (RX * (RYT + RYB)) / (312 * 572)))) /
    Math.max(1, count)

  for (let k = 0; k < count; k++) {
    const leaf = leaves[k]
    const [x, y] = leaf.raw

    if (inner() >= prob || envD(leaf.raw) > 0.87 || tierFrac(leaf.raw) > 0.74) continue
    if (sp.open !== false && y > C[1] + 0.65 * RYB && Math.abs(x - C[0]) < 80) continue
    leaves.push({
      ...leaf,
      t: inner(),
      size: (6.5 + inner() * 4) * (sp.ls ?? 1),
      angle: inner() * 6.28,
      value: 0.24 + 0.12 * inner() + 0.08 * smooth(0.6, 0.2, (y - C[1] + RYT) / (RYT + RYB)),
      fixed: 0,
      layer: 'inner',
    })
  }
  const spray = rng(515, seed)
  for (const { node, tip, count, step } of lowerSprays(tree)) {
    const p = tree.nodes[node].raw
    const normal = norm([(tip[0] - C[0]) / RX, (C[1] - tip[1]) / RYB, tip[2] / tree.envelope.RZ])
    const accent = isAccent(tree, tip[0], tip[1])
    for (let j = 0; j < count; j++) {
      const a = spray() * 6.28,
        t = 0.28 + 0.72 * spray()
      const raw: V3 = [p[0] + (tip[0] - p[0]) * t, p[1] + (tip[1] - p[1]) * t, p[2] + (tip[2] - p[2]) * t]
      leaves.push({
        node,
        t,
        step,
        raw,
        sprayTip: tip,
        angle: a,
        size: (4.6 + 3.2 * spray()) * (sp.ls ?? 1),
        value: 0.4 - 0.16 * Math.sin(a) + (spray() - 0.5) * 0.08,
        fixed: 0,
        rim: 0.6,
        normal,
        accent,
        layer: 'spray',
      })
    }
  }
  // Each prefix is one growth frame. A seek only changes the instance count.
  return leaves.sort((a, b) => a.step - b.step)
}
