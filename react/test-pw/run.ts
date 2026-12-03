import fs from 'fs/promises'

import { execa } from 'execa'

import { checkSnapshots } from '../test/scripts/check-snapshots'
import { startProxy } from '../test/scripts/ci_proxy'

const [test, mode] = process.argv.slice(2)
const headless = mode === 'headless'

if (process.env.GITHUB_ACTIONS) {
    await startProxy()
}

if (!headless) {
    // As in run-e2e-tests.ts: the browser is headed, in Xvfb
    const xvfb = execa('Xvfb', ['-displayfd', '1', '-ac', '-screen', '0', '2560x1920x24'])
    process.env.DISPLAY = await new Promise<string>(resolve => xvfb.stdout!.once('data', (data: Buffer) => { resolve(`:${data.toString().trim()}`) }))
    void execa('bash', ['-c', 'fluxbox >/dev/null 2>&1'])
}

async function cgroupCpuSeconds(): Promise<number | null> {
    const stat = await fs.readFile('/sys/fs/cgroup/cpu.stat', 'utf-8').catch(() => null)
    const usage = stat === null ? undefined : /^usage_usec (\d+)$/m.exec(stat)?.[1]
    return usage === undefined ? null : parseInt(usage) / 1e6
}

await fs.rm(`test_snapshots/${test}`, { recursive: true, force: true })

const cpuBefore = await cgroupCpuSeconds()
const start = Date.now()
const { exitCode } = await execa('npx', ['playwright', 'test', '--config', 'test-pw/playwright.config.ts', `test-pw/${test}.spec.ts`], {
    stdio: 'inherit',
    reject: false,
    env: { PW_HEADLESS: headless ? '1' : '0', PW_CHROMIUM: process.env.PW_CHROMIUM ?? '/usr/bin/chromium' },
})
const duration = Date.now() - start
const snapshotsMatch = await checkSnapshots(test)
const cpuAfter = await cgroupCpuSeconds()

console.warn(`TIMING ${JSON.stringify({ framework: 'playwright', headless, test, exitCode, duration, cpuSeconds: cpuBefore === null || cpuAfter === null ? null : cpuAfter - cpuBefore, snapshotsMatch })}`)
process.exit(0)
