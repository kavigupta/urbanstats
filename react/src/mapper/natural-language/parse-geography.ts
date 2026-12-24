import used_geographies from '../../data/mapper/used_geographies'
import universe_data_source_country from '../../data/universe_data_source_country'
import universes_ordered from '../../data/universes_ordered'

type GeographyKind = typeof used_geographies[number]
type Universe = typeof universes_ordered[number]
type Country = 'USA' | 'Canada' | 'Australia' | 'intl'

const usStateAbbrevs = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' }
const caProvinceAbbrevs = { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', ON: 'Ontario', QC: 'Quebec', SK: 'Saskatchewan', PEI: 'Prince Edward Island' }
const auStateAbbrevs = { NSW: 'New South Wales', QLD: 'Queensland', ACT: 'Australian Capital Territory', NT: 'Northern Territory', TAS: 'Tasmania', VIC: 'Victoria' }

// Abbreviations are case sensitive so "in" and "or" aren't states
const universeAliases: { alias: string, universe: string, caseSensitive: boolean }[] = [
    ...universes_ordered.map(universe => ({ alias: universe.replace(/, (USA|Canada|Australia)$/g, ''), universe, caseSensitive: false })),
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

type GeographyKindFn = (decade: string) => string
type KindByCountry = Partial<Record<Country, GeographyKind | GeographyKindFn>>

// [pattern, kind by country (intl = any other universe), universe implied when none is given]
const kindPatterns: [RegExp, KindByCountry, Universe?][] = [
    [/congressional districts? (?:in|from|of) the (\d{4})s/, { USA: decade => `Congressional District (${decade}s)` }, 'USA'],
    [/(\d{4})s congressional districts?/, { USA: decade => `Congressional District (${decade}s)` }, 'USA'],
    [/state house districts?|state assembly districts?|assembly districts?|lower house districts?/, { USA: 'State House District', Australia: 'AU State Lower House District' }],
    [/state senate districts?|upper house regions?/, { USA: 'State Senate District', Australia: 'AU State Upper House Region' }],
    [/ridings?/, { Canada: 'CA Riding' }, 'Canada'],
    [/federal electorates?|electorates?/, { Australia: 'AU Federal Electorate' }, 'Australia'],
    [/congressional districts?|house districts?|electoral districts?/, { USA: 'Congressional District', Canada: 'CA Riding', Australia: 'AU Federal Electorate' }],
    [/school districts?/, { USA: 'School District' }, 'USA'],
    [/judicial districts?/, { USA: 'Judicial District' }, 'USA'],
    [/judicial circuits?/, { USA: 'Judicial Circuit' }, 'USA'],
    [/media markets?|tv markets?|dmas?/, { USA: 'Media Market' }, 'USA'],
    [/hospital referral regions?|hrrs?/, { USA: 'Hospital Referral Region' }, 'USA'],
    [/hospital service areas?/, { USA: 'Hospital Service Area' }, 'USA'],
    [/native areas?|reservations?|tribal lands?/, { USA: 'Native Area' }, 'USA'],
    [/combined statistical areas?|csas?/, { USA: 'CSA' }, 'USA'],
    [/metropolitan statistical areas?|metropolitan areas?|metro areas?|metros?|msas?|cmas?/, { USA: 'MSA', Canada: 'CA CMA', Australia: 'AU Significant Urban Area', intl: 'Metropolitan Cluster' }],
    [/urban areas?/, { USA: 'Urban Area' }, 'USA'],
    [/urban cent(?:er|re)s?/, { intl: 'Urban Center' }, 'world'],
    [/county subdivisions?|ccds?|townships?/, { USA: 'CCD' }, 'USA'],
    [/census subdivisions?/, { Canada: 'CA Census Subdivision' }, 'Canada'],
    [/census divisions?/, { Canada: 'CA Census Division' }, 'Canada'],
    [/population cent(?:er|re)s?/, { Canada: 'CA Population Center' }, 'Canada'],
    [/lgas?|local government areas?/, { Australia: 'AU LGA' }, 'Australia'],
    [/sa2s?/, { Australia: 'AU SA2' }, 'Australia'],
    [/counties|county/, { USA: 'County', Canada: 'CA Census Division', Australia: 'AU LGA' }, 'USA'],
    [/zip codes?|zips?|zctas?|postcodes?|postal codes?/, { USA: 'ZIP', Australia: 'AU Postcode' }],
    [/neighbou?rhoods?/, { USA: 'Neighborhood', Australia: 'AU Suburb' }, 'USA'],
    [/suburbs?/, { Australia: 'AU Suburb' }, 'Australia'],
    [/cities|city|towns?|municipalities|places/, { USA: 'City', Canada: 'CA Census Subdivision', Australia: 'AU Significant Urban Area', intl: 'Urban Center' }],
    [/provinces?/, { intl: 'Subnational Region' }, 'Canada'],
    [/states?|territories|subnational regions?|regions?/, { intl: 'Subnational Region' }, 'USA'],
    [/countries|country|nations?/, { intl: 'Country' }, 'world'],
    [/continents?/, { intl: 'Continent' }, 'world'],
]

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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

interface Span { start: number, end: number }

export interface ParsedGeography {
    geographies: { universe: Universe, geographyKind: GeographyKind }[]
    /** The query without the words that named the geography */
    rest: string
}

export function parseGeography(query: string): ParsedGeography {
    const spans: Span[] = []
    const taken = ({ start, end }: Span): boolean => spans.some(span => start < span.end && end > span.start)

    const universeMatches: (Span & { universe: string })[] = []
    for (const { alias, universe, caseSensitive } of universeAliases) {
        for (const match of query.matchAll(new RegExp(`(?<![\\w.])${escapeRegex(alias)}(?![\\w])`, caseSensitive ? 'g' : 'gi'))) {
            universeMatches.push({ start: match.index, end: match.index + match[0].length, universe })
        }
    }
    // Longest first; on a tie prefer the US state (Georgia, Washington)
    universeMatches.sort((a, b) => (b.end - b.start) - (a.end - a.start) || Number(isSubdivision(b.universe)) - Number(isSubdivision(a.universe)))
    const universeSpans: typeof universeMatches = []
    for (const match of universeMatches) {
        if (!taken(match)) {
            spans.push(match)
            universeSpans.push(match)
        }
    }
    const universes = [...new Set(universeSpans.sort((a, b) => a.start - b.start).map(({ universe }) => universe))]

    const lower = query.toLowerCase()
    let kindMatch: (Span & { byCountry: KindByCountry, impliedUniverse?: Universe, decade: string | undefined }) | undefined
    for (const [pattern, byCountry, impliedUniverse] of kindPatterns) {
        for (const match of lower.matchAll(new RegExp(`(?<![\\w])(?:${pattern.source})(?![\\w])`, 'g'))) {
            const span = { start: match.index, end: match.index + match[0].length }
            if (!taken(span)) {
                kindMatch = { ...span, byCountry, impliedUniverse, decade: match[1] }
                break
            }
        }
        if (kindMatch !== undefined) {
            break
        }
    }
    if (kindMatch !== undefined) {
        spans.push(kindMatch)
        const before = /(south american|north american|\w+)\s+$/.exec(lower.slice(0, kindMatch.start))
        if (before !== null && before[1] in demonyms && universes.length === 0) {
            universes.push(demonyms[before[1]])
            spans.push({ start: kindMatch.start - before[0].length, end: kindMatch.start })
        }
    }

    if (universes.length === 0) {
        const countries = Object.keys(kindMatch?.byCountry ?? {}).filter(country => country !== 'intl')
        universes.push(kindMatch?.impliedUniverse ?? (countries.length === 1 ? countries[0] : 'USA'))
    }

    const geographies = universes.map((universe) => {
        let kind: string | GeographyKindFn | undefined = kindMatch === undefined ? undefined : kindMatch.byCountry[countryOf(universe)] ?? kindMatch.byCountry.intl
        if (typeof kind === 'function') {
            kind = kind(kindMatch!.decade!)
        }
        return {
            universe: universe as Universe,
            geographyKind: (used_geographies as readonly string[]).includes(kind ?? '') ? kind as GeographyKind : defaultKind(universe),
        }
    })

    let rest = ''
    let last = 0
    for (const span of [...spans].sort((a, b) => a.start - b.start)) {
        rest += `${query.slice(last, span.start)} `
        last = span.end
    }
    rest += query.slice(last)
    rest = rest.replaceAll(/\b(in|of|by|across|for|map|show|me|the|within|among|from)\b/gi, ' ').replaceAll(/[,']/g, ' ').replaceAll(/\s+/g, ' ').trim()
    return { geographies, rest }
}
