import fs from 'fs'

import { execa } from 'execa'
import { globSync } from 'glob'
import { Model, Var } from 'lp-model'
import { z } from 'zod'
import { argumentParser } from 'zodcli'

import { DefaultMap } from '../../src/utils/DefaultMap'

import { testRecordsSchema } from './util'

/**
 * Urban Stats contains a large number of end-to-end (e2e) tests with varying execution times, which are run in parallel within the CI pipeline.
 * Each test incurs a significant startup overhead, and available CI resources (e.g., GitHub free tier) are limited.
 * We record the last successful pipeline run on main to get estimates for the duration of each e2e test.
 * To optimize resource usage, shorter tests can be grouped to run sequentially on the same runner, as the overall pipeline duration is determined by the longest-running jobs.
 * This scenario is an instance of the bin packing problem.
 * While a simple heuristic using nested loops can provide a near-optimal solution, a provably optimal solution can be obtained using linear programming (LP).
 * Due to the scale of the problem (approximately 2000 variables), the HiGHS LP solver is required for efficient computation.
 * This approach packs the 87 test files into 27 jobs.
 */

// This is a command line tool, we take in the test durations via JSON passed to a CLI flag
const options = argumentParser({
    options: z.object({
        testDurations: z.string(),
    }).strict(),
}).parse(process.argv.slice(2))

// All the tests that might run
const tests = globSync('test/**/*.test.ts').map(testFile => /([^/]+)\.test\.ts$/.exec(testFile)![1])

// Durations might be empty (running on a fork), so we should handle that and assume it's empty
const testRecords = testRecordsSchema.parse(JSON.parse(options.testDurations === '' ? '{}' : options.testDurations))
const testDurations = Object.fromEntries(Object.entries(testRecords).map(([test, record]) => [test, typeof record === 'number' ? record : record.duration]))
// Main records CPU and memory once this lands. Until then, they come from one run's recording.
const recordedResources = z.record(z.object({ cpuSeconds: z.number(), peakMemoryBytes: z.number() })).parse(JSON.parse(fs.readFileSync('test/scripts/e2e-resources.json', 'utf-8')))
function resources(test: string): { cpuSeconds: number, peakMemoryGB: number } {
    const record = testRecords[test]
    if (typeof record !== 'number' && record.cpuSeconds !== null && record.peakMemoryBytes !== null) {
        return { cpuSeconds: record.cpuSeconds, peakMemoryGB: record.peakMemoryBytes / 1e9 }
    }
    if (test in recordedResources) {
        return { cpuSeconds: recordedResources[test].cpuSeconds, peakMemoryGB: recordedResources[test].peakMemoryBytes / 1e9 }
    }
    // A typical test
    return { cpuSeconds: 1.6 * testDurations[test] / 1000, peakMemoryGB: 2 }
}

// sort from largest to smallest
const knownTests = tests.filter(test => test in testDurations).sort((a, b) => {
    return testDurations[b] - testDurations[a]
})

// For tests where we don't know their durations, we'll give them their own jobs at the end
const unknownTests = tests.filter(test => !(test in testDurations))

// Each job runs two lanes side by side, in containers of their own. A third added contention for little saving.
const lanesPerJob = 2

// Each job must have at least one test
const maxJobs = Math.ceil(knownTests.length / lanesPerJob)

const model = new Model()

// variables

// Represents whether a test is in a job's lane
const testInLane: Partial<Record<string, Var>> = {}

for (let t = 0; t < knownTests.length; t++) {
    for (let job = 0; job < maxJobs; job++) {
        for (let lane = 0; lane < lanesPerJob; lane++) {
            // Breaks symmetry: with tests sorted longest first, test t never needs a job past the t-th.
            // Not by lane, since a job's lanes share its cores.
            if (job > t) {
                continue
            }
            testInLane[`${t}_${job}_${lane}`] = model.addVar({ vtype: 'BINARY' })
        }
    }
}

// Represents wheter a job is used
const jobUsed: Record<number, Var> = {}

for (let job = 0; job < maxJobs; job++) {
    jobUsed[job] = model.addVar({ vtype: 'BINARY' })
}

// constraints

// Each test must be in exactly one lane
for (let t = 0; t < knownTests.length; t++) {
    const constr: Var[] = []
    for (let job = 0; job < maxJobs; job++) {
        for (let lane = 0; lane < lanesPerJob; lane++) {
            const variable = testInLane[`${t}_${job}_${lane}`]
            if (variable !== undefined) {
                constr.push(variable)
            }
        }
    }
    model.addConstr(constr, '==', 1)
}

/*
 * Jobs past the account's shared 40-slot concurrency ceiling queue. Replaying 60 real runs, 26 costs
 * ~2 minutes on a free pool and saves 2-5 on a busy one.
 */
const laneBudget = 26

/* The longest file sets a floor on the phase, though currently the budget binds instead. */
const durationLimit = knownTests.length === 0
    ? 0
    : Math.max(
        Math.ceil(knownTests.reduce((total, test) => total + testDurations[test], 0) / laneBudget),
        ...knownTests.map(test => testDurations[test]),
    )

// No lane of an unused job has tests, and no lane runs longer than the limit
for (let job = 0; job < maxJobs; job++) {
    for (let lane = 0; lane < lanesPerJob; lane++) {
        const constr: [number, Var][] = []
        for (let t = 0; t < knownTests.length; t++) {
            const variable = testInLane[`${t}_${job}_${lane}`]
            if (variable !== undefined) {
                constr.push([testDurations[knownTests[t]], variable])
            }
        }
        model.addConstr(constr, '<=', [[durationLimit, jobUsed[job]]])
    }
}

// The two lanes of a job compete for the runner's cores, so spread the CPU-heavy tests across jobs
const peakCores = model.addVar({ lb: 0 })
for (let job = 0; job < maxJobs; job++) {
    const constr: [number, Var][] = []
    for (let t = 0; t < knownTests.length; t++) {
        for (let lane = 0; lane < lanesPerJob; lane++) {
            const variable = testInLane[`${t}_${job}_${lane}`]
            if (variable !== undefined) {
                constr.push([resources(knownTests[t]).cpuSeconds, variable])
            }
        }
    }
    model.addConstr(constr, '<=', [[durationLimit / 1000, peakCores]])
}

// A few tests peak at 6-7GB, and two of them would crowd the runner's 16GB. Only those few matter, and
// keeping them apart solves much faster than tracking each lane's peak.
const memoryBudgetGB = 12
for (let first = 0; first < knownTests.length; first++) {
    for (let second = first + 1; second < knownTests.length; second++) {
        if (resources(knownTests[first]).peakMemoryGB + resources(knownTests[second]).peakMemoryGB <= memoryBudgetGB) {
            continue
        }
        for (let job = 0; job < maxJobs; job++) {
            const constr: Var[] = []
            for (const t of [first, second]) {
                for (let lane = 0; lane < lanesPerJob; lane++) {
                    const variable = testInLane[`${t}_${job}_${lane}`]
                    if (variable !== undefined) {
                        constr.push(variable)
                    }
                }
            }
            model.addConstr(constr, '<=', 1)
        }
    }
}

// objective

// We want to minimize the number of jobs used, and then the busiest job's cores
model.setObjective([...Object.values(jobUsed).map(used => [100, used] as [number, Var]), peakCores], 'MINIMIZE')

fs.writeFileSync('test/scripts/lp.lp', model.toLPFormat())

// The highs integration that came with the library wasn't working
// So, we execute a vendored in highs executable, and parse in the solution, assigning the variables back
await execa(
    `test/scripts/vendor/${process.platform}/highs`,
    [
        'test/scripts/lp.lp',
        '--solution_file', 'test/scripts/solution',
        // The solver never proves its answer, so it always spends the limit. 30s still finishes before
        // build-frontend, and spreading CPU across jobs keeps improving until about then.
        '--time_limit', '30',
    ],
    { stderr: process.stderr, stdout: process.stderr },
)

fs.readFileSync('test/scripts/solution', 'utf-8')
    .split('\n')
    .filter(line => line.startsWith('Var'))
    .map(line => line.split(' '))
    .forEach(([name, value]) => model.variables.get(name)!.value = parseInt(value))

// Here we assemble the assigned tests into their jobs' lanes
const jobs = new DefaultMap<number, string[][]>(() => Array.from({ length: lanesPerJob }, () => []))

for (let t = 0; t < knownTests.length; t++) {
    for (let job = 0; job < maxJobs; job++) {
        for (let lane = 0; lane < lanesPerJob; lane++) {
            if (testInLane[`${t}_${job}_${lane}`]?.value === 1) {
                jobs.get(job)[lane].push(knownTests[t])
            }
        }
    }
}

// If the solver gives up without an incumbent, every variable stays unset and the tests
// silently drop out of the pipeline instead of failing here.
const assignedCount = Array.from(jobs.values()).flat().reduce((total, laneTests) => total + laneTests.length, 0)
if (assignedCount !== knownTests.length) {
    throw new Error(`Solver placed ${assignedCount} of ${knownTests.length} tests into jobs`)
}

// Tests we don't know the durations of get a lane each
const unknownJobs: string[][][] = []
for (let i = 0; i < unknownTests.length; i += lanesPerJob) {
    unknownJobs.push(unknownTests.slice(i, i + lanesPerJob).map(test => [test]))
}

// Each job is its lanes' globs, separated by spaces
process.stdout.write(JSON.stringify(Array.from(jobs.values()).concat(unknownJobs)
    .map(lanes => lanes
        .filter(laneTests => laneTests.length > 0)
        .map(laneTests => laneTests.length > 1 ? `{${laneTests.join(',')}}` : laneTests[0])
        .join(' '))))
