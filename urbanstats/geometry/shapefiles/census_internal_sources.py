from urbanstats.geometry.shapefiles.shapefile import InternalSource

US_CENSUS_CARTOGRAPHIC_BOUNDARIES = InternalSource(
    external_sources=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html",
    ),
    title="US Census Cartographic Boundaries",
)

US_CENSUS_BOUNDARY_FILES = InternalSource(
    external_sources=dict(
        linkText="US Census",
        link="https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html",
    ),
    title="US Census Boundary Files",
)
