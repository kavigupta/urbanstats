import React, { ReactNode, useState } from 'react'
import seedrandom from 'seedrandom'

import quiz_infinite from '../data/quiz_infinite'
import { loadProtobuf } from '../load_json'
import { useColors } from '../page_template/colors'
import { PageTemplate } from '../page_template/template'
import { loadArticlesFromPossibleSymlink } from '../utils/symlinks'

import { renderQuestion } from './quiz-question'

const numRegions = 5

export interface JuxtaorderPuzzle {
    // Slot i must beat slot i + 1 on questions[i]
    questions: string[]
    // Shuffled; values[i][j] is regions[j]'s value for questions[i]
    regions: { longname: string, shortname: string }[]
    values: number[][]
}

interface Edge { higher: number, lower: number, stat: number }

function permutations(n: number): number[][] {
    if (n === 0) {
        return [[]]
    }
    return permutations(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]))
}

function satisfies(order: number[], stats: number[], value: (stat: number, geo: number) => number): boolean {
    return stats.every((stat, i) => value(stat, order[i]) > value(stat, order[i + 1]))
}

export async function sampleJuxtaorder(date: number): Promise<JuxtaorderPuzzle> {
    const quiz = quiz_infinite.reduce((a, b) => a.juxtaVersion > b.juxtaVersion ? a : b)
    const [tronches, data] = await Promise.all([
        Promise.all(quiz.questionDistribution[0].map(chunk => loadProtobuf(chunk.path, 'QuizQuestionTronche'))),
        loadProtobuf(`/quiz_sampling_info/${quiz.juxtaVersion}/data.gz`, 'QuizFullData'),
    ])
    const value = (stat: number, geo: number): number => data.stats[stat].stats![geo]

    const edges: Edge[] = []
    const edgesFrom = new Map<number, Edge[]>()
    for (const tronche of tronches) {
        for (let i = 0; i < tronche.stat.length; i++) {
            const [a, b, stat] = [tronche.geographyA[i], tronche.geographyB[i], tronche.stat[i]]
            const edge = value(stat, a) > value(stat, b) ? { higher: a, lower: b, stat } : { higher: b, lower: a, stat }
            edges.push(edge)
            if (!edgesFrom.has(edge.higher)) {
                edgesFrom.set(edge.higher, [])
            }
            edgesFrom.get(edge.higher)!.push(edge)
        }
    }

    const rng = seedrandom(`juxtaorder-${date}`)
    const choose = <T,>(xs: T[]): T => xs[Math.floor(rng() * xs.length)]
    const perms = permutations(numRegions)
    for (let attempt = 0; attempt < 1_000_000; attempt++) {
        const chain = [choose(edges)]
        while (chain.length < numRegions - 1) {
            const next = edgesFrom.get(chain[chain.length - 1].lower)
            if (next === undefined) {
                break
            }
            chain.push(choose(next))
        }
        const geos = [chain[0].higher, ...chain.map(e => e.lower)]
        const stats = chain.map(e => e.stat)
        if (geos.length !== numRegions || new Set(geos).size !== numRegions || new Set(stats).size !== stats.length) {
            continue
        }
        const numSolutions = perms.filter(p => satisfies(p.map(i => geos[i]), stats, value)).length
        if (numSolutions !== 1) {
            continue
        }
        const shuffled = [...geos]
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
        }
        const longnames = shuffled.map(g => quiz.allGeographies[g])
        const articles = await loadArticlesFromPossibleSymlink(longnames)
        return {
            questions: stats.map(s => quiz.statQuestionNames[s]),
            regions: articles.map((article, i) => ({ longname: longnames[i], shortname: article.shortname })),
            values: stats.map(s => shuffled.map(g => value(s, g))),
        }
    }
    throw new Error('Could not sample a juxtaorder puzzle')
}

export function JuxtaorderPanel({ puzzle }: { puzzle: JuxtaorderPuzzle }): ReactNode {
    const colors = useColors()
    const [slots, setSlots] = useState<(number | undefined)[]>(Array(numRegions).fill(undefined))
    const [results, setResults] = useState<boolean[] | undefined>(undefined)
    const [guesses, setGuesses] = useState(0)
    const [dragging, setDragging] = useState<number | undefined>(undefined)

    const place = (region: number, target: number | undefined): void => {
        const source = slots.indexOf(region)
        const newSlots = slots.map(x => x === region ? undefined : x)
        if (target !== undefined) {
            const displaced = slots[target]
            newSlots[target] = region
            if (displaced !== undefined && source !== -1) {
                newSlots[source] = displaced
            }
        }
        setSlots(newSlots)
        setResults(undefined)
    }

    const dropTarget = (target: number | undefined): React.HTMLAttributes<HTMLDivElement> => ({
        onDragOver: (e) => { e.preventDefault() },
        onDrop: (e) => {
            e.preventDefault()
            if (dragging !== undefined) {
                place(dragging, target)
            }
            setDragging(undefined)
        },
    })

    const chip = (region: number): ReactNode => (
        <div
            key={region}
            draggable
            onDragStart={() => { setDragging(region) }}
            onDragEnd={() => { setDragging(undefined) }}
            title={puzzle.regions[region].longname}
            style={{
                padding: '0.5em 1em',
                borderRadius: '0.5em',
                background: colors.unselectedButton,
                color: colors.textMain,
                cursor: 'grab',
                userSelect: 'none',
            }}
        >
            {puzzle.regions[region].shortname}
        </div>
    )

    const boxStyle: React.CSSProperties = {
        minHeight: '3em',
        border: `2px dashed ${colors.borderNonShadow}`,
        borderRadius: '0.5em',
        padding: '0.25em',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    }

    const pool = puzzle.regions.map((_, i) => i).filter(i => !slots.includes(i))
    const filled = slots.every(x => x !== undefined)

    const confirm = (): void => {
        const order = slots as number[]
        const r = puzzle.values.map((values, i) => values[order[i]] > values[order[i + 1]])
        setResults(r)
        setGuesses(guesses + 1)
    }

    return (
        <PageTemplate>
            <div style={{ maxWidth: '40em', margin: 'auto' }}>
                <h1>Juxtaörder</h1>
                <p>Drag the regions into the boxes so that each region beats the one below it on the question between them.</p>
                <div {...dropTarget(undefined)} style={{ ...boxStyle, gap: '0.5em', flexWrap: 'wrap', marginBottom: '1em' }}>
                    {pool.map(chip)}
                </div>
                {slots.map((region, i) => (
                    <React.Fragment key={i}>
                        <div {...dropTarget(i)} style={boxStyle}>
                            {region !== undefined ? chip(region) : undefined}
                        </div>
                        {i < puzzle.questions.length
                            ? (
                                    <div style={{ padding: '0.5em 1em' }}>
                                        {results !== undefined ? (results[i] ? '✅ ' : '❌ ') : '▲ '}
                                        {renderQuestion(puzzle.questions[i])}
                                    </div>
                                )
                            : undefined}
                    </React.Fragment>
                ))}
                <button disabled={!filled} onClick={confirm} style={{ marginTop: '1em', padding: '0.5em 1em' }}>
                    Confirm
                </button>
                {results?.every(x => x) ? <p>{`Solved in ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}!`}</p> : undefined}
            </div>
        </PageTemplate>
    )
}
