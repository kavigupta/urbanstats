import type { UnitSettings } from '../../utils/quantity'

import { bind, oneOf, Parser, pattern, pure } from './beam'

export type ConditionOperator = '>' | '>=' | '<' | '<='

export interface ParsedCondition {
    /** Words naming the statistic, e.g. "median income" */
    statistic: string
    operator: ConditionOperator
    value: number
    /** Units the user wrote after the value, overriding their unit settings */
    units: UnitSettings
    /** Seconds in the time unit the user wrote after the value, if they wrote one */
    secondsPerUnit: number | undefined
    text: string
    /** The text of every comparison made of the statistic, which for "trump won by over 20 or under 5" both have to be read with */
    statement: string
}

export type Filter<T> = T | { join: Join, operands: Filter<T>[] }
export type Join = '&' | '|'

const operatorWords: [RegExp, ConditionOperator][] = [
    [/^(at least|>=)$/, '>='],
    [/^(at most|<=)$/, '<='],
    [/^(more than|greater than|higher than|larger than|bigger than|over|above|exceeding|>)$/, '>'],
    [/^(fewer than|less than|lower than|smaller than|under|below|<)$/, '<'],
]

const comparator = String.raw`(at least|at most|more than|greater than|higher than|larger than|bigger than|over|above|exceeding|fewer than|less than|lower than|smaller than|under|below|>=|<=|>|<)`
const number = String.raw`(?:\$?(\d[\d,]*(?:\.\d+)?)|(half(?: an?)?))(?:\s*(billion|million|thousand|percent(?:age)?(?: points)?|points|pts|k\b|m\b|%))?`
const unitWords = String.raw`(?:\s*(?:people\s+)?(?:per|/)\s*(square miles?|sq\.? ?mi|mi2|mi²|square kilometers?|square km|sq\.? ?km|km2|km²)|\s*(?:°|degrees\s+)?(celsius|fahrenheit|c|f)\b|\s+(miles?|mi|feet|ft|kilometers?|km|meters|centimeters|cm)\b|\s+(hours?|hrs?|minutes|mins?)\b)?`
const quantityGroups = 7
// "not", "isn't", "no" (more than), "did not win by"
const negation = String.raw`((?:(?:(?:is|are)n['’]t|not|no)|(?:did|does|do)(?:n['’]t|\s+not)\s+(?:win|lose|lead|get|have)(?:\s+by)?)\s+)?`
const oneSided = new RegExp(String.raw`${negation}${comparator}\s*${number}${unitWords}`, 'iy')
const twoSided = new RegExp(String.raw`${negation}between\s+${number}${unitWords}\s+and\s+${number}${unitWords}`, 'iy')

const opener = /(?:where|with|having|whose|and)\b/iy
const article = /(?:the|an?)\b/iy
const statisticWord = /(?!(?:in|by|across|among|for|and|or|where|with|having|whose|on|of|is|isn|are|aren|not)\b)[\p{L}\p{N}$][\p{L}\p{N}_'.-]*/iuy
const verb = /(?:is|are|of|(?:won|wins|lost|loses|leads?|led|got|gets|has|had)(?:\s+by)?)\b/iy

const multipliers: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, billion: 1e9 }

function secondsPer(timeUnit: string | undefined): number | undefined {
    if (timeUnit === undefined) {
        return undefined
    }
    return /^h/i.test(timeUnit) ? 60 * 60 : 60
}

function unitsOf(areaUnit: string | undefined, temperatureUnit: string | undefined, lengthUnit: string | undefined): UnitSettings {
    const units: UnitSettings = {}
    const written = areaUnit ?? lengthUnit
    if (written !== undefined) {
        units.useImperial = /mi|feet|ft/i.test(written)
    }
    if (temperatureUnit !== undefined) {
        units.temperatureUnit = /^c/i.test(temperatureUnit) ? 'celsius' : 'fahrenheit'
    }
    return units
}

function operatorFor(word: string): ConditionOperator {
    return operatorWords.find(([words]) => words.test(word.toLowerCase()))![1]
}

function valueOf(digits: string, suffix: string | undefined): number {
    return Number(digits.replaceAll(',', '')) * (multipliers[suffix?.toLowerCase() ?? ''] ?? 1)
}

interface Quantity { value: number, units: UnitSettings, secondsPerUnit: number | undefined }

function quantityOf(groups: (string | undefined)[]): Quantity {
    const [digits, , suffix, areaUnit, temperatureUnit, lengthUnit, timeUnit] = groups
    return {
        value: digits === undefined ? valueOf('0.5', suffix) : valueOf(digits, suffix),
        units: unitsOf(areaUnit, temperatureUnit, lengthUnit),
        secondsPerUnit: secondsPer(timeUnit),
    }
}

/** Units written once in a statement apply throughout: "between 10 and 20 celsius" */
function shareUnits<T extends Quantity>(quantities: T[]): T[] {
    const units = quantities.find(quantity => Object.keys(quantity.units).length > 0)?.units
    const secondsPerUnit = quantities.find(quantity => quantity.secondsPerUnit !== undefined)?.secondsPerUnit
    return quantities.map(quantity => ({
        ...quantity,
        units: Object.keys(quantity.units).length > 0 ? quantity.units : units ?? {},
        secondsPerUnit: quantity.secondsPerUnit ?? secondsPerUnit,
    }))
}

interface Comparison extends Quantity { operator: ConditionOperator, end: number }

const comparisonScore = 10
// So that a statistic's name stops at "is", and starts afresh in "over 1k and under 200 people"
const statisticWordScore = -0.1
const statisticAfterValueScore = 1
// So that conditions run together in one clause where they can
const clauseScore = -0.5

const negated: Record<ConditionOperator, ConditionOperator> = { '>': '<=', '>=': '<', '<': '>=', '<=': '>' }

const comparison: Parser<Filter<Comparison>> = oneOf<Filter<Comparison>>(
    bind(pattern(oneSided), ({ match: [, not, comparatorWords, ...groups], end }) => {
        const operator = operatorFor(comparatorWords)
        return pure({ ...quantityOf(groups), operator: isPresent(not) ? negated[operator] : operator, end }, comparisonScore)
    }),
    bind(pattern(twoSided), ({ match: [, not, ...groups], end }) => {
        const [low, high] = shareUnits([quantityOf(groups.slice(0, quantityGroups)), quantityOf(groups.slice(quantityGroups))])
        return pure(isPresent(not)
            ? { join: '|', operands: [{ ...low, operator: '<', end }, { ...high, operator: '>', end }] }
            : { join: '&', operands: [{ ...low, operator: '>=', end }, { ...high, operator: '<=', end }] }, comparisonScore)
    }),
)

// Optional groups are undefined when they don't participate, which indexing a match doesn't say
const isPresent = (group: string | undefined): boolean => group !== undefined

function optional(parser: Parser<unknown>): Parser<undefined> {
    return oneOf(pure(undefined, 0), bind(parser, () => pure(undefined, 0)))
}

/** Items with the "and"s and "or"s written between them, before deciding how they group */
interface Sequence<T> { items: T[], joins: Join[] }

function sequence<T>(item: Parser<T>): Parser<Sequence<T>> {
    const more = (found: Sequence<T>): Parser<Sequence<T>> => oneOf(
        pure(found, 0),
        bind(pattern(/(?:and|or)\b/iy), ({ match: [word] }) => bind(item, next =>
            more({ items: [...found.items, next], joins: [...found.joins, word.toLowerCase() === 'or' ? '|' : '&'] }),
        )),
    )
    return bind(item, first => more({ items: [first], joins: [] }))
}

/** Grouped with "and" binding tighter than "or" */
function conventionalGrouping<T>({ items, joins }: Sequence<Filter<T>>): Filter<T> {
    const groups = [[items[0]]]
    joins.forEach((join, i) => {
        if (join === '|') {
            groups.push([items[i + 1]])
        }
        else {
            groups[groups.length - 1].push(items[i + 1])
        }
    })
    return joinAll('|', groups.map(group => joinAll('&', group)))
}

const maxGroupings = 32

/** Every way to bracket the items */
function groupings<T>({ items, joins }: Sequence<Filter<T>>): Filter<T>[] {
    if (items.length === 1) {
        return items
    }
    return distinct(joins.flatMap((join, i) =>
        groupings({ items: items.slice(0, i + 1), joins: joins.slice(0, i) }).flatMap(left =>
            groupings({ items: items.slice(i + 1), joins: joins.slice(i + 1) }).map(right => joinAll(join, [left, right])),
        ),
    )).slice(0, maxGroupings)
}

function distinct<T>(values: T[]): T[] {
    return [...new Map(values.map(value => [JSON.stringify(value), value])).values()]
}

export function joinAll<T>(join: Join, operands: Filter<T>[]): Filter<T> {
    return operands.length === 1
        ? operands[0]
        : { join, operands: operands.flatMap(operand => isJoined(operand) && operand.join === join ? operand.operands : [operand]) }
}

interface Words { start: number, end: number }

function moreWords(words: Words): Parser<Words> {
    return oneOf(pure(words, 0), bind(pattern(statisticWord), ({ end }) => bind(pure({ ...words, end }, statisticWordScore), moreWords)))
}
const statisticWords = bind(pattern(statisticWord), ({ start, end }) => bind(pure({ start, end }, statisticWordScore), moreWords))

const atPhraseEnd: Parser<undefined> = (input, position) =>
    position === input.tokens.length || /^[,.]$/.test(input.tokens[position].text) || pattern(statisticWord)(input, position).length === 0
        ? [{ value: undefined, position, score: 0 }]
        : []

interface Statement { comparisons: Sequence<Filter<Comparison>>, statistic: Words, start: number, end: number }

const statement: Parser<Statement> = oneOf(
    // "median income is over $80k or under $20k"
    bind(optional(pattern(article)), () => bind(statisticWords, statistic => bind(optional(pattern(verb)), () => bind(sequence(comparison), comparisons =>
        pure({ comparisons, statistic, start: statistic.start, end: leaves(comparisons.items[comparisons.items.length - 1])[0].end }, 0),
    )))),
    // "over 30% renters"
    bind(sequence(comparison), comparisons => bind(optional(pattern(/of\b/iy)), () => bind(statisticWords, statistic => bind(atPhraseEnd, () =>
        pure({ comparisons, statistic, start: statistic.start, end: statistic.end }, statisticAfterValueScore),
    )))),
)

export function leaves<T>(filter: Filter<T>): T[] {
    return isJoined(filter) ? filter.operands.flatMap(leaves) : [filter]
}

function isJoined<T>(filter: Filter<T>): filter is { join: Join, operands: Filter<T>[] } {
    return typeof filter === 'object' && filter !== null && 'join' in filter
}

/** Drops the leaves that map to undefined */
export function mapFilter<T, U>(filter: Filter<T>, f: (leaf: T) => Filter<U> | undefined): Filter<U> | undefined {
    if (!isJoined(filter)) {
        return f(filter)
    }
    const operands = filter.operands.map(operand => mapFilter(operand, f)).filter(operand => operand !== undefined)
    return operands.length === 0 ? undefined : joinAll(filter.join, operands)
}

export function filterCode<T>(filter: Filter<T>, leafCode: (leaf: T) => string): string {
    return isJoined(filter)
        ? filter.operands.map(operand => isJoined(operand) ? `(${filterCode(operand, leafCode)})` : filterCode(operand, leafCode)).join(` ${filter.join} `)
        : leafCode(filter)
}

export interface Clause { statements: Sequence<Statement>, start: number, end: number }

/** The conditions of a clause under every grouping of its "and"s and "or"s, the conventional one first */
export function conditionsOf(query: string, { statements, start }: Clause): Filter<ParsedCondition>[] {
    let textStart = start
    const conditions = statements.items.map(({ comparisons, statistic, end: statementEnd }) => {
        const statementText = query.slice(textStart, statementEnd).trim()
        const withUnits = shareUnits(comparisons.items.flatMap(leaves))
        let index = 0
        const items = comparisons.items.map((item, i) => {
            const textEnd = i === comparisons.items.length - 1 ? statementEnd : leaves(item)[0].end
            const text = query.slice(textStart, textEnd).trim()
            textStart = textEnd
            return mapFilter<Comparison, ParsedCondition>(item, ({ operator }) => {
                const { value, units, secondsPerUnit } = withUnits[index++]
                return { statistic: query.slice(statistic.start, statistic.end), operator, value, units, secondsPerUnit, text, statement: statementText }
            })!
        })
        return { items, joins: comparisons.joins }
    })
    return distinct([
        conventionalGrouping({ items: conditions.map(conventionalGrouping), joins: statements.joins }),
        ...groupings({
            items: conditions.flatMap(({ items }) => items),
            joins: conditions.flatMap(({ joins }, i) => i === 0 ? joins : [statements.joins[i - 1], ...joins]),
        }),
    ])
}

/** A clause like "where X is over N" */
export const clause: Parser<Clause> = bind(pattern(opener), ({ start }) => bind(sequence(oneOf(statement, bind(pattern(opener), () => statement))), statements =>
    pure({ statements, start, end: statements.items[statements.items.length - 1].end }, clauseScore),
))
