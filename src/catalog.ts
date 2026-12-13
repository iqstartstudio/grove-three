import { speciesIds } from './tree/species.ts'

// The registry key, not the upstream study tree's internal ID, names each plate.
const images = import.meta.glob<string>('./references/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const labels: Record<string, string> = {
  oak: 'Study oak',
  spread: 'Spreading tree',
  lean: 'Leaning tree',
  rust: 'Red maple',
  hero: 'Hero tree',
  shrubDry: 'Dry shrub',
}
export const catalog = speciesIds().map((id, index) => {
  const image = images['./references/' + id + '.png']
  if (!image) throw new Error('Missing original for ' + id)
  return {
    id,
    name: labels[id] ?? id[0].toUpperCase() + id.slice(1),
    number: String(index + 1).padStart(2, '0'),
    image,
  }
})
