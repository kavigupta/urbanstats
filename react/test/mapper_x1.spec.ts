import { testCode } from './mapper_playwright_utils'
import { test } from './playwright_utils'

const clusterMapBasic = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampUridis,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapBasic, 'cluster-map-basic', false)

const clusterMapWeightedByArea = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampUridis,
    relativeArea=area,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapWeightedByArea, 'cluster-map-weight-by-area', false)

const clusterMapCommuteTransitPopulation = `
clusterMap(
    data=commute_transit,
    scale=linearScale(max=0.25),
    ramp=rampUridis,
    maxRadius=60,
    relativeArea=population
)
`

testCode(test, 'County', 'USA', clusterMapCommuteTransitPopulation, 'cluster-map-commute-transit-population', false)

const clusterMapCommuteTransitArea = `
clusterMap(
    data=commute_transit,
    scale=linearScale(max=0.25),
    ramp=rampUridis,
    maxRadius=60,
    relativeArea=area
)
`

testCode(test, 'County', 'USA', clusterMapCommuteTransitArea, 'cluster-map-commute-transit-area', false)

const clusterMapRampBone = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampBone,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapRampBone, 'cluster-map-ramp-bone', false)

const clusterMapRampViridis = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampViridis,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapRampViridis, 'cluster-map-ramp-viridis', false)

const clusterMapOpacity = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampUridis,
    opacity=0.45,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapOpacity, 'cluster-map-opacity', false)
