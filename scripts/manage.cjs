const path = require('node:path'), fs = require('node:fs')
const root = path.resolve(__dirname, '..'), desktop = path.join(root, 'windows'), frontend = path.join(root, 'Frontend/SaturdayUI')
const { assertNode, runNode, runNpm } = require('../windows/tooling.cjs')
try {
  assertNode()
  // npm lifecycle scripts must use the same Node as this entrypoint, including on Windows.
  const environmentPath = Object.keys(process.env).find(key => key.toLowerCase() === 'path') ?? 'Path'
  process.env[environmentPath] = path.dirname(process.execPath) + path.delimiter + process.env[environmentPath]
  if (!process.env.npm_execpath) {
    const candidates = [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), path.join(process.env.ProgramFiles ?? '', 'nodejs/node_modules/npm/bin/npm-cli.js')]
    process.env.npm_execpath = candidates.find(file => fs.existsSync(file))
  }
  const action = process.argv[2]
  if (action === 'setup') {
    runNpm(['exec', '--yes', '--package=pnpm@10.34.3', '--', 'pnpm', 'install', '--frozen-lockfile'], frontend)
    runNpm(['ci', '--no-audit', '--no-fund'], desktop)
    // Explicit execution protects against a global Node alias used by npm's shell.
    runNode(path.join(desktop, 'node_modules/electron/install.js'))
  } else if (action === 'dev') runNode(path.join(desktop, 'dev.cjs'))
  else if (action === 'test') {
    const tests = fs.readdirSync(path.join(desktop, 'tests')).filter(name => name.endsWith('.test.cjs')).map(name => path.join(desktop, 'tests', name))
    runNode('--test', tests)
    runNode(path.join(frontend, 'node_modules/typescript/bin/tsc'), ['--noEmit', '-p', path.join(frontend, 'tsconfig.json')])
  } else if (action === 'check') {
    runNode(path.join(desktop, 'prepare.cjs'))
    runNode(path.join(desktop, 'tools/check-startup.cjs'))
    runNode(path.join(desktop, 'tools/check-integration.cjs'))
  } else if (action === 'build') runNode(path.join(desktop, 'build.cjs'))
  else throw Error('支持：npm run setup / dev / test / check / build')
} catch (error) { console.error('[星期六]', error.message); process.exitCode = 1 }
