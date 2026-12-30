import '@fontsource/inconsolata/500.css'

import React, { CSSProperties, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Colors } from '../page_template/color-themes'
import { useColors } from '../page_template/colors'
import { LongFormDocumentation, linkContext } from '../uss-documentation'
import { TestUtils } from '../utils/TestUtils'
import { totalOffset } from '../utils/layout'

import { createAutocompleteMenu, createDocumentationPopover, getAutocompleteOptions } from './autocomplete'
import { renderCode, getRange, nodeContent, Range, rangesEqual, isSelectionBackward, setRange, EditorResult, longMessage, Script, makeScript, createPlaceholder } from './editor-utils'
import { AnnotatedToken } from './lexer'
import { LocInfo } from './location'
import { renderValue, TypeEnvironment, USSDocumentedType } from './types-values'
import { AssignmentsResult } from './workerManager'

interface AutocompleteState {
    kind: 'autocomplete'
    location: LocInfo
    options: string[]
    element: HTMLElement
    apply: (optionIdx: number) => void
}

interface InspectState {
    kind: 'inspect'
    location: LocInfo
    name: string
    documentation: USSDocumentedType | undefined
    element: HTMLElement
}

type PopoverState = AutocompleteState | InspectState | undefined

export function Editor(
    { uss, setUss, typeEnvironment, results, placeholder, selection, setSelection, eRef, assignments, children }: {
        uss: string
        setUss: (newScript: string) => void
        typeEnvironment: TypeEnvironment
        results: EditorResult[]
        placeholder?: string
        selection: Range | null
        setSelection: (newRange: Range | null) => void
        eRef?: React.MutableRefObject<HTMLPreElement | null>
        assignments: AssignmentsResult
        children?: ReactNode
    },
): ReactNode {
    const setSelectionRef = useRef(setSelection)
    setSelectionRef.current = setSelection

    // The last selection that was reported to the parent or applied from it. A `selection` prop that isn't this one came from elsewhere, e.g. undo.
    const syncedSelectionRef = useRef<Range | null>(null)

    const reportSelection = useCallback((newRange: Range | null) => {
        syncedSelectionRef.current = newRange
        setSelectionRef.current(newRange)
    }, [])

    const script = useMemo(() => makeScript(uss), [uss])

    const colors = useColors()

    const editorRef = useRef<HTMLPreElement | null>(null)

    const [popoverState, setPopoverState] = useState<PopoverState>(undefined)
    const [autocompleteSelectionIdx, setAutocompleteSelectionIdx] = useState(0)

    const spanTokenMapRef = useRef<Map<Element, AnnotatedToken>>(new Map())

    // The popover that's in the DOM
    const popoverElementRef = useRef<HTMLElement | undefined>(undefined)

    // The browser's selection, which can be newer than `selection` because `selectionchange` arrives late
    const getCurrentRange = useCallback((): Range | null => {
        // Clicking inside the popover moves the selection into it. Reacting to that would blur the editor,
        // which tears the popover down before the click lands.
        const anchorNode = window.getSelection()?.anchorNode
        if (anchorNode !== undefined && anchorNode !== null && popoverElementRef.current?.contains(anchorNode) === true) {
            return syncedSelectionRef.current
        }
        return getRange(editorRef.current!)
    }, [])

    const renderScript = useCallback((newScript: Script) => {
        spanTokenMapRef.current.clear()

        const fragment = renderCode(
            newScript, colors, results.filter(r => r.kind !== 'success'),
            (token, content) => {
                if (popoverState?.location.end.charIdx === token.location.end.charIdx && token.token.type === 'identifier') {
                    if (popoverState.kind === 'inspect') {
                        // put the text node in a span that has a background so we hightlight the token we're popovering
                        const text = content[0]
                        const span = document.createElement('span')
                        span.appendChild(text)
                        span.style.backgroundColor = colors.slightlyDifferentBackgroundFocused
                        content[0] = span
                    }

                    content.push(popoverState.element)
                }
                if (placeholder !== undefined && newScript.tokens.every(t => t.token.type === 'operator' && t.token.value === 'EOL') && token.location.end.charIdx === 0) {
                    content.push(createPlaceholder(colors, placeholder))
                }
            },
            (token, span) => {
                spanTokenMapRef.current.set(span, token)
            },
        )

        const editor = editorRef.current!
        editor.replaceChildren(...fragment)
        popoverElementRef.current = popoverState?.element
        // Usually you want to set the selection after this, since it has been reset
    }, [colors, results, popoverState, placeholder])

    const lastRenderScript = useRef<typeof renderScript>(renderScript)
    const lastScript = useRef<Script | undefined>(undefined)

    // A layout effect runs in the same task as its render. Anything typed in between would be overwritten.
    useLayoutEffect(() => {
        const editor = editorRef.current!

        // Read before rerendering, which resets the browser's selection
        const keepSelection = selection === syncedSelectionRef.current
        const newRange = keepSelection ? getCurrentRange() : selection
        const backward = keepSelection && isSelectionBackward()

        // Rerendering when just a selection change happens causes the selection interaction to be interrupted
        if (script !== lastScript.current || renderScript !== lastRenderScript.current) {
            renderScript(script)
        }
        setRange(editor, newRange, backward)

        syncedSelectionRef.current = selection
        lastRenderScript.current = renderScript
        lastScript.current = script
    }, [renderScript, script, selection, getCurrentRange])

    const editScript = useCallback((newUss: string, newRange: Range) => {
        const newScript = makeScript(newUss)
        renderScript(newScript)
        setRange(editorRef.current!, newRange, false)
        setUss(newScript.uss)
        reportSelection(newRange)
        setPopoverState(undefined)
    }, [renderScript, setUss, reportSelection])

    useEffect(() => {
        const listener = (): void => {
            // These events are often spurious

            const range = getCurrentRange()
            reportSelection(range)
            // Cancel autocomplete if the selection is no longer at the end
            setPopoverState(s => s?.kind === 'autocomplete' && (s.location.end.charIdx !== range?.start || s.location.end.charIdx !== range.end) ? undefined : s)
        }
        document.addEventListener('selectionchange', listener)
        return () => {
            document.removeEventListener('selectionchange', listener)
        }
    }, [getCurrentRange, reportSelection]) // These never change. Rebinding can cause problems with multiple editors as they stop listening when one editor changes selection

    // An edit or undo can come before `selectionchange`, and the undo stack needs the selection from before that
    const reportCurrentRange = useCallback(() => {
        const currentRange = getCurrentRange()
        if (!rangesEqual(currentRange, syncedSelectionRef.current)) {
            reportSelection(currentRange)
        }
    }, [getCurrentRange, reportSelection])

    useEffect(() => {
        const editor = editorRef.current!
        // Not every edit has a key press, e.g. the emoji picker and dictation
        editor.addEventListener('beforeinput', reportCurrentRange)
        return () => { editor.removeEventListener('beforeinput', reportCurrentRange) }
    }, [reportCurrentRange])

    useEffect(() => {
        const editor = editorRef.current!
        const listener = (): void => {
            const range = getRange(editor)
            const newScript = makeScript(nodeContent(editor))
            const token = range !== null && range.start === range.end
                ? newScript.tokens.find(t => t.token.type === 'identifier' && t.location.end.charIdx === range.start)
                : undefined
            if (token !== undefined) {
                const tokenValue = token.token.value as string
                const options = getAutocompleteOptions(typeEnvironment, newScript.tokens, tokenValue)
                if (options.length === 0) {
                    setPopoverState(undefined)
                }
                else {
                    setPopoverState({
                        kind: 'autocomplete',
                        location: token.location,
                        options,
                        element: createAutocompleteMenu(colors),
                        apply(optionIdx) {
                            const option = options[optionIdx]
                            const delta = option.length - tokenValue.length
                            const editedUss = newScript.uss.slice(0, token.location.start.charIdx) + option + newScript.uss.slice(token.location.end.charIdx)
                            const editedRange = { start: token.location.end.charIdx + delta, end: token.location.end.charIdx + delta }
                            editScript(editedUss, editedRange)
                        },
                    })
                    setAutocompleteSelectionIdx(0)
                }
            }
            else {
                setPopoverState(undefined)
            }
            setUss(newScript.uss)
            reportSelection(range)
        }
        editor.addEventListener('input', listener)
        return () => { editor.removeEventListener('input', listener) }
    }, [typeEnvironment, colors, editScript, setUss, reportSelection])

    useEffect(() => {
        const editor = editorRef.current!
        const listener = (e: KeyboardEvent): void => {
            reportCurrentRange()

            if (popoverState?.kind === 'autocomplete') {
                switch (e.key) {
                    case 'Enter':
                    case 'Tab':
                        e.preventDefault()
                        popoverState.apply(autocompleteSelectionIdx)
                        return
                    case 'Escape':
                        e.preventDefault()
                        setPopoverState(undefined)
                        return
                    case 'ArrowDown':
                        e.preventDefault()
                        setAutocompleteSelectionIdx(i => i + 1 >= popoverState.options.length ? 0 : i + 1)
                        return
                    case 'ArrowUp':
                        e.preventDefault()
                        setAutocompleteSelectionIdx(i => i - 1 < 0 ? popoverState.options.length - 1 : i - 1)
                        return
                }
            }

            const range = getRange(editor)

            /**
             * Reimplementing many editing operations involving newlines is the easiest way to get consistent operation across browsers.
             */

            if (e.key === 'Enter' && range !== null) {
                // Lots of browsers can't figure this out on their own, so let's just do it for them
                e.preventDefault()
                editScript(
                    `${script.uss.slice(0, range.start)}\n${script.uss.slice(range.end)}`,
                    { start: range.start + 1, end: range.start + 1 },
                )
                return
            }

            if (e.key === 'Tab' && range !== null) {
                e.preventDefault()
                editScript(
                    `${script.uss.slice(0, range.start)}    ${script.uss.slice(range.end)}`,
                    { start: range.start + 4, end: range.start + 4 },
                )
                return
            }

            if (e.key === 'Backspace' && range !== null) {
                // Special case for getting rid of tabs
                if (range.start === range.end && range.start >= 4 && script.uss.slice(range.start - 4, range.start) === '    ') {
                    e.preventDefault()
                    editScript(
                        `${script.uss.slice(0, range.start - 4)}${script.uss.slice(range.start)}`,
                        { start: range.start - 4, end: range.start - 4 },
                    )
                    return
                }

                // Newline cases, browsers have trouble with newlines
                // Filter to only operations with newlines so we don't have to implement special functionality like control + backspace
                if (range.start !== range.end && script.uss.slice(range.start, range.end).includes('\n')) {
                    // selection case
                    e.preventDefault()
                    editScript(
                        `${script.uss.slice(0, range.start)}${script.uss.slice(range.end)}`,
                        { start: range.start, end: range.start },
                    )
                    return
                }
                if (range.start === range.end && range.start > 0 && script.uss.charAt(range.start - 1) === '\n') {
                    // no selection case
                    e.preventDefault()
                    editScript(
                        `${script.uss.slice(0, range.start - 1)}${script.uss.slice(range.end)}`,
                        { start: range.start - 1, end: range.start - 1 },
                    )
                    return
                }
            }

            // Filter to only operations with newlines (which browsers have trouble with) so we don't have to implement special functionality like control + delete
            if (e.key === 'Delete' && range !== null) {
                if (range.start !== range.end && script.uss.slice(range.start, range.end).includes('\n')) {
                    // selection case
                    e.preventDefault()
                    editScript(
                        `${script.uss.slice(0, range.start)}${script.uss.slice(range.end)}`,
                        { start: range.start, end: range.start },
                    )
                    return
                }
                // length - 1 since we shouldn't try to delete the trailing newline
                if (range.start === range.end && range.end < script.uss.length - 1 && script.uss.charAt(range.start) === '\n') {
                    // no selection case
                    e.preventDefault()
                    editScript(
                        `${script.uss.slice(0, range.start)}${script.uss.slice(range.end + 1)}`,
                        { start: range.start, end: range.start },
                    )
                    return
                }
            }
        }
        editor.addEventListener('keydown', listener)
        return () => { editor.removeEventListener('keydown', listener) }
    }, [script, renderScript, popoverState, autocompleteSelectionIdx, editScript, reportCurrentRange])

    useEffect(() => {
        const editor = editorRef.current!
        const listener = (e: FocusEvent): void => {
            // Some browsers focus links on mousedown; tearing down here would lose the click
            if (e.relatedTarget instanceof Node && popoverElementRef.current?.contains(e.relatedTarget) === true) {
                return
            }
            setPopoverState(undefined)
            // `selectionchange` waits for a frame, and another control can push to the undo stack before that
            reportSelection(null)
        }
        editor.addEventListener('blur', listener)
        return () => { editor.removeEventListener('blur', listener) }
    }, [reportSelection])

    const [hover, setHover] = useState<{ token: AnnotatedToken, elemOffset: number, opts: Omit<InspectState, 'kind' | 'element'> } | undefined>(undefined)

    useEffect(() => {
        const listener = (event: MouseEvent): void => {
            for (const elem of document.elementsFromPoint(event.clientX, event.clientY)) {
                const token = spanTokenMapRef.current.get(elem)
                if (token?.token.type === 'identifier') {
                    const name = token.token.value
                    const documentation = typeEnvironment.get(name)
                    if (documentation !== undefined || assignments.variables!.has(name)) {
                        // Keep the same object while we're on the same token, so we don't restart the delay
                        const next = { token, elemOffset: totalOffset(elem).left, opts: { location: token.location, name, documentation } }
                        setHover(prev => prev?.token === token ? prev : next)
                        return
                    }
                }
                if (popoverState?.kind === 'inspect' && popoverState.element === elem) {
                    setHover(undefined)
                    return
                }
            }
            setHover(undefined)
            if (popoverState?.kind === 'inspect') {
                setPopoverState(undefined)
            }
        }
        document.addEventListener('mousemove', listener)
        return () => { document.removeEventListener('mousemove', listener) }
    }, [typeEnvironment, popoverState, assignments])

    useEffect(() => {
        if (hover === undefined) {
            return
        }
        const timeout = setTimeout(() => {
            setPopoverState({
                kind: 'inspect',
                ...hover.opts,
                element: createDocumentationPopover(colors, editorRef.current!, hover.elemOffset),
            })
        }, 500)
        return () => { clearTimeout(timeout) }
    }, [hover, colors])

    const borderColor = useResultsColor(colorKey(results))

    const inspectedValue = popoverState?.kind === 'inspect' ? assignments.variables!.get(popoverState.name) : undefined

    return (
        <div style={{ marginTop: '0.25em' }}>
            <div style={{ position: 'relative' }}>
                <pre
                    id="test-editor-body"
                    style={{
                        ...codeStyle(colors),
                        caretColor: TestUtils.shared.isTesting ? 'transparent' : colors.textMain,
                        border: `1px solid ${borderColor}`,
                        borderRadius: results.length > 0 ? '5px 5px 0 0' : '5px',
                    }}
                    ref={(e) => {
                        editorRef.current = e
                        if (eRef !== undefined) {
                            eRef.current = e
                        }
                    }}
                    contentEditable="plaintext-only"
                    spellCheck="false"
                />
                {children}
            </div>
            <DisplayResults results={results} editor={true} />
            {popoverState === undefined
                ? null
                : createPortal(
                    popoverState.kind === 'autocomplete'
                        ? (
                                <Autocomplete
                                    state={popoverState}
                                    selectionIdx={autocompleteSelectionIdx}
                                    setSelectionIdx={setAutocompleteSelectionIdx}
                                    apply={(i) => { popoverState.apply(i) }}
                                />
                            )
                        : (
                                <>
                                    {popoverState.documentation && (
                                        <div style={{ padding: '0 1.33em',
                                        }}
                                        >
                                            <linkContext.Provider value="link">
                                                <LongFormDocumentation name={popoverState.name} value={popoverState.documentation} />
                                            </linkContext.Provider>
                                        </div>
                                    )}
                                    {inspectedValue && (
                                        <pre style={{ ...codeStyle(colors) }}>
                                            {renderValue(inspectedValue)}
                                        </pre>
                                    )}
                                </>
                            ),
                    popoverState.element,
                )}
        </div>
    )
}

function codeStyle(colors: Colors): CSSProperties {
    return {
        whiteSpace: 'pre-wrap',
        fontFamily: 'Inconsolata, monospace',
        fontWeight: 500,
        lineHeight: '175%',
        margin: 0,
        padding: '1em',
        backgroundColor: colors.background,
    }
}

function colorKey(results: EditorResult[]): 'r' | 'o' | 'g' | 's' {
    switch (true) {
        case results.some(r => r.kind === 'error'):
            return 'r'
        case results.some(r => r.kind === 'warning'):
            return 'o'
        case results.some(r => r.kind === 'success'):
            return 'g'
        default:
            return 's'
    }
}

function useResultsColor(cKey: 'r' | 'o' | 'g' | 's'): string {
    const colors = useColors()
    switch (cKey) {
        case 'r':
            return colors.hueColors.red
        case 'o':
            return colors.hueColors.orange
        case 'g':
            return colors.hueColors.green
        case 's':
            return colors.borderShadow
    }
}

export function DisplayResults(props: { results: EditorResult[], editor: boolean }): ReactNode | undefined {
    const colors = useColors()
    const cKey = colorKey(props.results)
    const color = useResultsColor(cKey)
    if (props.results.length === 0) {
        return undefined
    }
    const border = `2px solid ${color}`
    const style = {
        ...codeStyle(colors),
        borderRadius: props.editor ? '0 0 5px 5px' : '5px',
        backgroundColor: colors.slightlyDifferentBackground,
        color: colors.textMain,
        borderTop: props.editor ? 'none' : border,
        borderRight: border,
        borderBottom: border,
        borderLeft: border,
        marginTop: props.editor ? '0' : '0.25em',
    }
    return (
        <div id="test-editor-result" className={`color-${cKey}`}>
            <pre style={style}>
                {props.results.map((error, _, errors) => `${errors.length > 1 ? '- ' : ''}${longMessage(error, props.editor)}`).join('\n')}
            </pre>
        </div>
    )
}

function Autocomplete(props: { state: Exclude<AutocompleteState, undefined>, selectionIdx: number, setSelectionIdx: (idx: number) => void, apply: (idx: number) => void }): ReactNode {
    return props.state.options.map((option, index) => (
        <AutocompleteOption
            key={option}
            option={option}
            index={index}
            selected={index === props.selectionIdx}
            apply={() => { props.apply(index) }}
        />
    ))
}

function AutocompleteOption(props: { option: string, index: number, selected: boolean, apply: () => void }): ReactNode {
    const colors = useColors()
    const [hovering, setHovering] = useState(false)
    const style: CSSProperties = {
        cursor: 'pointer',
        backgroundColor: (props.selected || hovering
            ? colors.slightlyDifferentBackgroundFocused
            : props.index % 2 === 0 ? colors.background : colors.slightlyDifferentBackground),
        padding: '0 0.5em',
    }

    const optionRef = useRef<HTMLDivElement>(null)

    // A layout effect so that it runs before the editor attaches a new menu, which would otherwise open scrolled to its last option
    useLayoutEffect(() => {
        optionRef.current?.scrollIntoView({ block: 'nearest' })
    }, [props.selected])

    return (
        <div
            ref={optionRef}
            style={style}
            onMouseEnter={() => { setHovering(true) }}
            onMouseLeave={() => { setHovering(false) }}
            onClick={props.apply}
        >
            {props.option}
        </div>
    )
}
