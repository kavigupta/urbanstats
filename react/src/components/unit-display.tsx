import React, { CSSProperties, ReactNode } from 'react'

import { useColors } from '../page_template/colors'
import { useSetting, useUnitSettings } from '../page_template/settings'
import { HumanReadableElement } from '../utils/human-readable-element'
import { reifyReact } from '../utils/human-readable-name'
import { Hue, signLabel, StoredUnit, Unit, UnitPlacement, UnitSettings, writeQuantity } from '../utils/quantity'
import { UnitType } from '../utils/unit'

/** A quantity as it is displayed: the number and its unit, which sit in separate columns. */
export interface DisplayedQuantity {
    value: ReactNode
    unit: ReactNode
}

/**
 * Whether a comparison against a quantity of this unit reads as its opposite, which it does below
 * zero wherever the sign is carried by a label, as for a lead or a coordinate, since the number is
 * then written as a size.
 */
function flipsInequality(unit: Unit, value: number): boolean {
    return signLabel(unit, value) !== undefined && value <= 0
}

export function renderInequality(value: number, stored: StoredUnit, inequality: 'leq' | 'geq'): string {
    const reads = flipsInequality(stored.unit, value) ? (inequality === 'leq' ? 'geq' : 'leq') : inequality
    return reads === 'leq' ? '\u2264' /* ≤ */ : '\u2265' /* ≥ */
}

function unitColumn(name: HumanReadableElement[], settings: UnitSettings): ReactNode {
    return <span>{name.length === 0 ? <>&nbsp;</> : reifyReact(name, settings)}</span>
}

// Party colors are picked against the page background, so colorblind mode leaves them off tinted ones
export function usePartyColored(onTint: boolean): boolean {
    const [colorblindMode] = useSetting('colorblind_mode')
    return !(onTint && colorblindMode)
}

/** A quantity written in a party's color, set flush right so that a fourth digit overflows left. */
function InParty({ value, hue }: { value: string, hue: Hue }): ReactNode {
    const colors = useColors()
    const spanStyle: CSSProperties = { color: colors.hueColors[hue], display: 'flex', justifyContent: 'flex-end' }
    return <span style={spanStyle}>{value}</span>
}

export function renderQuantity(value: number, stored: StoredUnit, settings: UnitSettings, placement: UnitPlacement, partyColored: boolean): DisplayedQuantity {
    const { renderedValue, unitName, hue } = writeQuantity(value, stored, settings, placement)
    return {
        value: hue === undefined || !partyColored ? <span>{renderedValue}</span> : <InParty value={renderedValue} hue={hue} />,
        unit: unitColumn(unitName, settings),
    }
}

/**
 * A number and its unit as one run of text, for anywhere they are written together. Two runs are
 * rasterized apart, and where the line sits on a half pixel each rounds its own way, leaving the
 * unit a pixel off the number. The zero width space is where the line may still break.
 */
export function QuantityTogether({ value, stored, partyColored }: { value: number, stored: StoredUnit, partyColored: boolean }): ReactNode {
    const settings = useUnitSettings()
    const { renderedValue, unitName, hue } = writeQuantity(value, stored, settings, 'afterNumber')
    const colors = useColors()
    return (
        <span style={hue === undefined || !partyColored ? undefined : { color: colors.hueColors[hue] }}>
            {renderedValue}
            {unitName.length === 0 ? '' : '\u200b'}
            {reifyReact(unitName, settings)}
        </span>
    )
}

export function getUnit(unit: UnitType): ReactNode {
    switch (unit) {
        case 'percentage':
        case 'percentageChange':
            return <span>%</span>
        case 'fatalities':
            return <span>fatalities</span>
        case 'fatalitiesPerCapita':
            return <span>fatalities per capita</span>
        case 'density':
        case 'densityChange':
            return (
                <span>
                    people per&nbsp;km
                    <sup>2</sup>
                </span>
            )
        case 'population':
            return <span>people</span>
        case 'area':
            return (
                <span>
                    km
                    <sup>2</sup>
                </span>
            )
        case 'distanceInKm':
            return <span>km</span>
        case 'distanceInM':
            return <span>m</span>
        case 'democraticMargin':
            return <span>% margin</span>
        case 'temperature':
            return <span>&deg;F</span>
        case 'time':
            return <span>time</span>
        case 'distancePerYear':
            return (
                <span>
                    m/yr
                </span>
            )
        case 'contaminantLevel':
            return (
                <span>
                    &mu;g/m
                    <sup>3</sup>
                </span>
            )
        case 'number':
            return <span>&nbsp;</span>
        case 'usd':
            return <span>$</span>
        case 'minutes':
            return <span>minutes</span>
        case 'partyPctBlue':
        case 'partyPctRed':
        case 'partyPctOrange':
        case 'partyPctTeal':
        case 'partyPctGreen':
        case 'partyPctPurple':
            return <span>%</span>
        case 'partyChangeBlue':
        case 'partyChangeRed':
        case 'partyChangeOrange':
        case 'partyChangeTeal':
        case 'partyChangeGreen':
        case 'partyChangePurple':
            return <span>% change</span>
        case 'leftMargin':
            return <span>% left margin</span>
        case 'latitude':
            return <span>degrees latitude</span>
        case 'longitude':
            return <span>degrees longitude</span>
    }
}
