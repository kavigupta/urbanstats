import assert from 'assert/strict'
import { test, TestContext } from 'node:test'

import { SyncScheduler } from '../src/quiz/sync-scheduler'

interface PendingSync { resolve: (synced: string) => void, reject: (error: Error) => void }

function setup(t: TestContext): {
    scheduler: SyncScheduler
    state: { busy: boolean, localKey: string }
    syncs: PendingSync[]
    sync: () => Promise<string | undefined>
} {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const state = { busy: false, localKey: 'a' }
    const syncs: PendingSync[] = []
    const sync = (): Promise<string | undefined> => new Promise((resolve, reject) => {
        syncs.push({ resolve, reject })
    })
    const scheduler: SyncScheduler = new SyncScheduler(1000, () => { scheduler.run(sync).catch(() => undefined) }, () => state.localKey, (busy) => {
        state.busy = busy
    })
    return { scheduler, state, syncs, sync }
}

const flush = (): Promise<void> => new Promise(resolve => setImmediate(resolve))

void test('busy during the delay before a sync', async (t) => {
    const { scheduler, state, syncs } = setup(t)
    scheduler.changed('test')
    t.mock.timers.tick(999)
    assert.equal(syncs.length, 0)
    assert.equal(state.busy, true)
    t.mock.timers.tick(1)
    assert.equal(syncs.length, 1)
    syncs[0].resolve('a')
    await flush()
    assert.equal(state.busy, false)
})

void test('the sync writing its own result causes no follow-up', async (t) => {
    const { scheduler, state, syncs } = setup(t)
    scheduler.changed('test')
    t.mock.timers.tick(1000)
    state.localKey = 'merged'
    scheduler.changed('test')
    syncs[0].resolve('merged')
    await flush()
    t.mock.timers.tick(1000)
    assert.equal(syncs.length, 1)
    assert.equal(state.busy, false)
})

void test('a change during a failed sync retries once', async (t) => {
    const { scheduler, state, syncs } = setup(t)
    scheduler.changed('test')
    t.mock.timers.tick(1000)
    state.localKey = 'b'
    scheduler.changed('test')
    syncs[0].reject(new Error('failed'))
    await flush()
    t.mock.timers.tick(1000)
    assert.equal(syncs.length, 2)
    syncs[1].reject(new Error('failed'))
    await flush()
    t.mock.timers.tick(1000)
    assert.equal(syncs.length, 2)
    assert.equal(state.busy, false)
})

void test('overlapping syncs stay busy until the last finishes and keep a deferred change', async (t) => {
    const { scheduler, state, syncs, sync } = setup(t)
    scheduler.changed('test')
    t.mock.timers.tick(1000)
    const explicit = scheduler.run(sync)
    state.localKey = 'b'
    scheduler.changed('test')
    syncs[1].resolve('a')
    await explicit
    assert.equal(state.busy, true)
    t.mock.timers.tick(1000)
    assert.equal(syncs.length, 2)
    syncs[0].resolve('a')
    await flush()
    assert.equal(state.busy, true)
    t.mock.timers.tick(1000)
    assert.equal(syncs.length, 3)
})
