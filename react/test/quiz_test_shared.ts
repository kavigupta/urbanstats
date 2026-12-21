// Used by both the TestCafe and Playwright quiz tests, so this can't import either framework

import path from 'path'

import { execa } from 'execa'

import { persistentPort, port } from '../port'

export const quizBackendPort = persistentPort(port())
export const quizDatabase = path.resolve(`../urbanstats-persistent-data/test-${port()}.sqlite3`)

export async function runForTest(): Promise<void> {
    if (quizBackendPort > 65535) {
        throw new Error(`PORT=${port()} puts the quiz backend on ${quizBackendPort}, which doesn't exist. Use a site port up to 18956.`)
    }
    if (!(await isServerAvailable())) {
        console.warn(`No quiz server found on port ${quizBackendPort}. Starting new quiz server...`)
        // The script execs uvicorn, so cleanup kills the server itself
        void execa('bash', ['../urbanstats-persistent-data/run_for_test.sh', `${quizBackendPort}`], {
            stdio: 'inherit',
            cleanup: true,
            env: { URBANSTATS_PERSISTENT_DB: quizDatabase },
        })
        await waitForServerToBeAvailable()
        console.warn('Quiz server started.')
    }
    else {
        console.warn(`Quiz server found on port ${quizBackendPort}. Using existing quiz server.`)
    }
}

async function isServerAvailable(): Promise<boolean> {
    try {
        await fetch(`http://localhost:${quizBackendPort}`)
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
