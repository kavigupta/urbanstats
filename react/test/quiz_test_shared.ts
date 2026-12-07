// Used by both the TestCafe and Playwright quiz tests, so this can't import either framework

import { execa, execaSync } from 'execa'

export async function runForTest(): Promise<void> {
    if (!(await isServerAvailable())) {
        console.warn('No quiz server found. Starting new quiz server...')
        void execa('bash', ['../urbanstats-persistent-data/run_for_test.sh'], { stdio: 'inherit', cleanup: true })
        process.on('exit', () => {
            execaSync('pkill', ['-f', 'urbanstats-persistent-data'])
        })
        await waitForServerToBeAvailable()
        console.warn('Quiz server started.')
    }
    else {
        console.warn('Quiz server found. Using existing quiz server.')
    }
}

async function isServerAvailable(): Promise<boolean> {
    try {
        await fetch('http://localhost:54579')
        return true
    }
    catch {
        return false
    }
}
async function waitForServerToBeAvailable(): Promise<void> {
    while (!(await isServerAvailable())) {
        await new Promise(resolve => setTimeout(resolve, 100))
    }
}

// eslint-disable-next-line no-restricted-syntax -- Persisted data
type QuizHistory = Record<string | number, { choices: ('A' | 'B')[], correct_pattern: [boolean, boolean, boolean, boolean, boolean] }>

export function exampleQuizHistory(minQuiz: number, maxQuiz: number, minRetro?: number, maxRetro?: number): QuizHistory {
    const quizHistory: QuizHistory = {}
    for (let i = minQuiz; i <= maxQuiz; i++) {
        quizHistory[i] = {
            choices: ['A', 'A', 'A', 'A', 'A'],
            correct_pattern: [true, true, true, i % 3 === 1, i % 4 === 1],
        }
    }
    if (minQuiz <= 62 && maxQuiz >= 62) {
        quizHistory[62] = {
            choices: ['A', 'A', 'A', 'A', 'A'],
            correct_pattern: [false, false, false, false, false],
        }
    }
    if (minRetro && maxRetro) {
        for (let i = minRetro; i <= maxRetro; i++) {
            quizHistory[`W${i}`] = {
                choices: ['A', 'A', 'A', 'A', 'A'],
                correct_pattern: [true, true, true, i % 3 === 1, i % 4 === 1],
            }
        }
    }
    return quizHistory
}
