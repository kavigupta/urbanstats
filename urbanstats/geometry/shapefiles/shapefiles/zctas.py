from urbanstats.geometry.shapefiles.row_functions import column
from urbanstats.geometry.shapefiles.shapefile import make_shapefile
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.universe.universe_provider.constants import us_domestic_provider

ZCTAs = make_shapefile(
    geometry_key="census_zctas",
    path="named_region_shapefiles/cb_2018_us_zcta510_500k.zip",
    shortname_extractor=column("ZCTA5CE10"),
    longname_extractor=column("ZCTA5CE10") + ", USA",
    filter=lambda x: True,
    additional_columns_computer={"geoid": column("GEOID10")},
    meta=dict(type="ZIP", source="Census", type_category="Small"),
    does_overlap_self=False,
    special_data_sources=[
        ("census", "zip code tabulation area"),
        "congressional_representatives_indirect",
    ],
    universe_provider=us_domestic_provider(),
    source_countries=InCountry("USA"),
    abbreviation="ZIP",
    data_credit_title="US Census Boundary Files",
    data_credit=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html",
    ),
    include_in_syau=False,
    wikidata_sourcer=None,
)
