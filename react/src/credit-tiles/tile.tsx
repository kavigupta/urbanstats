import React, { ReactNode, useContext } from 'react'

import { Navigator } from '../navigation/Navigator'
import { useColors } from '../page_template/colors'
import { assert } from '../utils/defensive'
import { useHeaderTextClass, useMobileLayout } from '../utils/responsive'

export interface CreditTile {
    // Unique across all tiles, not just siblings
    id: string
    title: string
    // Shown when embedded, in place of body
    summary: ReactNode
    body: ReactNode
    // May lead back to an ancestor
    children: CreditTile[]
    childrenHeading: string | null
}

export function creditTileSlug(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export class CreditTileIndex {
    // Shortest path from a root, ending with the tile itself
    private readonly pathById = new Map<string, CreditTile[]>()

    constructor(readonly roots: CreditTile[]) {
        const seen = new Set<CreditTile>()
        let frontier = roots.map(root => [root])
        while (frontier.length > 0) {
            const next: CreditTile[][] = []
            for (const path of frontier) {
                const tile = path[path.length - 1]
                if (seen.has(tile)) {
                    continue
                }
                seen.add(tile)
                assert(!this.pathById.has(tile.id), `Duplicate credit tile id ${tile.id}`)
                this.pathById.set(tile.id, path)
                next.push(...tile.children.map(child => [...path, child]))
            }
            frontier = next
        }
    }

    path(id: string): CreditTile[] | undefined {
        return this.pathById.get(id)
    }
}

function TileLink(props: { tile: CreditTile, style: React.CSSProperties, children: ReactNode }): ReactNode {
    const nav = useContext(Navigator.Context)
    return (
        <a
            style={props.style}
            {...nav.link({ kind: 'dataCredit', hash: '', tile: props.tile.id }, { scroll: { kind: 'position', top: 0 } })}
        >
            {props.children}
        </a>
    )
}

export function EmbeddedCreditTile(props: { tile: CreditTile }): ReactNode {
    const colors = useColors()
    return (
        <section
            style={{
                border: `1px solid ${colors.borderNonShadow}`,
                borderRadius: '5px',
                padding: '0 1em',
                margin: '1em 0',
            }}
        >
            <h2>
                <TileLink tile={props.tile} style={{ color: 'inherit', textDecoration: 'none' }}>{props.tile.title}</TileLink>
            </h2>
            {props.tile.summary}
            <p style={{ textAlign: 'right' }}>
                <TileLink tile={props.tile} style={{ color: colors.blueLink, textDecoration: 'none' }}>see more...</TileLink>
            </p>
        </section>
    )
}

function CreditTileNavLevel(props: { siblings: CreditTile[], path: CreditTile[], depth: number }): ReactNode {
    const colors = useColors()
    const step = props.path[props.depth]
    return (
        <ul style={{ listStyleType: 'none', paddingLeft: '1em', margin: 0 }}>
            {props.siblings.map(sibling => (
                <li key={sibling.id} style={{ margin: '0.3em 0' }}>
                    {sibling === props.path[props.path.length - 1]
                        ? <b aria-current="page">{sibling.title}</b>
                        : <TileLink tile={sibling} style={{ color: colors.textMain }}>{sibling.title}</TileLink>}
                    {sibling === step && props.depth + 1 < props.path.length && (
                        <CreditTileNavLevel siblings={step.children} path={props.path} depth={props.depth + 1} />
                    )}
                </li>
            ))}
        </ul>
    )
}

export function CreditTilePage(props: { roots: CreditTile[], path: CreditTile[] }): ReactNode {
    const nav = useContext(Navigator.Context)
    const colors = useColors()
    const textHeaderClass = useHeaderTextClass()
    const mobileLayout = useMobileLayout()
    const tile = props.path[props.path.length - 1]
    return (
        <div className="serif" style={{ display: 'flex', flexDirection: mobileLayout ? 'column' : 'row', gap: '2em' }}>
            <nav aria-label="Data credits" style={{ flex: mobileLayout ? undefined : '0 0 14em', marginTop: '1em' }}>
                <a style={{ color: colors.textMain }} {...nav.link({ kind: 'dataCredit', hash: '' }, { scroll: { kind: 'position', top: 0 } })}>
                    All credits
                </a>
                <CreditTileNavLevel siblings={props.roots} path={props.path} depth={0} />
            </nav>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div className={textHeaderClass}>{tile.title}</div>
                {tile.body}
                {tile.childrenHeading !== null && <h1>{tile.childrenHeading}</h1>}
                {tile.children.map(child => <EmbeddedCreditTile key={child.id} tile={child} />)}
            </div>
        </div>
    )
}
