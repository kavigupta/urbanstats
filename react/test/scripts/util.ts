import assert from 'assert'
import { existsSync } from 'fs'
import fs from 'fs/promises'
import path from 'path'

import chalkTemplate from 'chalk-template'
import { globSync } from 'glob'
import { z } from 'zod'

export function booleanArgument({ defaultValue }: { defaultValue: boolean }): typeof result {
    const result = z.optional(z.union([
        z.literal('true').transform(() => true),
        z.literal('false').transform(() => false),
        z.null().transform(() => true),
    ])).default(defaultValue ? 'true' : 'false')
    return result
}

export async function getTOTPWait(testName: string): Promise<number> {
    try {
        return z.number().parse(JSON.parse(await fs.readFile(`totp_wait_time/${testName}.json`, 'utf-8')))
    }
    catch {
        return 0
    }
}

export async function setTOTPWait(testName: string, newValue: number): Promise<void> {
    await fs.mkdir('totp_wait_time', { recursive: true })
    await fs.writeFile(`totp_wait_time/${testName}.json`, JSON.stringify(newValue))
}

// Tests that failed only because of accessibility violations, which are asserted after the test body
export async function getA11yOnlyFailures(testName: string): Promise<number> {
    try {
        return z.number().parse(JSON.parse(await fs.readFile(`a11y_only_failures/${testName}.json`, 'utf-8')))
    }
    catch {
        return 0
    }
}

export async function setA11yOnlyFailures(testName: string, newValue: number): Promise<void> {
    await fs.mkdir('a11y_only_failures', { recursive: true })
    await fs.writeFile(`a11y_only_failures/${testName}.json`, JSON.stringify(newValue))
}

export const repoInfo = {
    owner: 'kavigupta',
    // eslint-disable-next-line no-restricted-syntax -- Repo identifier not branding
    repo: 'urbanstats',
}

export const testRecordsSchema = z.record(z.object({ duration: z.number(), cpuSeconds: z.number(), peakMemoryBytes: z.number() }))

export const testHistorySchema = z.array(z.object({
    test: z.string(),
    result: z.discriminatedUnion('status', [
        z.object({ status: z.literal('timeout'), timeLimitSeconds: z.number() }),
        z.object({ status: z.literal('success'), duration: z.number() }),
        z.object({ status: z.literal('failure'), duration: z.number(), reason: z.enum(['assertions', 'snapshots', 'a11y', 'a11y+snapshots']) }),
    ]),
    retries: z.number(),
    // Of the container, over the last attempt. Null where there's no cgroup to read, as on a Mac.
    cpuSeconds: z.number().nullable(),
    // anon + shmem, sampled each second, since the cgroup's own peak covers its whole life
    peakMemoryBytes: z.number().nullable(),
    github: z.optional(z.object({
        jobId: z.number(),
        stepNumber: z.number(),
    })),
}))

export type TestHistory = z.infer<typeof testHistorySchema>

export type TestResult = TestHistory[number]['result']

export async function loadAndMergeTestHistories(): Promise<TestHistory> {
    const historiesFiles = globSync('test_histories/*.json')

    const processedTests = new Set<string>()

    const rawResult = await Promise.all(historiesFiles.map(async (historyFile) => {
        const history = testHistorySchema.parse(JSON.parse(await fs.readFile(historyFile, 'utf-8')))
        for (const result of history) {
            assert(!processedTests.has(result.test), 'Duplicate test histories!')
            processedTests.add(result.test)
        }
        return history
    }))

    return rawResult.flat()
}

/** Playwright tests are `.spec.ts` and TestCafe tests `.test.ts`. */
export function testFile(test: string): string {
    const playwright = `test/${test}.spec.ts`
    const testCafe = `test/${test}.test.ts`
    if (!existsSync(playwright)) {
        return testCafe
    }
    // Both would share the test's name, and so its snapshots, durations and CI lane
    if (existsSync(testCafe)) {
        throw new Error(`${playwright} and ${testCafe} both exist. Delete the TestCafe file when porting it to Playwright.`)
    }
    return playwright
}

export function testsFromGlobs(globs: string[]): string[] {
    const testFiles = globSync(globs)
    if (testFiles.length === 0) {
        console.error(`No test files found for ${globs.join(', ')}`)
        process.exit(1)
    }
    return testFiles.map(file => /test\/(.+)\.(?:test|spec)\.ts/.exec(file)![1])
}

const changedSnapshotsManifest = 'manifest.json'

/** Paths relative to the test's directory, so they resolve against the reference and delta trees too. */
export function changedSnapshots(test: string): string[] {
    return globSync(`changed_snapshots/${test}/**`, { nodir: true })
        .map(file => path.relative(`changed_snapshots/${test}`, file))
        .filter(file => file !== changedSnapshotsManifest && !file.endsWith('.error.png'))
}

/** The snapshot diff viewer's index of a local run, since it can't list the directories itself. */
export async function writeChangedSnapshotsManifest(test: string): Promise<void> {
    const changed = changedSnapshots(test)
    if (changed.length === 0) {
        return
    }
    const delta = globSync(`delta/${test}/**`, { nodir: true }).map(file => path.relative(`delta/${test}`, file))
    await fs.writeFile(path.join('changed_snapshots', test, changedSnapshotsManifest), JSON.stringify({ changed, delta }))
}

export async function updateReferences(test: string): Promise<void> {
    const changed = changedSnapshots(test)
    await Promise.all(changed.map(async (file) => {
        const destination = path.join('..', 'reference_test_snapshots', test, file)
        await fs.mkdir(path.dirname(destination), { recursive: true })
        await fs.copyFile(path.join('changed_snapshots', test, file), destination)
    }))
    // The deltas are against references that no longer exist, so leaving them would only mislead.
    await Promise.all([`changed_snapshots/${test}`, `delta/${test}`].map(dir => fs.rm(dir, { recursive: true, force: true })))
    console.warn(chalkTemplate`{green ${testFile(test)} updated ${changed.length} reference snapshots}`)
}
