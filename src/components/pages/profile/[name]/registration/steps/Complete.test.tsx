import { mockFunction, render, screen } from '@app/test-utils'

import { encodeAbiParameters, encodeEventTopics, parseAbi, parseAbiParameters } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccount } from 'wagmi'

import { useRegistrationValueFromRegisterReceipt } from '@app/hooks/pages/register/useRegistrationValueFromRegisterReceipt'
import { useEthPrice } from '@app/hooks/useEthPrice'
import { useOnchainNftImage } from '@app/hooks/useOnchainNftImage'
import { useTransactionFlow } from '@app/transaction-flow/TransactionFlowProvider'

import { RegistrationReducerDataItem } from '../types'
import Complete from './Complete'

vi.mock('wagmi')
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@app/hooks/pages/register/useRegistrationValueFromRegisterReceipt')
vi.mock('@app/hooks/useEthPrice')
vi.mock('@app/hooks/useOnchainNftImage')
vi.mock('@app/transaction-flow/TransactionFlowProvider')
vi.mock('@app/components/@molecules/NFTTemplate/NFTTemplate', () => ({ default: () => null }))

const SELECTED = '0x2222222222222222222222222222222222222222'
const TEMPORARY_OWNER = '0x7777777777777777777777777777777777777777'
const SPONSOR = '0x5555555555555555555555555555555555555555'

const spentLog = (event: string, eventName: string, amounts: readonly [bigint, bigint]) => ({
  address: SPONSOR,
  topics: encodeEventTopics({
    abi: parseAbi([event]),
    eventName,
    args: { registrar: SELECTED },
  } as never),
  data: encodeAbiParameters(parseAbiParameters('uint256, uint256'), amounts),
})

const allowanceSpent = spentLog(
  'event RegistrarAllowanceSpent(address indexed registrar, uint256 spentUSD, uint256 remainingUSD)',
  'RegistrarAllowanceSpent',
  [100n * 10n ** 18n, 900n * 10n ** 18n],
)

const creditsSpent = spentLog(
  'event RegistrarCreditsSpent(address indexed registrar, uint256 spent, uint256 remaining)',
  'RegistrarCreditsSpent',
  [2n, 325n],
)

const registered = (spent: ReturnType<typeof spentLog>) =>
  mockFunction(useTransactionFlow).mockReturnValue({
    getLatestTransaction: (key: string) => ({
      minedData: {
        gasUsed: 100_000n,
        effectiveGasPrice: 10n ** 9n,
        logs: key.startsWith('register-') ? [spent] : [],
      },
    }),
  } as never)

const complete = (credit?: RegistrationReducerDataItem['credit']) => (
  <Complete
    name="alicebob.simplex"
    beautifiedName="alicebob.simplex"
    callback={vi.fn()}
    isMoonpayFlow={false}
    registrationData={
      { address: SELECTED, seconds: 63072000, credit } as RegistrationReducerDataItem
    }
  />
)

describe('Complete', () => {
  beforeEach(() => {
    mockFunction(useAccount).mockReturnValue({ address: SELECTED } as never)
    registered(allowanceSpent)
    mockFunction(useRegistrationValueFromRegisterReceipt).mockReturnValue({
      data: 10n ** 16n,
      isLoading: false,
    } as never)
    mockFunction(useEthPrice).mockReturnValue({ data: 1n, isLoading: false } as never)
    mockFunction(useOnchainNftImage).mockReturnValue({ image: undefined } as never)
  })

  it('the charge of a registration from the allowance is shown in USD', () => {
    render(complete({ owner: SELECTED }))
    expect(screen.getByTestId('invoice-item-0-charge')).toHaveTextContent('$100.00')
    expect(screen.queryByTestId('invoice-item-0-amount')).not.toBeInTheDocument()
  })

  it('the charge of a registration from credits is shown in credits', () => {
    registered(creditsSpent)
    render(complete({ owner: SELECTED }))
    expect(screen.getByTestId('invoice-item-0-charge')).toHaveTextContent('unit.credits.2')
    expect(screen.queryByTestId('invoice-item-0-amount')).not.toBeInTheDocument()
  })

  it('the cost of a paid registration is shown in ETH', () => {
    render(complete())
    expect(screen.getByTestId('invoice-item-0-amount')).toHaveTextContent('0.0100')
  })

  it('a name registered to the selected account is said to be its', () => {
    render(complete({ owner: SELECTED }))
    expect(screen.getByText('steps.complete.subheading')).toBeVisible()
    expect(screen.queryByText('steps.complete.registeredTo')).not.toBeInTheDocument()
  })

  it('a name registered to a temporary owner is said to be registered to it', () => {
    const intent = {
      nonce: 0n,
      deadline: 1_900_000_000n,
      signature: `0x${'ab'.repeat(65)}`,
    } as const
    render(
      complete({
        owner: TEMPORARY_OWNER,
        intents: { commitment: `0x${'cc'.repeat(32)}`, register: intent },
      }),
    )
    expect(screen.getByText('steps.complete.registeredTo')).toBeVisible()
    expect(screen.queryByText('steps.complete.subheading')).not.toBeInTheDocument()
  })
})
