// TEMPORARY: diagnosing pnpm-only CI slowness in the snapshot diff viewer test's dev server
const inspector = require('inspector')
const { performance } = require('perf_hooks')

const isDevServer = (process.argv[1] ?? '').includes('@rspack/cli')
const log = message => process.stderr.write(`[lag pid=${process.pid}${isDevServer ? ' devserver' : ''}] ${message}\n`)
const stalls = []
let last = performance.now()
setInterval(() => {
    const now = performance.now()
    if (now - last > 400) {
        stalls.push([last, now])
        log(`blocked ${Math.round(now - last - 100)}ms at ${Math.round(now)}ms`)
    }
    last = now
}, 100).unref()

if (isDevServer) {
    const session = new inspector.Session()
    session.connect()
    const startedAt = performance.now()
    session.post('Profiler.enable', () => session.post('Profiler.setSamplingInterval', { interval: 500 }, () => session.post('Profiler.start')))
    setTimeout(() => {
        session.post('Profiler.stop', (error, { profile }) => {
            if (error) {
                log(`profile failed ${error}`)
                return
            }
            const nodes = new Map(profile.nodes.map(node => [node.id, node]))
            const parents = new Map()
            for (const node of profile.nodes) {
                for (const child of node.children ?? []) {
                    parents.set(child, node.id)
                }
            }
            const shortUrl = url => url.replace(/^.*node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?/, '').replace(/^file:\/\/.*\/react\//, 'react/')
            const frameName = ({ callFrame }) => `${callFrame.functionName || '(anon)'} ${shortUrl(callFrame.url)}:${callFrame.lineNumber + 1}`
            const packageName = ({ callFrame }) => {
                const match = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/.exec(callFrame.url)
                return match ? match[1] : (callFrame.url ? shortUrl(callFrame.url).split('/')[0] : callFrame.functionName)
            }
            const all = { self: new Map(), inclusive: new Map(), packages: new Map(), total: 0 }
            const inStall = { self: new Map(), inclusive: new Map(), packages: new Map(), total: 0 }
            const add = (map, key, amount) => map.set(key, (map.get(key) ?? 0) + amount)
            let time = profile.startTime
            profile.samples.forEach((sampleId, index) => {
                time += profile.timeDeltas[index]
                const at = startedAt + (time - profile.startTime) / 1000
                const buckets = stalls.some(([from, to]) => at >= from && at <= to) ? [all, inStall] : [all]
                const leaf = nodes.get(sampleId)
                for (const bucket of buckets) {
                    bucket.total++
                    add(bucket.self, frameName(leaf), 1)
                    add(bucket.packages, packageName(leaf), 1)
                    const seen = new Set()
                    for (let id = sampleId; id !== undefined; id = parents.get(id)) {
                        const name = frameName(nodes.get(id))
                        if (!seen.has(name)) {
                            seen.add(name)
                            add(bucket.inclusive, name, 1)
                        }
                    }
                }
            })
            const top = (map, total, count) => [...map].sort((a, b) => b[1] - a[1]).slice(0, count).map(([name, samples]) => `  ${(100 * samples / total).toFixed(1)}% ${name}`).join('\n')
            for (const [label, bucket] of [['whole run', all], ['during stalls', inStall]]) {
                log(`profile ${label}: ${bucket.total} samples\nself by package:\n${top(bucket.packages, bucket.total, 15)}\nself by function:\n${top(bucket.self, bucket.total, 30)}\ninclusive:\n${top(bucket.inclusive, bucket.total, 50)}`)
            }
        })
    }, 70_000).unref()
}
