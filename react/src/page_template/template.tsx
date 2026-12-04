import { saveAs } from 'file-saver'
import React, { ReactNode, useEffect, useRef, useState } from 'react'

import { exportToCSV, CSVExportData } from '../components/csv-export'
import { Header } from '../components/header'
import { ScreenshotContext, ScreenshotContextType } from '../components/screenshot'
import { Sidebar } from '../components/sidebar'
import '../common.css'
import '../components/article.css'
import { TestUtils } from '../utils/TestUtils'
import { debugBufferEnabled, debugBufferText } from '../utils/debug-logging'
import { useMobileLayout } from '../utils/responsive'
import { zIndex } from '../utils/zIndex'

import { Colors } from './color-themes'
import { useColors, useStyleElement } from './colors'
import { desktopLayout, fullWidthContext, useFullWidth } from './utils'

export function PageTemplate({
    screencap,
    csvExportCallback,
    children,
    showFooter = true,
    topPanel = true,
    screenshotContext: inheritedScreenshotContext,
    hideSidebar = false,
    fullWidth = false,
}: {
    screencap?: (currentUniverse: string | undefined, colors: Colors, screenshotContext: ScreenshotContextType) => Promise<void>
    /** For pages whose layout depends on screenshot mode, which need the context above them. */
    screenshotContext?: ScreenshotContextType
    csvExportCallback?: CSVExportData
    children?: React.ReactNode
    showFooter?: boolean
    topPanel?: boolean
    hideSidebar?: boolean
    /** If a page is known to be full width from its descriptor, also set this for its initial load in routers.tsx. */
    fullWidth?: boolean
}): ReactNode {
    const [hamburgerOpen, setHamburgerOpen] = useState(false)
    const [screenshotInProgress, setScreenshotInProgress] = useState(false)
    const ownScreenshotContext = useRef<ScreenshotContextType>({ render: new Set(), wait: new Set() })
    const screenshotContext = inheritedScreenshotContext ?? ownScreenshotContext.current
    const colors = useColors()
    const mobileLayout = useMobileLayout()

    const styleElement = useStyleElement()
    useEffect(() => {
        styleElement(document.documentElement)
        if (TestUtils.shared.isTesting) {
            document.documentElement.setAttribute('spellcheck', 'false')
            document.documentElement.setAttribute('data-testing', 'true')
        }
        document.body.style.backgroundColor = colors.background
        document.body.style.color = colors.textMain
    }, [styleElement, colors.background, colors.textMain])

    useEffect(() => {
        if (!(mobileLayout || fullWidth) && hamburgerOpen) {
            setHamburgerOpen(false)
        }
    }, [hamburgerOpen, mobileLayout, fullWidth])

    const hasScreenshotButton = screencap !== undefined
    const hasCSVButton = csvExportCallback !== undefined

    const exportCSV = (): void => {
        const csvExportData = csvExportCallback?.()
        if (csvExportData === undefined) {
            return
        }
        try {
            exportToCSV(csvExportData.csvData, csvExportData.csvFilename)
        }
        catch (e) {
            console.error(e)
        }
    }

    const doScreencap = async (currentUniverse: string | undefined): Promise<void> => {
        if (screencap === undefined) {
            return
        }
        setScreenshotInProgress(true)
        try {
            await screencap(currentUniverse, colors, screenshotContext)
        }
        catch (e) {
            console.error(e)
        }
        finally {
            setScreenshotInProgress(false)
        }
    }

    // https://stackoverflow.com/a/55451665
    const runningInTestCafe = (window as unknown as { '%hammerhead%': unknown })['%hammerhead%'] !== undefined

    return (
        <ScreenshotContext.Provider value={screenshotContext}>
            <fullWidthContext.Provider value={fullWidth}>
                <meta name="viewport" content="width=device-width, initial-scale=0.75" />
                <div
                    className={mobileLayout ? 'main_panel_mobile' : 'main_panel'}
                    style={{
                        ...(mobileLayout
                            ? { paddingLeft: '1em', paddingRight: '1em' }
                            : {
                                    position: 'relative',
                                    maxWidth: fullWidth ? undefined : `${desktopLayout.maxWidthEm}em`,
                                    marginLeft: 'auto',
                                    marginRight: 'auto',
                                }),
                        backgroundColor: colors.background,
                        // simulate mobile zoom in testcafe so screenshots are more accurate to what they would actually be on mobile
                        // since desktop browsers don't respect meta[name=viewport]
                        zoom: mobileLayout && runningInTestCafe ? 0.75 : undefined,
                    }}
                >
                    {topPanel && (
                        <>
                            <Header
                                hamburgerOpen={hamburgerOpen}
                                setHamburgerOpen={setHamburgerOpen}
                                hasScreenshot={hasScreenshotButton}
                                screenshotInProgress={screenshotInProgress}
                                hasCSV={hasCSVButton}
                                initiateScreenshot={(currentUniverse) => { void doScreencap(currentUniverse) }}
                                exportCSV={exportCSV}
                            />
                            <div style={{ marginBlockEnd: '16px' }}></div>
                        </>
                    )}
                    <BodyPanel
                        hamburgerOpen={hamburgerOpen}
                        mainContent={children}
                        showFooter={showFooter}
                        setHamburgerOpen={setHamburgerOpen}
                        hideSidebar={hideSidebar}
                    />
                </div>
            </fullWidthContext.Provider>
        </ScreenshotContext.Provider>
    )
}

function TemplateFooter(): ReactNode {
    return (
        <div className="centered_text">
            {'Urban Stats Version '}
            <Version />
            {' by '}
            <MainCredits />
            {'. Last updated '}
            <LastUpdated />
            {'. '}
            <OtherCredits />
            {' Not for commercial use. '}
            <Support />
            {' '}
            <Store />
            {debugBufferEnabled && (
                <>
                    {' '}
                    <a
                        href="#"
                        onClick={(e) => {
                            e.preventDefault()
                            debugBufferText().then((text) => { saveAs(new Blob([text], { type: 'text/plain' }), 'urbanstats-debug-log.txt') }).catch((error: unknown) => {
                                console.error(error)
                                alert(`Could not download debug log: ${error instanceof Error ? error.message : String(error)}`)
                            })
                        }}
                    >
                        Download debug log
                    </a>
                </>
            )}
        </div>
    )
}

export function Version(): ReactNode {
    return (
        <span id="current-version">
            {TestUtils.shared.isTesting ? '<VERSION>' : '33.0.0'}
        </span>
    )
}

function LastUpdated(): ReactNode {
    return (
        <span id="last-updated">
            {TestUtils.shared.isTesting ? '<LAST UPDATED>' : '2026-12-02'}
        </span>
    )
}

function MainCredits(): ReactNode {
    return <span id="main-credits">Kavi Gupta and Luke Brody</span>
}

function OtherCredits(): ReactNode {
    return (
        <span>
            {'Significant help with weather data from '}
            <a href="https://twitter.com/OklahomaPerson">OklahomaPerson</a>
            .
            {' Thanks to '}
            <a href="https://bsky.app/profile/elpis.bsky.social">Taylor</a>
            {' for the Metropolitan Clusters.'}
        </span>
    )
}

function BodyPanel({ hamburgerOpen, mainContent, showFooter, setHamburgerOpen, hideSidebar }: {
    hamburgerOpen: boolean
    mainContent: React.ReactNode
    showFooter: boolean
    setHamburgerOpen: (open: boolean) => void
    hideSidebar: boolean
}): ReactNode {
    const mobileLayout = useMobileLayout()
    const fullWidth = useFullWidth()

    if (!hideSidebar && hamburgerOpen && (!fullWidth || mobileLayout)) {
        return (
            <main>
                <h1 className="visually-hidden">Urban Stats Menu</h1>
                <LeftPanel setHamburgerOpen={setHamburgerOpen} />
            </main>
        )
    }
    return (
        <div style={{
            position: 'relative',
            width: '100%',
            display: 'flex',
        }}
        >
            {(!hideSidebar && !mobileLayout && (!fullWidth || hamburgerOpen)) ? <LeftPanel setHamburgerOpen={setHamburgerOpen} /> : undefined }
            <main
                className={mobileLayout ? 'content_panel_mobile' : 'right_panel'}
                style={mobileLayout
                    ? { width: '100%' }
                    : (fullWidth || hideSidebar
                            ? { width: '100%', paddingLeft: `${desktopLayout.fullWidthPaddingEm}em`, paddingRight: `${desktopLayout.fullWidthPaddingEm}em` }
                            : { width: `${100 - desktopLayout.sidebarPercent}%`, paddingLeft: `${desktopLayout.sidebarContentPaddingEm}em` })}
            >
                {mainContent}

                { showFooter
                    ? (
                            <>
                                <div className="gap" />
                                <TemplateFooter />
                            </>
                        )
                    : null }
            </main>
        </div>
    )
}

function LeftPanel({ setHamburgerOpen }: { setHamburgerOpen: (open: boolean) => void }): ReactNode {
    const mobileLayout = useMobileLayout()
    const colors = useColors()
    const fullWidth = useFullWidth()
    const sidebar = (
        <nav
            className="left_panel"
            style={mobileLayout
                ? {}
                : {
                        width: `${desktopLayout.sidebarPercent}%`,
                        float: 'left',
                        borderRadius: fullWidth ? '5px' : undefined,
                        border: fullWidth ? `1px solid ${colors.borderShadow}` : undefined,
                        overflow: 'hidden', // needed so the corners aren't cut off
                    }}
        >
            <Sidebar onNavigate={() => { setHamburgerOpen(false) }} />
        </nav>
    )

    const hideRef = useRef<HTMLDivElement>(null)
    if (!mobileLayout && fullWidth) {
        return (
            <div
                ref={hideRef}
                style={{
                    position: 'absolute',
                    zIndex: zIndex.sidebarOverlay,
                    left: 0,
                    right: 0,
                    height: '100%',
                    backgroundColor: `${colors.background}99`,
                }}
                onClick={(e) => {
                    if (e.target === hideRef.current) {
                        setHamburgerOpen(false)
                    }
                }}
            >
                {sidebar}
            </div>
        )
    }
    return sidebar
}

function Support(): ReactNode {
    return (
        <span>
            {'If you find Urban Stats useful, please donate on '}
            <a href="https://ko-fi.com/notkavi">kofi</a>
            !
        </span>
    )
}

function Store(): ReactNode {
    return (
        <span>
            {'Check out the '}
            <a href="https://urban-stats.printify.me" target="_blank" rel="noreferrer">
                Urban Stats Store
            </a>
            !
        </span>
    )
}
