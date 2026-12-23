from urbanstats.geometry.shapefiles.shapefile import InternalSource

US_CENSUS_CARTOGRAPHIC_BOUNDARIES = InternalSource(
    external_sources=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html",
    ),
    title="US Census Cartographic Boundaries",
    plural=True,
)

US_CENSUS_BOUNDARY_FILES = InternalSource(
    external_sources=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html",
    ),
    title="US Census Boundary Files",
    plural=True,
)

US_CENSUS_TIGER_LINE = InternalSource(
    external_sources=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html",
    ),
    title="US Census TIGER/Line Shapefiles",
    plural=True,
)

STATISTICS_CANADA_BOUNDARY_FILES = InternalSource(
    external_sources=dict(
        linkText="Statistics Canada",
        link="https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21",
    ),
    title="Statistics Canada Boundary Files",
    plural=True,
)
