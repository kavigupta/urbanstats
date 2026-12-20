import { existsSync } from 'fs'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'

import chalkTemplate from 'chalk-template'
import { execa, ExecaChildProcess } from 'execa'
import { globSync } from 'glob'
import createTestCafe from 'testcafe'
import { z } from 'zod'
import { argumentParser } from 'zodcli'

import { port } from '../../port'

import { checkSnapshots } from './check-snapshots'
import { chromeArgs } from './chrome-args'
import { startProxy } from './ci_proxy'
import { github } from './github-utils'
import { runE2eTestsDocker } from './run-e2e-tests-docker'
import { testCafePorts } from './testcafe-ports'
import { booleanArgument, changedSnapshots, getA11yOnlyFailures, getTOTPWait, setA11yOnlyFailures, setTOTPWait, testFile, TestHistory, TestResult, testsFromGlobs, updateReferences, writeChangedSnapshotsManifest } from './util'

const options = argumentParser({
    options: z.object({
        proxy: booleanArgument({ defaultValue: false }),
        browser: z.union([z.literal('chrome'), z.literal('chromium')]).default('chrome'),
        test: z.array(z.string()).default(() => { throw new Error(`Missing --test=<glob> argument. E.g. npm run test:e2e -- --test='test/*.test.ts'`) }),
        headless: booleanArgument({ defaultValue: true }),
        video: booleanArgument({ defaultValue: false }),
        compare: booleanArgument({ defaultValue: false }),
        // Overwrite the reference snapshots with what this run produced, for the tests that passed.
        write: booleanArgument({ defaultValue: false }),
        timeLimitSeconds: z.optional(z.coerce.number().int()), // Enforced at 1x if the test file has changed compared to `baseRef`. Otherwise, enforced at 2x
        tries: z.optional(z.coerce.number().int()).default(1), // Enforced at 1x if the test file has changed compared to `baseRef`. Otherwise, enforced at 2x
        baseRef: z.optional(z.string()),
        live: booleanArgument({ defaultValue: false }),
        // `ci` runs tests in an environment very similar to the CI. `host-arch` builds that environment for the
        // host's architecture instead, which is much faster on an ARM Mac, but renders differently enough that
        // `--compare` no longer matches the reference screenshots.
        docker: z.optional(z.union([
            z.literal('none'),
            z.literal('ci'),
            z.literal('host-arch'),
            z.null().transform(() => 'ci' as const),
        ])).default('none'),
        // Serves the display of a `--docker` run over VNC, opening Screen Sharing on a Mac. Does nothing without `--docker`.
        vnc: booleanArgument({ defaultValue: false }),
        remoteDebuggingPort: z.optional(z.coerce.number().int()), // Connect with `chrome://inspect` in your browser.
        // Whitespace-separated options for `docker run`. `zodcli` eats everything after a second
        // `=`, so write them in the form `--docker-options='--cpus 2'`, not `--cpus=2`.
        dockerOptions: z.optional(z.string()).default(''),
    }).strict(),
}).parse(process.argv.slice(2))

if (options.docker !== 'none') {
    const argsWithoutDocker = process.argv.slice(2).filter(arg => !/--docker(-options)?($|=)/.test(arg))
    const exitCode = await runE2eTestsDocker(argsWithoutDocker, options.docker === 'host-arch', options.dockerOptions.split(/\s+/).filter(option => option !== ''), options.vnc)
    process.exit(exitCode)
}

const tests = testsFromGlobs(options.test)

if (options.headless) {
    // Start display subsystem to browser can run
    // Not a fixed display number, since --network host containers share abstract X sockets
    const xvfb = execa('Xvfb', ['-displayfd', '1', '-ac', '-screen', '0', '2560x1920x24'])
    process.env.DISPLAY = await new Promise<string>(resolve => xvfb.stdout!.once('data', (data: Buffer) => { resolve(`:${data.toString().trim()}`) }))
    void execa('bash', ['-c', 'fluxbox >/dev/null 2>&1'])
    if (process.env.URBANSTATS_VNC_PASSWORD) {
        void execa('bash', ['-c', 'x11vnc -display "$DISPLAY" -rfbport "$URBANSTATS_VNC_PORT" -passwd "$URBANSTATS_VNC_PASSWORD" -localhost -forever -shared -quiet'])
    }
}

if (options.proxy) {
    await startProxy()
}

const testcafe = await createTestCafe('localhost', ...testCafePorts())

const testHistory: TestHistory = []

const playwrightReport = path.resolve('test-results/report.json')

const gh = process.env.GITHUB_ACTIONS ? await github() : undefined

for (const test of tests) {
    const numTries = options.tries * (await testFileDidChange(test) ? 1 : 2)
    let retries = 0
    let result: TestResult
    let cpuSeconds: number | null
    let peakMemoryBytes: number | null

    await fs.rm(`failed_attempts/${test}`, { recursive: true, force: true })

    retry: while (true) {
        if (gh) {
            console.warn(`::group::${testFile(test)} attempt ${retries + 1}`)
        }
        console.warn(chalkTemplate`{cyan ${testFile(test)} attempt ${(retries + 1)} running...}`)
        const cpuBefore = await cgroupCpuSeconds()
        // Per attempt, so a read still in flight from a failed attempt can't land in the next one's
        let attemptPeakMemoryBytes = await cgroupMemoryBytes()
        const memorySampler = setInterval(() => {
            void cgroupMemoryBytes().then((bytes) => {
                if (bytes !== null && attemptPeakMemoryBytes !== null) {
                    attemptPeakMemoryBytes = Math.max(attemptPeakMemoryBytes, bytes)
                }
            })
        }, 1000)
        result = await runTest(test)
        clearInterval(memorySampler)
        peakMemoryBytes = attemptPeakMemoryBytes
        const cpuAfter = await cgroupCpuSeconds()
        cpuSeconds = cpuBefore === null || cpuAfter === null ? null : cpuAfter - cpuBefore
        printResult({ test, result, retries })
        switch (result.status) {
            case 'success':
                break retry
            case 'timeout':
            case 'failure':
                if (retries + 1 === numTries) {
                    console.error(chalkTemplate`{red ${testFile(test)} Out of retries}`)
                    break retry
                }
                console.warn(chalkTemplate`{red ${testFile(test)} failed... trying again}`)
                if (gh) {
                    console.warn(`::endgroup::`)
                }
                // The next attempt deletes these. Kept apart from them so they can't become references.
                await Promise.all(globSync([`test_snapshots/${test}/**/*.error.png`, `{delta,changed_snapshots,debug_logs}/${test}/**`], { nodir: true, ignore: 'changed_snapshots/**/*.error.png' })
                    .map(file => fs.cp(file, `failed_attempts/${test}/${retries + 1}/${file}`)))
                retries++
        }
    }

    if (gh) {
        console.warn(`::endgroup::`)
        console.warn(result.status === 'success' ? '✅' : '❌')
    }

    testHistory.push({
        test,
        result,
        retries,
        cpuSeconds,
        peakMemoryBytes,
        github: gh && {
            jobId: gh.currentJobId(),
        },
    })
}

testHistory.forEach(printResult)

await fs.mkdir('test_histories', { recursive: true })
await fs.writeFile(`test_histories/${process.env.GITHUB_ACTIONS ? crypto.randomUUID() : 'history'}.json`, JSON.stringify(testHistory))

const testsWithChangedSnapshots = tests.filter(test => changedSnapshots(test).length > 0)

if (testsWithChangedSnapshots.length > 0) {
    const url = `http://localhost:${port()}/snapshot-diff-viewer.html?tests=${encodeURIComponent(testsWithChangedSnapshots.join(','))}`
    console.warn(chalkTemplate`{yellow Snapshots changed. View the diffs at ${url}}`)
}

if (testHistory.some(({ result }) => result.status !== 'success')) {
    process.exit(1)
}

process.exit(0) // Needed to clean up subprocesses

function printResult({ test, result, retries }: { test: string, result: TestResult, retries: number }): void {
    switch (result.status) {
        case 'success':
            console.warn(chalkTemplate`{green.bold ${testFile(test)} succeeded (${retries} retries)}`)
            break
        case 'failure':
            console.warn(chalkTemplate`{red.bold ${testFile(test)} failed due to ${result.reason} (${retries} retries)}`)
            break
        case 'timeout':
            console.error(chalkTemplate`{red ${testFile(test)} took too long! (allowed duration ${result.timeLimitSeconds}s) (${retries} retries)}`)
            break
    }
}

async function cgroupCpuSeconds(): Promise<number | null> {
    const stat = await fs.readFile('/sys/fs/cgroup/cpu.stat', 'utf-8').catch(() => null)
    const usage = stat === null ? undefined : /^usage_usec (\d+)$/m.exec(stat)?.[1]
    return usage === undefined ? null : parseInt(usage) / 1e6
}

async function cgroupMemoryBytes(): Promise<number | null> {
    const stat = await fs.readFile('/sys/fs/cgroup/memory.stat', 'utf-8').catch(() => null)
    if (stat === null) {
        return null
    }
    const field = (name: string): number => parseInt(new RegExp(`^${name} (\\d+)$`, 'm').exec(stat)![1])
    return field('anon') + field('shmem')
}

async function testFileDidChange(test: string): Promise<boolean> {
    if (options.baseRef === undefined) {
        // No baseRef defined, we're running on local, and don't want to retry there
        return true
    }
    if (options.baseRef === '') {
        // We're running on CI with an unspecified base ref, we do want to retry there
        return false
    }
    return await execa('git', ['diff', '--exit-code', `origin/${options.baseRef}`, '--', testFile(test)], { reject: false }).then(({ exitCode }) => {
        if (exitCode === 0 || exitCode === 1) {
            return exitCode === 1
        }
        else {
            throw new Error(`Unexpected exit code ${exitCode}`)
        }
    })
}

function testCafeRunner(test: string): Runner {
    let runner = testcafe[options.live ? 'createLiveModeRunner' : 'createRunner']()
        .src(testFile(test))
        .browsers([`chrome:${options.browser}${options.remoteDebuggingPort ? `:cdpPort=${options.remoteDebuggingPort}` : ''} ${[
            ...chromeArgs,
            ...(options.remoteDebuggingPort ? [`--remote-debugging-port=${options.remoteDebuggingPort}`] : []),
        ].join(' ')}`])
        // Explicitly interpolate test here so we don't add the error to the directory
        // Pattern is only used for take on fail, we make our own pattern otherwise
        .screenshots(`test_snapshots/${test}`, true, `\${BROWSER}/\${TEST}.error.png`)

    if (options.video) {
        runner = runner.video(`videos/${test}`, {
            pathPattern: '${BROWSER}/${TEST}.mp4',
        })
    }

    return runner
}

function playwrightProcess(test: string): ExecaChildProcess {
    if (options.live) {
        throw new Error(`--live is only for TestCafe tests. To iterate on ${testFile(test)}, narrow it with test.only.`)
    }
    return execa('playwright', ['test', testFile(test), '--reporter=list,json', ...(options.video ? [`--output=videos/${test}`] : [])], {
        preferLocal: true,
        stdio: 'inherit',
        reject: false,
        env: {
            PLAYWRIGHT_JSON_OUTPUT_FILE: playwrightReport,
            URBANSTATS_E2E_BROWSER: options.browser,
            URBANSTATS_E2E_VIDEO: options.video ? '1' : '0',
            ...(options.remoteDebuggingPort ? { URBANSTATS_E2E_REMOTE_DEBUGGING_PORT: `${options.remoteDebuggingPort}` } : {}),
        },
    })
}

async function playwrightFailures({ exitCode }: { exitCode: number }): Promise<number> {
    if (exitCode === 0) {
        return 0
    }
    const report = await fs.readFile(playwrightReport, 'utf-8').catch(() => undefined)
    const unexpected = report === undefined ? 0 : z.object({ stats: z.object({ unexpected: z.number() }) }).parse(JSON.parse(report)).stats.unexpected
    // A file that doesn't load fails without any of its tests failing
    return Math.max(unexpected, 1)
}

async function runTest(test: string): Promise<TestResult> {
    // Remove artifacts for test
    await Promise.all(globSync(`{test_snapshots,delta,videos,changed_snapshots,debug_logs}/${test}/**`, { nodir: true }).map(file => fs.rm(file)))

    // Reset TOTP wait
    await setTOTPWait(test, 0)
    await setA11yOnlyFailures(test, 0)
    await fs.rm(playwrightReport, { force: true })

    await waitForReleasedChromeProfiles()

    const playwright = testFile(test).endsWith('.spec.ts') ? playwrightProcess(test) : undefined

    const runningTests = (async () => {
        const start = Date.now()
        const failed = playwright !== undefined
            ? await playwrightFailures(await playwright)
            : await testCafeRunner(test).run({
                assertionTimeout: 5000,
                selectorTimeout: 5000,
                disableMultipleWindows: true,
            })
        return { status: 'ran' as const, failed, duration: Date.now() - start }
    })()

    const timeLimitSeconds = options.live ? 1_000_000 : (options.timeLimitSeconds ?? 10_000) * (await testFileDidChange(test) ? 1 : 2)

    const result = await withTimeout(runningTests, async () => timeLimitSeconds + await getTOTPWait(test))

    // Waited for, so the next attempt doesn't share the display or snapshots with a dying one
    if (result.status === 'timeout' && playwright !== undefined) {
        playwright.kill()
        await playwright
    }

    // The accessibility check runs after the test body, so those tests still produced all their snapshots
    const a11yOnly = result.status === 'ran' && result.failed > 0 && result.failed === await getA11yOnlyFailures(test)

    const snapshotsPassed = await maybeCompare(test, result.status === 'ran' && (result.failed === 0 || a11yOnly))

    if (result.status === 'timeout') {
        return { ...result, timeLimitSeconds }
    }

    // A test that fails stops early, so its snapshots aren't comparable
    if (result.failed > 0 && !a11yOnly) {
        return { status: 'failure', duration: result.duration, reason: 'assertions' }
    }

    if (a11yOnly) {
        return { status: 'failure', duration: result.duration, reason: snapshotsPassed ? 'a11y' : 'a11y+snapshots' }
    }

    if (!snapshotsPassed) {
        return { status: 'failure', duration: result.duration, reason: 'snapshots' }
    }

    return { status: 'success', duration: result.duration }
}

async function maybeCompare(test: string, success: boolean): Promise<boolean> {
    if (options.compare || options.write) {
        // If there were no failures, delete any generated .error.png so they don't set off the comparison
        if (success) {
            await Promise.all(globSync(`test_snapshots/${test}/**/*.error.png`, { nodir: true }).map(file => fs.rm(file)))
        }

        // A test that times out can leave a half-written PNG, which shouldn't take the runner down with it
        const snapshotsMatch = await checkSnapshots(test).catch((error: unknown) => {
            console.error(error)
            return false
        })

        if (options.write) {
            // A test that stopped early only produced some of its snapshots
            if (success) {
                await updateReferences(test)
            }
            return true
        }

        await writeChangedSnapshotsManifest(test)

        if (!snapshotsMatch) {
            return false
        }
    }

    return true
}

/**
 * TestCafe unlocks the last test's Chrome profile before deleting it, and deleting it kills any Chrome
 * whose arguments name it. A browser launched in between reuses the unlocked profile and dies with it.
 */
async function waitForReleasedChromeProfiles(): Promise<void> {
    const root = path.join(os.tmpdir(), 'testcafe')
    const deadline = Date.now() + 15_000
    while (Date.now() < deadline) {
        const released = (await fs.readdir(root).catch(() => []))
            .filter(dir => dir.startsWith('chrome-profile-') && !existsSync(path.join(root, dir, '.testcafe-lockfile')))
        if (released.length === 0) {
            return
        }
        await new Promise(resolve => setTimeout(resolve, 100))
    }
}

async function withTimeout<T>(promise: Promise<T>, getTimeoutSeconds: () => Promise<number>): Promise<T | { status: 'timeout' }> {
    const timeoutPromise = (async () => {
        let waited = 0
        let timeout
        while ((timeout = (await getTimeoutSeconds()) * 1000) > waited) {
            const toWait = timeout - waited
            await new Promise(resolve => setTimeout(resolve, toWait))
            waited += toWait
        }
        return { status: 'timeout' as const }
    })()
    return await Promise.race([promise, timeoutPromise])
}
