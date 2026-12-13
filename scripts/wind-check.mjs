// Headless WebGL test of the same standalone file that ships to reviewers.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(45000)
  await page.goto(pathToFileURL(resolve('dist/Grove.html')).href)
  await page.click('#lab')
  const seek = page.locator('#seek')
  await page.waitForFunction(() => Number(document.querySelector('#seek').value) > 4.2)
  await page.click('#windPlay')
  const paused = await seek.inputValue()
  await page.waitForTimeout(180)
  assert.equal(await seek.inputValue(), paused)
  async function sample(t) {
    await seek.fill(String(t))
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    const image = await page.screenshot({ clip: { x: 345, y: 120, width: 610, height: 530 } })
    return 'data:image/png;base64,' + image.toString('base64')
  }
  async function compareFrames(a, b, motion = false) {
    if (a === b) return assert.ok(!motion, 'Expected movement')
    // A repeated GPU shadow pass can round a colour channel up or down
    // by one 8-bit step. Check every pixel, including the floor shadow.
    const largest = await page.evaluate(
      async (urls) => {
        const [first, second] = await Promise.all(
          urls.map(async (url) => {
            const image = new Image()
            image.src = url
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const ctx = canvas.getContext('2d')
            ctx.drawImage(image, 0, 0)
            return ctx.getImageData(0, 0, image.width, image.height).data
          }),
        )
        let diff = 0
        for (let i = 0; i < first.length; i++) diff = Math.max(diff, Math.abs(first[i] - second[i]))
        return diff
      },
      [a, b],
    )
    assert.ok(motion ? largest > 16 : largest <= 1, 'Frame difference of ' + largest + ' channel levels')
  }
  const gust = await sample(7.85)
  await compareFrames(await sample(1), gust, true)
  await compareFrames(await sample(7.85), gust)
  await page.fill('#heading', '180')
  await compareFrames(await sample(7.85), gust, true)
  await page.fill('#heading', '0')
  await compareFrames(await sample(24), await sample(0))
  await page.fill('#strength', '0')
  await compareFrames(await sample(1), await sample(8))
  await page.click('#peak')
  assert.equal(await seek.inputValue(), '7.85')
  await compareFrames(await sample(7.85), gust)
  console.log('Wind, heading, seeking, loop boundary and zero strength passed')
  await page.selectOption('#preset', 'hillside')
  await seek.fill('23.98')
  await page.click('#windPlay')
  await page.waitForSelector('#windPlay[aria-label="Play wind"]')
  assert.equal(await seek.inputValue(), '24')
  await page.selectOption('#preset', 'loop')
  for (const id of ['pine', 'birch', 'hero', 'shrub', 'shrubDry']) {
    await page.selectOption('#species', id)
    assert.equal(await page.isDisabled('#shed'), id.startsWith('shrub'))
    await compareFrames(await sample(2), await sample(8.4), true)
    console.log(id, 'moved')
  }
  await page.click('#appearance summary')
  await page.selectOption('#mode', 'skeleton')
  await compareFrames(await sample(1), await sample(8), true)
  await page.click('#back')
  await page.click('[data-id=oak]')
  await page.waitForSelector('main:not([hidden])')
  await page.click('#reference')
  await page.waitForSelector('#projection')
  await page.click('#close')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('#peak')
  await page.click('#expand')
  assert.ok(await page.isVisible('#strength'))
  assert.deepEqual(errors, [])
  console.log('Skeleton, sheet, comparison and mobile controls passed')
} finally {
  await browser.close()
}
