export interface Token { text: string, start: number, end: number }

interface Outcome<T> { value: T, position: number, score: number }

export interface Input { text: string, tokens: Token[] }

/** Every way to read the tokens from a position on */
export type Parser<T> = (input: Input, position: number) => Outcome<T>[]

export function pure<T>(value: T, score: number): Parser<T> {
    return (_, position) => [{ value, position, score }]
}

export function bind<T, U>(parser: Parser<T>, next: (value: T) => Parser<U>): Parser<U> {
    return (input, position) => parser(input, position).flatMap(first =>
        next(first.value)(input, first.position).map(second => ({ ...second, score: first.score + second.score })),
    )
}

export function oneOf<T>(...parsers: Parser<T>[]): Parser<T> {
    return (input, position) => parsers.flatMap(parser => parser(input, position))
}

export const anyToken: Parser<Token> = ({ tokens }, position) =>
    position < tokens.length ? [{ value: tokens[position], position: position + 1, score: 0 }] : []

/** Text matching a sticky regex, if it ends where a token does */
export function pattern(regex: RegExp): Parser<{ match: RegExpExecArray, start: number, end: number }> {
    return ({ text, tokens }, position) => {
        if (position >= tokens.length) {
            return []
        }
        const start = tokens[position].start
        regex.lastIndex = start
        const match = regex.exec(text)
        if (match === null) {
            return []
        }
        const end = start + match[0].length
        const last = tokens.findIndex(token => token.end === end)
        return last === -1 ? [] : [{ value: { match, start, end }, position: last + 1, score: 0 }]
    }
}

function tokenize(text: string): Token[] {
    // Keeps "U.S." whole
    return Array.from(text.matchAll(/(?:[\p{L}\p{N}\p{M}]+\.)+[\p{L}\p{N}\p{M}]+\.?|[\p{L}\p{N}\p{M}]+|\S/gu), match => ({ text: match[0], start: match.index, end: match.index + match[0].length }))
}

export interface Phrase<T> { value: T, text: string, words: number, start: number, end: number }

/** Any of the phrases, read as each of the values it stands for */
export function phrase<T>(entries: { text: string, caseSensitive: boolean, value: T }[]): Parser<Phrase<T>> {
    const keyOf = (tokens: Token[]): string => tokens.map(({ text }) => text.replaceAll(/\.$/g, '')).join(' ')
    const byKey = { exact: new Map<string, T[]>(), lower: new Map<string, T[]>() }
    let longest = 0
    for (const { text, caseSensitive, value } of entries) {
        const tokens = tokenize(text)
        const [map, key] = caseSensitive ? [byKey.exact, keyOf(tokens)] : [byKey.lower, keyOf(tokens).toLowerCase()]
        map.set(key, [...map.get(key) ?? [], value])
        longest = Math.max(longest, tokens.length)
    }
    return ({ tokens }, position) => {
        const outcomes: Outcome<Phrase<T>>[] = []
        for (let end = position + 1; end <= Math.min(position + longest, tokens.length); end++) {
            const read = tokens.slice(position, end)
            const key = keyOf(read)
            const words = read.filter(({ text }) => /[\p{L}\p{N}]/u.test(text)).length
            for (const value of new Set([...byKey.exact.get(key) ?? [], ...byKey.lower.get(key.toLowerCase()) ?? []])) {
                outcomes.push({ value: { value, text: read.map(({ text }) => text).join(' '), words, start: read[0].start, end: read[read.length - 1].end }, position: end, score: 0 })
            }
        }
        return outcomes
    }
}

interface Scored<S> { state: S, score: number }

/** The states after repeating a step over all the tokens, best first, keeping the `width` best at each position. The step must consume a token. */
export function beamSearch<S>(text: string, initial: S, step: (state: S) => Parser<S>, width: number): Scored<S>[] {
    const tokens = tokenize(text)
    const beams: Scored<S>[][] = Array.from({ length: tokens.length + 1 }, () => [])
    beams[0].push({ state: initial, score: 0 })
    const best = (position: number): Scored<S>[] => beams[position].sort((a, b) => b.score - a.score).slice(0, width)
    for (let position = 0; position < tokens.length; position++) {
        for (const { state, score } of best(position)) {
            for (const next of step(state)({ text, tokens }, position)) {
                beams[next.position].push({ state: next.value, score: score + next.score })
            }
        }
    }
    return best(tokens.length)
}
