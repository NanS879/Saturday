import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const outputDirectory = fileURLToPath(new URL('../dist/', import.meta.url))
const indexPath = join(outputDirectory, 'index.html')
let html = await readFile(indexPath, 'utf8')

const stylesheet = html.match(/<link rel="stylesheet" crossorigin href="\.\/([^\"]+)">/)
const script = html.match(/<script type="module" crossorigin src="\.\/([^\"]+)"><\/script>/)

if (!stylesheet || !script) {
  throw new Error('Could not find the Vite stylesheet or script in dist/index.html')
}

// CSS 被内联进 index.html 后，原来相对 assets/ 的 ../assets/ 路径要改成相对 dist 根目录
const css = (await readFile(join(outputDirectory, stylesheet[1]), 'utf8')).replaceAll('../assets/', './assets/')
const javascript = await readFile(join(outputDirectory, script[1]), 'utf8')
const inlineJavascript = javascript.replaceAll('import.meta.url', 'document.baseURI').replace(/<\/script/gi, '<\\/script')

html = html
  .replace(stylesheet[0], () => `<style>${css}</style>`)
  .replace(
    script[0],
    () => `<script type="module">${inlineJavascript}</script>`,
  )

await writeFile(indexPath, html)
