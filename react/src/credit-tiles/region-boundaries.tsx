import React, { ReactNode } from 'react'

import shapefile_data_credit from '../data/shapefile_data_credit'
import { pluralize } from '../utils/text'

import { CreditTile, creditTileSlug } from './tile'

type ExternalSource = (typeof shapefile_data_credit)[number]['externalSources'][number]

function ExternalSources(props: { sources: ExternalSource[] }): ReactNode {
    return props.sources.map(({ text, linkText, link }, i) => (
        <div key={i} style={{ marginBottom: '1em' }}>
            <b><a href={link}>{linkText}</a></b>
            {text !== null && <div dangerouslySetInnerHTML={{ __html: text }} />}
        </div>
    ))
}

function DataFrom(props: { sources: ExternalSource[] }): ReactNode {
    if (props.sources.length === 0) {
        return null
    }
    return (
        <p>
            {'Data from: '}
            {props.sources.map(({ linkText, link }, i) => (
                <React.Fragment key={i}>
                    {i > 0 && ', '}
                    <a href={link}>{linkText}</a>
                </React.Fragment>
            ))}
            .
        </p>
    )
}

function textLine(text: string | null): ReactNode {
    return text !== null && <p>{text}</p>
}

function groupTile({ title, description, names, externalSources }: (typeof shapefile_data_credit)[number]): CreditTile {
    const descriptionLine = description !== null && <p dangerouslySetInnerHTML={{ __html: description }} />
    const group: CreditTile = {
        id: creditTileSlug(title),
        title,
        summary: (
            <>
                {descriptionLine}
                <DataFrom sources={externalSources} />
            </>
        ),
        body: (
            <>
                {names.length === 1 && textLine(names[0].text)}
                {descriptionLine}
                <ExternalSources sources={externalSources} />
            </>
        ),
        children: [],
        childrenHeading: null,
    }
    if (names.length > 1) {
        group.children = names.map(({ name, text }) => ({
            id: creditTileSlug(name),
            title: name,
            summary: textLine(text),
            body: textLine(text),
            children: [group],
            childrenHeading: `${pluralize(name)} are sourced from`,
        }))
        group.childrenHeading = `${title} are used in`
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
    childrenHeading: null,
}
