import './util/fetch'

import assert from 'assert/strict'
import { test } from 'node:test'

import { loadDescribeMap } from '../src/mapper/natural-language/describe-map'
import { ConditionOperator, parseConditions } from '../src/mapper/natural-language/parse-conditions'
import { parseGeography } from '../src/mapper/natural-language/parse-geography'
import { mapUSSFromString } from '../src/mapper/settings/map-uss'
import { MapSettings } from '../src/mapper/settings/utils'
import { toStatement } from '../src/urban-stats-script/ast'
import { unparse } from '../src/urban-stats-script/parser'
import { UnitSettings } from '../src/utils/quantity'

const describeMap = await loadDescribeMap()

const imperial: UnitSettings = { useImperial: true, temperatureUnit: 'fahrenheit' }
const metric: UnitSettings = { useImperial: false, temperatureUnit: 'celsius' }

const linear = (data: string): string => `cMap(data=${data}, scale=linearScale(), ramp=rampUridis)`
const log = (data: string): string => `cMap(data=${data}, scale=logScale(), ramp=rampUridis)`
const partisan = (data: string): string => `cMap(data=${data}, scale=linearScale(center=0), ramp=rampRdBu)`
const change = (data: string): string => `cMap(data=${data}, scale=linearScale(center=0), ramp=rampPuOr)`

const print = (uss: MapSettings['script']['uss']): string => unparse(toStatement(uss))
// Reparsed because a negative number prints differently once the settings have converted it to a constant
const formatted = (uss: MapSettings['script']['uss']): string => print(mapUSSFromString(print(uss)))

const mapTest = (testFn: typeof test.skip) => (query: string, geographies: string[], condition: string, cMap: string, units: UnitSettings = imperial): void => {
    void testFn(`${query}${units === metric ? ' (metric)' : ''}`, () => {
        const description = describeMap(query, units)
        assert.deepEqual(description.unmatchedConditions, [])
        assert.ok(description.matched)
        const settings = description.settings(description.choices[0])
        assert.deepEqual(settings.geographies.map(({ universe, geographyKind }) => `${geographyKind} in ${universe}`), geographies)
        assert.equal(formatted(settings.script.uss), formatted(mapUSSFromString(`customNode("");\ncondition (${condition})\n${cMap}`)))
    })
}

const testMap = mapTest(test)
// Queries that currently give the wrong map, with the map they should give
const skipMap = mapTest(test.skip)

// Statistics and scales
testMap('population', ['Subnational Region in USA'], 'true', log('population'))
testMap('population density by state', ['Subnational Region in USA'], 'true', log('density_pw_1km'))
testMap('2010 population by county', ['County in USA'], 'true', log('population_2010'))
testMap('population growth in Florida cities', ['City in Florida, USA'], 'true', change('population_change_2010_2020'))
testMap('trump vote in Pennsylvania counties', ['County in Pennsylvania, USA'], 'true', partisan('pres_2024_margin'))
testMap('2016 presidential election by county', ['County in USA'], 'true', partisan('pres_2016_margin'))
testMap('swing from 2016 to 2020 by county', ['County in USA'], 'true', partisan('pres_swing_2016_2020'))
testMap('homes built before 1970 in MA cities', ['City in Massachusetts, USA'], 'true', linear('built_pre_1970'))
testMap('distance to nearest hospital by county', ['County in USA'], 'true', linear('hospital_mean_dist'))

// Geographies
testMap('poverty rate in california zip codes', ['ZIP in California, USA'], 'true', linear('poverty'))
testMap('bike commuting in OR cities', ['City in Oregon, USA'], 'true', linear('commute_bike'))
testMap('hot days in AZ', ['County in Arizona, USA'], 'true', linear('hot_days'))
testMap('income in DC neighborhoods', ['Neighborhood in District of Columbia, USA'], 'true', linear('median_household_income_usd'))
testMap('how hilly are cities in West Virginia', ['City in West Virginia, USA'], 'true', linear('hilliness'))
testMap('elevation in Colorado and Utah counties', ['County in Colorado, USA', 'County in Utah, USA'], 'true', linear('elevation'))
testMap('diabetes in the US by congressional district', ['Congressional District in USA'], 'true', linear('diabetes'))
testMap('congressional districts from the 1890s by population', ['Congressional District (1890s) in USA'], 'true', log('population'))
testMap('rent burden in metro areas', ['MSA in USA'], 'true', linear('rent_over_40_percent'))
testMap('air pollution among british metros', ['Metropolitan Cluster in United Kingdom'], 'true', linear('pm25_pollution'))
testMap('pop density in urban centers in India', ['Urban Center in India'], 'true', log('density_pw_1km'))
testMap('population density in canadian provinces', ['Subnational Region in Canada'], 'true', log('density_pw_1km'))
testMap('french speakers in Quebec ridings', ['CA Riding in Quebec, Canada'], 'true', linear('french_at_home'))
testMap('catholics in australian lgas', ['AU LGA in Australia'], 'true', linear('religion_catholic'))
testMap('population by country', ['Country in world'], 'true', log('population'))
testMap('asian countries population', ['Country in Asia'], 'true', log('population'))
testMap('asian population in California counties', ['County in California, USA'], 'true', linear('asian'))

// Filters
testMap('obesity in Texas counties with over 100k people', ['County in Texas, USA'], 'population > 100000', linear('obesity'))
testMap('median household income in ohio counties where population > 10k', ['County in Ohio, USA'], 'population > 10000', linear('median_household_income_usd'))
testMap('smoking in counties with fewer than 5,000 people', ['County in USA'], 'population < 5000', linear('smoking'))
testMap('racial segregation in urban areas with population above 1 million', ['Urban Area in USA'], 'population > 1000000', linear('segregation'))
testMap('obesity in counties with population over 100k and median income under 50k', ['County in USA'], 'population > 100000 & median_household_income_usd < 50000', linear('obesity'))
testMap('cities with more than 100k people', ['City in USA'], 'population > 100000', log('population'))
testMap('counties with over 30% renters', ['County in USA'], 'renter > 0.3', linear('renter'))
testMap('obesity in counties where trump won by over 20', ['County in USA'], 'pres_2024_margin < -0.2', linear('obesity'))
testMap('obesity in counties where trump lost by over 20', ['County in USA'], 'pres_2024_margin > 0.2', linear('obesity'))
testMap('obesity in counties where trump got under 40%', ['County in USA'], 'pres_2024_margin > 0.2', linear('obesity'))
testMap('obesity in counties where biden won by at least 10 points', ['County in USA'], 'pres_2020_margin >= 0.1', linear('obesity'))

// Units in filters
testMap('transit among counties with density over 1k', ['County in USA'], 'density_pw_1km > 386.102', linear('commute_transit'))
testMap('transit among counties with density over 1k', ['County in USA'], 'density_pw_1km > 1000', linear('commute_transit'), metric)
testMap('poverty in counties with density above 1000 per square km', ['County in USA'], 'density_pw_1km > 1000', linear('poverty'))
testMap('snowfall in counties where high temp < 50', ['County in USA'], 'high_temp < 50', linear('snowfall'))
testMap('snowfall in counties where high temp < 10', ['County in USA'], 'high_temp < 50', linear('snowfall'), metric)
testMap('snowfall in counties where high temp is under 10 celsius', ['County in USA'], 'high_temp < 50', linear('snowfall'))
testMap('cancer in counties where commute time is over 1 hour', ['County in USA'], 'commute_time_median > 60', linear('cancer'))

skipMap('transit among counties with density over 1k or under 200', ['County in USA'], 'density_pw_1km > 386.102 | density_pw_1km < 77.2204', linear('commute_transit'))
skipMap('transit among counties with density over 200 and under 1k', ['County in USA'], 'density_pw_1km > 77.2204 & density_pw_1km < 386.102', linear('commute_transit'))
skipMap('obesity in counties with population between 10k and 50k', ['County in USA'], 'population >= 10000 & population <= 50000', linear('obesity'))
skipMap('uninsured in counties where elevation is above 5000 feet', ['County in USA'], 'elevation > 1524', linear('uninsured'))
skipMap('cancer in counties where commute time is over half an hour', ['County in USA'], 'commute_time_median > 30', linear('cancer'))
skipMap('hh income by county', ['County in USA'], 'true', linear('median_household_income_usd'))
skipMap('air pollution among british metropolitan clusters', ['Metropolitan Cluster in United Kingdom'], 'true', linear('pm25_pollution'))
skipMap('gas heat in new england', ['Connecticut', 'Maine', 'Massachusetts', 'New Hampshire', 'Rhode Island', 'Vermont'].map(state => `County in ${state}, USA`), 'true', linear('utility_gas'))

void test('every comparison wording', () => {
    const wordings: Record<ConditionOperator, string[]> = {
        '>': ['more than', 'greater than', 'higher than', 'larger than', 'bigger than', 'over', 'above', 'exceeding', '>'],
        '>=': ['at least', '>='],
        '<': ['fewer than', 'less than', 'lower than', 'smaller than', 'under', 'below', '<'],
        '<=': ['at most', '<='],
    }
    for (const [operator, words] of Object.entries(wordings)) {
        for (const word of words) {
            assert.deepEqual(parseConditions(`rain where area ${word} 5`).conditions.map(condition => condition.operator), [operator], word)
        }
    }
})

void test('every number format', () => {
    const numbers: [string, number][] = [['1,234,567', 1234567], ['0.5', 0.5], ['$80k', 80e3], ['3 thousand', 3e3], ['1.5m', 1.5e6], ['2 billion', 2e9]]
    for (const [written, value] of numbers) {
        assert.deepEqual(parseConditions(`rain where area > ${written}`).conditions.map(condition => condition.value), [value], written)
    }
})

void test('geography names that are also other words', () => {
    // "in" and "or" aren't Indiana and Oregon
    assert.deepEqual(parseGeography('bus or subway in counties'), { geographies: [{ universe: 'USA', geographyKind: 'County' }], rest: 'bus or subway' })
    assert.equal(parseGeography('population in Georgia').geographies[0].universe, 'Georgia, USA')
    assert.equal(parseGeography('population in the country of Georgia').geographies[0].universe, 'Georgia')
})

void test('a county is whatever the country calls one', () => {
    assert.deepEqual(parseGeography('counties in Ontario and Ohio and Victoria').geographies, [
        { universe: 'Ontario, Canada', geographyKind: 'CA Census Division' },
        { universe: 'Ohio, USA', geographyKind: 'County' },
        { universe: 'Victoria, Australia', geographyKind: 'AU LGA' },
    ])
})

void test('offers choices when no statistic matches', () => {
    const { matched, choices } = describeMap('unicorn sightings by county', imperial)
    assert.equal(matched, false)
    assert.equal(choices.length, 4)
})

void test('a statistic the country lacks is not matched', () => {
    assert.equal(describeMap('divorce rate by county', imperial).matched, true)
    assert.equal(describeMap('divorce rate in the UK', imperial).matched, false)
})

void test.skip('housing per person, which Australia lacks, is not matched', () => {
    assert.equal(describeMap('housing units per person in australia', imperial).matched, false)
})

void test('reports a filter that matches no statistic, and maps without it', () => {
    const { matched, conditions, unmatchedConditions } = describeMap('obesity in counties with unicorn sightings over 5', imperial)
    assert.equal(matched, true)
    assert.deepEqual(conditions, [])
    assert.deepEqual(unmatchedConditions, ['with unicorn sightings over 5'])
})
