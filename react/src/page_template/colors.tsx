import Color from 'color'
import React, { ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from 'react'

import { mixWithBackground, readableOn } from '../utils/color'

import { Colors, colorThemes, HueColors, JuxtastatColors, Theme } from './color-themes'
import { useSetting } from './settings'

type ThemeSelection = 'userSettings' | 'Light Mode' | 'Dark Mode' | 'System Theme'

// eslint-disable-next-line no-restricted-syntax -- React context
const ThemeContext = React.createContext<ThemeSelection>('userSettings')

export function useCurrentTheme(): Theme {
    const [settingTheme] = useSetting('theme')
    const themeContext = useContext(ThemeContext)
    const theme = themeContext === 'userSettings' ? settingTheme : themeContext
    if (theme === 'System Theme') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark Mode' : 'Light Mode'
    }
    return theme
}

/* eslint-disable no-restricted-syntax -- Allowing hex colors for themes */
export const colorblindCorrect = '#5be507'
export const colorblindIncorrect = '#f96d6d'
/* eslint-enable no-restricted-syntax */

// Colorblind mode is also the mode where all text passes WCAG AA contrast
function colorblind(theme: Colors, toward: string): Colors {
    const pages = [theme.background, theme.cleanBackground, theme.slightlyDifferentBackground, theme.cleanSlightlyDifferentBackground]
    const quizRows = [colorblindCorrect, colorblindIncorrect].map(result => mixWithBackground(result, 0.88, theme.background))
    const hueColors = { ...theme.hueColors }
    for (const name of Object.keys(hueColors) as (keyof HueColors)[]) {
        // Representative rows are tinted with the hue itself, so repeat until the tint stops changing
        let previous
        while (previous !== hueColors[name]) {
            previous = hueColors[name]
            const tint = mixWithBackground(previous, 0.8, theme.cleanBackground)
            hueColors[name] = readableOn(theme.hueColors[name], [...pages, ...quizRows, tint], toward, 4.5)
        }
    }
    // Comparison rows are highlighted with a tint of any hue, and hue text sits on them
    let mixPct = theme.mixPct
    const texts = [...Object.values(hueColors), theme.textMain]
    const highlights = (): string[] => [theme.background, theme.cleanBackground].flatMap(page => Object.values(hueColors).map(hue => mixWithBackground(hue, mixPct / 100, page)))
    while (highlights().some(highlight => texts.some(text => Color(text).contrast(Color(highlight)) < 4.5))) {
        mixPct++
    }
    return {
        ...theme,
        hueColors,
        mixPct,
        highlight: readableOn(theme.highlight, [theme.blueLink], theme.background, 4.5),
        brandingColor: readableOn(theme.brandingColor, pages, toward, 4.5),
        // Hues are lightened in dark mode, so text on them goes black
        buttonTextWhite: theme.textMainOpposite,
    }
}

export const colorblindThemes: Record<Theme, Colors> = {
    // eslint-disable-next-line no-restricted-syntax -- Light mode text darkens toward black
    'Light Mode': colorblind(colorThemes['Light Mode'], '#000000'),
    // eslint-disable-next-line no-restricted-syntax -- Dark mode text lightens toward white
    'Dark Mode': colorblind(colorThemes['Dark Mode'], '#ffffff'),
}

export function useColors(): Colors {
    const theme = useCurrentTheme()
    const [cleanBackground] = useSetting('clean_background')
    const [colorblindMode] = useSetting('colorblind_mode')

    return useMemo(() => {
        const themeDict = { ...(colorblindMode ? colorblindThemes : colorThemes)[theme] }
        if (cleanBackground) {
            themeDict.background = themeDict.cleanBackground
            themeDict.slightlyDifferentBackground = themeDict.cleanSlightlyDifferentBackground
        }
        return themeDict
    }, [theme, cleanBackground, colorblindMode])
}

export function useJuxtastatColors(): JuxtastatColors {
    const colors = useColors()
    const [colorblindMode] = useSetting('colorblind_mode')
    return {
        correct: colorblindMode ? colorblindCorrect : colors.hueColors.green,
        incorrect: colorblindMode ? colorblindIncorrect : colors.hueColors.red,
        // eslint-disable-next-line no-restricted-syntax -- Colorblind correct is light in both themes
        correctText: colorblindMode ? '#000000' : colors.buttonTextWhite,
        correctEmoji: '🟩',
        incorrectEmoji: '🟥',
        lifeEmoji: colorblindMode ? '/life-colorblind.png' : '/life.png',
        lifeLostEmoji: '/life-lost.png',
    }
}

export function colorFromCycle(colors: HueColors, i: number): string {
    const colorCycle = [
        colors.blue,
        colors.orange,
        colors.purple,
        colors.red,
        colors.grey,
        colors.pink,
        colors.yellow,
        colors.green,
    ]
    return colorCycle[i % colorCycle.length]
}

export function useStyleElement(): (elem: HTMLElement) => void {
    const colors = useColors()
    const juxtaColors = useJuxtastatColors()

    return useCallback((elem: HTMLElement) => {
        elem.style.setProperty('--quiz-plain-bg', colors.unselectedButton)
        elem.style.setProperty('--quiz-selected-bg', colors.selectedButton)
        elem.style.setProperty('--quiz-correct', juxtaColors.correct)
        elem.style.setProperty('--quiz-incorrect', juxtaColors.incorrect)
        elem.style.setProperty('--slightly-different-background', colors.slightlyDifferentBackground)
        elem.style.setProperty('--slightly-different-background-focused', colors.slightlyDifferentBackgroundFocused)
        elem.style.setProperty('--blue-link', colors.blueLink)
        elem.style.setProperty('--text-main-opposite', colors.textMainOpposite)
        elem.style.setProperty('--text-main', colors.textMain)
        elem.style.setProperty('--ordinal-text-color', colors.ordinalTextColor)
        elem.style.setProperty('--background', colors.background)
        elem.style.setProperty('--highlight', colors.highlight)
        elem.style.setProperty('--border-non-shadow', colors.borderNonShadow)
    }, [colors, juxtaColors])
}

export function OverrideTheme({ theme, children }: { theme: ThemeSelection, children: ReactNode }): ReactNode {
    return (
        <ThemeContext.Provider value={theme}>
            <ThemeOverride>
                {children}
            </ThemeOverride>
        </ThemeContext.Provider>
    )
}

function ThemeOverride({ children }: { children: ReactNode }): ReactNode {
    const divRef = useRef<HTMLDivElement>(null)

    const styleElement = useStyleElement()

    useEffect(() => {
        styleElement(divRef.current!)
    }, [styleElement])

    return <div ref={divRef}>{children}</div>
}
