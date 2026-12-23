from urbanstats.geometry.shapefiles.row_functions import column
from urbanstats.geometry.shapefiles.shapefile import (
    DataCredit,
    InternalSource,
    make_shapefile,
)
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.universe.universe_provider.constants import us_domestic_provider

MEDIA_MARKETS = make_shapefile(
    geometry_key="media_markets_2",
    path="named_region_shapefiles/NatDMA.zip",
    shortname_extractor=column("NAME") + " Media Market",
    cleanname_extractor=column("NAME"),
    longname_extractor=column("NAME") + " Media Market, USA",
    filter=lambda x: x.NAME != "National",
    meta=dict(
        type="Media Market",
        source="Nielsen via Kenneth C Black",
        type_category="Oddball",
    ),
    does_overlap_self=False,
    universe_provider=us_domestic_provider(),
    source_countries=InCountry("USA"),
    abbreviation="MMAR",
    data_credit=DataCredit(
        internal_source=InternalSource(
            external_sources=dict(
                linkText="Kenneth C Black",
                link="https://datablends.us/2021/01/14/a-useful-dma-shapefile-for-tableau-and-alteryx/",
            ),
            title="Kenneth C Black",
            plural=False,
        )
    ),
    include_in_syau=True,
    wikidata_sourcer=None,
    special_data_sources=["congressional_representatives_indirect"],
)
