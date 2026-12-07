import Color from 'color'
import Quill, { Delta, Parchment, Range } from 'quill'
import Image from 'quill/formats/image'
import React, { createContext, ReactNode, RefObject, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { QuillEditor, defaultAttributes } from '../../components/QuillEditor'
import { useColors } from '../../page_template/colors'
import { doRender, hexToColor } from '../../urban-stats-script/constants/color-utils'
import { richTextAttributesSchema, RichTextDocument, richTextSegmentSchema } from '../../urban-stats-script/constants/rich-text'
import { TextBox } from '../../urban-stats-script/constants/text-box'
import { Property } from '../../utils/Property'
import { Edit } from '../../utils/array-edits'
import { BetterDatalist, cannotParse } from '../settings/BetterDatalist'
import { BetterSelector } from '../settings/BetterSelector'

import { EditInsetsHandles, useMobileControlScale } from './InsetMap'

const toolbarHeight = '30px'

export function MapTextBoxComponent({ textBox: label, container, edit, i, count }: {
    textBox: TextBox
    container: RefObject<HTMLDivElement>
    edit?: Edit<TextBox>
    i: number
    count: number
}): ReactNode {
    const selectionProperty = useContext(SelectionContext)
    const selection = selectionProperty.use()

    const divRef = useRef<HTMLDivElement>(null)

    const colors = useColors()
    const controlScale = useMobileControlScale()
    const id = useId()

    const refocus = (): void => {
        if (selection?.index === i) {
            quillRef.current!.focus()
        }
    }
    const quillRef = useRef<Quill>()

    const [format, setFormat] = useState(defaultAttributes)

    // MapTextBox can rerender on its own state before the parent passes the latest text, so this keeps that stale text out of Quill
    const content = useMemo(() => toQuillDelta(label.text), [label.text])

    const updateFormat = useCallback(() => {
        const quill = quillRef.current!
        const currentSelection = quill.getSelection(false)
        if (currentSelection !== null) {
            const currentFormat = richTextAttributesSchema.parse(quill.getFormat(currentSelection.index, currentSelection.length))
            setFormat({ ...defaultAttributes, ...currentFormat })
        }
    }, [])

    useLayoutEffect(() => {
        const quill = quillRef.current!
        updateFormat()
        quill.on('editor-change', updateFormat)
        quill.emitter.on('update-format', updateFormat)
        return () => {
            quill.off('editor-change', updateFormat)
            quill.emitter.off('update-format', updateFormat)
        }
    }, [updateFormat])

    return (
        <div
            style={{ position: 'absolute',
                left: `${label.bottomLeft[0] * 100}%`,
                bottom: `${label.bottomLeft[1] * 100}%`,
                width: `${(label.topRight[0] - label.bottomLeft[0]) * 100}%`,
                height: `${(label.topRight[1] - label.bottomLeft[1]) * 100}%` }}
            ref={divRef}
        >
            {edit && (
                <div
                    style={{
                        position: 'absolute',
                        bottom: '100%',
                        backgroundColor: `${doRender(label.backgroundColor)}aa`,
                        borderBottom: 0,
                        borderTop: `1px solid ${colors.borderShadow}`,
                        borderLeft: `1px solid ${colors.borderShadow}`,
                        borderRight: `1px solid ${colors.borderShadow}`,
                        borderRadius: '5px 5px 0 0',
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        padding: '5px',
                        flexWrap: 'wrap-reverse',
                        gap: '5px',
                        minWidth: 'fit-content',
                        minHeight: 'fit-content',
                        justifyContent: 'space-between',
                    }}
                >
                    <div style={{ display: 'flex' }}>
                        {/* Font Family Picker */}
                        <BetterSelector
                            iframeTitle="Font"
                            value={format.font}
                            onChange={(fontFamily) => {
                                quillRef.current!.format('font', fontFamily, 'user')
                                updateFormat()
                            }}
                            possibleValues={['Jost', ...webSafeFonts]}
                            renderValue={v => ({
                                text: v,
                                node: highlighted => (
                                    <div style={{
                                        fontFamily: v,
                                        padding: '8px 12px',
                                        backgroundColor: highlighted ? colors.slightlyDifferentBackgroundFocused : undefined,
                                        color: colors.textMain,
                                    }}
                                    >
                                        {v}
                                    </div>
                                ) })}
                            inputStyle={{ fontFamily: format.font, height: toolbarHeight, borderRadius: '4px 0 0 4px', borderRight: 'none' }}
                            disabled={selection?.index !== i}
                            onBlur={refocus}
                        />

                        {/* Font Size Picker */}
                        <BetterDatalist
                            iframeTitle="Font size"
                            value={format.size}
                            onChange={(fontSize) => {
                                quillRef.current!.format('size', `${fontSize}px`, 'user')
                                updateFormat()
                            }}
                            parse={(v) => {
                                const num = parseFloat(v)
                                if (isFinite(num)) {
                                    return num
                                }
                                return cannotParse
                            }}
                            possibleValues={[8, 10, 12, 14, 16, 20, 24, 36]}
                            renderValue={v => ({
                                text: v.toString(),
                                node: highlighted => (
                                    <div style={{
                                        fontSize: v,
                                        fontFamily: format.font,
                                        padding: '8px 12px',
                                        backgroundColor: highlighted ? colors.slightlyDifferentBackgroundFocused : undefined,
                                        color: colors.textMain,
                                    }}
                                    >
                                        {v}
                                    </div>
                                ) })}
                            inputStyle={{ fontFamily: format.font, height: toolbarHeight, borderRadius: '0 4px 4px 0' }}
                            disabled={selection?.index !== i}
                            onBlur={refocus}
                        />
                    </div>

                    <div style={{ display: 'flex' }}>
                        {([
                            { display: 'B', key: 'bold', style: { fontWeight: 'bold ' } },
                            { display: 'I', key: 'italic', style: { fontStyle: 'italic' } },
                            { display: 'U', key: 'underline', style: { textDecoration: 'underline' } },
                            { display: 'S', key: 'strike', style: { textDecoration: 'line-through' } },
                        ] as const).map(({ display, key, style }, buttonIndex, { length }) => {
                            return (
                                <button
                                    key={key}
                                    onClick={() => {
                                        quillRef.current!.format(key, !format[key], 'user')
                                        updateFormat()
                                        refocus()
                                    }}
                                    disabled={selection?.index !== i}
                                    style={{
                                        ...style,
                                        width: toolbarHeight,
                                        height: toolbarHeight,
                                        backgroundColor: format[key] ? colors.hueColors.blue : undefined,
                                        color: format[key] ? colors.textOnHue : undefined,
                                        fontFamily: format.font,
                                        borderRadius: buttonIndex === 0 ? '5px 0 0 5px' : (buttonIndex === length - 1) ? '0 5px 5px 0' : 0,
                                        borderLeftWidth: buttonIndex > 0 ? 0 : undefined,
                                        fontSize: '18px',
                                    }}
                                >
                                    {display}
                                </button>
                            )
                        })}
                    </div>

                    {/* Color Picker */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }} data-test="textColor">
                        <label htmlFor={`${id}-textColor`} style={{ color: colors.ordinalTextColor, fontSize: '14px' }}>Text</label>
                        <input
                            id={`${id}-textColor`}
                            type="color"
                            value={doRender(format.color)}
                            onChange={(e) => {
                                quillRef.current!.format('color', Color(e.target.value).hex(), 'user')
                                updateFormat()
                            }}
                            disabled={selection?.index !== i}
                            onFocus={refocus}
                            style={{ height: toolbarHeight }}
                        />
                    </div>

                    <div style={{ display: 'flex' }}>
                        {([
                            { value: '', name: 'Align left' },
                            { value: 'center', name: 'Align center' },
                            { value: 'right', name: 'Align right' },
                            { value: 'justify', name: 'Justify' },
                        ] as const).map(({ value, name }, buttonIndex, { length }) => {
                            return (
                                <IconButton
                                    key={value}
                                    aria-label={name}
                                    onClick={() => {
                                        quillRef.current!.format('align', value, 'user')
                                        updateFormat()
                                        refocus()
                                    }}
                                    disabled={selection?.index !== i}
                                    style={{
                                        backgroundColor: format.align === value ? colors.hueColors.blue : undefined,
                                        borderRadius: buttonIndex === 0 ? '5px 0 0 5px' : (buttonIndex === length - 1) ? '0 5px 5px 0' : 0,
                                        borderLeftWidth: buttonIndex > 0 ? 0 : undefined,
                                    }}
                                    icon={value}
                                    color={format.align === value ? colors.textOnHue : colors.textMain}
                                />
                            )
                        })}
                    </div>

                    {/* Background Color Picker */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }} data-test="backgroundColor">
                        <label htmlFor={`${id}-backgroundColor`} style={{ color: colors.ordinalTextColor, fontSize: '14px' }}>Background</label>
                        <input
                            id={`${id}-backgroundColor`}
                            type="color"
                            value={doRender(label.backgroundColor)}
                            onChange={(e) => {
                                edit.modify({ backgroundColor: hexToColor(Color(e.target.value).hex()) })
                            }}
                            style={{ height: toolbarHeight }}
                        />
                    </div>

                    <div style={{ display: 'flex', gap: '2px' }}>
                        {/* Formula */}
                        <IconButton
                            onClick={() => {
                                if (selection?.index === i) {
                                    const formula = prompt('Enter formula')
                                    if (formula) {
                                        const quill = quillRef.current!
                                        quill.updateContents(new Delta().retain(selection.range.index).delete(selection.range.length).insert({ formula }, quill.getFormat(selection.range.index)), 'user')
                                        quill.setSelection(selection.range.index + 1, 'user')
                                    }
                                }
                            }}
                            disabled={selection?.index !== i}
                            icon="formula"
                            aria-label="Insert formula"
                            color={colors.textMain}
                        />

                        {/* File */}
                        <IconButton
                            onClick={() => {
                                if (selection?.index === i) {
                                    const image = prompt('Enter image URL')
                                    if (image) {
                                        const alt = prompt('Enter image alt text (leave blank if decorative)') ?? ''
                                        const quill = quillRef.current!
                                        // getFormat includes the alt of an adjacent image, so always override it
                                        quill.updateContents(new Delta().retain(selection.range.index).delete(selection.range.length).insert({ image }, { ...quill.getFormat(selection.range.index), alt: alt || undefined }), 'user')
                                        quill.setSelection(selection.range.index + 1, 'user')
                                    }
                                }
                            }}
                            disabled={selection?.index !== i}
                            icon="image"
                            aria-label="Insert image"
                            color={colors.textMain}
                        />
                    </div>

                    {/* Border */}
                    <div style={{ display: 'flex', alignItems: 'center' }} data-test="borderColor">
                        <label htmlFor={`${id}-borderColor`} style={{ color: colors.ordinalTextColor, fontSize: '14px' }}>Border</label>
                        <div style={{ width: '2px' }} />
                        <BetterDatalist
                            iframeTitle="Border width"
                            value={label.borderWidth}
                            onChange={(borderWidth) => {
                                edit.modify({ borderWidth })
                            }}
                            parse={(v) => {
                                const num = parseFloat(v)
                                if (isFinite(num)) {
                                    return num
                                }
                                return cannotParse
                            }}
                            possibleValues={[0, 1, 2, 3, 4, 5]}
                            renderValue={v => ({
                                text: v.toString(),
                            })}
                            inputStyle={{ borderRadius: '4px 0 0 4px', height: toolbarHeight }}
                        />
                        <input
                            id={`${id}-borderColor`}
                            type="color"
                            value={doRender(label.borderColor)}
                            onChange={(e) => {
                                edit.modify({ borderColor: hexToColor(Color(e.target.value).hex()) })
                            }}
                            style={{ height: toolbarHeight, borderRadius: '0 4px 4px 0', borderLeft: 'none' }}
                        />
                    </div>
                </div>
            )}
            <QuillEditor
                quillRef={quillRef}
                editable={!!edit}
                content={content}
                onTextChange={(delta) => {
                    edit!.modify({ text: fromQuillDelta(delta) })
                }}
                selection={selection?.index === i ? selection.range : null}
                onSelectionChange={(range) => {
                    if (range !== null) {
                        selectionProperty.value = { index: i, range }
                    }
                    else if (selectionProperty.value?.index === i) {
                        selectionProperty.value = undefined
                    }
                }}
                containerStyle={{ width: '100%', height: '100%', backgroundColor: doRender(label.backgroundColor), border: `${label.borderWidth}px solid ${doRender(label.borderColor)}` }}
            />
            { edit && (
                <EditInsetsHandles
                    frame={[...label.bottomLeft, ...label.topRight]}
                    setFrame={(newFrame) => {
                        edit.modify({ bottomLeft: [newFrame[0], newFrame[1]], topRight: [newFrame[2], newFrame[3]] })
                    }}
                    bounds={[0, 0, 1, 1]}
                    container={container}
                    delete={edit.delete}
                    duplicate={edit.duplicate}
                    add={undefined}
                    shouldHaveCenterHandle={true}
                    moveUp={i + 1 < count ? () => { edit.moveUp() } : undefined}
                    moveDown={i > 0 ? () => { edit.moveDown() } : undefined}
                    scale={controlScale}
                />
            )}
        </div>
    )
}

export interface Selection {
    index: number
    range: Range
}

// eslint-disable-next-line no-restricted-syntax -- React context
export const SelectionContext = createContext(new Property<Selection | undefined>(undefined))

const fontAttributor = Quill.import('attributors/style/font') as Parchment.Attributor
fontAttributor.whitelist = undefined
Quill.register(fontAttributor, true)

const sizeAttributor = Quill.import('attributors/style/size') as Parchment.Attributor
sizeAttributor.whitelist = undefined
Quill.register(sizeAttributor, true)

// Quill drops empty alt attributes, but images without alt fail accessibility checks
class ImageWithAlt extends Image {
    static override create(value: string): Element {
        const node = super.create(value)
        node.setAttribute('alt', '')
        return node
    }

    static override formats(domNode: Element): Record<string, string | null> {
        const { alt, ...formats } = super.formats(domNode)
        return alt ? { ...formats, alt } : formats
    }

    override format(name: string, value: string): void {
        if (name === 'alt' && !value) {
            this.domNode.setAttribute('alt', '')
        }
        else {
            super.format(name, value)
        }
    }
}
Quill.register('formats/image', ImageWithAlt, true)

// From https://fonts.google.com/icons
const paths = {
    '': <path d="M120-120v-80h720v80H120Zm0-160v-80h480v80H120Zm0-160v-80h720v80H120Zm0-160v-80h480v80H120Zm0-160v-80h720v80H120Z" />,
    'center': <path d="M120-120v-80h720v80H120Zm160-160v-80h400v80H280ZM120-440v-80h720v80H120Zm160-160v-80h400v80H280ZM120-760v-80h720v80H120Z" />,
    'right': <path d="M120-760v-80h720v80H120Zm240 160v-80h480v80H360ZM120-440v-80h720v80H120Zm240 160v-80h480v80H360ZM120-120v-80h720v80H120Z" />,
    'justify': <path d="M120-120v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Z" />,
    'formula': <path d="M400-240v-80h62l105-120-105-120h-66l-64 344q-8 45-37 70.5T221-120q-45 0-73-24t-28-64q0-32 17-51.5t43-19.5q25 0 42.5 17t17.5 41q0 5-.5 9t-1.5 9q5-1 8.5-5.5T252-221l62-339H200v-80h129l21-114q7-38 37.5-62t72.5-24q44 0 72 26t28 65q0 30-17 49.5T500-680q-25 0-42.5-17T440-739q0-5 .5-9t1.5-9q-6 2-9 6t-5 12l-17 99h189v80h-32l52 59 52-59h-32v-80h200v80h-62L673-440l105 120h62v80H640v-80h32l-52-60-52 60h32v80H400Z" />,
    'image': <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm40-80h480L570-480 450-320l-90-120-120 160Zm-40 80v-560 560Z" />,
} as const

function IconButton(props: React.DetailedHTMLProps<React.ButtonHTMLAttributes<HTMLButtonElement>, HTMLButtonElement> & { icon: keyof typeof paths, color: string }): ReactNode {
    return (
        <button
            {...props}
            style={{
                width: toolbarHeight,
                height: toolbarHeight,
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                ...props.style,
            }}
        >
            <svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill={props.color}>
                {paths[props.icon]}
            </svg>
        </button>
    )
}

function toQuillDelta(text: RichTextDocument): Delta {
    const result = new Delta(text.map(segment => ({
        ...segment,
        attributes: segment.attributes && {
            ...segment.attributes,
            size: segment.attributes.size && `${segment.attributes.size}px`,
            color: segment.attributes.color && doRender(segment.attributes.color),
        },
    })))
    return result
}

function fromQuillDelta(delta: Delta): RichTextDocument {
    const result = delta.ops.flatMap((op) => {
        const { success, data } = richTextSegmentSchema.safeParse(op)
        if (!success) {
            console.warn(`Couldn't parse Quill Op ${JSON.stringify(op)}`)
            return []
        }
        const droppedAttributes = Object.entries(op.attributes ?? {}).filter(
            ([key]) => !(key in (data.attributes ?? {})),
        )
        if (droppedAttributes.length > 0) {
            console.warn(`Dropped attributes: ${droppedAttributes.join(', ')}`)
        }
        return [data]
    })
    return result
}

export function AddTextBox({ container, add }: { container: RefObject<HTMLDivElement>, add: () => void }): ReactNode {
    return (
        <EditInsetsHandles
            frame={[0, 0, 1, 1]}
            bounds={[0, 0, 1, 1]}
            container={container}
            add={add}
            shouldHaveCenterHandle={false}
            scale={useMobileControlScale()}
        />
    )
}

const webSafeFonts = [
    // Serif
    'Times New Roman',
    'Georgia',
    'Garamond',
    // Sans-serif
    'Arial',
    'Helvetica',
    'Verdana',
    'Tahoma',
    'Trebuchet MS',
    // Monospace
    'Courier New',
    'Lucida Console',
    'Consolas',
].sort()
