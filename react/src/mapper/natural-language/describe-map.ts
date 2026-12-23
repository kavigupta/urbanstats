import statistic_data_source_country from '../../data/statistic_data_source_country'
import statistic_unit_list from '../../data/statistic_unit_list'
import statistic_variables_info from '../../data/statistic_variables_info'
import { rawStatsTree } from '../../data/statistics_tree'
import { fromReaderUnits, UnitSettings } from '../../utils/quantity'
import { UnitType, unitTypeToStoredUnit } from '../../utils/unit'
import { mapUSSFromString } from '../settings/map-uss'
import { defaultSettings, MapSettings } from '../settings/utils'

import { ConditionOperator, parseConditions } from './parse-conditions'
import { countryOf, parseGeography } from './parse-geography'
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
const familyOf = (name: string): string => name.replace(/\d{4}/g, '#')

const currentnessWeight = 0.1
// Below this best-phrase similarity, nothing matched; see the calibration in the commit that added it
const minSimilarity = 0.6

export interface MapCondition { statistic: StatisticChoice, operator: ConditionOperator, value: number, text: string }

export interface MapDescription {
    /** Best match first */
    choices: StatisticChoice[]
    /** False when even the best choice is a poor match, so it shouldn't be mapped without asking */
    matched: boolean
    conditions: MapCondition[]
    /** Condition phrases that matched no statistic */
    unmatchedConditions: string[]
    settings: (choice: StatisticChoice) => MapSettings
}

export type DescribeMap = (query: string, unitSettings: UnitSettings) => MapDescription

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

    const rank = (text: string, query: string, countries: string[]): { stat: Statistic, similarity: number }[] => {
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
        console.log(`Statistic search for "${text}"`, { expanded, tokens: tokenize(expanded), countries, minSimilarity })
        console.table(ranked.slice(0, 10).map(({ stat, similarity, bestPhrase, score }) => ({ varName: stat.varName, name: stat.name, bestPhrase, similarity, score })))
        return ranked
    }

    return (query, unitSettings) => {
        console.log('Describe a map: query', query)
        const { conditions: parsedConditions, rest: withoutConditions } = parseConditions(query)
        console.log('1. Filters', { conditions: parsedConditions, rest: withoutConditions })
        const { geographies, rest } = parseGeography(withoutConditions)
        console.log('2. Geography', { geographies, rest })
        const countries = [...new Set(geographies.map(({ universe }) => countryOf(universe)))]

        console.log('3. Statistic to map')
        const ranked = rank(rest, withoutConditions, countries)
        let choices: StatisticChoice[] = ranked.slice(0, 4).map(({ stat: { varName, name } }) => ({ varName, name }))
        let matched = ranked[0].similarity >= minSimilarity

        const conditions: MapCondition[] = []
        const unmatchedConditions: string[] = []
        for (const condition of parsedConditions) {
            console.log(`4. Statistic to filter on, for "${condition.text}"`)
            // Bare "people" embeds closest to the generation statistics ("old people")
            const statisticText = /^(people|persons|residents|inhabitants)$/i.test(condition.statistic) ? 'population' : condition.statistic
            const [best] = rank(statisticText, statisticText, countries)
            if (best.similarity < minSimilarity) {
                unmatchedConditions.push(condition.text)
                continue
            }
            const stored = unitTypeToStoredUnit(best.stat.unit)
            const isTime = stored.unit.dimensions.length === 1 && stored.unit.dimensions[0].baseUnit === 's'
            let value = condition.secondsPerUnit !== undefined && isTime
                ? condition.value * condition.secondsPerUnit / stored.toBaseUnits
                : fromReaderUnits(condition.value, stored, { ...unitSettings, ...condition.units })
            let operator = condition.operator
            if (best.stat.unit === 'democraticMargin') {
                ({ value, operator } = asDemocraticMargin(condition.text, value, operator))
            }
            // Rounded so conversions show 77, not 76.99999999999979, in the filter editor
            conditions.push({ statistic: { varName: best.stat.varName, name: best.stat.name }, operator, value: Number(value.toPrecision(6)), text: condition.text })
        }

        // "cities with more than 100k people" maps the statistic it filters on
        if (rest === '' && conditions.length > 0) {
            choices = [conditions[0].statistic]
            matched = true
        }

        console.log('5. Result', { choices, matched, conditions, unmatchedConditions })

        return {
            choices,
            matched,
            conditions,
            unmatchedConditions,
            settings: (choice) => {
                const conditionCode = conditions.map(({ statistic, operator, value }) => `${statistic.varName} ${operator} ${value}`).join(' & ') || 'true'
                // The shape the mapper's graphical editor reads, rather than a custom script
                const uss = `customNode("");\ncondition (${conditionCode})\n${cMapFor(choice)}`
                console.log(`6. USS\n${uss}`)
                return defaultSettings({ geographies, script: { uss: mapUSSFromString(uss) } })
            },
        }
    }
}

const flipped: Record<ConditionOperator, ConditionOperator> = { '>': '<', '>=': '<=', '<': '>', '<=': '>=' }

/**
 * A condition on a presidential election, as the stored Democratic lead. "trump got under 40%" is a
 * vote share, read as a two-party share since the data holds only the lead.
 */
function asDemocraticMargin(text: string, value: number, operator: ConditionOperator): { value: number, operator: ConditionOperator } {
    const isShare = /\b(got|gets|share|votes?|percent)\b/i.test(text) && !/\b(won|wins|lost|loses|leads?|led|margin)\b/i.test(text)
    const partyLead = isShare ? 2 * value - 1 : value
    const sign = (/\b(trump|republicans?|gop|romney|mccain|vance)\b/i.test(text) ? -1 : 1) * (/\b(lost|loses)\b/i.test(text) ? -1 : 1)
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
