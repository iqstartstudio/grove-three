// Trunk profile and root dimensions adapted from Code Frames (c) 2026.
// MIT, see LICENSE-Code-Frames.txt. Transport and path construction are new.
import { lowerSprays } from './sprays.ts'
import { Vector3 } from 'three'
import type { Skeleton } from './grow.ts'
import { getSpecies } from './species.ts'
import { h01 } from './math.ts'

export type Section = {
  node?: number
  center: Vector3
  radius: number
  step: number
  sides: number
  /** Height along the original trunk, used to place scars and fluting. */
  trunk?: number
}
export type WoodPath = {
  kind: 'limb' | 'root' | 'stub' | 'spray'
  sections: Section[]
  /** Parent followed by each child on this run. Decorative paths have no skeleton nodes. */
  ids: number[]
}

const profile = [
  [0, 0, 38],
  [20, -1, 27.1],
  [56, -1, 25.2],
  [116, 0, 23.3],
  [166, 3, 21.4],
  [214, 5, 19.5],
]

/** The source's width samples describe diameters. Rejoin the actual 3D fork
 * instead of drawing a second trunk on top of the leading branch. */
function trunkSampler(tree: Skeleton, girth?: number) {
  const { nodes, metres: m, fork } = tree
  const sp = getSpecies(tree.species)
  const [fx, fy] = nodes[fork].position
  const lean = (sp.lean ?? 0) * m
  return (f: number): Section => {
    const y = f * 214
    let i = 1
    while (i < profile.length - 1 && y > profile[i][0]) i++
    const a = profile[i - 1],
      b = profile[i],
      t = (y - a[0]) / (b[0] - a[0])
    const x = a[1] + t * (b[1] - a[1]) - 5 * f
    const bend = (sp.curve ?? 0) * Math.sin(Math.PI * f) * (1 - 0.4 * f)
    const center = new Vector3((x + bend) * m + lean * f ** 1.6 + (fx - lean) * f, fy * f, 0)
    const width = a[2] + t * (b[2] - a[2])
    const flare =
      girth === undefined ? (sp.tw ?? 1) : 1 + (girth - 1) * (1 - f) ** 0.7 + 0.5 * girth * (1 - f) ** 6
    const mix = Math.max(0, (f - 0.84) / 0.16)
    const radius = 0.5 * (width * m * flare * (1 - mix) + nodes[fork].tipWidth * mix)
    if (f === 1) center.fromArray(nodes[fork].position)
    return { center, radius, step: 0, sides: 12, trunk: f }
  }
}

function appendDetails(paths: WoodPath[], tree: Skeleton, trunk: ReturnType<typeof trunkSampler>) {
  const m = tree.metres
  const collar = trunk(0.6)
  const out = new Vector3(-0.84, 0, 0.54).normalize()
  const cutSize = Math.min(collar.radius * 0.31, 4.6 * m)
  // A short pruned limb, sunk into the cambium, with a separate end-grain face.
  paths.push({
    kind: 'stub',
    ids: [],
    sections: [0, 0.58, 1].map((u) => ({
      center: collar.center
        .clone()
        .addScaledVector(out, collar.radius * 0.68 + (collar.radius * 0.32 + 8 * m) * u)
        .add(new Vector3(0, 10 * m * u, 0)),
      radius: cutSize * (1.32 - 0.56 * u),
      step: 0,
      sides: 8,
    })),
  })
  if (tree.species !== 'hero') return
  const base = trunk(0.055)
  // Spread the four painted roots around the base. Each one tapers beneath y=0.
  const roots = [
    [2.95, 150, 8, 26],
    [1.95, 104, 16, 22],
    [0.88, 92, 16, 22],
    [-0.53, 128, 8, 18],
  ]
  roots.forEach(([azimuth, reach, drop, width], j) => {
    const angle = azimuth + 0.22 * (h01(tree.seed, j + 1) - 0.5)
    const forward = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const across = new Vector3(-forward.z, 0, forward.x)
    const start = Math.min(40 * m, base.radius * 0.6)
    const sections: Section[] = []
    for (let k = 0; k <= 16; k++) {
      const t = k / 16,
        v = 1 - t
      const d = v * v * start + 2 * t * v * reach * 0.62 * m + t * t * reach * m
      const center = base.center.clone().multiplyScalar(v).addScaledVector(forward, d)
      center.addScaledVector(across, Math.sin(t * Math.PI) * Math.sin(t * 6 + j) * 6 * m)
      center.y = m * (v * v * 27 + 2 * t * v * 7 - t * t * drop)
      sections.push({ center, radius: m * 0.5 * (width * v ** 1.12 + 1.5), sides: 9, step: 0 })
    }
    paths.push({ kind: 'root', ids: [], sections })
  })
}

/** Partition the graph into continuous runs. The largest child inherits its
 * parent's ring. All other runs begin buried on the parent centreline. */
export function woodPaths(tree: Skeleton, girth = getSpecies(tree.species).girth): WoodPath[] {
  if (girth !== undefined && !(Number.isFinite(girth) && girth > 0))
    throw new RangeError('Invalid trunk girth')
  const { nodes, fork, metres: m } = tree
  const trunk = trunkSampler(tree, girth)
  const paths: WoodPath[] = []
  const centers = nodes.map((n) => new Vector3(...n.position))
  const next = new Int32Array(nodes.length).fill(-1)
  const direction = centers.map((p, i) =>
    i ? p.clone().sub(centers[nodes[i].parent]).normalize() : new Vector3(0, 1, 0),
  )
  for (let i = 1; i < nodes.length; i++) {
    const parent = nodes[i].parent
    // Sharp reversals can fold a tube inside itself. Start a new run instead.
    if (parent && direction[i].dot(direction[parent]) < -0.32) continue
    const old = next[parent]
    if (old < 0 || nodes[i].pipeWidth > nodes[old].pipeWidth) next[parent] = i
  }
  if (fork) {
    for (let i = 0; i < fork; i++) {
      next[i] = i + 1
      centers[i] = trunk(centers[i].y / centers[fork].y).center
    }
  }
  for (let i = 1; i < nodes.length; i++) {
    const parent = nodes[i].parent
    if (parent !== 0 && next[parent] === i) continue
    const ids = [parent]
    const sections: Section[] = []
    let child = i
    if (fork && i === 1) {
      for (let k = 0; k <= 56; k++) sections.push(trunk(k / 56))
      for (let k = 1; k <= fork; k++) ids.push(k)
      child = next[fork]
    } else {
      // Shorten the collar on small offshoots. The first ring intersects
      // the parent even at steep angles, with no separate joint spheres.
      const node = nodes[i]
      const radius = 0.5 * Math.min(node.baseWidth, node.pipeWidth * 1.22)
      sections.push({
        node: parent,
        center: centers[parent],
        radius,
        step: node.step,
        sides: sides(radius / m),
      })
    }
    while (child !== -1) {
      const node = nodes[child]
      const radius = 0.5 * node.tipWidth
      sections.push({
        node: child,
        center: centers[child],
        radius,
        step: node.step,
        sides: sides(radius / m),
      })
      ids.push(child)
      child = next[child]
    }
    paths.push({ kind: 'limb', sections, ids })
  }
  if (fork) appendDetails(paths, tree, trunk)
  for (const { node, tip, step } of lowerSprays(tree)) {
    paths.push({
      kind: 'spray',
      ids: [],
      sections: [
        { node, center: centers[node], radius: 0.8 * m, sides: 5, step },
        { node, center: new Vector3(...tree.toWorld(tip)), radius: 0.26 * m, sides: 3, step },
      ],
    })
  }
  return paths
}

function sides(radius: number) {
  return radius >= 7 ? 10 : radius >= 4 ? 8 : radius >= 2 ? 6 : radius >= 1 ? 5 : radius >= 0.45 ? 4 : 3
}
