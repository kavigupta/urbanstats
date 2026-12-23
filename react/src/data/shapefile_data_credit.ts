const value: {title: string, plural: boolean, description: string | null, names: {name: string, text: string | null}[], externalSources: {text: string | null, linkText: string, link: string}[]}[] = [
    {
        "title": "World Administrative Divisions",
        "plural": true,
        "description": "We begin with an international subnational shapefile from <a href=\"https://hub.arcgis.com/datasets/esri::world-administrative-divisions/explore?location=41.502196%2C25.823236%2C6.69\">ESRI</a>, with states/territories for the US taken from its <a href=\"https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html\">Census</a> and provinces/territories for Canada taken from its <a href=\"https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000a21a_e.zip\">Census</a>.",
        "names": [
            {
                "name": "Continent",
                "text": "Continents are created by combining subnational regions, and can split countries; the specific ones we split are Turkey and Russia in the typical way, as well as Indonesia (West Papua to Oceania) and the USA (Hawaii to Oceania)."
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
        "plural": true,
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
            },
            {
                "name": "County Cross CD",
                "text": "We take the intersection of the county and congressional district shapefiles."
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
        "title": "Global Human Settlement Layer",
        "plural": false,
        "description": null,
        "names": [
            {
                "name": "Urban Center",
                "text": "We use the <a href=\"https://human-settlement.emergency.copernicus.eu/ghs_stat_ucdb2015mt_r2019a.php\">Urban Centre Database</a>, filtered for urban centers with a quality code (QA2_1V) of 1, indicating a true positive, and which are named."
            },
            {
                "name": "Metropolitan Cluster",
                "text": "\n        <a href=\"https://bsky.app/profile/elpis.bsky.social\">Taylor (Elpis)</a> computed metropolitan clusters as follows:\n        <ol>\n        <li>\n            A cell (3&quot;x3&quot; area in the GHS-POP grid) is initially designated as urban if it has:\n            <ul>\n            <li>at least 20% built area, or</li>\n            <li>at least 10% built area, and at least 1000/km<sup>2</sup> population density.</li>\n            </ul>\n            Each diagonal-contiguous set of urban cells forms an urban sector.\n        </li>\n        <li>\n            We then merge sectors into clusters in multiple stages:\n            <ul>\n            <li>sectors of any size with gaps under 300m are merged.</li>\n            <li>sectors of at least 10000 population and with gaps under 1 km are merged.</li>\n            <li>sectors of population A, B and with a gap under (min(pop(A), 50000) + min(pop(B), 50000))/20000 km are merged, if the gap contains no cells that have nonzero population or built surface that are not directly adjacent to the two sectors.</li>\n            <li>sectors of under 10000 population at this stage are excluded; the remaining sectors are combined with the cells within 150m of their boundaries, and any now-overlapping sectors are merged.</li>\n            <li>any holes in the sectors are filled, forming clusters.</li>\n            </ul>\n        </li>\n        <li>\n            A cluster is metropolitan if it has a population of at least 50000 and contains a core, and micropolitan otherwise. A core is a diagonal-contiguous set of cells which are either:\n            <ul>\n            <li>all at least 10% built area and at least 2500/km<sup>2</sup> population density, with a total population of 5000, or</li>\n            <li>all at least 5000/km<sup>2</sup> population density, with a total population of 1000.</li>\n            </ul>\n        </li>\n        </ol>\n        <p>\n        for efficiency, distances are computed taxicab on a diagonal grid; the overall effect of this is probably negligible.\n        </p>\n        <p>\n        Clusters with an area of less than 0.5 km<sup>2</sup> are excluded.\n        </p>\n\n        <p>\n        Names are assigned from datasets OSM, GeoNames cities, and Wikidata. In each case,\n        a name is assigned to a cluster if either it is within the cluster, or the cluster is\n        uniquely within a square of either 1&apos; by 1&apos; or 5&apos; by 5&apos; centered on the name.\n        </p>\n\n        <p>\n        For each of these 3 datasets, we first see if any names are assigned to the cluster. If so,\n        we prune all names with population less than half the largest, deduplicate the names for\n        ones that are similar, and then prune to at most 3 names, then hyphenate the names together.\n        If not, we move to the following dataset and repeat the process.\n        </p>\n\n        <p>\n        if no names are assigned, the cluster is named after its centroid coordinates,\n        with a parenthetical containing other geonames that map to the cluster. These\n        parenthetical names should not be treated as official names.\n        </p>\n        "
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "GHSL",
                "link": "https://human-settlement.emergency.copernicus.eu/"
            }
        ]
    },
    {
        "title": "Statistics Canada Boundary Files",
        "plural": true,
        "description": null,
        "names": [
            {
                "name": "CA Census Division",
                "text": null
            },
            {
                "name": "CA Population Center",
                "text": null
            },
            {
                "name": "CA CMA",
                "text": null
            },
            {
                "name": "CA Census Subdivision",
                "text": null
            },
            {
                "name": "CA Riding",
                "text": null
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "Statistics Canada",
                "link": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21"
            }
        ]
    },
    {
        "title": "Australian Census",
        "plural": false,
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
        "plural": true,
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
        "title": "Zillow",
        "plural": false,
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
        "plural": true,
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
        "title": "US Census TIGER/Line Shapefiles",
        "plural": true,
        "description": null,
        "names": [
            {
                "name": "Congressional District (2020s)",
                "text": null
            },
            {
                "name": "State House District",
                "text": "Updated for redistricting from:<ul><li>GA redistricting (for 2024 election): <a href=\"https://www.legis.ga.gov/joint-office/reapportionment\">GA Legislature</a>. Under &quot;House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX&quot;.</li><li>MI redistricting (for 2024 election): <a href=\"https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-house-plan\">MI CRC</a>.</li><li>MT redistricting (for 2024 election): <a href=\"https://mtredistricting.gov/state-legislative-maps-proposed-by-the-commission\">MT Legislature</a>.</li><li>NC redistricting (for 2024 election): <a href=\"https://www.ncleg.gov/redistricting\">NC Legislature</a>. Using &quot;Current District Plans (used for 2022 election).&quot;</li><li>ND redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li><li>OH redistricting (for 2024 election): <a href=\"https://www.ohiosos.gov/elections/ohio-candidates/district-maps/\">OH Secretary of State</a>.</li><li>SC redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li><li>WA redistricting (for 2024 election): <a href=\"https://geo.wa.gov/datasets/wa-ofm::washington-state-legislative-districts-2024/explore?location=46.911788%2C-120.933109%2C7.59\">WA Government</a>.</li><li>WI redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li></ul>"
            },
            {
                "name": "State Senate District",
                "text": "Updated for redistricting from:<ul><li>GA redistricting (for 2024 election): <a href=\"https://www.legis.ga.gov/joint-office/reapportionment\">GA Legislature</a>. Under &quot;House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX&quot;.</li><li>MI redistricting (for 2024 election): <a href=\"https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-senate-plan\">MI CRC</a>.</li><li>MT redistricting (for 2024 election): <a href=\"https://mtredistricting.gov/state-legislative-maps-proposed-by-the-commission\">MT Legislature</a>.</li><li>NC redistricting (for 2024 election): <a href=\"https://www.ncleg.gov/redistricting\">NC Legislature</a>. Using &quot;Current District Plans (used for 2022 election).&quot;</li><li>ND redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li><li>OH redistricting (for 2024 election): <a href=\"https://www.ohiosos.gov/elections/ohio-candidates/district-maps/\">OH Secretary of State</a>.</li><li>WA redistricting (for 2024 election): <a href=\"https://geo.wa.gov/datasets/wa-ofm::washington-state-legislative-districts-2024/explore?location=46.911788%2C-120.933109%2C7.59\">WA Government</a>.</li><li>WI redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li></ul>"
            },
            {
                "name": "Congressional District",
                "text": "Updated for redistricting from:<ul><li>AL redistricting (for 2024 election): <a href=\"https://www.sos.alabama.gov/alabama-votes/state-district-maps\">AL Secretary of State</a>. Under &quot;Shape files&quot; under &quot;Court ordered Congressional Districts&quot;.</li><li>GA redistricting (for 2024 election): <a href=\"https://www.legis.ga.gov/joint-office/reapportionment\">GA Legislature</a>. Under &quot;House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX&quot;.</li><li>LA redistricting (for 2024 election): <a href=\"https://redist.legis.la.gov/\">LA Legislature</a>. Under &quot;Enacted Plans From the 2024 1st Extraordinary Session&quot;</li><li>NC redistricting (for 2024 election): <a href=\"https://www.ncleg.gov/redistricting\">NC Legislature</a>. Using &quot;Current District Plans (used for 2022 election).&quot;</li><li>NY redistricting (for 2024 election): <a href=\"https://davesredistricting.org/\">DRA</a>. Shapefiles are not directly linked, but can be found by searching for the specific state.</li><li>AL redistricting (for 2026 election): <a href=\"https://www.sos.alabama.gov/alabama-votes/state-district-maps\">AL SOS</a>.</li><li>CA redistricting (for 2026 election): <a href=\"https://aelc.assembly.ca.gov/proposed-congressional-map\">CA Assembly</a>.</li><li>FL redistricting (for 2026 election): <a href=\"https://www.flsenate.gov/Session/Redistricting/Congressional\">FL Senate</a>.</li><li>LA redistricting (for 2026 election): <a href=\"https://redist.legis.la.gov/\">LA Legislature</a>. The relevant file is SB_121_Enrolled</li><li>NC redistricting (for 2026 election): <a href=\"https://www.ncleg.gov/Redistricting/C2025E\">NC Legislature</a>. Enacted 2025 (to be used for 2026 election)</li><li>OH redistricting (for 2026 election): <a href=\"https://www.ohiosos.gov/elections/district-maps#fed-congress-district-2026-2032\">OH Secretary of State</a>.</li><li>TN redistricting (for 2026 election): <a href=\"https://geodata.tn.gov/datasets/tn-congressional-districts/explore?location=35.801050%2C-86.022500%2C7\">TN GeoData</a>.</li><li>TX redistricting (for 2026 election): <a href=\"https://data.capitol.texas.gov/dataset/planc2333\">TX Capitol</a>.</li><li>UT redistricting (for 2026 election): <a href=\"https://opendata.gis.utah.gov/datasets/utah-us-congress-districts-2026-to-2032/about\">UT UGRIC</a>.</li></ul>"
            }
        ],
        "externalSources": [
            {
                "text": null,
                "linkText": "US Census",
                "link": "https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html"
            }
        ]
    },
    {
        "title": "Federal Court Jurisdictions",
        "plural": true,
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
        "title": "Kenneth C Black",
        "plural": false,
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
        "title": "USDA Economic Research Service",
        "plural": false,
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
        "title": "Dartmouth Atlas",
        "plural": false,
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
        "plural": true,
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