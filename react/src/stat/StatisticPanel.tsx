import React, { ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { CountsByUT } from '../components/countsByArticleType'
import { defaultTypeEnvironment } from '../mapper/context'
import { Selection, SelectionContext } from '../mapper/settings/SelectionContext'
import { universesOf } from '../mapper/settings/utils'
import { Navigator } from '../navigation/Navigator'
import { useUnitSettings } from '../page_template/settings'
import { universeContext } from '../universe'
import { Property } from '../utils/Property'
import { TestUtils } from '../utils/TestUtils'
import { testUndoChunking } from '../utils/undo-chunking'
import { useUndoRedo } from '../utils/useUndoRedo'

import { StatisticPanelPage } from './StatisticPanelPage'
import { StatSettings, ActionOptions } from './types'
import { useStatGenerator } from './useStatGenerator'
import { pageDescriptor, statPageTitle } from './utils'

/**
 * Undo Model:
 *
 * The statistic panel has two modes: View and Edit
 *
 * In View mode, the "undo/redo" is the browser navigation stack.
 *
 * In Edit mode, the "undo/redo" is the normal Ctrl+Z undo stack.
 *
 * When transitioning between modes, we push to the browser stack.
 */

export function StatisticPanel({ settings, counts }: { settings: StatSettings, counts: CountsByUT }): ReactNode {
    const navContext = useContext(Navigator.Context)

    const [settingsState, setSettingsState] = useState(settings)
    const [generatorSettings, setGeneratorSettings] = useState(settings)

    const selectionContext = useMemo(() => new Property<Selection | undefined>(undefined), [])

    const setSettingsStateNav = useCallback((newSettings: StatSettings, generator = true, options: Parameters<typeof navContext.unsafeUpdateCurrentDescriptor>[1] = { history: 'replaceState' }) => {
        setSettingsState(newSettings)
        if (generator) {
            setGeneratorSettings(newSettings)
        }
        navContext.unsafeUpdateCurrentDescriptor(pageDescriptor(newSettings), options)
    }, [navContext])

    const undoRedo = useUndoRedo(
        settingsState,
        selectionContext.value,
        setSettingsStateNav,
        (selection) => {
            selectionContext.value = selection
        },
        {
            undoChunking: TestUtils.shared.isTesting ? testUndoChunking : 1000,
            onlyElement: settingsState.view.edit ? undefined : { current: null }, // Disable undo in view mode
        },
    )

    const { updateCurrentSelection, addState, updateCurrentState } = undoRedo

    const setSettingsStateWrapper = useCallback((newSettingsPartial: Partial<StatSettings>, actionOptions: ActionOptions): void => {
        const newSettings = { ...settingsState, ...newSettingsPartial }
        const push = !settingsState.view.edit || actionOptions.push
        setSettingsStateNav(newSettings, actionOptions.update ?? true, { history: push ? 'pushState' : 'replaceState' })
        if (push) {
            updateCurrentState(newSettings)
        }
        else {
            addState(newSettings, selectionContext.value)
        }
    }, [selectionContext, addState, updateCurrentState, setSettingsStateNav, settingsState])

    const firstEffect = useRef(true)

    useEffect(() => {
        if (firstEffect.current) {
            // Otherwise we add an undo state immediately
            firstEffect.current = false
        }
        else {
            // So that stat settings are updated when the prop changes
            // Presumably the navigation has already happened, so just replace
            setSettingsStateNav(settings, true, { history: 'replaceState' })
            if (settings.view.edit) {
                addState(settings, selectionContext.value)
            }
            else {
                updateCurrentState(settings)
            }
        }
    }, [settings, setSettingsStateNav, updateCurrentState, addState, selectionContext])

    // Update current selection when it changes
    useEffect(() => {
        const observer = (): void => {
            updateCurrentSelection(selectionContext.value)
        }

        selectionContext.observers.add(observer)
        return () => { selectionContext.observers.delete(observer) }
    }, [selectionContext, updateCurrentSelection])

    const { stat, view } = settingsState
    const unitSettings = useUnitSettings()

    useEffect(() => {
        // Written straight to the document rather than through the page state, which would rerender
        // the whole page for every edit.
        // eslint-disable-next-line no-restricted-syntax -- The exception the rule describes.
        document.title = statPageTitle(stat, unitSettings)
    }, [stat, unitSettings])

    const typeEnvironment = useMemo(() => defaultTypeEnvironment(universesOf(stat.geographies)), [stat.geographies])

    const generator = useStatGenerator({ stat: generatorSettings.stat, typeEnvironment })

    // With several geographies there is no single universe for the header to switch.
    const singleGeography = stat.geographies.length === 1 ? stat.geographies[0] : undefined

    return (
        <SelectionContext.Provider value={selectionContext}>
            <universeContext.Provider value={singleGeography === undefined
                ? undefined
                : {
                        universe: singleGeography.universe,
                        universes: generator.universesFiltered,
                        setUniverse(newUniverse) {
                            setSettingsStateWrapper({ stat: { ...stat, geographies: [{ ...singleGeography, universe: newUniverse }] } }, {})
                        },
                    }}
            >
                <StatisticPanelPage
                    stat={stat}
                    view={view}
                    loading={generator.loading}
                    set={setSettingsStateWrapper}
                    errors={generator.errors}
                    counts={counts}
                    data={generator.data}
                    universeByName={generator.universeByName}
                    assignments={generator.assignments}
                    typeEnvironment={typeEnvironment}
                />
            </universeContext.Provider>
            {settingsState.view.edit && undoRedo.ui}
        </SelectionContext.Provider>
    )
}
