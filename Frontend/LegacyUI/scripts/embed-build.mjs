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

const css = await readFile(join(outputDirectory, stylesheet[1]), 'utf8')
const javascript = await readFile(join(outputDirectory, script[1]), 'utf8')
const encodedJavascript = Buffer.from(javascript).toString('base64')

html = html
  .replace(stylesheet[0], `<style>${css}</style>`)
  .replace(
    script[0],
    `<script>window.addEventListener('DOMContentLoaded',()=>{const bytes=Uint8Array.from(atob('${encodedJavascript}'),character=>character.charCodeAt(0));(0,eval)(new TextDecoder().decode(bytes))})</script>`,
  )

await writeFile(indexPath, html)
