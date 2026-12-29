import assert from 'assert/strict'
import { readFileSync } from 'fs'
import { test } from 'node:test'

import { testOutputDirectories } from '../test/scripts/util'

const outputs = Object.values(testOutputDirectories).flat().sort()

void test('.gitignore lists every test output directory', () => {
    const otherIgnored = ['node_modules', '.eslintcache', 'coverage', 'HiGHS.log']
    const ignored = readFileSync('.gitignore', 'utf-8').split('\n').filter(line => line !== '')
    assert.deepEqual(ignored.filter(line => !otherIgnored.includes(line)).sort(), outputs)
})

void test('CI uploads every test output directory, except those listed here', () => {
    // Playwright writes typed passwords into test-results, and artifacts are public
    const notUploaded = ['videos', 'test-results', 'totp_wait_time', 'a11y_only_failures']
    const workflow = readFileSync('../.github/workflows/check.yml', 'utf-8')
    const uploaded = [...workflow.matchAll(/uses: actions\/upload-artifact(?:(?!uses:)[^])*?path: react\/([\w-]+)(?=\/\*|$)/gm)]
    assert.deepEqual([...uploaded.map(([, directory]) => directory), ...notUploaded].sort(), outputs)
})
