import re

import geopandas as gpd
import pandas as pd
import tqdm.auto as tqdm
import us
from permacache import permacache, stable_hash

from urbanstats.geometry.shapefiles.row_functions import column
from urbanstats.geometry.shapefiles.shapefile import (
    DataCredit,
    InternalSource,
    join_layers,
    make_shapefile,
)
from urbanstats.geometry.shapefiles.shapefiles.counties import COUNTIES
from urbanstats.geometry.shapefiles.shapefiles.districts import CONGRESSIONAL_DISTRICTS
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.universe.universe_provider.constants import us_domestic_provider


@permacache(
    "population_density/shapefiles/county_cross_cd_3",
    key_function=dict(
        cd_names=stable_hash, cd_dates=stable_hash, county_names=stable_hash
    ),
)
def county_cross_cd(cd_names, cd_dates, county_names):
    cds = join_layers(cd_names, cd_dates)
    counties = county_names.load()
    county_areas = dict(zip(counties.longname, counties.to_crs({"proj": "cea"}).area))

    db_all = []
    for state in tqdm.tqdm(us.STATES, desc="cross county CD"):
        cds_state = cds[
            cds.longname.apply(lambda x, state=state: x.startswith(state.abbr))
        ]
        counties_state = counties[
            counties.longname.apply(
                lambda x, state=state: x.endswith(state.name + ", USA")
            )
        ]
        db_state = gpd.overlay(
            cds_state, counties_state, keep_geom_type=True
        ).reset_index(drop=True)
        frac = db_state.to_crs({"proj": "cea"}).area / db_state.longname_2.apply(
            lambda x: county_areas[x]
        )
        mask = frac >= 0.003
        db_state = db_state[mask]
        db_all.append(db_state)
    db = pd.concat(db_all)
    db = db.reset_index(drop=True)
    db["shortname_sans_date"] = db["shortname_1"] + " in " + db["shortname_2"]
    # This is kinda a hack but it'll work.
    db["shortname_sans_date"] = db["shortname_sans_date"].apply(
        lambda x: re.sub(r" \([0-9]{4}\)", "", x)
    )
    db["longname_sans_date"] = db["shortname_sans_date"] + ", USA"
    db["shortname"] = db.apply(
        lambda x: f"{x.shortname_sans_date} ({x.start_date})", axis=1
    )
    db["longname"] = db["shortname"] + ", USA"
    return db


COUNTY_CROSS_CD = make_shapefile(
    geometry_key="county_cross_cd_4",
    path=county_cross_cd,
    path_inputs=(
        CONGRESSIONAL_DISTRICTS.names,
        CONGRESSIONAL_DISTRICTS.dates,
        COUNTIES.names,
    ),
    shortname_extractor=column("shortname"),
    longname_extractor=column("longname"),
    longname_sans_date_extractor=column("longname_sans_date"),
    filter=lambda x: True,
    meta=dict(type="County Cross CD", source="Census", type_category="Political"),
    does_overlap_self=False,
    special_data_sources=["congressional_representatives_indirect"],
    universe_provider=us_domestic_provider(),
    source_countries=InCountry("USA"),
    abbreviation="CXCD",
    data_credit=DataCredit(
        internal_source=InternalSource(
            external_sources=dict(
                text="We take the intersection of the county and congressional district shapefiles.",
                linkText="US Census",
                link="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html",
            )
        )
    ),
    include_in_syau=False,
    wikidata_sourcer=None,
)
