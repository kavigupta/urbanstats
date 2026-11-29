import assert from 'assert/strict'
import { test } from 'node:test'

import { renameOldVariables } from '../src/mapper/settings/renamed-variables'

void test('renames old variables, including in custom nodes, and leaves the rest of the script alone', () => {
    assert.equal(
        renameOldVariables('x = hispanic_census  +  black_census\ny = customNode("hispanic_census + \\"black_census\\"")\nz = "hispanic_census"'),
        'x = hispanic  +  black\ny = customNode("hispanic + \\"black_census\\"")\nz = "hispanic_census"',
    )
})
