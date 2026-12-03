import assert from 'assert'

import { z } from 'zod'

import { github } from './github-utils'
import { loadAndMergeTestHistories, repoInfo, testRecordsSchema } from './util'

const durations: z.infer<typeof testRecordsSchema> = {}

for (const result of await loadAndMergeTestHistories()) {
    assert(result.result.status === 'success', 'Cannot save durations if a test is unsuccessful')
    assert(result.cpuSeconds !== null && result.peakMemoryBytes !== null, 'Cannot save durations without CPU and memory usage')
    durations[result.test] = { duration: result.result.duration, cpuSeconds: result.cpuSeconds, peakMemoryBytes: result.peakMemoryBytes }
}

const { octokit } = await github(z.string().parse(process.env.FINE_GRAINED_TOKEN_FOR_VARIABLES))

const response = await octokit.rest.actions.updateRepoVariable({
    ...repoInfo,
    name: 'E2E_TEST_DURATIONS',
    value: JSON.stringify(durations),
})

console.warn(`Updated variable with response code ${response.status}. New value: ${JSON.stringify(durations, null, 2)}`)
