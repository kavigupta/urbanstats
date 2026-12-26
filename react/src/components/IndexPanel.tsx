import React, { ReactNode, useContext } from 'react'
import '../style.css'
import '../common.css'

import { Navigator } from '../navigation/Navigator'
import { PageTemplate } from '../page_template/template'
import { useThemeIcons } from '../page_template/theme-icons'

export function IndexPanel(): ReactNode {
    const { bannerURL } = useThemeIcons()
    const navContext = useContext(Navigator.Context)
    return (
        <PageTemplate>
            <div>
                <h1 style={{ margin: 0, font: 'inherit' }}>
                    <img src={bannerURL} alt="Urban Stats Logo" width="100%" />
                </h1>

                <div className="centered_text" style={{ textAlign: 'left' }}>
                    <p>
                        Urban Stats is a database of various statistics related to density, housing, race, transportation,
                        elections, and climate change in the United States for a variety of regions; as well as density
                        globally. It is intended to be a resource for journalists, researchers, and anyone else who is
                        interested in these topics. The data is collected from a variety of sources, including the US Census,
                        the GHSL dataset, VEST, and several US government agencies. See
                        {' '}
                        <a {...navContext.link({ kind: 'dataCredit', hash: '' }, { scroll: { kind: 'position', top: 0 } })}>Data Credit</a>
                        {' '}
                        for more information.
                    </p>
                    <p>
                        Website by Kavi Gupta (
                        <a href="https://kavigupta.org">kavigupta.org</a>
                        ,
                        {' '}
                        <a
                            href="https://twitter.com/notkavi"
                        >
                            @notkavi
                        </a>
                        )
                    </p>
                </div>
            </div>
        </PageTemplate>
    )
}
