import { createWood } from '../src/tree/wood.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Vector3 } from 'three'
import { growSkeleton } from '../src/tree/grow.ts'
import { speciesIds } from '../src/tree/species.ts'
import { woodPaths } from '../src/tree/paths.ts'
import { buildWoodGeometry } from '../src/tree/woodGeometry.ts'
import { createBarkMaterial, palettes, setPalette } from '../src/tree/bark.ts'

// Every oriented edge of a closed component must have exactly one reverse.
// Branches overlap at forks, so this is a closure check per swept path.
function checkClosed(g, name) {
  const index = g.index.array,
    n = g.drawRange.count,
    p = g.attributes.position
  const edges = new Map()
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  let degenerate = 0
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, index[i])
    b.fromBufferAttribute(p, index[i + 1])
    c.fromBufferAttribute(p, index[i + 2])
    if (b.sub(a).cross(c.sub(a)).lengthSq() === 0) degenerate++
    for (let j = 0; j < 3; j++) {
      const u = index[i + j],
        v = index[i + ((j + 1) % 3)]
      assert.ok(u < p.count && v < p.count && u !== v)
      const key = u * p.count + v,
        opposite = v * p.count + u
      if (!edges.delete(opposite)) {
        if (edges.has(key)) assert.fail(name + ' duplicate edge')
        edges.set(key, 1)
      }
    }
  }
  assert.equal(degenerate, 0, name + ' collapsed triangles')
  assert.equal(edges.size, 0, name + ' boundary edges')
}
function digest(g) {
  const h = createHash('sha256')
  for (const a of [g.index, ...Object.values(g.attributes)]) h.update(a.array)
  return h.digest('hex')
}
test('every tree edge is covered exactly once by connected wood paths', () => {
  for (const name of speciesIds()) {
    const tree = growSkeleton(name)
    const paths = woodPaths(tree)
    const covered = new Set()
    for (const { ids, sections } of paths) {
      assert.ok(sections.length > 1)
      for (let j = 1; j < ids.length; j++) {
        assert.equal(tree.nodes[ids[j]].parent, ids[j - 1])
        covered.add(ids[j])
      }
      for (const ring of sections) {
        assert.ok(ring.radius > 0)
        assert.ok(ring.sides >= 3 && ring.sides <= 12)
      }
      if (ids.length && ids[0] >= tree.fork)
        assert.deepEqual(sections[0].center.toArray(), tree.nodes[ids[0]].position)
    }
    assert.equal(covered.size, tree.nodes.length - 1)
    assert.equal(
      paths.reduce((n, p) => n + Math.max(0, p.ids.length - 1), 0),
      covered.size,
    )
  }
})
test('closed indexed tubes, finite attributes and unit normals for all species', () => {
  for (const id of speciesIds()) {
    const { geometry: g, rootCount } = buildWoodGeometry(growSkeleton(id))
    assert.equal(rootCount, id === 'hero' ? 4 : 0)
    assert.ok(g.boundingSphere.radius > 0)
    const normal = g.getAttribute('normal')
    const temp = new Vector3()
    for (const attribute of Object.values(g.attributes)) {
      assert.equal(attribute.count, normal.count)
      assert.ok(attribute.array.every(Number.isFinite), id)
    }
    for (let i = 0; i < normal.count; i++)
      assert.ok(Math.abs(temp.fromBufferAttribute(normal, i).length() - 1) < 1e-5)
    checkClosed(g, id)
    g.dispose()
  }
})
test('temporary end caps during growth, reverse scrub and reproducibility', () => {
  for (const id of ['hero', 'oak', 'pine', 'shrubDry']) {
    const tree = growSkeleton(id, { seed: 3 })
    const { geometry, reveal } = buildWoodGeometry(tree)
    const hash = digest(geometry)
    for (const s of [0, 1, 15, 20, 7, tree.steps - 1, tree.steps]) {
      reveal(s)
      checkClosed(geometry, id + ' ' + s)
    }
    assert.equal(digest(geometry), hash)
    const again = buildWoodGeometry(growSkeleton(id, { seed: 3 })).geometry
    assert.equal(digest(again), hash)
    again.dispose()
    geometry.dispose()
  }
})
test('girth affects only the trunk and its decoration, four roots intersect ground', () => {
  const tree = growSkeleton('hero')
  const original = woodPaths(tree),
    slim = woodPaths(tree, 1.2)
  assert.equal(original.length, slim.length)
  assert.ok(original[0].sections[0].radius > slim[0].sections[0].radius)
  for (let i = 1; i < original.length; i++) {
    if (original[i].kind === 'limb') assert.deepEqual(original[i].sections, slim[i].sections)
    if (original[i].kind === 'root') {
      assert.ok(original[i].sections[0].center.y > 0)
      assert.ok(original[i].sections.at(-1).center.y < 0)
    }
  }
  const material = createBarkMaterial('grey', 0)
  for (const name of Object.keys(palettes)) {
    setPalette(material, name)
    assert.deepEqual(
      material.uniforms.tones.value.map((c) => '#' + c.getHexString()),
      palettes[name],
    )
    assert.equal(material.uniforms.birch.value, name === 'birch')
  }
  material.dispose()
})

test('material changes reuse the mesh and replaced resources are released', () => {
  const tree = growSkeleton('hero')
  const wood = createWood(tree)
  const settings = { bark: 'birch', details: true, wireframe: false, sun: new Vector3(2, 3, 1), step: 0 }
  const { geometry, material } = wood.mesh
  let retired = 0
  geometry.addEventListener('dispose', () => retired++)
  material.addEventListener('dispose', () => retired++)
  wood.apply(settings)
  assert.equal(wood.mesh.geometry, geometry)
  assert.equal(retired, 0)
  assert.equal(material.uniforms.birch.value, true)
  wood.apply({ ...settings, girth: 1.2 })
  assert.notEqual(wood.mesh.geometry, geometry)
  assert.equal(retired, 1)
  wood.mesh.geometry.addEventListener('dispose', () => retired++)
  wood.dispose()
  assert.equal(retired, 3)
})
