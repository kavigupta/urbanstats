import React, { ReactNode, useRef, useState } from 'react'

import { useUnitSettings } from '../../page_template/settings'
import type { ActionOptions } from '../settings/EditMapperPanel'
import { describeGeographies, mapPageTitle, type MapSettings } from '../settings/utils'

import type { DescribeMap, MapDescription, StatisticChoice } from './describe-map'

export function DescribeMapBox({ setMapSettings }: { setMapSettings: (settings: MapSettings, options: ActionOptions) => void }): ReactNode {
    const [query, setQuery] = useState('')
    const [loading, setLoading] = useState(false)
    // chosen is undefined when nothing matched well enough to map
    const [result, setResult] = useState<{ description: MapDescription, chosen: StatisticChoice | undefined, alternatives: MapDescription[] }>()
    const describeMap = useRef<Promise<DescribeMap>>()
    const unitSettings = useUnitSettings()

    const choose = (description: MapDescription, choice: StatisticChoice, alternatives: MapDescription[]): void => {
        setMapSettings(description.settings(choice), {})
        setResult({ description, chosen: choice, alternatives })
    }
    const readingLabel = (settings: MapSettings): string => `${mapPageTitle(settings, unitSettings)}, ${describeGeographies(settings.geographies)}`
    const show = (description: MapDescription, alternatives: MapDescription[]): void => {
        if (description.matched) {
            choose(description, description.choices[0], alternatives)
        }
        else {
            setResult({ description, chosen: undefined, alternatives })
        }
    }

    return (
        <div style={{ marginBottom: '1em' }}>
            <form
                style={{ display: 'flex', gap: '0.5em' }}
                onSubmit={async (e) => {
                    e.preventDefault()
                    setLoading(true)
                    describeMap.current ??= import('./describe-map').then(module => module.loadDescribeMap())
                    const descriptions = (await describeMap.current)(query, unitSettings)
                    setLoading(false)
                    show(descriptions[0], descriptions)
                }}
            >
                <input
                    type="text"
                    aria-label="Describe a map"
                    placeholder="Describe a map, e.g. obesity in Texas counties with over 100k people"
                    value={query}
                    onChange={(e) => { setQuery(e.target.value) }}
                    style={{ flex: 1 }}
                />
                <button type="submit" disabled={loading || query.trim() === ''}>{loading ? 'Loading…' : 'Make map'}</button>
            </form>
            {result && (
                <div style={{ marginTop: '0.5em', display: 'flex', flexDirection: 'column', gap: '0.25em' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5em', alignItems: 'center' }}>
                        <span>
                            {result.chosen
                                ? (
                                        <>
                                            Mapped
                                            {' '}
                                            <b>{result.chosen.name}</b>
                                            . Or:
                                        </>
                                    )
                                : 'No statistic matched. Closest:'}
                        </span>
                        {result.description.choices.filter(choice => choice !== result.chosen).map(choice => (
                            <button key={choice.varName} onClick={() => { choose(result.description, choice, result.alternatives) }}>
                                {choice.name}
                            </button>
                        ))}
                    </div>
                    {result.alternatives.length > 1 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25em', alignItems: 'flex-start' }}>
                            <span>Did you mean:</span>
                            {result.alternatives.map((alternative, i) => (
                                <button key={i} disabled={alternative === result.description} onClick={() => { show(alternative, result.alternatives) }}>
                                    {readingLabel(alternative.settings(alternative.choices[0]))}
                                </button>
                            ))}
                        </div>
                    )}
                    {result.description.conditions.map(({ text, statistic }, i) => (
                        <div key={i}>
                            Filtered by “
                            {text}
                            {'” using '}
                            <b>{statistic.name}</b>
                        </div>
                    ))}
                    {result.description.unmatchedConditions.map(text => (
                        <div key={text}>
                            Ignored “
                            {text}
                            ”: no matching statistic
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
