import { makeAliceBobFriends } from './quiz_friends_test_utils'
import { exampleQuizHistory } from './quiz_test_template'
import { clickButtons, collectCorrectJuxtaInfiniteAnswersFixture, provideAnswers, quizFixture, quizScreencap } from './quiz_test_utils'
import { safeReload, screencapAllModes, target } from './test_utils'

const infiniteSeed = 'deadbeef00'
const infiniteVersion = 1
collectCorrectJuxtaInfiniteAnswersFixture([infiniteSeed], infiniteVersion)

quizFixture('color modes quiz in progress', `${target}/quiz.html#date=99`, { persistent_id: '000000000000007' }, '', 'desktop')

test('quiz in progress', async (t) => {
    await clickButtons(t, ['a', 'b'])
    await t.wait(2000)
    await screencapAllModes(t, quizScreencap)
})

quizFixture(
    'color modes quiz results',
    `${target}/quiz.html#date=100`,
    { quiz_history: JSON.stringify(exampleQuizHistory(2, 100)) },
    '',
    'desktop',
)

test('quiz results', async (t) => {
    await safeReload(t)
    await screencapAllModes(t, quizScreencap)
})

quizFixture('color modes quiz friends', `${target}/quiz.html#date=99`, {}, '', 'desktop')

test('quiz friends', async (t) => {
    await makeAliceBobFriends(t, false, 'yyyyn', 'nnnny', undefined)
    await screencapAllModes(t, quizScreencap)
})

quizFixture(
    'color modes infinite',
    `${target}/quiz.html#mode=infinite&seed=${infiniteSeed}&v=${infiniteVersion}`,
    { persistent_id: '000000000000007', secure_id: '00000003' },
    '',
    'desktop',
)

test('infinite life lost', async (t) => {
    await provideAnswers(t, 0, [true, false], infiniteSeed)
    await screencapAllModes(t, quizScreencap)
})
