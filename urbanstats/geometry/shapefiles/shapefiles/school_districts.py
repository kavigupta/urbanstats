from collections import Counter

import geopandas as gpd
import pandas as pd
from permacache import permacache, stable_hash

from urbanstats.geometry.shapefiles.row_functions import column
from urbanstats.geometry.shapefiles.shapefile import make_shapefile
from urbanstats.geometry.shapefiles.shapefiles.counties import COUNTIES
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.universe.universe_provider.constants import us_domestic_provider


@permacache(
    "population_density/shapefiles/school_district_shapefiles",
    key_function=dict(county_names=stable_hash),
)
def school_district_shapefiles(county_names):
    paths = [
        f"named_region_shapefiles/cb_2022_us_{ident}_500k.zip"
        for ident in ["elsd", "scsd", "unsd"]
    ]
    frame = gpd.GeoDataFrame(
        pd.concat([gpd.read_file(path) for path in paths]).reset_index(drop=True)
    )
    full_names = frame.NAME + ", " + frame.STATE_NAME
    u = Counter(full_names)
    duplicated = {x for x in u if u[x] > 1}
    duplicated_mask = full_names.apply(lambda x: x in duplicated)
    duplicated_districts = frame[duplicated_mask]
    counties = county_names.load()
    joined = gpd.overlay(counties, duplicated_districts.to_crs("epsg:4326"))
    areas = joined.area
    geoid_to_county = {}
    for geoid in set(joined.GEOID):
        filt = joined[joined.GEOID == geoid]
        geoid_to_county[geoid] = filt.iloc[areas[filt.index].argmax()].shortname
    frame["suffix"] = frame.GEOID.apply(
        lambda x: "" if x not in geoid_to_county else f" ({geoid_to_county[x]})"
    )
    return frame


SCHOOL_DISTRICTS = make_shapefile(
    geometry_key="school_districts_2",
    path=school_district_shapefiles,
    path_inputs=(COUNTIES.names,),
    shortname_extractor=column("NAME"),
    longname_extractor=column("NAME")
    + column("suffix")
    + ", "
    + column("STATE_NAME")
    + ", USA",
    filter=lambda x: True,
    meta=dict(type="School District", source="Census", type_category="School"),
    # This has all kinds of districts, some of which are not unified
    # So e.g., elementary districts can overlap with high school districts
    does_overlap_self=True,
    universe_provider=us_domestic_provider(),
    source_countries=InCountry("USA"),
    abbreviation="SCLD",
    data_credit_title="US Census Boundary Files",
    data_credit=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html",
    ),
    include_in_syau=True,
    wikidata_sourcer=None,
    special_data_sources=["congressional_representatives_indirect"],
)
