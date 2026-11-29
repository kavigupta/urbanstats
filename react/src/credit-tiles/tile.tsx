import React, { ReactNode, useContext } from 'react'

import { Navigator } from '../navigation/Navigator'
import { useColors } from '../page_template/colors'
import { assert } from '../utils/defensive'
import { useHeaderTextClass } from '../utils/responsive'

export interface CreditTile {
    // Unique across all tiles, not just siblings
    id: string
    title: string
    // Shown when embedded, in place of body
    summary: ReactNode
    body: ReactNode
    // May lead back to an ancestor
    children: CreditTile[]
}

export function creditTileSlug(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export class CreditTileIndex {
    // Shortest path from a root, ending with the tile itself
    private readonly pathById = new Map<string, CreditTile[]>()

    constructor(roots: CreditTile[]) {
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

export function CreditTilePage(props: { path: CreditTile[] }): ReactNode {
    const nav = useContext(Navigator.Context)
    const colors = useColors()
    const textHeaderClass = useHeaderTextClass()
    const tile = props.path[props.path.length - 1]
    const breadcrumbStyle = { color: colors.textMain }
    return (
        <div className="serif">
            <div className={textHeaderClass}>Credits</div>
            <nav aria-label="Breadcrumbs" style={{ margin: '8px 0 20px' }}>
                <a style={breadcrumbStyle} {...nav.link({ kind: 'dataCredit', hash: '' }, { scroll: { kind: 'position', top: 0 } })}>
                    All credits
                </a>
                {props.path.map(step => (
                    <React.Fragment key={step.id}>
                        {' › '}
                        {step === tile ? step.title : <TileLink tile={step} style={breadcrumbStyle}>{step.title}</TileLink>}
                    </React.Fragment>
                ))}
            </nav>
            <h1>{tile.title}</h1>
            {tile.body}
            {tile.children.map(child => <EmbeddedCreditTile key={child.id} tile={child} />)}
        </div>
    )
}
