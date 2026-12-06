'use strict'
const actions = new Set(['displayScale', 'hitRegions', 'pointerActive', 'popoverCapture', 'ready', 'aiStatus', 'aiSave', 'aiTest', 'aiRemove', 'aiChat', 'courseAnalyze', 'aiCancel', 'courseOpen', 'courseScan', 'sourceConfigure', 'sourceCheck', 'sourcePause', 'chatWindows', 'stopChatScan', 'chatDiagnostic', 'scanApplication', 'scanChat', 'startDictation', 'stopDictation', 'cancelDictation', 'setWindowPinned', 'projectAI', 'projectOCR'])
function validAction(body) {
  if (!body || typeof body !== 'object' || !actions.has(body.action)) return false
  try { if (JSON.stringify(body).length > 16_000_000) return false } catch { return false }
  if (body.action === 'displayScale') return require('./display.cjs').validScale(body.value)
  if (body.action === 'hitRegions') return Array.isArray(body.regions) && body.regions.length <= 500 && body.regions.every(r => r && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(r[k])) && r.width >= 0 && r.height >= 0)
  return true
}
module.exports = { validAction }
