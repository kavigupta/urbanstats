import functools
import pickle
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from urbanstats.data.wikipedia.congressional_wikidata import (
    CongressionalDistrictWikidataSourcer,
)
from urbanstats.geometry.shapefiles.row_functions import RowFunction, column
from urbanstats.geometry.shapefiles.shapefile import (
    DataCredit,
    InternalSource,
    make_shapefile,
)
from urbanstats.geometry.shapefiles.shapefiles.districts import load_shapefile
from urbanstats.geometry.shapefiles.source_countries import InCountry
from urbanstats.universe.universe_provider.constants import us_domestic_provider

decades = range(1780, 2010 + 1, 10)


def to_year(congress_number):
    congress_number_zero_indexed = congress_number - 1
    year_congress_start = 1789  # 1st Congress started in 1789
    return congress_number_zero_indexed * 2 + year_congress_start


def start_of_decade(decade):
    # 1st congress started in 1789; so 1787 is the 0th,
    # 1785 is the -1st, and 1783 (the "first" congress of the decade) is the -2nd
    return (decade - 1780) // 2 - 2


def end_of_decade(decade):
    return start_of_decade(decade) + 4


@lru_cache(maxsize=None)
def all_districts():
    with open(
        "named_region_shapefiles/congressional_districts/combo/historical.pkl", "rb"
    ) as f:
        return pickle.load(f)


def filter_for_decade(decade):
    table = all_districts()
    start = start_of_decade(decade)
    end = end_of_decade(decade)
    filt = table[(table.start <= end) & (table.end >= start)]
    filt = filt.copy()
    filt.start = np.maximum(filt.start, start)
    filt.end = np.minimum(filt.end, end)
    return filt


@dataclass(frozen=True)
class CongressYear(RowFunction):
    """The year the congress whose number inner gives started."""

    inner: RowFunction

    def __call__(self, row):
        return to_year(self.inner(row))


@dataclass(frozen=True)
class HistoricalShortname(RowFunction):
    include_date: bool = True

    def __call__(self, row):
        if "start" in row:
            year = to_year(row.start)
        else:
            year = row.start_date
        district = int(row["district"])
        if district == -1:
            district = "NA"
        elif district == 0:
            district = "AL"
        else:
            district = f"{district:02d}"
        name = f'{row["state"]}-{district}'
        if self.include_date:
            return f"{name} ({year})"
        return name


version_for_decade = {"default": 0.2}

HISTORICAL_CONGRESSIONALs = {
    f"historical_congressional_{decade}": make_shapefile(
        geometry_key=f"historical_congressional_{decade}_{version_for_decade.get(decade, version_for_decade['default'])}",
        path=functools.partial(filter_for_decade, decade),
        shortname_extractor=HistoricalShortname(),
        cleanname_extractor=HistoricalShortname(include_date=False),
        longname_extractor=HistoricalShortname() + ", USA",
        longname_sans_date_extractor=HistoricalShortname(include_date=False) + ", USA",
        filter=lambda x: True,
        meta=dict(
            type=f"Congressional District ({decade}s)",
            source="UCLA",
            type_category="Political",
        ),
        # Historical congressional districts do not overlap themselves, because we group together everything in a decade
        does_overlap_self=True,
        abbreviation="CONG",
        universe_provider=us_domestic_provider(),
        source_countries=InCountry("USA"),
        special_data_sources=["congressional_representatives"],
        data_credit=DataCredit(
            internal_source=InternalSource(
                external_sources=dict(
                    text="We adapt Jeffrey B. Lewis, Brandon DeVine, and Lincoln Pritcher with Kenneth C. Martis"
                    " to unclip the coastlines.",
                    linkText="Explanation of unclipping, and changes",
                    link="https://github.com/kavigupta/historical-congressional-unclipped",
                ),
                title="Historical Congressional Districts",
            )
        ),
        start_date=CongressYear(column("start")),
        end_date=CongressYear(column("end")) + 1,
        start_date_overall=decade + 3 if decade != 1780 else 1789,
        end_date_overall=decade + 12,
        include_in_syau=False,
        wikidata_sourcer=CongressionalDistrictWikidataSourcer(),
    )
    for decade in decades
}

HISTORICAL_CONGRESSIONALs["historical_congressional_2020"] = make_shapefile(
    geometry_key="historical_congressional_2020_3",
    path=lambda: load_shapefile("cd118", only_keep="past", minimum_district_length=2),
    shortname_extractor=HistoricalShortname(),
    cleanname_extractor=HistoricalShortname(include_date=False),
    longname_extractor=HistoricalShortname() + ", USA",
    longname_sans_date_extractor=HistoricalShortname(include_date=False) + ", USA",
    filter=lambda x: True,
    meta=dict(
        type="Congressional District (2020s)",
        source="Census",
        type_category="Political",
    ),
    # See above
    does_overlap_self=True,
    abbreviation="CONG",
    universe_provider=us_domestic_provider(),
    source_countries=InCountry("USA"),
    special_data_sources=["congressional_representatives"],
    data_credit=DataCredit(
        internal_source=InternalSource(
            external_sources=dict(
                text="2020s data is from the US Census Bureau.",
                linkText="US Census",
                link="https://www2.census.gov/geo/tiger/TIGER2020/CD/",
            )
        )
    ),
    start_date=column("start_date"),
    end_date=column("end_date"),
    start_date_overall=2023,
    end_date_overall=2026,
    include_in_syau=False,
    wikidata_sourcer=CongressionalDistrictWikidataSourcer(),
)
