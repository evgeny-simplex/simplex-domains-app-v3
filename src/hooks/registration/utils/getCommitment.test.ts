import { mockFunction } from '@app/test-utils'

import { readContract } from 'viem/actions'
import { describe, expect, it, vi } from 'vitest'

import { ClientWithEns } from '@app/types'

import { getCommitment } from './getCommitment'

vi.mock('viem/actions')
vi.mock('@ensdomains/ensjs/contracts', () => ({
  ethRegistrarControllerCommitmentsSnippet: [],
  getChainContractAddress: ({ contract }: { contract: string }) => contract,
}))

const COMMITMENT = `0x${'22'.repeat(32)}` as const
const MAX_AGE = 86400n

const readAnswers = (timestamp: bigint, now: bigint) =>
  mockFunction(readContract).mockImplementation(async (_, { functionName }) => {
    if (functionName === 'commitments') return timestamp
    return functionName === 'maxCommitmentAge' ? MAX_AGE : now
  })

describe('getCommitment', () => {
  const read = () => getCommitment({} as ClientWithEns, COMMITMENT)

  it('should return null without a commitment', async () => {
    readAnswers(0n, 1000n)
    expect(await read()).toBeNull()
  })

  it.each([
    ['at its age limit', 1000n + MAX_AGE, false],
    ['past its age limit', 1001n + MAX_AGE, true],
  ])('should tell whether a commitment %s is expired', async (_, now, isExpired) => {
    readAnswers(1000n, now)
    expect(await read()).toEqual({ timestamp: 1000n, isExpired })
  })
})
