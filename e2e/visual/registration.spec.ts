import { type Page, type Route } from '@playwright/test'
import { isHex, zeroAddress } from 'viem'

import {
  accountOf,
  advance,
  advancePastExpiry,
  committedAt,
  CONTACT_LINKS,
  createSubname,
  expiryOf,
  GRACE_PERIOD_DAYS,
  holderOf,
  register,
  setAllowance,
  setPublicSalesOpen,
  subnameHolderOf,
  textOf,
  TLD,
  type User,
} from './chain'
import {
  acceptDeclaration,
  acceptTerms,
  completeTransactions,
  connectButton,
  expect,
  matchDialog,
  matchLastingScreen,
  matchScreen,
  matchTransactionDialog,
  NAME_CHECK,
  networkFeeEstimated,
  scrollTermsToEnd,
  TERMS_TITLE,
  test,
  transactionDialog,
  UNAVAILABLE_LABEL,
  type App,
} from './fixtures'

const BUYER: User = 'user2'
const PARTNER: User = 'user2'
const TEMPORARY_OWNER: User = 'user3'
const PREVIOUS_HOLDER: User = 'user3'
const [CONTACT] = CONTACT_LINKS

const countdown = (page: Page) => [page.getByTestId('countdown-circle')]

const UNDECLARED_NEXT = 'Confirm the sanctions declaration to continue'

const completeRegistrationStep = async (page: Page) => {
  await completeTransactions(page)
  await expect(transactionDialog(page)).toBeHidden()
}

const waitOutCommitment = async (page: Page, app: App) => {
  await expect(page.getByTestId('wait-button')).toBeVisible()
  await advance(60n)
  await app.syncClock()
}

const registerOnPayablePath = async (page: Page, app: App, label: string, screens: string) => {
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await networkFeeEstimated(page)
  await expect(page.getByTestId('next-button')).toHaveText('Accept the terms to continue')
  await matchScreen(page, `${screens}-pricing.png`)

  await acceptTerms(page)
  await expect(page.getByTestId('next-button')).toHaveText(UNDECLARED_NEXT)
  await expect(page.getByTestId('next-button')).toBeDisabled()
  await acceptDeclaration(page)
  await expect(page.getByTestId('next-button')).toHaveText('Next')
  await networkFeeEstimated(page)
  await matchScreen(page, `${screens}-pricing-accepted.png`)
  await scrollTermsToEnd(page)
  await matchScreen(page, `${screens}-pricing-terms-end.png`)
  await page.getByTestId('next-button').click()

  await page.getByTestId('multi-url-field-simplex.contact-input-0').fill(CONTACT)
  await matchScreen(page, `${screens}-profile.png`)
  await page.getByTestId('profile-submit-button').click()

  await networkFeeEstimated(page)
  await matchScreen(page, `${screens}-info.png`)
  await page.getByTestId('next-button').click()

  await matchTransactionDialog(page, `${screens}-commit-confirm`)
  await page.getByTestId('close-icon').click()
  await expect(page.getByTestId('start-timer-button')).toBeEnabled()
  await matchScreen(page, `${screens}-commit.png`)
  await page.getByTestId('start-timer-button').click()
  await completeRegistrationStep(page)

  await expect(page.getByTestId('wait-button')).toBeVisible()
  await app.syncClock()
  await expect(page.getByTestId('countdown-circle')).toHaveText('60')
  await matchScreen(page, `${screens}-wait.png`)
  await waitOutCommitment(page, app)
  await expect(page.getByTestId('finish-button')).toBeEnabled()
  await matchScreen(page, `${screens}-register.png`, countdown(page))
  await page.getByTestId('finish-button').click()
  await matchTransactionDialog(page, `${screens}-register-confirm`, countdown(page))
  await completeRegistrationStep(page)

  await expect(page.getByTestId('invoice-item-expiry-date')).toBeVisible()
  await matchLastingScreen(page, `${screens}-complete.png`)
  expect(await holderOf(label)).toBe(accountOf(BUYER).address)
  expect(await textOf(`${label}.${TLD}`, 'simplex.contact')).toBe(CONTACT)
}

test('registration on the payable path under the general terms', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await expect(page.getByText('SimpleX general terms', { exact: true })).toBeVisible()
  await registerOnPayablePath(page, app, 'freshname', 'general')
})

test('registration on the payable path under the community terms', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/communityname.${TLD}/register`, { accounts: [BUYER] })
  await expect(page.getByText('Community name', { exact: true })).toBeVisible()
  await registerOnPayablePath(page, app, 'communityname', 'community')
})

test('re-registration of a name after its grace period', async ({ page, app }) => {
  const label = 'lapsedname'
  await register(label, PREVIOUS_HOLDER)
  await createSubname(`${label}.${TLD}`, 'mobile', PREVIOUS_HOLDER)
  await advancePastExpiry(label, GRACE_PERIOD_DAYS + 1n)
  await setPublicSalesOpen(true)
  await app.open(`/${label}.${TLD}`, { accounts: [BUYER] })
  await expect(page.getByText(`Register ${label}.${TLD}`, { exact: true })).toBeVisible()
  await registerOnPayablePath(page, app, label, 'reregistration')
  expect(await subnameHolderOf(`mobile.${label}.${TLD}`)).toBe(zeroAddress)
})

test('pricing with the terms accepted and the declaration unticked', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await expect(page.getByTestId('declaration-accept')).not.toBeChecked()
  await expect(page.getByTestId('next-button')).toHaveText(UNDECLARED_NEXT)
  await expect(page.getByTestId('next-button')).toBeDisabled()
  await networkFeeEstimated(page)
  await matchScreen(page, 'undeclared-pricing.png')
})

test('registration of a name that the store does not sell', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/${UNAVAILABLE_LABEL}.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId('name-unavailable')).toContainText(
    `${UNAVAILABLE_LABEL}.${TLD} is not available`,
  )
  await expect(page.getByTestId('next-button')).toHaveCount(0)
  await networkFeeEstimated(page)
  await matchScreen(page, 'unavailable-pricing.png')
})

test('registration while the name cannot be checked', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await page.route(NAME_CHECK, (route) => route.abort())
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId('name-check-failed')).toBeVisible()
  await networkFeeEstimated(page)
  await matchScreen(page, 'unchecked-pricing.png')
  await page.unroute(NAME_CHECK)
  await page.getByTestId('name-check-failed').getByRole('button').click()
  await expect(page.getByTestId('next-button')).toHaveText('Next')
  await expect(page.getByTestId('next-button')).toBeEnabled()
})

test('registration of a name made unavailable before its commit', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await page.getByTestId('next-button').click()
  await page.getByTestId('profile-submit-button').click()
  await page.route(NAME_CHECK, (route) =>
    route.fulfill({ json: { unavailable: true, walletRefused: false } }),
  )
  await advance(300n)
  await app.syncClock()
  await networkFeeEstimated(page)
  await page.getByTestId('next-button').click()
  await expect(transactionDialog(page)).toContainText(`freshname.${TLD} is not available.`)
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'unavailable-commit')
})

const OWNER_REFUSED = 'We cannot register a name to this address. Please contact support.'

const refuseOwner = (route: Route) =>
  route.fulfill({ json: { unavailable: false, walletRefused: true } })

test('registration to a listed owner', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await page.route(NAME_CHECK, refuseOwner)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId('wallet-refused')).toContainText(
    'We cannot register a name to this address.',
  )
  await expect(page.getByTestId('next-button')).toHaveCount(0)
  await networkFeeEstimated(page)
  await matchScreen(page, 'refused-pricing.png')
})

test('registration of an owner listed before the commit', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await page.getByTestId('next-button').click()
  await page.getByTestId('profile-submit-button').click()
  await page.route(NAME_CHECK, refuseOwner)
  await advance(300n)
  await app.syncClock()
  await networkFeeEstimated(page)
  await page.getByTestId('next-button').click()
  await expect(transactionDialog(page)).toContainText(OWNER_REFUSED)
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'refused-commit')
})

const registerAfterTheCommit = async (
  page: Page,
  app: App,
  answer: (route: Route) => Promise<void>,
) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await page.getByTestId('next-button').click()
  await page.getByTestId('profile-submit-button').click()
  await networkFeeEstimated(page)
  await page.getByTestId('next-button').click()
  await completeRegistrationStep(page)
  await expect(page.getByTestId('wait-button')).toBeVisible()
  await page.route(NAME_CHECK, answer)
  await advance(300n)
  await app.syncClock()
  await expect(page.getByTestId('finish-button')).toBeEnabled()
  await page.getByTestId('finish-button').click()
}

test('registration of an owner listed after the commit', async ({ page, app }) => {
  await registerAfterTheCommit(page, app, refuseOwner)
  await expect(transactionDialog(page)).toContainText(OWNER_REFUSED)
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'refused-register', countdown(page))
  expect(await expiryOf('freshname')).toBe(0n)
})

test('registration after the commit while the name cannot be checked', async ({ page, app }) => {
  await registerAfterTheCommit(page, app, (route) => route.abort())
  await expect(transactionDialog(page)).toContainText(
    `freshname.${TLD} could not be checked, and is checked again on the next block.`,
  )
  await expect(page.getByTestId('transaction-modal-confirm-button')).toBeDisabled()
  await matchDialog(page, 'unchecked-register', countdown(page))
  expect(await expiryOf('freshname')).toBe(0n)
})

const UNDECLARED = "Confirm that sanctions don't apply to you."

type StoredFlows = {
  items: Record<string, { transactions: { data: { declaration?: number } }[] }>
}

const beginBeforeTheDeclaration = async (page: Page, app: App, commitFailed: boolean) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await page.getByTestId('next-button').click()
  await page.getByTestId('profile-submit-button').click()
  await networkFeeEstimated(page)
  await page.getByTestId('next-button').click()
  await expect(transactionDialog(page)).toBeVisible()
  await page.getByTestId('close-icon').click()
  await expect(transactionDialog(page)).toBeHidden()
  await page.evaluate((failed) => {
    const registrations: { items: { declaration?: number }[] } = JSON.parse(
      localStorage.getItem('registration-status')!,
    )
    const items = registrations.items.map(({ declaration, ...item }) => item)
    localStorage.setItem('registration-status', JSON.stringify({ ...registrations, items }))
    const flows: StoredFlows = JSON.parse(localStorage.getItem('tx-flow')!)
    const undeclared = Object.fromEntries(
      Object.entries(flows.items).map(([key, flow]) => [
        key,
        {
          ...flow,
          transactions: flow.transactions.map(({ data: { declaration, ...data }, ...tx }) => ({
            ...tx,
            data,
            ...(failed && { stage: 'failed', hash: `0x${'ab'.repeat(32)}` }),
          })),
        },
      ]),
    )
    localStorage.setItem('tx-flow', JSON.stringify({ ...flows, items: undeclared }))
  }, commitFailed)
  await app.goto(`/freshname.${TLD}/register`)
}

test('a registration begun before the declaration asks for it before its commit', async ({
  page,
  app,
}) => {
  await beginBeforeTheDeclaration(page, app, false)
  await expect(page.getByTestId('declaration-accept')).not.toBeChecked()
  await expect(page.getByTestId('start-timer-button')).toBeDisabled()
  await matchScreen(page, 'undeclared-transactions.png')
  await page.getByTestId('declaration-accept').dispatchEvent('click')
  await expect(page.getByTestId('declaration-accept')).toHaveCount(0)
  await expect(page.getByTestId('start-timer-button')).toBeEnabled()
})

test('the failed commit of a registration begun before the declaration is not sent again', async ({
  page,
  app,
}) => {
  await beginBeforeTheDeclaration(page, app, true)
  await expect(page.getByTestId('retry-commit-button')).toBeVisible()
  await page.getByRole('button', { name: 'Transaction Failed' }).click()
  await expect(transactionDialog(page)).toContainText(UNDECLARED)
  await expect(page.getByTestId('transaction-modal-failed-button')).toBeDisabled()
  await matchDialog(page, 'undeclared-commit')
})

test('the sanctions restrictions shown from the declaration', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await networkFeeEstimated(page)
  await page.getByTestId('sanctions-restrictions-button').click()
  await expect(page.getByTestId('sanctions-restrictions')).toContainText(
    'Cuban government and Communist Party officials;',
  )
  await matchDialog(page, 'sanctions-restrictions')
  await page.getByTestId('close-icon').click()
  await expect(page.getByTestId('sanctions-restrictions')).toBeHidden()
  await expect(page.getByTestId('declaration-accept')).not.toBeChecked()
})

test('pricing while public sales are closed', async ({ page, app }) => {
  await app.open(`/freshname.${TLD}/register`, { accounts: [BUYER] })
  await expect(page.getByTestId('public-sales-closed')).toContainText(
    'Public sales are not open yet',
  )
  await matchScreen(page, 'sales-closed.png')
})

test('pricing without a connected wallet', async ({ page, app }) => {
  await setPublicSalesOpen(true)
  await app.open(`/freshname.${TLD}/register`)
  await expect(page.getByTestId('terms-text')).toContainText(TERMS_TITLE)
  await expect(connectButton(page)).toBeVisible()
  await networkFeeEstimated(page)
  await matchScreen(page, 'no-wallet-pricing.png')
})

test('registration from a registrar allowance while sales are closed', async ({ page, app }) => {
  const label = 'partnername'
  await setAllowance(PARTNER, 1000)
  await app.open(`/${label}.${TLD}/register`, { accounts: [PARTNER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId('next-button')).toHaveText('Register with allowance')
  await expect(page.getByTestId('next-button')).toBeEnabled()
  await expect(page.getByText('$900.00')).toBeVisible()
  await matchScreen(page, 'allowance-pricing.png')
  await page.getByTestId('next-button').click()
  await matchScreen(page, 'allowance-profile.png')
  await page.getByTestId('profile-submit-button').click()

  await expect(page.getByTestId('next-button')).toBeEnabled()
  await matchScreen(page, 'allowance-info.png')
  await page.getByTestId('next-button').click()
  await matchTransactionDialog(page, 'allowance-commit-confirm')
  await completeRegistrationStep(page)
  await waitOutCommitment(page, app)
  await page.getByTestId('finish-button').click()
  await matchTransactionDialog(page, 'allowance-register-confirm', countdown(page))
  await completeRegistrationStep(page)

  await expect(page.getByTestId('invoice-item-0-amount-usd')).toHaveText('$100.00')
  await matchLastingScreen(page, 'allowance-complete.png')
  expect(await holderOf(label)).toBe(accountOf(PARTNER).address)
})

test('registration from an allowance that is too low', async ({ page, app }) => {
  await setAllowance(PARTNER, 10)
  await app.open(`/partnername.${TLD}/register`, { accounts: [PARTNER] })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId('next-button')).toHaveText('Allowance too low')
  await expect(page.getByText('-$90.00')).toBeVisible()
  await matchScreen(page, 'allowance-too-low.png')
})

test('registration from an allowance to a temporary owner', async ({ page, app }) => {
  const label = 'ownername'
  const owner = accountOf(TEMPORARY_OWNER).address
  await setAllowance(PARTNER, 1000)
  const { typedData } = await app.open(`/${label}.${TLD}/register`, {
    accounts: [PARTNER, TEMPORARY_OWNER],
  })
  await acceptTerms(page)
  await acceptDeclaration(page)
  await expect(page.getByTestId(`owner-${owner}`)).toBeVisible()
  await expect(page.getByTestId('next-button')).toBeEnabled()
  await matchScreen(page, 'owner-choice.png')
  await page.getByTestId(`owner-${owner}`).click()
  await page.getByTestId('next-button').click()
  await page.getByTestId('profile-submit-button').click()

  await expect(page.getByText(`Your wallet first asks ${owner}`)).toBeVisible()
  await expect(page.getByTestId('next-button')).toBeEnabled()
  await matchScreen(page, 'owner-info.png')
  await page.getByTestId('next-button').click()
  await matchTransactionDialog(page, 'owner-commit-confirm')
  expect(typedData.map(({ signer, typedData: { primaryType } }) => [signer, primaryType])).toEqual([
    [owner, 'AcceptGeneralTerms'],
    [owner, 'RegisterName'],
  ])
  const [
    {
      typedData: {
        message: { commitment },
      },
    },
  ] = typedData
  if (!isHex(commitment)) throw new Error(`AcceptGeneralTerms without a commitment: ${commitment}`)
  expect(
    JSON.stringify(typedData, (key, value) => (key === 'commitment' ? '<random>' : value), 2),
  ).toMatchSnapshot('owner-typed-data.json')
  await completeRegistrationStep(page)
  expect(await committedAt(commitment)).toBeGreaterThan(0n)
  await waitOutCommitment(page, app)
  await page.getByTestId('finish-button').click()
  await matchTransactionDialog(page, 'owner-register-confirm', countdown(page))

  await completeRegistrationStep(page)
  await expect(page.getByText(`${label}.${TLD} is registered to ${owner}.`)).toBeVisible()
  await matchLastingScreen(page, 'owner-complete.png')
  expect(await holderOf(label)).toBe(owner)
})
