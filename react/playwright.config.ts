import { execSync } from 'child_process'

import { defineConfig } from '@playwright/test'

import { chromeArgs } from './test/scripts/chrome-args'

// `npm run test:e2e` sets these from its options
const browser = process.env.URBANSTATS_E2E_BROWSER ?? 'chrome'
const remoteDebuggingPort = process.env.URBANSTATS_E2E_REMOTE_DEBUGGING_PORT

export default defineConfig({
    testDir: 'test',
    testMatch: '*.spec.ts',
    // A file's tests run in order and can share state
    workers: 1,
    // run-e2e-tests.ts retries the whole file
    retries: 0,
    forbidOnly: process.env.GITHUB_ACTIONS !== undefined,
    timeout: 300_000,
    reporter: 'list',
    use: {
        // Headed in run-e2e-tests.ts's Xvfb, like the TestCafe tests, so screenshots match the references
        headless: false,
        viewport: { width: 1400, height: 800 },
        actionTimeout: 30_000,
        navigationTimeout: 30_000,
        video: process.env.URBANSTATS_E2E_VIDEO === '1' ? 'on' : 'off',
        channel: browser === 'chrome' ? 'chrome' : undefined,
        launchOptions: {
            executablePath: browser === 'chromium' ? execSync('command -v chromium').toString().trim() : undefined,
            args: [
                ...chromeArgs,
                ...(remoteDebuggingPort ? [`--remote-debugging-port=${remoteDebuggingPort}`] : []),
            ],
        },
    },
})
