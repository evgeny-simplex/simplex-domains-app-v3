import { act, mockFunction, render, screen, userEvent } from '@app/test-utils'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccountEffect, UseAccountEffectParameters, useBalance, useReadContract } from 'wagmi'
import type { GetBalanceData } from 'wagmi/query'

import { ProfileRecord } from '@app/constants/profileRecordOptions'
import { useAccountSafely } from '@app/hooks/account/useAccountSafely'
import { useContractAddress } from '@app/hooks/chain/useContractAddress'
import { useEstimateFullRegistration } from '@app/hooks/gasEstimation/useEstimateRegistration'
import { useControllerLimits } from '@app/hooks/useControllerLimits'
import { useEthPrice } from '@app/hooks/useEthPrice'
import { useNameCheck } from '@app/hooks/useNameCheck'
import { useNameTerms } from '@app/hooks/useNameTerms'
import { useNftGateStatus } from '@app/hooks/useNftGateStatus'
import { useReservedStatus } from '@app/hooks/useReservedStatus'
import { useTestParameters } from '@app/hooks/useTestParameters'
import { yearsToSeconds } from '@app/utils/utils'

import { PaymentMethod, RegistrationReducerDataItem } from '../../types'
import Pricing, { ActionButton, ActionButtonProps, PricingProps } from './Pricing'

vi.mock('wagmi')
vi.mock('@app/hooks/account/useAccountSafely')
vi.mock('@app/hooks/chain/useContractAddress')
vi.mock('@app/hooks/gasEstimation/useEstimateRegistration')
vi.mock('@app/hooks/useControllerLimits')
vi.mock('@app/hooks/useEthPrice')
vi.mock('@app/hooks/useNameCheck')
vi.mock('@app/hooks/useNameTerms')
vi.mock('@app/hooks/useNftGateStatus')
vi.mock('@app/hooks/useReservedStatus')
vi.mock('@app/hooks/useTestParameters')
vi.mock('@app/components/@molecules/ConnectButton/ConnectButton', () => ({
  ConnectButton: () => <div data-testid="connect-button" />,
}))
vi.mock('@app/components/SimplexInfoPanel', () => ({
  SimplexInfoPanel: ({ nftGated }: { nftGated: boolean }) => (
    <div data-testid="simplex-info-panel">{nftGated ? 'nft gated' : 'nft not gated'}</div>
  ),
}))
vi.mock('@app/components/@molecules/DateSelection/DateSelection', () => ({
  DateSelection: ({
    maxSeconds,
    setSeconds,
  }: {
    maxSeconds: number
    setSeconds: (seconds: number) => void
  }) => (
    <>
      <div>{maxSeconds}</div>
      <button type="button" data-testid="choose-longest" onClick={() => setSeconds(maxSeconds)} />
    </>
  ),
}))
vi.mock('@app/components/pages/profile/ProfileButton', () => ({
  SocialProfileButton: ({ value }: { value: string }) => <div>{value}</div>,
}))
vi.mock('../../FullInvoice', () => ({ default: () => <div data-testid="full-invoice" /> }))
vi.mock('@app/constants/chains', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSnrcAddresses: () => ({ ETHRegistrarController: CONTROLLER }),
  getSponsorAddress: () => SPONSOR,
}))

const SPONSOR = '0x5555555555555555555555555555555555555555'
const CONTROLLER = '0x6666666666666666666666666666666666666666'
const USD = 10n ** 18n

const mockUseAccountSafely = mockFunction(useAccountSafely)
const mockUseAccountEffect = mockFunction(useAccountEffect)
const mockUseBalance = mockFunction(useBalance)
const mockUseReadContract = mockFunction(useReadContract)
const mockUseContractAddress = mockFunction(useContractAddress)
const mockUseEstimateFullRegistration = mockFunction(useEstimateFullRegistration)
const mockUseControllerLimits = mockFunction(useControllerLimits)
const mockUseEthPrice = mockFunction(useEthPrice)
const mockUseNameCheck = mockFunction(useNameCheck)
const mockUseNameTerms = mockFunction(useNameTerms)
const mockUseNftGateStatus = mockFunction(useNftGateStatus)
const mockUseReservedStatus = mockFunction(useReservedStatus)
const mockUseTestParameters = mockFunction(useTestParameters)

describe('ActionButton', () => {
  const baseMockData: ActionButtonProps = {
    address: '0x123',
    hasPendingMoonpayTransaction: false,
    hasFailedMoonpayTransaction: false,
    paymentMethodChoice: '',
    reverseRecord: false,
    callback: () => null,
    initiateMoonpayRegistrationMutation: {
      mutate: () => null,
    } as any,
    seconds: yearsToSeconds(1),
    balance: { value: 100n } as any,
    totalRequiredBalance: 1n,
    estimatedTotal: 1n,
    ethPrice: 1n,
    durationType: 'years',
  }
  it('should have disabled "Next" button if no choice has been made', () => {
    render(<ActionButton {...baseMockData} />)
    expect(screen.getByText('action.next')).toBeInTheDocument()
  })
  it('should show "Insufficient balance" if balance is too low and etehreum has been chosen', () => {
    render(
      <ActionButton
        {...{
          ...baseMockData,
          paymentMethodChoice: PaymentMethod.ethereum,
          balance: { value: 0n } as any,
        }}
      />,
    )
    expect(screen.getByText('steps.pricing.insufficientBalance')).toBeInTheDocument()
  })
  it('should show "Next" if balance is too low and moonopay has been chosen', () => {
    render(
      <ActionButton
        {...{
          ...baseMockData,
          paymentMethodChoice: PaymentMethod.moonpay,
          balance: { value: 0n } as any,
        }}
      />,
    )
    expect(screen.getByText('action.next')).toBeInTheDocument()
  })
  it('should go next once by itself if autoNext is set and every check passes', () => {
    const callback = vi.fn()
    render(
      <ActionButton
        {...{
          ...baseMockData,
          paymentMethodChoice: PaymentMethod.ethereum,
          autoNext: true,
          callback,
        }}
      />,
    )
    expect(callback).toHaveBeenCalledOnce()
  })
  it('should not go next by itself if autoNext is set but balance is too low', () => {
    const callback = vi.fn()
    render(
      <ActionButton
        {...{
          ...baseMockData,
          paymentMethodChoice: PaymentMethod.ethereum,
          balance: { value: 0n } as GetBalanceData,
          autoNext: true,
          callback,
        }}
      />,
    )
    expect(screen.getByText('steps.pricing.insufficientBalance')).toBeInTheDocument()
    expect(callback).not.toHaveBeenCalled()
  })
})

describe('Pricing', () => {
  const contact = 'https://smp16.simplex.im/a#Q_abc'
  const linkRecords: ProfileRecord[] = [
    { key: 'simplex.contact', group: 'simplex', type: 'text', value: contact },
  ]
  type OnConnect = NonNullable<UseAccountEffectParameters['onConnect']>
  let onConnect: OnConnect | undefined
  const connect = (isReconnected: boolean) =>
    act(() => onConnect?.({ isReconnected } as Parameters<OnConnect>[0]))

  const readSponsor = (
    getter: 'registrarCredits' | 'registrarAllowance',
    amount: bigint,
    price?: { base: bigint; premium: bigint },
  ) =>
    mockUseReadContract.mockImplementation(((parameters: { functionName: string }) => {
      if (parameters.functionName === 'resolutionPriceUSD') return { data: price, isLoading: false }
      if (parameters.functionName === getter) return { data: amount, isLoading: false }
      return { data: undefined, isLoading: false, isError: true }
    }) as never)

  const readAllowance = (allowance: bigint, price?: { base: bigint; premium: bigint }) =>
    readSponsor('registrarAllowance', allowance, price)

  const readCredits = (credits: bigint) =>
    readSponsor('registrarCredits', credits, { base: 100n * USD, premium: 0n })

  const setLoaded = () => {
    readAllowance(0n)
    mockUseAccountSafely.mockReturnValue({ address: '0x123' })
    mockUseAccountEffect.mockImplementation((parameters) => {
      onConnect = parameters?.onConnect
    })
    mockUseBalance.mockReturnValue({ data: { value: 10n ** 18n } })
    mockUseContractAddress.mockReturnValue('0x123')
    mockUseEstimateFullRegistration.mockReturnValue({
      totalDurationBasedFee: 10n,
      premiumFee: 0n,
      estimatedGasFee: 1n,
      priceLoading: false,
    })
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6 })
    mockUseEthPrice.mockReturnValue({ data: 1n })
    mockUseNameCheck.mockReturnValue({ status: 'available', retry: vi.fn() })
    mockUseNftGateStatus.mockReturnValue({ required: false, hasNft: undefined, loaded: true })
    mockUseReservedStatus.mockReturnValue({ isReserved: false, loaded: true })
    mockUseTestParameters.mockReturnValue({ salesOpen: false })
    mockUseNameTerms.mockReturnValue({
      required: false,
      kind: undefined,
      hash: undefined,
      text: undefined,
      isLoading: false,
      isFetching: false,
      isError: false,
    })
  }

  const TERMS = `0x${'11'.repeat(32)}` as const
  const nameTerms = (
    kind: 'general' | 'community',
    state: Partial<ReturnType<typeof useNameTerms>> = {},
  ) =>
    mockUseNameTerms.mockReturnValue({
      required: true,
      kind,
      hash: TERMS,
      text: '# Terms',
      isLoading: false,
      isFetching: false,
      isError: false,
      ...state,
    })

  const makeProps = (overrides: Partial<PricingProps> = {}): PricingProps => ({
    name: 'alicebob.simplex',
    beautifiedName: 'alicebob.simplex',
    gracePeriodEndDate: undefined,
    resolverExists: false,
    callback: vi.fn(),
    isPrimaryLoading: false,
    hasPrimaryName: false,
    registrationData: {
      seconds: yearsToSeconds(2),
      durationType: 'years',
      started: false,
    } as RegistrationReducerDataItem,
    initiateMoonpayRegistrationMutation: {
      mutate: () => null,
    } as unknown as PricingProps['initiateMoonpayRegistrationMutation'],
    linkRecords,
    ...overrides,
  })

  beforeEach(() => {
    onConnect = undefined
    setLoaded()
  })

  it('should show the values from the link', () => {
    render(<Pricing {...makeProps()} />)
    expect(screen.getByText(contact)).toBeInTheDocument()
  })

  it('should go next once by itself after the wallet connects', () => {
    const props = makeProps()
    render(<Pricing {...props} />)
    expect(props.callback).not.toHaveBeenCalled()
    connect(false)
    expect(props.callback).toHaveBeenCalledOnce()
  })

  it('should wait for Next after a silent reconnect', () => {
    const props = makeProps()
    render(<Pricing {...props} />)
    connect(true)
    expect(props.callback).not.toHaveBeenCalled()
    expect(screen.getByTestId('next-button')).toBeEnabled()
  })

  it('should wait for Next without a link', () => {
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    connect(false)
    expect(props.callback).not.toHaveBeenCalled()
  })

  it('should offer every name for two years only', () => {
    nameTerms('general')
    const { rerender } = render(<Pricing {...makeProps()} />)
    expect(screen.getByText(yearsToSeconds(2))).toBeInTheDocument()
    nameTerms('community')
    rerender(<Pricing {...makeProps()} />)
    expect(screen.getByText(yearsToSeconds(2))).toBeInTheDocument()
  })

  it('should register for two years when a longer duration or a date was saved', async () => {
    const props = makeProps({
      registrationData: {
        seconds: yearsToSeconds(3),
        durationType: 'date',
        started: false,
      } as RegistrationReducerDataItem,
    })
    render(<Pricing {...props} />)
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({ seconds: yearsToSeconds(2), durationType: 'years' }),
    )
  })

  it.each(['general', 'community'] as const)(
    'should wait for Next once the %s terms are accepted, and pass them on',
    async (kind) => {
      nameTerms(kind)
      const props = makeProps()
      render(<Pricing {...props} />)
      connect(false)
      expect(screen.getByTestId('next-button')).toBeDisabled()
      await userEvent.click(screen.getByTestId('terms-accept'))
      expect(props.callback).not.toHaveBeenCalled()
      await userEvent.click(screen.getByTestId('next-button'))
      expect(props.callback).toHaveBeenCalledWith(
        expect.objectContaining({ terms: { kind, hash: TERMS } }),
      )
    },
  )

  it.each([
    ['ETH', 0n],
    ['the allowance', 1000n * USD],
  ])('should refuse an unavailable name with %s, without a way on', (_, allowance) => {
    readAllowance(allowance, { base: 100n * USD, premium: 0n })
    mockUseNameCheck.mockReturnValue({ status: 'unavailable', retry: vi.fn() })
    const props = makeProps()
    render(<Pricing {...props} />)
    connect(false)
    expect(screen.getByTestId('name-unavailable')).toHaveTextContent(
      'steps.pricing.unavailable.title',
    )
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument()
    expect(props.callback).not.toHaveBeenCalled()
  })

  it.each([
    ['ETH', 0n],
    ['the allowance', 1000n * USD],
  ])('should refuse a listed owner with %s, without a way on', (_, allowance) => {
    readAllowance(allowance, { base: 100n * USD, premium: 0n })
    mockUseNameCheck.mockReturnValue({ status: 'walletRefused', retry: vi.fn() })
    const props = makeProps()
    render(<Pricing {...props} />)
    connect(false)
    expect(screen.getByTestId('wallet-refused')).toHaveTextContent(
      'steps.pricing.walletRefused.title',
    )
    expect(screen.queryByTestId('name-unavailable')).not.toBeInTheDocument()
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument()
    expect(props.callback).not.toHaveBeenCalled()
  })

  it('should wait for the name check before going next by itself', () => {
    mockUseNameCheck.mockReturnValue({ status: 'loading', retry: vi.fn() })
    const props = makeProps()
    const { rerender } = render(<Pricing {...props} />)
    connect(false)
    expect(screen.getByTestId('next-button')).toBeDisabled()
    expect(props.callback).not.toHaveBeenCalled()
    mockUseNameCheck.mockReturnValue({ status: 'available', retry: vi.fn() })
    rerender(<Pricing {...props} />)
    expect(props.callback).toHaveBeenCalledOnce()
  })

  it('should offer to ask again when the name could not be checked', async () => {
    const retry = vi.fn()
    mockUseNameCheck.mockReturnValue({ status: 'error', retry })
    render(<Pricing {...makeProps()} />)
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument()
    expect(screen.getByTestId('name-check-failed')).toHaveTextContent('steps.pricing.checkFailed')
    await userEvent.click(screen.getByText('action.tryAgain'))
    expect(retry).toHaveBeenCalledOnce()
  })

  const expectNameCheck = (enabled: boolean, owner: string | null = '0x123') =>
    expect(mockUseNameCheck).toHaveBeenLastCalledWith({
      name: 'alicebob.simplex',
      owner: owner ?? undefined,
      enabled,
    })

  it('should check the name once its terms are accepted', async () => {
    nameTerms('general')
    render(<Pricing {...makeProps()} />)
    expectNameCheck(false)
    await userEvent.click(screen.getByTestId('terms-accept'))
    expectNameCheck(true)
  })

  it('should not check the name without a wallet', () => {
    mockUseAccountSafely.mockReturnValue({ address: undefined })
    mockUseNameCheck.mockReturnValue({ status: 'unasked', retry: vi.fn() })
    render(<Pricing {...makeProps()} />)
    expectNameCheck(false, null)
    expect(screen.getByTestId('connect-button')).toBeInTheDocument()
  })

  it('should check the owner that the allowance registers for', async () => {
    mockUseAccountSafely.mockReturnValue({ address: '0x123', addresses: ['0x123', temporaryOwner] })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    render(<Pricing {...makeProps({ linkRecords: undefined })} />)
    expectNameCheck(true)
    await userEvent.click(screen.getByTestId(`owner-${temporaryOwner}`))
    expectNameCheck(true, temporaryOwner)
  })

  it('should not check the name of a registration already begun', () => {
    render(
      <Pricing
        {...makeProps({
          registrationData: {
            seconds: yearsToSeconds(2),
            durationType: 'years',
            started: true,
          } as RegistrationReducerDataItem,
        })}
      />,
    )
    expectNameCheck(false)
  })

  it.each([
    ['reserved', () => mockUseReservedStatus.mockReturnValue({ isReserved: true, loaded: true })],
    ['too short', () => mockUseControllerLimits.mockReturnValue({ minCharLength: 10 })],
    [
      'for holders of an NFT only',
      () => mockUseNftGateStatus.mockReturnValue({ required: true, hasNft: false, loaded: true }),
    ],
  ])('should not check a name that is %s', (_, refuse) => {
    refuse()
    render(<Pricing {...makeProps()} />)
    expectNameCheck(false)
  })

  it('should not check the name while public sales are closed, without an allowance', () => {
    mockUseControllerLimits.mockReturnValue({ publicSalesOpen: false })
    render(<Pricing {...makeProps()} />)
    expectNameCheck(false)
  })

  it('should check the owner of the test parameters while public sales are closed', () => {
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6, publicSalesOpen: false })
    mockUseTestParameters.mockReturnValue({ salesOpen: true, owner: temporaryOwner })
    render(<Pricing {...makeProps()} />)
    expect(screen.queryByTestId('public-sales-closed')).not.toBeInTheDocument()
    expectNameCheck(true, temporaryOwner)
  })

  it('should not go on while the listing or the terms cannot be read', () => {
    nameTerms('general', { kind: undefined, hash: undefined, text: undefined, isError: true })
    const props = makeProps()
    render(<Pricing {...props} />)
    connect(false)
    expect(screen.getByTestId('terms-load-failed')).toBeVisible()
    expect(screen.getByTestId('next-button')).toBeDisabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent('Terms unavailable')
    expect(props.callback).not.toHaveBeenCalled()
  })

  it("should say names can't be registered now while the general terms are not set", () => {
    nameTerms('general', { hash: undefined, text: undefined })
    render(<Pricing {...makeProps()} />)
    expect(screen.getByTestId('terms-unset')).toHaveTextContent(
      "names can't be registered, moved or renewed now",
    )
    expect(screen.getByTestId('next-button')).toBeDisabled()
  })

  it('should only say public sales are not open while they are closed', () => {
    mockUseControllerLimits.mockReturnValue({ publicSalesOpen: false })
    nameTerms('general')
    render(<Pricing {...makeProps()} />)
    expect(screen.getByTestId('public-sales-closed')).toHaveTextContent(
      'Registration is not open yet.',
    )
    expect(screen.queryByTestId('terms')).not.toBeInTheDocument()
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument()
  })

  it('should register with the allowance of the account while public sales are closed', async () => {
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6, publicSalesOpen: false })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    nameTerms('general')
    const props = makeProps()
    render(<Pricing {...props} />)
    expect(screen.queryByTestId('public-sales-closed')).not.toBeInTheDocument()
    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: SPONSOR,
        functionName: 'registrarAllowance',
        args: ['0x123'],
      }),
    )
    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: CONTROLLER,
        functionName: 'resolutionPriceUSD',
        args: ['alicebob', BigInt(yearsToSeconds(2))],
      }),
    )
    expect(screen.getByText('$100.00')).toBeVisible()
    expect(screen.getByText('invoice.estimatedNetworkFee')).toBeVisible()
    expect(screen.getByText('invoice.allowanceLeft')).toBeVisible()
    expect(screen.getByText('$900.00')).toBeVisible()
    expect(screen.queryByTestId('full-invoice')).not.toBeInTheDocument()
    expect(screen.getByTestId('next-button')).toBeDisabled()
    await userEvent.click(screen.getByTestId('terms-accept'))
    expect(screen.getByTestId('next-button')).toHaveTextContent(
      'steps.pricing.registerWithAllowance',
    )
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({
        seconds: yearsToSeconds(2),
        terms: { kind: 'general', hash: TERMS },
        paymentMethodChoice: 'allowance',
        credit: { owner: '0x123' },
      }),
    )
    expect(vi.mocked(props.callback).mock.calls[0][0]).not.toHaveProperty('estimatedTotal')
    expect(vi.mocked(props.callback).mock.calls[0][0]).not.toHaveProperty('ethPrice')
  })

  it('should wait for the allowance of the account before saying public sales are not open', () => {
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6, publicSalesOpen: false })
    mockUseReadContract.mockReturnValue({ data: undefined, isLoading: true } as never)
    render(<Pricing {...makeProps()} />)
    expect(screen.queryByTestId('public-sales-closed')).not.toBeInTheDocument()
    expect(screen.getByTestId('next-button')).toBeDisabled()
  })

  it('should not offer the ETH path while the allowance of the account is read', () => {
    mockUseReadContract.mockReturnValue({ data: undefined, isLoading: true } as never)
    render(<Pricing {...makeProps()} />)
    expect(screen.queryByTestId('full-invoice')).not.toBeInTheDocument()
    expect(screen.getByTestId('next-button')).toBeDisabled()
  })

  it('should say when the allowance of the account cannot be read, and read it again', async () => {
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6, publicSalesOpen: false })
    const refetch = vi.fn()
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as never)
    render(<Pricing {...makeProps()} />)
    expect(screen.queryByTestId('public-sales-closed')).not.toBeInTheDocument()
    expect(screen.queryByTestId('next-button')).not.toBeInTheDocument()
    expect(screen.getByTestId('allowance-read-failed')).toHaveTextContent(
      'errors.networkError.title',
    )
    await userEvent.click(screen.getByText('action.tryAgain'))
    expect(refetch).toHaveBeenCalled()
  })

  it('should keep the duration of a registration from the allowance when the step is shown again', async () => {
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    const props = makeProps({
      linkRecords: undefined,
      registrationData: {
        seconds: yearsToSeconds(5),
        durationType: 'years',
        started: false,
        credit: { owner: '0x123' },
      } as RegistrationReducerDataItem,
    })
    render(<Pricing {...props} />)
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({ seconds: yearsToSeconds(5), credit: { owner: '0x123' } }),
    )
  })

  it('should register from an allowance equal to the price', () => {
    readAllowance(100n * USD, { base: 100n * USD, premium: 0n })
    render(<Pricing {...makeProps()} />)
    expect(screen.getByText('$0.00')).toBeVisible()
    expect(screen.getByTestId('next-button')).toBeEnabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent(
      'steps.pricing.registerWithAllowance',
    )
  })

  it('should register with the allowance, not with ETH, while public sales are open', async () => {
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    expect(screen.queryByTestId('full-invoice')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({ credit: { owner: '0x123' } }),
    )
  })

  it('should register with ETH without an allowance', async () => {
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    expect(screen.getByTestId('full-invoice')).toBeInTheDocument()
    expect(screen.getByTestId('simplex-info-panel')).toHaveTextContent('nft gated')
    await userEvent.click(screen.getByTestId('next-button'))
    expect(vi.mocked(props.callback).mock.calls[0][0].credit).toBeUndefined()
  })

  it('should register with the credits of the account while public sales are closed', async () => {
    mockUseControllerLimits.mockReturnValue({ minCharLength: 6, publicSalesOpen: false })
    readCredits(10n)
    nameTerms('general')
    const props = makeProps()
    render(<Pricing {...props} />)
    expect(screen.queryByTestId('public-sales-closed')).not.toBeInTheDocument()
    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: SPONSOR,
        functionName: 'registrarCredits',
        args: ['0x123'],
      }),
    )
    expect(screen.getByText('unit.credits.2')).toBeVisible()
    expect(screen.getByText('invoice.allowanceLeft')).toBeVisible()
    expect(screen.getByText('unit.credits.8')).toBeVisible()
    expect(screen.queryByText('$100.00')).not.toBeInTheDocument()
    expect(screen.queryByTestId('full-invoice')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('terms-accept'))
    expect(screen.getByTestId('next-button')).toHaveTextContent(
      'steps.pricing.registerWithAllowance',
    )
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({
        seconds: yearsToSeconds(2),
        paymentMethodChoice: 'allowance',
        credit: { owner: '0x123' },
      }),
    )
  })

  it('should charge a credit for each whole year of the registration', async () => {
    readCredits(2n)
    const seconds = yearsToSeconds(2) + 364 * 86400
    const props = makeProps({
      linkRecords: undefined,
      registrationData: {
        seconds,
        durationType: 'date',
        started: false,
        credit: { owner: '0x123' },
      } as RegistrationReducerDataItem,
    })
    render(<Pricing {...props} />)
    expect(screen.getByText('unit.credits.2')).toBeVisible()
    expect(screen.getByText('unit.credits')).toBeVisible()
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({ seconds, credit: { owner: '0x123' } }),
    )
  })

  it('should not register for more years than the credits left', () => {
    readCredits(1n)
    render(<Pricing {...makeProps()} />)
    expect(screen.getByText('unit.credits.-1')).toBeVisible()
    expect(screen.getByTestId('next-button')).toBeDisabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent('steps.pricing.allowanceTooLow')
  })

  it('should register with ETH without credits', async () => {
    readCredits(0n)
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    expect(screen.getByTestId('full-invoice')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('next-button'))
    expect(vi.mocked(props.callback).mock.calls[0][0].credit).toBeUndefined()
  })

  it('should count the allowance in credits once the sponsor answers them', () => {
    mockUseReadContract.mockImplementation(((parameters: { functionName: string }) => ({
      data: {
        registrarCredits: 10n,
        registrarAllowance: 1000n * USD,
        resolutionPriceUSD: { base: 100n * USD, premium: 0n },
      }[parameters.functionName],
      isLoading: false,
    })) as never)
    render(<Pricing {...makeProps()} />)
    expect(screen.getByText('unit.credits.2')).toBeVisible()
    expect(screen.queryByText('$100.00')).not.toBeInTheDocument()
  })

  it.each([
    ['ETH', 0n, undefined],
    ['the allowance', 1000n * USD, { owner: '0x123' }],
  ] as const)(
    'should estimate the registration with %s without a reverse record',
    (_, allowance, credit) => {
      readAllowance(allowance, { base: 100n * USD, premium: 0n })
      render(<Pricing {...makeProps()} />)
      expect(mockUseEstimateFullRegistration).toHaveBeenLastCalledWith(
        expect.objectContaining({
          registrationData: expect.objectContaining({ reverseRecord: false, credit }),
        }),
      )
    },
  )

  it('should not register for more than the allowance left, temporary premium included', () => {
    readAllowance(120n * USD, { base: 100n * USD, premium: 50n * USD })
    render(<Pricing {...makeProps()} />)
    expect(screen.getByText('invoice.temporaryPremium')).toBeVisible()
    expect(screen.getByText('$50.00')).toBeVisible()
    expect(screen.getByText('-$30.00')).toBeVisible()
    expect(screen.getByTestId('next-button')).toBeDisabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent('steps.pricing.allowanceTooLow')
  })

  it('should not register from the allowance without the ETH for the network fee', () => {
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    mockUseBalance.mockReturnValue({ data: { value: 0n } })
    render(<Pricing {...makeProps()} />)
    expect(screen.getByTestId('next-button')).toBeDisabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent(
      'steps.pricing.insufficientBalance',
    )
  })

  it('should not hold an account with an allowance at the NFT gate', () => {
    mockUseNftGateStatus.mockReturnValue({ required: true, hasNft: false, loaded: true })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    render(<Pricing {...makeProps()} />)
    expect(screen.getByTestId('simplex-info-panel')).toHaveTextContent('nft not gated')
    expect(screen.getByTestId('next-button')).toBeEnabled()
    expect(screen.getByTestId('next-button')).toHaveTextContent(
      'steps.pricing.registerWithAllowance',
    )
  })

  const temporaryOwner = '0x7777777777777777777777777777777777777777'

  it('should register from the allowance to a temporary owner, another connected account', async () => {
    mockUseAccountSafely.mockReturnValue({ address: '0x123', addresses: ['0x123', temporaryOwner] })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    expect(screen.queryByText('steps.pricing.temporaryOwnerHint')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId(`owner-${temporaryOwner}`))
    await userEvent.click(screen.getByTestId('next-button'))
    expect(props.callback).toHaveBeenCalledWith(
      expect.objectContaining({ credit: { owner: temporaryOwner } }),
    )
  })

  it('should register from the allowance to this account until a temporary owner is chosen', async () => {
    mockUseAccountSafely.mockReturnValue({ address: '0x123', addresses: ['0x123'] })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    const props = makeProps({ linkRecords: undefined })
    render(<Pricing {...props} />)
    expect(screen.getByText('steps.pricing.temporaryOwnerHint')).toBeVisible()
    await userEvent.click(screen.getByTestId('next-button'))
    expect(vi.mocked(props.callback).mock.calls[0][0].credit).toEqual({ owner: '0x123' })
  })

  it('should keep the temporary owner and its signatures when the step is shown again', async () => {
    mockUseAccountSafely.mockReturnValue({ address: '0x123', addresses: ['0x123', temporaryOwner] })
    readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
    const intent = { nonce: 0n, deadline: 1_900_000_000n, signature: `0x${'ab'.repeat(65)}` }
    const credit = {
      owner: temporaryOwner,
      intents: { commitment: `0x${'cc'.repeat(32)}`, register: intent },
    } as const
    const props = makeProps({
      linkRecords: undefined,
      registrationData: {
        seconds: yearsToSeconds(2),
        durationType: 'years',
        started: false,
        credit,
      } as RegistrationReducerDataItem,
    })
    render(<Pricing {...props} />)
    await userEvent.click(screen.getByTestId('next-button'))
    expect(vi.mocked(props.callback).mock.calls[0][0].credit).toBe(credit)

    await userEvent.click(screen.getByTestId('owner-self'))
    await userEvent.click(screen.getByTestId('next-button'))
    expect(vi.mocked(props.callback).mock.calls[1][0].credit).toEqual({ owner: '0x123' })
  })

  it.each([
    ['plain', 11, 'general'],
    ['community', 3, 'community'],
  ] as const)(
    'should let an account with an allowance register a %s name for up to %s years, charged for the chosen duration',
    async (_, maxYears, kind) => {
      nameTerms(kind)
      readAllowance(1000n * USD, { base: 100n * USD, premium: 0n })
      const props = makeProps({ linkRecords: undefined })
      render(<Pricing {...props} />)
      expect(screen.getByText(yearsToSeconds(maxYears))).toBeInTheDocument()

      await userEvent.click(screen.getByTestId('choose-longest'))
      expect(mockUseReadContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: 'resolutionPriceUSD',
          args: ['alicebob', BigInt(yearsToSeconds(maxYears))],
        }),
      )
      await userEvent.click(screen.getByTestId('terms-accept'))
      await userEvent.click(screen.getByTestId('next-button'))
      expect(props.callback).toHaveBeenCalledWith(
        expect.objectContaining({
          seconds: yearsToSeconds(maxYears),
          credit: { owner: '0x123' },
        }),
      )
    },
  )

  it.each([
    [
      'the reserved status',
      () => mockUseReservedStatus.mockReturnValue({ isReserved: false, loaded: false }),
    ],
    [
      'the NFT gate',
      () =>
        mockUseNftGateStatus.mockReturnValue({ required: true, hasNft: undefined, loaded: false }),
    ],
    ['the controller limits', () => mockUseControllerLimits.mockReturnValue({})],
    [
      'the registrar allowance',
      () => mockUseReadContract.mockReturnValue({ data: undefined, isLoading: true } as never),
    ],
    [
      'the price',
      () =>
        mockUseEstimateFullRegistration.mockReturnValue({
          totalDurationBasedFee: 0n,
          premiumFee: 0n,
          estimatedGasFee: 0n,
          priceLoading: true,
        }),
    ],
  ])('should wait for %s to load before going next by itself', (_, setLoading) => {
    setLoading()
    const props = makeProps()
    const { rerender } = render(<Pricing {...props} />)
    connect(false)
    expect(props.callback).not.toHaveBeenCalled()
    setLoaded()
    rerender(<Pricing {...props} />)
    expect(props.callback).toHaveBeenCalledOnce()
  })
})
