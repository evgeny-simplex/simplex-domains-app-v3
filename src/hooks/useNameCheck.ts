import { QueryFunctionContext, queryOptions } from '@tanstack/react-query'
import { Address } from 'viem'

import { CreateQueryKey } from '@app/types'
import { useQuery } from '@app/utils/query/useQuery'

import { useQueryOptions } from './useQueryOptions'

const ANSWER_TIME_LIMIT = 10_000
const ANSWER_KEPT = 5 * 60_000

type NameCheckAnswer = { unavailable: boolean; walletRefused: boolean }

const clearedAnswer: NameCheckAnswer = { unavailable: false, walletRefused: false }

const isCleared = ({ unavailable, walletRefused }: NameCheckAnswer) =>
  !unavailable && !walletRefused

const clearedUntil = new Map<string, number>()

type NameCheckRequest = { name: string; owner: Address; declaration: number }

const askNamesService = async (
  service: string,
  label: string,
  { owner, declaration }: NameCheckRequest,
): Promise<NameCheckAnswer> => {
  const controller = new AbortController()
  const limit = setTimeout(() => controller.abort(), ANSWER_TIME_LIMIT)
  try {
    const response = await fetch(`${service}/api/name/check`, {
      method: 'POST',
      body: JSON.stringify({ label, wallet: owner, declaration }),
      redirect: 'error',
      signal: controller.signal,
    })
    if (response.status !== 200) throw new Error(`name check status ${response.status}`)
    const { unavailable, walletRefused } = await response.json()
    if (typeof unavailable !== 'boolean' || typeof walletRefused !== 'boolean')
      throw new Error('name check without an answer')
    return { unavailable, walletRefused }
  } finally {
    clearTimeout(limit)
  }
}

export const checkName = async (request: NameCheckRequest) => {
  const service = process.env.NEXT_PUBLIC_NAMES_SERVICE_URL
  if (!service) return clearedAnswer
  const label = request.name.split('.')[0]
  const key = `${label} ${request.owner.toLowerCase()} ${request.declaration}`
  if (Date.now() < (clearedUntil.get(key) ?? 0)) return clearedAnswer
  const answer = await askNamesService(service, label, request)
  if (isCleared(answer)) clearedUntil.set(key, Date.now() + ANSWER_KEPT)
  return answer
}

type NameCheckQueryKey = CreateQueryKey<
  { name: string; owner: Address | undefined; declaration: number | undefined },
  'checkName',
  'independent'
>

const checkNameQueryFn = ({
  queryKey: [{ name, owner, declaration }],
}: QueryFunctionContext<NameCheckQueryKey>) =>
  checkName({ name, owner: owner!, declaration: declaration! })

type NameCheckStatus =
  | 'unasked'
  | 'loading'
  | 'error'
  | 'walletRefused'
  | 'unavailable'
  | 'available'

const getNameCheckStatus = ({
  enabled,
  data,
  isFetching,
  isError,
}: {
  enabled: boolean
  data?: NameCheckAnswer
  isFetching: boolean
  isError: boolean
}): NameCheckStatus => {
  if (!enabled) return 'unasked'
  if (isFetching) return 'loading'
  if (isError) return 'error'
  if (data === undefined) return 'loading'
  if (data.walletRefused) return 'walletRefused'
  return data.unavailable ? 'unavailable' : 'available'
}

export const useNameCheck = ({
  name,
  owner,
  declaration,
  enabled,
}: {
  name: string
  owner?: Address
  declaration?: number
  enabled: boolean
}) => {
  const asked = enabled && !!owner && !!declaration
  const initialOptions = useQueryOptions({
    params: { name, owner, declaration },
    functionName: 'checkName',
    queryDependencyType: 'independent',
    queryFn: checkNameQueryFn,
  })
  const check = useQuery(
    queryOptions({
      queryKey: initialOptions.queryKey,
      queryFn: initialOptions.queryFn,
      enabled: asked,
      retry: false,
      refetchOnWindowFocus: false,
      refetchInterval: ({ state }) => (state.data && !isCleared(state.data) ? ANSWER_KEPT : false),
      gcTime: 0,
    }),
  )
  return {
    status: getNameCheckStatus({ enabled: asked, ...check }),
    retry: () => {
      check.refetch()
    },
  }
}
