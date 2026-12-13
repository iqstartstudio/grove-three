import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, PlaneGeometry, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { createTerrain } from '../src/meadow/terrain.ts'
import { meshSurface, scatter } from '../src/meadow/scatter.ts'
import { createGrassField } from '../src/meadow/grass.ts'
import { createBush } from '../src/meadow/bush.ts'
import { createField } from '../src/wind.ts'
const bounds = { minX: -12, maxX: 12, minZ: -14, maxZ: 10 }
test('terrain height interpolation matches the rendered triangles and all 50k roots respect the trail', () => {
  const terrain = createTerrain(),
    ray = new Raycaster()
  terrain.surface.updateMatrixWorld()
  for (const [x, z] of [
    [-7.225, -6.232],
    [1.256, 1.75],
    [-3.229, 2.3],
    [0, 0],
    [10.4, -11.48],
  ]) {
    ray.set(new Vector3(x, 25, z), new Vector3(0, -1, 0))
    const [hit] = ray.intersectObject(terrain.surface)
    assert.ok(Math.abs(hit.point.y - terrain.heightAt(x, z)) < 1e-5)
  }
  const plot = scatter({ terrain, bounds, count: 50000 })
  assert.equal(plot.count, 50000)
  assert.ok(plot.chunks.size > 10)
  const expected = [0.74, 0.16, 0.065, 0.035]
  for (const [i, n] of plot.kinds.entries()) assert.ok(Math.abs(n / 50000 - expected[i]) < 0.01)
  for (const blades of plot.chunks.values())
    for (const b of blades) {
      assert.ok(!terrain.trail.exclude(b.x, b.z))
      assert.equal(b.y, terrain.heightAt(b.x, b.z))
      assert.ok(b.height > 0 && b.flex >= 0.2 && b.flex <= 0.45)
    }
  for (let i = 0; i < terrain.stones.count; i++) {
    const p = i * 16,
      a = terrain.stones.instanceMatrix.array
    assert.ok(terrain.trail.exclude(a[p + 12], a[p + 14]))
  }
  terrain.dispose()
})
test('scatter supports transformed terrain meshes, both masks, and deterministic tufts', () => {
  const mesh = new Mesh(new PlaneGeometry(4, 4, 4, 4))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(12, 3, 7)
  const surface = meshSurface(mesh)
  assert.ok(Math.abs(surface.heightAt(13, 6) - 3) < 1e-8)
  assert.equal(surface.heightAt(35, 4), undefined)
  const options = {
    terrain: mesh,
    count: 300,
    seed: 42,
    density: (x) => (x > 12 ? 1 : 0),
    exclude: (_, z) => z < 7,
  }
  const sample = scatter(options)
  assert.equal(sample.count, 300)
  assert.deepEqual(scatter(options), sample)
  assert.notDeepEqual(scatter({ ...options, seed: 7 }), sample)
  assert.equal(scatter({ ...options, density: () => 0 }).count, 0)
  for (const b of [...sample.chunks.values()].flat()) {
    assert.ok(b.x > 12 && b.z >= 7 && Math.abs(b.y - 3) < 1e-7)
  }
  mesh.geometry.dispose()
  mesh.material.dispose()
})
test('grass LOD retains curved stems, paired flowers and the shared time field, then frees all draws', () => {
  const terrain = createTerrain({ path: false })
  assert.equal(terrain.stones.count, 0)
  const grass = createGrassField({ terrain, bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, count: 3000 })
  const wind = createField(),
    camera = new PerspectiveCamera()
  const [blade, flower, seed] = grass.children
  const scene = new Group()
  scene.add(grass, terrain)
  grass.update(wind, 7.85, camera)
  assert.equal(blade.geometry.drawRange.count, 24)
  assert.equal(blade.geometry.instanceCount, 3000)
  assert.equal(flower.geometry.instanceCount, grass.kinds[3])
  assert.equal(seed.geometry.instanceCount, grass.kinds[2])
  assert.equal(blade.material.uniforms.breeze, flower.material.uniforms.breeze)
  const data = blade.material.uniforms.speeds.value.slice()
  camera.position.z = 11
  grass.update(wind, 2, camera, false)
  assert.equal(blade.geometry.drawRange.count, 12)
  assert.ok(!flower.visible && seed.visible)
  assert.notDeepEqual(blade.material.uniforms.speeds.value, data)
  camera.position.z = 25
  grass.update(wind, 7.85, camera)
  assert.equal(blade.geometry.instanceCount, 1500)
  assert.ok(!seed.visible && !flower.visible)
  assert.deepEqual(blade.material.uniforms.speeds.value, data)
  let freed = 0
  for (const item of [...grass.children, ...terrain.children]) {
    item.geometry.addEventListener('dispose', () => freed++)
    item.material.addEventListener('dispose', () => freed++)
  }
  grass.dispose()
  terrain.dispose()
  assert.equal(freed, 10)
  assert.equal(scene.children.length, 0)
})
test('green and dry bush owners keep one moving cloth response for all stems and leaves', () => {
  for (const id of ['shrub', 'shrubDry']) {
    const bush = createBush(id, { seed: 13, height: 1.1 })
    const [wood, leaves] = bush.children
    bush.position.set(1, 0, 2)
    bush.update(createField(), 8.4)
    const u = wood.material.uniforms
    assert.equal(u.windCurve.value.w, 1)
    assert.equal(u.windClock, leaves.material.uniforms.windClock)
    assert.ok(u.windFlights.value.every((x) => x === 0))
    bush.dispose()
    assert.equal(bush.children.length, 0)
  }
})
