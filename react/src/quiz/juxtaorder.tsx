import React, { ReactNode, useRef, useState } from 'react'
import seedrandom from 'seedrandom'

import { GenericShareButton } from '../components/GenericShareButton'
import quiz_infinite from '../data/quiz_infinite'
import { loadProtobuf } from '../load_json'
import { useColors } from '../page_template/colors'
import { statParents, StatPath } from '../page_template/statistic-tree'
import { PageTemplate } from '../page_template/template'
import { mixWithBackground } from '../utils/color'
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
    const category = (stat: number): string => {
        const path = quiz.statPaths[stat] as StatPath
        return statParents.get(path)?.group.parent.id ?? path
    }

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
        if (geos.length !== numRegions || new Set(geos).size !== numRegions || new Set(stats.map(category)).size !== stats.length) {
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

const slotEmoji = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣']

export function JuxtaorderPanel({ puzzle }: { puzzle: JuxtaorderPuzzle }): ReactNode {
    const colors = useColors()
    // The regions are already shuffled, so they start in their own order
    const [slots, setSlots] = useState(puzzle.regions.map((_, i) => i))
    const [history, setHistory] = useState<{ order: number[], results: boolean[] }[]>([])
    const solved = history.length > 0 && history[history.length - 1].results.every(x => x)
    const [drag, setDrag] = useState<{ region: number, startX: number, startY: number, x: number, y: number } | undefined>(undefined)

    const swap = (region: number, target: number): void => {
        const newSlots = [...slots]
        newSlots[slots.indexOf(region)] = slots[target]
        newSlots[target] = region
        setSlots(newSlots)
    }

    const drop = (x: number, y: number): void => {
        if (drag === undefined) {
            return
        }
        // The dragged tile is under the pointer, so look past it
        const target = document.elementsFromPoint(x, y).find(el => el instanceof HTMLElement && el.dataset.slot !== undefined) as HTMLElement | undefined
        if (target !== undefined) {
            swap(drag.region, Number(target.dataset.slot))
        }
        setDrag(undefined)
    }

    const tile = (region: number, slot: number): ReactNode => {
        const dragged = drag?.region === region
        const draggable = !solved
        return (
            <div
                key={`tile-${region}`}
                onPointerDown={(e) => {
                    // Leave the map's own controls (fullscreen, attribution toggle and links) and the fullscreen map usable
                    if (!draggable || (e.target as HTMLElement).closest('button, summary, a, .maplibregl-pseudo-fullscreen') !== null || document.fullscreenElement !== null) {
                        return
                    }
                    setDrag({ region, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY })
                }}
                onPointerMove={(e) => {
                    if (dragged) {
                        // Capture only once it moves, so a click still reaches the map and opens it fullscreen
                        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
                            e.currentTarget.setPointerCapture(e.pointerId)
                        }
                        setDrag({ ...drag, x: e.clientX, y: e.clientY })
                    }
                }}
                onPointerUp={(e) => { drop(e.clientX, e.clientY) }}
                onPointerCancel={() => { setDrag(undefined) }}
                title={puzzle.regions[region].longname}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25em 0.5em',
                    cursor: !draggable ? undefined : dragged ? 'grabbing' : 'grab',
                    userSelect: 'none',
                    touchAction: 'none',
                    position: 'relative',
                    gridColumn: 1,
                    gridRow: 2 * slot + 1,
                    margin: '3px',
                    padding: '0 0.25em',
                    borderRadius: '0.5em',
                    background: colors.unselectedButton,
                    color: colors.textMain,
                    ...(dragged ? { zIndex: zIndex.juxtaorderDraggedRegion, transform: `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY}px)` } : {}),
                }}
            >
                <div style={{ width: '6em', flexShrink: 0, borderRadius: '0.25em', overflow: 'hidden' }}>
                    <QuizMap longname={puzzle.regions[region].longname} color={colors.hueColors.blue} attribution={true} interactive={false} padding={5} style={{ height: '4em' }} />
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '0 0.5em' }}>{puzzle.regions[region].shortname}</div>
            </div>
        )
    }

    const boxStyle: React.CSSProperties = {
        minHeight: '3em',
        border: `2px dashed ${colors.borderNonShadow}`,
        borderRadius: '0.5em',
    }

    // Tiles sit over the boxes, not in them, and stay in region order, so a swap changes only their grid rows and doesn't remount the maps.
    const board = (marks: (boolean | undefined)[]): ReactNode => (
        <div style={{ display: 'grid' }}>
            {slots.map((_, i) => (
                <div key={`box-${i}`} data-slot={i} style={{ ...boxStyle, gridColumn: 1, gridRow: 2 * i + 1 }} />
            ))}
            {puzzle.questions.map((question, i) => (
                <div
                    key={`question-${i}`}
                    style={{
                        padding: '0.5em 1em',
                        margin: '0.25em 0',
                        borderRadius: '0.5em',
                        gridColumn: 1,
                        gridRow: 2 * i + 2,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1em',
                        backgroundColor: marks[i] === undefined
                            ? mixWithBackground(colors.hueColors.yellow, 0.8, colors.background)
                            : mixWithBackground(marks[i] ? colors.juxtastat.correct : colors.juxtastat.incorrect, 0.55, colors.background),
                    }}
                >
                    <div style={{ flex: 1 }}>{renderQuestion(question)}</div>
                    <div style={{ fontSize: '1.5em', fontWeight: 'bold' }}>
                        {marks[i] === undefined ? '?' : marks[i] ? '✓\uFE0E' : '✗\uFE0E'}
                    </div>
                </div>
            ))}
            {puzzle.regions.map((_, region) => tile(region, slots.indexOf(region)))}
        </div>
    )

    const confirm = (): void => {
        const order = slots
        setHistory([...history, { order, results: puzzle.values.map((values, i) => values[order[i]] > values[order[i + 1]]) }])
    }

    // A pair compared on question i in a previous guess, in either order, is known
    const marks = puzzle.values.map((values, i) => {
        const [a, b] = [slots[i], slots[i + 1]]
        const known = history.some(guess =>
            (guess.order[i] === a && guess.order[i + 1] === b) || (guess.order[i] === b && guess.order[i + 1] === a))
        return known ? values[a] > values[b] : undefined
    })

    const guesses = history.length
    const shareRef = useRef<HTMLButtonElement>(null)
    const produceSummary = (): Promise<[string, string]> => Promise.resolve([
        [
            `Juxtaörder v2 debug ${puzzle.debug}: ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}`,
            '',
            ...history.map(guess => guess.order.map((region, i) => [
                slotEmoji[slots.indexOf(region)],
                ...(i < guess.results.length ? [guess.results[i] ? colors.juxtastat.correctEmoji : colors.juxtastat.incorrectEmoji] : []),
            ].join('')).join('')),
        ].join('\n'),
        `https://urbanstats.org/juxtaörder.html?debug=${puzzle.debug}`,
    ])

    return (
        <PageTemplate>
            <div style={{ maxWidth: '40em', margin: 'auto' }}>
                <h1 style={{ textAlign: 'center' }}>Juxtaörder</h1>
                <p style={{ fontSize: '1.25em', textAlign: 'center' }}>Reorder to make all the pairwise comparisons true</p>
                {board(marks)}
                {solved
                    ? (
                            <>
                                <p>{`Solved in ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}!`}</p>
                                <GenericShareButton buttonRef={shareRef} produceSummary={produceSummary} />
                            </>
                        )
                    : (
                            <button onClick={confirm} style={{ marginTop: '1em', padding: '0.5em 1em', width: '100%', fontWeight: 'bold' }}>
                                Submit
                            </button>
                        )}
            </div>
        </PageTemplate>
    )
}
