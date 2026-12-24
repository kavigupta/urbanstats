import { test } from './playwright_utils'
import { quizTest } from './quiz_test_template'

quizTest(test, { platform: 'desktop' })
