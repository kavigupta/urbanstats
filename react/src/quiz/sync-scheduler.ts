import { makeDebugLogger } from '../utils/debug-logging'

const debugLog = makeDebugLogger('quizAuth')

// Resolves to the profile it synced, or undefined if it didn't sync
type Sync = () => Promise<string | undefined>

interface Request { sync: Sync, resolve: () => void, reject: (error: unknown) => void }

// One sync at a time, since concurrent ones can each create a Drive profile file, or upload out of order
export class SyncScheduler {
    private running = false
    private timeout: ReturnType<typeof setTimeout> | undefined
    private dirty = false
    private requests: Request[] = []

    constructor(
        private readonly delay: number,
        private readonly backgroundSync: Sync,
        private readonly localProfileKey: () => string | undefined,
        private readonly onBusy: (busy: boolean) => void,
    ) {}

    changed(trigger: string): void {
        if (this.running) {
            debugLog(`sync trigger from ${trigger} deferred until the current sync finishes`)
            this.dirty = true
        }
        else {
            debugLog(`sync triggered by ${trigger}`)
            this.schedule()
        }
    }

    // Settles with a sync that starts after this call, which runs the latest requested `sync`
    request(sync: Sync): Promise<void> {
        const done = new Promise<void>((resolve, reject) => {
            this.requests.push({ sync, resolve, reject })
        })
        if (!this.running) {
            void this.start()
        }
        return done
    }

    private schedule(): void {
        clearTimeout(this.timeout)
        this.timeout = setTimeout(() => {
            this.timeout = undefined
            void this.start()
        }, this.delay)
        this.onBusy(true)
    }

    private async start(): Promise<void> {
        clearTimeout(this.timeout)
        this.timeout = undefined
        this.running = true
        const requests = this.requests
        this.requests = []
        this.onBusy(true)
        let synced: string | undefined
        try {
            synced = await (requests.at(-1)?.sync ?? this.backgroundSync)()
            requests.forEach((request) => { request.resolve() })
        }
        catch (error) {
            requests.forEach((request) => { request.reject(error) })
        }
        this.running = false
        const dirty = this.dirty
        this.dirty = false
        if (this.requests.length > 0) {
            void this.start()
        }
        // The sync's own merge also triggers `changed`, so only resync if the profile changed since
        else if (dirty && this.localProfileKey() !== synced) {
            this.schedule()
        }
        else {
            this.onBusy(false)
        }
    }
}
