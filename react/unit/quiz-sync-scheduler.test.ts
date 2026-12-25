import assert from 'assert/strict'
import { test } from 'node:test'

import { SyncScheduler } from '../src/quiz/sync-scheduler'

interface PendingSync { resolve: (synced: string) => void, reject: (error: Error) => void }

function setup(): {
    scheduler: SyncScheduler
    state: { busy: boolean, localKey: string }
    syncs: PendingSync[]
    sync: () => Promise<string | undefined>
} {
    const state = { busy: false, localKey: 'a' }
    const syncs: PendingSync[] = []
    const sync = (): Promise<string | undefined> => new Promise((resolve, reject) => {
        syncs.push({ resolve, reject })
    })
    const scheduler = new SyncScheduler(() => sync().catch(() => undefined), () => state.localKey, (busy) => {
        state.busy = busy
    })
    return { scheduler, state, syncs, sync }
}

const flush = (): Promise<void> => new Promise(resolve => setImmediate(resolve))

void test('the sync writing its own result causes no follow-up', async () => {
    const { scheduler, state, syncs } = setup()
    scheduler.changed('test')
    state.localKey = 'merged'
    scheduler.changed('test')
    syncs[0].resolve('merged')
    await flush()
    assert.equal(syncs.length, 1)
    assert.equal(state.busy, false)
})

void test('a change during a failed sync retries once', async () => {
    const { scheduler, state, syncs } = setup()
    scheduler.changed('test')
    state.localKey = 'b'
    scheduler.changed('test')
    syncs[0].reject(new Error('failed'))
    await flush()
    assert.equal(state.busy, true)
    assert.equal(syncs.length, 2)
    syncs[1].reject(new Error('failed'))
    await flush()
    assert.equal(syncs.length, 2)
    assert.equal(state.busy, false)
})

void test('a request during a sync waits for it to finish', async () => {
    const { scheduler, state, syncs, sync } = setup()
    scheduler.changed('test')
    const done = scheduler.request(sync)
    scheduler.changed('test')
    assert.equal(syncs.length, 1)
    syncs[0].resolve('a')
    await flush()
    assert.equal(syncs.length, 2)
    assert.equal(state.busy, true)
    syncs[1].resolve('a')
    await done
    assert.equal(state.busy, false)
})

void test('a request settles with a sync that started after it', async () => {
    const { scheduler, syncs, sync } = setup()
    scheduler.changed('test')
    let settled = false
    const done = scheduler.request(sync)
    done.then(() => { settled = true }, () => { settled = true })
    syncs[0].resolve('a')
    await flush()
    assert.equal(settled, false)
    syncs[1].reject(new Error('sign-in sync failed'))
    await assert.rejects(done, /sign-in sync failed/)
})
