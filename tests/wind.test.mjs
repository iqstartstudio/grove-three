import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { createField, treeWind, period, halfSamples, responseFor, responses, joint } from '../src/wind.ts'
import { growSkeleton } from '../src/tree/grow.ts'
import { createFoliage } from '../src/tree/foliage.ts'
import { createWood } from '../src/tree/wood.ts'
import { speciesIds } from '../src/tree/species.ts'

const near = (a, b, epsilon = 1e-12) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b)
test('hillside reproduces original wind and windLag, including off-screen positions', () => {
  // Samples from engine/anime/hillside/wind.ts in 7e59cef
  const field = createField({ preset: 'hillside', span: 1920 })
  for (const [x, t, kind, fast, slow] of [
    [-600, 1.25, 'hero', 0.24388029149530147, 0.2550223786289527],
    [720, 8.2, 'whippy', 1.7036159026256057, 1.8287661425472204],
    [1800, 17, 'heavy', 0.5739493891364835, 1.2502107947299375],
    [192, 12.7, 'conifer', 0.6296675668447363, 1.1649019415282933],
    [0, 8.05, 'shrub', 1.6579276304397006, 1.9366469722033661],
  ]) {
    const sample = field.at(x, 0, t, kind)
    near(sample.fast, fast)
    near(sample.slow, slow)
  }
  assert.deepEqual(new Set(speciesIds().map(responseFor)), new Set(Object.keys(responses)))
})
test('field follows the world axis and wraps without a step for all five classes', () => {
  const f = createField(),
    rotated = createField({ direction: [0, -3] })
  for (const kind of Object.keys(responses)) {
    for (const x of [-8, 0, 12, 160]) {
      const a = f.at(x, 4, 0, kind),
        b = rotated.at(7, -x, period - 1e-7, kind)
      near(a.fast, b.fast, 1e-5)
      near(a.slow, b.slow, 1e-5)
      assert.deepEqual(f.at(x, 0, 3.5, kind), rotated.at(55, -x, 51.5, kind))
    }
  }
  assert.deepEqual(createField({ strength: 0 }).at(7, 0, 8), { fast: 0, slow: 0 })
  for (const options of [{ span: 0 }, { strength: -1 }, { direction: [0, 0] }, { span: Infinity }]) {
    assert.throws(() => createField(options), RangeError)
  }
  near(f.carry(0, 5, 9), f.carry(0, 5, 7) + f.carry(0, 7, 9))
  assert.ok(f.carry(0, 6, 8) > f.carry(0, 0, 2))
})
test('absolute time updates reuse shader data, move depth passes and rewind exactly', () => {
  const world = new Matrix4().makeTranslation(7, 0, 2)
  const air = createField()
  for (const id of ['hero', 'oak', 'pine', 'shrub', 'birch']) {
    const tree = growSkeleton(id),
      wind = treeWind(tree)
    const wood = createWood(tree, wind),
      leaves = createFoliage(tree, wind)
    const u = wind.uniforms
    for (const { mesh } of [wood, leaves]) {
      assert.equal(mesh.material.vertexShader, mesh.customDepthMaterial.vertexShader)
      for (const [key, value] of Object.entries(u)) {
        assert.equal(mesh.material.uniforms[key], value)
        assert.equal(mesh.customDepthMaterial.uniforms[key], value)
      }
    }
    const read = () => JSON.stringify(u)
    wind.update(air, 8.5, world)
    const gust = read()
    near(u.windStrip.value[2 * halfSamples], air.at(7, 2, 8.5).fast, 1e-6)
    assert.equal(
      u.windFlights.value.some((v) => v > 0),
      id !== 'shrub',
    )
    if (id === 'hero') assert.equal(u.windCurve.value.z, 0)
    wind.update(air, 12, world)
    assert.notEqual(read(), gust)
    wind.update(air, 8.5 + period, world)
    assert.equal(read(), gust)
    wind.update(createField({ strength: 0 }), 6, world)
    assert.equal(u.windClock.value.z, 0)
    assert.ok(u.windFlights.value.every((v) => v === 0))
    wind.update(air, 8.5, world)
    assert.equal(read(), gust)
    let disposed = false
    wood.mesh.customDepthMaterial.addEventListener('dispose', () => {
      disposed = true
    })
    wood.dispose()
    leaves.dispose()
    assert.ok(disposed)
  }
})
test('animated leaf endpoints match wood ring centres and joints across all species', () => {
  for (const id of speciesIds()) {
    const tree = growSkeleton(id, { profile: 'source' })
    const wood = createWood(tree),
      leaves = createFoliage(tree, wood.wind)
    const { windCenter, windJoint } = wood.mesh.geometry.attributes
    const a = leaves.mesh.geometry.attributes
    const key = (attr, i) => [attr.getX(i), attr.getY(i), attr.getZ(i)].join(',')
    const jointKey = (attr, i) => key(attr, i) + ',' + attr.getW(i)
    const rings = new Map()
    for (let i = 0; i < windCenter.count; i++) rings.set(key(windCenter, i), jointKey(windJoint, i))
    for (let i = 0; i < a.anchorEnd.count; i++) {
      const start = key(a.anchorStart, i),
        end = key(a.anchorEnd, i)
      const k = jointKey(a.windJoint, i)
      assert.equal(rings.get(end), k, id + ' tip')
      assert.ok(
        rings.has(start) && (rings.get(start) === k || start === key(a.windJoint, i)),
        id + ' joint',
      )
    }
    for (const pivot of tree.pivots.values()) assert.ok(joint(tree, pivot)[3] < 0)
    wood.dispose()
    leaves.dispose()
  }
})
