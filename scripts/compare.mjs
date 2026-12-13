// Run the offline viewer's comparison for every original seed-zero model.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { speciesIds } from '../src/tree/species.ts'
const records = JSON.parse(await readFile('tests/source.json', 'utf8')).filter((r) => r.seed === 0)
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.goto(process.argv[2] || pathToFileURL(resolve('dist/Grove.html')).href)
  await page.click('#lab')
  await page.locator('#strength').fill('0')
  const rows = []
  assert.deepEqual(
    records.map((r) => r.species),
    speciesIds(),
  )
  for (const r of records) {
    await page.selectOption('#species', r.species)
    await page.click('#reference')
    await page.waitForSelector('#portrait img', { state: 'visible' })
    const result = await page.evaluate(async () => {
      const images = [...document.querySelectorAll('.plate img')]
      const masks = await Promise.all(
        images.map(async (img) => {
          await img.decode()
          const c = document.createElement('canvas')
          c.width = 720
          c.height = 1280
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0, c.width, c.height)
          return ctx.getImageData(0, 0, c.width, c.height).data
        }),
      )
      let source = 0,
        model = 0,
        common = 0
      for (let i = 3; i < masks[0].length; i += 4) {
        const a = Number(masks[0][i] > 127),
          b = Number(masks[1][i] > 127)
        source += a
        model += b
        common += a * b
      }
      const count = (id) => Number(document.getElementById(id).textContent.replaceAll(',', ''))
      return {
        name: document.querySelector('#ref-title').textContent,
        source,
        model,
        common,
        leaves: count('leafCount'),
        segments: count('branchCount'),
      }
    })
    const { source, model, common, leaves, segments } = result
    assert.equal(leaves, r.leaves)
    assert.equal(segments, r.branches)
    assert.ok(model && source && common, r.species)
    const iou = (100 * common) / (source + model - common)
    console.log(r.species, iou.toFixed(1), result)
    rows.push(
      '| ' +
        [result.name, r.species, segments, leaves, source, model, common, iou.toFixed(1) + '%'].join(
          ' | ',
        ) +
        ' |',
    )
    await page.click('#close')
  }
  assert.deepEqual(errors, [])
  await writeFile(
    'COMPARISON.md',
    [
      '# Grove · Species comparison',
      '',
      'Each row compares the original Code Frames canvas with the Three.js front projection for seed 0 and the Source shape profile. The branch and twig leaf counts matched the source for all 16 entries. The painted background fill, additional sprays and decorative wood are excluded from those counts.',
      '',
      '| Species | Key | Branches | Twig leaves | Original pixels | 3D pixels | Shared pixels | Overlap |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...rows,
      '',
      'Both masks use 720 × 1280 pixels and count alpha above 127 as foreground. Overlap is the shared foreground area divided by the union. It includes gaps in the crown and ignores colour. Browser rasterisation can slightly affect the scores. The side and top views have no 2D ground truth.',
      '',
      'The upstream render uses buildTree from Code Frames revision 7e59cefd1a16e7b5cf2521367f014e96ebb88dc1. Run `npm run portable` followed by `npm run compare` to repeat this measurement.',
      '',
    ].join('\n'),
  )
} finally {
  await browser.close()
}
