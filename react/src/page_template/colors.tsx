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

// The backgrounds hue text is drawn on: pages, quiz result rows and representative rows
function computeHueTextColors(theme: Omit<Colors, 'hueTextColors'>, toward: string): HueColors {
    const pages = [theme.background, theme.cleanBackground, theme.slightlyDifferentBackground, theme.cleanSlightlyDifferentBackground]
    const quizRows = [theme.background, theme.cleanBackground].flatMap(page => [theme.hueColors.green, theme.hueColors.red].map(hue => mixWithBackground(hue, 0.88, page)))
    const hueTextColors = { ...theme.hueColors }
    for (const name of Object.keys(hueTextColors) as (keyof HueColors)[]) {
        const hue = hueTextColors[name]
        hueTextColors[name] = readableOn(hue, [...pages, ...quizRows, mixWithBackground(hue, 0.8, theme.cleanBackground)], toward, 4.5)
    }
    return hueTextColors
}

const hueTextColors: Record<Theme, HueColors> = {
    // eslint-disable-next-line no-restricted-syntax -- Light mode text darkens toward black
    'Light Mode': computeHueTextColors(colorThemes['Light Mode'], '#000000'),
    // eslint-disable-next-line no-restricted-syntax -- Dark mode text lightens toward white
    'Dark Mode': computeHueTextColors(colorThemes['Dark Mode'], '#ffffff'),
}

export function useColors(): Colors {
    const theme = useCurrentTheme()
    const [cleanBackground] = useSetting('clean_background')

    return useMemo(() => {
        const themeDict = { ...colorThemes[theme], hueTextColors: hueTextColors[theme] }
        if (cleanBackground) {
            themeDict.background = themeDict.cleanBackground
            themeDict.slightlyDifferentBackground = themeDict.cleanSlightlyDifferentBackground
        }
        return themeDict
    }, [theme, cleanBackground])
}

// Light mode's text hues are dark enough for white text on them, in either theme
export const whiteTextHues = hueTextColors['Light Mode']
// Large (2em) button text only needs 3:1
export const largeWhiteTextHues = {
    // eslint-disable-next-line no-restricted-syntax -- Darkening toward black behind white text
    green: readableOn(colorThemes['Light Mode'].hueColors.green, ['#ffffff'], '#000000', 3),
    // eslint-disable-next-line no-restricted-syntax -- Darkening toward black behind white text
    red: readableOn(colorThemes['Light Mode'].hueColors.red, ['#ffffff'], '#000000', 3),
}
// eslint-disable-next-line no-restricted-syntax -- Allowing hex colors for themes
const colorblindCorrectBehindWhiteText = readableOn('#65fe08', ['#ffffff'], '#000000', 4.5)

export function useJuxtastatColors(): JuxtastatColors {
    const colors = useColors()
    const [colorblindMode] = useSetting('colorblind_mode')
    return {
        // eslint-disable-next-line no-restricted-syntax -- Allowing hex colors for themes
        correct: colorblindMode ? '#65fe08' : colors.hueColors.green,
        correctBehindWhiteText: colorblindMode ? colorblindCorrectBehindWhiteText : whiteTextHues.green,
        // eslint-disable-next-line no-restricted-syntax -- Allowing hex colors for themes
        incorrect: colorblindMode ? mixWithBackground(colors.hueColors.red, 0.3, '#000000') : colors.hueColors.red,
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
