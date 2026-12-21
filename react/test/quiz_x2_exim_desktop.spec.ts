import { test } from './playwright_utils'
import { quizTestImportExport } from './quiz_test_template'

quizTestImportExport(test, { platform: 'desktop' })
