import { Hex } from 'viem'
import { readContract } from 'viem/actions'

import {
  ethRegistrarControllerCommitmentsSnippet,
  getChainContractAddress,
} from '@ensdomains/ensjs/contracts'

import { ClientWithEns } from '@app/types'

const maxCommitmentAgeSnippet = [
  {
    inputs: [],
    name: 'maxCommitmentAge',
    outputs: [
      {
        internalType: 'uint256',
        name: '',
        type: 'uint256',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const

const getCurrentBlockTimestampSnippet = [
  {
    inputs: [],
    name: 'getCurrentBlockTimestamp',
    outputs: [
      {
        internalType: 'uint256',
        name: 'timestamp',
        type: 'uint256',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const

export const getCommitment = async (client: ClientWithEns, commitment: Hex) => {
  const ethRegistrarControllerAddress = getChainContractAddress({
    client,
    contract: 'ensEthRegistrarController',
  })
  const multicall3Address = getChainContractAddress({
    client,
    contract: 'multicall3',
  })

  const [timestamp, maxCommitmentAge, blockTimestamp] = await Promise.all([
    readContract(client, {
      abi: ethRegistrarControllerCommitmentsSnippet,
      address: ethRegistrarControllerAddress,
      functionName: 'commitments',
      args: [commitment],
    }),
    readContract(client, {
      abi: maxCommitmentAgeSnippet,
      address: ethRegistrarControllerAddress,
      functionName: 'maxCommitmentAge',
    }),
    readContract(client, {
      abi: getCurrentBlockTimestampSnippet,
      address: multicall3Address,
      functionName: 'getCurrentBlockTimestamp',
    }),
  ])
  if (!timestamp) return null
  return { timestamp, isExpired: blockTimestamp - timestamp > maxCommitmentAge }
}
