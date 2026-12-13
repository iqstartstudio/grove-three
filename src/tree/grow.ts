// Adapted from Code Frames, copyright (c) 2026 Code Frames.
// MIT licence in LICENSE-Code-Frames.txt. Upstream revision 7e59cef.
import { rng, norm, mul, add, h01, type V3 } from './math.ts'
import { createEnvelope, type Profile } from './envelope.ts'
import { getSpecies } from './species.ts'

export interface GrowthOptions {
  seed?: number
  /** Nominal height in metres, including the crown. */
  height?: number
  profile?: Profile
  /** Centre of the trunk in the source coordinate system. */
  trunkX?: number
}

export type SkeletonNode = {
  /** Original Y-down coordinates, before conversion. */
  raw: V3
  rawWidths: [number, number]
  /** Metres, Y up. Parent index is -1 at the origin. */
  position: V3
  parent: number
  children: number
  /** Diameters of the incoming segment in metres. */
  baseWidth: number
  tipWidth: number
  pipeWidth: number
  /** Root node of the twig system or -1 for structural wood. */
  cluster: number
  /** Zero for the initial scaffolding. Colonisation starts at step 1. */
  step: number
}

function distanceSquared(a: V3, b: V3) {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2]
  return x * x + y * y + z * z
}

/** Pure, synchronous growth. All state and random streams are local to one tree. */
export function growSkeleton(species: string, options: GrowthOptions = {}) {
  const params = getSpecies(species)
  const {
    seed = 0,
    profile = 'balanced',
    height = params.stems ? 2 : 8,
    trunkX = profile === 'source' ? 341 : 337,
  } = options
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Seed must be a uint32')
  if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(trunkX))
    throw new RangeError('Invalid tree dimensions')
  if (profile !== 'source' && profile !== 'balanced') throw new RangeError('Unknown profile')
  const envelope = createEnvelope(params, seed, profile)
  const { C, RX, RYT, RYB, RZ, envD, tierFrac } = envelope
  const forkY = params.fork,
    forkX = trunkX + (params.lean ?? 0),
    thickness = params.tw ?? 1,
    density = params.dens ?? 1
  const clusterThreshold = 4
  const random = rng(2024, seed)
  const trunkOff = (f: number) =>
    (params.lean ?? 0) * Math.pow(f, 1.6) + (params.curve ?? 0) * Math.sin(Math.PI * f) * (1 - 0.4 * f)

  const attractors: V3[] = []
  const maxRadiusY = Math.max(RYT, RYB),
    targetCount = Math.round(
      1500 * density * Math.min(1.6, Math.max(0.45, (RX * (RYT + RYB) * RZ) / (312 * 572 * 230))),
    )
  let tries = 0
  while (attractors.length < targetCount && tries++ < 400000) {
    const p: V3 = [
      C[0] + (random() * 2 - 1) * RX * (seed ? 1.22 : 1.09),
      C[1] + (random() * 2 - 1) * maxRadiusY * (seed ? 1.1 : 1.067) - (seed ? 10 : 0),
      (random() * 2 - 1) * RZ * 1.04,
    ]
    if (envD(p) > 0.98) continue
    if (params.tiers && tierFrac(p) > 0.7) continue // gaps between conifer tiers
    if (
      params.open !== false &&
      p[1] > C[1] + 0.63 * RYB &&
      Math.abs(p[0] - forkX - 4) < 55 * thickness + (p[1] - C[1] - 0.63 * RYB) * 0.6 &&
      random() < 0.8
    )
      continue // keep the lower middle open (limbs show)
    attractors.push(p)
  }
  type Node = { p: V3; parent: number; kids: number; w: number; it?: number }
  const graph: Node[] = []
  // trunk column up to the fork (shrubs: just a root; their stems are limbs)
  graph.push({ p: [trunkX, 1064, 0], parent: -1, kids: 0, w: 0 })
  if (!params.stems)
    for (let y = 1050; y >= forkY - 2; y -= 14) {
      const f = (1064 - y) / (1064 - forkY)
      graph.push({
        p: [trunkX + (1064 - y) * 0.004 + trunkOff(f), y, 0],
        parent: graph.length - 1,
        kids: 0,
        w: 0,
      })
    }
  for (let i = 1; i < graph.length; i++) graph[i - 1].kids++
  const fork = graph.length - 1
  // main limbs: an off-centre fork into two leaders (+ one behind), kinked, before colonization takes over
  const limb = (from: number, to: V3, kinks: number) => {
    let prev = from
    const a = graph[from].p,
      steps = Math.max(1, Math.round(Math.hypot(to[0] - a[0], to[1] - a[1]) / 7.5))
    const ids: number[] = []
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        kink = Math.sin(t * Math.PI * kinks) * 6
      graph.push({
        p: [a[0] + (to[0] - a[0]) * t + kink, a[1] + (to[1] - a[1]) * t, a[2] + (to[2] - a[2]) * t],
        parent: prev,
        kids: 0,
        w: 0,
      })
      graph[prev].kids++
      prev = graph.length - 1
      ids.push(prev)
    }
    return ids
  }
  // the trunk carries on as the leader; the other limbs leave it at different heights (not a clean Y)
  const jitter = (i: number, amt: number) => (seed ? (h01(seed * 3.17 + i, 5.3) - 0.5) * 2 * amt : 0) // variants move their limbs
  const leaderEnd = params.leader ?? 0.522,
    limbCount = params.limbs ?? 3,
    kx = RX / 312,
    ky = RYB / 272
  if (params.stems) {
    // shrub: several stems fan out from the ground into the clump
    for (let i = 0; i < params.stems; i++) {
      const u = params.stems > 1 ? i / (params.stems - 1) - 0.5 : 0
      limb(
        fork,
        [
          C[0] + u * RX * 1.1 + jitter(i, 20),
          C[1] + RYB * (0.25 + 0.35 * Math.abs(u)) + jitter(i + 5, 12),
          (h01(i, seed + 1) - 0.5) * 60,
        ],
        1,
      )
    }
  } else {
    const leader = limb(
      fork,
      [C[0] + 1 + jitter(1, 14), C[1] + leaderEnd * (leaderEnd < 0 ? RYT : RYB) + jitter(2, 20), -6],
      leaderEnd < 0 ? 0.5 : 1,
    )
    if (limbCount >= 1)
      limb(fork, [C[0] + 105 * kx + jitter(3, 26), C[1] + 164 * ky + jitter(4, 24), -12], 2) // right limb from the fork
    if (limbCount >= 2)
      limb(
        leader[Math.min(leader.length - 1, Math.round(leader.length * 0.3))],
        [C[0] - 78 * kx + jitter(5, 26), C[1] + 164 * ky + jitter(6, 24), 14],
        1.5,
      ) // left limb higher up the leader
    if (limbCount >= 3)
      limb(
        leader[Math.min(leader.length - 1, Math.round(leader.length * 0.75))],
        [C[0] + 51 * kx, C[1] + 102 * ky, -16],
        1,
      ) // one behind, higher still
  }
  const reach = 80,
    killRadius = 13,
    stepLength = 7.5
  const killedAt = new Int32Array(attractors.length).fill(-1)
  const best = attractors.map(() => -1),
    nearestSquared = attractors.map(() => 1e9)
  let checked = 0
  for (let iter = 0; iter < 400; iter++) {
    // update nearest node for each attractor (only new nodes need checking)
    for (let ai = 0; ai < attractors.length; ai++)
      if (killedAt[ai] < 0) {
        for (let ni = checked; ni < graph.length; ni++) {
          const d = distanceSquared(attractors[ai], graph[ni].p)
          if (d < nearestSquared[ai]) {
            nearestSquared[ai] = d
            best[ai] = ni
          }
        }
      }
    checked = graph.length
    const pull = new Map<number, V3>()
    for (let ai = 0; ai < attractors.length; ai++)
      if (killedAt[ai] < 0 && nearestSquared[ai] < reach * reach) {
        const n = graph[best[ai]].p,
          d = norm([attractors[ai][0] - n[0], attractors[ai][1] - n[1], attractors[ai][2] - n[2]])
        pull.set(best[ai], add(pull.get(best[ai]) ?? [0, 0, 0], d))
      }
    if (pull.size === 0) break
    for (const [ni, v] of pull) {
      // a little randomness = angular, kinked branches; slight upward tendency
      const d = norm(
        add(norm(v), [(random() - 0.5) * 0.45, (random() - 0.5) * 0.35 - 0.08, (random() - 0.5) * 0.3]),
      )
      const np = add(graph[ni].p, mul(d, stepLength))
      graph.push({ p: np, parent: ni, kids: 0, w: 0, it: iter })
      graph[ni].kids++
    }
    for (let ai = 0; ai < attractors.length; ai++)
      if (killedAt[ai] < 0) {
        for (let ni = checked; ni < graph.length; ni++)
          if (distanceSquared(attractors[ai], graph[ni].p) < killRadius * killRadius) {
            killedAt[ai] = iter + 1
            break
          }
      }
  }
  // pipe model thickness: tips thin, parents carry their children
  const flow = graph.map(() => 0)
  for (let i = graph.length - 1; i >= 0; i--) {
    const n = graph[i]
    if (n.kids === 0) flow[i] = Math.max(flow[i], Math.pow(0.55, 2.4))
    n.w = Math.pow(flow[i], 1 / 2.4)
    if (n.parent >= 0) flow[n.parent] += Math.pow(n.w, 2.4)
  }

  const scale = (18 * thickness) / Math.max(1, graph[fork].w)
  // clusters: climb from a node while the parent branch is still thin; the node reached is the cluster root and its
  // parent (on the thicker branch) is the pivot
  const pivots = new Map<number, number>()
  const clusterOf = (i: number) => {
    let j = i
    if (graph[j].w * scale >= clusterThreshold) return -1
    while (graph[j].parent > fork && graph[graph[j].parent].w * scale < clusterThreshold)
      j = graph[j].parent
    pivots.set(j, graph[j].parent)
    return j
  }

  const metres = height / (1066 - (C[1] - RYT))
  const toWorld = ([x, y, z]: V3): V3 => [(x - 337) * metres, (1066 - y) * metres, z * metres]
  const cap = (y: number) => (y > forkY - 72 ? 19 : 15) * Math.max(0.5, thickness)
  const nodes = graph.map((n, i): SkeletonNode => {
    const parent = graph[Math.max(0, n.parent)]
    const w0 = Math.max(0.6, parent.w * scale),
      w1 = Math.max(0.4, n.w * scale * (n.kids === 0 ? 0.3 : 1))
    const base = Math.min(w0, cap(parent.p[1])),
      tip = Math.min(w1, cap(n.p[1]))
    return {
      raw: n.p,
      rawWidths: [base, tip],
      // The painter extends the trunk to the ground. Anchor that first node here.
      position: i === 0 ? [0, 0, 0] : toWorld(n.p),
      parent: n.parent,
      children: n.kids,
      pipeWidth: n.w * scale * metres,
      baseWidth: base * metres,
      tipWidth: tip * metres,
      cluster: i <= fork ? -1 : clusterOf(i),
      step: (n.it ?? -1) + 1,
    }
  })
  const steps = nodes[nodes.length - 1].step
  const attractionPoints = attractors.map((raw, i) => ({
    raw,
    position: toWorld(raw),
    killedAt: killedAt[i],
  }))
  return {
    species,
    seed,
    // Upstream draws leaf samples from the same stream after colonization.
    leafSeed: random.state(),
    height,
    profile,
    metres,
    nodes,
    fork,
    pivots,
    steps,
    attractionPoints,
    envelope,
    toWorld,
  }
}

export type Skeleton = ReturnType<typeof growSkeleton>
