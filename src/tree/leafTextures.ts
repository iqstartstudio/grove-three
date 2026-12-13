// Palettes and leafPath control points adapted from Code Frames (c) 2026.
// MIT licence in LICENSE-Code-Frames.txt.
import {
  DataTexture,
  DataArrayTexture,
  RedFormat,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from 'three'
import type { RampName } from './species.ts'

export const RAMPS: Record<RampName, string[]> = {
  green: [
    '#22314c',
    '#1f4053',
    '#234c5a',
    '#295851',
    '#2f6548',
    '#386f42',
    '#407a3c',
    '#4d8a40',
    '#5e9a49',
  ],
  lime: ['#1f3446', '#20474f', '#275a54', '#30694d', '#3d7a45', '#4f8c42', '#64a046', '#7eb44e', '#9ac85c'],
  deep: ['#1a2638', '#1a3341', '#1d3f46', '#214a44', '#27553f', '#2e603b', '#376b38', '#427a3b', '#518942'],
  teal: ['#1f2b40', '#21394a', '#254a52', '#2b5a58', '#336a5c', '#3d7a5e', '#4a8a62', '#5a9a6a', '#6caa76'],
  olive: [
    '#2b3040',
    '#353f40',
    '#444e3f',
    '#53603f',
    '#636e40',
    '#737c44',
    '#838a4a',
    '#959854',
    '#a9a862',
  ],
  gold: ['#2a3342', '#2f4648', '#3a5a46', '#4c6c40', '#687c3c', '#8a903c', '#aaa242', '#c6b44e', '#dcc45e'],
  autumn: [
    '#2c2534',
    '#3c2c32',
    '#52362e',
    '#6a422c',
    '#82502c',
    '#9a6030',
    '#b07436',
    '#c48a42',
    '#d6a052',
  ],
  rust: ['#2c2432', '#3e2a30', '#56302c', '#6e3a2a', '#86462a', '#9c542c', '#b06432', '#c2783c', '#d28e4a'],
  faded: [
    '#2e2c36',
    '#3c3a3a',
    '#4f4a3e',
    '#625a44',
    '#746a4a',
    '#857a52',
    '#968a5c',
    '#a79a68',
    '#b8aa78',
  ],
  pine: ['#18253a', '#1b313c', '#1f3d40', '#244a42', '#2a5644', '#326246', '#3c6e4a', '#477b4e', '#548856'],
}
const RSTOPS = [0, 0.15, 0.28, 0.4, 0.5, 0.58, 0.66, 0.76, 0.88]

export const rampNames = Object.keys(RAMPS) as RampName[]

/** Precompute the nine cel bands in sRGB, as in the 2D painter. */
export function makeRamps() {
  const width = 512
  const texels = new Uint8Array(width * rampNames.length * 4)
  for (const [row, name] of rampNames.entries()) {
    const colors = RAMPS[name].map((hex) => parseInt(hex.slice(1), 16))
    for (let x = 0; x < width; x++) {
      const offset = (row * width + x) * 4
      for (let c = 0; c < 3; c++) {
        const channel = (i: number) => (colors[i] >> ((2 - c) * 8)) & 255
        let value = channel(0)
        for (let i = 1; i < 9; i++) {
          const t = Math.max(0, Math.min(1, (x / (width - 1) - RSTOPS[i] + 0.025) / 0.05))
          value += (channel(i) - value) * t * t * (3 - 2 * t)
        }
        texels[offset + c] = Math.round(value)
      }
      texels[offset + 3] = 255
    }
  }
  const texture = new DataTexture(texels, width, rampNames.length)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

// Coordinates are in units of leaf half-length and width. Aspect, including
// the 1.5x length and 0.3 width of pine needles, is set per instance.
function leafPath(kind: number) {
  const path: [number, number][] = [[-0.8, 0]]
  function quad(cx: number, cy: number, x: number, y: number) {
    const [a, b] = path[path.length - 1]
    for (let j = 1; j <= 32; j++) {
      const t = j / 32,
        u = 1 - t
      path.push([u * u * a + 2 * u * t * cx + t * t * x, u * u * b + 2 * u * t * cy + t * t * y])
    }
  }
  if (kind === 2) {
    quad(-0.2, -0.75, -0.05, -0.62)
    path.push([0.15, -0.18])
    quad(0.55, -0.55, 1, 0)
  } else quad(-0.1, kind === 1 ? -1.89 : -1.4, 1, 0)
  if (kind === 3) path.push([0.62, 0.08], [0.82, 0.5])
  quad(-0.1, kind === 1 ? 1.05 : 1.4, -0.8, 0)
  return path
}

/** Scan-convert the quadratic outlines without a browser canvas. Array layers
 * give each shape independent mip levels, avoiding bleed between silhouettes. */
export function makeLeafMasks() {
  const side = 128
  const pixels = new Uint8Array(side * side * 4)
  for (let kind = 0; kind < 4; kind++) {
    const path = leafPath(kind)
    for (let j = 0; j < side; j++) {
      const y = 1 - (2 * (j + 0.5)) / side
      const hits: number[] = []
      for (let i = 1; i < path.length; i++) {
        const [a, b] = path[i - 1],
          [c, d] = path[i]
        if (b > y !== d > y) hits.push((a + ((c - a) * (y - b)) / (d - b) + 0.8) / 1.8)
      }
      hits.sort((a, b) => a - b)
      const row = (kind * side + j) * side
      for (let k = 0; k < hits.length; k += 2)
        pixels.fill(255, row + Math.round(hits[k] * side), row + Math.round(hits[k + 1] * side))
    }
  }
  const mask = new DataArrayTexture(pixels, side, side, 4)
  mask.format = RedFormat
  mask.magFilter = LinearFilter
  mask.minFilter = LinearMipmapLinearFilter
  mask.generateMipmaps = true
  mask.needsUpdate = true
  return mask
}
