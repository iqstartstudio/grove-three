// Generate comparison plates from the original MIT-licensed Code Frames engine.
// See LICENSE-Code-Frames.txt and README.md for the pinned upstream revision.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { chromium } from 'playwright-core'
import { speciesIds } from '../src/tree/species.ts'

const repo = process.argv[2]
if (!repo) throw Error('Pass the path to a local codeframes-anime-scenes clone.')
const revision = '7e59cefd1a16e7b5cf2521367f014e96ebb88dc1'
function read(name) {
  const source = execFileSync(
    'git',
    ['-C', repo, 'show', revision + ':engine/anime/tree/' + name + '.ts'],
    { encoding: 'utf8' },
  )
  return stripTypeScriptTypes(source.replace(/^import .*$/gm, '')).replaceAll('export ', '')
}
const engine = read('paintTree2') + '\n' + read('species')
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: engine })
  await mkdir('src/references', { recursive: true })
  for (const id of speciesIds()) {
    const data = await page.evaluate((key) => {
      const original = buildTree(0, SPECIES[key])
      const copy = document.createElement('canvas')
      copy.width = 720
      copy.height = 1280
      const ctx = copy.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(original, 0, 0, 720, 1280)
      return copy.toDataURL('image/png').split(',')[1]
    }, id)
    await writeFile('src/references/' + id + '.png', Buffer.from(data, 'base64'))
    console.log(id)
  }
} finally {
  await browser.close()
}
