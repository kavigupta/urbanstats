import { expect, Page } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture } from './playwright_utils'

const editButton = '[data-test-id=edit-mode-edit]'
export const filterBox = '[data-test-id=edit-mode-filter]'

function categoryCheckbox(categoryId: string): string {
    return `[data-test-id=edit_category_${categoryId}]`
}

function groupCheckbox(groupId: string): string {
    return `[data-test-id=edit_group_${groupId}]`
}

export function interactableGroupCheckbox(groupId: string): string {
    return `${groupCheckbox(groupId)}:not([inert] *)`
}

/**
 * Matched by the direction it offers, so its presence tells the category's state. A fully selected
 * category has no toggle.
 */
export function categoryToggleButton(categoryId: string, direction: 'Expand' | 'Collapse'): string {
    return `[data-category-id=${categoryId}][aria-label^="${direction} "]:not(.sidebar-section *)`
}

/**
 * A group whose whole category is missing for the same reason carries the category's warning,
 * since its groups are rows apart on the tree.
 */
function groupWarning(groupId: string): string {
    return `.for-testing-table-row:has(${groupCheckbox(groupId)}) [data-test-id=article-warning]`
}

const mainCheck = categoryCheckbox('main')
// Population is a single-stat group, so its checkbox sits directly on the Population row.
const populationCheck = groupCheckbox('population')
// Collapsed rows stay mounted but inert, so clicking one needs the interactable variant.
const populationCheckInteractable = interactableGroupCheckbox('population')
// Main has no toggle until something in it is unselected, and it opens expanded, so its toggle offers to collapse.
const mainExpandButton = categoryToggleButton('main', 'Expand')
const mainCollapseButton = categoryToggleButton('main', 'Collapse')
// Housing is off by default, so it always has something behind its toggle.
const housingCheck = categoryCheckbox('housing')
const housingExpandButton = categoryToggleButton('housing', 'Expand')
const housingCollapseButton = categoryToggleButton('housing', 'Collapse')
const vacancyCheckInteractable = interactableGroupCheckbox('vacancy')
const renterCheckInteractable = interactableGroupCheckbox('rent_or_own_rent')
// Race is the category with a subcategory in it (the races, which add to 100%) alongside
// groups that are in none (the segregation statistics).
const raceCheck = categoryCheckbox('race')
const raceCompositionCheck = '[data-test-id=edit_subcategory_race_composition]'
const hispanicCheckInteractable = interactableGroupCheckbox('hispanic')
// eslint-disable-next-line no-restricted-syntax -- a stat group id, not a css color
const whiteCheck = groupCheckbox('white')
const hispanicCheck = groupCheckbox('hispanic')
const segregationCheckInteractable = interactableGroupCheckbox('homogeneity_250')
const sourceSectionHeader = '.stats_table div:text-is("Population Sources")'
const ghslCheck = '[data-test-id="edit_source Population GHSL"]'
const year2020Check = '[data-test-id=edit_year_2020]'
const year2010Check = '[data-test-id=edit_year_2010]'

/** Matched via `for`, unlike the year and source rows with the same text. */
function populationRow(name: string): string {
    return `label[for=edit-checkbox-population] > :text-is("${name}")`
}

export function articleEditTreeTest(platform: 'mobile' | 'desktop'): void {
    const platformFixture = (name: string, url: string, body: () => void): void => {
        urbanstatsFixture(name, url, {
            beforeEach: async (page) => {
                if (platform === 'mobile') {
                    await page.setViewportSize({ width: 400, height: 800 })
                }
            },
        }, body)
    }

    platformFixture('article edit tree', `${target}/article.html?longname=San+Francisco+city%2C+California%2C+USA`, () => {
        test('category-check', async ({ page }) => {
            await enterEditMode(page)
            await expect(page.locator(mainCheck)).toBeChecked()
            // Every group in Main is selected, so there is nothing for a toggle to reveal.
            await expect(page.locator(mainExpandButton)).toHaveCount(0)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(mainCollapseButton)).toBeVisible()
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).toBeChecked()
        })

        test('checking-a-category-expands-it', async ({ page }) => {
            // Checking selects every group but leaves the category expanded, so they stay shown once one is unchecked.
            await enterEditMode(page)
            await expect(page.locator(housingExpandButton)).toBeVisible()
            await expect(page.locator(vacancyCheckInteractable)).toHaveCount(0)

            await page.locator(housingCheck).click()
            await expect(page.locator(housingCheck)).toBeChecked()
            await expect(page.locator(housingExpandButton)).toHaveCount(0)

            await page.locator(vacancyCheckInteractable).click()
            await expect(page.locator(housingCheck)).toBeChecked({ indeterminate: true })
            await expect(page.locator(housingCollapseButton)).toBeVisible()
            await expect(page.locator(vacancyCheckInteractable)).not.toBeChecked()
        })

        test('restoring-a-saved-selection-expands-the-category', async ({ page }) => {
            /**
             * The unchecked -> indeterminate step of the cycle brings back a selection made before,
             * which a collapsed category would show no sign of.
             */
            await enterEditMode(page)
            await setCategoryExpanded(page, 'housing', true)
            await page.locator(vacancyCheckInteractable).click()
            // Round the cycle to unchecked, then undo the expansion the checking did.
            await page.locator(housingCheck).click()
            await page.locator(housingCheck).click()
            await expect(page.locator(housingCheck)).not.toBeChecked()
            await setCategoryExpanded(page, 'housing', false)

            await page.locator(housingCheck).click()
            await expect(page.locator(housingCheck)).toBeChecked({ indeterminate: true })
            await expect(page.locator(housingCollapseButton)).toBeVisible()
            await expect(page.locator(vacancyCheckInteractable)).toBeChecked()
            // The groups the restored selection leaves out are what the expansion is for.
            await expect(page.locator(renterCheckInteractable)).toBeVisible()
            await expect(page.locator(renterCheckInteractable)).not.toBeChecked()
        })

        test('unchecking-a-category-leaves-the-expansion-alone', async ({ page }) => {
            // Unchecking neither expands nor collapses.
            await enterEditMode(page)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(mainCollapseButton)).toBeVisible()
            await setCategoryExpanded(page, 'main', false)

            await page.locator(mainCheck).click()
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(mainCollapseButton)).toBeVisible()
            await expect(page.locator(populationCheckInteractable)).toBeVisible()
        })

        test('subcategory-check-selects-its-groups', async ({ page }) => {
            // Leaves the category indeterminate, since the segregation groups are still off.
            await enterEditMode(page)
            await setCategoryExpanded(page, 'race', true)
            await expect(page.locator(raceCompositionCheck)).not.toBeChecked()

            await page.locator(raceCompositionCheck).click()
            await expect(page.locator(raceCompositionCheck)).toBeChecked()
            await expect(page.locator(hispanicCheckInteractable)).toBeChecked()
            await expect(page.locator(raceCheck)).toBeChecked({ indeterminate: true })
        })

        test('subcategory-expands-independently-of-its-category', async ({ page }, testInfo) => {
            // An expanded category shows the subcategory header, not its groups, so pie charts don't unfold into dozens of rows.
            await enterEditMode(page)
            await setCategoryExpanded(page, 'race', true)
            await expect(page.locator(segregationCheckInteractable)).toBeVisible()
            await expect(page.locator(hispanicCheckInteractable)).toHaveCount(0)

            await page.locator('[data-subcategory-id=race_composition][aria-label^="Expand "]').click()
            await expect(page.locator(hispanicCheckInteractable)).toBeVisible()
            await screencap(page, testInfo)

            // Collapsing the category still takes the whole subcategory with it.
            await setCategoryExpanded(page, 'race', false)
            await expect(page.locator(hispanicCheckInteractable)).toHaveCount(0)
        })

        test('subcategory-expansion-resets-with-edit-mode', async ({ page }) => {
            // Like a category's, the expansion lasts only as long as edit mode does.
            await enterEditMode(page)
            await setCategoryExpanded(page, 'race', true)
            await page.locator('[data-subcategory-id=race_composition][aria-label^="Expand "]').click()
            await exitEditMode(page)
            await enterEditMode(page)
            await expect(page.locator(categoryToggleButton('race', 'Expand'))).toBeVisible()
            await expect(page.locator(hispanicCheckInteractable)).toHaveCount(0)
        })

        test('subcategory-warning-names-the-subcategory', async ({ page }) => {
            // One warning for the whole pie chart rather than one per race, since the category
            // around it has groups that aren't selected and so can't stand in.
            await enterEditMode(page)
            await uncheckAllCategories(page)
            await setCategoryExpanded(page, 'race', true)
            await page.locator(raceCompositionCheck).click()
            await page.locator(year2020Check).click()
            await exitEditMode(page)
            await expect(page.locator('[data-test-id=article-warning-name]')).toHaveText(['Racial Composition'])
        })

        test('search-matches-a-subcategory-name', async ({ page }) => {
            // The name is on the tree, so it has to be searchable; matching it keeps the groups
            // underneath it, which don't have "racial" in their own names.
            await enterEditMode(page)
            await page.locator(filterBox).fill('racial comp')
            await expect(page.locator(hispanicCheckInteractable)).toBeVisible()
            await expect(page.locator(segregationCheckInteractable)).toHaveCount(0)
        })

        test('search-scopes-a-subcategory-checkbox-to-what-it-shows', async ({ page }) => {
            // Like the category checkbox, the subcategory one acts on the groups the search leaves
            // visible rather than on the ones it is hiding.
            await enterEditMode(page)
            // eslint-disable-next-line no-restricted-syntax -- a stat group name, not a css color
            await page.locator(filterBox).fill('white')
            await expect(page.locator(raceCompositionCheck)).not.toBeChecked()
            await page.locator(raceCompositionCheck).click()
            await expect(page.locator(raceCompositionCheck)).toBeChecked()

            await page.locator(filterBox).fill('')
            await expect(page.locator(whiteCheck)).toBeChecked()
            await expect(page.locator(hispanicCheck)).not.toBeChecked()
            await expect(page.locator(raceCompositionCheck)).toBeChecked({ indeterminate: true })
        })

        test('indeterminate-cycle-expanded', async ({ page }, testInfo) => {
            /**
             * Check that the category, when expanded, cycles between indeterminate -> true -> false -> indeterminate states
             */
            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(populationCheck)).not.toBeChecked()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
            await screencap(page, testInfo)

            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).toBeChecked()
            await expect(page.locator(populationCheck)).toBeChecked()

            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(populationCheck)).not.toBeChecked()

            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
            await expect(page.locator(populationCheck)).not.toBeChecked()
        })

        test('indeterminate-cycle-collapsed', async ({ page }, testInfo) => {
            /**
             * Check that the category, when collapsed, cycles between indeterminate -> true -> false -> indeterminate states.
             * Observed outside edit mode, since the edit tree shows every row.
             */
            const populationStat = page.getByRole('link', { name: 'Population', exact: true })

            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
            await setCategoryExpanded(page, 'main', false)
            await expect(page.locator(populationCheckInteractable)).toHaveCount(0)
            if (platform === 'mobile') {
                await screencap(page, testInfo)
            }
            await exitEditMode(page)
            await expect(populationStat).toHaveCount(0)
            await screencap(page, testInfo)

            await enterEditMode(page)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).toBeChecked()
            await exitEditMode(page)
            await expect(populationStat).toBeVisible()

            await enterEditMode(page)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await exitEditMode(page)
            await expect(populationStat).toHaveCount(0)

            await enterEditMode(page)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
            await exitEditMode(page)
            await expect(populationStat).toHaveCount(0)
        })

        test('indeterminate-exit-check', async ({ page }) => {
            /**
             * Check that when a category enters an indeterminate state, it can come out of that state when its groups become uniformly checked.
             */
            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(populationCheck)).not.toBeChecked()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })

            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).toBeChecked()
            await expect(page.locator(populationCheck)).toBeChecked()

            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(populationCheck)).not.toBeChecked()
        })

        test('indeterminate-exit-uncheck', async ({ page }) => {
            /**
             * Check that when a category enters an indeterminate state, it can come out of that state when its groups become uniformly unchecked.
             */
            await enterEditMode(page)
            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(populationCheck)).toBeChecked()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })

            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).not.toBeChecked()
            await expect(page.locator(populationCheck)).not.toBeChecked()

            await page.locator(mainCheck).click()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await expect(page.locator(mainCheck)).toBeChecked()
        })

        test('uncheck-all-categories', async ({ page }, testInfo) => {
            await enterEditMode(page)
            await uncheckAllCategories(page)
            // The tree itself is how the user fixes this, so the warning would just be in the way.
            await expect(page.getByText('No Statistics are selected', { exact: true })).toHaveCount(0)
            await screencap(page, testInfo)
            await exitEditMode(page)
            await expect(page.getByText('No Statistics are selected', { exact: true })).toBeVisible()
        })

        test('missing-year-warning', async ({ page }, testInfo) => {
            // Deselecting a year has to put the warning on the edit table too, in the row of the
            // group it leaves empty.
            await enterEditMode(page)
            await uncheckAllCategories(page)
            await page.locator(mainCheck).click()
            await page.locator(year2020Check).click()
            await expect(page.locator(groupWarning('population'))).toHaveText('Select 2020, 2010, or 2000 to see this statistic.')
            await screencap(page, testInfo)
        })

        test('warning-row-placement', async ({ page }) => {
            // Main's groups with years warn in the rows they'd occupy, above Area, while its year-less groups still show values.
            await enterEditMode(page)
            await uncheckAllCategories(page)
            await page.locator(mainCheck).click()
            await page.locator(year2020Check).click()
            await exitEditMode(page)

            await expect(page.locator('[data-test-id=article-warning-name]')).toHaveText(['Population', 'PW Density (r=1km)', 'AW Density'])
            const rows = page.locator('.for-testing-table-row')
            await expect(rows.nth(0).locator('[data-test-id=article-warning]')).toBeVisible()
            await expect(rows.nth(3).locator('[data-test-id=article-warning]')).toHaveCount(0)
            await expect(rows.nth(3).getByRole('link', { name: 'Area', exact: true })).toBeVisible()
        })

        test('missing-year-data', async ({ page }, testInfo) => {
            // A group whose statistics only exist for an unselected year is called out, rather
            // than silently showing nothing.
            await enterEditMode(page)
            await uncheckAllCategories(page)
            await page.locator(year2020Check).click()
            await page.locator(year2010Check).click()
            await page.locator(categoryCheckbox('health')).click()
            await expect(page.locator(groupWarning('GHLTH_cdc_2'))).toHaveText('Select 2020 to see this statistic.')
            await screencap(page, testInfo)
        })

        test('missing-partial-year-data', async ({ page }, testInfo) => {
            // The same warning at group granularity, for a category where only some of the
            // selected groups are missing the selected year.
            await enterEditMode(page)
            await uncheckAllCategories(page)
            await setCategoryExpanded(page, 'housing', true)
            await page.locator(vacancyCheckInteractable).click()
            await page.locator(renterCheckInteractable).click()
            await page.locator(year2020Check).click()
            await page.locator(year2010Check).click()
            await expect(page.locator(groupWarning('rent_or_own_rent'))).toHaveText('Select 2020 to see this statistic.')
            await screencap(page, testInfo)
        })

        test('group-with-no-selected-years-stays-on-the-edit-tree', async ({ page }, testInfo) => {
            // The row stays on the edit tree -- otherwise there'd be no checkbox to reach the
            // group by -- with a warning where its value would be.
            await enterEditMode(page)
            await setCategoryExpanded(page, 'housing', true)
            await page.locator(year2020Check).click()
            await page.locator(year2010Check).click()

            await expect(page.locator(renterCheckInteractable)).toBeVisible()
            await expect(page.locator(`.for-testing-table-row:has(${renterCheckInteractable}) .testing-statistic-value`)).toHaveCount(0)
            await expect(page.locator(groupWarning('rent_or_own_rent'))).toBeVisible()
            await screencap(page, testInfo)

            // Selecting the group doesn't put the row on the article itself, which only shows
            // statistics it has values for.
            await page.locator(renterCheckInteractable).click()
            await exitEditMode(page)
            await expect(page.locator('[data-test-id=statistic-link]', { hasText: 'Renter %' })).toHaveCount(0)
        })

        test('year-section', async ({ page }, testInfo) => {
            // This article's population comes from a single source, so it gets no source section.
            await enterEditMode(page)
            await expect(page.locator(sourceSectionHeader)).toHaveCount(0)
            await expect(page.locator(year2020Check)).toBeChecked()
            await screencap(page, testInfo)

            await page.locator(year2020Check).click()
            await expect(page.locator(year2020Check)).not.toBeChecked()
        })

        test('year-selection-changes-the-edit-table-itself', async ({ page }, testInfo) => {
            // The tree respects the year selection, so Population splits into a row per year.
            await enterEditMode(page)
            await expect(page.locator(populationRow('2010'))).toHaveCount(0)

            await page.locator(year2010Check).click()
            await expect(page.locator(populationRow('2010'))).toBeVisible()
            await expect(page.locator(populationRow('2020'))).toBeVisible()
            await screencap(page, testInfo)

            await exitEditMode(page)
            await expect(page.getByRole('link', { name: '2010', exact: true }).first()).toBeVisible()
            await screencap(page, testInfo)
        })

        test('staged-year-change-is-highlighted', async ({ page }, testInfo) => {
            // Otherwise a link changing only a year would open edit mode with nothing highlighted.
            await enterEditMode(page)
            const linkWithout2010 = page.url()
            await page.locator(year2010Check).click()
            await expect(page).not.toHaveURL(linkWithout2010)
            const linkWith2010 = page.url()
            await page.locator(year2010Check).click()

            // The saved settings now differ from the link, so this enters staging (and edit mode).
            await page.goto(linkWith2010)
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(year2010Check)).toHaveAttribute('data-test-highlight', 'true')
            await screencap(page, testInfo)
        })

        test('indeterminate-persistence', async ({ page }) => {
            // Edit mode itself is ephemeral, but the selections made in it are settings.
            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await page.reload()
            await enterEditMode(page)
            await expect(page.locator(populationCheck)).not.toBeChecked()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
        })

        test('hidden-indeterminate-persistence', async ({ page }) => {
            /**
             * Makes an indeterminate selection, hides that indeterminate selection by clicking the category
             * Then checks that the hidden selection persists through page reload
             */
            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await page.locator(mainCheck).click()
            await page.reload()
            await enterEditMode(page)
            await expect(page.locator(mainCheck)).toBeChecked()
            await expect(page.locator(mainCheck)).not.toBeChecked({ indeterminate: true })
            await page.locator(mainCheck).click()
            await page.locator(mainCheck).click()
            await expect(page.locator(populationCheck)).not.toBeChecked()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
        })

        test('expansion-follows-the-selection-when-edit-mode-opens', async ({ page }) => {
            /**
             * Nothing in Housing is selected, so it opens collapsed however it was left; Main, whose
             * groups are selected, opens expanded so an unchecked one stays on display.
             */
            await enterEditMode(page)
            await setCategoryExpanded(page, 'housing', true)
            await expect(page.locator(vacancyCheckInteractable)).toBeVisible()
            await exitEditMode(page)

            await enterEditMode(page)
            await expect(page.locator(housingExpandButton)).toBeVisible()
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(mainCollapseButton)).toBeVisible()
        })

        test('search-smoke', async ({ page }, testInfo) => {
            // Filtering expands the matching categories, so a group in an otherwise collapsed
            // category becomes reachable, and hides the expand buttons.
            await enterEditMode(page)
            await page.locator(filterBox).fill('gene')
            await expect(page.locator(interactableGroupCheckbox('generation_genx'))).toBeVisible()
            await expect(page.locator(mainCheck)).toHaveCount(0)
            await expect(page.locator('.stats_table [aria-label$="category"]')).toHaveCount(0)
            await screencap(page, testInfo)

            await page.locator(filterBox).fill('')
            await expect(page.locator(mainCheck)).toBeVisible()
            // Filtering doesn't leave the categories it expanded expanded.
            await expect(page.locator(housingExpandButton)).toBeVisible()
        })
    })

    platformFixture('article edit tree filtering', `${target}/article.html?longname=Venice+Neighborhood%2C+Los+Angeles+City%2C+California%2C+USA`, () => {
        test('search-filter', async ({ page }) => {
            // Groups that don't exist for an article don't show up in the edit tree
            await enterEditMode(page)
            await page.locator(filterBox).fill('median')
            await expect(page.locator(categoryCheckbox('income'))).toHaveCount(0)
        })
    })

    // States have population from both the National Census and GHSL, so they're the articles that
    // get a source section to choose between them.
    platformFixture('article edit tree sources', `${target}/article.html?longname=California%2C+USA`, () => {
        test('source-section', async ({ page }, testInfo) => {
            // Like the years, the sources sit above the tree, so the search box doesn't filter them.
            await enterEditMode(page)
            await expect(page.locator(ghslCheck)).not.toBeChecked()
            await screencap(page, testInfo)

            await page.locator(ghslCheck).click()
            await expect(page.locator(ghslCheck)).toBeChecked()

            await page.locator(filterBox).fill('gene')
            await expect(page.locator(sourceSectionHeader)).toBeVisible()
            await expect(page.locator(ghslCheck)).toBeVisible()
        })

        test('source-selection-changes-the-edit-table-itself', async ({ page }, testInfo) => {
            // The year counterpart of this splits Population by year; a second source splits it by
            // source instead, so the rows say which source they came from.
            await enterEditMode(page)
            await expect(page.locator(populationRow('2020 [GHSL]'))).toHaveCount(0)

            await page.locator(ghslCheck).click()
            await expect(page.locator(populationRow('2020 [GHSL]'))).toBeVisible()
            await expect(page.locator(populationRow('2020 [National Census]'))).toBeVisible()
            await screencap(page, testInfo)
        })
    })

    /** Universe Tests */

    platformFixture('article edit tree universe test', `${target}/article.html?longname=USA`, () => {
        test('switch-universe-indeterminate', async ({ page }, testInfo) => {
            /**
             * Makes an indeterminate selection in the Main category, then switch to a different universe. The set of
             * statistics is the same regardless of universe, so the indeterminate selection should persist.
             */
            await enterEditMode(page)
            await page.locator(populationCheckInteractable).click()
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })

            await selectUniverse(page, 'North America')
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
            await screencap(page, testInfo)

            await selectUniverse(page, 'USA')
            await expect(page.locator(mainCheck)).toBeChecked({ indeterminate: true })
        })
    })
}

/** Edit mode is ephemeral, so it has to be reopened after a reload. */
export async function enterEditMode(page: Page): Promise<void> {
    await page.locator(editButton).click()
    await expect(page.locator(filterBox)).toBeVisible()
}

async function exitEditMode(page: Page): Promise<void> {
    await page.locator('[data-test-id=edit-mode-done]').click()
    await expect(page.locator(editButton)).toBeVisible()
}

async function uncheckAllCategories(page: Page): Promise<void> {
    for (const category of await page.locator('[data-test-id^=edit_category_]').all()) {
        await category.uncheck()
    }
}

async function setCategoryExpanded(page: Page, categoryId: string, expanded: boolean): Promise<void> {
    await page.locator(categoryToggleButton(categoryId, expanded ? 'Expand' : 'Collapse')).click()
}

async function selectUniverse(page: Page, universe: string): Promise<void> {
    await page.getByRole('button', { name: 'Switch Universes' }).click()
    await page.locator(`.universe-selector-option[src="/icons/flags/${encodeURIComponent(universe)}.png"]`).click()
    await expect(page.locator('img.universe-selector')).toHaveAttribute('alt', universe)
}
