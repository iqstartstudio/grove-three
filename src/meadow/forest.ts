import { rng } from '../tree/math.ts'
import { getSpecies } from '../tree/species.ts'
import { createPath } from './terrain.ts'

export type ForestOptions = { count: number; mix?: Readonly<Record<string, number>> }
export type Site = { x: number; z: number; height: number; species: string; seed: number; angle: number }

// Jittered spacing along both verges, with a clear sight line through the valley.
// Apportion species before shuffling so small stands still match the requested mix.
export function forestSites(seed: number, options: ForestOptions, autumn = false) {
  const { count, mix = autumn ? { autumn: 7, rust: 2, faded: 1 } : { oak: 7, linden: 2, gold: 1 } } = options
  if (!Number.isSafeInteger(count) || count < 0 || count > 150)
    throw new RangeError('Use 0–150 forest trees on this hillside')
  const entries = Object.entries(mix).filter(([, w]) => w !== 0)
  let sum = 0
  for (const [id, w] of entries) {
    if (getSpecies(id).stems || !Number.isFinite(w) || w <= 0) throw new RangeError('Invalid forest mix')
    sum += w
  }
  if (!sum || !Number.isFinite(sum)) throw new RangeError('Expected positive species weights')
  const random = rng(9017, seed),
    trail = createPath(seed)
  const names: string[] = []
  for (let i = 0; i < count; i++) {
    let w = ((i + 0.5) * sum) / count
    names.push(entries.find(([, v]) => (w -= v) <= 0)![0])
    const j = Math.floor(random() * (i + 1))
    ;[names[i], names[j]] = [names[j], names[i]]
  }
  const sites: Site[] = []
  for (let i = 0; i < count; i++) {
    const species = names[i],
      height = 3.6 + random() * 3.2
    for (let attempt = 0; attempt < 3000; attempt++) {
      const x = random() * 49 - 24.5,
        z = random() * 38 - 25
      if (Math.hypot(x, z + 2) < 10 || Math.abs(x) < (z < -11 ? 4.5 : 9) || trail.distance(x, z) < 3.8)
        continue
      const gap = attempt < 400 ? 0.68 : 0.47
      if (sites.some((p) => Math.hypot(p.x - x, p.z - z) < gap * (p.height + height) * 0.5)) continue
      sites.push({
        species,
        x,
        z,
        height,
        seed: (seed + 31 + Math.floor(random() * 3)) >>> 0,
        angle: random() * Math.PI * 2,
      })
      break
    }
    if (sites.length !== i + 1) throw new RangeError('Could not place forest on this hillside')
  }
  return sites
}
