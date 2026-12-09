import { type Page } from '@playwright/test'

import { createSubname, register, TLD, type User } from './chain'
import { expect, matchScreen, test } from './fixtures'

const HOLDER: User = 'user2'

const searchBox = (page: Page, isMobile: boolean) =>
  page.getByTestId(isMobile ? 'search-input-box-fake' : 'search-input-box')

const typeSearch = async (page: Page, isMobile: boolean, input: string) => {
  await searchBox(page, isMobile).click()
  await page.getByTestId('search-input-box').fill(input)
}

const search = async (page: Page, isMobile: boolean, input: string, status: string) => {
  await typeSearch(page, isMobile, input)
  const name = page.getByTestId('search-result-name').first()
  await expect(name).toContainText(`${input}.${TLD}`)
  await expect(name).toContainText(status)
}

test('home page', async ({ page, app, isMobile }) => {
  await app.open('/')
  await expect(searchBox(page, isMobile)).toBeVisible()
  await matchScreen(page, 'home.png')
})

for (const { input, status, screenshot } of [
  { input: 'freshname', status: 'Available', screenshot: 'available.png' },
  { input: 'simplex-chat', status: 'Reserved', screenshot: 'reserved.png' },
  { input: 'short', status: 'Min 6 chars', screenshot: 'too-short.png' },
  { input: 'communityname', status: 'Available', screenshot: 'community.png' },
]) {
  test(`search for ${input}`, async ({ page, app, isMobile }) => {
    await app.open('/')
    await search(page, isMobile, input, status)
    await matchScreen(page, screenshot)
  })
}

test('search for a registered name', async ({ page, app, isMobile }) => {
  await register('heldname', HOLDER)
  await app.open('/')
  await search(page, isMobile, 'heldname', 'Registered')
  await matchScreen(page, 'registered.png')
})

for (const { label, status, screenshot } of [
  { label: 'mobile', status: 'Registered', screenshot: 'subname.png' },
  { label: 'nosubname', status: 'Not registered', screenshot: 'missing-subname.png' },
]) {
  test(`search for the subname ${label}`, async ({ page, app, isMobile }) => {
    const input = `${label}.heldname.${TLD}`
    await register('heldname', HOLDER)
    await createSubname(`heldname.${TLD}`, 'mobile', HOLDER)
    await app.open('/')
    await typeSearch(page, isMobile, input)
    const name = page.getByTestId('search-result-name').first()
    await expect(name).toContainText(input)
    await expect(name).toContainText(status)
    await matchScreen(page, screenshot)
  })
}

test('search for an invalid name', async ({ page, app, isMobile }) => {
  await app.open('/')
  await typeSearch(page, isMobile, 'my_name')
  await expect(page.getByTestId('search-result-error')).toHaveText('Invalid name')
  await matchScreen(page, 'invalid.png')
})
