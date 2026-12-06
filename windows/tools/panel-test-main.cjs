// Explicit test-only entry. Keep all first-batch protections active.
if (process.env.SATURDAY_SMOKE_TEST !== '1' || !process.env.SATURDAY_DATA_DIR) throw new Error('Requires isolated check environment')
const monitor = require('../app/smoke-runtime.cjs')
const original = monitor.monitor
monitor.monitor = (app, window) => original(app, window, { probe: require(process.env.SATURDAY_LAYOUT_PHASE ? './layout-probe.cjs' : './panel-probe.cjs').run })
require('../app/main.cjs')
