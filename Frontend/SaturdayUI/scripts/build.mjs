import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// Shared by pnpm build and the Windows resource preparation flow; no shell or .cmd.
const require = createRequire(import.meta.url)
const cwd = fileURLToPath(new URL('../', import.meta.url))
try {
  for (const [name, args] of [
    ['typescript/bin/tsc', ['--noEmit']],
    ['vite/bin/vite.js', ['build']],
  ]) {
    // Vite's exports do not expose bin/vite.js, so resolve its package directory.
    const script = name.startsWith('vite/')
      ? join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js')
      : require.resolve(name)
    const result = spawnSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`${name} failed (exit ${result.status}, signal ${result.signal || 'none'})`)
  }
  // Preserve Vite module URLs so lazy chunks and PDF workers resolve from assets/.
  // Electron loads the standard dist tree directly; no eval or source embedding.
} catch (error) {
  console.error('[frontend build]', error.message)
  process.exitCode = 1
}
