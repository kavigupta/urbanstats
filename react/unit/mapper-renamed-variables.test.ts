import assert from 'assert/strict'
import { test } from 'node:test'

import { renameOldVariables } from '../src/mapper/settings/renamed-variables'
import { parseNoError, unparse } from '../src/urban-stats-script/parser'

void test('renames old variables, including in custom nodes, but not strings', () => {
    const renamed = renameOldVariables(parseNoError('x = hispanic_census + black_census; y = customNode("hispanic_census + 1"); z = customNode("2"); w = "hispanic_census"', 'test'))
    assert.equal(unparse(renamed), 'x = hispanic + black;\ny = customNode("hispanic + 1");\nz = customNode("2");\nw = "hispanic_census"')
})
