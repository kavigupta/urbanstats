import React, { ReactNode, useContext, useLayoutEffect } from 'react'
import { ZodError } from 'zod'

import { ErrorBox } from '../ErrorBox'
import { AboutPanel } from '../components/AboutPanel'
import { IndexPanel } from '../components/IndexPanel'
import { PageTemplate } from '../page_template/template'
import { TestUtils } from '../utils/TestUtils'

import { Navigator } from './Navigator'
import { elementIdFromHash, PageData, pageTitle, urlFromPageDescriptor } from './PageDescriptor'
import { InitialLoad, SubsequentLoad } from './loading'

export function Router(): ReactNode {
    const navigator = useContext(Navigator.Context)
    const pageState = navigator.usePageState()

    if (TestUtils.shared.isTesting && location.hash === '#crashForTesting') {
        throw new Error('crash for testing')
    }

    useLayoutEffect(() => {
        // Execute the navigator's effects
        navigator.effects.forEach((effect) => { effect() })
        navigator.effects = []

        // eslint-disable-next-line no-restricted-syntax -- Where a page's own title is applied; the mapper and statistic panels retitle their edits.
        document.title = pageTitle(pageState.current.data)
    })

    return (
        <>
            <input type="hidden" id="pageState_kind" value={pageState.kind} />
            <input type="hidden" id="pageState_current_descriptor_kind" value={pageState.current.descriptor.kind} />
            <PageRouter pageData={pageState.current.data} />
            <SubsequentLoad />
            <HighlightHash />
        </>
    )
}

function HighlightHash(): ReactNode {
    const navigator = useContext(Navigator.Context)
    const pageState = navigator.usePageState()
    const hash = urlFromPageDescriptor(pageState.current.descriptor).hash
    return hash !== ''
        ? (
                <style>
                    {`#${CSS.escape(elementIdFromHash(hash))} {
background-color: var(--highlight) !important;
}`}
                </style>
            )
        : null
}

function ErrorScreen({ data }: { data: Extract<PageData, { kind: 'error' }> }): ReactNode {
    const errorContents = data.descriptor === undefined ? <NotFoundError {...data} /> : <PageLoadError {...data} />

    return (
        <ErrorBox>
            {errorContents}
        </ErrorBox>
    )
}

function NotFoundError({ url, error }: { url: URL, error: unknown }): ReactNode {
    return (
        <>
            <h1>
                Not Found
            </h1>
            <p>
                Urban Stats couldn&apos;t navigate to the URL
                <br />
                <code>{url.toString()}</code>
            </p>
            <div style={{ margin: '1em 0' }}>
                While trying to understand the URL, Urban Stats encountered the following errors:
                <br />
                <FormatNavigationError error={error} />
            </div>
            <p>
                Check that the URL is correct.
            </p>
        </>
    )
}

function FormatNavigationError({ error }: { error: unknown }): ReactNode {
    if (error instanceof ZodError) {
        let key = 0
        return (
            <ul style={{ margin: 0, padding: 0 }}>
                {Object.values(error.flatten((issue) => {
                    key++
                    return (
                        <li key={key}>
                            Parameter
                            {' '}
                            <code>{issue.path}</code>
                            {' '}
                            is
                            {' '}
                            {issue.message}
                        </li>
                    )
                }).fieldErrors)}
            </ul>
        )
    }
    return (
        <code>
            {String(error)}
        </code>
    )
}

function PageLoadError({ url, error }: { url: URL, error: unknown }): ReactNode {
    return (
        <>
            <h1>
                Error Loading Page
            </h1>
            <p>
                Urban Stats couldn&apos;t load the page at URL
                <br />
                <code>{url.toString()}</code>
            </p>
            <p>
                Urban Stats encountered the following error:
                <br />
                <code>{String(error)}</code>
            </p>
            <p>
                Check that you are connected to the internet, and that the URL is correct.
            </p>
        </>
    )
}

function PageRouter({ pageData }: { pageData: PageData }): ReactNode {
    switch (pageData.kind) {
        case 'article':
            return (
                <pageData.articlePanel {...pageData} />
            )
        case 'comparison':
            return (
                <pageData.comparisonPanel
                    {...pageData}
                />
            )
        case 'statistic':
            return (
                <pageData.statisticPanel
                    {...pageData}
                />
            )
        case 'index':
            return <IndexPanel />
        case 'about':
            return <AboutPanel />
        case 'dataCredit':
            return <pageData.dataCreditPanel />
        case 'ussDocumentation':
            return <pageData.ussDocumentationPanel doc={pageData.doc} hash={pageData.hash} />
        case 'quiz':
            return (
                <pageData.quizPanel
                    quizDescriptor={pageData.quizDescriptor}
                    todayName={pageData.todayName}
                    todaysQuiz={pageData.quiz}
                />
            )
        case 'quizArchive':
            return <pageData.archivePanel highlight={pageData.highlight} />
        case 'syau':
            return <pageData.syauPanel typ={pageData.typ} universe={pageData.universe} counts={pageData.counts} syauData={pageData.syauData} />
        case 'mapper':
            return <pageData.mapperPanel mapSettings={pageData.settings} view={pageData.view} counts={pageData.counts} />
        case 'editor':
            return <pageData.editorPanel {...pageData} />
        case 'oauthCallback':
            return <pageData.oauthCallbackPanel {...pageData} />
        case 'error':
            return <ErrorScreen data={pageData} />
        case 'initialLoad':
            return (
                <PageTemplate showFooter={false} fullWidth={pageData.descriptor.kind === 'mapper' || (pageData.descriptor.kind === 'statistic' && pageData.descriptor.edit === true)}>
                    <InitialLoad />
                </PageTemplate>
            )
        case 'snapshotDiffViewer':
            return <pageData.panel {...pageData} />
        case 'embedPreview':
            return <pageData.panel {...pageData} />
        case 'juxtaorder':
            return <pageData.panel key={pageData.puzzle.debug} puzzle={pageData.puzzle} />
    }
}
