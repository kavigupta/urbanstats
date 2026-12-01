import hueColors from '../data/hueColors'

export interface HueColors {
    blue: string
    orange: string
    brown: string
    purple: string
    red: string
    grey: string
    darkGrey: string
    pink: string
    yellow: string
    green: string
    cyan: string
}

export interface Colors {
    background: string
    cleanBackground: string
    slightlyDifferentBackground: string
    cleanSlightlyDifferentBackground: string
    slightlyDifferentBackgroundFocused: string
    highlight: string
    textMain: string
    textMainOpposite: string
    textPointer: string
    borderShadow: string
    borderNonShadow: string
    ordinalTextColor: string
    unselectedButton: string
    selectedButton: string
    selectedButtonText: string
    blueLink: string
    mapInsetBorderColor: string
    buttonTextWhite: string
    brandingColor: string
    bannerURL: string
    mixPct: number
    hueColors: HueColors
    screenshotFooterUrl: string
    pencilIcon: string
    wikidataURL: string
    mapperBannerURL: string
    juxtastat: JuxtastatColors
}

export interface JuxtastatColors {
    correct: string
    incorrect: string
    correctText: string
    correctEmoji: string
    incorrectEmoji: string
    lifeEmoji: string
    lifeLostEmoji: string
}

const defaultHueColors: HueColors = hueColors

export type Theme = 'Light Mode' | 'Dark Mode'

/* eslint-disable no-restricted-syntax -- Allowing hex colors for themes */
const themes: Record<Theme, Colors> = {
    'Light Mode': {
        background: '#fff8f0',
        cleanBackground: '#ffffff',
        slightlyDifferentBackground: '#f7f1e8',
        cleanSlightlyDifferentBackground: '#faf7f2',
        slightlyDifferentBackgroundFocused: '#ffe0e0',
        highlight: '#d4b5e2',
        textMain: '#000000',
        textMainOpposite: '#ffffff',
        textPointer: '#222222',
        borderShadow: '#333333',
        borderNonShadow: '#cccccc',
        ordinalTextColor: '#444444',
        unselectedButton: '#e6e9ef',
        selectedButton: '#4e525a',
        selectedButtonText: '#ffffff',
        blueLink: '#22f',
        mapInsetBorderColor: '#000000',
        buttonTextWhite: '#ffffff',
        brandingColor: '#8686bf',
        bannerURL: '/banner.png',
        mixPct: 70,
        hueColors: defaultHueColors,
        screenshotFooterUrl: 'screenshot_footer.svg',
        pencilIcon: '/pencil-light.png',
        wikidataURL: '/wikidata-light.svg',
        mapperBannerURL: '/mapper-banner.png',
        juxtastat: {
            correct: defaultHueColors.green,
            incorrect: defaultHueColors.red,
            correctText: '#ffffff',
            correctEmoji: '🟩',
            incorrectEmoji: '🟥',
            lifeEmoji: '/life.png',
            lifeLostEmoji: '/life-lost.png',
        },
    },
    'Dark Mode': {
        background: '#00060f',
        cleanBackground: '#000000',
        slightlyDifferentBackground: '#080e17',
        cleanSlightlyDifferentBackground: '#080e17',
        slightlyDifferentBackgroundFocused: '#3d2900',
        highlight: '#3b1d49',
        textMain: '#dddddd',
        textMainOpposite: '#000000',
        textPointer: '#dddddd',
        borderShadow: '#cccccc',
        borderNonShadow: '#333333',
        ordinalTextColor: '#bbbbbb',
        unselectedButton: '#303030',
        selectedButton: '#a2a6ae',
        selectedButtonText: '#000000',
        blueLink: '#aaaaff',
        mapInsetBorderColor: '#000000',
        buttonTextWhite: '#ffffff',
        brandingColor: '#8686bf',
        bannerURL: '/banner-dark.png',
        mixPct: 50,
        hueColors: defaultHueColors,
        screenshotFooterUrl: 'screenshot_footer_dark.svg',
        pencilIcon: '/pencil-dark.png',
        wikidataURL: '/wikidata-dark.svg',
        mapperBannerURL: '/mapper-banner-dark.png',
        juxtastat: {
            correct: defaultHueColors.green,
            incorrect: defaultHueColors.red,
            correctText: '#ffffff',
            correctEmoji: '🟩',
            incorrectEmoji: '🟥',
            lifeEmoji: '/life.png',
            lifeLostEmoji: '/life-lost.png',
        },
    },
}

// Colorblind mode is also the mode where text passes WCAG AA contrast; unit/colorblind.test.ts checks this
const colorblindJuxtastat: Partial<JuxtastatColors> = {
    correct: '#5be507',
    incorrect: '#f96d6d',
    correctText: '#000000',
    lifeEmoji: '/life-colorblind.png',
}

type ColorblindOverrides = Partial<Omit<Colors, 'hueColors' | 'juxtastat'>> & { hueColors: Partial<HueColors>, juxtastat: Partial<JuxtastatColors> }

const colorblindOverrides: Record<Theme, ColorblindOverrides> = {
    'Light Mode': {
        hueColors: {
            blue: '#47639a',
            orange: '#835a22',
            brown: '#905406',
            purple: '#7f4ca4',
            red: '#9f4646',
            grey: '#636363',
            pink: '#8f4a7f',
            yellow: '#70631d',
            green: '#4c6b32',
            cyan: '#056d74',
        },
        mixPct: 85,
        highlight: '#eeddea',
        brandingColor: '#6a6a97',
        juxtastat: colorblindJuxtastat,
    },
    'Dark Mode': {
        hueColors: {
            blue: '#6284c6',
            brown: '#b77620',
            purple: '#a36eca',
            darkGrey: '#81848a',
        },
        mixPct: 87,
        highlight: '#231432',
        // Hues are lightened in dark mode, so text on them goes black
        buttonTextWhite: '#000000',
        juxtastat: colorblindJuxtastat,
    },
}

export function colorThemes(theme: Theme, colorblind: boolean): Colors {
    if (!colorblind) {
        return themes[theme]
    }
    const overrides = colorblindOverrides[theme]
    return {
        ...themes[theme],
        ...overrides,
        hueColors: { ...themes[theme].hueColors, ...overrides.hueColors },
        juxtastat: { ...themes[theme].juxtastat, ...overrides.juxtastat },
    }
}
/* eslint-enable no-restricted-syntax -- Allowing hex colors for themes */
