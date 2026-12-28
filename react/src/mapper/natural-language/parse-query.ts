import { beamSearch, bind, oneOf, pure } from './beam'
import { Clause, clause, conditionsOf, Filter, joinAll, ParsedCondition } from './parse-conditions'
import { geographyOf, GeographyState, geographyStep, initialGeography, ParsedGeography } from './parse-geography'

const beamWidth = 32
// For grouping "and" and "or" other than the conventional way
const unconventionalGrouping = -0.1

export interface ParsedQuery {
    geographies: ParsedGeography['geographies']
    filter: Filter<ParsedCondition> | undefined
    /** The words naming the statistic to map */
    rest: string
    withoutFilter: string
    score: number
}

function withoutPhrases(query: string, phrases: { start: number, end: number }[]): string {
    let rest = ''
    let last = 0
    for (const { start, end } of [...phrases].sort((a, b) => a.start - b.start)) {
        rest += `${query.slice(last, start)} `
        last = end
    }
    rest += query.slice(last)
    return rest.replaceAll(/\s+/g, ' ').trim()
}

function filtersOf(query: string, clauses: Clause[]): { filter: Filter<ParsedCondition> | undefined, preference: number }[] {
    return clauses.reduce<{ filter: Filter<ParsedCondition> | undefined, preference: number }[]>((found, next) => found.flatMap(({ filter, preference }) =>
        conditionsOf(query, next).map((conditions, i) => ({
            filter: joinAll('&', filter === undefined ? [conditions] : [filter, conditions]),
            preference: preference + (i === 0 ? 0 : unconventionalGrouping),
        })),
    ), [{ filter: undefined, preference: 0 }])
}

/** Every reading of the query, best first */
export function parseQuery(query: string): ParsedQuery[] {
    const readings = beamSearch<{ geography: GeographyState, clauses: Clause[] }>(
        query,
        { geography: initialGeography, clauses: [] },
        ({ geography, clauses }) => oneOf(
            bind(geographyStep(geography), next => pure({ geography: next, clauses }, 0)),
            bind(clause, next => pure({ geography, clauses: [...clauses, next] }, 0)),
        ),
        beamWidth,
    ).flatMap(({ state: { geography, clauses }, score }) => {
        const { geographies, phrases, preference } = geographyOf(geography)
        return filtersOf(query, clauses).map(({ filter, preference: filterPreference }) => ({
            geographies,
            filter,
            rest: withoutPhrases(
                withoutPhrases(query, [...phrases, ...clauses]).replaceAll(/\b(in|of|by|across|for|map|show|me|the|within|among|from)\b/gi, ' ').replaceAll(/[,']/g, ' '),
                [],
            ),
            withoutFilter: withoutPhrases(query, clauses),
            score: score + preference + filterPreference,
        }))
    }).sort((a, b) => b.score - a.score)

    // Different ways to read the same thing, like skipping "the" or not
    const seen = new Set<string>()
    return readings.filter(({ geographies, filter, rest }) => {
        const key = JSON.stringify([geographies, filter, rest])
        return !seen.has(key) && seen.add(key)
    })
}
