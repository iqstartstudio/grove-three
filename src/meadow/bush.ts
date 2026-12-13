import { Group, Vector3 } from 'three'
import { createWood } from '../tree/wood.ts'
import { createFoliage } from '../tree/foliage.ts'
import { growSkeleton } from '../tree/grow.ts'
import { getSpecies } from '../tree/species.ts'
import { treeWind, type WindField } from '../wind.ts'

export function createBush(
  species: 'shrub' | 'shrubDry' = 'shrub',
  options: { seed?: number; height?: number } = {},
) {
  if (!getSpecies(species).stems) throw new RangeError('Expected a shrub species')
  return createPlant(species, options)
}

export function createPlant(species: string, options: { seed?: number; height?: number }) {
  const tree = growSkeleton(species, options),
    sp = getSpecies(species)
  const group = new Group()
  group.name = species + ' ' + tree.seed
  const motion = treeWind(tree)
  const wood = createWood(tree, motion),
    leaves = createFoliage(tree, motion)
  const sun = new Vector3(-0.55, 0.7, 0.55),
    step = tree.steps
  wood.apply({ bark: sp.bark, details: true, wireframe: false, canopyShade: 1, sun, step })
  leaves.apply({ ramp: sp.leaf, scale: 1, rim: true, core: true, sun, step })
  group.add(wood.mesh, leaves.mesh)
  return Object.assign(group, {
    lighting(rim: boolean, core: boolean) {
      leaves.mesh.material.uniforms.useRim.value = rim
      leaves.mesh.material.uniforms.useCore.value = core
      wood.mesh.material.uniforms.canopyShade.value = core ? 1 : 0
    },
    update(field: WindField, seconds: number) {
      group.updateWorldMatrix(true, false)
      motion.update(field, seconds, group.matrixWorld)
    },
    dispose() {
      group.removeFromParent()
      wood.dispose()
      leaves.dispose()
    },
  })
}
