'use strict'
function validScale(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0.8 && value <= 1.3 }
function rendererPoint(point, bounds, zoom = 1) { return { x: (point.x - bounds.x) / zoom, y: (point.y - bounds.y) / zoom } }
module.exports = { validScale, rendererPoint }
