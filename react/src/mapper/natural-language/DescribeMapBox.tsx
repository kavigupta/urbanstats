import React, { ReactNode, useRef, useState } from 'react'

import type { ActionOptions } from '../settings/EditMapperPanel'
import type { MapSettings } from '../settings/utils'

import type { DescribeMap, StatisticChoice } from './describe-map'

export function DescribeMapBox({ setMapSettings }: { setMapSettings: (settings: MapSettings, options: ActionOptions) => void }): ReactNode {
    const [query, setQuery] = useState('')
    const [loading, setLoading] = useState(false)
    const [result, setResult] = useState<{ chosen: StatisticChoice, alternatives: StatisticChoice[], settings: (choice: StatisticChoice) => MapSettings }>()
    const describeMap = useRef<Promise<DescribeMap>>()

    const choose = (choice: StatisticChoice, settings: (choice: StatisticChoice) => MapSettings, choices: StatisticChoice[]): void => {
        setMapSettings(settings(choice), {})
        setResult({ chosen: choice, alternatives: choices.filter(other => other !== choice), settings })
    }

    return (
        <div style={{ marginBottom: '1em' }}>
            <form
                style={{ display: 'flex', gap: '0.5em' }}
                onSubmit={async (e) => {
                    e.preventDefault()
                    setLoading(true)
                    describeMap.current ??= import('./describe-map').then(module => module.loadDescribeMap())
                    const { choices, settings } = (await describeMap.current)(query)
                    setLoading(false)
                    choose(choices[0], settings, choices)
                }}
            >
                <input
                    type="text"
                    aria-label="Describe a map"
                    placeholder="Describe a map, e.g. obesity in Texas counties"
                    value={query}
                    onChange={(e) => { setQuery(e.target.value) }}
                    style={{ flex: 1 }}
                />
                <button type="submit" disabled={loading || query.trim() === ''}>{loading ? 'Loading…' : 'Make map'}</button>
            </form>
            {result && (
                <div style={{ marginTop: '0.5em', display: 'flex', flexWrap: 'wrap', gap: '0.5em', alignItems: 'center' }}>
                    <span>
                        Mapped
                        {' '}
                        <b>{result.chosen.name}</b>
                        . Or:
                    </span>
                    {result.alternatives.map(choice => (
                        <button key={choice.varName} onClick={() => { choose(choice, result.settings, [result.chosen, ...result.alternatives]) }}>
                            {choice.name}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
