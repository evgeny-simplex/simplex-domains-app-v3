import { type Page, type Route } from '@playwright/test'
import { zeroAddress } from 'viem'

import { Web3RequestKind } from '@ensdomains/headless-web3-provider'

import {
  accountOf,
  advance,
  advancePastDisputePeriod,
  CONTACT_LINKS,
  createSubname,
  expiryOf,
  holderOf,
  offer,
  offeredTo,
  ONE_DAY,
  register,
  registerWithAllowance,
  setAllowance,
  setSubnodeRecord,
  setText,
  TLD,
  type User,
} from './chain'
import {
  acceptTerms,
  closeTransactionDialog,
  completeTransactions,
  expect,
  matchCompleteStage,
  matchDialog,
  matchDialogAt,
  matchScreen,
  matchTransactionDialog,
  NAME_CHECK,
  networkFeeEstimated,
  OWNER_REFUSED,
  refuseOwner,
  refuseTransaction,
  TERMS_TITLE,
  test,
  transactionDialog,
  USER_REJECTED,
  type App,
} from './fixtures'

const HOLDER: User = 'user2'
const RECIPIENT: User = 'user3'
const SELECTED: User = 'user2'
const TEMPORARY_OWNER: User = 'user3'
const OTHER: User = 'user4'
const ONE_YEAR = 365n * ONE_DAY

const offerTo = async (page: Page, recipient: User) => {
  const { address } = accountOf(recipient)
  await page.getByTestId('role-action-offer-name').click()
  await page.getByTestId('send-name-search-input').fill(address)
  await page.getByTestId(`search-result-${address}`).click()
  await expect(page.getByTestId('offer-name-confirm')).toBeEnabled()
}

const withdrawOffer = (page: Page) => page.getByRole('button', { name: 'Cancel move' })

const openClaim = async (page: Page, label: string, screens: string) => {
  await expect(page.getByText(`${label}.${TLD} is being moved to your wallet`)).toBeVisible()
  await matchScreen(page, `${screens}-banner.png`)
  await page.getByRole('button', { name: 'Review and confirm' }).click()
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await matchDialog(page, screens)
}

const claim = async (page: Page, label: string, screens: string) => {
  await acceptTerms(page)
  await expect(page.getByTestId('claim-name-confirm')).toBeEnabled()
  await matchDialog(page, `${screens}-accepted`)
  await page.getByTestId('claim-name-confirm').click()
  await matchTransactionDialog(page, `${screens}-confirm`)
  await completeTransactions(page, 2)
  await matchCompleteStage(page, `${screens}-complete`)
  await closeTransactionDialog(page)
  expect(await holderOf(label)).toBe(accountOf(RECIPIENT).address)
}

const extendAsHolder = async (page: Page, label: string, screens: string) => {
  const expiry = await expiryOf(label)
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await matchDialog(page, `${screens}-terms`)
  await acceptTerms(page)
  await expect(page.getByTestId('extend-names-confirm')).toBeEnabled()
  await networkFeeEstimated(page)
  await matchDialog(page, screens)
  await page.getByTestId('extend-names-confirm').click()
  await matchTransactionDialog(page, `${screens}-confirm`)
  await completeTransactions(page, 2)
  await matchCompleteStage(page, `${screens}-complete`)
  await closeTransactionDialog(page)
  expect(await expiryOf(label)).toBe(expiry + ONE_YEAR)
}

test('offering a name and withdrawing the offer', async ({ page, app }) => {
  const label = 'offeredname'
  await register(label, HOLDER)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await offerTo(page, RECIPIENT)
  await matchDialog(page, 'offer')
  await page.getByTestId('offer-name-confirm').click()
  await matchTransactionDialog(page, 'offer-confirm')
  await completeTransactions(page)
  await matchCompleteStage(page, 'offer-complete')
  await closeTransactionDialog(page)
  expect(await offeredTo(label)).toBe(accountOf(RECIPIENT).address)
  expect(await holderOf(label)).toBe(accountOf(HOLDER).address)

  await expect(page.getByText('Move pending', { exact: true })).toBeVisible()
  await matchScreen(page, 'offer-pending.png')
  await withdrawOffer(page).click()
  await matchTransactionDialog(page, 'withdraw-confirm')
  await completeTransactions(page)
  await closeTransactionDialog(page)
  expect(await offeredTo(label)).toBeUndefined()
  await expect(page.getByText('Move pending', { exact: true })).toHaveCount(0)
})

test('the holder found as the recipient of its offer', async ({ page, app }) => {
  const label = 'offeredname'
  const { address } = accountOf(HOLDER)
  await register(label, HOLDER)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await page.getByTestId('role-action-offer-name').click()
  await page.getByTestId('send-name-search-input').fill(address)
  await expect(page.getByTestId(`search-result-${address}`)).toBeDisabled()
  await matchDialog(page, 'offer-holder')
})

test('an offer whose transaction the wallet refuses', async ({ page, app }) => {
  const label = 'offeredname'
  await register(label, HOLDER)
  const { refuse } = await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await offerTo(page, RECIPIENT)
  await page.getByTestId('offer-name-confirm').click()
  refuse(Web3RequestKind.SendTransaction)
  await refuseTransaction(page)
  await matchDialog(page, 'offer-refused')
  expect(await offeredTo(label)).toBeUndefined()
})

test('a relayed offer whose signature the wallet refuses', async ({ page, app }) => {
  const label = 'relayedname'
  await register(label, TEMPORARY_OWNER)
  await setAllowance(SELECTED, 1000)
  const { refuse } = await app.open(`/${label}.${TLD}?tab=ownership`, {
    accounts: [SELECTED, TEMPORARY_OWNER],
  })
  await offerTo(page, OTHER)
  refuse(Web3RequestKind.SignTypedDataV4)
  await page.getByTestId('offer-name-confirm').click()
  await expect(page.getByText(USER_REJECTED)).toBeVisible()
  await matchDialog(page, 'relayed-offer-refused')
  expect(await offeredTo(label)).toBeUndefined()
})

test('relaying an offer and its withdrawal for a temporary owner', async ({ page, app }) => {
  const label = 'relayedname'
  const holder = accountOf(TEMPORARY_OWNER).address
  await register(label, TEMPORARY_OWNER)
  await setAllowance(SELECTED, 1000)
  const { typedData } = await app.open(`/${label}.${TLD}?tab=ownership`, {
    accounts: [SELECTED, TEMPORARY_OWNER],
  })
  await offerTo(page, OTHER)
  await expect(page.getByText(`Your wallet asks ${holder}`)).toBeVisible()
  await matchDialog(page, 'relayed-offer')
  await page.getByTestId('offer-name-confirm').click()
  await matchTransactionDialog(page, 'relayed-offer-confirm')
  await completeTransactions(page)
  await matchCompleteStage(page, 'relayed-offer-complete')
  await closeTransactionDialog(page)
  expect(await offeredTo(label)).toBe(accountOf(OTHER).address)

  await expect(page.getByText('Move pending', { exact: true })).toBeVisible()
  await matchScreen(page, 'relayed-offer-pending.png')
  await withdrawOffer(page).click()
  await matchTransactionDialog(page, 'relayed-withdraw-confirm')
  await completeTransactions(page)
  await closeTransactionDialog(page)
  expect(await offeredTo(label)).toBeUndefined()
  expect(typedData.map(({ signer, typedData: { primaryType } }) => [signer, primaryType])).toEqual([
    [holder, 'ApproveName'],
    [holder, 'ApproveName'],
  ])
})

test('claiming a name in its dispute period', async ({ page, app }) => {
  const label = 'claimedname'
  await setAllowance(HOLDER, 1000)
  await registerWithAllowance(label, HOLDER)
  await offer(label, HOLDER, RECIPIENT)
  await app.open(`/${label}.${TLD}`, { accounts: [RECIPIENT] })
  await openClaim(page, label, 'dispute-claim')
  await claim(page, label, 'dispute-claim')

  await app.goto(`/${label}.${TLD}?tab=ownership`)
  await expect(page.getByTestId('expiry-panel-expiry')).toBeVisible()
  await matchScreen(page, 'dispute-claimed-ownership.png')
})

test('claiming a name after its dispute period', async ({ page, app }) => {
  const label = 'claimedname'
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await offer(label, HOLDER, RECIPIENT)
  await app.open(`/${label}.${TLD}`, { accounts: [RECIPIENT] })
  await openClaim(page, label, 'claim')
  await claim(page, label, 'claim')

  await app.goto(`/${label}.${TLD}?tab=ownership`)
  await expect(page.getByTestId('expiry-panel-expiry')).toBeVisible()
  await matchScreen(page, 'claimed-ownership.png')
})

test('claiming a community name', async ({ page, app }) => {
  const label = 'communityclaim'
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await offer(label, HOLDER, RECIPIENT)
  await app.open(`/${label}.${TLD}`, { accounts: [RECIPIENT] })
  await openClaim(page, label, 'community-claim')
  await claim(page, label, 'community-claim')
})

test('claiming a name with subnodes outside the subname registrar', async ({ page, app }) => {
  const label = 'claimedname'
  const name = `${label}.${TLD}`
  await register(label, HOLDER)
  await createSubname(name, 'Hidden', HOLDER)
  await setSubnodeRecord(name, 'direct', HOLDER, accountOf(HOLDER).address)
  await setSubnodeRecord(name, 'emptied', HOLDER, accountOf(HOLDER).address)
  await setText(`emptied.${name}`, HOLDER, 'simplex.contact', CONTACT_LINKS[0])
  await setSubnodeRecord(name, 'emptied', HOLDER, zeroAddress)
  await offer(label, HOLDER, RECIPIENT)
  await app.open(`/${name}`, { accounts: [RECIPIENT] })
  await page.getByRole('button', { name: 'Review and confirm' }).click()
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await expect(page.getByTestId('claim-name-subnodes').locator(':scope > li')).toHaveCount(3)
  await matchDialog(page, 'subnodes-claim')
  await matchDialogAt(page, page.getByTestId('claim-name-subnodes'), 'subnodes-claim-list.png')
})

test('extending a name as its holder', async ({ page, app }) => {
  const label = 'extendedname'
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await page.getByTestId('expiry-action-extend').click()
  await extendAsHolder(page, label, 'extend')

  await app.goto(`/${label}.${TLD}?tab=ownership`)
  await page.getByTestId('expiry-action-extend').click()
  await expect(page.getByTestId('extend-names-too-early')).toBeVisible()
  await matchDialog(page, 'extend-too-early')
})

test('extending a community name as its holder', async ({ page, app }) => {
  const label = 'communityname'
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await page.getByTestId('expiry-action-extend').click()
  await extendAsHolder(page, label, 'community-extend')
})

test('extending a name in its dispute period', async ({ page, app }) => {
  const label = 'disputedname'
  await setAllowance(HOLDER, 1000)
  await registerWithAllowance(label, HOLDER)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await page.getByTestId('expiry-action-extend').click()
  await expect(page.getByTestId('extend-names-extendable-from')).toBeVisible()
  await expect(page.getByTestId('extend-names-confirm')).toBeDisabled()
  await matchDialog(page, 'extend-dispute-period')
})

const openRenewalAccepted = async (page: Page, app: App, label: string) => {
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await app.open(`/${label}.${TLD}?tab=ownership`, { accounts: [HOLDER] })
  await page.getByTestId('expiry-action-extend').click()
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await acceptTerms(page)
  await expect(page.getByTestId('extend-names-confirm')).toBeEnabled()
  await networkFeeEstimated(page)
}

const renewAfterTheTerms = async (
  page: Page,
  app: App,
  label: string,
  answer: (route: Route) => Promise<void>,
) => {
  await openRenewalAccepted(page, app, label)
  await page.getByTestId('extend-names-confirm').click()
  await completeTransactions(page)
  await page.route(NAME_CHECK, answer)
  await advance(300n)
  await app.syncClock()
  const expiry = await expiryOf(label)
  await page.getByTestId('transaction-modal-complete-button').click()
  return expiry
}

test('a renewal by a listed holder', async ({ page, app }) => {
  const label = 'extendedname'
  await openRenewalAccepted(page, app, label)
  const expiry = await expiryOf(label)
  await page.route(NAME_CHECK, refuseOwner)
  await page.getByTestId('extend-names-confirm').click()
  await expect(transactionDialog(page)).toContainText(OWNER_REFUSED)
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'extend-refused-terms')
  expect(await expiryOf(label)).toBe(expiry)
})

test('a renewal by a holder listed after its terms acceptance', async ({ page, app }) => {
  const label = 'extendedname'
  const expiry = await renewAfterTheTerms(page, app, label, refuseOwner)
  await expect(transactionDialog(page)).toContainText(OWNER_REFUSED)
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'extend-refused')
  expect(await expiryOf(label)).toBe(expiry)
})

test('a renewal while the name cannot be checked', async ({ page, app }) => {
  const label = 'extendedname'
  const expiry = await renewAfterTheTerms(page, app, label, (route) => route.abort())
  await expect(transactionDialog(page)).toContainText(
    `${label}.${TLD} could not be checked, and is checked again on the next block.`,
  )
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'extend-unchecked')
  expect(await expiryOf(label)).toBe(expiry)
})

test('a renewal link opened by the holder', async ({ page, app }) => {
  const label = 'renewedname'
  await register(label, HOLDER)
  await advancePastDisputePeriod(label)
  await app.open(`/${label}.${TLD}?renew=31536000`, { accounts: [HOLDER] })
  await expect(page.getByTestId('extend-names-modal')).toBeVisible()
  await extendAsHolder(page, label, 'renew-link')
})

test('a renewal link opened by a non-holder', async ({ page, app }) => {
  const label = 'renewedname'
  await register(label, HOLDER)
  await app.open(`/${label}.${TLD}?renew=31536000`, { accounts: [RECIPIENT] })
  await expect(
    page.getByText('Connect the wallet that controls this name to extend it.'),
  ).toBeVisible()
  await expect(page.getByTestId('extend-names-modal')).toHaveCount(0)
  await matchScreen(page, 'renew-link-non-holder.png')
})
