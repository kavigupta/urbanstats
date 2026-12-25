import { test } from './playwright_utils'
import { regressionTestForVersions } from './quiz_infinite_test_template'

regressionTestForVersions(test, [1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
