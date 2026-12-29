import '../common.css'
import '../components/quiz.css'

import React, { ReactNode, useEffect, useMemo, useState } from 'react'
import { isFirefox } from 'react-device-detect'
import { FullscreenControl, MapRef, useMap } from 'react-map-gl/maplibre'

import { atlasStyle } from '../components/atlas-style'
import { CommonMaplibreMap, CustomAttributionControlComponent, PolygonFeatureCollection, usePolygonFeatures, useZoomFirstFeature } from '../components/map-common'
import { RelativeLoader } from '../navigation/loading'
import { useColors } from '../page_template/colors'
import { withButtonRole } from '../utils/a11y'
import { notWaiting, waiting } from '../utils/promiseStream'
import { useMobileLayout } from '../utils/responsive'

import { JuxtastatLivesDisplay } from './infinite'
import { JuxtaQuestion, QuizHistory, QuizKind, RetroQuestion, aCorrect } from './quiz'
import { Footer, Header, Help } from './quiz-components'

interface MapProps {
    longname: string
    color: string
    attribution: boolean
    style?: React.CSSProperties
    interactive?: boolean
    padding?: number
}

export function QuizMap({ longname, color, attribution, style, interactive = true, padding }: MapProps): ReactNode {
    const [mapRef, setMapRef] = useState<MapRef | null>(null)

    const { features, geometries } = usePolygonFeatures(useMemo(() => [
        {
            name: longname,
            ...atlasStyle(color, 0.25, true),
        },
    ], [longname, color]))

    const readyFeatures = useMemo(() => features.filter(notWaiting), [features])

    useZoomFirstFeature(mapRef, geometries, padding)

    const firstFeatureWaiting = features.length > 0 && features[0] === waiting

    return (
        <div style={{ position: 'relative' }}>
            <RelativeLoader loading={firstFeatureWaiting} />
            <CommonMaplibreMap ref={setMapRef} label={`Map of ${longname}`} style={style} interactive={interactive}>
                <PolygonFeatureCollection features={readyFeatures} clickable={false} />
                <FullscreenControl position="top-left" />
                { !interactive && <InteractiveOnlyWhenFullscreen /> }
                { attribution && <CustomAttributionControlComponent startShowingAttribution={false} /> }
            </CommonMaplibreMap>
        </div>
    )
}

function InteractiveOnlyWhenFullscreen(): ReactNode {
    const map = useMap().current!.getMap()
    useEffect(() => {
        const handlers = [map.dragPan, map.scrollZoom, map.boxZoom, map.doubleClickZoom, map.touchZoomRotate, map.keyboard]
        // The map resizes on entering and leaving fullscreen, including the pseudo-fullscreen used where the Fullscreen API is missing
        const update = (): void => {
            const container = map.getContainer()
            const fullscreen = document.fullscreenElement === container || container.classList.contains('maplibregl-pseudo-fullscreen')
            handlers.forEach((handler) => {
                if (fullscreen) { handler.enable() }
                else { handler.disable() }
            })
            map.getCanvasContainer().classList.toggle('maplibregl-interactive', fullscreen)
            container.classList.toggle('non-interactive-quiz-map', !fullscreen)
        }
        const enterFullscreen = (): void => {
            map.getContainer().querySelector<HTMLButtonElement>('.maplibregl-ctrl-fullscreen')?.click()
        }
        update()
        map.on('resize', update)
        map.on('click', enterFullscreen)
        return () => {
            map.off('resize', update)
            map.off('click', enterFullscreen)
        }
    }, [map])
    return null
}

export function QuizQuestionDispatch(props: QuizQuestionProps & (
    { question: JuxtaQuestion | RetroQuestion }
)): ReactNode {
    switch (props.question.kind) {
        case 'retrostat':
            return <RetroQuizQuestion {...props} question={props.question} />
        case 'juxtastat':
            return <JuxtastatQuizQuestion {...props} question={props.question} />
        default:
            throw new Error('Invalid question kind')
    }
}

interface QuizQuestionProps {
    waiting: boolean
    history: QuizHistory[string]
    nested: boolean
    noHeader: boolean
    noFooter: boolean
    quiz: { kind: QuizKind, name: number | string }
    onSelect: (letter: 'A' | 'B') => void
    length: number
}

function QuizQuestion(props: QuizQuestionProps & {
    getQuestion: () => ReactNode
    getOption: (letter: 'a' | 'b') => string
    getDemo: (letter: 'a' | 'b') => ReactNode
}): ReactNode {
    let buttonA = 'quiz_clickable'
    let buttonB = 'quiz_clickable'
    if (props.waiting) {
        const choices = props.history.choices
        const pattern = props.history.correct_pattern
        const choice = choices[choices.length - 1]
        const correct = pattern[pattern.length - 1]
        const cssClass = correct ? ' quiz_correct' : ' quiz_incorrect'
        if (choice === 'A') {
            buttonA += cssClass
        }
        else {
            buttonB += cssClass
        }
    }

    const question = props.getQuestion()

    const buttonStyle: React.CSSProperties = {
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'column',
        padding: '0.5em',
        containerType: 'inline-size',
    }

    const rowStyle = { display: 'flex', justifyContent: 'center', width: '90%', margin: 'auto' }

    let quizTextCSS = useMobileLayout() ? 'quiztext_mobile' : 'quiztext'
    if (props.nested) {
        quizTextCSS += '_nested'
    }

    return (
        <div>
            {props.noHeader ? undefined : <Header quiz={props.quiz} />}
            <div className={`centered_text ${quizTextCSS}`}>
                {question}
            </div>
            <div className="gap"></div>
            <div style={rowStyle}>
                <div style={{ width: '50%', padding: '0.5em' }}>
                    <div {...withButtonRole(`Select ${props.getOption('a')}`, () => { props.onSelect('A') })} id="quiz-answer-button-a" className={buttonA} style={buttonStyle}>
                        <span style={{ margin: 'auto' }}>
                            <div className={`centered_text ${quizTextCSS}`}>
                                <div style={fitWidthStyle(props.getOption('a'))}>
                                    {props.getOption('a')}
                                </div>
                            </div>
                        </span>
                    </div>
                </div>
                <div style={{ width: '50%', padding: '0.5em' }}>
                    <div {...withButtonRole(`Select ${props.getOption('b')}`, () => { props.onSelect('B') })} id="quiz-answer-button-b" className={buttonB} style={buttonStyle}>
                        <span style={{ margin: 'auto' }}>
                            <div className={`centered_text ${quizTextCSS}`}>
                                <div style={fitWidthStyle(props.getOption('b'))}>
                                    {props.getOption('b')}
                                </div>
                            </div>
                        </span>
                    </div>
                </div>
            </div>
            <div style={rowStyle}>
                <div style={{ width: '50%', padding: '0.5em' }}>
                    {props.getDemo('a')}
                </div>
                <div style={{ width: '50%', padding: '0.5em' }}>
                    {props.getDemo('b')}
                </div>
            </div>
            {props.noFooter
                ? undefined
                : (
                        <>
                            {props.quiz.kind === 'infinite'
                                ? <JuxtastatLivesDisplay correctPattern={props.history.correct_pattern.map(x => x ? true : false)} />
                                : undefined}
                            <Footer history={props.history} length={props.length} />
                            <Help quizKind={props.quiz.kind} />
                        </>
                    )}
        </div>
    )
}

// Shrinks the text so its longest word fits the button, estimating word width from character count
function fitWidthStyle(text: string): React.CSSProperties {
    const longestWord = Math.max(...text.split(/[\s-]/).map(word => word.length))
    return { fontSize: `min(1em, calc(100cqi / ${longestWord * 0.5}))`, overflowWrap: 'anywhere' }
}

function RetroQuizQuestion(props: QuizQuestionProps & { question: RetroQuestion }): ReactNode {
    const getDemo = (key: 'a' | 'b'): ReactNode => {
        const keyUpper = aCorrect(props.question[key]) ? 'A' : 'B'
        return (
            <div style={{ zoom: 0.5 }}>
                <JuxtastatQuizQuestion
                    question={props.question[key]}
                    history={{ choices: [keyUpper], correct_pattern: [true] }}
                    length={5}
                    onSelect={() => undefined}
                    waiting={true}
                    quiz={{ kind: 'juxtastat', name: 'demo' }}
                    noHeader={true}
                    noFooter={true}
                    nested={isFirefox} // Firefox doesn't support zoom so we use special CSS for nested questions
                />
            </div>
        )
    }

    return (
        <QuizQuestion
            {...props}
            getQuestion={() => 'Which question was easier?'}
            getOption={letter => `Question ${letter.toUpperCase()}`}
            getDemo={getDemo}
        />
    )
}

function JuxtastatQuizQuestion(props: QuizQuestionProps & {
    question: JuxtaQuestion
}): ReactNode {
    const colors = useColors()
    return (
        <QuizQuestion
            {...props}
            getQuestion={() => renderQuestion(props.question.question)}
            getOption={letter => props.question[`longname_${letter}`]}
            getDemo={letter => (
                <QuizMap
                    longname={props.question[`longname_${letter}`]}
                    color={colors.hueColors.blue}
                    attribution={letter === 'b'}
                />
            )}
        />
    )
}

// Juxtastat asks `Which ${comparison}?${after}`, since some questions have a parenthetical after the "?"
export interface ParsedQuestion { comparison: string, after: string, tooltip: string | undefined }

export function parseQuestion(questionText: string): ParsedQuestion {
    const [question, tooltip] = questionText.split('!TOOLTIP ') as [string, string | undefined]
    if (!question.startsWith('!FULL Which ')) {
        return { comparison: `has a ${question}`, after: '', tooltip }
    }
    const full = question.slice('!FULL Which '.length)
    const end = full.indexOf('?')
    return { comparison: full.slice(0, end), after: full.slice(end + 1), tooltip }
}

export function renderQuestion(questionText: string): ReactNode {
    const { comparison, after, tooltip } = parseQuestion(questionText)
    return (
        <span>
            {`Which ${comparison}?${after}`}
            {tooltip !== undefined && <Tooltip content={tooltip} fontSize="20px" />}
        </span>
    )
}

// "has a higher X than", to be read between two regions
export function renderComparison({ comparison, after, tooltip }: ParsedQuestion): ReactNode {
    return (
        <span>
            {`${`${comparison}${after}`.trim()} than`}
            {tooltip !== undefined && <Tooltip content={tooltip} fontSize="smaller" />}
        </span>
    )
}

function Tooltip(props: { content: ReactNode, fontSize: string }): ReactNode {
    // create an image that looks like a little [?] text superscript that when you click on it
    // shows the tooltip
    const [show, setShow] = React.useState(false)
    return (
        <span>
            <sup>
                <div
                    style={{
                        cursor: 'pointer',
                        fontSize: 'smaller',
                        margin: '5px',
                        fontWeight: 'bold',
                        border: 'none',
                        display: 'unset',
                        height: 'unset',
                        padding: '0px 5px',
                    }}
                    className="quiz_clickable"
                    {...withButtonRole('Get more info about this question', () => { setShow(!show) })}
                >
                    {'ⓘ\ufe0e'}
                </div>
            </sup>
            {show
                ? (
                        <div style={{ fontSize: props.fontSize }}>
                            (
                            {props.content}
                            )
                        </div>
                    )
                : undefined}
        </span>
    )
}
