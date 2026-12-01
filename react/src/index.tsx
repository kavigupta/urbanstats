import React from 'react'
import ReactDOM from 'react-dom/client'

import './style.css'
import './common.css'

import { ErrorBoundary } from './ErrorBoundary'
import { Router } from './navigation/routers'
import { Settings } from './page_template/settings'

// e2e tests switch colorblind mode on to check contrast
(window as unknown as { testSettings: Settings }).testSettings = Settings.shared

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
