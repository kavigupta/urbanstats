/* eslint-disable @typescript-eslint/method-signature-style -- These methods require method style to work */
interface ObjectConstructor {
    fromEntries<
        const T extends readonly (readonly [PropertyKey, unknown])[],
    >(
        entries: T,
    ): { [K in T[number] as K[0]]: K[1] }

    entries<const T extends Record<PropertyKey, unknown>>(o: T): (keyof { [K in keyof T as [K, T[K]]]: never })[]
    keys<const T extends Record<PropertyKey, unknown>>(o: T): (keyof T)[]
}

interface ReadonlyArray<T> {
    includes(searchElement: unknown): searchElement is T
}
/* eslint-enable @typescript-eslint/method-signature-style */

// Prevent extraneous errors in the ide
// Just provides null type information for css imports, non-existent css files are still invalid
declare module '*.css'

// *.svg is declared in cf-og-worker/src/worker.d.ts
declare module '*.png' {
    const url: string
    export default url
}
