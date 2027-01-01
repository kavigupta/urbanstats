import React, { ReactNode } from 'react'

import { useColors } from '../page_template/colors'
import { PageTemplate } from '../page_template/template'
import { mixWithBackground } from '../utils/color'
import { useHeaderTextClass } from '../utils/responsive'

// https://www.vatican.va/content/vatican/en/holy-father.html
const popes = [
    ['1623–1644', 'Urban VIII', 'Maffeo Barberini'],
    ['1590', 'Urban VII', 'Giambattista Castagna'],
    ['1378–1389', 'Urban VI', 'Bartolomeo Prignano'],
    ['1362–1370', 'Urban V', 'Guillaume Grimoard'],
    ['1261–1264', 'Urban IV', 'Jacques Pantaléon'],
    ['1185–1187', 'Urban III', 'Umberto Crivelli'],
    ['1088–1099', 'Urban II', 'Odo of Lagery'],
    ['222–230', 'Urban I', 'Urbanus'],
]

const cell = { padding: '0.2em 0.25em', fontWeight: 500 }
const yearsCell = { ...cell, textAlign: 'right', whiteSpace: 'nowrap', borderRight: '3px solid' } as const
const nameCell = { ...cell, borderLeft: '1px solid' }

export function PapacyPanel(): ReactNode {
    const colors = useColors()
    const fill = mixWithBackground(colors.brandingColor, 0.8, colors.cleanBackground)
    return (
        <PageTemplate>
            <meta name="robots" content="noindex" />
            <h1 className={useHeaderTextClass()}>Urban Stats</h1>
            <table className="stats_table" aria-label="Popes named Urban" style={{ textAlign: 'center', marginTop: '1em' }}>
                <colgroup>
                    <col />
                    <col span={2} style={{ backgroundColor: fill }} />
                </colgroup>
                <thead style={{ backgroundColor: colors.slightlyDifferentBackground }}>
                    <tr>
                        <th scope="col" style={yearsCell}>Years</th>
                        <th scope="col" style={cell}>Pope</th>
                        <th scope="col" style={nameCell}>Name before election</th>
                    </tr>
                </thead>
                <tbody>
                    {popes.map(([years, pope, name]) => (
                        <tr key={pope} style={{ borderTop: '1px solid' }}>
                            <td style={yearsCell}>{years}</td>
                            <th scope="row" style={cell}>{pope}</th>
                            <td style={nameCell}>{name}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </PageTemplate>
    )
}
