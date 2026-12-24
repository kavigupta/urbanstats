import geography_data_source_country from '../../data/geography_data_source_country'
import used_geographies from '../../data/mapper/used_geographies'
import universe_data_source_country from '../../data/universe_data_source_country'
import universes_ordered from '../../data/universes_ordered'
import { pluralize } from '../../utils/text'

import { anyToken, beamSearch, bind, oneOf, Parser, phrase, Phrase, pure, tokenize } from './beam'

type GeographyKind = typeof used_geographies[number]
type Universe = typeof universes_ordered[number]
type Country = 'USA' | 'Canada' | 'Australia' | 'intl'

const usStateAbbrevs = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' }
const caProvinceAbbrevs = { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', ON: 'Ontario', QC: 'Quebec', SK: 'Saskatchewan', PEI: 'Prince Edward Island' }
const auStateAbbrevs = { NSW: 'New South Wales', QLD: 'Queensland', ACT: 'Australian Capital Territory', NT: 'Northern Territory', TAS: 'Tasmania', VIC: 'Victoria' }

// Abbreviations are case sensitive so "in" and "or" aren't states
const universeAliases: { alias: string, universe: string, caseSensitive: boolean }[] = [
    ...universes_ordered.map(universe => ({ alias: universe.replace(/, (USA|Canada|Australia)$/g, ''), universe, caseSensitive: false })),
    ...universes_ordered.flatMap((universe) => {
        const subdivision = /^(.*), (USA|Canada|Australia)$/.exec(universe)
        if (subdivision === null) {
            return []
        }
        const [, name, country] = subdivision
        const word = country === 'Canada' ? 'province' : 'state'
        return [`${name} ${word}`, `${word} of ${name}`].map(alias => ({ alias, universe, caseSensitive: false }))
    }),
    ...[['U.S.', 'USA'], ['united states', 'USA'], ['america', 'USA'], ['nationwide', 'USA'], ['worldwide', 'world'], ['globally', 'world'],
        ['washington dc', 'District of Columbia, USA'], ['washington d.c.', 'District of Columbia, USA'], ['D.C.', 'District of Columbia, USA'],
        ['country of georgia', 'Georgia'], ['britain', 'United Kingdom']].map(([alias, universe]) => ({ alias, universe, caseSensitive: false })),
    ...[['US', 'USA'], ['DC', 'District of Columbia, USA'], ['UK', 'United Kingdom']].map(([alias, universe]) => ({ alias, universe, caseSensitive: true })),
    ...Object.entries(usStateAbbrevs).map(([alias, name]) => ({ alias, universe: `${name}, USA`, caseSensitive: true })),
    ...Object.entries(caProvinceAbbrevs).map(([alias, name]) => ({ alias, universe: `${name}, Canada`, caseSensitive: true })),
    ...Object.entries(auStateAbbrevs).map(([alias, name]) => ({ alias, universe: `${name}, Australia`, caseSensitive: true })),
]

// Only read as a universe right before a geography kind, so "asian population" stays a statistic
const demonyms: Record<string, Universe> = { 'american': 'USA', 'canadian': 'Canada', 'australian': 'Australia', 'european': 'Europe', 'african': 'Africa', 'asian': 'Asia', 'south american': 'South America', 'north american': 'North America', 'indian': 'India', 'chinese': 'China', 'mexican': 'Mexico', 'brazilian': 'Brazil', 'german': 'Germany', 'french': 'France', 'japanese': 'Japan', 'british': 'United Kingdom', 'russian': 'Russia', 'spanish': 'Spain', 'italian': 'Italy' }

// Besides each kind's own name. Plurals and "centre" spellings are added below.
const kindSynonyms: Partial<Record<GeographyKind, string[]>> = {
    'County': ['parish'],
    'MSA': ['metropolitan statistical area', 'metropolitan area', 'metro area', 'metro', 'cbsa'],
    'CSA': ['combined statistical area'],
    'Urban Area': ['ua'],
    'ZIP': ['zip code', 'zcta', 'postal code'],
    'CCD': ['county subdivision', 'township'],
    'City': ['town', 'municipality', 'place'],
    'Neighborhood': ['neighbourhood'],
    'Congressional District': ['house district', 'electoral district', 'cd'],
    'State House District': ['state assembly district', 'assembly district', 'lower house district'],
    'State Senate District': ['upper house district'],
    'Native Area': ['reservation', 'tribal land'],
    'County Cross CD': ['county cross congressional district'],
    'Hospital Referral Region': ['hrr'],
    'Hospital Service Area': ['hsa'],
    'Media Market': ['tv market', 'dma'],
    'CA Census Subdivision': ['csd'],
    'CA CMA': ['census metropolitan area'],
    'CA Riding': ['federal riding'],
    'AU LGA': ['local government area'],
    'AU SA2': ['statistical area level 2'],
    'AU Significant Urban Area': ['sua'],
    'AU UCL': ['urban centre and locality'],
    'AU Federal Electorate': ['electorate'],
    'AU State Upper House Region': ['upper house region'],
    'Country': ['nation'],
    'Subnational Region': ['state', 'province', 'territory', 'region'],
    'Urban Center': ['uc'],
    'Metropolitan Cluster': ['metro cluster', 'mc'],
}

function namesOf(kind: GeographyKind): string[] {
    const historical = /^(.*) \((\d{4}s)\)$/.exec(kind)
    if (historical !== null) {
        const [, base, decade] = historical
        return namesOf(base as GeographyKind).flatMap(name => [
            `${name} (${decade})`,
            `${decade} ${name}`,
            ...['in', 'from', 'of'].flatMap(word => [`${name} ${word} ${decade}`, `${name} ${word} the ${decade}`]),
        ])
    }
    const names = [kind, kind.replaceAll(/^(CA|AU) /g, ''), kind.replaceAll(/^(\d+)M /g, '$1 million '), kind.replaceAll(/^(\d+)B /g, '$1 billion '), ...kindSynonyms[kind] ?? []]
    return names.flatMap(name => [name, pluralize(name)]).flatMap(name => [name, name.replaceAll(/(c)enter/gi, '$1entre')])
}

const continents = ['Africa', 'Asia', 'Europe', 'North America', 'Oceania', 'South America']
const defaultSubdivisionKind: Record<Country, GeographyKind> = { USA: 'County', Canada: 'CA Census Division', Australia: 'AU LGA', intl: 'Subnational Region' }

export function countryOf(universe: string): Country {
    return (universe_data_source_country as Record<string, Country | undefined>)[universe] ?? 'intl'
}

const isSubdivision = (universe: string): boolean => /, (USA|Canada|Australia)$/.test(universe)

function defaultKind(universe: string): GeographyKind {
    if (isSubdivision(universe)) {
        return defaultSubdivisionKind[countryOf(universe)]
    }
    return universe === 'world' || continents.includes(universe) ? 'Country' : 'Subnational Region'
}

// Each row is one kind of place, by the name each country's data has for it. A kind in several rows is translated by the first.
const equivalentKinds: Partial<Record<Country, GeographyKind>>[] = [
    { USA: 'County', Canada: 'CA Census Division', Australia: 'AU LGA' },
    { USA: 'MSA', Canada: 'CA CMA', Australia: 'AU Significant Urban Area', intl: 'Metropolitan Cluster' },
    { USA: 'CSA', Canada: 'CA CMA', Australia: 'AU Significant Urban Area', intl: 'Metropolitan Cluster' },
    { USA: 'City', Canada: 'CA Census Subdivision', Australia: 'AU Significant Urban Area', intl: 'Urban Center' },
    { USA: 'Urban Area', Canada: 'CA Population Center', Australia: 'AU UCL', intl: 'Urban Center' },
    { USA: 'CCD', Canada: 'CA Census Subdivision', Australia: 'AU SA2' },
    { USA: 'ZIP', Australia: 'AU Postcode' },
    { USA: 'Neighborhood', Australia: 'AU Suburb' },
    { USA: 'Congressional District', Canada: 'CA Riding', Australia: 'AU Federal Electorate' },
    { USA: 'State House District', Australia: 'AU State Lower House District' },
    { USA: 'State Senate District', Australia: 'AU State Upper House Region' },
]

function kindCountry(kind: GeographyKind): Country | undefined {
    return (geography_data_source_country as Record<string, Country | undefined>)[kind]
}

function existsIn(kind: GeographyKind, universe: string): boolean {
    if (kind === 'Continent') {
        return universe === 'world' || continents.includes(universe)
    }
    if (kind === 'Country') {
        return !isSubdivision(universe)
    }
    return kindCountry(kind) === undefined || kindCountry(kind) === countryOf(universe)
}

/** The kind to map in a universe for the kind the user named, which may be another country's */
export function normalizeKind(kind: GeographyKind | undefined, universe: string): GeographyKind {
    if (kind === undefined) {
        return defaultKind(universe)
    }
    if (existsIn(kind, universe)) {
        return kind
    }
    const current = kind.replaceAll(/ \(\d{4}s\)$/g, '')
    return equivalentKinds.find(row => Object.values(row).includes(current as GeographyKind))?.[countryOf(universe)] ?? defaultKind(universe)
}

const place = phrase(universeAliases.map(({ alias, universe, caseSensitive }) => ({ text: alias, caseSensitive, value: universe })))
const demonym = phrase(Object.entries(demonyms).map(([text, universe]) => ({ text, caseSensitive: false, value: universe })))
const kindName = phrase(used_geographies.flatMap(kind => [...new Set(namesOf(kind))].map(text => ({ text, caseSensitive: false, value: kind }))))

const scores = {
    // Every name costs something, so one long name beats several short ones
    name: -0.5,
    placeWord: 1,
    // More than a place's, for "New York | state house districts" over "New York state | house districts"
    kindWord: 1.1,
    // Georgia and Washington
    subdivision: 0.01,
}

/** What a kind scores for coming next, on top of its words */
interface Lead { singular: number, plural: number }

// "by county", but "in counties": in "in Washington state" or "country of Georgia", the singular is part of a name
const leads: Record<'beginning' | 'by' | 'in' | 'among' | 'other', Lead> = {
    beginning: { singular: 0, plural: 5 },
    by: { singular: 10, plural: 10 },
    in: { singular: 0, plural: 10 },
    among: { singular: 0, plural: 10 },
    other: { singular: 0, plural: 0 },
}

const beamWidth = 32

interface State {
    places: Phrase<string>[]
    /** Used only if there are no places */
    demonym: Phrase<Universe> | undefined
    kind: Phrase<GeographyKind> | undefined
    lead: Lead
}

const isPlural = (kind: string): boolean => /s\)?$/i.test(kind)

function readPlace(state: State): Parser<State> {
    const read = bind(place, found => pure(
        { ...state, places: [...state.places, found] },
        scores.name + scores.placeWord * found.words + (isSubdivision(found.value) ? scores.subdivision : 0),
    ))
    return oneOf(read, bind(anyToken, ({ text }) => /^the$/i.test(text) ? read : () => []))
}

function readKind(state: State): Parser<State> {
    if (state.kind !== undefined) {
        return () => []
    }
    const read = (before: State): Parser<State> => bind(kindName, kind => pure(
        { ...before, kind, lead: leads.other },
        scores.name + scores.kindWord * kind.words + (isPlural(kind.text) ? state.lead.plural : state.lead.singular),
    ))
    return oneOf(
        read(state),
        bind(demonym, found => bind(pure({ ...state, demonym: found }, scores.name + scores.placeWord * found.words), read)),
    )
}

function skipWord(state: State): Parser<State> {
    return bind(anyToken, ({ text }) => {
        if (/^(and|,)$/i.test(text)) {
            return pure(state, 0)
        }
        const word = text.toLowerCase()
        return pure({ ...state, lead: word === 'by' || word === 'in' || word === 'among' ? leads[word] : leads.other }, 0)
    })
}

/** The universes and the kind as written, whether or not they go together */
function findGeography(query: string): { universes: string[], kind: GeographyKind | undefined, rest: string } {
    const { places, demonym: foundDemonym, kind } = beamSearch<State>(
        tokenize(query),
        { places: [], demonym: undefined, kind: undefined, lead: leads.beginning },
        state => oneOf(readPlace(state), readKind(state), skipWord(state)),
        beamWidth,
    )
    const universePhrases = places.length > 0 || foundDemonym === undefined ? places : [foundDemonym]
    const universes = [...new Set(universePhrases.map(({ value }) => value))]
    if (universes.length === 0 && kind !== undefined && /^province/i.test(kind.text)) {
        universes.push('Canada')
    }

    let rest = ''
    let last = 0
    for (const { start, end } of [...universePhrases, ...kind === undefined ? [] : [kind]].sort((a, b) => a.start - b.start)) {
        rest += `${query.slice(last, start)} `
        last = end
    }
    rest += query.slice(last)
    rest = rest.replaceAll(/\b(in|of|by|across|for|map|show|me|the|within|among|from)\b/gi, ' ').replaceAll(/[,']/g, ' ').replaceAll(/\s+/g, ' ').trim()
    return { universes, kind: kind?.value, rest }
}

function impliedUniverse(kind: GeographyKind | undefined): string {
    if (kind === undefined || kind === 'Subnational Region') {
        return 'USA'
    }
    return kindCountry(kind) ?? 'world'
}

export interface ParsedGeography {
    geographies: { universe: Universe, geographyKind: GeographyKind }[]
    /** The query without the words that named the geography */
    rest: string
}

export function parseGeography(query: string): ParsedGeography {
    const { universes, kind, rest } = findGeography(query)
    return {
        geographies: (universes.length === 0 ? [impliedUniverse(kind)] : universes)
            .map(universe => ({ universe: universe as Universe, geographyKind: normalizeKind(kind, universe) })),
        rest,
    }
}
