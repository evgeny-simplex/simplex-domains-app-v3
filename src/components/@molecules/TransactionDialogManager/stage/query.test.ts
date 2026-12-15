import { getFeeHistory } from '@wagmi/core'
import { HttpRequestError, zeroAddress, zeroHash } from 'viem'
import { estimateGas, prepareTransactionRequest } from 'viem/actions'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makeCommitment } from '@ensdomains/ensjs/utils'

import { getCommitment } from '@app/hooks/registration/utils/getCommitment'
import { checkName } from '@app/hooks/useNameCheck'
import { createTransactionRequest, TransactionName } from '@app/transaction-flow/transaction'
import { ConfigWithEns, ConnectorClientWithEns } from '@app/types'
import { createAccessList } from '@app/utils/query/createAccessList'

import { createTransactionRequestQueryFn, getLargestMedianGasFee } from './query'

vi.mock('@getpara/rainbowkit', () => ({
  useConnectModal: () => ({
    openConnectModal: vi.fn(),
  }),
  connectorsForWallets: () => [() => {}],
}))

vi.mock('@wagmi/core', async () => {
  const originalModule = await vi.importActual('@wagmi/core')
  return {
    ...originalModule,
    getFeeHistory: vi.fn(),
  }
})
vi.mock('viem/actions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  estimateGas: vi.fn(),
  prepareTransactionRequest: vi.fn(),
}))
vi.mock('@app/hooks/registration/utils/getCommitment')
vi.mock('@app/hooks/useNameCheck')
vi.mock('@app/transaction-flow/transaction')
vi.mock('@app/utils/query/createAccessList')

const ACCOUNT = '0x1111111111111111111111111111111111111111'
const CONTROLLER = '0x6666666666666666666666666666666666666666'
const TEMPORARY_OWNER = '0x7777777777777777777777777777777777777777'
const REGISTRATION = {
  name: 'alicebakery.simplex',
  owner: ACCOUNT,
  duration: 63072000,
  secret: zeroHash,
  resolverAddress: zeroAddress,
} as const

const RENEWALS = {
  acceptRenewalTerms: {
    name: 'alicebakery.simplex',
    expires: 1n,
    duration: 31536000,
    terms: { kind: 'general', hash: zeroHash },
  },
  extendNames: {
    names: ['alicebakery.simplex', 'bob.simplex'],
    duration: 31536000,
    hasWrapped: false,
  },
} as const

const OWNER_REFUSED = 'We cannot register a name to this address. Please contact support.'
const UNCHECKED =
  'alicebakery.simplex could not be checked, and is checked again on the next block.'

describe('createTransactionRequestQueryFn', () => {
  const mockCheckName = vi.mocked(checkName)
  const answered = (unavailable: boolean, walletRefused = false) =>
    mockCheckName.mockResolvedValue({ unavailable, walletRefused })
  const unanswered = (e: Error = new TypeError('Failed to fetch')) =>
    mockCheckName.mockRejectedValue(e)
  const mockGetCommitment = vi.mocked(getCommitment)
  const mockCreateTransactionRequest = vi.mocked(createTransactionRequest)

  const createRequest = (name: TransactionName, client = {}, data: object = REGISTRATION) =>
    createTransactionRequestQueryFn({ getClient: () => client } as unknown as ConfigWithEns)({
      connectorClient: { account: { address: ACCOUNT } } as unknown as ConnectorClientWithEns,
      connections: [] as never,
    })({
      queryKey: [
        { key: 'commit', step: 0, name, data: data as never },
        1,
        ACCOUNT,
        undefined,
        'createTransactionRequest',
      ],
    } as never)

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCommitment.mockResolvedValue(null)
    mockCreateTransactionRequest.mockResolvedValue({ to: CONTROLLER, data: '0x' } as never)
    vi.mocked(createAccessList).mockResolvedValue({ accessList: [], gasUsed: '0x64' } as never)
    vi.mocked(estimateGas).mockResolvedValue(1n)
    vi.mocked(prepareTransactionRequest).mockResolvedValue({ to: CONTROLLER, gas: 1n } as never)
  })

  it('should create the commit of a name that is available to its owner', async () => {
    answered(false)
    expect(await createRequest('commitName')).toMatchObject({
      data: { to: CONTROLLER, gas: 1n },
      error: null,
    })
    expect(mockCheckName).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'alicebakery.simplex', owner: ACCOUNT }),
    )
    expect(mockGetCommitment).not.toHaveBeenCalled()
  })

  it.each([
    ['became unavailable', () => answered(true)],
    ['could not be checked', () => unanswered()],
  ])('should create the commit, already on chain, of a name that %s', async (_, setAnswer) => {
    setAnswer()
    const client = {}
    const data = {
      ...REGISTRATION,
      terms: { kind: 'general', hash: zeroHash },
      credit: { owner: ACCOUNT },
    }
    mockGetCommitment.mockResolvedValue({ timestamp: 1n, isExpired: false })
    expect((await createRequest('commitName', client, data)).data).not.toBeNull()
    expect(mockGetCommitment).toHaveBeenCalledWith(client, makeCommitment(REGISTRATION))
  })

  it('should create no commit of an unavailable name whose earlier commit expired', async () => {
    answered(true)
    mockGetCommitment.mockResolvedValue({ timestamp: 1n, isExpired: true })
    expect((await createRequest('commitName')).error?.message).toBe(
      'alicebakery.simplex is not available.',
    )
  })

  it.each([
    ['of an unavailable name', () => answered(true)],
    ['of a name that could not be checked', () => unanswered()],
    [
      'of a name whose check failed as a request to the node would',
      () => unanswered(new HttpRequestError({ url: '' })),
    ],
  ])('should create no commit %s that is not on chain', async (_, setAnswer) => {
    setAnswer()
    const { data, error } = await createRequest('commitName')
    expect(data).toBeNull()
    expect(error).toBeInstanceOf(Error)
    expect(error?.message).not.toBe('')
    expect(mockCreateTransactionRequest).not.toHaveBeenCalled()
    expect(estimateGas).not.toHaveBeenCalled()
  })

  it('should name the unavailable name', async () => {
    answered(true)
    expect((await createRequest('commitName')).error?.message).toBe(
      'alicebakery.simplex is not available.',
    )
  })

  it.each([
    ['a free name', false],
    ['an unavailable name', true],
  ])(
    'should create no commit of %s to a refused owner, also with the commit on chain',
    async (_, unavailable) => {
      answered(unavailable, true)
      mockGetCommitment.mockResolvedValue({ timestamp: 1n, isExpired: false })
      const { data, error } = await createRequest('commitName')
      expect(data).toBeNull()
      expect(error?.message).toBe(OWNER_REFUSED)
      expect(mockCreateTransactionRequest).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['available', false],
    ['unavailable since its commit', true],
  ])('should create the register of a name %s to an owner not refused', async (_, unavailable) => {
    answered(unavailable)
    expect((await createRequest('registerName')).data).not.toBeNull()
    expect(mockCheckName).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'alicebakery.simplex', owner: ACCOUNT }),
    )
    expect(mockGetCommitment).not.toHaveBeenCalled()
  })

  it.each([
    ['registerName', 'to a refused owner', () => answered(false, true), OWNER_REFUSED],
    ['registerName', 'that could not be checked', () => unanswered(), UNCHECKED],
    ['acceptTerms', 'to a refused owner', () => answered(false, true), OWNER_REFUSED],
    ['acceptTerms', 'that could not be checked', () => unanswered(), UNCHECKED],
  ] as const)('should create no %s %s', async (name, _, setAnswer, message) => {
    setAnswer()
    const { data, error } = await createRequest(name)
    expect(data).toBeNull()
    expect(error?.message).toBe(message)
    expect(mockCreateTransactionRequest).not.toHaveBeenCalled()
  })

  it('should create the acceptance of the terms of an owner not refused', async () => {
    answered(false)
    expect((await createRequest('acceptTerms')).data).not.toBeNull()
  })

  it.each(['commitName', 'registerName', 'acceptTerms'] as const)(
    'should ask about the owner of %s with the allowance, not the connected account',
    async (name) => {
      answered(false)
      await createRequest(name, {}, { ...REGISTRATION, owner: TEMPORARY_OWNER })
      expect(mockCheckName).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'alicebakery.simplex', owner: TEMPORARY_OWNER }),
      )
    },
  )

  it.each(['acceptRenewalTerms', 'extendNames'] as const)(
    'should create %s for a connected account not refused',
    async (name) => {
      answered(true)
      expect((await createRequest(name, {}, RENEWALS[name])).data).not.toBeNull()
      expect(mockCheckName).toHaveBeenCalledWith({ name: 'alicebakery.simplex', owner: ACCOUNT })
    },
  )

  it.each([
    ['acceptRenewalTerms', 'for a refused account', () => answered(true, true), OWNER_REFUSED],
    ['acceptRenewalTerms', 'that could not be checked', () => unanswered(), UNCHECKED],
    ['extendNames', 'for a refused account', () => answered(true, true), OWNER_REFUSED],
    ['extendNames', 'that could not be checked', () => unanswered(), UNCHECKED],
  ] as const)('should create no %s %s', async (name, _, setAnswer, message) => {
    setAnswer()
    const { data, error } = await createRequest(name, {}, RENEWALS[name])
    expect(data).toBeNull()
    expect(error?.message).toBe(message)
    expect(mockCreateTransactionRequest).not.toHaveBeenCalled()
  })

  it.each([
    'offerName',
    'claimName',
    'createSubname',
    'updateProfileRecords',
  ] as const)('should create %s without a check', async (name) => {
    expect((await createRequest(name)).data).not.toBeNull()
    expect(mockCheckName).not.toHaveBeenCalled()
  })
})

describe('getLargestMedianGasFee', () => {
  it('should return the largest median gas fee from the reward array', async () => {
    getFeeHistory.mockReturnValue({
      baseFeePerGas: [],
      gasUsedRatio: [],
      oldestBlock: 0n,
      reward: [
        [1000n], // Block 1 median fee
        [2000n], // Block 2 median fee
        [1500n], // Block 3 median fee
        [3000n], // Block 4 median fee
        [2500n], // Block 5 median fee
      ],
    })

    const result = await getLargestMedianGasFee()
    expect(result).toBe(3000n)
    expect(getFeeHistory).toHaveBeenCalledWith(expect.anything(), {
      blockCount: 5,
      rewardPercentiles: [50],
    })
  })

  it('should return the default max priority fee per gas if getFeeHistory fails', async () => {
    getFeeHistory.mockRejectedValue(new Error('Failed to get fee history'))
    const result = await getLargestMedianGasFee()
    expect(result).toBe(5000000000n)
  })

  it('should return the default max priority fee per gas if getFeeHistory returns an empty reward array', async () => {
    getFeeHistory.mockResolvedValue({
      baseFeePerGas: [],
      gasUsedRatio: [],
      oldestBlock: 0n,
      reward: [],
    })
    const result = await getLargestMedianGasFee()
    expect(result).toBe(5000000000n)
  })
})
