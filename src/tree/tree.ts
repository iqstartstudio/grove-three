import { Group, InstancedMesh, Mesh, MeshBasicMaterial, ShaderMaterial, Vector3, type Camera } from 'three'
import { growSkeleton, type Skeleton } from './grow.ts'
import { getSpecies } from './species.ts'
import { treeWind, type TreeWind, type WindField } from '../wind.ts'
import { createWood } from './wood.ts'
import { branchStrips } from './reduced.ts'
import { createFoliage } from './foliage.ts'
import { bakeImpostor } from './impostor.ts'

export type TreeLevel = 'full' | 'reduced' | 'impostor'
export type TreeOptions = {
  seed?: number
  height?: number
  girth?: number
  lod?: TreeLevel | 'auto'
  /** Distances in multiples of nominal height. */
  distances?: readonly [number, number]
  initialLevel?: TreeLevel
}
function meshLevel(tree: Skeleton, reduced: boolean, girth?: number) {
  const spec = getSpecies(tree.species),
    motion = treeWind(tree)
  const tubes = reduced ? undefined : createWood(tree, motion)
  const wood = tubes ?? branchStrips(tree, motion, girth)
  tubes?.apply({
    bark: spec.bark,
    girth,
    details: true,
    wireframe: false,
    canopyShade: 1,
    sun: new Vector3(-0.55, 0.7, 0.55),
    step: tree.steps,
  })
  const leaves = createFoliage(tree, motion, reduced ? 8 : 1)
  leaves.mesh.material.uniforms.leafScale.value = reduced ? 2.52 : 1
  return {
    wood,
    leaves,
    dispose() {
      wood.dispose()
      leaves.dispose()
    },
  }
}
type Template = {
  tree: Skeleton
  refs: number
  full?: ReturnType<typeof meshLevel>
  reduced?: ReturnType<typeof meshLevel>
  impostor?: ReturnType<typeof bakeImpostor>
}
const templates = new Map<string, Template>()

// Shader uniforms that change each frame must remain private. The immutable
// geometry, masks, colour tables and branch attributes belong to the cache.
function instance(source: Mesh, motion: TreeWind) {
  function shader(mat: ShaderMaterial) {
    const copy = new ShaderMaterial({
      vertexShader: mat.vertexShader,
      fragmentShader: mat.fragmentShader,
      name: mat.name,
      side: mat.side,
      alphaTest: mat.alphaTest,
      uniforms: { ...mat.uniforms, ...motion.uniforms },
    })
    for (const key of ['useRim', 'useCore', 'canopyShade']) {
      if (copy.uniforms[key]) copy.uniforms[key] = { value: copy.uniforms[key].value }
    }
    return copy
  }
  const material = shader(source.material as ShaderMaterial)
  let mesh: Mesh
  if (source instanceof InstancedMesh) {
    const leaves = new InstancedMesh(source.geometry, material, 0)
    leaves.instanceMatrix = source.instanceMatrix.clone() as typeof leaves.instanceMatrix
    leaves.count = source.count
    leaves.boundingSphere = source.boundingSphere!.clone()
    mesh = leaves
  } else mesh = new Mesh(source.geometry, material)
  mesh.name = source.name
  mesh.customDepthMaterial = shader(source.customDepthMaterial as ShaderMaterial)
  mesh.castShadow = true
  return mesh
}
export function createTree(species: string, options: TreeOptions = {}) {
  const spec = getSpecies(species)
  const {
    seed = 0,
    height = spec.stems ? 2 : 8,
    girth = spec.girth,
    lod = 'auto',
    distances = [1.85, 5.4],
    initialLevel = 'full',
  } = options
  if (
    !Number.isFinite(height) ||
    height <= 0 ||
    (girth !== undefined && (!Number.isFinite(girth) || girth <= 0))
  )
    throw new RangeError('Invalid tree dimensions')
  if (!(distances[0] > 0 && distances[1] > distances[0])) throw new RangeError('Invalid LOD distances')
  const levels = ['full', 'reduced', 'impostor']
  if ((lod !== 'auto' && !levels.includes(lod)) || !levels.includes(initialLevel))
    throw new RangeError('Invalid LOD')
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Seed must be a uint32')
  const key = JSON.stringify([species, seed, girth])
  const shared: Template = templates.get(key) ?? { tree: growSkeleton(species, { seed }), refs: 0 }
  templates.set(key, shared)
  shared.refs++
  const tree = shared.tree,
    motion = treeWind(tree)
  const root = new Group(),
    content = new Group()
  root.name = species + ' ' + seed
  root.add(content)
  content.scale.setScalar(height / tree.height)
  const eye = new Vector3()
  let current: TreeLevel,
    dead = false,
    rim = true,
    core = true
  const meshes = new Map<TreeLevel, Mesh[]>()
  function lighting(r: boolean, c: boolean) {
    rim = r
    core = c
    if (current === 'impostor') return
    const [wood, leaf] = meshes.get(current)!
    ;(wood.material as ShaderMaterial).uniforms.canopyShade.value = c ? 1 : 0
    const u = (leaf.material as ShaderMaterial).uniforms
    u.useRim.value = r
    u.useCore.value = c
  }
  function show(level: TreeLevel) {
    if (current === level) return
    let pair = meshes.get(level)
    if (!pair) {
      if (level === 'impostor') {
        const proto = (shared.impostor ??= bakeImpostor(tree, girth))
        const plane = new Mesh(proto.mesh.geometry, proto.mesh.material.clone())
        plane.name = proto.mesh.name
        pair = [plane]
      } else {
        const proto = (shared[level] ??= meshLevel(tree, level === 'reduced', girth))
        pair = [instance(proto.wood.mesh, motion), instance(proto.leaves.mesh, motion)]
      }
      for (const item of pair) item.layers.enable(1)
      meshes.set(level, pair)
    }
    content.clear().add(...pair)
    current = level
    lighting(rim, core)
  }
  show(lod === 'auto' ? initialLevel : lod)
  return Object.assign(root, {
    species,
    seed,
    height,
    girth,
    lighting,
    currentLOD: () => current,
    update(field: WindField, seconds: number, camera?: Camera) {
      if (dead) return
      content.updateWorldMatrix(true, false)
      if (camera) {
        camera.getWorldPosition(eye)
        content.worldToLocal(eye)
        const distance = Math.hypot(eye.x, eye.y - tree.height * 0.42, eye.z) / tree.height
        if (lod === 'auto')
          show(
            distance < distances[0]
              ? 'full'
              : distance < distances[1] || Math.abs(eye.y) > Math.hypot(eye.x, eye.z)
                ? 'reduced'
                : 'impostor',
          )
      }
      if (current === 'impostor') {
        if (camera) {
          const plane = content.children[0] as Mesh
          const angle = Math.atan2(eye.x, eye.z)
          const view = Math.round((angle * 4) / Math.PI)
          plane.rotation.y = angle
          const material = plane.material as MeshBasicMaterial
          material.map = shared.impostor!.maps[((view % 4) + 4) % 4]
          plane.scale.x = Math.cos(((view - (((view % 4) + 4) % 4)) * Math.PI) / 4) < 0 ? -1 : 1
        }
      } else motion.update(field, seconds, content.matrixWorld, current === 'reduced')
    },
    dispose() {
      if (dead) return
      dead = true
      root.removeFromParent()
      root.clear()
      content.clear()
      for (const pair of meshes.values())
        for (const mesh of pair) {
          if (mesh instanceof InstancedMesh) mesh.dispose()
          ;(mesh.material as ShaderMaterial).dispose()
          mesh.customDepthMaterial?.dispose()
        }
      meshes.clear()
      if (--shared.refs === 0) {
        templates.delete(key)
        shared.full?.dispose()
        shared.reduced?.dispose()
        shared.impostor?.dispose()
      }
    },
  })
}
export type GroveTree = ReturnType<typeof createTree>
