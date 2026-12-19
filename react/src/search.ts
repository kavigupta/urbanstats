import * as idb from 'idb'

import { AllUniverses, createStatsIndex } from './components/search-statistic'
import used_geographies from './data/mapper/used_geographies'
import statistic_name_list from './data/statistic_name_list'
import type_to_priority from './data/type_to_priority'
import { loadProtobuf } from './load_json'
import { typesInOrder } from './navigation/links'
import { loadStatSemanticSearch, SemanticStatMatch } from './semantic-search/semantic-search'
import { Universe } from './universe'
import { DefaultMap } from './utils/DefaultMap'
import { bitap, bitapPerformance, bitCount, Haystack, toNeedle, toSignature } from './utils/bitap'
import { makeDebugLogger } from './utils/debug-logging'
import { assert } from './utils/defensive'
import { normalize } from './utils/normalize-string'
import { ISearchIndexMetadata } from './utils/protos'
import { isAllowedToBeShown, ShowGeographySettings } from './utils/restricted-types'
import { concatenate } from './utils/typed-array-concat'

export type SearchResult =
    | { type: 'article', longname: string, typeIndex: number }
    | { type: 'statistic'
        longname: string
        statisticIndex: number
        typeIndex: number
        universeIndex: number }

const debug = makeDebugLogger('search')
const debugPerformance = makeDebugLogger('searchPerformance')

export const simulateSlowSearchDelayMs: number | undefined = undefined

type Entry = {
    priority: number
    longname: string
    typeIndex: number
} & (
            {
                type: 'article'
            } | {
                type: 'statistic'
                statisticIndex: number
                universeIndex: number
            }
        )

export interface NormalizedSearchIndex {
    size: number

    numTokens: Uint8Array
    tokenIds: Uint32Array
    tokenBytes: Uint8Array
    tokenOffsets: Uint32Array
    tokenSignatures: Uint32Array

    priorities: Uint8Array
    signatures: Uint32Array
    longnameBytes: Uint8Array
    longnameOffsets: Uint32Array
    typeIndicies: Uint8Array

    entryTypes: Uint8Array // 0 for article, 1 for statistic

    statisticIndices: Uint16Array
    universeIndices: Uint16Array

    lengthOfLongestToken: number
    maxPriority: number
    mostTokens: number
}

function rebase(offsets: Uint32Array, by: number): Uint32Array {
    const result = new Uint32Array(offsets.length)
    for (let i = 0; i < offsets.length; i++) {
        result[i] = offsets[i] + by
    }
    return result
}

function concatIndices(firstIndex: NormalizedSearchIndex, secondIndex: NormalizedSearchIndex): NormalizedSearchIndex {
    const numFirstTokens = firstIndex.tokenOffsets.length - 1
    return {
        size: firstIndex.size + secondIndex.size,

        numTokens: concatenate(Uint8Array, firstIndex.numTokens, secondIndex.numTokens),
        tokenIds: concatenate(Uint32Array, firstIndex.tokenIds, rebase(secondIndex.tokenIds, numFirstTokens)),
        tokenBytes: concatenate(Uint8Array, firstIndex.tokenBytes, secondIndex.tokenBytes),
        tokenOffsets: concatenate(Uint32Array, firstIndex.tokenOffsets.subarray(0, numFirstTokens), rebase(secondIndex.tokenOffsets, firstIndex.tokenBytes.length)),
        tokenSignatures: concatenate(Uint32Array, firstIndex.tokenSignatures, secondIndex.tokenSignatures),

        priorities: concatenate(Uint8Array, firstIndex.priorities, secondIndex.priorities),
        signatures: concatenate(Uint32Array, firstIndex.signatures, secondIndex.signatures),
        longnameBytes: concatenate(Uint8Array, firstIndex.longnameBytes, secondIndex.longnameBytes),
        longnameOffsets: concatenate(Uint32Array, firstIndex.longnameOffsets.subarray(0, firstIndex.size), rebase(secondIndex.longnameOffsets, firstIndex.longnameBytes.length)),
        typeIndicies: concatenate(Uint8Array, firstIndex.typeIndicies, secondIndex.typeIndicies),

        entryTypes: concatenate(Uint8Array, firstIndex.entryTypes, secondIndex.entryTypes),

        statisticIndices: concatenate(Uint16Array, firstIndex.statisticIndices, secondIndex.statisticIndices),
        universeIndices: concatenate(Uint16Array, firstIndex.universeIndices, secondIndex.universeIndices),

        lengthOfLongestToken: Math.max(firstIndex.lengthOfLongestToken, secondIndex.lengthOfLongestToken),
        mostTokens: Math.max(firstIndex.mostTokens, secondIndex.mostTokens),
        maxPriority: Math.max(firstIndex.maxPriority, secondIndex.maxPriority),
    }
}

type PackedFields = 'tokenIds' | 'tokenBytes' | 'tokenOffsets' | 'tokenSignatures' | 'longnameBytes' | 'longnameOffsets'

export function buildSearchIndex(entries: Entry[]): NormalizedSearchIndex {
    const result: Omit<NormalizedSearchIndex, PackedFields> = {
        size: entries.length,

        numTokens: new Uint8Array(entries.length),

        priorities: new Uint8Array(entries.length),
        signatures: new Uint32Array(entries.length),
        typeIndicies: new Uint8Array(entries.length),

        entryTypes: new Uint8Array(entries.length),

        statisticIndices: new Uint16Array(entries.length),
        universeIndices: new Uint16Array(entries.length),

        lengthOfLongestToken: 0,
        maxPriority: 0,
        mostTokens: 0,
    }

    const encoder = new TextEncoder()
    const tokenBytes: number[] = []
    const tokenOffsets: number[] = [0]
    const tokenSignatures: number[] = []

    const tokenIdCache = new DefaultMap<string, number>((token) => {
        const bytes = encoder.encode(token)
        if (bytes.length > result.lengthOfLongestToken) {
            result.lengthOfLongestToken = bytes.length
        }
        for (const byte of bytes) {
            tokenBytes.push(byte)
        }
        tokenOffsets.push(tokenBytes.length)
        const signature = toSignature(token)
        assert(signature <= 4294967295, 'overflow')
        tokenSignatures.push(signature)
        return tokenOffsets.length - 2
    })

    const tokenIds: number[] = []
    const longnameParts: Uint8Array[] = []
    const longnameOffsets = new Uint32Array(entries.length + 1)
    let longnameBytesLength = 0

    for (const [i, entry] of entries.entries()) {
        const normalizedLongname = normalize(entry.longname)
        const entryTokens = tokenize(normalizedLongname)
        if (entryTokens.length > result.mostTokens) {
            result.mostTokens = entryTokens.length
        }

        assert(entryTokens.length <= 255, 'overflow')
        result.numTokens[i] = entryTokens.length

        for (const token of entryTokens) {
            tokenIds.push(tokenIdCache.get(token))
        }

        assert(entry.priority <= 255, 'overflow')
        result.priorities[i] = entry.priority

        const signature = toSignature(normalizedLongname)
        assert(signature <= 4294967295, 'overflow')
        result.signatures[i] = signature

        const longnameBytes = encoder.encode(entry.longname)
        longnameParts.push(longnameBytes)
        longnameOffsets[i] = longnameBytesLength
        longnameBytesLength += longnameBytes.length

        assert(entry.typeIndex <= 255, 'overflow')
        result.typeIndicies[i] = entry.typeIndex

        result.entryTypes[i] = entry.type === 'statistic' ? 1 : 0

        assert(entry.type === 'article' || entry.statisticIndex <= 65535, 'overflow')
        result.statisticIndices[i] = entry.type === 'statistic' ? entry.statisticIndex : 0

        assert(entry.type === 'article' || entry.universeIndex <= 65535, 'overflow')
        result.universeIndices[i] = entry.type === 'statistic' ? entry.universeIndex : 0

        if (entry.priority > result.maxPriority) {
            result.maxPriority = entry.priority
        }
    }

    longnameOffsets[entries.length] = longnameBytesLength
    const longnameBytes = new Uint8Array(longnameBytesLength)
    let longnameOffset = 0
    for (const part of longnameParts) {
        longnameBytes.set(part, longnameOffset)
        longnameOffset += part.length
    }

    return {
        ...result,
        tokenIds: new Uint32Array(tokenIds),
        tokenBytes: new Uint8Array(tokenBytes),
        tokenOffsets: new Uint32Array(tokenOffsets),
        tokenSignatures: new Uint32Array(tokenSignatures),
        longnameBytes,
        longnameOffsets,
    }
}

interface Result {
    i: number
    normalizedMatchScore: number // Lower is better ([0,1], where 0 is perfect match, and 1 is no matches)
    normalizedPopulationRank: number // Lower is higher population (better) ([0,1], where 0 is highest population and 1 is lowest population)
    normalizedPriority: number // Lower is better ([0,1] where 1 is least prioritized)
    normalizedPositionScore: number // The absolute difference in position where tokens were found. Lower is better ([0, 1] where 0 is all tokens are in the right place, and 1 is all tokens are maximally distant in this result)
    normalizedTokensWithIncompleteMatch: number // The number of tokens in the query that do NOT match "completely" (are the same length) with their tokens in the haystack. These matches may still have errors. ([0, 1], lower is better, where 0 means all tokens in the query match completely, and 1 means no tokens in the query match completely)
    normalizedTokenSwapOrOverlap: number // The number of search tokens that are out-of-order or overlap with another token when they are matched against the haystack tokens ([0, 1], where 0 is no tokens are swapped or overlapped, and 1 is all tokens are swapped or overlapped)
    normalizedPriorityType: 1 | 0 // Is this a priority type? 0 if true
}

const weights = {
    match: 5,
    position: 5,
    priority: 1.6,
    population: 2,
    incompleteMatches: 1,
    swapOverlap: 1,
    priorityType: 0.2,
}

const sumOfWeights = Object.values(weights).reduce((total, value) => total + value, 0)
const normalizedWeights = Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, value / sumOfWeights]))

function combinedScore(result: Result): number {
    return (result.normalizedMatchScore * normalizedWeights.match)
        + (result.normalizedPositionScore * normalizedWeights.position)
        + (result.normalizedPriority * normalizedWeights.priority)
        + (result.normalizedPopulationRank * normalizedWeights.population)
        + (result.normalizedTokensWithIncompleteMatch * normalizedWeights.incompleteMatches)
        + (result.normalizedTokenSwapOrOverlap * normalizedWeights.swapOverlap)
        + (result.normalizedPriorityType * normalizedWeights.priorityType)
}

function compareSearchResults(a: Result, b: Result): number {
    return combinedScore(a) - combinedScore(b)
}

function tokenize(pattern: string): string[] {
    const matchNoOverflow = /^ *([^ ]{1,31})(.*)$/.exec(pattern)
    if (matchNoOverflow !== null) {
        const [, token, rest] = matchNoOverflow
        return [token, ...tokenize(rest)]
    }

    return []
}

export interface SearchParams {
    unnormalizedPattern: string
    maxResults: number
    showSettings: ShowGeographySettings
    prioritizeTypeIndex?: number
}

export interface SearchIndexConfig {
    cacheKey: string | undefined // Pre-specificed for performance reasons
    statsUniverse: Universe | AllUniverses | undefined
}

interface ScoredSearchResult {
    result: SearchResult
    normalizedMatchScore: number
}

function search(searchIndex: NormalizedSearchIndex, { unnormalizedPattern, maxResults, showSettings, prioritizeTypeIndex }: SearchParams): ScoredSearchResult[] {
    const start = performance.now()

    const pattern = normalize(unnormalizedPattern)

    if (pattern === '') {
        return []
    }

    const patternTokens = tokenize(pattern).map(toNeedle)

    const results: Result[] = []

    const maxErrors = 2
    const maxMatchScore = patternTokens.length * (maxErrors + 1)
    const maxPositionScore = patternTokens.length * Math.max(patternTokens.length, searchIndex.lengthOfLongestToken)

    const haystack: Haystack = { bytes: searchIndex.tokenBytes, start: 0, end: 0, signature: 0 }

    bitapPerformance.numBitapSignatureChecks = 0
    bitapPerformance.numBitapSignatureSkips = 0

    const patternSignature = toSignature(pattern)

    // Per pattern token, the bitap result + 1 for each distinct index token, or 0 if not computed yet
    const numDistinctTokens = searchIndex.tokenOffsets.length - 1
    const bitapCaches = patternTokens.map(() => new Uint8Array(numDistinctTokens))

    let entriesPatternSkips = 0
    let entriesPatternChecks = 0

    let tokenIndex = 0
    entries: for (let i = 0; i < searchIndex.size; i++) {
        tokenIndex += searchIndex.numTokens[i]
        if (!isAllowedToBeShown(searchIndex.typeIndicies[i], showSettings)) {
            continue
        }

        entriesPatternChecks++
        if (bitCount(patternSignature ^ (patternSignature & searchIndex.signatures[i])) > maxErrors) {
            // This element doesn't have the correct letters to match this pattern
            entriesPatternSkips++
            continue
        }

        const normalizedPopulationRank = (i / searchIndex.size)

        // If this entry wouldn't make it into the results even with a perfect match because of priority or population, continue
        if (results.length === maxResults && compareSearchResults({
            i,
            normalizedMatchScore: 0,
            normalizedPositionScore: 0,
            normalizedPriority: searchIndex.priorities[i] / searchIndex.maxPriority,
            normalizedPopulationRank,
            normalizedTokensWithIncompleteMatch: 0,
            normalizedTokenSwapOrOverlap: 0,
            normalizedPriorityType: searchIndex.typeIndicies[i] === prioritizeTypeIndex ? 0 : 1,
        }, results[results.length - 1]) > 0) {
            continue
        }

        let matchScore = 0
        let positionScore = 0
        let incompleteMatches = 0

        let prevEntryTokenIndex = -1
        let numSwapsOverlaps = 0

        for (const [patternTokenIndex, needle] of patternTokens.entries()) {
            const bitapCache = bitapCaches[patternTokenIndex]
            let tokenMatchScore = maxErrors + 1
            let tokenPositionScore = Math.max(patternTokens.length, searchIndex.lengthOfLongestToken)
            let tokenIncompleteMatch = true
            let tokenEntryTokenIndex: undefined | number

            for (let j = tokenIndex - searchIndex.numTokens[i]; j < tokenIndex; j++) {
                const entryTokenIndex = j - (tokenIndex - searchIndex.numTokens[i])
                const tokenId = searchIndex.tokenIds[j]
                haystack.start = searchIndex.tokenOffsets[tokenId]
                haystack.end = searchIndex.tokenOffsets[tokenId + 1]
                let searchResult = bitapCache[tokenId] - 1
                if (searchResult === -1) {
                    haystack.signature = searchIndex.tokenSignatures[tokenId]
                    searchResult = bitap(haystack, needle, maxErrors)
                    bitapCache[tokenId] = searchResult + 1
                }
                const positionResult = Math.abs(patternTokenIndex - entryTokenIndex)
                const incompleteMatchResult = Math.abs((haystack.end - haystack.start) - needle.length) - searchResult !== 0
                if (searchResult < tokenMatchScore || (searchResult <= tokenMatchScore && positionResult < tokenPositionScore) || (searchResult <= tokenMatchScore && positionResult <= tokenPositionScore && incompleteMatchResult < tokenIncompleteMatch)) {
                    tokenMatchScore = searchResult
                    tokenPositionScore = positionResult
                    tokenIncompleteMatch = incompleteMatchResult
                    tokenEntryTokenIndex = entryTokenIndex
                }
            }

            matchScore += tokenMatchScore
            positionScore += tokenPositionScore
            incompleteMatches += tokenIncompleteMatch ? 1 : 0
            if (tokenEntryTokenIndex !== undefined) {
                numSwapsOverlaps += prevEntryTokenIndex >= tokenEntryTokenIndex ? 1 : 0
                prevEntryTokenIndex = tokenEntryTokenIndex
            }

            // If our match score is so high that we would not make it into the results, we can move on to the next entry
            if (results.length === maxResults && compareSearchResults({
                i,
                normalizedMatchScore: matchScore / maxMatchScore,
                normalizedPositionScore: positionScore / maxPositionScore,
                normalizedPriority: searchIndex.priorities[i] / searchIndex.maxPriority,
                normalizedPopulationRank,
                normalizedTokensWithIncompleteMatch: incompleteMatches / patternTokens.length,
                normalizedTokenSwapOrOverlap: numSwapsOverlaps / patternTokens.length,
                normalizedPriorityType: searchIndex.typeIndicies[i] === prioritizeTypeIndex ? 0 : 1,
            }, results[results.length - 1]) > 0) {
                continue entries
            }
        }

        if (matchScore >= patternTokens.length * (maxErrors + 1)) {
            // No match
            continue
        }

        const result: Result = {
            i,
            normalizedMatchScore: matchScore / maxMatchScore,
            normalizedPositionScore: positionScore / maxPositionScore,
            normalizedPriority: searchIndex.priorities[i] / searchIndex.maxPriority,
            normalizedPopulationRank,
            normalizedTokensWithIncompleteMatch: incompleteMatches / patternTokens.length,
            normalizedTokenSwapOrOverlap: numSwapsOverlaps / patternTokens.length,
            normalizedPriorityType: searchIndex.typeIndicies[i] === prioritizeTypeIndex ? 0 : 1,
        }

        let spliceIndex: number | undefined
        for (let resultsIndex = Math.min(results.length, maxResults); resultsIndex >= 0; resultsIndex--) {
            if (results.length <= resultsIndex || compareSearchResults(result, results[resultsIndex]) < 0) {
                spliceIndex = resultsIndex
            }
            else {
                break
            }
        }
        if (spliceIndex !== undefined) {
            results.splice(spliceIndex, 0, result)
        }
        if (results.length > maxResults) {
            results.pop()
        }
    }

    debug(bitapPerformance)
    debug({ total: entriesPatternChecks, skips: entriesPatternSkips })

    debug(results.map(result => ({
        ...result,
        combinedScore: combinedScore(result),
    })))

    debugPerformance(`Took ${performance.now() - start} ms to execute search`)

    const decoder = new TextDecoder()

    // Convert results to SearchResult format, preserving order
    return results.slice(0, maxResults).map(r => ({ result: searchResultFor(searchIndex, r.i, decoder), normalizedMatchScore: r.normalizedMatchScore }))
}

function searchResultFor(searchIndex: NormalizedSearchIndex, i: number, decoder: TextDecoder): SearchResult {
    return {
        longname: decoder.decode(searchIndex.longnameBytes.subarray(searchIndex.longnameOffsets[i], searchIndex.longnameOffsets[i + 1])),
        typeIndex: searchIndex.typeIndicies[i],
        ...(searchIndex.entryTypes[i] === 0 ? { type: 'article' } : { type: 'statistic', statisticIndex: searchIndex.statisticIndices[i], universeIndex: searchIndex.universeIndices[i] }),
    }
}

type SemanticStatSearch = (query: string, numResults: number) => SemanticStatMatch[]

// Fuzzy results worse than this rank below semantic results
const maxGoodMatchScore = 0.15
// From comparing statistic queries with place names, whose best similarity tops out around 0.6
const minSimilarity = 0.55
const topSimilarity = 0.7

const debugSemantic = makeDebugLogger('semanticSearch')

function addSemanticStatResults(scoredResults: ScoredSearchResult[], semanticSearch: SemanticStatSearch, statEntries: DefaultMap<number, number[]>, searchIndex: NormalizedSearchIndex, params: SearchParams): SearchResult[] {
    let good = scoredResults.filter(scored => scored.normalizedMatchScore <= maxGoodMatchScore).map(scored => scored.result)
    let sloppy = scoredResults.filter(scored => scored.normalizedMatchScore > maxGoodMatchScore).map(scored => scored.result)
    const decoder = new TextDecoder()
    const top: SearchResult[] = []
    const middle: SearchResult[] = []
    const matches = semanticSearch(params.unnormalizedPattern, 2)
    debugSemantic(JSON.stringify({
        query: params.unnormalizedPattern,
        fuzzy: scoredResults.slice(0, 3).map(scored => `${scored.normalizedMatchScore.toFixed(3)} ${scored.result.longname}`),
        semantic: matches.map(match => `${match.similarity.toFixed(3)} ${statistic_name_list[match.statisticIndex]}`),
    }))
    for (const match of matches) {
        if (match.similarity < minSimilarity) {
            continue
        }
        const entries = statEntries.get(match.statisticIndex).filter(i => isAllowedToBeShown(searchIndex.typeIndicies[i], params.showSettings))
        const entry = entries.find(i => searchIndex.typeIndicies[i] === match.typeIndex) ?? entries.at(0)
        if (entry === undefined) {
            continue
        }
        const result = searchResultFor(searchIndex, entry, decoder)
        const isTop = match.similarity >= topSimilarity
        if (!isTop && good.some(existing => existing.longname === result.longname)) {
            continue
        }
        good = good.filter(existing => existing.longname !== result.longname)
        sloppy = sloppy.filter(existing => existing.longname !== result.longname)
        ;(isTop ? top : middle).push(result)
    }
    return [...top, ...good, ...middle, ...sloppy].slice(0, params.maxResults)
}

type ReportStatus = (message: string) => Promise<void>

let cacheWrite = Promise.resolve()

export function waitForCacheWrite(): Promise<void> {
    return cacheWrite
}

// Potentially cached
export async function createIndex(config: SearchIndexConfig, reportStatus: ReportStatus): Promise<(params: SearchParams) => SearchResult[]> {
    const statsIndexPromise = config.statsUniverse && createStatsIndex(config.statsUniverse)

    let index: NormalizedSearchIndex | undefined
    try {
        if (config.cacheKey === undefined) {
            throw new Error('No cache key specified')
        }
        // This runs in the search worker, so location is its content-hashed script url
        const cacheKey = `${config.cacheKey},${location.href}`

        await reportStatus('Accessing search cache database...') // Checkpoint after since this can introduce artificial delay
        let checkpoint = performance.now()

        const db = await idb.openDB('SearchCache', 1, {
            upgrade(database) {
                database.createObjectStore('indexes')
            },
        })

        const store = db.transaction('indexes', 'readonly').objectStore('indexes')

        debugPerformance(`Took ${performance.now() - checkpoint}ms to open database`)
        checkpoint = performance.now()

        index = (await store.get(cacheKey)) as NormalizedSearchIndex | undefined

        debugPerformance(`Took ${performance.now() - checkpoint}ms to get index from cache`)
        checkpoint = performance.now()

        if (index === undefined) {
            debugPerformance('Cache miss')
            index = await createIndexNoCache(status => reportStatus(`Cache miss: ${status}`))

            const indexToWrite = index
            cacheWrite = (async () => {
                const writeStart = performance.now()
                try {
                    const transaction = db.transaction('indexes', 'readwrite')
                    const writeStore = transaction.objectStore('indexes')
                    const keys = await writeStore.getAllKeys()
                    await Promise.all(keys.map(k => writeStore.delete(k)))
                    await writeStore.put(indexToWrite, cacheKey)
                    await transaction.done
                    debugPerformance(`Took ${performance.now() - writeStart}ms to write index to cache`)
                }
                catch (error) {
                    debugPerformance(`Writing index to cache failed after ${performance.now() - writeStart}ms: ${String(error)}`)
                }
            })()
        }
        else {
            debugPerformance('Cache hit')
        }
    }
    catch (error) {
        // This is going to fail during unit testing since we don't mock stuff
        console.warn('Getting cached search index failed', error)
        index = await createIndexNoCache(status => reportStatus(`No cache key: ${status}`))
    }

    // Caught here so a failure while the index builds isn't an unhandled rejection
    const semanticSearchPromise = config.statsUniverse && loadStatSemanticSearch().catch((error: unknown) => {
        console.warn('Loading semantic search failed', error)
        return undefined
    })

    let modifiedIndex = index // Don't want to store this one back to the cache

    if (statsIndexPromise) {
        await reportStatus('Waiting for stats index...')
        const checkpoint = performance.now()
        // stats go first so they are prioritized if all other things are equal
        modifiedIndex = concatIndices(await statsIndexPromise, index)
        debugPerformance(`Waited ${performance.now() - checkpoint}ms for stats index`)
    }

    return makeSearchFunction(modifiedIndex, semanticSearchPromise)
}

// We use a separate function here so a closure doesn't capture unnecessary objects
function makeSearchFunction(searchIndex: NormalizedSearchIndex, semanticSearchPromise: Promise<SemanticStatSearch | undefined> | undefined): (params: SearchParams) => SearchResult[] {
    // Searches skip semantic results until the model loads rather than waiting on it
    let semanticSearch: SemanticStatSearch | undefined
    void semanticSearchPromise?.then((loaded) => { semanticSearch = loaded })

    const statEntries = new DefaultMap<number, number[]>(() => [])
    for (let i = 0; i < searchIndex.size; i++) {
        if (searchIndex.entryTypes[i] === 1) {
            statEntries.get(searchIndex.statisticIndices[i]).push(i)
        }
    }
    // So a query that names no type gets the most common one, e.g. County
    const typePreference = (i: number): number => {
        const index = used_geographies.indexOf(typesInOrder[searchIndex.typeIndicies[i]])
        return index === -1 ? Infinity : index
    }
    for (const entries of statEntries.values()) {
        entries.sort((first, second) => typePreference(first) - typePreference(second))
    }

    return (params) => {
        const results = search(searchIndex, params)
        return semanticSearch === undefined ? results.map(scored => scored.result) : addSemanticStatResults(results, semanticSearch, statEntries, searchIndex, params)
    }
}

async function createIndexNoCache(reportStatus: ReportStatus): Promise<NormalizedSearchIndex> {
    await reportStatus('Loading search index from network...')
    const rawIndex = await loadProtobuf('/index/pages_all.zst', 'SearchIndex')
    await reportStatus('Processing search index...')
    return processRawSearchIndex(rawIndex)
}

function processRawSearchIndex(searchIndex: { elements: string[], metadata: ISearchIndexMetadata[] }): NormalizedSearchIndex {
    const start = performance.now()
    const priorities = searchIndex.metadata.map(({ type }) => type_to_priority[type!])
    const result = buildSearchIndex(searchIndex.elements.map((longname, index) =>
        ({
            type: 'article' as const,
            longname,
            priority: priorities[index],
            typeIndex: searchIndex.metadata[index].type!,
        }),
    ))
    debugPerformance(`Took ${performance.now() - start}ms to process search index`)
    return result
}

export async function getIndexCacheKey(): Promise<string | undefined> {
    try {
        const start = performance.now()
        const resources = ['/scripts/index.js', '/index/pages_all.zst']
        const etags = await Promise.all(resources.map(async (resource) => {
            const response = await fetch(resource, { method: 'HEAD' })
            if (!response.ok) {
                throw new Error(`${resource} is not OK`)
            }
            const etag = response.headers.get('etag')
            if (etag === null) {
                throw new Error(`${resource} does not have etag`)
            }
            return etag
        }))

        debugPerformance(`Took ${performance.now() - start} to get search cache key`)
        return etags.join(',')
    }
    catch (error) {
        console.warn('Getting search cache key failed', error)
        return undefined
    }
}
