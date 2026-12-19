import type { UnitSettings } from '../../utils/quantity'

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
}

const operatorWords: [RegExp, ConditionOperator][] = [
    [/^(at least|>=)$/, '>='],
    [/^(at most|<=)$/, '<='],
    [/^(more than|greater than|higher than|larger than|bigger than|over|above|exceeding|>)$/, '>'],
    [/^(fewer than|less than|lower than|smaller than|under|below|<)$/, '<'],
]

const comparator = String.raw`(at least|at most|more than|greater than|higher than|larger than|bigger than|over|above|exceeding|fewer than|less than|lower than|smaller than|under|below|>=|<=|>|<)`
const number = String.raw`\$?(\d[\d,]*(?:\.\d+)?)(?:\s*(billion|million|thousand|percent(?:age)?(?: points)?|points|pts|k\b|m\b|%))?`
const unitWords = String.raw`(?:\s*(?:people\s+)?(?:per|/)\s*(square miles?|sq\.? ?mi|mi2|mi²|square kilometers?|square km|sq\.? ?km|km2|km²)|\s*(?:°|degrees\s+)?(celsius|fahrenheit|c|f)\b|\s+(miles?|mi|feet|ft|kilometers?|km|meters|centimeters|cm)\b|\s+(hours?|hrs?|minutes|mins?)\b)?`
const stopWords = String.raw`(?:in|by|across|for|and|where|with|on|of)`
const statisticWords = String.raw`([a-z0-9][\w'.-]*(?:\s+(?!${stopWords}\b)[a-z$][\w'.-]*)*?)`

// "where median income is over $80k", "with population above 100k", "and density > 5000 per square mile", "where trump won by over 20"
const statisticFirst = new RegExp(String.raw`\b(?:where|with|having|whose|and)\s+(?:the\s+|a\s+|an\s+)?${statisticWords}\s+(?:is\s+|are\s+|of\s+|(?:won|wins|lost|loses|leads?|led|got|gets|has|had)(?:\s+by)?\s+)?${comparator}\s+${number}${unitWords}`, 'gi')
// "with more than 100k people", "with over 30% renters"
const valueFirst = new RegExp(String.raw`\b(?:with|having|and)\s+${comparator}\s+${number}\s+(?:of\s+)?${statisticWords}(?=\s+${stopWords}\b|\s*[,.]|\s*$)`, 'gi')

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
    return operatorWords.find(([pattern]) => pattern.test(word.toLowerCase()))![1]
}

function valueOf(digits: string, suffix: string | undefined): number {
    return Number(digits.replaceAll(',', '')) * (multipliers[suffix?.toLowerCase() ?? ''] ?? 1)
}

/** Pulls "where X is over N" style clauses out of a query */
export function parseConditions(query: string): { conditions: ParsedCondition[], rest: string } {
    const found: { condition: ParsedCondition, start: number, end: number }[] = []
    // Optional groups are undefined when they don't participate, which indexing a match doesn't say but `at` does
    for (const match of query.matchAll(statisticFirst)) {
        const [text, statistic, operator, digits] = match
        const suffix = match.at(4)
        found.push({
            condition: { statistic, operator: operatorFor(operator), value: valueOf(digits, suffix), units: unitsOf(match.at(5), match.at(6), match.at(7)), secondsPerUnit: secondsPer(match.at(8)), text },
            start: match.index,
            end: match.index + text.length,
        })
    }
    for (const match of query.matchAll(valueFirst)) {
        const [text, operator, digits, , statistic] = match
        const suffix = match.at(3)
        const start = match.index
        if (found.some(other => start < other.end && start + text.length > other.start)) {
            continue
        }
        found.push({
            condition: { statistic, operator: operatorFor(operator), value: valueOf(digits, suffix), units: {}, secondsPerUnit: undefined, text },
            start,
            end: start + text.length,
        })
    }
    found.sort((a, b) => a.start - b.start)

    let rest = ''
    let last = 0
    for (const { start, end } of found) {
        rest += `${query.slice(last, start)} `
        last = end
    }
    rest += query.slice(last)
    return {
        conditions: found.map(({ condition }) => condition),
        rest: rest.replaceAll(/\s+/g, ' ').trim(),
    }
}
