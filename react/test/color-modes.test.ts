import { Selector } from 'testcafe'

import { makeAliceBobFriends } from './quiz_friends_test_utils'
import { exampleQuizHistory } from './quiz_test_template'
import { clickButtons, collectCorrectJuxtaInfiniteAnswersFixture, provideAnswers, quizFixture, quizScreencap } from './quiz_test_utils'
import { checkTextboxes, safeReload, screencap, screencapAllModes, target, urbanstatsFixture } from './test_utils'

urbanstatsFixture('color modes article', `${target}/article.html?longname=TN-07+%282023%29%2C+USA`)

test('article election margins', async (t) => {
    await checkTextboxes(t, ['Election'])
    await screencapAllModes(t, screencap)
})

urbanstatsFixture(
    'color modes comparison',
    `${target}/comparison.html?longnames=%5B%22Orleans+CDP%2C+Massachusetts%2C+USA%22%2C%22York+Regional+municipality%2C+Ontario%2C+Canada%22%5D&s=6FK4R8LraoXimmdF9X`,
)

test('comparison highlighted margins', async (t) => {
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes statistic table', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`)

test('statistic table highlighted row', async (t) => {
    await t.click(Selector('a').withText(/^Population$/))
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes histogram', `${target}/article.html?longname=Germany&universe=world`)

test('histogram', async (t) => {
    await t.resizeWindow(400, 800)
    await t.click(Selector('.expand-toggle'))
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes syau', `${target}/syau.html#typ=City&universe=California%2C+USA`)

test('syau named places', async (t) => {
    const syauInput = Selector('input[id="syau-input"]')
    for (const city of ['los angeles', 'san diego']) {
        await t.typeText(syauInput, city)
        // a recognised place is added to the list and the input clears
        await t.expect(syauInput.value).eql('')
    }
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes mapper', `${target}/mapper.html`)

test('mapper', async (t) => {
    await screencapAllModes(t, async (_, options) => { await screencap(t, { ...options, removeEntireMap: false }) })
})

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
