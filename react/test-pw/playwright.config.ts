import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: '.',
    workers: 1,
    timeout: 300_000,
    reporter: 'list',
    use: {
        headless: process.env.PW_HEADLESS === '1',
        viewport: { width: 1400, height: 800 },
        launchOptions: {
            executablePath: process.env.PW_CHROMIUM,
            // The same as the TestCafe runner's
            args: [
                '--no-sandbox',
                '--hide-scrollbars',
                '--disable-search-engine-choice-screen',
                '--disable-skia-runtime-opts',
                '--disable-renderer-backgrounding',
                '--disable-features=LocalNetworkAccessChecks',
            ],
        },
    },
})
