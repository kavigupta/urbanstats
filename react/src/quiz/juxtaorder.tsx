import React, { ReactNode, useRef, useState } from 'react'
import seedrandom from 'seedrandom'

import { GenericShareButton } from '../components/GenericShareButton'
import quiz_infinite from '../data/quiz_infinite'
import { loadProtobuf } from '../load_json'
import { useColors } from '../page_template/colors'
import { PageTemplate } from '../page_template/template'
import { loadArticlesFromPossibleSymlink } from '../utils/symlinks'
import { zIndex } from '../utils/zIndex'

import { QuizMap, renderQuestion } from './quiz-question'

const numRegions = 5

export interface JuxtaorderPuzzle {
    debug: number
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

export async function sampleJuxtaorder(debug: number): Promise<JuxtaorderPuzzle> {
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

    const rng = seedrandom(`juxtaorder-${debug}`)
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
        // A missing value would lose every comparison, ruling out orders for reasons the player can't see
        if (geos.some(g => stats.some(stat => Number.isNaN(value(stat, g))))) {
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
            debug,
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
    const [history, setHistory] = useState<{ order: number[], results: boolean[] }[]>([])
    const solved = history.length > 0 && history[history.length - 1].results.every(x => x)
    const [drag, setDrag] = useState<{ region: number, startX: number, startY: number, x: number, y: number } | undefined>(undefined)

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
    }

    const drop = (x: number, y: number): void => {
        if (drag === undefined) {
            return
        }
        // The dragged chip is under the pointer, so look past it
        const target = document.elementsFromPoint(x, y).find(el => el instanceof HTMLElement && el.dataset.slot !== undefined) as HTMLElement | undefined
        if (target !== undefined) {
            place(drag.region, target.dataset.slot === 'pool' ? undefined : Number(target.dataset.slot))
        }
        setDrag(undefined)
    }

    const nameStyle: React.CSSProperties = {
        padding: '0.5em 1em',
        borderRadius: '0.5em',
        background: colors.unselectedButton,
        color: colors.textMain,
    }

    // In the pool the map sits above the name, in a box beside it
    const tile = (region: number, layout: 'pool' | 'slot'): ReactNode => {
        const dragged = drag?.region === region
        const draggable = !solved
        return (
            <div
                key={region}
                onPointerDown={(e) => {
                    // Leave the map's own controls (fullscreen, attribution toggle and links) clickable
                    if (!draggable || (e.target as HTMLElement).closest('button, summary, a') !== null) {
                        return
                    }
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setDrag({ region, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY })
                }}
                onPointerMove={(e) => {
                    if (dragged) {
                        setDrag({ ...drag, x: e.clientX, y: e.clientY })
                    }
                }}
                onPointerUp={(e) => { drop(e.clientX, e.clientY) }}
                onPointerCancel={() => { setDrag(undefined) }}
                title={puzzle.regions[region].longname}
                style={{
                    display: 'flex',
                    flexDirection: layout === 'pool' ? 'column' : 'row',
                    alignItems: 'center',
                    gap: '0.25em 0.5em',
                    cursor: !draggable ? undefined : dragged ? 'grabbing' : 'grab',
                    userSelect: 'none',
                    touchAction: 'none',
                    position: 'relative',
                    ...(dragged ? { zIndex: zIndex.juxtaorderDraggedRegion, transform: `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY}px)` } : {}),
                }}
            >
                <div style={{ width: '9em', flexShrink: 0 }}>
                    <QuizMap longname={puzzle.regions[region].longname} color={colors.hueColors.blue} attribution={true} interactive={false} style={{ height: '6em' }} />
                </div>
                <div style={nameStyle}>{puzzle.regions[region].shortname}</div>
            </div>
        )
    }

    const boxStyle: React.CSSProperties = {
        minHeight: '3em',
        border: `2px dashed ${colors.borderNonShadow}`,
        borderRadius: '0.5em',
        padding: '0.25em',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    }

    // Only the live board's boxes carry data-slot, so drops can't land in a previous guess
    const board = (order: (number | undefined)[], marks: (boolean | undefined)[], live: boolean): ReactNode => order.map((region, i) => (
        <React.Fragment key={i}>
            <div data-slot={live ? i : undefined} style={boxStyle}>
                {region === undefined
                    ? undefined
                    : live
                        ? tile(region, 'slot')
                        : <div style={nameStyle} title={puzzle.regions[region].longname}>{puzzle.regions[region].shortname}</div>}
            </div>
            {i < puzzle.questions.length
                ? (
                        <div style={{ padding: '0.5em 1em' }}>
                            {marks[i] === undefined ? '▲ ' : marks[i] ? '✅ ' : '❌ '}
                            {renderQuestion(puzzle.questions[i])}
                        </div>
                    )
                : undefined}
        </React.Fragment>
    ))

    const pool = puzzle.regions.map((_, i) => i).filter(i => !slots.includes(i))
    const filled = slots.every(x => x !== undefined)

    const confirm = (): void => {
        const order = slots as number[]
        setHistory([...history, { order, results: puzzle.values.map((values, i) => values[order[i]] > values[order[i + 1]]) }])
    }

    // A pair compared on question i in a previous guess, in either order, is known
    const liveMarks = puzzle.values.map((values, i) => {
        const [a, b] = [slots[i], slots[i + 1]]
        const known = a !== undefined && b !== undefined && history.some(guess =>
            (guess.order[i] === a && guess.order[i + 1] === b) || (guess.order[i] === b && guess.order[i + 1] === a))
        return known ? values[a] > values[b] : undefined
    })

    const guesses = history.length
    const shareRef = useRef<HTMLButtonElement>(null)
    const produceSummary = (): Promise<[string, string]> => Promise.resolve([
        [
            `Juxtaörder ${puzzle.debug}: ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}`,
            '',
            ...history.map(guess => guess.results.map(x => x ? colors.juxtastat.correctEmoji : colors.juxtastat.incorrectEmoji).join('')),
        ].join('\n'),
        `https://urbanstats.org/juxtaörder.html?debug=${puzzle.debug}`,
    ])

    return (
        <PageTemplate>
            <div style={{ maxWidth: '40em', margin: 'auto' }}>
                <h1>Juxtaörder</h1>
                <p>Drag the regions into the boxes so that each region beats the one below it on the question between them.</p>
                <div data-slot="pool" style={{ ...boxStyle, gap: '0.5em', flexWrap: 'wrap', marginBottom: '1em' }}>
                    {pool.map(region => tile(region, 'pool'))}
                </div>
                {board(slots, liveMarks, true)}
                {solved
                    ? (
                            <>
                                <p>{`Solved in ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}!`}</p>
                                <GenericShareButton buttonRef={shareRef} produceSummary={produceSummary} />
                            </>
                        )
                    : (
                            <button disabled={!filled} onClick={confirm} style={{ marginTop: '1em', padding: '0.5em 1em' }}>
                                Confirm
                            </button>
                        )}
                {history.length > 0
                    ? (
                            <>
                                <h2>Previous guesses</h2>
                                {history.map((guess, g) => (
                                    <div key={g} style={{ marginBottom: '2em' }}>
                                        {board(guess.order, guess.results, false)}
                                    </div>
                                ))}
                            </>
                        )
                    : undefined}
            </div>
        </PageTemplate>
    )
}
