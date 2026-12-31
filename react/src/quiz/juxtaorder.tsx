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
    // The difficulty tiers the questions come from, as digits 1 to 5 in increasing order
    difficulty: string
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

function normalizeDifficulty(difficulty: string | undefined): string {
    return [...new Set((difficulty ?? '1').split(''))].sort().join('')
}

export async function sampleJuxtaorder(debug: number, difficultyParam: string | undefined): Promise<JuxtaorderPuzzle> {
    const difficulty = normalizeDifficulty(difficultyParam)
    const tiers = difficulty.split('').map(digit => Number(digit) - 1)
    const quiz = quiz_infinite.reduce((a, b) => a.juxtaVersion > b.juxtaVersion ? a : b)
    const [tronchesByTier, data] = await Promise.all([
        Promise.all(tiers.map(tier => Promise.all(quiz.questionDistribution[tier].map(chunk => loadProtobuf(chunk.path, 'QuizQuestionTronche'))))),
        loadProtobuf(`/quiz_sampling_info/${quiz.juxtaVersion}/data.gz`, 'QuizFullData'),
    ])
    const value = (stat: number, geo: number): number => data.stats[stat].stats![geo]
    const category = (stat: number): string => {
        const path = quiz.statPaths[stat] as StatPath
        return statParents.get(path)?.group.parent.id ?? path
    }

    // Indexed by position in tiers
    const steps = tronchesByTier.map(() => [] as Step[])
    const stepsFrom = tronchesByTier.map(() => new Map<number, Step[]>())
    tronchesByTier.forEach((tronches, t) => {
        for (const tronche of tronches) {
            for (let i = 0; i < tronche.stat.length; i++) {
                const [a, b, stat] = [tronche.geographyA[i], tronche.geographyB[i], tronche.stat[i]]
                const [higher, lower] = value(stat, a) > value(stat, b) ? [a, b] : [b, a]
                for (const step of [{ from: higher, to: lower, stat, reversed: false }, { from: lower, to: higher, stat, reversed: true }]) {
                    steps[t].push(step)
                    if (!stepsFrom[t].has(step.from)) {
                        stepsFrom[t].set(step.from, [])
                    }
                    stepsFrom[t].get(step.from)!.push(step)
                }
            }
        }
    })

    // Without the difficulty in the seed only for the default, so the default puzzles stay the same
    const rng = seedrandom(difficulty === '1' ? `juxtaorder-${debug}` : `juxtaorder-${debug}-difficulty-${difficulty}`)
    const choose = <T,>(xs: T[]): T => xs[Math.floor(rng() * xs.length)]
    const shuffle = <T,>(xs: T[]): T[] => {
        const result = [...xs]
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]]
        }
        return result
    }
    // The tier of each question: every tier is used either floor or ceil of (questions / tiers) times
    const tierAssignment = (): number[] => {
        const numQuestions = numRegions - 1
        if (tiers.length === 1) {
            return Array.from({ length: numQuestions }, () => 0)
        }
        const extra = new Set(shuffle(tiers.map((_, t) => t)).slice(0, numQuestions % tiers.length))
        return shuffle(tiers.flatMap((_, t) => Array.from({ length: Math.floor(numQuestions / tiers.length) + (extra.has(t) ? 1 : 0) }, () => t)))
    }
    const perms = permutations(numRegions)
    for (let attempt = 0; attempt < 1_000_000; attempt++) {
        const assignment = tierAssignment()
        const chain = [choose(steps[assignment[0]])]
        while (chain.length < numRegions - 1) {
            const next = stepsFrom[assignment[chain.length]].get(chain[chain.length - 1].to)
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
        const shuffled = shuffle(geos)
        const longnames = shuffled.map(g => quiz.allGeographies[g])
        const articles = await loadArticlesFromPossibleSymlink(longnames)
        return {
            debug,
            difficulty,
            questions: chain.map(({ stat, reversed }) => quiz.statQuestionNames[stat][reversed ? 1 : 0]),
            regions: articles.map((article, i) => ({ longname: longnames[i], shortname: article.shortname })),
            values: stats.map((_, i) => shuffled.map(g => signedValue(i, g))),
        }
    }
    throw new Error('Could not sample a juxtaorder puzzle')
}

const slotEmoji = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣']

// startCells is the placement when the drag began. Each move swaps the dragged region's cell with the target cell from it.
// grabX and grabY are where the pointer is in the tile, as fractions of its size.
interface Drag { region: number, startCells: Cells, gridTemplateRows: string, grabX: number, grabY: number, x: number, y: number }

// The region in each cell, if any: the numRegions slots, then the numRegions bank cells
type Cells = (number | undefined)[]

const bankColumns = 2

export function JuxtaorderPanel({ puzzle }: { puzzle: JuxtaorderPuzzle }): ReactNode {
    const colors = useColors()
    const [cells, setCells] = useState<Cells>([...puzzle.regions.map(() => undefined), ...puzzle.regions.map((_, i) => i)])
    const slots = cells.slice(0, numRegions)
    const [history, setHistory] = useState<{ order: number[], results: boolean[] }[]>([])
    const solved = history.length > 0 && history[history.length - 1].results.every(x => x)
    const [drag, setDrag] = useState<Drag | undefined>(undefined)

    // Several pointer events can arrive before a rerender, so the handlers read and write these instead of the state
    const cellsRef = useRef(cells)
    const dragRef = useRef(drag)
    const updateDrag = (newDrag: Drag | undefined): void => {
        dragRef.current = newDrag
        setDrag(newDrag)
    }

    // A bank row is hidden once it is empty, but not mid-drag, so the board doesn't shift under the pointer
    const occupied = (bankCell: number): boolean => cells[numRegions + bankCell] !== undefined || drag?.startCells[numRegions + bankCell] !== undefined
    const bankRows = Array.from({ length: Math.ceil(numRegions / bankColumns) }, (_, row) => row)
        .filter(row => puzzle.regions.some((_, bankCell) => Math.floor(bankCell / bankColumns) === row && occupied(bankCell)))
    const bankRowOf = (bankCell: number): number | undefined => {
        const row = bankRows.indexOf(Math.floor(bankCell / bankColumns))
        return row === -1 ? undefined : row
    }
    // A spacer row separates the bank from the slots
    const slotRow = (slot: number): number => (bankRows.length > 0 ? bankRows.length + 1 : 0) + 2 * slot + 1

    const tileRefs = useRef(new Map<number, HTMLDivElement>())
    const boardRef = useRef<HTMLDivElement>(null)
    const center = (selector: string): [number, number] | undefined => {
        const rect = boardRef.current!.querySelector(selector)?.getBoundingClientRect()
        return rect && [rect.left + rect.width / 2, rect.top + rect.height / 2]
    }

    // Tiles whose position changes animate from where they were, recorded here before the change
    const previousRects = useRef<Map<number, DOMRect> | undefined>(undefined)
    const recordRects = (): void => {
        previousRects.current = new Map([...tileRefs.current].map(([region, el]) => [region, el.getBoundingClientRect()]))
    }
    useLayoutEffect(() => {
        const previous = previousRects.current
        previousRects.current = undefined
        const board = boardRef.current!.getBoundingClientRect()
        for (const [region, el] of tileRefs.current) {
            if (region === drag?.region) {
                // Placed under the pointer here rather than in the render, since the tile's own position is only known after layout
                const left = drag.x - drag.grabX * el.offsetWidth - board.left - el.offsetLeft
                const top = drag.y - drag.grabY * el.offsetHeight - board.top - el.offsetTop
                el.style.transform = `translate(${left}px, ${top}px) scale(1.05)`
                continue
            }
            el.style.transform = ''
            const before = previous?.get(region)
            const after = el.getBoundingClientRect()
            if (before === undefined || (before.x === after.x && before.y === after.y)) {
                continue
            }
            el.animate([{ transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' })
        }
    })

    const move = (current: Drag, x: number, y: number): void => {
        const height = tileRefs.current.get(current.region)!.offsetHeight
        const centerY = y + (0.5 - current.grabY) * height
        let target = -1
        let targetY = Infinity
        let targetX = Infinity
        cellsRef.current.forEach((_, cell) => {
            const c = center(cell < numRegions ? `[data-slot="${cell}"]` : `[data-bank="${cell - numRegions}"]`)
            if (c === undefined) {
                return
            }
            const [cx, cy] = c
            const closer = cy === targetY
                ? Math.abs(cx - x) < Math.abs(targetX - x)
                : Math.abs(cy - centerY) < Math.abs(targetY - centerY)
            if (closer) {
                [target, targetX, targetY] = [cell, cx, cy]
            }
        })
        if (target === -1 || target === cellsRef.current.indexOf(current.region)) {
            updateDrag({ ...current, x, y })
            return
        }
        const newCells = [...current.startCells]
        const start = newCells.indexOf(current.region);
        [newCells[start], newCells[target]] = [newCells[target], newCells[start]]
        recordRects()
        cellsRef.current = newCells
        setCells(newCells)
        updateDrag({ ...current, x, y })
    }

    const drop = (): void => {
        recordRects()
        updateDrag(undefined)
    }

    const placed = slots.every(region => region !== undefined)

    const tile = (region: number): ReactNode => {
        const dragged = drag?.region === region
        const cell = (dragged ? drag.startCells : cells).indexOf(region)
        const slot = cell < numRegions ? cell : -1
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
                    const tileElement = e.currentTarget
                    tileElement.getAnimations().forEach((animation) => { animation.cancel() })
                    const rect = tileElement.getBoundingClientRect()
                    const { gridTemplateRows } = getComputedStyle(boardRef.current!)
                    updateDrag({ region, startCells: cellsRef.current, gridTemplateRows, grabX: (e.clientX - rect.left) / rect.width, grabY: (e.clientY - rect.top) / rect.height, x: e.clientX, y: e.clientY })
                    // On the window, since until the tile captures the pointer it only sees moves over itself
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
                    gridColumn: slot === -1 ? (cell - numRegions) % bankColumns + 1 : '1 / -1',
                    gridRow: slot === -1 ? bankRowOf(cell - numRegions)! + 1 : slotRow(slot),
                    margin: '3px',
                    padding: '0 0.25em',
                    borderRadius: '0.5em',
                    background: colors.unselectedButton,
                    color: colors.textMain,
                    ...(dragged ? { zIndex: zIndex.juxtaorderDraggedRegion, boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)' } : {}),
                }}
            >
                <div style={{ width: '6em', flexShrink: 0, borderRadius: '0.25em', overflow: 'hidden' }}>
                    <QuizMap longname={puzzle.regions[region].longname} color={colors.hueColors.blue} attribution={true} interactive={false} padding={5} style={{ height: '4em' }} />
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '0 0.5em', fontSize: slot === -1 ? '0.8em' : undefined }}>
                    {`${puzzle.regions[region].shortname}${slot === -1 || slot === 0 ? '' : slot === numRegions - 1 ? '.' : ','}`}
                </div>
                {draggable && <DragHandle />}
            </div>
        )
    }

    const boxStyle = (cell: number): React.CSSProperties => ({
        minHeight: '1.75em',
        margin: '3px',
        border: drag !== undefined && cells[cell] === drag.region
            ? `2px solid ${colors.hueColors.blue}`
            : `2px dashed ${colors.borderNonShadow}`,
        borderRadius: '0.5em',
    })

    // Tiles sit over the boxes, not in them, and stay in region order, so moving one changes only its grid cell and doesn't remount its map.
    const board = (marks: (boolean | undefined)[]): ReactNode => (
        <div ref={boardRef} style={{ display: 'grid', gridTemplateColumns: `repeat(${bankColumns}, minmax(0, 1fr))`, gridTemplateRows: drag?.gridTemplateRows, position: 'relative' }}>
            {bankRows.length > 0 && (
                <>
                    <div style={{ gridColumn: '1 / -1', gridRow: `1 / ${bankRows.length + 1}`, borderRadius: '0.5em', background: mixWithBackground(colors.unselectedButton, 0.5, colors.background) }} />
                    <div style={{ gridColumn: '1 / -1', gridRow: bankRows.length + 1, height: '0.5em' }} />
                </>
            )}
            {puzzle.regions.map((_, bankCell) => {
                const row = bankRowOf(bankCell)
                return row === undefined ? null : <div key={`bank-${bankCell}`} data-bank={bankCell} style={{ ...boxStyle(numRegions + bankCell), gridColumn: bankCell % bankColumns + 1, gridRow: row + 1 }} />
            })}
            {slots.map((_, i) => (
                <div key={`box-${i}`} data-slot={i} style={{ ...boxStyle(i), gridColumn: '1 / -1', gridRow: slotRow(i) }} />
            ))}
            {puzzle.questions.map((question, i) => (
                <div
                    key={`question-${i}`}
                    style={{
                        padding: '0.25em 1em',
                        margin: '0.125em 0',
                        borderRadius: '0.5em',
                        gridColumn: '1 / -1',
                        gridRow: slotRow(i) + 1,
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
            {puzzle.regions.map((_, region) => tile(region))}
        </div>
    )

    const confirm = (): void => {
        const order = slots as number[]
        setHistory([...history, { order, results: puzzle.values.map((values, i) => values[order[i]] > values[order[i + 1]]) }])
    }

    // A pair compared on question i in a previous guess, in either order, is known
    const marks = puzzle.values.map((values, i) => {
        const [a, b] = [slots[i], slots[i + 1]]
        if (a === undefined || b === undefined) {
            return undefined
        }
        const known = history.some(guess =>
            (guess.order[i] === a && guess.order[i + 1] === b) || (guess.order[i] === b && guess.order[i + 1] === a))
        return known ? values[a] > values[b] : undefined
    })

    const guesses = history.length
    const shareRef = useRef<HTMLButtonElement>(null)
    const produceSummary = (): Promise<[string, string]> => Promise.resolve([
        [
            `Juxtaörder v3 debug ${puzzle.debug}${puzzle.difficulty === '1' ? '' : ` Difficulty ${puzzle.difficulty.split('').join('&')}`}: ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}`,
            '',
            ...history.map(guess => guess.order.map((region, i) => [
                slotEmoji[slots.indexOf(region)],
                ...(i < guess.results.length ? [guess.results[i] ? colors.juxtastat.correctEmoji : colors.juxtastat.incorrectEmoji] : []),
            ].join('')).join('')),
        ].join('\n'),
        `https://urbanstats.org/juxtaörder.html?debug=${puzzle.debug}${puzzle.difficulty === '1' ? '' : `&difficulty=${puzzle.difficulty}`}`,
    ])

    return (
        <PageTemplate>
            <div style={{ maxWidth: '40em', margin: 'auto' }}>
                <h1 style={{ textAlign: 'center', margin: '0.25em 0' }}>Juxtaörder</h1>
                <p style={{ fontSize: '1.25em', textAlign: 'center', margin: '0 0 0.5em' }}>Reörder to make all the pairwise comparisons true</p>
                {board(marks)}
                {solved
                    ? (
                            <>
                                <p>{`Solved in ${guesses} ${guesses === 1 ? 'guess' : 'guesses'}!`}</p>
                                <GenericShareButton buttonRef={shareRef} produceSummary={produceSummary} />
                            </>
                        )
                    : (
                            <button onClick={confirm} disabled={!placed} style={{ marginTop: '0.5em', padding: '0.5em 1em', width: '100%', fontWeight: 'bold' }}>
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
