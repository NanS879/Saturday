import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import {installDisplaySettings} from './displaySettings'
import { DataStatus, ErrorBoundary } from './components/DataStatus'
import './index.css'
import './prototype-polish.css'
import './ui-consistency.css'
import './floating-match.css'
import './components/page-fixes.css'

if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
  document.documentElement.classList.add('browser-preview')
}

installDisplaySettings()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary><App /><DataStatus /></ErrorBoundary>
  </React.StrictMode>,
)
