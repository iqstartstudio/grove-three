import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { createTree, createEnvironment, createField, registerSpecies, speciesIds } from '../src/index.ts'
import { forestSites } from '../src/meadow/forest.ts'
import { createPath } from '../src/meadow/terrain.ts'

test('all three tree levels share buffers, never wind state, and release resources on last disposal', () => {
  const a = createTree('oak', { seed: 3, height: 8, girth: 1.9 })
  const b = createTree('oak', { seed: 3, height: 6, girth: 1.9 })
  const field = createField()
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  scene.add(a, b)
  const disposed = []
  let leaves = 0
  for (const [z, level] of [
    [5, 'full'],
    [19, 'reduced'],
    [60, 'impostor'],
  ]) {
    camera.position.set(0, 3, z)
    a.update(field, 2, camera)
    b.update(field, 7, camera)
    assert.equal(a.currentLOD(), level)
    assert.equal(b.currentLOD(), level)
    const A = a.children[0].children,
      B = b.children[0].children
    for (const [i, item] of A.entries()) {
      assert.equal(item.geometry, B[i].geometry)
      assert.notEqual(item.material, B[i].material)
      item.geometry.addEventListener('dispose', () => disposed.push(level))
    }
    if (level === 'impostor') {
      assert.ok(A[0].material.map.image.data.some((v) => v > 0))
      assert.equal(A[0].geometry.index.count, 6)
    } else {
      assert.notEqual(A[1].material.uniforms.windClock.value.x, B[1].material.uniforms.windClock.value.x)
      assert.equal(A[0].material.uniforms.windClock, A[1].material.uniforms.windClock)
      if (z === 5) leaves = A[1].count
      else {
        assert.equal(A[1].count, Math.ceil(leaves / 8))
        assert.ok(A[1].material.uniforms.leafScale.value > 2)
        assert.ok(A[0].geometry.index.count > 0)
      }
    }
  }
  a.dispose()
  a.dispose()
  assert.deepEqual(disposed, [])
  camera.position.z = 1
  b.update(field, 3, camera)
  assert.equal(b.currentLOD(), 'full')
  b.dispose()
  assert.deepEqual(disposed, ['full', 'full', 'reduced', 'reduced', 'impostor'])
  assert.equal(scene.children.length, 0)
})
test('forest weights and trail clearance repeat with the seed', () => {
  const opts = { count: 50, mix: { oak: 0.7, linden: 0.2, gold: 0.1 } }
  const layout = forestSites(42, opts),
    trail = createPath(42)
  assert.deepEqual(layout, forestSites(42, opts))
  assert.notDeepEqual(layout, forestSites(43, opts))
  assert.deepEqual(
    ['oak', 'linden', 'gold'].map((id) => layout.filter((p) => p.species === id).length),
    [35, 10, 5],
  )
  for (const p of layout) assert.ok(trail.distance(p.x, p.z) > 3.8)
  assert.throws(() => forestSites(42, { count: 2, mix: { oak: -1 } }))
  assert.throws(() => createTree('oak', { distances: [5, 3] }))
})
test('autumn environment works without a DOM when the sky is disabled and releases the whole graph', () => {
  const env = createEnvironment({ preset: 'autumn', sky: false, quality: 'low', forest: { count: 10 } })
  assert.equal(env.group, env)
  assert.equal(env.grass.count, 16000)
  assert.equal(env.plants.length, 19)
  assert.ok(env.plants.slice(1, 9).every((p) => p.species === 'shrubDry'))
  assert.deepEqual([...new Set(env.plants.slice(9).map((p) => p.species))].sort(), [
    'autumn',
    'faded',
    'rust',
  ])
  const scene = new Scene()
  scene.add(env.group)
  env.update(4.1)
  const grass = env.grass
  env.setCount(50000)
  assert.equal(grass.parent, null)
  assert.equal(env.grass.count, 50000)
  env.update(7.85)
  env.dispose()
  env.dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(env.children.length, 0)
})
test('custom and built-in species support reduced crowns even with sparse twig clusters', () => {
  registerSpecies('custom', { rx: 210, ryT: 270, ryB: 220, cy: 530, fork: 810 })
  for (const id of speciesIds()) {
    const tree = createTree(id, { seed: 74, lod: 'reduced' })
    const normals = tree.children[0].children[1].geometry.getAttribute('bentNormal')
    assert.ok(normals.count > 0 && normals.array.every(Number.isFinite))
    tree.dispose()
  }
})
