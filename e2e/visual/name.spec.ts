import { type Page } from '@playwright/test'
import { zeroAddress } from 'viem'

import {
  accountOf,
  advancePastExpiry,
  CONTACT_LINKS,
  createSubname,
  GRACE_PERIOD_DAYS,
  register,
  setManager,
  setText,
  subnameHolderOf,
  textOf,
  TLD,
  type User,
} from './chain'
import {
  closeTransactionDialog,
  completeTransactions,
  expect,
  matchCompleteStage,
  matchDialog,
  matchScreen,
  matchTooltip,
  matchTransactionDialog,
  showTab,
  test,
  transactionDialog,
} from './fixtures'

const HOLDER: User = 'user2'
const MANAGER: User = 'user3'
const LABEL = 'holdername'
const NAME = `${LABEL}.${TLD}`
const CHANNEL = 'https://smp6.simplex.im/c#visualtestchannellinkccccccccccccccccccccccc'
const SECOND_CHANNEL = 'https://smp7.simplex.im/c#visualtestchannellinkddddddddddddddddddddddd'
const GROUP = 'https://smp6.simplex.im/g#visualtestgrouplinkeeeeeeeeeeeeeeeeeeeeeeeee'
const CONTACTS_RECORD = CONTACT_LINKS.join(';')

const seedName = async () => {
  await register(LABEL, HOLDER)
  await setText(NAME, HOLDER, 'simplex.contact', CONTACTS_RECORD)
  await setText(NAME, HOLDER, 'simplex.channel', CHANNEL)
  await createSubname(NAME, 'mobile', HOLDER)
}

const matchTabs = async (page: Page, viewer: 'holder' | 'visitor') => {
  const editors = viewer === 'holder' ? 1 : 0
  await expect(page.getByTestId('profile-section-simplex')).toContainText('SimpleX Channel')
  await matchScreen(page, `${viewer}-profile.png`)

  await showTab(page, 'records')
  await expect(page.getByTestId('text-amount')).toHaveText(/^2 /)
  await expect(page.getByRole('button', { name: 'Edit Records' })).toHaveCount(editors)
  await matchScreen(page, `${viewer}-records.png`)

  await showTab(page, 'ownership')
  await expect(page.getByTestId('expiry-panel-grace-period')).toBeVisible()
  await expect(page.getByTestId('expiry-action-extend')).toHaveCount(editors)
  await matchScreen(page, `${viewer}-ownership.png`)

  await showTab(page, 'subnames')
  await expect(page.getByTestId(`name-item-mobile.${NAME}`)).toBeVisible()
  await expect(page.getByTestId('add-subname-action')).toHaveCount(editors)
  await matchScreen(page, `${viewer}-subnames.png`)

  await showTab(page, 'more')
  await expect(page.getByText('Resolver', { exact: true })).toBeVisible()
  await matchScreen(page, `${viewer}-more.png`)
}

test('name page of the holder', async ({ page, app }) => {
  await seedName()
  await app.open(`/${NAME}`, { accounts: [HOLDER] })
  await expect(page.getByTestId('profile-actions')).toBeVisible()
  await matchTabs(page, 'holder')
  await showTab(page, 'ownership')
  await matchTooltip(page, page.getByTestId('role-tag-owner'), 'holder-owner-tooltip.png')
})

test('name page of a visitor', async ({ page, app }) => {
  await seedName()
  await app.open(`/${NAME}`)
  await expect(page.getByTestId('profile-actions')).toHaveCount(0)
  await matchTabs(page, 'visitor')
})

test('name page in its grace period', async ({ page, app }) => {
  await seedName()
  await advancePastExpiry(LABEL, 1n)
  await app.open(`/${NAME}`, { accounts: [HOLDER] })
  await expect(page.getByTestId('profile-section-simplex')).toContainText('SimpleX Channel')
  await matchScreen(page, 'grace-period-profile.png')
  await showTab(page, 'ownership')
  await expect(page.getByTestId('expiry-panel-grace-period')).toBeVisible()
  await expect(page.getByTestId('expiry-action-extend')).toBeVisible()
  await matchScreen(page, 'grace-period-ownership.png')
})

test('name page after its grace period', async ({ page, app }) => {
  await seedName()
  await advancePastExpiry(LABEL, GRACE_PERIOD_DAYS + 1n)
  await app.open(`/${NAME}`, { accounts: [HOLDER] })
  await expect(page.getByText(`Register ${NAME}`, { exact: true })).toBeVisible()
  await expect(page.getByTestId('public-sales-closed')).toBeVisible()
  await matchScreen(page, 'expired.png')
  await page.getByText('View Profile', { exact: true }).click()
  await expect(page.getByTestId('owner-profile-button-name.owner')).toBeVisible()
  await matchScreen(page, 'expired-profile.png')
})

test('ownership tab of a holder whose name another address manages', async ({ page, app }) => {
  await register(LABEL, HOLDER)
  await setManager(NAME, HOLDER, MANAGER)
  await app.open(`/${NAME}?tab=ownership`, { accounts: [HOLDER] })
  await expect(page.getByText(/This may be unintended/)).toBeVisible()
  await matchScreen(page, 'holder-not-manager.png')
})

test('editing the SimpleX links', async ({ page, app }) => {
  await seedName()
  await app.open(`/${NAME}`, { accounts: [HOLDER] })
  await page.getByTestId('profile-action-Edit profile').click()
  const editor = page.getByTestId('profile-editor')
  await expect(editor.getByTestId('multi-url-field-simplex.contact-input-1')).toHaveValue(
    CONTACT_LINKS[1],
  )
  await expect(editor.getByTestId('multi-url-field-simplex.channel-add')).toHaveCount(0)
  await editor.getByTestId('multi-url-field-simplex.channel-input-0').fill(GROUP)
  await expect(page.getByTestId('profile-submit-button')).toBeDisabled()
  await matchDialog(page, 'editor-group-link')
  await editor.getByTestId('multi-url-field-simplex.channel-input-0').fill(SECOND_CHANNEL)
  await expect(page.getByTestId('profile-submit-button')).toBeEnabled()
  await matchDialog(page, 'editor')
  await page.getByTestId('profile-submit-button').click()
  await matchTransactionDialog(page, 'editor-confirm')
  await completeTransactions(page)
  await matchCompleteStage(page, 'editor-complete')
  await closeTransactionDialog(page)
  expect(await textOf(NAME, 'simplex.channel')).toBe(SECOND_CHANNEL)
  expect(await textOf(NAME, 'simplex.contact')).toBe(CONTACTS_RECORD)
  await expect(page.getByTestId('profile-section-simplex')).toContainText('smp7.simplex.im')
  await matchScreen(page, 'edited-profile.png')
})

test('editing a record in the advanced editor', async ({ page, app }) => {
  await seedName()
  await app.open(`/${NAME}?tab=records`, { accounts: [HOLDER] })
  await page.getByRole('button', { name: 'Edit Records' }).click()
  const channel = page
    .getByTestId('advanced-editor')
    .getByTestId('record-input-simplex.channel')
    .getByTestId('record-input-input')
  await expect(channel).toHaveValue(CHANNEL)
  await channel.fill(SECOND_CHANNEL)
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  await matchDialog(page, 'advanced-editor')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await matchTransactionDialog(page, 'advanced-editor-confirm')
  await completeTransactions(page)
  await matchCompleteStage(page, 'advanced-editor-complete')
  await closeTransactionDialog(page)
  expect(await textOf(NAME, 'simplex.channel')).toBe(SECOND_CHANNEL)
  await expect(page.locator('div[data-testid="records-tab"]')).toContainText(SECOND_CHANNEL)
  await matchScreen(page, 'edited-records.png')
})

test('creating, listing and deleting a subname', async ({ page, app }) => {
  await seedName()
  await app.open(`/${NAME}?tab=subnames`, { accounts: [HOLDER] })
  await page.getByTestId('add-subname-action').click()
  await page.getByTestId('add-subname-input').fill('shop')
  await expect(page.getByTestId('create-subname-next')).toBeEnabled()
  await matchDialog(page, 'subname-create')
  await page.getByTestId('create-subname-next').click()
  await page.getByTestId('multi-url-field-simplex.contact-input-0').fill(CONTACT_LINKS[0])
  await matchDialog(page, 'subname-profile')
  await page.getByTestId('create-subname-profile-next').click()
  await matchTransactionDialog(page, 'subname-create-confirm')
  await completeTransactions(page, 2)
  await expect(transactionDialog(page)).toBeHidden()
  expect(await subnameHolderOf(`shop.${NAME}`)).toBe(accountOf(HOLDER).address)
  expect(await textOf(`shop.${NAME}`, 'simplex.contact')).toBe(CONTACT_LINKS[0])
  await expect(page.getByTestId('profile-snippet-name')).toHaveText(`shop.${NAME}`)
  await matchScreen(page, 'subname-created.png')

  await app.goto(`/${NAME}?tab=subnames`)
  await expect(page.getByTestId(`name-item-shop.${NAME}`)).toBeVisible()
  await matchScreen(page, 'subnames-listed.png')

  await app.goto(`/mobile.${NAME}`)
  await page.getByTestId('profile-action-Delete subname').click()
  await matchTransactionDialog(page, 'subname-delete-confirm')
  await completeTransactions(page)
  await matchCompleteStage(page, 'subname-delete-complete')
  await closeTransactionDialog(page)
  expect(await subnameHolderOf(`mobile.${NAME}`)).toBe(zeroAddress)
})
