import assert from 'assert/strict'
import { readFileSync } from 'fs'
import { test } from 'node:test'

import { parse } from 'yaml'
import { z } from 'zod'

import { testOutputDirectories } from '../test/scripts/util'

const outputs = Object.values(testOutputDirectories).flat().sort()

void test('.gitignore lists every test output directory', () => {
    const otherIgnored = ['node_modules', '.eslintcache', 'coverage', 'HiGHS.log']
    const ignored = readFileSync('.gitignore', 'utf-8').split('\n').filter(line => line !== '')
    assert.deepEqual(ignored.filter(line => !otherIgnored.includes(line)).sort(), outputs)
})

void test('remote Docker runs leave every test output directory out of the image', () => {
    const ignored = readFileSync('test/scripts/run-e2e-tests-remote.Dockerfile.dockerignore', 'utf-8').split('\n')
    assert.deepEqual(outputs.filter(directory => !ignored.includes(`react/${directory}`)), [])
})

void test('CI uploads every test output directory except test-results', () => {
    const workflow = z.object({
        jobs: z.object({
            e2e: z.object({
                steps: z.array(z.object({ uses: z.string().default(''), with: z.object({ path: z.string().default('') }).default({}) })),
            }),
        }),
    }).parse(parse(readFileSync('../.github/workflows/check.yml', 'utf-8')))
    const uploaded = workflow.jobs.e2e.steps
        .filter(step => step.uses.startsWith('actions/upload-artifact@'))
        .flatMap(step => step.with.path.split('\n'))
        .filter(path => path.startsWith('react/'))
        .map(path => path.split('/')[1])
    // Playwright writes typed passwords into test-results, and artifacts are public
    assert.deepEqual([...new Set(uploaded)].sort(), outputs.filter(directory => directory !== 'test-results'))
})
