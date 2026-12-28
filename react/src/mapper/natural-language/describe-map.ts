import statistic_data_source_country from '../../data/statistic_data_source_country'
import statistic_unit_list from '../../data/statistic_unit_list'
import statistic_variables_info from '../../data/statistic_variables_info'
import { rawStatsTree } from '../../data/statistics_tree'
import { fromReaderUnits, UnitSettings } from '../../utils/quantity'
import { UnitType, unitTypeToStoredUnit } from '../../utils/unit'
import { mapUSSFromString } from '../settings/map-uss'
import { defaultSettings, MapSettings } from '../settings/utils'

import { ConditionOperator, filterCode, leaves, mapFilter, ParsedCondition } from './parse-conditions'
import { countryOf } from './parse-geography'
import { ParsedQuery, parseQuery } from './parse-query'
import { loadEmbedder } from './potion'
import { phrasesFor } from './stat-phrases'

export interface StatisticChoice { varName: string, name: string }

interface Statistic extends StatisticChoice {
    unit: UnitType
    category: string
    group: string
    /** null when available everywhere */
    countries: string[] | null
}

function statistics(): Statistic[] {
    const categoryOfColumn = new Map<number, { category: string, group: string }>()
    for (const category of rawStatsTree) {
        for (const group of category.contents) {
            for (const yearBlock of group.contents) {
                for (const bySource of yearBlock.stats_by_source) {
                    for (const stat of bySource.stats) {
                        if (stat.kind !== 'data') {
                            continue
                        }
                        categoryOfColumn.set(stat.column, { category: category.name, group: group.name })
                    }
                }
            }
        }
    }
    const multiSource = new Map<string, { base: string, name: string }>()
    for (const [base, { individualVariables, humanReadableName }] of statistic_variables_info.multiSourceVariables) {
        for (const individual of individualVariables) {
            multiSource.set(individual, { base, name: humanReadableName })
        }
    }
    const byVarName = new Map<string, Statistic>()
    for (const variable of statistic_variables_info.variableNames) {
        if (variable.deprecated !== null) {
            continue
        }
        const multi = multiSource.get(variable.varName)
        const varName = multi?.base ?? variable.varName
        const countries: readonly string[] | null = statistic_data_source_country[variable.index]
        const existing = byVarName.get(varName)
        if (existing !== undefined) {
            existing.countries = existing.countries === null || countries === null ? null : [...new Set([...existing.countries, ...countries])]
            continue
        }
        byVarName.set(varName, {
            varName,
            name: multi?.name ?? variable.humanReadableName,
            unit: statistic_unit_list[variable.index],
            countries: countries === null ? null : [...countries],
            ...categoryOfColumn.get(variable.index)!,
        })
    }
    return [...byVarName.values()]
}

const asksAboutChange = /chang|growth|grow|grew|swing|shift|since|trend|declin|over time| to (19|20)\d{2}/i
// The embedding model's vocabulary doesn't know these
const abbreviations: Record<string, string> = { pop: 'population', popn: 'population', temp: 'temperature', temps: 'temperatures', dens: 'density', inc: 'income', hh: 'household', med: 'median', avg: 'average', pct: 'percent', edu: 'education', dem: 'democratic', dems: 'democrats', rep: 'republican', reps: 'republicans', gop: 'republican' }
const mean = (values: number[]): number => values.reduce((total, value) => total + value, 0) / values.length
const familyOf = (name: string): string => name.replace(/\d{4}/g, '#')

const currentnessWeight = 0.1
// Below this best-phrase similarity, nothing matched; see the calibration in the commit that added it
const minSimilarity = 0.6
// Less than naming a place scores, so that a place is never ignored for lacking the statistic
const similarityWeight = 0.4
// Readings scoring this close to the best are offered as alternatives to it
const alternativeMargin = 0.2
const maxReadings = 5

export interface MapCondition { statistic: StatisticChoice, operator: ConditionOperator, value: number, text: string }

export interface MapDescription {
    /** Best match first */
    choices: StatisticChoice[]
    /** False when even the best choice is a poor match, so it shouldn't be mapped without asking */
    matched: boolean
    conditions: MapCondition[]
    /** Condition phrases that matched no statistic */
    unmatchedConditions: string[]
    geographies: MapSettings['geographies']
    settings: (choice: StatisticChoice) => MapSettings
}

/** More than one when the query is ambiguous, best first */
export type DescribeMap = (query: string, unitSettings: UnitSettings) => MapDescription[]

export async function loadDescribeMap(): Promise<DescribeMap> {
    const { embed, tokenize } = await loadEmbedder()
    const corpus = statistics()
    const phrases = corpus.map(phrasesFor)
    const phraseVectors = phrases.map(statPhrases => statPhrases.map(embed))

    const familyLatest = new Map<string, number>()
    for (const { name } of corpus) {
        const years = name.match(/\d{4}/g)
        if (years !== null) {
            familyLatest.set(familyOf(name), Math.max(familyLatest.get(familyOf(name)) ?? 0, ...years.map(Number)))
        }
    }

    // Positive for statistics the query asks for by year, negative for ones it probably doesn't mean
    const currentness = ({ name }: Statistic, query: string): number => {
        if (/Change|Swing/.test(name) && !asksAboutChange.test(query)) {
            return -1
        }
        const years = name.match(/\d{4}/g) ?? new Array<string>()
        const queryYears = query.match(/\b(19|20)\d{2}\b/g)
        if (queryYears !== null) {
            return queryYears.every(year => years.includes(year)) ? 1 : 0
        }
        if (/\((2000|2010)\)/.test(name)) {
            return -1
        }
        return years.length > 0 && Math.max(...years.map(Number)) < familyLatest.get(familyOf(name))! ? -1 : 0
    }

    interface Search { text: string, expanded: string, tokens: string[], countries: string[], ranked: { stat: Statistic, similarity: number, bestPhrase: string, score: number }[] }
    // Per query, since its readings mostly search for the same things
    const searchCache = new Map<string, Search>()
    let searches: Search[] = []
    const rank = (text: string, query: string, countries: string[]): Search['ranked'] => {
        const key = JSON.stringify([text, query, countries])
        const search = searchCache.get(key) ?? searchStatistics(text, query, countries)
        searchCache.set(key, search)
        searches.push(search)
        return search.ranked
    }

    const searchStatistics = (text: string, query: string, countries: string[]): Search => {
        const expanded = text.replaceAll(/\b\w+\b/g, word => abbreviations[word.toLowerCase()] ?? word)
        const queryVector = embed(expanded)
        const ranked = corpus
            .map((stat, index) => {
                const similarities = phraseVectors[index].map(vector => vector.reduce((total, value, i) => total + value * queryVector[i], 0))
                const similarity = Math.max(...similarities)
                return { stat, similarity, bestPhrase: phrases[index][similarities.indexOf(similarity)], score: similarity + currentnessWeight * currentness(stat, query) }
            })
            .filter(({ stat }) => stat.countries === null || countries.every(country => stat.countries!.includes(country)))
            .sort((a, b) => b.score - a.score)
        return { text, expanded, tokens: tokenize(expanded), countries, ranked }
    }

    return (query, unitSettings) => {
        searchCache.clear()
        const readings = parseQuery(query).map((reading) => {
            searches = []
            return { reading, ...describe(reading, unitSettings), searches }
        }).sort((a, b) => b.score - a.score)
        console.log('Describe a map: query', query)
        console.log('1. Readings, best first', readings)
        console.log('2. Statistic searches for the best reading', readings[0].searches)
        readings[0].searches.forEach(({ text, ranked }) => {
            console.log(`Statistic search for "${text}"`)
            console.table(ranked.slice(0, 10).map(({ stat, similarity, bestPhrase, score }) => ({ varName: stat.varName, name: stat.name, bestPhrase, similarity, score })))
        })

        console.log(`3. USS\n${readings[0].description.uss(readings[0].description.choices[0])}`)

        const seen = new Set<string>()
        return readings
            .filter(({ score, matched }, i) => i === 0 || (matched && score > readings[0].score - alternativeMargin))
            .filter(({ description: { geographies, choices: [choice], uss } }) => {
                const key = JSON.stringify([geographies, uss(choice)])
                return !seen.has(key) && seen.add(key)
            })
            .slice(0, maxReadings)
            .map(({ description }) => description)
    }

    function describe({ geographies, rest, withoutFilter, filter: parsedFilter, score }: ParsedQuery, unitSettings: UnitSettings): { description: MapDescription & { uss: (choice: StatisticChoice) => string }, matched: boolean, score: number } {
        const countries = [...new Set(geographies.map(({ universe }) => countryOf(universe)))]

        const ranked = rank(rest, withoutFilter, countries)
        let choices: StatisticChoice[] = ranked.slice(0, 4).map(({ stat: { varName, name } }) => ({ varName, name }))
        let matched = ranked[0].similarity >= minSimilarity
        const conditionSimilarities: number[] = []

        const unmatchedConditions: string[] = []
        const readCondition = (condition: ParsedCondition): MapCondition | undefined => {
            // Bare "people" embeds closest to the generation statistics ("old people")
            const statisticText = /^(people|persons|residents|inhabitants)$/i.test(condition.statistic) ? 'population' : condition.statistic
            const [best] = rank(statisticText, statisticText, countries)
            conditionSimilarities.push(best.similarity)
            if (best.similarity < minSimilarity) {
                unmatchedConditions.push(condition.text)
                return undefined
            }
            const stored = unitTypeToStoredUnit(best.stat.unit)
            const isTime = stored.unit.dimensions.length === 1 && stored.unit.dimensions[0].baseUnit === 's'
            let value = condition.secondsPerUnit !== undefined && isTime
                ? condition.value * condition.secondsPerUnit / stored.toBaseUnits
                : fromReaderUnits(condition.value, stored, { ...unitSettings, ...condition.units })
            let operator = condition.operator
            if (best.stat.unit === 'democraticMargin') {
                ({ value, operator } = asDemocraticMargin(condition.statement, value, operator))
            }
            // Rounded so conversions show 77, not 76.99999999999979, in the filter editor
            return { statistic: { varName: best.stat.varName, name: best.stat.name }, operator, value: Number(value.toPrecision(6)), text: condition.text }
        }
        const filter = parsedFilter && mapFilter(parsedFilter, readCondition)
        const conditions = filter === undefined ? [] : leaves(filter)

        // "cities with more than 100k people" maps the statistic it filters on
        if (rest === '' && conditions.length > 0) {
            choices = [conditions[0].statistic]
            matched = true
        }

        const conditionCode = filter === undefined ? 'true' : filterCode(filter, ({ statistic, operator, value }) => `${statistic.varName} ${operator} ${value}`)
        // The shape the mapper's graphical editor reads, rather than a custom script
        const uss = (choice: StatisticChoice): string => `customNode("");\ncondition (${conditionCode})\n${cMapFor(choice)}`

        const description = {
            choices,
            matched,
            conditions,
            unmatchedConditions,
            geographies,
            uss,
            settings: (choice: StatisticChoice) => defaultSettings({ geographies, script: { uss: mapUSSFromString(uss(choice)) } }),
        }
        // Without other words, the map's statistic is a condition's
        const similarity = rest === '' && conditionSimilarities.length > 0 ? conditionSimilarities[0] : ranked[0].similarity
        return { description, matched, score: score + similarityWeight * mean([similarity, ...conditionSimilarities]) }
    }
}

const flipped: Record<ConditionOperator, ConditionOperator> = { '>': '<', '>=': '<=', '<': '>', '<=': '>=' }

/**
 * A condition on a presidential election, as the stored Democratic lead. "trump got under 40%" is a
 * vote share, read as a two-party share since the data holds only the lead.
 */
function asDemocraticMargin(text: string, value: number, operator: ConditionOperator): { value: number, operator: ConditionOperator } {
    const isShare = /\b(get|got|gets|share|votes?|percent)\b/i.test(text) && !/\b(win|won|wins|lose|lost|loses|leads?|led|margin)\b/i.test(text)
    const partyLead = isShare ? 2 * value - 1 : value
    const sign = (/\b(trump|republicans?|gop|romney|mccain|vance)\b/i.test(text) ? -1 : 1) * (/\b(lose|lost|loses)\b/i.test(text) ? -1 : 1)
    return { value: sign * partyLead, operator: sign < 0 ? flipped[operator] : operator }
}

function cMapFor({ varName, name }: StatisticChoice): string {
    if (/^pres_(\d{4}_margin|swing_)/.test(varName)) {
        return `cMap(data=${varName}, scale=linearScale(center=0), ramp=rampRdBu)`
    }
    if (/Change|Swing/.test(name)) {
        return `cMap(data=${varName}, scale=linearScale(center=0), ramp=rampPuOr)`
    }
    if (/^(population|density_|area$|traffic_fatalities$|traffic_ped_cyclist_fatalities$)/.test(varName) && !varName.includes('change')) {
        return `cMap(data=${varName}, scale=logScale(), ramp=rampUridis)`
    }
    return `cMap(data=${varName}, scale=linearScale(), ramp=rampUridis)`
}
