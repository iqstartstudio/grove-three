import { Group, PerspectiveCamera, type Camera, type WebGLRenderer, type Scene } from 'three'
import { createField, type WindOptions } from '../wind.ts'
import { createGrassField } from './grass.ts'
import { createTerrain } from './terrain.ts'
import { vnoise3 } from '../tree/math.ts'
import { createProps } from './props.ts'
import { createSky } from './sky.ts'
import { createFinish, createMotes, defaults, type Effects } from './finish.ts'
import { forestSites, type ForestOptions } from './forest.ts'
import { createTree } from '../tree/tree.ts'
const shrubs = [
  [-4.1, -3.85, 1.03],
  [-3.05, -3.65, 0.63],
  [3.6, -3.3, 1.22],
  [4.95, -2.81, 0.86],
  [-3.72, 1.75, 0.86],
  [2.65, 2.65, 0.68],
  [0.42, -8.2, 0.79],
  [6.9, -6.34, 1.06],
] as const
const oak = [-3.98, -5.6, 5.55] as const
const region = { minX: -12, maxX: 12, minZ: -14, maxZ: 10 }

export type EnvironmentOptions = {
  seed?: number
  preset?: 'summer-afternoon' | 'summer' | 'autumn'
  quality?: 'high' | 'balanced' | 'low'
  wind?: Partial<WindOptions>
  forest?: ForestOptions
  grassCount?: number
  path?: boolean
  shrubs?: boolean
  sky?: boolean
  skySeed?: number
  camera?: Camera
}

export function presetEffects(quality: NonNullable<EnvironmentOptions['quality']>): Effects {
  if (quality === 'balanced') return { ...defaults, shadows: false, bloom: false, focus: false }
  return quality === 'low'
    ? { ...defaults, shadows: false, bloom: false, focus: false, motes: false, grain: false }
    : { ...defaults }
}

export function createEnvironment(options: EnvironmentOptions = {}) {
  const {
    seed = 42,
    path = true,
    shrubs: showBushes = true,
    forest = { count: 0 },
    preset = 'summer-afternoon',
    quality = 'high',
  } = options
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Seed must be a uint32')
  if (
    !['summer-afternoon', 'summer', 'autumn'].includes(preset) ||
    !['high', 'balanced', 'low'].includes(quality)
  )
    throw new RangeError('Unknown scene preset')
  const low = quality === 'low',
    autumn = preset === 'autumn'
  const count = options.grassCount ?? (low ? 16000 : 50000)
  const sites = showBushes ? [oak, ...shrubs] : [oak]
  const trees = forestSites(seed, forest, autumn)
  const scene = new Group()
  scene.name = autumn ? 'Autumn hillside' : 'Summer hillside'
  const fallback = new PerspectiveCamera()
  fallback.position.set(0, 2.38, 8.7)
  const fx = presetEffects(quality)
  let wind = createField({ shed: false, ...options.wind })
  // Soft contact shade is baked into the ground and grass at the same sites.
  function shade(x: number, z: number) {
    let amount = 0
    for (const [a, b, h] of sites) {
      const tree = h > 3
      const dx = (x - a) / h,
        dz = (z - b) / h
      const d = dx * dx + dz * dz
      if (d > 5) continue
      const k = tree ? 0.24 : 0.18
      const u = dx - k,
        v = dz + k
      const patch = Math.exp(-(u * u * 1.1 + v * v * 1.9) * (tree ? 7 : 1.15))
      amount += patch * (tree ? 0.63 : 0.92) + 0.7 * Math.exp(-d * (tree ? 115 : 3))
    }
    for (const p of trees) {
      const d = (x - p.x) ** 2 + (z - p.z) ** 2
      if (d < p.height * p.height) amount += 0.75 * Math.exp((-d * 16) / (p.height * p.height))
    }
    return Math.min(1, amount * (0.84 + 0.32 * vnoise3(x * 3, z * 3)))
  }
  const ground = createTerrain({ seed, path, shade })
  scene.add(ground)
  ground.surface.material.uniforms.autumn.value = autumn
  const plants = [
    ...sites.map(([x, z, height], i) => ({
      x,
      z,
      height,
      angle: i ? i * 0.91 : 0.1,
      seed: (seed + i * 17) >>> 0,
      species: i ? (autumn || i % 2 === 0 ? 'shrubDry' : 'shrub') : autumn ? 'autumn' : 'oak',
    })),
    ...trees,
  ].map(({ x, z, height, angle, seed, species }, i) => {
    const extra = i >= sites.length
    const plant = createTree(species, {
      seed,
      height,
      initialLevel: extra || low ? 'reduced' : 'full',
      distances: low
        ? [0.9, 3.4]
        : quality === 'balanced'
          ? extra
            ? [1.45, 12]
            : [3.2, 12]
          : extra
            ? [1.85, 5.4]
            : [16, 28],
    })
    plant.position.set(x, ground.heightAt(x, z)! - 0.035, z)
    plant.rotation.y = angle
    scene.add(plant)
    return plant
  })
  function grassAt(n: number) {
    const grass = createGrassField({
      terrain: ground,
      bounds: region,
      count: n,
      seed,
      shade,
      exclude: ground.trail.exclude,
      density(x, z) {
        const verge = ground.trail.distance(x, z)
        const farEdge = Math.min(12 - Math.abs(x), z + 14, 10 - z)
        return (
          Math.min(1, farEdge * 0.5) *
          (verge < 0.34 ? 1 : (0.62 + 0.38 * vnoise3(x * 1.2, z * 0.7)) * (z < -7 ? 0.59 : 1))
        )
      },
    })
    grass.season(autumn)
    scene.add(grass)
    return grass
  }
  let grass = grassAt(count)
  const props = createProps(ground)
  scene.add(props.group)
  for (const item of [...plants, props.group]) item.traverse((o) => o.layers.enable(1))

  const sky = options.sky === false ? null : createSky(options.skySeed ?? seed)
  const dust = createMotes(seed)
  if (sky) scene.add(sky.group)
  scene.add(dust.mesh)
  let time = 0,
    dead = false
  let finish: ReturnType<typeof createFinish> | undefined, owner: WebGLRenderer | undefined
  function update(seconds: number, camera: Camera = options.camera ?? fallback, flowers = true) {
    if (dead) throw new Error('Environment disposed')
    time = wind.clock(seconds).t
    if (sky) {
      sky.dome.material.uniforms.gradient.value = fx.sky
      sky.dome.material.uniforms.disc.value = fx.sun
      sky.deck.visible = fx.clouds
      sky.ridges.visible = fx.ridges
      sky.update(wind, seconds)
    }
    dust.mesh.visible = fx.motes
    if (fx.motes) dust.update(wind, seconds)
    props.fence.visible = fx.fence
    props.poles.visible = fx.poles
    if (fx.fence || fx.poles) props.update(wind, seconds)
    ground.surface.material.uniforms.contact.value = fx.contact
    ground.surface.material.uniforms.haze.value = fx.haze
    grass.lighting(fx.contact, fx.haze)
    grass.update(wind, seconds, camera, flowers, quality !== 'high')
    for (const plant of plants) {
      plant.lighting(fx.rim, fx.core)
      plant.update(wind, seconds, camera)
    }
  }
  const env = Object.assign(scene, {
    group: scene,
    ground,
    plants,
    props,
    sky,
    grass,
    fx,
    quality,
    autumn,
    update,
    setWind(field: ReturnType<typeof createField>) {
      wind = field
    },
    setCount(n: number) {
      const next = grassAt(n)
      grass.dispose()
      env.grass = grass = next
    },
    render(renderer: WebGLRenderer, world: Scene, camera: PerspectiveCamera) {
      if (dead) throw new Error('Environment disposed')
      if (owner !== renderer) {
        finish?.dispose()
        finish = createFinish(renderer)
        owner = renderer
      }
      finish!.render(world, camera, fx, wind, time, autumn, quality !== 'high')
      const { triangles, calls } = renderer.info.render
      return { triangles, calls }
    },
    dispose() {
      if (dead) return
      dead = true
      scene.removeFromParent()
      finish?.dispose()
      props.dispose()
      grass.dispose()
      ground.dispose()
      for (const p of plants) p.dispose()
      sky?.dispose()
      dust.dispose()
      scene.clear()
    },
  })
  return env
}
