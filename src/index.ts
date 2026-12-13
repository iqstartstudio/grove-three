/** Grove public API. No viewer setup or DOM work at import time. */
export { createTree, type TreeOptions, type TreeLevel, type GroveTree } from './tree/tree.ts'
export { getSpecies, registerSpecies, speciesIds, type Species } from './tree/species.ts'
export { createBush } from './meadow/bush.ts'
export { createGrassField } from './meadow/grass.ts'
export type { GrassOptions } from './meadow/scatter.ts'
export { createTerrain, createPath, type Surface, type Mask } from './meadow/terrain.ts'
export { createField, type WindOptions, type WindField, period } from './wind.ts'
export { createEnvironment, type EnvironmentOptions } from './meadow/environment.ts'
export type { ForestOptions } from './meadow/forest.ts'
export type { Effects } from './meadow/finish.ts'
import { createSky as sky } from './meadow/sky.ts'
import { createProps as props } from './meadow/props.ts'
import type { Surface } from './meadow/terrain.ts'
export function createSky(seed = 42) {
  const asset = sky(seed)
  return Object.assign(asset.group, asset)
}
export function createProps(terrain: Surface) {
  const asset = props(terrain)
  return Object.assign(asset.group, asset)
}
export { exportGLB } from './export.ts'
