import { StatCol } from '../components/load-article'
import stats from '../data/statistic_list'
import statNames from '../data/statistic_name_list'
import statPaths from '../data/statistic_path_list'
import { rawStatsTree, dataSources } from '../data/statistics_tree'
import { DefaultMap } from '../utils/DefaultMap'

type RawStatEntry = (typeof rawStatsTree)[number]['contents'][number]['contents'][number]['stats_by_source'][number]['stats'][number]
type RawMetadataStatEntry = Extract<RawStatEntry, { kind: 'metadata' }>

export type DataStatPath = (typeof statPaths)[number]
export type MetadataStatPath = RawMetadataStatEntry['path']
export type StatPath = DataStatPath | MetadataStatPath
export type StatName = (typeof statNames)[number]

export type CategoryIdentifier = (typeof rawStatsTree)[number]['id']
export type GroupIdentifier = (typeof rawStatsTree)[number]['contents'][number]['id']
export type SubcategoryIdentifier = NonNullable<(typeof rawStatsTree)[number]['contents'][number]['subcategory']>['id']
export type Year = Exclude<(typeof rawStatsTree)[number]['contents'][number]['contents'][number]['year'], null>
export type DataSource = (typeof rawStatsTree)[number]['contents'][number]['contents'][number]['stats_by_source'][number]['stats'][number]['source']
export type SourceCategoryIdentifier = DataSource['category']
export type SourceIdentifier = DataSource['name']

/**
 * Categories don't hold their groups. `allGroups` is the tree in order, so narrowing it is a filter,
 * and `sectionsOf` regroups what's left.
 */
export interface Category {
    kind: 'Category'
    id: CategoryIdentifier
    name: string
    statPaths: Set<StatPath> // which StatPaths does this category contain
}

export interface Subcategory {
    kind: 'Subcategory'
    id: SubcategoryIdentifier
    name: string
    parent: Category
    statPaths: Set<StatPath> // which StatPaths does this subcategory contain
}

export interface Group {
    kind: 'Group'
    id: GroupIdentifier
    name: string
    contents: GroupYear[]
    parent: Category
    subcategory?: Subcategory
    years: Set<Year | null> // for which years does this group have data
    statPaths: Set<StatPath> // which StatPaths does this group contain
}

export interface GroupYear {
    year: Year | null
    stats: MultiSourceStatistic[]
    parent: Group
}

export interface MultiSourceStatistic {
    name: string
    indentedName?: string
    bySource: Statistic[]
}

interface BaseStatistic {
    source: DataSource
    path: StatPath
    name: string
    parent: GroupYear
}

export interface DataStatistic extends BaseStatistic {
    kind: 'data'
    path: DataStatPath
    name: StatName
    statcol: StatCol
}

export interface MetadataStatistic extends BaseStatistic {
    kind: 'metadata'
    path: MetadataStatPath
    metadataIndex: number
}

export type Statistic = DataStatistic | MetadataStatistic

export const statsTree: Category[] = rawStatsTree.map(category => ({
    kind: 'Category',
    id: category.id,
    name: category.name,
    statPaths: new Set(), // set below
} satisfies Category))

export const allGroups: Group[] = rawStatsTree.flatMap((category, categoryIndex) => {
    // A run of groups tagged with the same subcategory is that subcategory
    let subcategory: Subcategory | undefined
    return category.contents.map((group) => {
        if (group.subcategory === null) {
            subcategory = undefined
        }
        else if (subcategory?.id !== group.subcategory.id) {
            subcategory = {
                kind: 'Subcategory',
                id: group.subcategory.id,
                name: group.subcategory.name,
                parent: statsTree[categoryIndex],
                statPaths: new Set(), // set below
            }
        }
        return {
            kind: 'Group',
            id: group.id,
            name: group.name,
            contents: group.contents.map(({ year, stats_by_source }) => ({
                year,
                stats: stats_by_source.map(({ name, indentedName, stats: s }) => ({
                    name,
                    indentedName: indentedName ?? undefined,
                    bySource: s.map((stat) => {
                        switch (stat.kind) {
                            case 'data':
                                return {
                                    kind: 'data',
                                    source: stat.source,
                                    path: statPaths[stat.column],
                                    name: statNames[stat.column],
                                    statcol: stats[stat.column],
                                    parent: undefined as unknown as GroupYear, // set below
                                } satisfies DataStatistic
                            case 'metadata':
                                return {
                                    kind: 'metadata',
                                    source: stat.source,
                                    path: stat.path,
                                    name,
                                    metadataIndex: stat.metadata_index,
                                    parent: undefined as unknown as GroupYear, // set below
                                } satisfies MetadataStatistic
                        }
                    }),
                } satisfies MultiSourceStatistic)),
                parent: undefined as unknown as Group, // set below
            } satisfies GroupYear)),
            parent: statsTree[categoryIndex],
            subcategory,
            years: new Set(group.contents.map(({ year }) => year)),
            statPaths: new Set(), // set below
        } satisfies Group
    })
})

// For a given year, what statpaths does it include
export const yearStatPaths = new DefaultMap<Year, Set<StatPath>>(() => new Set())

// Build references
for (const group of allGroups) {
    for (const yearGroup of group.contents) {
        yearGroup.parent = group
        for (const statsBySource of yearGroup.stats) {
            for (const stat of statsBySource.bySource) {
                stat.parent = yearGroup
                group.statPaths.add(stat.path)
                group.subcategory?.statPaths.add(stat.path)
                group.parent.statPaths.add(stat.path)
                if (yearGroup.year !== null) {
                    yearStatPaths.get(yearGroup.year).add(stat.path)
                }
            }
        }
    }
}

function sortYears(year1: Year, year2: Year): number {
    return year2 - year1
}

export const allSubcategories = Array.from(new Set(allGroups.flatMap(group => group.subcategory ?? [])))

export interface CategorySection { category: Category, groups: Group[] }
export type Section = { kind: 'Group', group: Group } | { kind: 'Subcategory', subcategory: Subcategory, groups: Group[] }

/** Gathers groups into the categories they belong to, in order. */
export function categorySections(groups: Group[]): CategorySection[] {
    const sections: CategorySection[] = []
    for (const group of groups) {
        const last = sections.at(-1)
        if (last?.category === group.parent) {
            last.groups.push(group)
        }
        else {
            sections.push({ category: group.parent, groups: [group] })
        }
    }
    return sections
}

/** The same, one level down: a run of groups sharing a subcategory becomes one section. */
export function sectionsOf(groups: Group[]): Section[] {
    const sections: Section[] = []
    for (const group of groups) {
        const last = sections.at(-1)
        if (group.subcategory === undefined) {
            sections.push({ kind: 'Group', group })
        }
        else if (last?.kind === 'Subcategory' && last.subcategory === group.subcategory) {
            last.groups.push(group)
        }
        else {
            sections.push({ kind: 'Subcategory', subcategory: group.subcategory, groups: [group] })
        }
    }
    return sections
}
export const allYears = Array.from(
    new Set(allGroups
        .flatMap(group => Array.from(group.years))
        .filter(year => year !== null)),
).sort(sortYears)

export const multiSourceStatisticByPath = new Map<StatPath, MultiSourceStatistic>(
    allGroups.flatMap(group => group.contents
        .flatMap(({ stats: s }) => s
            .flatMap(stat => stat.bySource
                .map(statBySource => [statBySource.path, stat] as const)))),
)

interface StatParent {
    group: Group
    year: Year | null
    groupYearName: string
    indentedName?: string
    source: DataSource
    /** The source checkboxes only apply to groups where some statistic, in some year, has more than one source */
    groupHasAlternateSources: boolean
    kind: Statistic['kind']
    metadataIndex?: number
}

const statParentsList: [StatPath, StatParent][] = allGroups
    .flatMap(group => group.contents
        .flatMap(({ year, stats: s }) => s
            .flatMap(stat => stat.bySource
                .map(statBySource =>
                    [statBySource.path, {
                        group,
                        year,
                        groupYearName: stat.name,
                        indentedName: stat.indentedName,
                        source: statBySource.source,
                        groupHasAlternateSources: group.contents.some(({ stats: groupStats }) => groupStats.some(({ bySource }) => bySource.length > 1)),
                        kind: statBySource.kind,
                        metadataIndex: statBySource.kind === 'metadata' ? statBySource.metadataIndex : undefined,
                    }] satisfies [StatPath, StatParent]))))

export const statParents = new Map<StatPath, StatParent>(
    statParentsList,
)

export const statPathToOrder = new Map<StatPath, number>(
    statParentsList.map(([statPath], i) => [statPath, i] as const),
)

export function firstStatOrder(groupOrCategory: Group | Subcategory | Category): number {
    return Math.min(...Array.from(groupOrCategory.statPaths).map(path => statPathToOrder.get(path)!))
}

export interface DataSourceCheckbox { source: DataSource, forcedOn: boolean }

export type DataSourceCheckboxes = { category: SourceCategoryIdentifier, checkboxSpecs: DataSourceCheckbox[] }[]

function findAmbiguousSources(paths: StatPath[]): Map<SourceCategoryIdentifier, Set<SourceIdentifier>> {
    const sources = paths.filter(statPath => statParents.get(statPath)!.groupHasAlternateSources).map(statPath => statParents.get(statPath)!.source)
    const ambiguousSources = new Map<SourceCategoryIdentifier, Set<SourceIdentifier>>()
    for (const source of sources) {
        const category = source.category
        const name = source.name
        if (!ambiguousSources.has(category)) {
            ambiguousSources.set(category, new Set())
        }
        ambiguousSources.get(category)!.add(name)
    }
    return ambiguousSources
}

export type AmbiguousSources = Map<SourceCategoryIdentifier, { chooseable: Set<SourceIdentifier>, forcedOn: Set<SourceIdentifier> }>
// Rule being followed here is somewhat nontrivial, but it exists to avoid showing a checkbox menu
// in situations where unchecking boxes (which might be done by default) would result in no data
// being shown at all.

// The idea is to show a checkbox menu for all the checkboxes for each category that have more than
// one source, but to not show a checkbox for any source where unchecking it would result in no data
// for any of the articles.
export function findAmbiguousSourcesAll(statPathsEach: StatPath[][]): AmbiguousSources {
    const ambiguousSourcesAll = statPathsEach.map(findAmbiguousSources)
    const categoriesAll = new Set(ambiguousSourcesAll.flatMap(ambiguousSources => Array.from(ambiguousSources.keys())))
    const result = new Map<SourceCategoryIdentifier, { chooseable: Set<SourceIdentifier>, forcedOn: Set<SourceIdentifier> }>()
    for (const category of categoriesAll) {
        const namesEach = ambiguousSourcesAll.map(ambiguousSources => ambiguousSources.get(category) ?? new Set() satisfies Set<SourceIdentifier>)
        const union = new Set(Array.from(namesEach[0]))
        for (const names of namesEach.slice(1)) {
            for (const name of names) {
                union.add(name)
            }
        }
        const singletons = new Set(namesEach.filter(names => names.size === 1).map(names => Array.from(names)[0])) satisfies Set<SourceIdentifier>
        for (const name of singletons) {
            union.delete(name)
        }
        result.set(category, { chooseable: union, forcedOn: singletons })
    }
    return result
}

export function sourceDisambiguation(ambiguousSources: AmbiguousSources): DataSourceCheckboxes {
    function splitSources(sources: readonly DataSource[], ambiguous: { chooseable: Set<SourceIdentifier>, forcedOn: Set<SourceIdentifier> }): DataSourceCheckbox[] {
        const result = []
        for (const source of sources) {
            let forcedOn
            if (ambiguous.forcedOn.has(source.name)) {
                forcedOn = true
            }
            else if (ambiguous.chooseable.has(source.name)) {
                forcedOn = false
            }
            else {
                continue
            }
            result.push({ source, forcedOn })
        }
        return result
    }

    return dataSources
        .filter(({ category }) => ambiguousSources.has(category) && ambiguousSources.get(category)!.chooseable.size > 0)
        .map(({ category, sources }) => ({
            category,
            checkboxSpecs: splitSources(sources, ambiguousSources.get(category)!),
        }))
}
