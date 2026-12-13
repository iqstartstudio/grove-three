// Check the packaged WebGL scene in a browser, including a full round trip
// from the meadow through the tree lab and back.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 780 },
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(120000)
  await page.goto(pathToFileURL(resolve('dist/Grove.html')).href)
  await page.waitForFunction(() => document.querySelector('#drawStats').textContent.includes('triangles'))
  await page.evaluate(() => document.fonts.ready)
  const snapshot = async () => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    return createHash('sha256')
      .update(
        await page.screenshot({
          clip: { x: 208, y: 328, width: 630, height: 303 },
        }),
      )
      .digest('hex')
  }
  const start = await snapshot()
  console.log('Trail', await page.textContent('#drawStats'))
  const effects = page.locator('#fieldPanel input[id^="fx-"]')
  assert.equal(await effects.count(), 19)
  const toggleEffects = async () => effects.evaluateAll((inputs) => inputs.forEach((input) => input.click()))
  await toggleEffects()
  assert.notEqual(await snapshot(), start)
  await toggleEffects()
  assert.equal(await snapshot(), start)
  await page.fill('#fieldTime', '15.21')
  const shade = await snapshot()
  await page.locator('#fx-band').evaluate((input) => input.click())
  assert.notEqual(await snapshot(), shade)
  await page.locator('#fx-band').evaluate((input) => input.click())
  assert.equal(await snapshot(), shade)
  console.log('Scenery, shading and finish switches restored the original frame')
  await page.click('#fieldGust')
  assert.notEqual(await snapshot(), start)
  await page.fill('#fieldTime', '4.10')
  assert.equal(await snapshot(), start)
  await page.click('#fieldToggle')
  await page.selectOption('#density', '16000')
  const sparse = await snapshot()
  assert.notEqual(sparse, start)
  await page.uncheck('#track')
  assert.notEqual(await snapshot(), sparse)
  await page.check('#track')
  assert.equal(await snapshot(), sparse)
  await page.uncheck('#flowers')
  const plain = await snapshot()
  assert.notEqual(plain, sparse)
  await page.uncheck('#bushes')
  const noBush = await snapshot()
  assert.notEqual(noBush, plain)
  await page.click('#newSeed')
  assert.equal(await page.inputValue('#landSeed'), '43')
  assert.notEqual(await snapshot(), noBush)
  console.log('Seed, wind, density, flower, shrub and path controls passed')
  await page.click('[data-shot=low]')
  const low = await snapshot()
  await page.click('[data-shot=fence]')
  assert.notEqual(await snapshot(), low)
  await page.click('[data-shot=above]')
  assert.notEqual(await snapshot(), low)
  await page.click('#lab')
  await page.waitForSelector('#view')
  await page.click('#home')
  await page.waitForSelector('#landscape')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('[data-shot=trail]')
  await page.click('#fieldToggle')
  assert.ok(await page.isVisible('#breeze'))
  await page.fill('#direction', '130')
  await page.click('#fieldToggle')
  await page.click('#fieldPlay')
  await page.waitForFunction(() => Number(document.querySelector('#fieldTime').value) > 4.2)
  await page.click('#fieldPlay')
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  assert.deepEqual(errors, [])
  console.log('Camera presets, inspector, mobile layout and playback passed')
} finally {
  await browser.close()
}
