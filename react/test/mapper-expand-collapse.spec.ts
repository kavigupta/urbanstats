import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function expandButton(page: Page, name?: string): Locator {
    if (name) {
        return page.locator(`[data-test=expand-button][data-test-name="${name}"]`)
    }
    else {
        return page.locator('[data-test=expand-button]')
    }
}

function checkSelector(page: Page, label: RegExp): Locator {
    return page.locator('label:not([inert] *)', { hasText: label }).locator('..').locator('input[type="checkbox"]')
}

async function checkBox(page: Page, label: RegExp): Promise<void> {
    await checkSelector(page, label).click()
}

async function toggleCustomScript(page: Page): Promise<void> {
    await checkBox(page, /^Enable custom script/)
}

async function screencapBottomOfSettings(page: Page, testInfo: TestInfo): Promise<void> {
    await screencap(page, testInfo, { locator: page.locator('[data-test=split-left]'), scrollPaneTo: page.locator('button[data-test=edit-text-boxes]') })
}

// Until the mapper finishes loading, its maps all have the same label, which fails the end-of-test accessibility check
test.afterEach(async ({ page }) => {
    await waitForLoading(page)
})

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('expanded when checking insets, click expand button to collapse', async ({ page }, testInfo) => {
        await expect(checkSelector(page, /Insets/)).toBeVisible()
        await expect(expandButton(page)).toHaveCount(0) // No expand arrows initially
        await checkBox(page, /Insets/)
        await expect(expandButton(page, 'insets')).toHaveAttribute('data-test-state', 'true')
        await screencapBottomOfSettings(page, testInfo)
        await expandButton(page, 'insets').click()
        await expect(expandButton(page, 'insets')).toHaveAttribute('data-test-state', 'false')
        await screencapBottomOfSettings(page, testInfo)
        await page.reload()
        await waitForLoading(page)
        await expect(expandButton(page, 'insets')).toHaveAttribute('data-test-state', 'false')
        await toggleCustomScript(page)
        await expect(expandButton(page)).toHaveCount(0)
        await toggleCustomScript(page)
        await expect(expandButton(page, 'insets')).toHaveAttribute('data-test-state', 'true')
    })

    for (const [argName, humanName, editButtonName] of [
        ['insets', 'Insets', 'insets'],
        ['textBoxes', 'Text Boxes', 'text-boxes'],
    ]) {
        const editButton = (page: Page): Locator => page.locator(`button[data-test=edit-${editButtonName}]`)

        async function editAddAccept(page: Page): Promise<void> {
            await editButton(page).click()
            await page.locator('[data-test=add]').click()
            await page.locator('button', { hasText: /^Accept$/ }).click()
        }

        test(`edit ${humanName} without first checking`, async ({ page }) => {
            await editAddAccept(page)
            await expect(expandButton(page)).toHaveCount(1)
            await expect(expandButton(page, argName)).toHaveAttribute('data-test-state', 'false')
        })

        test(`edit ${humanName} after first checking`, async ({ page }) => {
            await checkBox(page, new RegExp(humanName))
            await expect(expandButton(page, argName)).toHaveAttribute('data-test-state', 'true')
            await editAddAccept(page)
            await expect(expandButton(page, argName)).toHaveAttribute('data-test-state', 'true')
        })

        test(`edit ${humanName} after first checking and collapsing`, async ({ page }) => {
            await checkBox(page, new RegExp(humanName))
            await expandButton(page, argName).click()
            await expect(expandButton(page, argName)).toHaveAttribute('data-test-state', 'false')
            await editAddAccept(page)
            await expect(expandButton(page, argName)).toHaveAttribute('data-test-state', 'false')
        })

        test(`edit ${humanName} twice, and still able to edit`, async ({ page }) => {
            await editAddAccept(page)
            await editAddAccept(page)
            await expect(editButton(page)).toBeVisible()
        })
    }
})

urbanstatsFixture('mapper with collapsed insets', `${target}/mapper.html?settings=H4sIAAAAAAAAA12QTWvDMAyG%2F0rwKYFcdu3IoeywldFRGjIG8yiabTJRRzaWvVJC%2FvucpuwQH4z0vC%2F6GkVvXB%2FA%2F1xfkbTYiDZ9E0R0BLY4mj4HohaJ8NcENlnv2m0GrAL6KDajSMyZqsTRDW9Om1IKKapHScqRxrlQUcaQTJXJHnwpqchPQ4RGG2KM15O%2FnB7OQ70orMCaxiIZCO0cl9VdCTD4Zv66gBr5TpHYRG4gRdd93AbIjTl3VHF3k8rPxfhvfnIUc3mKYPMy9Up9TjCs2SGZEN0RlTvYxF37vls7XuACiGu6tcBnWOBXVRdSjFJKoZy14NnoOdnMx5nyySRVYpr%2BAB4FYM6RAQAA`, { beforeEach: waitForLoading }, () => {
    test('compatibility with links', async ({ page }) => {
        await expect(expandButton(page, 'insets')).toHaveAttribute('data-test-state', 'false')
    })

    test('undo state not affected', async ({ page }) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await expandButton(page, 'insets').click()
        await expect(page.locator('button:disabled', { hasText: /^Undo$/ })).toHaveCount(1) // The collapse must not count as an undoable edit
    })
})
