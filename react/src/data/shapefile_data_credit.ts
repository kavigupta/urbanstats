const value: {title: string, description: string | null, names: {name: string, text: string | null}[], externalSources: {text: string | null, linkText: string, link: string}[]}[] = [
    {
        "title": "World Administrative Divisions",
        "description": "We begin with an international subnational shapefile from <a href=\"https://hub.arcgis.com/datasets/esri::world-administrative-divisions/explore?location=41.502196%2C25.823236%2C6.69\">ESRI</a>, with states/territories for the US taken from its <a href=\"https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html\">Census</a> and provinces/territories for Canada taken from its <a href=\"https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000a21a_e.zip\">Census</a>.",
        "names": [
            {
                "name": "Continent",
                "text": null
            },
            {
                "name": "Country",
                "text": "Countries are created by combining subnational regions. We use a definition of a country arising from the dataset; and do not endorse any political implications that arise."
            },
            {
                "name": "Subnational Region",
                "text": null
            }
        ],
        "externalSources": []
    },
    {
        "title": "US Census Cartographic Boundaries",
        "description": null,
        "names": [
            {
                "name": "County",
                "text": null
            },
            {
                "name": "City",
                "text": null
            },
            {
                "name": "CCD",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html"
            }
        ]
    },
    {
        "title": "Urban Center",
        "description": null,
        "names": [
            {
                "name": "Urban Center",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "We filtered this dataset for urban centers with a quality code (QA2_1V) of 1, indicating a true positive, and which are named.",
                "linkText": "GHSL",
                "link": "https://human-settlement.emergency.copernicus.eu/ghs_stat_ucdb2015mt_r2019a.php"
            }
        ]
    },
    {
        "title": "Metropolitan Cluster",
        "description": null,
        "names": [
            {
                "name": "Metropolitan Cluster",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "\n        Taylor computed metropolitan clusters as follows:\n        <ol>\n        <li>\n            A cell (3&quot;x3&quot; area in the GHS-POP grid) is initially designated as urban if it has:\n            <ul>\n            <li>at least 20% built area, or</li>\n            <li>at least 10% built area, and at least 1000/km<sup>2</sup> population density.</li>\n            </ul>\n            Each diagonal-contiguous set of urban cells forms an urban sector.\n        </li>\n        <li>\n            We then merge sectors into clusters in multiple stages:\n            <ul>\n            <li>sectors of any size with gaps under 300m are merged.</li>\n            <li>sectors of at least 10000 population and with gaps under 1 km are merged.</li>\n            <li>sectors of population A, B and with a gap under (min(pop(A), 50000) + min(pop(B), 50000))/20000 km are merged, if the gap contains no cells that have nonzero population or built surface that are not directly adjacent to the two sectors.</li>\n            <li>sectors of under 10000 population at this stage are excluded; the remaining sectors are combined with the cells within 150m of their boundaries, and any now-overlapping sectors are merged.</li>\n            <li>any holes in the sectors are filled, forming clusters.</li>\n        </li>\n        <li>\n            A cluster is metropolitan if it has a population of at least 50000 and contains a core, and micropolitan otherwise. A core is a diagonal-contiguous set of cells which are either:\n            <ul>\n            <li>all at least 10% built area and at least 2500/km<sup>2</sup> population density, with a total population of 5000, or</li>\n            <li>all at least 5000/km<sup>2</sup> population density, with a total population of 1000.</li>\n            </ul>\n        </li>\n        </ol>\n        <p>\n        for efficiency, distances are computed taxicab on a diagonal grid; the overall effect of this is probably negligible.\n        </p>\n        <p>\n        Clusters with an area of less than 0.5 km<sup>2</sup> are excluded.\n        </p>\n\n        <p>\n        Names are assigned from datasets OSM, GeoNames cities, and Wikidata. In each case,\n        a name is assigned to a cluster if either it is within the cluster, or the cluster is\n        uniquely within a square of either 1&apos; by 1&apos; or 5&apos; by 5&apos; centered on the name.\n        </p>\n\n        <p>\n        For each of these 3 datasets, we first see if any names are assigned to the cluster. If so,\n        we prune all names with population less than half the largest, deduplicate the names for\n        ones that are similar, and then prune to at most 3 names, then hyphenate the names together.\n        If not, we move to the following dataset and repeat the process.\n        </p>\n\n        <p>\n        if no names are assigned, the cluster is named after its centroid coordinates,\n        with a parenthetical containing other geonames that map to the cluster. These\n        parenthetical names should not be treated as official names.\n        </p>\n        ",
                "linkText": "Taylor (Elpis)",
                "link": "https://bsky.app/profile/elpis.bsky.social"
            }
        ]
    },
    {
        "title": "CA Census Division",
        "description": null,
        "names": [
            {
                "name": "CA Census Division",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Canadian Census",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lcd_000b21a_e.zip"
            }
        ]
    },
    {
        "title": "CA Population Center",
        "description": null,
        "names": [
            {
                "name": "CA Population Center",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Canadian Census",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpc_000a21a_e.zip"
            }
        ]
    },
    {
        "title": "Australian Census Boundaries",
        "description": null,
        "names": [
            {
                "name": "AU LGA",
                "text": null
            },
            {
                "name": "AU Suburb",
                "text": null
            },
            {
                "name": "AU Significant Urban Area",
                "text": null
            },
            {
                "name": "AU SA2",
                "text": null
            },
            {
                "name": "AU UCL",
                "text": null
            },
            {
                "name": "AU Postcode",
                "text": null
            },
            {
                "name": "AU Federal Electorate",
                "text": null
            },
            {
                "name": "AU State Lower House District",
                "text": null
            },
            {
                "name": "AU State Upper House Region",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Australian Bureau of Statistics",
                "link": "https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/access-and-downloads/digital-boundary-files"
            }
        ]
    },
    {
        "title": "US Census Boundary Files",
        "description": null,
        "names": [
            {
                "name": "CSA",
                "text": null
            },
            {
                "name": "MSA",
                "text": null
            },
            {
                "name": "Urban Area",
                "text": null
            },
            {
                "name": "ZIP",
                "text": null
            },
            {
                "name": "Native Area",
                "text": null
            },
            {
                "name": "Native Statistical Area",
                "text": null
            },
            {
                "name": "Native Subdivision",
                "text": null
            },
            {
                "name": "School District",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html"
            }
        ]
    },
    {
        "title": "CA CMA",
        "description": null,
        "names": [
            {
                "name": "CA CMA",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Canadian Census",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lcma000a21a_e.zip"
            }
        ]
    },
    {
        "title": "CA Census Subdivision",
        "description": null,
        "names": [
            {
                "name": "CA Census Subdivision",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Canadian Census",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lcsd000a21a_e.zip"
            }
        ]
    },
    {
        "title": "Neighborhood",
        "description": null,
        "names": [
            {
                "name": "Neighborhood",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Zillow",
                "link": "https://catalog.data.gov/dataset/neighborhoods-us-2017-zillow-segs"
            }
        ]
    },
    {
        "title": "Historical Congressional Districts",
        "description": null,
        "names": [
            {
                "name": "Congressional District (1780s)",
                "text": null
            },
            {
                "name": "Congressional District (1790s)",
                "text": null
            },
            {
                "name": "Congressional District (1800s)",
                "text": null
            },
            {
                "name": "Congressional District (1810s)",
                "text": null
            },
            {
                "name": "Congressional District (1820s)",
                "text": null
            },
            {
                "name": "Congressional District (1830s)",
                "text": null
            },
            {
                "name": "Congressional District (1840s)",
                "text": null
            },
            {
                "name": "Congressional District (1850s)",
                "text": null
            },
            {
                "name": "Congressional District (1860s)",
                "text": null
            },
            {
                "name": "Congressional District (1870s)",
                "text": null
            },
            {
                "name": "Congressional District (1880s)",
                "text": null
            },
            {
                "name": "Congressional District (1890s)",
                "text": null
            },
            {
                "name": "Congressional District (1900s)",
                "text": null
            },
            {
                "name": "Congressional District (1910s)",
                "text": null
            },
            {
                "name": "Congressional District (1920s)",
                "text": null
            },
            {
                "name": "Congressional District (1930s)",
                "text": null
            },
            {
                "name": "Congressional District (1940s)",
                "text": null
            },
            {
                "name": "Congressional District (1950s)",
                "text": null
            },
            {
                "name": "Congressional District (1960s)",
                "text": null
            },
            {
                "name": "Congressional District (1970s)",
                "text": null
            },
            {
                "name": "Congressional District (1980s)",
                "text": null
            },
            {
                "name": "Congressional District (1990s)",
                "text": null
            },
            {
                "name": "Congressional District (2000s)",
                "text": null
            },
            {
                "name": "Congressional District (2010s)",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "We adapt Jeffrey B. Lewis, Brandon DeVine, and Lincoln Pritcher with Kenneth C. Martis to unclip the coastlines.",
                "linkText": "Explanation of unclipping, and changes",
                "link": "https://github.com/kavigupta/historical-congressional-unclipped"
            }
        ]
    },
    {
        "title": "Congressional District (2020s)",
        "description": null,
        "names": [
            {
                "name": "Congressional District (2020s)",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "2020s data is from the US Census Bureau.",
                "linkText": "US Census",
                "link": "https://www2.census.gov/geo/tiger/TIGER2020/CD/"
            }
        ]
    },
    {
        "title": "State House District",
        "description": null,
        "names": [
            {
                "name": "State House District",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www2.census.gov/geo/tiger/TIGER2018/SLDL/"
            },
            {
                "text": "Under \"House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX\".",
                "linkText": "GA redistricting (for 2024 election): GA Legislature",
                "link": "https://www.legis.ga.gov/joint-office/reapportionment"
            },
            {
                "text": null,
                "linkText": "MI redistricting (for 2024 election): MI CRC",
                "link": "https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-house-plan"
            },
            {
                "text": null,
                "linkText": "MT redistricting (for 2024 election): MT Legislature",
                "link": "https://mtredistricting.gov/state-legislative-maps-proposed-by-the-commission"
            },
            {
                "text": "Using \"Current District Plans (used for 2022 election).\"",
                "linkText": "NC redistricting (for 2024 election): NC Legislature",
                "link": "https://www.ncleg.gov/redistricting"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "ND redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            },
            {
                "text": null,
                "linkText": "OH redistricting (for 2024 election): OH Secretary of State",
                "link": "https://www.ohiosos.gov/elections/ohio-candidates/district-maps/"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "SC redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            },
            {
                "text": null,
                "linkText": "WA redistricting (for 2024 election): WA Government",
                "link": "https://geo.wa.gov/datasets/wa-ofm::washington-state-legislative-districts-2024/explore?location=46.911788%2C-120.933109%2C7.59"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "WI redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            }
        ]
    },
    {
        "title": "State Senate District",
        "description": null,
        "names": [
            {
                "name": "State Senate District",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www2.census.gov/geo/tiger/TIGER2018/SLDU/"
            },
            {
                "text": "Under \"House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX\".",
                "linkText": "GA redistricting (for 2024 election): GA Legislature",
                "link": "https://www.legis.ga.gov/joint-office/reapportionment"
            },
            {
                "text": null,
                "linkText": "MI redistricting (for 2024 election): MI CRC",
                "link": "https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-senate-plan"
            },
            {
                "text": null,
                "linkText": "MT redistricting (for 2024 election): MT Legislature",
                "link": "https://mtredistricting.gov/state-legislative-maps-proposed-by-the-commission"
            },
            {
                "text": "Using \"Current District Plans (used for 2022 election).\"",
                "linkText": "NC redistricting (for 2024 election): NC Legislature",
                "link": "https://www.ncleg.gov/redistricting"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "ND redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            },
            {
                "text": null,
                "linkText": "OH redistricting (for 2024 election): OH Secretary of State",
                "link": "https://www.ohiosos.gov/elections/ohio-candidates/district-maps/"
            },
            {
                "text": null,
                "linkText": "WA redistricting (for 2024 election): WA Government",
                "link": "https://geo.wa.gov/datasets/wa-ofm::washington-state-legislative-districts-2024/explore?location=46.911788%2C-120.933109%2C7.59"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "WI redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            }
        ]
    },
    {
        "title": "Congressional District",
        "description": null,
        "names": [
            {
                "name": "Congressional District",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www2.census.gov/geo/tiger/TIGER_RD18/LAYER/CD"
            },
            {
                "text": "Under \"Shape files\" under \"Court ordered Congressional Districts\".",
                "linkText": "AL redistricting (for 2024 election): AL Secretary of State",
                "link": "https://www.sos.alabama.gov/alabama-votes/state-district-maps"
            },
            {
                "text": "Under \"House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX\".",
                "linkText": "GA redistricting (for 2024 election): GA Legislature",
                "link": "https://www.legis.ga.gov/joint-office/reapportionment"
            },
            {
                "text": "Under \"Enacted Plans From the 2024 1st Extraordinary Session\"",
                "linkText": "LA redistricting (for 2024 election): LA Legislature",
                "link": "https://redist.legis.la.gov/"
            },
            {
                "text": "Using \"Current District Plans (used for 2022 election).\"",
                "linkText": "NC redistricting (for 2024 election): NC Legislature",
                "link": "https://www.ncleg.gov/redistricting"
            },
            {
                "text": "Shapefiles are not directly linked, but can be found by searching for the specific state.",
                "linkText": "NY redistricting (for 2024 election): DRA",
                "link": "https://davesredistricting.org/"
            },
            {
                "text": null,
                "linkText": "AL redistricting (for 2026 election): AL SOS",
                "link": "https://www.sos.alabama.gov/alabama-votes/state-district-maps"
            },
            {
                "text": null,
                "linkText": "CA redistricting (for 2026 election): CA Assembly",
                "link": "https://aelc.assembly.ca.gov/proposed-congressional-map"
            },
            {
                "text": null,
                "linkText": "FL redistricting (for 2026 election): FL Senate",
                "link": "https://www.flsenate.gov/Session/Redistricting/Congressional"
            },
            {
                "text": "The relevant file is SB_121_Enrolled",
                "linkText": "LA redistricting (for 2026 election): LA Legislature",
                "link": "https://redist.legis.la.gov/"
            },
            {
                "text": "Enacted 2025 (to be used for 2026 election)",
                "linkText": "NC redistricting (for 2026 election): NC Legislature",
                "link": "https://www.ncleg.gov/Redistricting/C2025E"
            },
            {
                "text": null,
                "linkText": "OH redistricting (for 2026 election): OH Secretary of State",
                "link": "https://www.ohiosos.gov/elections/district-maps#fed-congress-district-2026-2032"
            },
            {
                "text": null,
                "linkText": "TN redistricting (for 2026 election): TN GeoData",
                "link": "https://geodata.tn.gov/datasets/tn-congressional-districts/explore?location=35.801050%2C-86.022500%2C7"
            },
            {
                "text": null,
                "linkText": "TX redistricting (for 2026 election): TX Capitol",
                "link": "https://data.capitol.texas.gov/dataset/planc2333"
            },
            {
                "text": null,
                "linkText": "UT redistricting (for 2026 election): UT UGRIC",
                "link": "https://opendata.gis.utah.gov/datasets/utah-us-congress-districts-2026-to-2032/about"
            }
        ]
    },
    {
        "title": "County Cross CD",
        "description": null,
        "names": [
            {
                "name": "County Cross CD",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "We take the intersection of the county and congressional district shapefiles.",
                "linkText": "US Census",
                "link": "https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html"
            }
        ]
    },
    {
        "title": "CA Riding",
        "description": null,
        "names": [
            {
                "name": "CA Riding",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Canadian Census",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lfed000a21a_e.zip"
            }
        ]
    },
    {
        "title": "Federal Court Jurisdictions",
        "description": null,
        "names": [
            {
                "name": "Judicial Circuit",
                "text": null
            },
            {
                "name": "Judicial District",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Homeland Infrastructure Foundation-Level Data (HIFLD)",
                "link": "https://hifld-geoplatform.opendata.arcgis.com/datasets/geoplatform::us-district-court-jurisdictions/explore?location=31.251558%2C-88.409995%2C4.92&showTable=true"
            }
        ]
    },
    {
        "title": "Media Market",
        "description": null,
        "names": [
            {
                "name": "Media Market",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Kenneth C Black",
                "link": "https://datablends.us/2021/01/14/a-useful-dma-shapefile-for-tableau-and-alteryx/"
            }
        ]
    },
    {
        "title": "USDA County Type",
        "description": null,
        "names": [
            {
                "name": "USDA County Type",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "USDA",
                "link": "https://www.ers.usda.gov/data-products/county-typology-codes/"
            }
        ]
    },
    {
        "title": "Dartmouth Atlas Boundaries",
        "description": null,
        "names": [
            {
                "name": "Hospital Referral Region",
                "text": null
            },
            {
                "name": "Hospital Service Area",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "the Dartmouth Atlas (minor errors fixed by us)",
                "link": "https://data.dartmouthatlas.org/supplemental/#boundaries"
            }
        ]
    },
    {
        "title": "Person Circles",
        "description": null,
        "names": [
            {
                "name": "1B Person Circle",
                "text": null
            },
            {
                "name": "500M Person Circle",
                "text": null
            },
            {
                "name": "200M Person Circle",
                "text": null
            },
            {
                "name": "100M Person Circle",
                "text": null
            },
            {
                "name": "50M Person Circle",
                "text": null
            },
            {
                "name": "20M Person Circle",
                "text": null
            },
            {
                "name": "10M Person Circle",
                "text": null
            },
            {
                "name": "5M Person Circle",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": "The population circles were defined using the GHS-POP dataset, using an algorithm hand-coded for the purpose of this website",
                "linkText": "Detailed maps and JSON files",
                "link": "https://github.com/kavigupta/urbanstats/tree/main/outputs/population_circles"
            }
        ]
    }
]
export default value