// Reuse the production entry point and make one file that works over file://.
import { build } from 'vite'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'

const result = await build({
  configFile: false,
  build: {
    write: false,
    assetsInlineLimit: 1000000,
    rolldownOptions: { output: { codeSplitting: false } },
    chunkSizeWarningLimit: 700,
  },
})
const files = [result].flat().flatMap((bundle) => bundle.output)
const asset = (extension) => files.find((file) => extname(file.fileName) === extension)
const data = async (name, type) => {
  const buf = await readFile('public/' + name)
  return 'data:' + type + ';base64,' + buf.toString('base64')
}
const html = asset('.html')
  .source.replace(
    /<script[^>]+src="[^"]+\.js"><\/script>/,
    () => '<script type="module">' + asset('.js').code.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + asset('.css').source + '</style>')
  .replaceAll('/mark.svg', await data('mark.svg', 'image/svg+xml'))

if (/["(]\/assets\//.test(html)) throw Error('A bundled dependency still uses a server path.')

const licences = []
for (const file of await readdir('public/licenses')) {
  licences.push(file, await readFile('public/licenses/' + file, 'utf8'))
}
await mkdir('dist', { recursive: true })
await writeFile('dist/Grove.html', html + '\n<!--\n' + licences.join('\n') + '\n-->\n')
console.log('Saved dist/Grove.html')
