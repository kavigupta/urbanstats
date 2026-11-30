import React, { ReactNode } from 'react'

import shapefile_data_credit from '../data/shapefile_data_credit'

import { CreditTile, creditTileSlug } from './tile'

type DataCredit = (typeof shapefile_data_credit)[number]['dataCredits'][number]

function DataCredits(props: { credits: DataCredit[] }): ReactNode {
    return props.credits.map(({ text, linkText, link }, i) => (
        <div key={i} style={{ marginBottom: '1em' }}>
            <b><a href={link}>{linkText}</a></b>
            {text !== null && <div dangerouslySetInnerHTML={{ __html: text }} />}
        </div>
    ))
}

function DataFrom(props: { credits: DataCredit[] }): ReactNode {
    return (
        <p>
            {'Data from: '}
            {props.credits.map(({ linkText, link }, i) => (
                <React.Fragment key={i}>
                    {i > 0 && ', '}
                    <a href={link}>{linkText}</a>
                </React.Fragment>
            ))}
            .
        </p>
    )
}

function groupTile({ title, description, names, dataCredits }: (typeof shapefile_data_credit)[number]): CreditTile {
    const descriptionLine = description !== null && <p>{description}</p>
    const group: CreditTile = {
        id: creditTileSlug(title),
        title,
        summary: (
            <>
                {descriptionLine}
                <DataFrom credits={dataCredits} />
            </>
        ),
        body: (
            <>
                {descriptionLine}
                <DataCredits credits={dataCredits} />
            </>
        ),
        children: [],
    }
    if (names.length > 1) {
        group.children = names.map(name => ({
            id: creditTileSlug(name),
            title: name,
            summary: null,
            body: null,
            children: [group],
        }))
    }
    return group
}

const regionBoundariesDescription = (
    <p>
        We gather region boundaries from a variety of sources. For most statistics the boundaries effectively define the
        region, as we aggregate all blocks/points within that region.
    </p>
)

export const regionBoundariesCreditTile: CreditTile = {
    id: 'region-boundaries',
    title: 'Region Boundaries',
    summary: regionBoundariesDescription,
    body: regionBoundariesDescription,
    children: shapefile_data_credit.map(groupTile),
}
