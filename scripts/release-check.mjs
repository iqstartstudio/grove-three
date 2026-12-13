import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1152 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log(m.text().slice(0, 800))
    }
  })
  await page.goto(pathToFileURL(resolve('dist/Grove.html')).href)
  await page.waitForFunction(() => document.querySelector('#drawStats').textContent.includes('triangles'))
  await page.evaluate(() => document.fonts.ready)
  const take = async (key) => {
    await page.mouse.move(1, 1)
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    const data = await page.locator('#landscape').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return [canvas.width, canvas.height, info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown']
    })
    console.log(
      key,
      data.join(' '),
      await page.textContent('#drawStats'),
      await page.textContent('#levelStats'),
    )
    await page.screenshot({ path: 'dist/' + key + '.png' })
    assert.deepEqual(errors, [])
  }
  await take('meadow')
  await page.click('#fieldToggle')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#exportTree')])
  await file.saveAs('dist/oak.glb')
  const bytes = await readFile('dist/oak.glb')
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const parts = []
  scene.traverse((o) => {
    if (o.isMesh) {
      o.geometry.computeBoundingBox()
      parts.push([o.name, o.geometry.attributes.position.count, o.geometry.boundingBox.max.y])
    }
  })
  assert.equal(parts.length, 2)
  assert.ok(parts.every(([, count, h]) => count > 1000 && h > 2 && h < 9))
  console.log('Static GLB round trip', parts)
  await page.click('#fieldToggle')
  const set = async (id, value) =>
    page.evaluate(
      ([id, value]) => {
        const field = document.getElementById(id)
        field.value = value
        field.dispatchEvent(new Event('change'))
      },
      [id, value],
    )
  await set('stand', '50')
  await take('forest')
  async function benchmark() {
    const times = await page.evaluate(async () => {
      const button = document.querySelector('#fieldPlay')
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      button.click()
      for (let i = 0; i < 5; i++) await frame()
      const times = [await frame()]
      do {
        times.push(await frame())
      } while (times.at(-1) - times[0] < 4500 && times.length < 361)
      button.click()
      return times
    })
    console.log(
      'Playback',
      times.length - 1,
      'frames over',
      Math.round(times.at(-1) - times[0]),
      'ms',
      (((times.length - 1) * 1000) / (times.at(-1) - times[0])).toFixed(1),
      'fps',
    )
    await page.fill('#fieldTime', '4.10')
  }
  await benchmark()
  await set('quality', 'balanced')
  await take('balanced')
  assert.equal(await page.inputValue('#density'), '50000')
  await benchmark()
  await set('quality', 'low')
  await take('low')
  await benchmark()
  assert.equal(await page.inputValue('#density'), '16000')
  await set('stand', '12')
  await set('season', 'autumn')
  await set('quality', 'high')
  await take('autumn')
  await page.click('#fieldToggle')
  await take('controls')
} finally {
  await browser.close()
}
