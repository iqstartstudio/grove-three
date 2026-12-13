// Wind curves and species parameters adapted from Code Frames, MIT (2026).
// See LICENSE-Code-Frames.txt. Distances are metres in the world XZ plane.
import { Vector2, Vector4, type Matrix4 } from 'three'
import type { Skeleton } from './tree/grow.ts'
import { h01, noise1 } from './tree/math.ts'

export const period = 24
export const gusts = [
  [1.6, 0.08, 0.6, 1.2],
  [4.1, 0.75, 0.45, 1.3],
  [5.7, 1.05, 0.4, 1.4],
  [7.5, 1.2, 0.35, 1.5],
  [9.3, 0.95, 0.4, 1.4],
  [10.9, 0.7, 0.5, 1.3],
  [12.8, 0.45, 0.6, 1.4],
  [14.6, 0.55, 0.55, 1.5],
  [16.6, 0.45, 0.6, 1.5],
  [18.8, 0.26, 0.7, 1.6],
  [21, 0.1, 0.8, 1.6],
] as const

export const responses = {
  whippy: { amp: 1.45, lagA: 0.1, lagD: 0.3, exp: 1.35, from: 0, fq: 1.25, limb: 1.25, cloth: 1.2 },
  heavy: { amp: 0.85, lagA: 0.55, lagD: 1.3, exp: 2.6, from: 0.12, fq: 0.8, limb: 0.9, cloth: 1 },
  conifer: { amp: 0.95, lagA: 0.35, lagD: 0.6, exp: 1.5, from: 0.66, fq: 1, limb: 0.55, cloth: 0.6 },
  shrub: { amp: 1, lagA: 0.2, lagD: 0.5, exp: 1.4, from: 0, fq: 1, limb: 0, cloth: 1 },
  hero: { amp: 0, lagA: 0.9, lagD: 1.8, exp: 2, from: 0, fq: 0.62, limb: 0.18, cloth: 0.75 },
}
export type ResponseClass = keyof typeof responses
const classes: Record<string, ResponseClass> = {
  poplar: 'whippy',
  birch: 'whippy',
  lean: 'whippy',
  oak: 'heavy',
  spread: 'heavy',
  rust: 'heavy',
  autumn: 'heavy',
  linden: 'heavy',
  gold: 'heavy',
  pine: 'conifer',
  fir: 'conifer',
  teal: 'conifer',
  faded: 'conifer',
  shrub: 'shrub',
  shrubDry: 'shrub',
  hero: 'hero',
}
export function responseFor(species: string): ResponseClass {
  return Object.hasOwn(classes, species) ? classes[species] : 'heavy'
}

const smooth = (f: number) => f * f * (3 - 2 * f)

export type WindOptions = {
  direction: readonly [number, number]
  span: number
  strength: number
  preset: 'hillside' | 'loop'
  shed: boolean
}
export const defaults: WindOptions = {
  direction: [1, 0],
  span: 32,
  strength: 1,
  preset: 'loop',
  shed: true,
}
const wrap = (t: number) => t - period * Math.floor(t / period)
const seamStart = period - 3
function gust(time: number, lagA: number, lagD: number, loop: boolean) {
  let total = 0
  for (const [start, a, attack, decay] of gusts) {
    // Preserve each tail across the loop boundary, including the slow hero.
    const age = loop ? wrap(time - start) : time - start
    const rise = attack + lagA,
      fall = decay + lagD
    if (age < 0 || age > rise + 6 * fall) continue
    total += a * (age < rise ? smooth(age / rise) : Math.exp(-(age - rise) / fall))
  }
  return total
}

/** Project a world position on the wind axis. One span equals 1920 source units. */
export function createField(options: Partial<WindOptions> = {}) {
  const { direction, span, strength, preset, shed } = { ...defaults, ...options }
  const axis = new Vector2(...direction)
  if (
    !Number.isFinite(axis.length()) ||
    !axis.length() ||
    !Number.isFinite(span) ||
    span <= 0 ||
    !Number.isFinite(strength) ||
    strength < 0 ||
    (preset !== 'hillside' && preset !== 'loop')
  )
    throw new RangeError('Invalid wind options')
  axis.normalize()
  const loop = preset === 'loop'
  function clock(seconds: number) {
    const t = loop ? wrap(seconds) : seconds
    const mix = loop && t > seamStart ? smooth((t - seamStart) / (period - seamStart)) : 0
    return { t, mix }
  }
  function sample(distance: number, seconds: number, kind: ResponseClass = 'heavy') {
    const { t, mix } = clock(seconds)
    const { lagA, lagD } = responses[kind]
    const x = (distance / span) * 1920,
      u = t - (distance / span) * 0.8
    const base = (time: number) => 0.22 + 0.04 * Math.sin(time * 0.7 - x * 0.002)
    const turbulence = (time: number) => noise1(time * 2.2 + x * 0.006)
    let breeze = base(t),
      noise = turbulence(t)
    if (mix) {
      breeze += (base(t - period) - breeze) * mix
      noise += (turbulence(t - period) - noise) * mix
    }
    return {
      fast: (breeze + gust(u, 0, 0, loop)) * (1 + 0.12 * noise),
      slow: breeze + gust(u, lagA, lagD, loop),
    }
  }
  // Integrate from release on every seek. No dependence on the previous frame.
  function carry(distance: number, start: number, end: number) {
    if (end <= start) return 0
    const n = Math.ceil((end - start) * 30),
      dt = (end - start) / n
    let sum = 0
    for (let i = 0; i < n; i++) sum += 0.3 + sample(distance, start + (i + 0.5) * dt).fast
    return strength * sum * dt
  }
  return {
    axis,
    span,
    strength,
    shed,
    loop,
    clock,
    sample,
    carry,
    at(x: number, z: number, seconds: number, kind?: ResponseClass) {
      const { fast, slow } = sample(x * axis.x + z * axis.y, seconds, kind)
      return { fast: strength * fast, slow: strength * slow }
    },
  }
}
export type WindField = ReturnType<typeof createField>

// A small strip of the analytic field covers the crown. Vertex shaders sample
// it by projected world distance, avoiding 22 exponentials per leaf vertex.
export const halfSamples = 24
export const bursts = [2, 3, 4, 5].map((i) => gusts[i][0] + gusts[i][2])
export function treeWind(tree: Skeleton) {
  const kind = responseFor(tree.species),
    r = responses[kind]
  const {
    metres: m,
    envelope: { C, RX, RZ },
  } = tree
  const phase = h01(tree.seed * 13.7, 0) * Math.PI * 2
  const samples = new Float32Array((2 * halfSamples + 1) * 2)
  const flights = new Float32Array(bursts.length * 2)
  const uniforms = {
    windAxis: { value: new Vector2(1, 0) },
    windClock: { value: new Vector4(0, 0, 0, 1) }, // time, seam mix, strength, samples/metre
    windShape: { value: new Vector4(tree.height, RX * m, (C[0] - 337) * m, m) },
    windMotion: { value: new Vector4(r.fq, r.limb, r.cloth, phase) },
    windCurve: { value: new Vector4(r.from, r.exp, 0, kind === 'shrub' ? 1 : kind === 'hero' ? 2 : 0) },
    windStrip: { value: samples },
    windFlights: { value: flights },
  }
  function update(field: WindField, seconds: number, world: Matrix4, reduced = false) {
    if (!Number.isFinite(seconds)) throw new RangeError('Invalid wind time')
    const e = world.elements
    const { axis, strength } = field
    const distance = axis.x * e[12] + axis.y * e[14]
    const scale = world.getMaxScaleOnAxis()
    const reach = scale * m * (Math.max(RX, RZ) * 1.55 + Math.abs(C[0] - 337))
    const { t, mix } = field.clock(seconds)
    uniforms.windAxis.value.copy(axis)
    uniforms.windClock.value.set(t, mix, strength, halfSamples / Math.max(0.001, reach))
    if (!strength) {
      samples.fill(0)
      flights.fill(0)
      uniforms.windCurve.value.z = 0
      return
    }
    // The field varies slowly over a crown. Middle-distance trees sample
    // every fourth station and interpolate into the same shader layout.
    const stride = reduced ? 4 : 1
    for (let i = -halfSamples; i <= halfSamples; i += stride) {
      const { fast, slow } = field.sample(distance + (i * reach) / halfSamples, t, kind)
      const index = (i + halfSamples) * 2
      samples[index] = fast
      samples[index + 1] = slow
      if (index > 0)
        for (let j = 1; j < stride; j++) {
          const k = index - j * 2,
            a = j / stride
          samples[k] = fast + (samples[index - stride * 2] - fast) * a
          samples[k + 1] = slow + (samples[index - stride * 2 + 1] - slow) * a
        }
    }
    const sway = (s: number) => noise1(s * 0.4 * r.fq + phase)
    const drift = sway(t) * (1 - mix) + sway(t - period) * mix
    uniforms.windCurve.value.z =
      kind === 'hero'
        ? 0
        : Math.sin(phase * 3.1) * 0.01 * tree.height +
          r.amp * m * (26 * (samples[halfSamples * 2 + 1] - 0.22) + 2.2 * drift)
    flights.fill(0)
    if (!field.shed || kind === 'shrub') return
    for (const [i, peak] of bursts.entries()) {
      const start = peak + (distance / field.span) * 0.8
      const age = field.loop ? wrap(t - start) : t - start
      if (age <= 0 || age >= 5.15 || strength * field.sample(distance, start).fast < 0.8) continue
      flights[2 * i] = age
      if (age < 4.5) flights[2 * i + 1] = field.carry(distance, start, start + age)
    }
  }
  return { uniforms, update, kind }
}
export type TreeWind = ReturnType<typeof treeWind>

/** The parent of a cluster root is structural wood. Its offset about this
 * pivot is exactly zero, even if two clusters share the same junction. */
export function joint(tree: Skeleton, id: number): [number, number, number, number] {
  const cluster = tree.nodes[id].cluster
  if (cluster < 0) return [0, 0, 0, -1]
  const pivot = tree.nodes[tree.pivots.get(cluster)!]
  return [...pivot.position, h01(cluster * 0.37, tree.seed + 0.5)]
}
