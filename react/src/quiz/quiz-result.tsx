import React, { CSSProperties, ReactNode, useContext, useEffect, useRef, useState } from 'react'

import { GenericShareButton } from '../components/GenericShareButton'
import { Icon } from '../components/Icon'
import { CheckboxSetting } from '../components/checkbox-setting'
import { AdjacentQuizButton, ArchiveButton, JuxtastatInfiniteButton, OtherQuizzesButtons } from '../components/quiz-panel'
import { QuantityTogether, usePartyColored } from '../components/unit-display'
import { LegacyStatName } from '../data/legacy_statistic_columns'
import { Navigator } from '../navigation/Navigator'
import { JuxtastatColors } from '../page_template/color-themes'
import { useColors } from '../page_template/colors'
import { Settings, useSetting } from '../page_template/settings'
import { getVector, VectorSettingsDictionary } from '../page_template/settings-vector'
import { allGroups, allYears, statParents, StatPath, StatName } from '../page_template/statistic-tree'
import { TestUtils } from '../utils/TestUtils'
import { withButtonRole } from '../utils/a11y'
import { mixWithBackground } from '../utils/color'
import { useMobileLayout } from '../utils/responsive'
import { unitForStatistic, unitTypeToStoredUnit } from '../utils/unit'
import { persistentClient } from '../utils/urbanstats-persistent-client'

import { AuthenticationStateMachine } from './AuthenticationStateMachine'
import { msRemaining, renderTimeRemaining } from './dates'
import { JuxtaQuestion, QuizDescriptor, QuizHistory, QuizQuestion, RetroQuestion, aCorrect, QuizFriends, nameOfQuizKind, QuizKind, QuizModel, QuizDescriptorWithTime } from './quiz'
import { ExportImport, Header, QuizAuthStatus, UserId } from './quiz-components'
import { QuizFriendsPanel } from './quiz-friends'
import { renderQuestion } from './quiz-question'
import { AudienceStatistics, computeUserStatisticsData, Medal, ordinalThis, ourPreviousResultToDisplayForFriends, ourResultToDisplayForFriends, QuizStatistics } from './quiz-statistics'
import { getCachedPerQuestionStats, getPerQuestionStats, PerQuestionStats, reportToServer } from './statistics'

export type CorrectPattern = (boolean | 0 | 1)[]

const maxPerLine = 10

const authNagEntries = 10

interface QuizResultProps {
    quizDescriptor: QuizDescriptor
    todayName?: string
    history: {
        // eslint-disable-next-line no-restricted-syntax -- Persistent data
        correct_pattern: CorrectPattern
        choices: ('A' | 'B')[]
    }
    wholeHistory: QuizHistory
    quiz: QuizQuestion[]
    isDone: (correctPattern: boolean[]) => boolean
}

export function QuizResult(props: QuizResultProps): ReactNode {
    const button = useRef<HTMLButtonElement>(null)
    const [stats, setStats] = useState<PerQuestionStats>((
        props.quizDescriptor.kind === 'custom' || props.quizDescriptor.kind === 'infinite'
            ? undefined
            : getCachedPerQuestionStats(props.quizDescriptor)
    ) ?? { total: 0, per_question: [0, 0, 0, 0, 0] })
    const quizFriends = QuizModel.shared.friends.use()

    const setQuizFriends = (qf: QuizFriends): void => {
        QuizModel.shared.friends.value = qf
    }

    useEffect(() => {
        // TODO stats for infinite quiz
        if (props.quizDescriptor.kind === 'custom') {
            return
        }
        TestUtils.shared.startLoading('reportToServer')
        void reportToServer(props.wholeHistory, props.quizDescriptor.kind, props.isDone)
            .finally(() => TestUtils.shared.finishLoading('reportToServer'))
        if (props.quizDescriptor.kind === 'infinite') {
            return
        }
        void getPerQuestionStats(props.quizDescriptor).then(setStats)
    }, [props.wholeHistory, props.quizDescriptor, props.isDone])

    const correctPattern = props.history.correct_pattern

    const authError = QuizModel.shared.authenticationError.use()

    const dismiss = QuizModel.shared.dismissAuthNag.use() !== null

    const authState = AuthenticationStateMachine.shared.useState()

    const nagSignIn = !dismiss && authState.state === 'signedOut' && Object.keys(props.wholeHistory).length >= authNagEntries

    const colors = useColors()

    const mobileLayout = useMobileLayout()

    return (
        <div>
            <Header quiz={props.quizDescriptor} />
            <div className="gap"></div>
            {authError
                ? (
                        <NotificationBanner>
                            <b>
                                Warning! Someone is possibly attempting to hijack your account.
                                Please contact us at security@urbanstats.org, and send your persistent ID.
                            </b>
                        </NotificationBanner>
                    )
                : undefined}
            {nagSignIn && !authError
                ? (
                        <NotificationBanner>
                            <div>
                                <QuizAuthStatus />
                            </div>
                            <div {...withButtonRole('Dismiss', () => QuizModel.shared.dismissAuthNag.value = Date.now())} title="Dismiss">
                                <Icon size="1em" color={colors.textMain} src="/close.png" />
                            </div>
                        </NotificationBanner>
                    )
                : undefined}
            <Summary correctPattern={correctPattern} quizKind={props.quizDescriptor.kind} />
            <div className="gap_small"></div>
            <ShareButton
                buttonRef={button}
                todayName={props.todayName}
                correctPattern={correctPattern}
                quizKind={props.quizDescriptor.kind}
                medal={props.quizDescriptor.kind === 'infinite' ? ordinalThis(props.quizDescriptor, props.wholeHistory) : undefined}
            />
            <div className="gap" />
            <div className="gap"></div>
            {stats.total > 30
                ? (
                        <div>
                            <AudienceStatistics total={stats.total} perQuestion={stats.per_question} />
                            <div className="gap"></div>
                            <div className="gap"></div>
                        </div>
                    )
                : undefined}
            {
                props.quizDescriptor.kind === 'custom' || props.quizDescriptor.kind === 'infinite' || props.quizDescriptor.archive
                    ? undefined
                    : <TimeToNextQuiz quiz={props.quizDescriptor} />
            }
            {
                props.quizDescriptor.kind === 'infinite'
                    ? <JuxtastatInfiniteButton />
                    : undefined
            }
            <div className="gap"></div>
            <QuizStatistics wholeHistory={props.wholeHistory} quiz={props.quizDescriptor} />
            <div className="gap"></div>
            <span className="serif quiz_summary">Details (spoilers, don&apos;t share!)</span>
            <div className="gap_small"></div>
            <div className="quiz_results" style={{ width: mobileLayout ? '100%' : '80%' }}>
                {props.quiz.map(
                    (quiz, index) => (
                        <QuizResultRow
                            question={quiz}
                            key={index}
                            choice={props.history.choices[index]}
                            correct={correctPattern[index]}
                        />
                    ),
                )}
            </div>
            <div className="gap_small"></div>
            {
                // TODO stats for infinite quiz
                props.quizDescriptor.kind === 'custom'
                    ? undefined
                    : (
                            <div style={{ margin: 'auto', width: '100%', maxWidth: '500px' }}>
                                <QuizFriendsPanel
                                    quizFriends={quizFriends}
                                    quizDescriptor={props.quizDescriptor}
                                    setQuizFriends={setQuizFriends}
                                    myResult={
                                        props.quizDescriptor.kind === 'infinite'
                                            ? ourResultToDisplayForFriends(props.quizDescriptor, props.wholeHistory)
                                            : { corrects: correctPattern }
                                    }
                                    myPreviousResult={
                                        props.quizDescriptor.kind === 'infinite'
                                            ? undefined
                                            : ourPreviousResultToDisplayForFriends(props.quizDescriptor, props.wholeHistory, props.isDone)
                                    }
                                    userStatistics={
                                        props.quizDescriptor.kind === 'infinite'
                                            ? undefined
                                            : computeUserStatisticsData(props.quizDescriptor, props.wholeHistory)
                                    }
                                />
                            </div>
                        )
            }
            <div className="gap_small"></div>
            <div className="centered_text serif">
                <UserId />
                <ExportImport />
            </div>
            {(props.quizDescriptor.kind === 'juxtastat' || props.quizDescriptor.kind === 'retrostat') && (
                <>
                    <div className="gap"></div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '1em' }}>
                        <AdjacentQuizButton quiz={props.quizDescriptor} offset={-1} label="Previous Quiz" />
                        <ArchiveButton quizName={props.quizDescriptor.name} />
                        <AdjacentQuizButton quiz={props.quizDescriptor} offset={1} label="Next Quiz" />
                    </div>
                </>
            )}
            <OtherQuizzesButtons />
        </div>
    )
}

function NotificationBanner(props: { children: ReactNode }): ReactNode {
    const colors = useColors()
    return (
        <>
            <div
                className="serif"
                style={{
                    backgroundColor: colors.slightlyDifferentBackgroundFocused, width: '75%', margin: 'auto',
                    fontSize: '1.5em',
                    padding: '0.5em',
                    textAlign: 'center',
                    borderRadius: '5px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-evenly',
                }}
            >
                {props.children}
            </div>
            <div className="gap" />
        </>
    )
}

interface ShareButtonProps {
    buttonRef: React.RefObject<HTMLButtonElement>
    todayName: string | undefined
    correctPattern: CorrectPattern
    quizKind: QuizKind
    medal?: Medal
}

function ShareButton(props: ShareButtonProps): ReactNode {
    const [compactRepr] = useSetting('juxtastatCompactEmoji')
    const asb = <ActualShareButton {...props} compactRepr={compactRepr} />
    if (props.correctPattern.length <= maxPerLine) {
        return asb
    }
    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
                <CheckboxSetting
                    name="Compact emoji representation"
                    settingKey="juxtastatCompactEmoji"
                    testId="juxtastatCompactEmoji"
                />
            </div>
            <div className="gap_small"></div>
            {asb}
        </div>
    )
}

function ActualShareButton({ buttonRef, todayName, correctPattern, quizKind, medal, compactRepr }: (ShareButtonProps & { compactRepr: boolean })): ReactNode {
    const juxtaColors = useColors().juxtastat
    const produceSummary = (): Promise<[string, string]> => worldeStyleSummary(juxtaColors, todayName, correctPattern, quizKind, medal, compactRepr)
    return <GenericShareButton buttonRef={buttonRef} produceSummary={produceSummary} />
}

function TimeToNextQuiz({ quiz }: { quiz: QuizDescriptorWithTime }): ReactNode {
    const colors = useColors()
    const [, setTime] = useState(0)
    useEffect(() => {
        const interval = setInterval(() => { setTime(time => time + 1) }, 1000)
        return () => { clearInterval(interval) }
    })

    const w = quiz.kind === 'juxtastat' ? '5em' : '6.5em'

    const timerStyle: CSSProperties = {
        width: w,
        margin: 0,
        backgroundColor: colors.hueColors.blue,
        textAlign: 'center',
        fontSize: '2em',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        padding: '0.25em 0.25em',
        borderRadius: '0.25em',
        border: 'none',
        color: colors.textOnHue,
    }

    const navigator = useContext(Navigator.Context)

    let contents: ReactNode

    if (msRemaining(quiz) < 0 && navigator.currentDescriptor.kind === 'quiz' && navigator.currentDescriptor.mode !== 'archive') {
        contents = (
            <a
                {...navigator.link({
                    kind: 'quiz',
                    mode: quiz.kind === 'retrostat' ? 'retro' : undefined,
                    date: navigator.currentDescriptor.date !== undefined ? navigator.currentDescriptor.date + 1 : undefined,
                }, { scroll: { kind: 'position', top: 0 } })}
                style={{ textDecoration: 'none' }}
            >
                <div
                    className="serif"
                    style={{
                        ...timerStyle,
                        width: undefined,
                        padding: '0.25em 1em',
                    }}
                >
                    Next Quiz
                </div>
            </a>
        )
    }
    else {
        contents = (
            <>
                <div className="serif quiz_summary" style={{ margin: 'auto 0' }}>Next quiz in </div>
                <div
                    className="serif"
                    style={timerStyle}
                >
                    <span>{renderTimeRemaining(quiz)}</span>
                </div>
            </>
        )
    }

    return (
        <div
            style={{ margin: 'auto' }}
            id="quiz-timer"
        >
            <div style={{
                display: 'flex',
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'flex-center',
                flexWrap: 'wrap',
                gap: '1em',
            }}
            >
                {contents}
            </div>
        </div>
    )
}

function juxtaSummary(correctPattern: CorrectPattern): [string, string] {
    let show = 'error'
    const total = correctPattern.length
    const correct = correctPattern.reduce((partialSum: number, a) => partialSum + (a ? 1 : 0), 0)
    const incorrect = total - correct

    if (correct === 0) {
        show = 'Impressively Bad Job! 🤷'
    }
    else if (incorrect === 0) {
        show = 'Perfect! 🔥'
    }
    else if (correct === 1) {
        show = 'No! No!! 😠'
    }
    else if (incorrect === 1) {
        show = 'Excellent! 😊'
    }
    else if (incorrect === 2) {
        show = 'Good! 🙃'
    }
    else {
        show = 'Better luck next time! 🫤'
    }
    return [show, `${correct}/${total}`]
}

function infiniteSummary(correctPattern: CorrectPattern): [string, string] {
    const correct = correctPattern.reduce((partialSum: number, a) => partialSum + (a ? 1 : 0), 0)
    const pattern = `${correct}/∞`
    if (correct < 10) {
        return ['You can do better! 🤷', pattern]
    }
    if (correct < 20) {
        return ['Not bad! 🫤', pattern]
    }
    if (correct < 30) {
        return ['Good job! 🙃', pattern]
    }
    if (correct < 40) {
        return ['Great! 😊', pattern]
    }
    return ['Amazing! 🔥', pattern]
}

function summaryTexts(correctPattern: CorrectPattern, quizKind: QuizKind): [string, string] {
    switch (quizKind) {
        case 'juxtastat':
        case 'retrostat':
        case 'custom':
            return juxtaSummary(correctPattern)
        case 'infinite':
            return infiniteSummary(correctPattern)
    }
}

function Summary(props: { correctPattern: CorrectPattern, quizKind: QuizKind }): ReactNode {
    const [compactRepr] = useSetting('juxtastatCompactEmoji')
    const juxtaColors = useColors().juxtastat
    const [prefix, summaryText] = summaryTexts(props.correctPattern, props.quizKind)
    const show = `${prefix} ${summaryText}`
    return (
        <div>
            <span className="serif quiz_summary" id="quiz-result-summary-words">{show}</span>
            <div id="quiz-result-summary-emoji">
                {
                    redAndGreenSquares(juxtaColors, props.correctPattern, compactRepr).map((line, index) => (
                        <div className="serif quiz_summary" key={index}>{line}</div>
                    ))
                }
            </div>
        </div>
    )
}

function renderMedalAsString(medal: Medal): string {
    return ['🥇 Personal Best!', '🥈 Personal 2nd Best!', '🥉 Personal 3rd Best!'][medal - 1]
}

async function worldeStyleSummary(juxtaColors: JuxtastatColors, todayName: string | undefined, correctPattern: CorrectPattern, quizKind: QuizKind, medal: Medal | undefined, compactRepr: boolean): Promise<[string, string]> {
    // wordle-style summary
    const [, summaryText] = summaryTexts(correctPattern, quizKind)
    let text = nameOfQuizKind(quizKind)
    if (todayName !== undefined) {
        text += ` ${todayName}`
    }
    text += ` ${summaryText}`

    text += '\n'
    text += '\n'

    text += redAndGreenSquares(juxtaColors, correctPattern, compactRepr).join('\n')

    if (medal !== undefined) {
        text += '\n'
        text += '\n'
        text += renderMedalAsString(medal)
    }

    text += '\n'

    // eslint-disable-next-line no-restricted-syntax -- Sharing
    const hash = window.location.hash
    let url = `https://juxtastat.org${hash === '' ? '' : `/${hash}`}`
    if (hash.length > 40) {
        // current url is too long, shorten it. get the current url without the origin or slash
        // eslint-disable-next-line no-restricted-syntax -- Sharing
        const thisURL = window.location.href.substring(window.location.origin.length + 1)
        const { data } = await persistentClient.POST('/shorten', {
            body: { full_text: thisURL },
        })
        if (data === undefined) {
            throw new Error('Error while shortening')
        }
        url = `https://s.urbanstats.org/s?c=${data.shortened}`
    }
    return [text, url]
}

function QuizResultRow(props: QuizResultRowProps & { question: QuizQuestion }): ReactNode {
    switch (props.question.kind) {
        case 'juxtastat':
            return <JuxtastatQuizResultRow {...props} question={props.question} />
        case 'retrostat':
            return <RetrostatQuizResultRow {...props} question={props.question} />
    }
}

interface QuizResultRowProps {
    question: QuizQuestion
    choice: 'A' | 'B'
    correct: boolean | 0 | 1
}

interface GenericQuizResultRowProps extends QuizResultRowProps {
    getLabel: () => ReactNode
    getOption: (letter: 'a' | 'b') => ReactNode
    getStat: (letter: 'a' | 'b') => ReactNode
}

function GenericQuizResultRow(props: GenericQuizResultRowProps): ReactNode {
    const colors = useColors()
    const juxtaColors = colors.juxtastat
    const comparison = aCorrect(props.question) ? '>' : '<'
    const result = props.correct ? juxtaColors.correct : juxtaColors.incorrect
    const rowStyle = { backgroundColor: mixWithBackground(result, 0.88, colors.background) }
    const chosenStyle = { backgroundColor: mixWithBackground(result, 0.55, colors.background) }

    return (
        <>
            {props.getLabel()}
            <div className="serif quiz_result_cell quiz_result_name_left" style={props.choice === 'A' ? chosenStyle : rowStyle}>
                <div>{props.getOption('a')}</div>
            </div>
            <div className="serif quiz_result_cell quiz_result_value_left" style={rowStyle}>
                <div>{props.getStat('a')}</div>
            </div>
            <div className="serif quiz_result_cell quiz_result_symbol quiz_result_comparison_symbol" style={rowStyle}>
                <div>{comparison}</div>
            </div>
            <div className="serif quiz_result_cell quiz_result_value_right" style={rowStyle}>
                <div>{props.getStat('b')}</div>
            </div>
            <div className="serif quiz_result_cell quiz_result_name_right" style={props.choice === 'B' ? chosenStyle : rowStyle}>
                <div>{props.getOption('b')}</div>
            </div>
        </>
    )
}

function Value({ stat, statColumn, onTint }: { stat: number, statColumn: StatName | LegacyStatName | '%', onTint: boolean }): ReactNode {
    return (
        <span>
            <QuantityTogether value={stat} stored={unitTypeToStoredUnit(statColumn === '%' ? 'percentage' : unitForStatistic(statColumn))} partyColored={usePartyColored(onTint)} />
        </span>
    )
}

function JuxtastatQuizResultRow(props: QuizResultRowProps & { question: JuxtaQuestion }): ReactNode {
    return (
        <ComparisonLink question={props.question}>
            <GenericQuizResultRow
                {...props}
                getLabel={() => (
                    <span className="serif quiz_results_question">
                        {props.question.stat_column}
                    </span>
                )}
                getOption={letter => props.question[`longname_${letter}`]}
                getStat={stat => <Value stat={props.question[`stat_${stat}`]} statColumn={props.question.stat_column} onTint={false} />}
            />
        </ComparisonLink>
    )
}

function RetrostatQuizResultRow(props: QuizResultRowProps & { question: RetroQuestion }): ReactNode {
    return (
        <GenericQuizResultRow
            {...props}
            getLabel={() => (
                <span className="serif quiz_results_question">
                    Juxtastat Users Who Got This Question Right %
                </span>
            )}
            getOption={(letter) => {
                const style = letter === 'a' ? { marginLeft: '20%' } : { marginRight: '20%' }
                const q = props.question[letter]
                const chosen = props.choice.toLowerCase() === letter
                return (
                    <ComparisonLink question={q}>
                        <div style={{ zoom: 0.5 }}>
                            <div>{renderQuestion(q.question)}</div>
                            <div style={style}>
                                <div>
                                    {q.longname_a}
                                    {' '}
                                    <Value stat={q.stat_a} statColumn={q.stat_column} onTint={chosen} />
                                </div>
                                <div>
                                    {q.longname_b}
                                    {' '}
                                    <Value stat={q.stat_b} statColumn={q.stat_column} onTint={chosen} />
                                </div>
                            </div>
                        </div>
                    </ComparisonLink>
                )
            }}
            getStat={stat => <Value stat={props.question[`${stat}_ease`]} statColumn="%" onTint={false} />}
        />
    )
}

function ComparisonLink({ question, children }: { question: JuxtaQuestion, children: ReactNode }): ReactNode {
    const navContext = useContext(Navigator.Context)
    const settings = useContext(Settings.Context)
    const colors = useColors()
    return (
        <a
            {...navContext.link({
                kind: 'comparison',
                longnames: [question.longname_a, question.longname_b],
                s: getVector(settings, settingsOverrides(question.stat_path)),
            }, { scroll: { kind: 'position', top: 0 } })}
            style={{ textDecoration: 'none', color: colors.textMain }}
        >
            {children}

        </a>
    )
}

function settingsOverrides(questionStatPath?: StatPath): Partial<VectorSettingsDictionary> | undefined {
    if (questionStatPath === undefined) {
        // Old question, doesnt' have stat path
        return undefined
    }
    const parents = statParents.get(questionStatPath)
    if (parents === undefined) {
        // Unknown stat path, possible one that has been removed
        return undefined
    }
    const categoryId = parents.group.parent.id
    const year = parents.year

    return Object.fromEntries([
        ...allGroups.map(group => [`show_stat_group_${group.id}`, group.parent.id === categoryId] as const),
        ...(year !== null ? allYears.map(y => [`show_stat_year_${y}`, y === year] as const) : []),
    ])
}

function emojiForCount(count: number): string[] {
    if (count >= 10) {
        return [...emojiForCount(Math.floor(count / 10)), ...emojiForCount(count % 10)]
    }
    switch (count) {
        case 0:
            return ['0️⃣']
        case 1:
            return ['1️⃣']
        case 2:
            return ['2️⃣']
        case 3:
            return ['3️⃣']
        case 4:
            return ['4️⃣']
        case 5:
            return ['5️⃣']
        case 6:
            return ['6️⃣']
        case 7:
            return ['7️⃣']
        case 8:
            return ['8️⃣']
        case 9:
            return ['9️⃣']
    }
    throw new Error(`unexpected count ${count}`)
}

function toCompactRepresentation(correctPattern: CorrectPattern, correct: string, incorrect: string): string[] {
    // RRGGG -> R<emoji 2>G<emoji 3>
    const result: string[][] = [[]]
    let currentSymbol: boolean | undefined = undefined
    let currentCount = 0

    const add = (symbol: boolean | undefined, count: number): void => {
        if (symbol === undefined) {
            return
        }
        const last = result[result.length - 1]
        last.push(symbol ? correct : incorrect)
        if (count > 1) {
            last.push(...emojiForCount(count))
        }
        if (last.length >= maxPerLine) {
            result.push([])
        }
    }

    for (const x of correctPattern.map(t => t ? true : false)) {
        if (x === currentSymbol) {
            currentCount += 1
        }
        else {
            add(currentSymbol, currentCount)
            currentSymbol = x
            currentCount = 1
        }
    }
    add(currentSymbol, currentCount)
    return result.map(line => line.join(''))
}

function redAndGreenSquares(juxtaColors: JuxtastatColors, correctPattern: CorrectPattern, compactRepr: boolean): string[] {
    if (compactRepr && correctPattern.length > maxPerLine) {
        return toCompactRepresentation(correctPattern, juxtaColors.correctEmoji, juxtaColors.incorrectEmoji)
    }
    if (correctPattern.length > maxPerLine) {
        const lines = []
        for (let i = 0; i < correctPattern.length; i += maxPerLine) {
            lines.push(redAndGreenSquares(juxtaColors, correctPattern.slice(i, i + maxPerLine), compactRepr)[0])
        }
        return lines
    }
    return [
        correctPattern.map(function (x) {
            // red square emoji for wrong, green for right
            return x ? juxtaColors.correctEmoji : juxtaColors.incorrectEmoji
        }).join(''),
    ]
}
