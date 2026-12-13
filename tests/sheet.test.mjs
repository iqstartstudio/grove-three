import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { Vector3 } from 'three'
import { frameFor, sheetModel } from '../src/sheetModel.ts'
import { speciesIds, getSpecies } from '../src/tree/species.ts'

test('every registry entry has an original 720 by 1280 RGBA plate', () => {
  const dir = new URL('../src/references/', import.meta.url)
  assert.deepEqual(
    readdirSync(dir).sort(),
    speciesIds()
      .map((id) => id + '.png')
      .sort(),
  )
  const unique = new Set()
  for (const id of speciesIds()) {
    const png = readFileSync(new URL(id + '.png', dir))
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
    assert.equal(png.readUInt32BE(16), 720)
    assert.equal(png.readUInt32BE(20), 1280)
    assert.equal(png[25], 6)
    unique.add(png.subarray(-80).toString('hex'))
  }
  assert.equal(unique.size, 16)
})

test('front projections align the painted origin and crown with the original at every sheet size', () => {
  for (const id of speciesIds()) {
    const model = sheetModel(id)
    const { scene, camera } = model
    assert.equal(scene.children.length, 2)
    assert.ok(scene.children[1].isInstancedMesh && scene.children[1].count > 0)
    const sp = getSpecies(id)
    const m = (sp.stems ? 2 : 8) / (1066 - sp.cy + sp.ryT)
    for (const [width, height] of [
      [172, 205],
      [310, 260],
      [134, 112],
    ]) {
      const frame = frameFor(width, height)
      model.project(width, height, 0, 0)
      for (const [x, y] of [
        [337, 1066],
        [sp.cx ?? 333, sp.cy],
        [150, 430],
      ]) {
        const p = new Vector3((x - 337) * m, (1066 - y) * m, 0).project(camera)
        assert.ok(Math.abs(((p.x + 1) * width) / 2 - (frame.left + frame.pixels * x)) < 1e-5, id)
        assert.ok(Math.abs(((1 - p.y) * height) / 2 - (frame.top + frame.pixels * y)) < 1e-5, id)
      }
      for (const [yaw, pitch] of [
        [Math.PI / 2, 0],
        [0, Math.PI / 2 - 0.0001],
      ]) {
        model.project(width, height, yaw, pitch)
        assert.ok(camera.matrixWorld.elements.every(Number.isFinite))
        const p = new Vector3(0, frame.center * m, 0).project(camera)
        assert.ok(Math.abs(p.x) + Math.abs(p.y) < 1e-5)
      }
    }
    model.dispose()
    assert.equal(scene.children.length, 0)
  }
})
