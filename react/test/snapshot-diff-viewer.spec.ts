import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

import { expect, Locator, Page } from '@playwright/test'
import { execa, ExecaChildProcess } from 'execa'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { freePort } from './scripts/run-e2e-tests-docker'

// The git endpoints and a local run's snapshots are served by the dev server, which CI doesn't
// otherwise run. Its own output path keeps it from overwriting the scripts of a dev server that's
// already running.

// From before "String comparisons" (#2489), which adds references, through "Rename the US Census
// source to National Census" (#2546), which modifies them. Removing a flaky test (#2496) deletes one.
const base = '44d49491777ce774894cde06c2ee517a4bfc6fb2'
const head = '8c062719de55217ad619d1096de5e93fd040a41c'

// The local run takes base's references as its references, and head's as what it produced
const runTests = ['statistics', 'infinite-statval']

let devServer: ExecaChildProcess | undefined
let tempDir: string
let devServerUrl: string

async function openViewer(page: Page, params: Record<string, string>): Promise<void> {
    await page.goto(`${devServerUrl}/snapshot-diff-viewer.html?${new URLSearchParams(params).toString()}`)
    await waitForLoading(page)
}

function withExactText(page: Page, selector: string, text: string): Locator {
    return page.locator(`${selector}:text-is(${JSON.stringify(text)})`)
}

async function extractReferences(ref: string, dest: string): Promise<void> {
    const present = (await execa('git', ['ls-tree', '--name-only', ref, ...runTests.map(name => `reference_test_snapshots/${name}`)], { cwd: '..' })).stdout.split('\n')
    await fs.mkdir(dest, { recursive: true })
    await execa('bash', ['-c', 'git archive "$0" "${@:2}" | tar -x --strip-components=1 -C "$1"', ref, dest, ...present], { cwd: '..' })
}

async function magentaIndicatorRows(page: Page): Promise<number> {
    return await page.evaluate(() => {
        const img = document.querySelectorAll<HTMLImageElement>('.container img')[1]
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const context = canvas.getContext('2d')!
        context.drawImage(img, 0, 0)
        const column = context.getImageData(img.naturalWidth - 50, 0, 1, img.naturalHeight).data
        let rows = 0
        for (let i = 0; i < column.length; i += 4) {
            if (column[i] === 255 && column[i + 1] === 0 && column[i + 2] === 255) {
                rows++
            }
        }
        return rows
    })
}

urbanstatsFixture('snapshot diff viewer', `${target}/index.html`, {}, () => {
    test.beforeAll(async () => {
        // Covers the dev server's five-minute start deadline below
        test.setTimeout(10 * 60 * 1000)
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'snapshot-diff-viewer-'))
        const siteDir = path.join(tempDir, 'site')
        const runRoot = path.join(tempDir, 'run')

        await extractReferences(base, path.join(runRoot, 'reference_test_snapshots'))
        await extractReferences(head, path.join(runRoot, 'react', 'test_snapshots'))
        // In a process of its own, since the comparison works relative to the current directory
        const scripts = path.resolve('test/scripts')
        await execa(process.execPath, [fileURLToPath(import.meta.resolve('tsx/cli')), '--eval', `(async () => {
            const { checkSnapshots } = await import(${JSON.stringify(`${scripts}/check-snapshots.ts`)})
            const { writeChangedSnapshotsManifest } = await import(${JSON.stringify(`${scripts}/util.ts`)})
            for (const test of ${JSON.stringify(runTests)}) {
                await checkSnapshots(test)
                await writeChangedSnapshotsManifest(test)
            }
        })()`], { cwd: path.join(runRoot, 'react') })

        await fs.mkdir(siteDir)
        await fs.writeFile(path.join(siteDir, 'snapshot-diff-viewer.html'), await (await fetch(`${target}/snapshot-diff-viewer.html`)).text())
        const port = await freePort()
        devServerUrl = `http://localhost:${port}`
        // Not through npx, whose signal handling leaves rspack running after kill()
        devServer = execa('rspack', ['serve', '--mode=development', '--env', `directory=${siteDir}`, '--env', `snapshotsRoot=${runRoot}`, '--output-path', path.join(siteDir, 'scripts')], {
            env: { PORT: port.toString(), NODE_ENV: 'development' },
            all: true,
            reject: false,
            cleanup: true,
        })
        const exited = devServer.then(({ exitCode, all }) => {
            throw new Error(`Dev server exited with ${exitCode}:\n${all}`)
        })
        const started = (async () => {
            const deadline = Date.now() + 5 * 60 * 1000
            while (!await fetch(`${devServerUrl}/scripts/index.js`).then(response => response.ok, () => false)) {
                if (Date.now() > deadline) {
                    throw new Error('Dev server did not start')
                }
                await new Promise(resolve => setTimeout(resolve, 1000))
            }
        })()
        await Promise.race([started, exited])
    })

    test.afterAll(async () => {
        devServer?.kill()
        await fs.rm(tempDir, { recursive: true, force: true })
    })

    test('lists every changed reference', async ({ page }) => {
        await openViewer(page, { base, head })
        // The first load of this server's bundle and git listing can be slow on a busy CI machine
        await expect(page.locator('h2')).toHaveText(/^\(1 \/ 217\) /, { timeout: 30_000 })
    })

    test('shows a modified image beside its delta', async ({ page }) => {
        await openViewer(page, { base, head, tests: 'statistics' })
        await expect(page.locator('h2')).toHaveText('(1 / 31) statistics / add columns starting from a statname-1.png')
        await expect(page.locator('.container img')).toHaveCount(3)
        await expect.poll(() => magentaIndicatorRows(page)).toBeGreaterThan(0)
    })

    test('diffs text', async ({ page }) => {
        await openViewer(page, { base, head, tests: 'statistics', index: '5' })
        await expect(page.locator('h2')).toHaveText('(6 / 31) statistics / csv-export-population-statistics.csv')
        await expect(withExactText(page, '.diff-removed', '-"Name","Population [US Census]","Population [US Census] Ord","Population [US Census] percentile"')).toBeVisible()
        await expect(withExactText(page, '.diff-added', '+"Name","Population [National Census]","Population [National Census] Ord","Population [National Census] percentile"')).toBeVisible()
    })

    test('diffs gzipped text', async ({ page }) => {
        await openViewer(page, { base, head, tests: 'mapper_x1' })
        await expect(page.locator('h2')).toHaveText('(1 / 1) mapper_x1 / mapping-geojson-negative-default-value.json.gz')
        await expect(page.locator('pre.snapshot-text', { hasText: /^reference and actual agree on the first \d+ and last \d+ lines\./ })).toBeVisible()
    })

    test('shows added and deleted files', async ({ page }) => {
        await openViewer(page, { base, head, tests: 'infinite-statval' })
        await expect(withExactText(page, 'h3', 'New File')).toBeVisible()
        await openViewer(page, { base, head, tests: 'mapper-ux_x1' })
        await expect(page.locator('h2')).toHaveText('(1 / 1) mapper-ux_x1 / mobile appearance-1.png')
        await expect(withExactText(page, 'h3', 'Deleted File')).toBeVisible()
        await expect(page.locator('.container img')).toHaveCount(1)
    })

    test('navigates with the buttons and arrow keys', async ({ page }) => {
        await openViewer(page, { base, head, tests: 'infinite-statval' })
        await withExactText(page, 'button', 'Forward →').click()
        await expect(page.locator('h2')).toHaveText('(2 / 2) infinite-statval / an unbounded value is written as an infinity, not as a missing one-1.png')
        await expect(page).toHaveURL(new RegExp(`base=${base}`))
        await expect(page).toHaveURL(/index=1/)
        await page.keyboard.press('ArrowLeft')
        await expect(page.locator('h2')).toHaveText('(1 / 2) infinite-statval / an unbounded value below zero keeps its sign-1.png')
        await expect(withExactText(page, 'button', '← Back')).toHaveAttribute('disabled')
    })

    test('shows a bad ref rather than loading forever', async ({ page }) => {
        await openViewer(page, { base: 'no-such-ref' })
        await expect(page.locator('pre', { hasText: /bad revision 'no-such-ref'/ })).toBeVisible()
    })

    test('reads a local run', async ({ page }) => {
        await openViewer(page, { tests: runTests.join(',') })
        await expect(page.locator('h2')).toHaveText(/^\(1 \/ \d+\) statistics \/ add columns starting from a statname-1\.png$/)
        await expect(page.locator('.container img')).toHaveCount(3)
        await expect.poll(() => magentaIndicatorRows(page)).toBeGreaterThan(0)
    })

    test('reads a local run\'s text diff', async ({ page }) => {
        await openViewer(page, { tests: 'statistics', index: '5' })
        await expect(page.locator('h2')).toHaveText(/ statistics \/ csv-export-population-statistics\.csv$/)
        await expect(withExactText(page, '.diff-added', '+"Name","Population [National Census]","Population [National Census] Ord","Population [National Census] percentile"')).toBeVisible()
    })

    test('reads a local run\'s new files', async ({ page }) => {
        await openViewer(page, { tests: 'infinite-statval' })
        await expect(page.locator('h2')).toHaveText('(1 / 2) infinite-statval / an unbounded value below zero keeps its sign-1.png')
        await expect(withExactText(page, 'h3', 'New File')).toBeVisible()
        await expect(page.locator('.container img')).toHaveCount(1)
    })

    test('has nothing to show for a test the run didn\'t change', async ({ page }) => {
        await openViewer(page, { tests: 'article_x0' })
        await expect(withExactText(page, 'h2', 'No Entries')).toBeVisible()
    })
})
