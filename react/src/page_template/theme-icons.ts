import bannerDark from '../../../icons/main/banner-dark.png'
import banner from '../../../icons/main/banner.png'
import mapperBannerDark from '../../../icons/main/mapper-banner-dark.png'
import mapperBanner from '../../../icons/main/mapper-banner.png'
import pencilDark from '../../../icons/main/pencil-dark.png'
import pencilLight from '../../../icons/main/pencil-light.png'
import screenshotFooter from '../../../icons/main/screenshot_footer.svg'
import screenshotFooterDark from '../../../icons/main/screenshot_footer_dark.svg'
import wikidataDark from '../../../icons/main/wikidata-dark.svg'
import wikidataLight from '../../../icons/main/wikidata-light.svg'

import { Theme } from './color-themes'
import { useCurrentTheme } from './colors'

interface ThemeIcons {
    bannerURL: string
    screenshotFooterUrl: string
    pencilIcon: string
    wikidataURL: string
    mapperBannerURL: string
}

// Separate from color-themes.ts because the embed Worker, unit tests and e2e tests load that without rspack
export const themeIcons: Record<Theme, ThemeIcons> = {
    'Light Mode': {
        bannerURL: banner,
        screenshotFooterUrl: screenshotFooter,
        pencilIcon: pencilLight,
        wikidataURL: wikidataLight,
        mapperBannerURL: mapperBanner,
    },
    'Dark Mode': {
        bannerURL: bannerDark,
        screenshotFooterUrl: screenshotFooterDark,
        pencilIcon: pencilDark,
        wikidataURL: wikidataDark,
        mapperBannerURL: mapperBannerDark,
    },
}

export function useThemeIcons(): ThemeIcons {
    return themeIcons[useCurrentTheme()]
}
