import { Data64URIWriter, FileEntry, Reader, TextWriter, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js'
import { decode, encode } from 'fast-png'
import React, { ReactNode, useContext, useEffect, useMemo } from 'react'
import { z } from 'zod'

import { Navigator } from '../navigation/Navigator'
import { LongLoad } from '../navigation/loading'
import { DefaultMap } from '../utils/DefaultMap'
import { useOrderedResolve } from '../utils/useOrderedResolve'

import { imageDelta, isImage, RGBAImage, textDelta } from './snapshotDelta'

/** Which run's snapshots to show, and which tests of it. Everything but the index the viewer navigates within. */
interface Source { artifactId?: string, hash?: string, base?: string, head?: string, tests?: string }

interface Item {
    test: string
    browser: string
    file: string
    referenceUrl: string
    changed?: Delayed
    delta?: Delayed
}

export function SnapshotDiffViewerPanel({ hash, artifactId, base, head, tests, index }: Source & { index: number }): ReactNode {
    const source = useMemo(() => ({ artifactId, hash, base, head, tests }), [artifactId, hash, base, head, tests])
    const items = useMemo(
        () => {
            if (base !== undefined) {
                return gitItems(base, head, splitTests(tests))
            }
            return artifactId === undefined || hash === undefined
                ? localItems(splitTests(tests))
                : artifactItems(artifactId, hash, splitTests(tests))
        },
        [artifactId, hash, base, head, tests],
    )

    return (
        <>
            <style>
                {`
.navigation-buttons {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;
    align-items: center;
}

.navigation-buttons button {
    padding: 8px 16px;
    font-size: 16px;
    cursor: pointer;
    border: 1px solid #ccc;
    background-color: #f5f5f5;
    border-radius: 4px;
}

.navigation-buttons button:hover:not(:disabled) {
    background-color: #e0e0e0;
}

.navigation-buttons button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.wrapper {
    container-type: size;
    inset: 0;
    position: absolute;
}

.container {
    display: flex;
    gap: 10px;
}

@container (aspect-ratio < 1) {
    .container {
        flex-direction: column;
    }

    img {
        max-height: 30vh;
        max-width: 90vw;
    }
}

@container (aspect-ratio >= 1) {
    .container {
        flex-direction: row;
    }

    img {
        max-width: 30vw;
        max-height: 90vh;
    }
}

pre.snapshot-text {
    margin: 0;
    overflow: auto;
    max-height: 80vh;
}

.diff-added { color: green; }
.diff-removed { color: #c00; }
.diff-hunk { color: blue; }
`}
            </style>
            <main>
                <h1 className="visually-hidden">Snapshot Diff Viewer</h1>
                <LazyNode node={items.then(loaded => <Entries items={loaded} index={index} source={source} />, errorNode)} />
            </main>
        </>
    )
}

function splitTests(tests: string | undefined): string[] | undefined {
    return tests === undefined ? undefined : tests.split(',').filter(test => test !== '')
}

async function artifactItems(artifactId: string, hash: string, tests: string[] | undefined): Promise<Item[]> {
    const entries = (await (zipReader(artifactId)).getEntries()).filter(e => !e.directory)
    return entries
        .map(entry => ({ entry, match: /changed_snapshots\/([^\/]+)\/([^\/]+)\/(.+)$/.exec(entry.filename) }))
        .filter((item): item is { entry: FileEntry, match: RegExpExecArray } => item.match !== null)
        .filter(({ match: [, test] }) => tests === undefined || tests.includes(test))
        .sort((a, b) => a.entry.filename.localeCompare(b.entry.filename))
        .map(({ entry, match: [, test, browser, file] }) => {
            const delta = entries.find(e => e.filename === `delta/${test}/${browser}/${deltaName(file)}`)
            return {
                test,
                browser,
                file,
                referenceUrl: encodeURI(`https://raw.githubusercontent.com/kavigupta/urbanstats/${hash}/reference_test_snapshots/${test}/${browser}/${file}`),
                changed: showChanged(file, delta !== undefined) ? nodeFromEntry(entry, 'Changed') : undefined,
                delta: delta === undefined ? undefined : nodeFromEntry(delta, 'Delta'),
            }
        })
}

const manifestSchema = z.object({ changed: z.array(z.string()), delta: z.array(z.string()) })

/**
 * What `writeChangedSnapshotsManifest` recorded of a local run, served by the dev server under
 * /local-snapshots. A test whose manifest is missing changed nothing.
 */
async function localItems(tests: string[] | undefined): Promise<Item[]> {
    if (tests === undefined) {
        return []
    }
    const perTest = await Promise.all(tests.map(async (test) => {
        const response = await fetch(localUrl('changed', test, 'manifest.json'))
        if (!response.ok) {
            return []
        }
        const { changed, delta } = manifestSchema.parse(await response.json())
        return changed.sort((a, b) => a.localeCompare(b)).map((path): Item => {
            const [browser, ...rest] = path.split('/')
            const file = rest.join('/')
            const hasDelta = delta.includes(`${browser}/${deltaName(file)}`)
            return {
                test,
                browser,
                file,
                referenceUrl: localUrl('reference', test, path),
                changed: showChanged(file, hasDelta) ? nodeFromUrl(localUrl('changed', test, path), file, 'Changed') : undefined,
                delta: hasDelta ? nodeFromUrl(localUrl('delta', test, `${browser}/${deltaName(file)}`), deltaName(file), 'Delta') : undefined,
            }
        })
    }))
    return perTest.flat()
}

const gitChangesSchema = z.array(z.object({ status: z.string(), path: z.string() }))

/** Diffs computed here, between the references at `base` and at `head`, or the working tree. */
async function gitItems(base: string, head: string | undefined, tests: string[] | undefined): Promise<Item[]> {
    const response = await fetch(`/local-snapshots/git/changes?${new URLSearchParams({ base, ...(head === undefined ? {} : { head }) })}`)
    if (!response.ok) {
        throw new Error(await response.text())
    }
    return gitChangesSchema.parse(await response.json())
        .map(({ status, path }) => {
            const [test, browser, ...rest] = path.split('/')
            return { status, path, test, browser, file: rest.join('/') }
        })
        .filter(({ test }) => tests === undefined || tests.includes(test))
        .sort((a, b) => a.path.localeCompare(b.path))
        .map(({ status, path, test, browser, file }): Item => {
            const baseUrl = gitFileUrl(base, path)
            const headUrl = gitFileUrl(head, path)
            return {
                test,
                browser,
                file,
                referenceUrl: baseUrl,
                changed: status !== 'D' && showChanged(file, status === 'M') ? nodeFromUrl(headUrl, file, 'Changed') : undefined,
                delta: status === 'M' ? delayed(() => computedDelta(baseUrl, headUrl, file)) : undefined,
            }
        })
}

function gitFileUrl(ref: string | undefined, path: string): string {
    return `/local-snapshots/git/file?${new URLSearchParams({ path, ...(ref === undefined ? {} : { ref }) })}`
}

async function computedDelta(baseUrl: string, headUrl: string, file: string): Promise<ReactNode> {
    const [ref, act] = await Promise.all([baseUrl, headUrl].map(async (url) => {
        const response = await fetch(url)
        if (!response.ok) {
            throw new Error(await response.text())
        }
        return await response.blob()
    }))
    if (isImage(file)) {
        const delta = imageDelta(await decodePng(ref), await decodePng(act), file)
        if (delta === undefined) {
            return <h3>Within tolerance</h3>
        }
        // Not a canvas: Chrome caps canvases at 32767px, and some screenshots are taller
        const png = encode({ ...delta, channels: 4, depth: 8 }, { zlib: { level: 1 } })
        return <img src={URL.createObjectURL(new Blob([png], { type: 'image/png' }))} alt={`Delta: ${file}`} />
    }
    const delta = textDelta(await decompress(ref, file), await decompress(act, file))
    return delta === undefined ? <h3>Same text</h3> : textNode(delta, true)
}

// Not a canvas, which caps height and premultiplies alpha. fast-png decodes the same pixels as sharp does in CI.
async function decodePng(blob: Blob): Promise<RGBAImage> {
    const png = decode(await blob.arrayBuffer())
    if (png.channels !== 4 || png.depth !== 8 || !(png.data instanceof Uint8Array)) {
        throw new Error(`Expected an 8-bit RGBA PNG, got ${png.channels} channels at depth ${png.depth}`)
    }
    return { width: png.width, height: png.height, data: png.data }
}

function localUrl(tree: 'reference' | 'changed' | 'delta', test: string, path: string): string {
    return encodeURI(`/local-snapshots/${tree}/${test}/${path}`)
}

// A changed text snapshot says nothing its diff doesn't, and can run to tens of megabytes
function showChanged(file: string, hasDelta: boolean): boolean {
    return isImage(file) || !hasDelta
}

function Entries({ items, index, source }: { items: Item[], index: number, source: Source }): ReactNode {
    const navigator = useContext(Navigator.Context)

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent): void => {
            if (event.key === 'ArrowLeft') {
                if (index > 0) {
                    void navigator.navigate({ kind: 'snapshotDiffViewer', ...source, index: index - 1 }, { history: 'replace', scroll: { kind: 'position', top: 0 } })
                }
            }
            else if (event.key === 'ArrowRight') {
                if (index < items.length - 1) {
                    void navigator.navigate({ kind: 'snapshotDiffViewer', ...source, index: index + 1 }, { history: 'replace', scroll: { kind: 'position', top: 0 } })
                }
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => { window.removeEventListener('keydown', handleKeyDown) }
    }, [items.length, navigator, source, index])

    useEffect(() => {
        const range = 2
        items.slice(Math.max(0, index - range), Math.min(items.length, index + range + 1)).forEach((item) => {
            item.changed?.load()
            item.delta?.load()
        })
    }, [items, index])

    if (items.length === 0) {
        return (
            <div>
                <h2>
                    No Entries
                </h2>
            </div>
        )
    }

    if (index >= items.length || index < 0) {
        return (
            <div>
                <h2>
                    Out of Range
                </h2>
            </div>
        )
    }

    return <Diff {...items[index]} source={source} index={index} total={items.length} navigator={navigator} />
}

function Diff({ test, file, referenceUrl, delta, changed, index, total, navigator, source }: Item & { index: number, total: number, navigator: Navigator, source: Source }): ReactNode {
    const canGoBack = index > 0
    const canGoForward = index < total - 1

    const handleBack = (): void => {
        if (canGoBack) {
            void navigator.navigate({ kind: 'snapshotDiffViewer', ...source, index: index - 1 }, { history: 'replace', scroll: { kind: 'position', top: 0 } })
        }
    }

    const handleForward = (): void => {
        if (canGoForward) {
            void navigator.navigate({ kind: 'snapshotDiffViewer', ...source, index: index + 1 }, { history: 'replace', scroll: { kind: 'position', top: 0 } })
        }
    }

    return (
        <div className="wrapper">
            <div className="navigation-buttons">
                <button onClick={handleBack} disabled={!canGoBack}>
                    ← Back
                </button>
                <h2 style={{ margin: 0 }}>
                    (
                    {index + 1}
                    {' '}
                    /
                    {' '}
                    {total}
                    )
                    {' '}
                    {test}
                    {' '}
                    /
                    {' '}
                    {file}
                </h2>
                <button onClick={handleForward} disabled={!canGoForward}>
                    Forward →
                </button>
            </div>
            <div className="container">
                {delta
                    ? (
                            <>
                                <div>
                                    {isImage(file)
                                        ? <img src={referenceUrl} alt={`Reference: ${file}`} />
                                        : <a href={referenceUrl}>Reference</a>}
                                </div>
                                <div>
                                    <LazyNode node={delta.get} />
                                </div>
                            </>
                        )
                    : changed
                        ? (
                                <div>
                                    <h3>
                                        New File
                                    </h3>
                                </div>
                            )
                        : (
                                <div>
                                    <h3>
                                        Deleted File
                                    </h3>
                                    {isImage(file) ? <img src={referenceUrl} alt={`Reference: ${file}`} /> : <a href={referenceUrl}>Reference</a>}
                                </div>
                            )}
                {changed
                    ? (
                            <div>
                                <LazyNode node={changed.get} />
                            </div>
                        )
                    : undefined}
            </div>
        </div>
    )
}

function LazyNode({ node }: { node: Promise<ReactNode> }): ReactNode {
    const { result, loading } = useOrderedResolve(node, 'LazyNode')

    if (result === undefined || loading) {
        return <LongLoad />
    }
    else {
        return result
    }
}

const patKey = 'github-personal-access-token'

function getPAT(): string {
    let result = localStorage.getItem(patKey)
    while (result === null) {
        result = prompt('Github Personal Access Token')
    }
    localStorage.setItem(patKey, result)
    return result
}

function zipReader(artifactId: string): ZipReader<unknown> {
    return new ZipReader(new CustomReader(artifactId))
}

class CustomReader extends Reader<void> {
    constructor(readonly artifactId: string) {
        super()
    }

    override size = 0
    url = ''

    blockSize = 1_000_000

    override async init(): Promise<void> {
        await super.init?.()
        while (true) {
            const head = await fetch(`https://api.github.com/repos/kavigupta/urbanstats/actions/artifacts/${this.artifactId}/zip`, {
                method: 'HEAD',
                headers: {
                    Authorization: `Bearer ${getPAT()}`,
                },
            })

            if (head.status !== 200) {
                if (confirm(`${head.status} Accessing Github. Likely a problem with the access token. Cancel to retry, OK to clear token and prompt for a new one`)) {
                    localStorage.removeItem(patKey)
                }
                continue
            }

            this.size = z.coerce.number().parse(head.headers.get('Content-Length'))
            this.url = head.url
            break
        }
    }

    blocks = new DefaultMap<number, Promise<Uint8Array>>(async (blockIndex) => {
        const start = blockIndex * this.blockSize
        const end = Math.min(start + this.blockSize - 1, this.size - 1)
        const response = await fetch(this.url, {
            headers: {
                Range: `bytes=${start}-${end}`,
            },
        })
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`)
        }
        return new Uint8Array(await response.arrayBuffer())
    })

    override async readUint8Array(index: number, length: number): Promise<Uint8Array> {
        const result = new Uint8Array(length)
        let resultOffset = 0

        while (resultOffset < length) {
            const currentIndex = index + resultOffset
            const blockIndex = Math.floor(currentIndex / this.blockSize)
            const blockOffset = currentIndex % this.blockSize

            const block = await this.blocks.get(blockIndex)
            const bytesToCopy = Math.min(length - resultOffset, this.blockSize - blockOffset, block.length - blockOffset)

            result.set(block.slice(blockOffset, blockOffset + bytesToCopy), resultOffset)
            resultOffset += bytesToCopy
        }

        return result
    }
}

function deltaName(file: string): string {
    return isImage(file) ? file : `${file}.diff`
}

interface Delayed { load: () => void, get: Promise<ReactNode> }

function delayed(render: () => Promise<ReactNode>): Delayed {
    let resolve: () => void
    return {
        load: () => {
            resolve()
        },
        get: (async () => {
            await new Promise<void>((r) => {
                resolve = r
            })
            return await render()
        })().catch(errorNode),
    }
}

// Rather than rejecting, which useOrderedResolve would show as loading forever, and which is
// unhandled for the neighbours loaded ahead of time
function errorNode(error: unknown): ReactNode {
    return <pre>{String(error)}</pre>
}

function nodeFromEntry(entry: FileEntry, label: string): Delayed {
    return delayed(async () => {
        if (isImage(entry.filename)) {
            const writer = new Data64URIWriter('image/png')
            await entry.getData(writer)
            return <img src={await writer.getData()} alt={`${label}: ${entry.filename}`} />
        }
        return textNode(await textFromEntry(entry), entry.filename.endsWith('.diff'))
    })
}

function nodeFromUrl(url: string, file: string, label: string): Delayed {
    return delayed(async () => {
        if (isImage(file)) {
            return <img src={url} alt={`${label}: ${file}`} />
        }
        const response = await fetch(url)
        return textNode(await decompress(await response.blob(), file), file.endsWith('.diff'))
    })
}

async function textFromEntry(entry: FileEntry): Promise<string> {
    if (entry.filename.endsWith('.gz')) {
        const writer = new Uint8ArrayWriter()
        await entry.getData(writer)
        return await decompress(new Blob([await writer.getData()]), entry.filename)
    }
    const writer = new TextWriter()
    await entry.getData(writer)
    return await writer.getData()
}

async function decompress(blob: Blob, file: string): Promise<string> {
    if (!file.endsWith('.gz')) {
        return await blob.text()
    }
    return await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

const maxTextLines = 1000

function textNode(text: string, colorize: boolean): ReactNode {
    const lines = text.split('\n')
    const shown = lines.slice(0, maxTextLines)
    return (
        <pre className="snapshot-text">
            {shown.map((line, lineNumber) => (
                <div key={lineNumber} className={colorize ? diffLineClass(line) : undefined}>
                    {line === '' ? ' ' : line}
                </div>
            ))}
            {lines.length > shown.length ? <div>{`... ${lines.length - shown.length} more lines`}</div> : undefined}
        </pre>
    )
}

function diffLineClass(line: string): string | undefined {
    switch (line[0]) {
        case '+':
            return 'diff-added'
        case '-':
            return 'diff-removed'
        case '@':
            return 'diff-hunk'
        default:
            return undefined
    }
}
