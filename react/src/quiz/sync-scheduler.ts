import { makeDebugLogger } from '../utils/debug-logging'

const debugLog = makeDebugLogger('quizAuth')

export class SyncScheduler {
    // More than one can run at once, e.g. completeSignIn's alongside a background one
    private activeSyncs = 0
    private timeout: ReturnType<typeof setTimeout> | undefined
    private syncAgain = false

    constructor(
        private readonly delay: number,
        private readonly syncInBackground: () => void,
        private readonly localProfileKey: () => string | undefined,
        private readonly onBusy: (busy: boolean) => void,
    ) {}

    changed(trigger: string): void {
        if (this.activeSyncs === 0) {
            debugLog(`sync triggered by ${trigger}`)
            this.schedule()
        }
        else {
            debugLog(`sync trigger from ${trigger} deferred until the current sync finishes`)
            this.syncAgain = true
        }
    }

    // `sync` resolves to the profile it synced, or undefined if it didn't sync
    async run(sync: () => Promise<string | undefined>): Promise<void> {
        this.activeSyncs++
        this.onBusy(true)
        let synced: string | undefined
        try {
            synced = await sync()
        }
        finally {
            this.activeSyncs--
            if (this.activeSyncs === 0) {
                // The sync's own merge also triggers `changed`, so only resync if the profile changed since
                if (this.syncAgain && this.localProfileKey() !== synced) {
                    this.schedule()
                }
                this.syncAgain = false
            }
            this.onBusy(this.activeSyncs > 0 || this.timeout !== undefined)
        }
    }

    private schedule(): void {
        clearTimeout(this.timeout)
        this.timeout = setTimeout(() => {
            this.timeout = undefined
            this.syncInBackground()
        }, this.delay)
        this.onBusy(true)
    }
}
