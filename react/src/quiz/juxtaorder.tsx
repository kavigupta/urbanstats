import React, { ReactNode, useLayoutEffect, useRef, useState } from 'react'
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
    // Shuffled; values[i][j] is regions[j]'s value for questions[i], negated when that question is reversed, so the higher value always wins
    regions: { longname: string, shortname: string }[]
    values: number[][]
}

// from beats to on stat, which is the lower value when reversed
interface Step { from: number, to: number, stat: number, reversed: boolean }

function permutations(n: number): number[][] {
    if (n === 0) {
        return [[]]
    }
    return permutations(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]))
}

function satisfies(order: number[], value: (question: number, geo: number) => number): boolean {
    return order.slice(1).every((geo, i) => value(i, order[i]) > value(i, geo))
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

    const steps: Step[] = []
    const stepsFrom = new Map<number, Step[]>()
    for (const tronche of tronches) {
        for (let i = 0; i < tronche.stat.length; i++) {
            const [a, b, stat] = [tronche.geographyA[i], tronche.geographyB[i], tronche.stat[i]]
            const [higher, lower] = value(stat, a) > value(stat, b) ? [a, b] : [b, a]
            for (const step of [{ from: higher, to: lower, stat, reversed: false }, { from: lower, to: higher, stat, reversed: true }]) {
                steps.push(step)
                if (!stepsFrom.has(step.from)) {
                    stepsFrom.set(step.from, [])
                }
                stepsFrom.get(step.from)!.push(step)
            }
        }
    }

    const rng = seedrandom(`juxtaorder-${debug}`)
    const choose = <T,>(xs: T[]): T => xs[Math.floor(rng() * xs.length)]
    const perms = permutations(numRegions)
    for (let attempt = 0; attempt < 1_000_000; attempt++) {
        const chain = [choose(steps)]
        while (chain.length < numRegions - 1) {
            const next = stepsFrom.get(chain[chain.length - 1].to)
            if (next === undefined) {
                break
            }
            chain.push(choose(next))
        }
        const geos = [chain[0].from, ...chain.map(e => e.to)]
        const stats = chain.map(e => e.stat)
        if (geos.length !== numRegions || new Set(geos).size !== numRegions || new Set(stats.map(category)).size !== stats.length) {
            continue
        }
        // A missing value would lose every comparison, ruling out orders for reasons the player can't see
        if (geos.some(g => stats.some(stat => Number.isNaN(value(stat, g))))) {
            continue
        }
        const signedValue = (question: number, geo: number): number => (chain[question].reversed ? -1 : 1) * value(stats[question], geo)
        const numSolutions = perms.filter(p => satisfies(p.map(i => geos[i]), signedValue)).length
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
            questions: chain.map(({ stat, reversed }) => quiz.statQuestionNames[stat][reversed ? 1 : 0]),
            regions: articles.map((article, i) => ({ longname: longnames[i], shortname: article.shortname })),
            values: stats.map((_, i) => shuffled.map(g => signedValue(i, g))),
        }
    }
    throw new Error('Could not sample a juxtaorder puzzle')
}

const slotEmoji = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣']

// startSlots is the order when the drag began. Each move swaps only the dragged region and the target box's region from it
interface Drag { region: number, startSlots: number[], startX: number, startY: number, x: number, y: number }

export function JuxtaorderPanel({ puzzle }: { puzzle: JuxtaorderPuzzle }): ReactNode {
    const colors = useColors()
    // The regions are already shuffled, so they start in their own order
    const [slots, setSlots] = useState(puzzle.regions.map((_, i) => i))
    const [history, setHistory] = useState<{ order: number[], results: boolean[] }[]>([])
    const solved = history.length > 0 && history[history.length - 1].results.every(x => x)
    const [drag, setDrag] = useState<Drag | undefined>(undefined)

    // Several pointer events can arrive before a rerender, so the handlers read and write these instead of the state
    const slotsRef = useRef(slots)
    const dragRef = useRef(drag)
    const updateDrag = (newDrag: Drag | undefined): void => {
        dragRef.current = newDrag
        setDrag(newDrag)
    }

    const swapInto = (current: Drag, target: number): void => {
        const newSlots = [...current.startSlots]
        const from = newSlots.indexOf(current.region)
        newSlots[from] = newSlots[target]
        newSlots[target] = current.region
        slotsRef.current = newSlots
        setSlots(newSlots)
    }

    const tileRefs = useRef(new Map<number, HTMLDivElement>())
    const boardRef = useRef<HTMLDivElement>(null)
    const boxRect = (slot: number): DOMRect => boardRef.current!.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect()

    // Tiles whose position changes animate from where they were, recorded here before the change
    const previousRects = useRef<Map<number, DOMRect> | undefined>(undefined)
    const recordRects = (): void => {
        previousRects.current = new Map([...tileRefs.current].map(([region, el]) => [region, el.getBoundingClientRect()]))
    }
    useLayoutEffect(() => {
        const previous = previousRects.current
        previousRects.current = undefined
        if (previous === undefined) {
            return
        }
        for (const [region, el] of tileRefs.current) {
            const before = previous.get(region)
            const after = el.getBoundingClientRect()
            if (region === drag?.region || before === undefined || (before.x === after.x && before.y === after.y)) {
                continue
            }
            el.animate([{ transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' })
        }
    })

    const move = (current: Drag, x: number, y: number): void => {
        // Move once the dragged tile's center is closer to another box's center than to its own
        const from = slotsRef.current.indexOf(current.region)
        const fromRect = boxRect(from)
        const centerY = fromRect.top + fromRect.height / 2 + y - current.startY
        const distances = slotsRef.current.map((_, i) => {
            const rect = boxRect(i)
            return Math.abs(rect.top + rect.height / 2 - centerY)
        })
        const target = distances.indexOf(Math.min(...distances))
        if (target === from) {
            updateDrag({ ...current, x, y })
            return
        }
        recordRects()
        swapInto(current, target)
        const toRect = boxRect(target)
        // Keep the dragged tile under the pointer now that its box has moved
        updateDrag({ ...current, startX: current.startX + toRect.left - fromRect.left, startY: current.startY + toRect.top - fromRect.top, x, y })
    }

    const drop = (): void => {
        recordRects()
        updateDrag(undefined)
    }

    const tile = (region: number, slot: number): ReactNode => {
        const dragged = drag?.region === region
        const draggable = !solved
        return (
            <div
                key={`tile-${region}`}
                ref={(el) => {
                    if (el === null) {
                        tileRefs.current.delete(region)
                    }
                    else {
                        tileRefs.current.set(region, el)
                    }
                }}
                onPointerDown={(e) => {
                    // Leave the map's own controls (fullscreen, attribution toggle and links) and the fullscreen map usable
                    if (!draggable || (e.target as HTMLElement).closest('button, summary, a, .maplibregl-pseudo-fullscreen') !== null || document.fullscreenElement !== null) {
                        return
                    }
                    updateDrag({ region, startSlots: slotsRef.current, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY })
                    // On the window, since until the tile captures the pointer it only sees moves over itself
                    const tileElement = e.currentTarget
                    tileElement.getAnimations().forEach((animation) => { animation.cancel() })
                    const { pointerId, clientX: downX, clientY: downY } = e
                    const onMove = (ev: PointerEvent): void => {
                        if (ev.pointerId !== pointerId) {
                            return
                        }
                        // Capture only once it moves, so a click still reaches the map and opens it fullscreen
                        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 4 && !tileElement.hasPointerCapture(pointerId)) {
                            tileElement.setPointerCapture(pointerId)
                        }
                        move(dragRef.current!, ev.clientX, ev.clientY)
                    }
                    const onUp = (ev: PointerEvent): void => {
                        if (ev.pointerId !== pointerId) {
                            return
                        }
                        window.removeEventListener('pointermove', onMove)
                        window.removeEventListener('pointerup', onUp)
                        window.removeEventListener('pointercancel', onUp)
                        drop()
                    }
                    window.addEventListener('pointermove', onMove)
                    window.addEventListener('pointerup', onUp)
                    window.addEventListener('pointercancel', onUp)
                }}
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
                    ...(dragged ? { zIndex: zIndex.juxtaorderDraggedRegion, transform: `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY}px) scale(1.05)`, boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)' } : {}),
                }}
            >
                <div style={{ width: '6em', flexShrink: 0, borderRadius: '0.25em', overflow: 'hidden' }}>
                    <QuizMap longname={puzzle.regions[region].longname} color={colors.hueColors.blue} attribution={true} interactive={false} padding={5} style={{ height: '4em' }} />
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '0 0.5em' }}>{`${puzzle.regions[region].shortname}${slot === numRegions - 1 ? '.' : slot === 0 ? '' : ','}`}</div>
                {draggable && <DragHandle />}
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
        <div ref={boardRef} style={{ display: 'grid' }}>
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
                    {/* Balances the mark, so the text is centered in the row */}
                    <div style={{ width: '1em', fontSize: '1.5em' }} />
                    <div style={{ flex: 1, textAlign: 'center' }}>
                        {i > 0 && 'which '}
                        {renderQuestion(question, 'than')}
                    </div>
                    <div style={{ width: '1em', fontSize: '1.5em', fontWeight: 'bold', textAlign: 'center' }}>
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
            `Juxtaörder v3 debug ${puzzle.debug}: ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}`,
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
                <p style={{ fontSize: '1.25em', textAlign: 'center' }}>Reörder to make all the pairwise comparisons true</p>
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
                <div className="centered_text serif" style={{ marginTop: '1em' }}>
                    Reörder the regions to make all the pairwise comparisons true.
                    Only the 4 displayed comparisons need to be made true.
                    There is exactly one unique juxtaörder that satisfies all comparisons.
                </div>
            </div>
        </PageTemplate>
    )
}

function DragHandle(): ReactNode {
    const colors = useColors()
    return (
        <svg width="12" height="20" viewBox="0 0 12 20" style={{ flexShrink: 0, marginRight: '0.25em' }} aria-hidden>
            {[2, 10].flatMap(x => [3, 10, 17].map(y => <circle key={`${x},${y}`} cx={x} cy={y} r={1.75} fill={colors.textMain} opacity={0.5} />))}
        </svg>
    )
}
