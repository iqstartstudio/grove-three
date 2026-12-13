import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { createTerrain } from '../src/meadow/terrain.ts'
import { createProps } from '../src/meadow/props.ts'
import { createRidges } from '../src/meadow/sky.ts'
import { createMotes } from '../src/meadow/finish.ts'
import { createField, period } from '../src/wind.ts'

test('all three conductors follow both ends of each moving span, with sag and no gaps', () => {
  const terrain = createTerrain()
  const set = createProps(terrain)
  assert.equal(set.posts.length, 12)
  assert.equal(set.feet.length, 7)
  for (const foot of [...set.feet, ...set.posts])
    assert.ok(Math.abs(terrain.heightAt(foot.x, foot.z) - foot.y - 0.08) < 1e-6)
  const field = createField({ direction: [0.7, 0.4] })
  const attr = set.wires.geometry.attributes.position
  const center = (span, k) => {
    const p = new Vector3()
    for (let i = 0; i < 5; i++) p.add(new Vector3().fromBufferAttribute(attr, (span * 25 + k) * 5 + i))
    return p.multiplyScalar(0.2)
  }
  for (const t of [2, 7.85, 11, 15, 23.9]) {
    set.update(field, t)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const s = i * 3 + j,
          a = set.joints[i][j],
          b = set.joints[i + 1][j]
        assert.ok(center(s, 0).distanceTo(a) < 1e-5)
        assert.ok(center(s, 24).distanceTo(b) < 1e-5)
        assert.ok(center(s, 12).y < (a.y + b.y) * 0.5 - 0.1)
      }
  }
  set.dispose()
  terrain.dispose()
})

test('rail, rag and wire motions seek and loop without accumulating state', () => {
  const props = createProps({ heightAt: () => 0, minX: -28, minZ: -28, maxX: 28, maxZ: 28 })
  const field = createField()
  const cloth = props.rag.geometry.attributes.position
  function state(t) {
    props.update(field, t)
    return [
      props.fence.children[0].instanceMatrix.array.slice(),
      cloth.array.slice(),
      props.wires.geometry.attributes.position.array.slice(),
    ]
  }
  const still = state(0),
    wind = state(8)
  assert.deepEqual(state(period), still)
  assert.deepEqual(state(8), wind)
  for (let i = 0; i < 3; i++) assert.notDeepEqual(still[i], wind[i])
  const height = () => cloth.getY(1) - cloth.getY(43)
  props.update(field, 1)
  const drop = height()
  props.update(field, 7.85)
  assert.ok(drop > height() + 0.25)
  const scene = new Group()
  scene.add(props.group)
  const resources = new Set()
  props.group.traverse((o) => {
    if (o.isMesh) {
      resources.add(o.geometry)
      resources.add(o.material)
      if (o.isInstancedMesh) resources.add(o)
    }
  })
  let released = 0
  for (const o of resources) o.addEventListener('dispose', () => released++)
  props.dispose()
  assert.equal(released, resources.size)
  assert.equal(scene.children.length, 0)
})
test('ridge and dust generation repeats for a seed and releases buffers', () => {
  const a = createRidges(42),
    b = createRidges(42)
  assert.deepEqual(a.geometry.attributes.position.array, b.geometry.attributes.position.array)
  assert.ok(a.geometry.attributes.position.array.every(Number.isFinite))
  const dust = createMotes(42)
  const wind = createField()
  dust.update(wind, period)
  assert.equal(dust.mesh.material.uniforms.clock.value, 0)
  let disposed = 0
  for (const m of [a, b, dust.mesh]) {
    m.material.addEventListener('dispose', () => disposed++)
    m.geometry.addEventListener('dispose', () => disposed++)
  }
  dust.dispose()
  for (const m of [a, b]) {
    m.geometry.dispose()
    m.material.dispose()
  }
  assert.equal(disposed, 6)
})
