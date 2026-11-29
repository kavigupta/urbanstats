import { alignIdentifierToValue, listIdentifierToValue, RichTextDocument, RichTextSegment } from '../../urban-stats-script/constants/rich-text'
import { deconstruct, defaults, TextBox } from '../../urban-stats-script/constants/text-box'
import * as l from '../../urban-stats-script/literal-parser'
import { noLocation } from '../../urban-stats-script/location'
import { TypeEnvironment } from '../../urban-stats-script/types-values'
import { assert } from '../../utils/defensive'

import { colorSchema } from './Selector'
import { neswSchema } from './edit-insets'
import { MapUSS, mapUssParser, validMapperOutputs } from './map-uss'
import { MapSettings } from './utils'

const attributesArgs = {
    size: l.optional(l.number()),
    font: l.optional(l.string()),
    color: l.optional(l.transformExpr(colorSchema, color => color?.color)),
    bold: l.optional(l.boolean()),
    italic: l.optional(l.boolean()),
    underline: l.optional(l.boolean()),
    list: l.optional(l.transformExpr(l.union(Object.keys(listIdentifierToValue).map(l.identifier)), align => listIdentifierToValue[align])),
    indent: l.optional(l.number()),
    align: l.optional(l.transformExpr(l.union(Object.keys(alignIdentifierToValue).map(l.identifier)), align => alignIdentifierToValue[align])),
}

const segmentTypes = [
    ['rtfString', (i: string) => i, attributesArgs],
    ['rtfFormula', (formula: string) => ({ formula }), attributesArgs],
    ['rtfImage', (image: string) => ({ image }), { ...attributesArgs, alt: l.optional(l.string()) }],
] as const

const richTextSegmentSchema = l.union(segmentTypes.map(([fnId, insert, namedArgs]) =>
    l.transformExpr(l.call({ fn: l.identifier(fnId), unnamedArgs: [l.string()], namedArgs }), call => ({
        insert: insert(call.unnamedArgs[0]),
        attributes: call.namedArgs,
    } satisfies RichTextSegment)),
))

const richTextDocumentSchema = l.transformExpr(l.call({ fn: l.identifier('rtfDocument'), unnamedArgs: [l.vector(richTextSegmentSchema)], namedArgs: {} }),
    ({ unnamedArgs }) => (unnamedArgs[0] satisfies RichTextDocument))

const textBoxSchema = l.transformExpr(l.call({ fn: l.identifier('textBox'), unnamedArgs: [], namedArgs: {
    screenBounds: neswSchema,
    text: richTextDocumentSchema,
    backgroundColor: l.transformExpr(l.optional(colorSchema), color => color?.color ?? defaults.backgroundColor),
    borderColor: l.transformExpr(l.optional(colorSchema), color => color?.color ?? defaults.borderColor),
    borderWidth: l.transformExpr(l.optional(l.number()), borderWidth => borderWidth ?? defaults.borderWidth),
} }),
({ namedArgs: { screenBounds, ...rest } }) => ({
    bottomLeft: [screenBounds.west, screenBounds.south],
    topRight: [screenBounds.east, screenBounds.north],
    ...rest,
} satisfies TextBox))

const mapSchema = mapUssParser(l.call({
    fn: l.ignore(),
    unnamedArgs: [],
    namedArgs: {
        textBoxes: l.edit(l.optional(l.maybeAutoUXNode(l.vector(textBoxSchema)))),
    },
}), validMapperOutputs)

export function getTextBoxes(settings: MapSettings, typeEnvironment: TypeEnvironment): TextBox[] | undefined {
    if (settings.script.uss.type === 'statements') {
        try {
            return mapSchema(settings.script.uss, typeEnvironment).namedArgs.textBoxes.currentValue?.expr ?? []
        }
        catch (err) {
            if (err instanceof l.LiteralParseError) {
                return undefined
            }
            else {
                throw err
            }
        }
    }
    return undefined
}

/** `original` is what `getTextBoxes` parsed from these settings, so it lines up with their expressions */
export function scriptWithNewTextBoxes(settings: MapSettings, original: TextBox[], textBoxes: TextBox[], typeEnvironment: TypeEnvironment): MapUSS {
    assert(settings.script.uss.type === 'statements', 'Trying to do an text boxes edit on USS that is not text boxes editable')
    const parsed = mapSchema(settings.script.uss, typeEnvironment).namedArgs.textBoxes
    const vector = parsed.expr?.type === 'autoUXNode' ? parsed.expr.expr : parsed.expr
    const exprs = vector?.type === 'vectorLiteral' ? vector.elements : []
    const result = parsed.edit(textBoxes.length === 0
        ? undefined
        : {
                type: 'autoUXNode',
                expr: {
                    type: 'vectorLiteral',
                    // Text boxes that edits left untouched keep their expressions
                    elements: textBoxes.map((textBox) => {
                        const i = original.indexOf(textBox)
                        return i === -1 ? deconstruct(textBox) : exprs[i]
                    }),
                    entireLoc: noLocation,
                },
                metadata: {
                    ...parsed.currentValue?.metadata,
                    collapsed: parsed.currentValue?.metadata.collapsed ?? parsed.expr === undefined,
                },
                entireLoc: noLocation,
            })
    return result as MapUSS
}
