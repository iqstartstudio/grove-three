// Adapted from Code Frames, copyright (c) 2026 Code Frames.
// MIT licence in LICENSE-Code-Frames.txt. Upstream revision 7e59cef.
export type V3 = [number, number, number]
export function rng(seed: number, variant = 0) {
  let a = (seed + variant * 7919) >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, { state: () => a })
}
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
export function vnoise3(x: number, y: number) {
  const h = (i: number, j: number) => {
    let t = Math.imul(i * 374761393 + j * 668265263, 1274126177)
    t ^= t >>> 15
    return ((t >>> 0) % 10000) / 10000
  }
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi,
    u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf)
  return (
    h(xi, yi) * (1 - u) * (1 - v) +
    h(xi + 1, yi) * u * (1 - v) +
    h(xi, yi + 1) * (1 - u) * v +
    h(xi + 1, yi + 1) * u * v
  )
}

// deterministic 0..1 hash of a position (picks each leaf's imperfection, each bark mark)
export const h01 = (x: number, y: number) => {
  const t = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return t - Math.floor(t)
}

export function noise1(x: number) {
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return (s - Math.floor(s)) * 2 - 1
  }
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f)
  return hash(i) * (1 - t) + hash(i + 1) * t
}
