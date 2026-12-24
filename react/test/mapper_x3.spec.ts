import { testCode } from './mapper_playwright_utils'
import { test } from './playwright_utils'

const clusterMapMaxRadius = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampUridis,
    maxRadius=100,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapMaxRadius, 'cluster-map-max-radius', false)

const clusterMapClusterSpacing = `
clusterMap(
    data=hilliness,
    scale=linearScale(),
    ramp=rampUridis,
    clusterRadiusSpacing=100,
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', clusterMapClusterSpacing, 'cluster-map-cluster-spacing', false)

const asymmetricCenterValue = `
cMap(
    data=density_pw_1km,
    scale=linearScale(center=9000, max=9005, min=0),
    ramp=rampUridis
)`

testCode(test, 'Subnational Region', 'USA', asymmetricCenterValue, 'asymmetric-center-value', false)

testCode(test, 'Subnational Region', 'USA', `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    label="Multiline\\nLabel",
    basemap=noBasemap()
)`, 'multiline-label', false)

const negativeDefaultValue = `
condition (white > 0.7 & density_pw_1km < 1000)
cMap(
    data=pres_2020_margin,
    scale=linearScale(max=0, min=-0.75),
    ramp=rampUridis,
    basemap=noBasemap(backgroundColor=colorBlack),
    label="2020 Presidential Election Margin, among CCDs with 70%+ white and Density < 1000/km2",
    unit=unitDemocraticMargin
)`

testCode(test, 'County', 'USA', negativeDefaultValue, 'negative-default-value', true)

testCode(test, 'Subnational Region', 'USA', `cMap(
    data=log10(density_pw_1km),
    scale=linearScale(),
    ramp=rampUridis,
    label="log_{10}(Density)^{2}",
    basemap=noBasemap()
)`, 'label-with-subscript-superscript', false)
