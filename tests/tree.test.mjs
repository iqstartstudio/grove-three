import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createDebugTree } from '../src/tree/debug.ts'
import { growSkeleton } from '../src/tree/grow.ts'
import { speciesIds, getSpecies, registerSpecies } from '../src/tree/species.ts'
import { rng, h01, noise1, vnoise3 } from '../src/tree/math.ts'

const reference = JSON.parse(readFileSync(new URL('source.json', import.meta.url), 'utf8'))
// Generated with the unmodified grow() at Code Frames 7e59cef, in Node 24.
function digest(tree) {
  const segments = tree.nodes
    .slice(tree.fork + 1)
    .map((n) => [tree.nodes[n.parent].raw, n.raw, ...n.rawWidths, n.cluster, n.step - 1])
  return createHash('sha256')
    .update(JSON.stringify([tree.attractionPoints.map((a) => a.raw), segments]))
    .digest('hex')
}
test('reference growth for all species and four variants', () => {
  const failures = []
  for (const ref of reference) {
    const tree = growSkeleton(ref.species, { seed: ref.seed, profile: 'source' })
    if (
      tree.nodes.length - tree.fork - 1 !== ref.branches ||
      tree.attractionPoints.length !== ref.points ||
      tree.pivots.size !== ref.clusters ||
      digest(tree) !== ref.hash
    )
      failures.push(ref.species + ' ' + ref.seed)
  }
  assert.deepEqual(failures, [])
})
test('every balanced tree is connected, ordered and in metres', () => {
  assert.equal(speciesIds().length, 16)
  for (const id of speciesIds()) {
    const tree = growSkeleton(id)
    const { nodes, pivots, envelope, steps } = tree
    assert.deepEqual(nodes[0].position, [0, 0, 0])
    assert.equal(nodes[0].parent, -1)
    assert.ok(steps > 0 && steps <= 400)
    assert.equal(
      nodes.reduce((sum, n) => sum + n.children, 0),
      nodes.length - 1,
    )
    assert.equal(tree.fork === 0, !!getSpecies(id).stems)
    for (const [i, n] of nodes.entries()) {
      assert.ok(n.position.every(Number.isFinite))
      if (i) assert.ok(n.parent >= 0 && n.parent < i && n.step >= nodes[i - 1].step)
      assert.ok(n.tipWidth > 0 && n.baseWidth > 0)
      if (n.cluster >= 0) assert.equal(nodes[n.cluster].parent, pivots.get(n.cluster))
      if (n.step > 0)
        assert.ok(
          Math.abs(
            Math.hypot(...n.position.map((x, j) => x - nodes[n.parent].position[j])) / tree.metres - 7.5,
          ) < 1e-8,
        )
    }
    for (const a of tree.attractionPoints) {
      assert.ok(envelope.envD(a.raw) <= 0.98 && envelope.tierFrac(a.raw) <= 0.7)
      assert.ok(a.killedAt === -1 || (a.killedAt >= 1 && a.killedAt <= steps))
    }
  }
})
test('seeds are local and height changes only the scale', () => {
  const a = growSkeleton('oak', { seed: 3, height: 8 })
  assert.notEqual(digest(a), digest(growSkeleton('oak', { seed: 4 })))
  const b = growSkeleton('oak', { seed: 3, height: 4 })
  assert.equal(digest(a), digest(b))
  assert.deepEqual(
    a.nodes.at(-1).position.map((x) => x / 2),
    b.nodes.at(-1).position,
  )
  assert.throws(() => growSkeleton('oak', { seed: -1 }))
  assert.throws(() => growSkeleton('oak', { height: 0 }))
})
test('noise, seed offsets and registration', () => {
  assert.equal(rng(2024, 1)(), rng(2024 + 7919)())
  assert.equal(h01(0, 0), 0)
  assert.equal(vnoise3(0, 0), 0)
  assert.ok(Math.abs(noise1(-1.1)) <= 1)
  const params = { ...getSpecies('oak'), lean: 24 }
  registerSpecies('curved', params)
  params.lean = 10
  assert.equal(getSpecies('curved').lean, 24)
  assert.ok(growSkeleton('curved').steps > 0)
  assert.throws(() => registerSpecies('curved', params))
  assert.throws(() => registerSpecies('bad', { ...params, rx: 0 }))
  assert.throws(() => getSpecies('missing'))
})

test('debug layers follow steps and release their resources', () => {
  const tree = growSkeleton('oak')
  const model = createDebugTree(tree)
  const initial = model.reveal(0, true)
  assert.equal(initial.points, 1500)
  const midpoint = model.reveal(32, true)
  assert.ok(midpoint.points < 1500 && midpoint.points > 0)
  assert.ok(initial.branches < midpoint.branches)
  const end = model.reveal(tree.steps, true)
  assert.deepEqual(end, { branches: 4689, points: 0, pivots: 128 })
  assert.equal(model.branches.geometry.instanceCount, end.branches + tree.fork)
  assert.equal(model.reveal(tree.steps, false).points, 1500)
  const resources = model.group.children.flatMap((item) => [item.geometry, item.material])
  const released = new Set()
  for (const item of resources) item.addEventListener('dispose', () => released.add(item))
  model.dispose()
  assert.equal(released.size, resources.length)
  assert.equal(model.group.children.length, 0)
})
