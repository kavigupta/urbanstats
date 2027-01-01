import validGeographies from '../data/mapper/used_geographies'
import search_index_hash from '../data/search_index_hash'
import type_ordering_idx from '../data/type_ordering_idx'
import { loadProtobuf } from '../load_json'
import { sanitize } from '../utils/paths'
import { shardBytesFullNum } from '../utils/shardHash'

// Shard indices (gzipped proto, int32): store as Int32Array; interpret as unsigned when comparing. Not cached.
async function getShardIndexShape(): Promise<Int32Array> {
    const idx = await loadProtobuf('/shape/shard_index_shape.gz', 'ShardIndex')
    return new Int32Array(idx.startingHashes)
}

async function getShardIndexData(): Promise<Int32Array> {
    const idx = await loadProtobuf('/data/shard_index_data.gz', 'ShardIndex')
    return new Int32Array(idx.startingHashes)
}

export const typesInOrder = [...validGeographies].sort((a, b) => type_ordering_idx[a] - type_ordering_idx[b])

/** Binary search: largest i such that (index[i] >>> 0) <= hash. Index stores signed int32; compare as unsigned. */
function findShardIndex(hash: number, index: Int32Array): number {
    if (index.length === 0) return 0
    const h = hash >>> 0
    let lo = 0
    let hi = index.length - 1
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if ((index[mid] >>> 0) <= h) {
            lo = mid
        }
        else {
            hi = mid - 1
        }
    }
    return (index[lo] >>> 0) <= h ? lo : 0
}

/** Nested path for shard index: A/B (second-last and last hex digit). 256 -> 0/0. Must match Python shard_subfolder. */
function shardPathPrefix(shardIdx: number): string {
    const s = shardIdx.toString(16)
    const a = s.length >= 2 ? s[s.length - 2] : '0'
    const b = s[s.length - 1]
    return `${a}/${b}`
}

async function dataOrShapeLink(longname: string, dataOrShape: 'data' | 'shape'): Promise<string> {
    const sanitized = sanitize(longname)
    const hash = shardBytesFullNum(sanitized)
    const index = dataOrShape === 'shape' ? getShardIndexShape() : getShardIndexData()
    const shardIdx = findShardIndex(hash, await index)
    return `/${dataOrShape}/${shardPathPrefix(shardIdx)}/shard_${shardIdx}.gz`
}

export function shapeLink(longname: string): Promise<string> {
    return dataOrShapeLink(longname, 'shape')
}

export function dataLink(longname: string): Promise<string> {
    return dataOrShapeLink(longname, 'data')
}

export function indexLink(universe: string, typ: string): string {
    return `/index/${universe}/${encodeURIComponent(typ)}.gz`
}

export const searchIndexLink = `/index/pages_all.zst?v=${search_index_hash}`

// Entries line up with the search index's, so the two have to be from the same build
export const populationEstimatesLink = `/index/best_population_estimate.json?v=${search_index_hash}`

export function orderingLink(type: string, idx: number): string {
    return `/order/${encodeURIComponent(type)}_${idx}.gz`
}

export function orderingDataLink(type: string, idx: number): string {
    return `/order/${encodeURIComponent(type)}_${idx}_data.gz`
}

export function consolidatedShapeLink(typ: string): string {
    return `/consolidated/shapes__${encodeURIComponent(sanitize(typ))}.gz`
}

export function searchIconLink(typeIdx: number): string {
    return `/icons/search_icons/${typesInOrder[typeIdx]}.png`
}

export function centroidsPath(universe: string, typ: string): string {
    return `/centroids/${encodeURIComponent(universe)}_${encodeURIComponent(sanitize(typ))}.gz`
}

export function universePath(universe: string): string {
    return `/icons/flags/${encodeURIComponent(universe)}.png`
}
