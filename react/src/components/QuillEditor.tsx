import katex from 'katex'
import { Scope } from 'parchment'
import Quill, { Delta, EmitterSource, Range } from 'quill'
import React, { CSSProperties, ReactNode, useLayoutEffect, useRef } from 'react'

import 'katex/dist/katex.css'
import 'quill/dist/quill.snow.css'
import { colorThemes } from '../page_template/color-themes'
import { doRender, hexToColor } from '../urban-stats-script/constants/color-utils'
import { RichTextSegment } from '../urban-stats-script/constants/rich-text'
import { RemoveOptionals } from '../utils/types'

// Needed for formula module
(window as { katex: unknown }).katex = katex

export const defaultAttributes: Omit<RemoveOptionals<RichTextSegment>['attributes'], 'alt'> = {
    size: 16,
    font: 'Jost',
    color: hexToColor(colorThemes('Light Mode', false).textMain),
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    list: '',
    indent: 0,
    align: '',
}

const defaultStyle = `font-family: ${defaultAttributes.font};
    font-size: ${defaultAttributes.size}px;
    color: ${doRender(defaultAttributes.color)};`

function DefaultStyle(): ReactNode {
    return (
        <style>
            {`
.ql-editor {
    ${defaultStyle}
}
.ql-container.ql-snow { border: none; }
.ql-toolbar.ql-snow { border: none; }
.ql-editor li[data-list=bullet] > .ql-ui:before {
    content: '●';
}
`}
        </style>
    )
}

export interface QuillEditorProps {
    editable: boolean
    content: Delta
    selection: Range | null
    onTextChange: (delta: Delta) => void
    onSelectionChange: (range: Range | null) => void
    containerStyle?: CSSProperties
    quillRef: React.MutableRefObject<Quill | undefined>
}

export function QuillEditor({ editable, content, selection, onTextChange, onSelectionChange, containerStyle, quillRef }: QuillEditorProps): ReactNode {
    const containerRef = useRef<HTMLDivElement>(null)
    const onTextChangeRef = useRef(onTextChange)
    const onSelectionChangeRef = useRef(onSelectionChange)
    // onSelectionChange calls are deferred, so the `selection` prop can lag Quill's caret. It goes into Quill only when it differs from what was last reported or set.
    // The effects below are layout effects so that no keystroke or report can come between a render and its effects.
    const syncedSelectionRef = useRef<Range | null>(null)
    const applyingContentRef = useRef(false)

    useLayoutEffect(() => {
        onTextChangeRef.current = onTextChange
        onSelectionChangeRef.current = onSelectionChange
    })

    useLayoutEffect(() => {
        const container = containerRef.current!
        const editorContainer = container.appendChild(
            container.ownerDocument.createElement('div'),
        )

        // https://github.com/slab/quill/issues/4306#issuecomment-2225999211
        const enterBinding: Quill['keyboard']['bindings'][string][number] = {
            key: 'Enter',
            handler: (range, context) => {
                const lineFormats = Object.keys(context.format).reduce(
                    (formats: Record<string, unknown>, format) => {
                        if (
                            quill.scroll.query(format, Scope.BLOCK)
                            && !Array.isArray(context.format[format])
                        ) {
                            formats[format] = context.format[format]
                        }
                        return formats
                    },
                    {},
                )

                const delta = new Delta()
                    .retain(range.index)
                    .delete(range.length)
                    .insert('\n', lineFormats)
                quill.updateContents(delta, Quill.sources.USER)
                quill.setSelection(range.index + 1, Quill.sources.SILENT)

                // NOTE: Changed from default handler!
                // Applies previous formats on the new line. This was dropped in
                // https://github.com/slab/quill/commit/ba5461634caa8e24641b687f2d1a8768abfec640
                Object.keys(context.format).forEach((name) => {
                    if (lineFormats[name]) return
                    if (Array.isArray(context.format[name])) return
                    if (name === 'code' || name === 'link') return
                    quill.format(
                        name,
                        context.format[name],
                        Quill.sources.USER,
                    )
                })

                quill.focus()
            },
        }

        const quill = new Quill(editorContainer, {
            theme: 'snow',
            modules: {
                history: {
                    maxStack: 0, // We use our own undo manager
                },
                toolbar: false,
                uploader: false,
                keyboard: {
                    bindings: {
                        handleEnter: enterBinding,
                    },
                },
            },
            placeholder: 'Enter text here...',
        })

        const originalFormat = quill.format.bind(quill)

        // Mock the format function and emit format update events
        quill.format = (name, value, source) => {
            const result = originalFormat(name, value, source)
            quill.emitter.emit('update-format')
            return result
        }

        quillRef.current = quill

        quill.on(Quill.events.EDITOR_CHANGE, (name, ...args) => {
            switch (name) {
                case 'text-change':
                    {
                        const [delta, old, source] = args as [Delta, Delta, EmitterSource]
                        if (source !== 'api') {
                            onTextChangeRef.current(old.compose(delta))
                        }
                    }
                    break
                case 'selection-change':
                    {
                        const [range, , source] = args as [Range | null, Range | null, EmitterSource]
                        if (source !== 'api' && !applyingContentRef.current) {
                            queueMicrotask(() => {
                                syncedSelectionRef.current = range
                                onSelectionChangeRef.current(range)
                            }) // Quill sends some selection events before their text events. A microtask reports them after the text event but before the next keystroke or undo.
                        }
                    }
                    break
            }
        })
        return () => {
            quillRef.current = undefined
            container.innerHTML = ''
        }
    }, [quillRef])

    useLayoutEffect(() => {
        quillRef.current?.enable(editable)
        quillRef.current?.root.setAttribute('tabindex', '0')
    }, [editable, quillRef])

    useLayoutEffect(() => {
        // Quill reports where applying the content leaves its caret, but the effect below sets the caret that goes with the content
        const quill = quillRef.current
        if (quill === undefined) return
        applyingContentRef.current = true
        try {
            quill.updateContents(quill.getContents().diff(content), 'api')
        }
        finally {
            applyingContentRef.current = false
        }
    }, [content, quillRef])

    useLayoutEffect(() => {
        const quill = quillRef.current
        if (quill === undefined) return
        const synced = syncedSelectionRef.current
        if (synced?.index !== selection?.index || synced?.length !== selection?.length) {
            syncedSelectionRef.current = selection
            quill.setSelection(selection, 'api')
        }
    }, [selection, quillRef])

    return (
        <>
            <div ref={containerRef} style={containerStyle}></div>
            <DefaultStyle />
        </>
    )
}
