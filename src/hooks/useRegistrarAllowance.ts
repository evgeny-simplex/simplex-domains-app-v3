import { Address, parseAbi } from 'viem'
import { useChainId, useReadContract } from 'wagmi'

import { getSnrcAddresses, getSponsorAddress } from '@app/constants/chains'
import { AllowanceAmount, sponsorAbi } from '@app/utils/snrcSponsor'
import { ONE_YEAR } from '@app/utils/time'

import { useAccountSafely } from './account/useAccountSafely'

const resolutionPriceUsdAbi = parseAbi([
  'function resolutionPriceUSD(string label, uint256 duration) view returns ((uint256 base, uint256 premium))',
])

export type AllowanceStatus = 'loading' | 'error' | 'none' | 'allowance'

const getAllowanceStatus = ({
  enabled,
  data,
  isError,
}: {
  enabled: boolean
  data?: bigint
  isError: boolean
}): AllowanceStatus => {
  if (!enabled) return 'none'
  if (data !== undefined) return data > 0n ? 'allowance' : 'none'
  return isError ? 'error' : 'loading'
}

const coversPrice = (allowance?: bigint, price?: { base: bigint; premium: bigint }) => {
  if (allowance === undefined) return undefined
  if (allowance === 0n) return false
  if (!price) return undefined
  return price.base + price.premium <= allowance
}

export const useAccountAllowance = () => {
  const chainId = useChainId()
  const { address } = useAccountSafely()
  const sponsor = getSponsorAddress(chainId)
  const enabled = !!sponsor && !!address

  const read = {
    address: sponsor,
    abi: sponsorAbi,
    args: address ? ([address] as const) : undefined,
    query: { enabled },
  }
  const credits = useReadContract({ ...read, functionName: 'registrarCredits' })
  const usd = useReadContract({ ...read, functionName: 'registrarAllowance' })
  const allowance: AllowanceAmount | undefined =
    credits.data !== undefined
      ? { unit: 'credits', amount: credits.data }
      : usd.data !== undefined
        ? { unit: 'usd', amount: usd.data }
        : undefined

  return {
    allowance,
    isError: credits.isError && usd.isError,
    refetch: () => Promise.all([credits.refetch(), usd.refetch()]),
    enabled,
  }
}

export const useRegistrarAllowance = ({ name, seconds }: { name: string; seconds: number }) => {
  const chainId = useChainId()
  const { ETHRegistrarController } = getSnrcAddresses(chainId)
  const { allowance, isError, refetch, enabled } = useAccountAllowance()

  const priceUSD = useReadContract({
    address: ETHRegistrarController as Address | undefined,
    abi: resolutionPriceUsdAbi,
    functionName: 'resolutionPriceUSD',
    args: [name.split('.')[0], BigInt(seconds)],
    query: { enabled },
  })
  const price =
    allowance &&
    (allowance.unit === 'credits'
      ? { base: BigInt(seconds) / BigInt(ONE_YEAR), premium: 0n }
      : priceUSD.data)

  return {
    status: getAllowanceStatus({ enabled, data: allowance?.amount, isError }),
    allowance,
    price,
    covers: coversPrice(allowance?.amount, price),
    refetch,
  }
}
