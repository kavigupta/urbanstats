import React from 'react'
import ReactDOM from 'react-dom/client'

import './style.css'
import './common.css'

import { ErrorBoundary } from './ErrorBoundary'
import { Router } from './navigation/routers'
import { Settings } from './page_template/settings'
import type { TestWindow } from './utils/TestUtils'

(window as unknown as TestWindow).testSettings = Settings.shared

function loadPage(): void {
    const root = ReactDOM.createRoot(document.getElementById('root')!)
    root.render(
        <ErrorBoundary>
            <Router />
        </ErrorBoundary>,
    )
    document.getElementById('loading')!.remove()
}

loadPage()
