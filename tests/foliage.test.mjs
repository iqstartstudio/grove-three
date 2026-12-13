import { Vector3, Matrix4, Group } from 'three'
import { canopy } from '../src/tree/leaves.ts'
import { getSpecies, speciesIds } from '../src/tree/species.ts'
import { createFoliage } from '../src/tree/foliage.ts'
import { makeRamps, makeLeafMasks, RAMPS, rampNames } from '../src/tree/leafTextures.ts'
import { woodPaths } from '../src/tree/paths.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { growSkeleton } from '../src/tree/grow.ts'
import { growLeaves } from '../src/tree/leaves.ts'

const fixtures = JSON.parse(readFileSync(new URL('source.json', import.meta.url), 'utf8'))
test('ordered twig leaf samples match Code Frames 7e59cef', () => {
  const failures = []
  for (const record of fixtures) {
    const tree = growSkeleton(record.species, { seed: record.seed, profile: 'source' })
    const leaves = growLeaves(tree)
    const samples = leaves.map((l) => [
      ...l.raw,
      l.size,
      l.angle,
      l.value,
      tree.nodes[l.node].cluster,
      l.accent,
    ])
    const digest = createHash('sha256').update(JSON.stringify(samples)).digest('hex')
    if (leaves.length !== record.leaves || digest !== record.leafHash)
      failures.push(record.species + ' ' + record.seed + ' ' + leaves.length)
  }
  assert.deepEqual(failures, [])
})

test('all canopy instances are attached to visible wood, including the sprays', () => {
  for (const id of speciesIds()) {
    const tree = growSkeleton(id)
    const { nodes } = tree
    const paths = woodPaths(tree).filter((p) => p.kind === 'spray')
    const samples = canopy(tree)
    const foliage = createFoliage(tree)
    const { mesh } = foliage
    assert.equal(mesh.count, samples.length)
    assert.equal(mesh.material.transparent, false)
    assert.ok(mesh.material.alphaTest > 0 && mesh.castShadow)
    const { bentNormal, clusterPivot, leafData, leafForm } = mesh.geometry.attributes
    for (const attr of [bentNormal, clusterPivot, leafData, leafForm, mesh.instanceMatrix]) {
      assert.equal(attr.count, mesh.count)
      assert.ok(attr.array.every(Number.isFinite))
    }
    const pos = new Vector3(),
      base = new Vector3(),
      end = new Vector3(),
      matrix = new Matrix4()
    let last = -1
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i]
      const node = nodes[sample.node]
      assert.ok(sample.step >= last && sample.step >= node.step && sample.step <= tree.steps)
      last = sample.step
      assert.ok(sample.t >= 0 && sample.t <= 1)
      if (sample.sprayTip) {
        end.fromArray(tree.toWorld(sample.sprayTip))
        base.fromArray(node.position)
        assert.ok(
          paths.some(
            (p) =>
              p.sections[0].step === sample.step &&
              p.sections[0].center.equals(base) &&
              p.sections[1].center.equals(end),
          ),
        )
      } else {
        base.fromArray(nodes[node.parent].position)
        end.fromArray(node.position)
      }
      mesh.getMatrixAt(i, matrix)
      assert.ok(pos.setFromMatrixPosition(matrix).distanceTo(base.lerp(end, sample.t)) < 1e-5)
      assert.ok(Math.abs(pos.fromBufferAttribute(bentNormal, i).length() - 1) < 1e-5)
      assert.ok(matrix.determinant() > 0)
      const pivot = sample.sprayTip ? node : nodes[tree.pivots.get(node.cluster)]
      assert.ok(pos.fromBufferAttribute(clusterPivot, i).distanceTo(base.fromArray(pivot.position)) < 1e-5)
    }
    const settings = {
      sun: new Vector3(-1, 2, 1),
      scale: 1,
      ramp: getSpecies(id).leaf,
      rim: true,
      core: true,
    }
    for (const step of [0, Math.floor(tree.steps * 0.6), 1, tree.steps]) {
      const counts = foliage.apply({ ...settings, step })
      assert.equal(mesh.count, samples.filter((l) => l.step <= step).length)
      assert.equal(counts.twigs, samples.filter((l) => l.step <= step && l.layer === 'twig').length)
    }
    foliage.dispose()
  }
})
test('seeded attributes repeat, changes reuse geometry, and all owned resources are disposed', () => {
  const tree = growSkeleton('oak', { profile: 'source' })
  const a = createFoliage(tree),
    b = createFoliage(tree)
  const { mesh } = a,
    scene = new Group()
  scene.add(mesh)
  const u = mesh.material.uniforms
  const resources = [
    mesh,
    mesh.geometry,
    mesh.material,
    mesh.customDepthMaterial,
    u.ramps.value,
    u.masks.value,
  ]
  let freed = 0
  for (const r of resources) r.addEventListener('dispose', () => freed++)
  a.apply({ step: 5, scale: 0.91, ramp: 'teal', sun: new Vector3(3, 1, 2), rim: false, core: false })
  assert.equal(mesh.geometry, resources[1])
  assert.equal(u.useRim.value, false)
  assert.equal(mesh.customDepthMaterial.uniforms.leafScale.value, 0.91)
  assert.deepEqual(mesh.instanceMatrix.array, b.mesh.instanceMatrix.array)
  for (const [k, attr] of Object.entries(mesh.geometry.attributes))
    assert.deepEqual(attr.array, b.mesh.geometry.attributes[k].array)
  assert.equal(freed, 0)
  a.dispose()
  assert.equal(freed, resources.length)
  assert.equal(scene.children.length, 0)
  b.dispose()
})
test('all ten palettes reproduce their nine bands and the four cutout layers differ', () => {
  const ramps = makeRamps(),
    masks = makeLeafMasks()
  assert.equal(rampNames.length, 10)
  const { width, data } = ramps.image
  for (const [row, name] of rampNames.entries()) {
    for (const [band, v] of [0.05, 0.2, 0.34, 0.45, 0.54, 0.62, 0.71, 0.82, 0.96].entries()) {
      const i = 4 * (row * width + Math.round(v * (width - 1)))
      assert.equal('#' + Buffer.from(data.slice(i, i + 3)).toString('hex'), RAMPS[name][band])
    }
  }
  const shapes = new Set(),
    mask = masks.image
  for (let i = 0; i < mask.depth; i++) {
    const n = mask.width * mask.height
    const bytes = mask.data.slice(n * i, n * (i + 1))
    assert.ok(bytes.includes(0) && bytes.includes(255))
    shapes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(shapes.size, 4)
  ramps.dispose()
  masks.dispose()
})
