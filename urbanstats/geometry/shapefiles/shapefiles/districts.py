import os
import tempfile
import zipfile
from dataclasses import dataclass

import geopandas as gpd
import numpy as np
import pandas as pd

from urbanstats.compatibility.compatibility import remapping_pickle
from urbanstats.data.wikipedia.congressional_wikidata import (
    CongressionalDistrictWikidataSourcer,
)
from urbanstats.geometry.districts import consistent_district_padding
from urbanstats.geometry.shapefiles.row_functions import RowFunction, column
from urbanstats.geometry.shapefiles.shapefile import (
    DataCredit,
    InternalSource,
    make_shapefile,
)
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.geometry.temporal_stacking import collapse_unchanged
from urbanstats.universe.universe_provider.constants import us_domestic_provider

nc_leg = dict(
    linkText="NC Legislature",
    link="https://www.ncleg.gov/redistricting",
    text='Using "Current District Plans (used for 2022 election)."',
)

ga_leg = dict(
    linkText="GA Legislature",
    link="https://www.legis.ga.gov/joint-office/reapportionment",
    text='Under "House Districts- As passed Dec. 5, 2023- House Committee Chair- House Bill 1EX".',
)

al_sos = dict(
    linkText="AL Secretary of State",
    link="https://www.sos.alabama.gov/alabama-votes/state-district-maps",
    text='Under "Shape files" under "Court ordered Congressional Districts".',
)

la_leg = dict(
    linkText="LA Legislature",
    link="https://redist.legis.la.gov/",
    text='Under "Enacted Plans From the 2024 1st Extraordinary Session"',
)

mt_leg = dict(
    linkText="MT Legislature",
    link="https://mtredistricting.gov/state-legislative-maps-proposed-by-the-commission",
)

oh_sos = dict(
    linkText="OH Secretary of State",
    link="https://www.ohiosos.gov/elections/ohio-candidates/district-maps/",
)

wa_leg = dict(
    linkText="WA Government",
    link="https://geo.wa.gov/datasets/wa-ofm::washington-state-legislative-districts-2024/explore?location=46.911788%2C-120.933109%2C7.59",
)

dra = dict(
    linkText="DRA",
    link="https://davesredistricting.org/",
    text="Shapefiles are not directly linked, but can be found by searching for the specific state.",
)

mid_district_redistricting_for_2025 = {
    "cd118": dict(
        states_and_sources={
            "NY": dra,
            "NC": nc_leg,
            "GA": ga_leg,
            "AL": al_sos,
            "LA": la_leg,
        },
        prefix="named_region_shapefiles/redistricting/CD-",
    ),
    "sldl": dict(
        states_and_sources={
            "GA": ga_leg,
            "MI": dict(
                linkText="MI CRC",
                link="https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-house-plan",
            ),
            "MT": mt_leg,
            "NC": nc_leg,
            "ND": dra,
            "OH": oh_sos,
            "SC": dra,
            "WA": wa_leg,
            "WI": dra,
        },
        prefix="named_region_shapefiles/redistricting/HD-",
    ),
    "sldu": dict(
        states_and_sources={
            "GA": ga_leg,
            "MI": dict(
                linkText="MI CRC",
                link="https://www.michigan.gov/micrc/mapping-process-2024/final-remedial-state-senate-plan",
            ),
            "MT": mt_leg,
            "NC": nc_leg,
            "ND": dra,
            "OH": oh_sos,
            "WA": wa_leg,
            "WI": dra,
        },
        prefix="named_region_shapefiles/redistricting/SD-",
    ),
}

ca_leg = dict(
    linkText="CA Assembly",
    link="https://aelc.assembly.ca.gov/proposed-congressional-map",
)

ut_gov = dict(
    linkText="UT UGRIC",
    link="https://opendata.gis.utah.gov/datasets/utah-us-congress-districts-2026-to-2032/about",
)

tx_capitol = dict(
    linkText="TX Capitol",
    link="https://data.capitol.texas.gov/dataset/planc2333",
)

oh_sos_2 = dict(
    linkText="OH Secretary of State",
    link="https://www.ohiosos.gov/elections/district-maps#fed-congress-district-2026-2032",
)

tn_gov = dict(
    linkText="TN GeoData",
    link="https://geodata.tn.gov/datasets/tn-congressional-districts/explore?location=35.801050%2C-86.022500%2C7",
)

nc_leg_2 = dict(
    linkText="NC Legislature",
    link="https://www.ncleg.gov/Redistricting/C2025E",
    text="Enacted 2025 (to be used for 2026 election)",
)

la_gov = dict(
    linkText="LA Legislature",
    link="https://redist.legis.la.gov/",
    text="The relevant file is SB_121_Enrolled",
)

al_sos_2 = dict(
    linkText="AL SOS",
    link="https://www.sos.alabama.gov/alabama-votes/state-district-maps",
)

fl_sen = dict(
    linkText="FL Senate",
    link="https://www.flsenate.gov/Session/Redistricting/Congressional",
)

mid_district_redistricting_for_2027 = {
    "cd118": dict(
        states_and_sources={
            "CA": ca_leg,
            "UT": ut_gov,
            "TX": tx_capitol,
            "OH": oh_sos_2,
            "TN": tn_gov,
            "NC": nc_leg_2,
            "LA": la_gov,
            "AL": al_sos_2,
            "FL": fl_sen,
        },
        prefix="named_region_shapefiles/redistricting/2027/CD-",
    ),
}

all_redistricting = {
    2025: mid_district_redistricting_for_2025,
    2027: mid_district_redistricting_for_2027,
}

version_tag_by_file_name = {
    "cd118": "_8",
    "sldl": "_6.1",
    "sldu": "_6.1",
}


def get_district_column(table):
    if "DISTRICT" in table.columns:
        col = "DISTRICT"
    elif "DISTRICT_I" in table.columns:
        col = "DISTRICT_I"
    elif "DISTRICTNO" in table.columns:
        col = "DISTRICTNO"
    elif "District" in table.columns:
        col = "District"
    elif "NAME" in table.columns:
        col = "NAME"
    else:
        raise ValueError("No district column found: " + str(table.columns))
    return table[col].apply(
        lambda x: f"{int(x):02d}" if not isinstance(x, str) or x.isnumeric() else x
    )


def read_shapefile(path):
    """
    path contains a zip that might contain a folder with a shapefile
    """

    with tempfile.TemporaryDirectory() as tmpdirname:
        with zipfile.ZipFile(path, "r") as zip_ref:
            zip_ref.extractall(tmpdirname)
        all_filenames = [
            os.path.join(tmpdirname, folder, path)
            for folder, _, files in os.walk(tmpdirname)
            for path in files
            if path.endswith(".shp")
        ]
        assert len(all_filenames) == 1, all_filenames
        return gpd.read_file(all_filenames[0])


def load_districts_all_2020s(file_name, *, minimum_district_length):
    with open(
        f"named_region_shapefiles/current_district_shapefiles/shapefiles/{file_name}.pkl",
        "rb",
    ) as f:
        result = remapping_pickle().Unpickler(f).load()

    result = result[["state", "district", "geometry"]].reset_index(drop=True)

    result["start_date"] = 2023
    result["end_date"] = 2032

    for year, redistricted in sorted(all_redistricting.items()):
        if file_name in redistricted:
            result = _handle_redistricting(redistricted[file_name], result, year)

    result.district = consistent_district_padding(
        result.state, result.district.apply(str), minimum_length=minimum_district_length
    )
    result = collapse_unchanged(result, identity_columns=("state", "district"))
    return result


def _handle_redistricting(redistricted, result, year_start):
    for state in redistricted["states_and_sources"]:
        for_state = read_shapefile(f"{redistricted['prefix']}{state}.zip").to_crs(
            "epsg:4326"
        )
        for_state["district"] = get_district_column(for_state)
        for_state["state"] = state
        for_state["start_date"] = year_start
        for_state["end_date"] = 2032
        # only the ones that haven't already been redistricted
        [state_idxs] = np.where(
            (result["state"] == state) & (result["end_date"] == 2032)
        )
        result.loc[state_idxs, "end_date"] = year_start - 1
        result = result.copy()
        for_state = for_state[list(result)]
        result = pd.concat(
            [result.to_crs("epsg:4326"), for_state.to_crs("epsg:4326")]
        ).reset_index(drop=True)
    return result


def load_shapefile(file_name, *, only_keep, minimum_district_length):
    result = load_districts_all_2020s(
        file_name, minimum_district_length=minimum_district_length
    )

    if only_keep == "up-to-date":
        return result[result["end_date"] == 2032].reset_index(drop=True)
    if only_keep == "past":
        return result[result["end_date"] < 2032].reset_index(drop=True)
    raise ValueError(f"Unknown value for only_keep: {only_keep}")


@dataclass(frozen=True)
class DistrictShortname(RowFunction):
    district_abbrev: str
    include_date: bool = True

    def __call__(self, row):
        district = row["district"]
        if district == "" or district.isnumeric() and int(district) == 0:
            district = "AL"
        dist_name = f'{row["state"]}-{self.district_abbrev}{district}'
        if self.include_date:
            return f'{dist_name} ({row["start_date"]})'
        return dist_name


def external_sources_for_redistricting(file_name):
    result = []
    for year, redistricted in all_redistricting.items():
        if file_name in redistricted:
            for state, dc in sorted(
                redistricted[file_name]["states_and_sources"].items()
            ):
                result.append(
                    {
                        **dc,
                        "linkText": f"{state} redistricting (for {year-1} election): {dc['linkText']}",
                    }
                )
    return result


# pylint: disable-next=too-many-arguments
def districts(
    file_name,
    district_type,
    district_abbrev,
    *,
    abbreviation,
    overrides=None,
    external_source,
    minimum_district_length,
    does_overlap_self,
    special_data_sources=(),
    wikidata_sourcer=None,
):
    return make_shapefile(
        geometry_key=f"current_districts_{file_name}"
        + version_tag_by_file_name.get(file_name, ""),
        path=lambda: load_shapefile(
            file_name,
            only_keep="up-to-date",
            minimum_district_length=minimum_district_length,
        ),
        shortname_extractor=DistrictShortname(district_abbrev),
        cleanname_extractor=DistrictShortname(district_abbrev, include_date=False),
        longname_extractor=DistrictShortname(district_abbrev) + ", USA",
        longname_sans_date_extractor=DistrictShortname(
            district_abbrev, include_date=False
        )
        + ", USA",
        meta=dict(type=district_type, source="Census", type_category="Political"),
        filter=lambda x: True,
        does_overlap_self=does_overlap_self,
        universe_provider=us_domestic_provider(overrides),
        source_countries=InCountry("USA"),
        special_data_sources=special_data_sources,
        abbreviation=abbreviation,
        data_credit=DataCredit(
            internal_source=InternalSource(
                external_sources=[external_source]
                + external_sources_for_redistricting(file_name)
            )
        ),
        start_date=column("start_date"),
        end_date=column("end_date"),
        start_date_overall=2023,
        end_date_overall=2032,
        include_in_syau=False,
        wikidata_sourcer=wikidata_sourcer,
    )


CONGRESSIONAL_DISTRICTS = districts(
    "cd118",
    "Congressional District",
    "",
    abbreviation="CONG",
    external_source=dict(
        linkText="US Census",
        link="https://www2.census.gov/geo/tiger/TIGER_RD18/LAYER/CD",
    ),
    minimum_district_length=2,
    does_overlap_self=False,
    special_data_sources=["congressional_representatives"],
    wikidata_sourcer=CongressionalDistrictWikidataSourcer(),
)

district_shapefiles = dict(
    congress=CONGRESSIONAL_DISTRICTS,
    state_house=districts(
        "sldl",
        "State House District",
        "HD",
        abbreviation="STHD",
        overrides={
            "HI-HD51 (2023), USA": ["Hawaii, USA"],
            "OH-HD13 (2025), USA": ["Ohio, USA"],
            "PA-HD001 (2023), USA": ["Pennsylvania, USA"],
            "RI-HD75 (2023), USA": ["Rhode Island, USA"],
        },
        external_source=dict(
            linkText="US Census",
            link="https://www2.census.gov/geo/tiger/TIGER2018/SLDL/",
        ),
        minimum_district_length=0,
        does_overlap_self=False,
        special_data_sources=["congressional_representatives_indirect"],
    ),
    state_senate=districts(
        "sldu",
        "State Senate District",
        "SD",
        abbreviation="STSD",
        overrides={"HI-SD25 (2023), USA": ["Hawaii, USA"]},
        external_source=dict(
            linkText="US Census",
            link="https://www2.census.gov/geo/tiger/TIGER2018/SLDU/",
        ),
        minimum_district_length=0,
        does_overlap_self=False,
        special_data_sources=["congressional_representatives_indirect"],
    ),
)
