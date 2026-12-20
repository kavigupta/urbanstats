import Color from 'color'
import indefinite from 'indefinite'
import React, { ReactNode, useMemo, useState } from 'react'
import { FullscreenControl, MapRef } from 'react-map-gl/maplibre'

import 'maplibre-gl/dist/maplibre-gl.css'
import { urlFromPageDescriptor } from '../navigation/PageDescriptor'
import { RelativeLoader } from '../navigation/loading'
import { useColors } from '../page_template/colors'
import { relatedSettingsKeys, relationshipKey, useSettings } from '../page_template/settings'
import { randomColor } from '../utils/color'
import { geometry } from '../utils/geometry'
import { notWaiting, promiseStream, waiting } from '../utils/promiseStream'
import { Feature, IRelatedButton, IRelatedButtons } from '../utils/protos'
import { isAllowedToBeShown } from '../utils/restricted-types'
import { loadFeatureFromPossibleSymlink } from '../utils/symlinks'
import { NormalizeProto } from '../utils/types'

import { atlasStyle } from './atlas-style'
import { CommonMaplibreMap, MapAttribution, Polygon, PolygonFeatureCollection, useZoomFirstFeature } from './map-common'

interface ArticleMapProps {
    articleType: string
    related: NormalizeProto<IRelatedButtons>[]
    longname: string
}

export function ArticleMap(props: ArticleMapProps): ReactNode {
    const [mapRef, setMapRef] = useState<MapRef | null>(null)

    const features = useArticleFeatures(props)

    const readyFeatures = useMemo(() => features.filter(notWaiting), [features])

    useZoomFirstFeature(mapRef, features)

    const firstFeatureWaiting = features.length > 0 && features[0] === waiting

    return (
        <>
            <div style={{ position: 'relative' }}>
                <RelativeLoader loading={firstFeatureWaiting} />
                <CommonMaplibreMap
                    ref={setMapRef}
                    label={`Map of ${props.longname}`}
                >
                    <PolygonFeatureCollection features={readyFeatures} clickable={true} />
                    <FullscreenControl position="top-left" />
                </CommonMaplibreMap>
            </div>
            <MapAttribution>
                <a
                    href={urlFromPageDescriptor({ kind: 'dataCredit', hash: `#shapefile_${props.articleType}` }).toString()}
                    target="_blank"
                    rel="noreferrer"
                >
                    What is
                    {' '}
                    {indefinite(props.articleType)}
                    ?
                </a>
            </MapAttribution>
        </>
    )
}

function useArticleFeatures({ articleType, related, longname }: ArticleMapProps): (GeoJSON.Feature | typeof waiting)[] {
    const settings = useSettings(['show_historical_cds', 'show_person_circles'])
    const relatedCheckboxSettings = useSettings(relatedSettingsKeys(articleType))

    const colors = useColors()

    // The shapes are loaded separately from their colors, so that changing the colors (the theme, colorblind mode) doesn't reload them
    const { shapes, geometries } = useMemo(() => {
        const getRelated = (key: string): NormalizeProto<IRelatedButton>[] => {
            const element = related.filter(
                x => x.relationshipType === key)
                .map(x => x.buttons)[0]
            return element
        }

        const relateds = (['contained_by', 'intersects', 'borders', 'contains', 'same_geography'] as const).flatMap(
            relationship => getRelated(relationship).map(button => ({ ...button, halo: relationship === 'borders' })),
        )

        const relatedShapes = (() => {
            const result: { name: string, halo: boolean }[] = []
            for (let i = relateds.length - 1; i >= 0; i--) {
                if (!isAllowedToBeShown(relateds[i].rowType, settings)) {
                    continue
                }
                const key = relationshipKey(articleType, relateds[i].rowType)
                if (!relatedCheckboxSettings[key]) {
                    continue
                }

                result.push({ name: relateds[i].longname, halo: relateds[i].halo })
            }
            return result
        })()

        const allShapes = [{ name: longname, halo: true }, ...relatedShapes]
        return {
            shapes: allShapes,
            geometries: promiseStream(allShapes.map(async ({ name }) => geometry(await loadFeatureFromPossibleSymlink(name) as NormalizeProto<Feature>)), 'polygonFeatureCollection'),
        }
    }, [articleType, longname, related, relatedCheckboxSettings, settings])

    const loadedGeometries = geometries.use()
    const blue = colors.hueColors.blue

    return useMemo(() => loadedGeometries.map((loadedGeometry, i) => {
        if (loadedGeometry === waiting) {
            return waiting
        }
        const { name, halo } = shapes[i]
        const polygon: Polygon = i === 0
            ? { name, ...atlasStyle(blue, 0.25, true), clickable: false }
            : { name, ...atlasStyle(randomColor(name, Color(blue).hue(), 60), 0.05, halo) }
        return { type: 'Feature' as const, properties: polygon, geometry: loadedGeometry }
    }), [loadedGeometries, shapes, blue])
}
