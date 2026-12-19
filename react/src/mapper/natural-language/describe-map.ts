import statistic_data_source_country from '../../data/statistic_data_source_country'
import statistic_variables_info from '../../data/statistic_variables_info'
import { rawStatsTree } from '../../data/statistics_tree'
import { mapUSSFromString } from '../settings/map-uss'
import { defaultSettings, MapSettings } from '../settings/utils'

import { countryOf, parseGeography } from './parse-geography'
import { loadEmbedder } from './potion'
import { phrasesFor } from './stat-phrases'

export interface StatisticChoice { varName: string, name: string }

interface Statistic extends StatisticChoice {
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
            countries: countries === null ? null : [...countries],
            ...categoryOfColumn.get(variable.index)!,
        })
    }
    return [...byVarName.values()]
}

const asksAboutChange = /chang|growth|grow|grew|swing|shift|since|trend|declin|over time| to (19|20)\d{2}/i
const familyOf = (name: string): string => name.replace(/\d{4}/g, '#')

const currentnessWeight = 0.1

export type DescribeMap = (query: string) => { settings: (choice: StatisticChoice) => MapSettings, choices: StatisticChoice[] }

export async function loadDescribeMap(): Promise<DescribeMap> {
    const embed = await loadEmbedder()
    const corpus = statistics()
    const phraseVectors = corpus.map(stat => phrasesFor(stat).map(embed))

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

    return (query) => {
        const { geographies, rest } = parseGeography(query)
        const countries = [...new Set(geographies.map(({ universe }) => countryOf(universe)))]
        const queryVector = embed(rest)
        const choices = corpus
            .map((stat, index) => ({
                stat,
                score: Math.max(...phraseVectors[index].map(vector => vector.reduce((total, value, i) => total + value * queryVector[i], 0)))
                + currentnessWeight * currentness(stat, query),
            }))
            .filter(({ stat }) => stat.countries === null || countries.every(country => stat.countries!.includes(country)))
            .sort((a, b) => b.score - a.score)
            .slice(0, 4)
            .map(({ stat: { varName, name } }) => ({ varName, name }))
        return {
            choices,
            settings: choice => defaultSettings({ geographies, script: { uss: mapUSSFromString(cMapFor(choice)) } }),
        }
    }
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
