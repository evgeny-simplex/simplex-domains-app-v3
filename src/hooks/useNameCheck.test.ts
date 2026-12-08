import { act, renderHook, waitFor } from '@app/test-utils'

import { onlineManager } from '@tanstack/react-query'
import { Address } from 'viem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useQuery } from '@app/utils/query/useQuery'

import { checkName, useNameCheck } from './useNameCheck'

vi.mock('@app/utils/query/useQuery', async (importOriginal) => {
  const original = await importOriginal<{ useQuery: typeof useQuery }>()
  return { ...original, useQuery: vi.fn(original.useQuery) }
})

const SERVICE = 'https://service.test'
const FIVE_MINUTES = 5 * 60_000
const OWNER: Address = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'
const OTHER_OWNER: Address = '0x1111111111111111111111111111111111111111'

const mockFetch = vi.fn()
const answer = (body: unknown, status = 200) =>
  mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
const answered = (unavailable: boolean, walletRefused = false) =>
  answer({ unavailable, walletRefused })
const check = (name: string, owner: Address = OWNER, declaration = 1) =>
  checkName({ name, owner, declaration })

let nameCount = 0
const newName = () => {
  nameCount += 1
  return `name${nameCount}.simplex`
}

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
  vi.stubEnv('NEXT_PUBLIC_NAMES_SERVICE_URL', SERVICE)
})

afterEach(() => {
  onlineManager.setOnline(true)
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('checkName', () => {
  it('should ask about the label, the owner and the declaration, without a preflight', async () => {
    answered(true)
    expect(await check('alicebakery.simplex', OWNER, 2)).toEqual({
      unavailable: true,
      walletRefused: false,
    })
    expect(mockFetch).toHaveBeenCalledOnce()
    const [url, request] = mockFetch.mock.calls[0]
    expect(url).toBe(`${SERVICE}/api/name/check`)
    expect(request).toMatchObject({
      method: 'POST',
      body: `{"label":"alicebakery","wallet":"${OWNER}","declaration":2}`,
      redirect: 'error',
    })
    expect(request.headers).toBeUndefined()
  })

  it('should end a request without an answer after 10 seconds', async () => {
    vi.useFakeTimers()
    mockFetch.mockImplementationOnce(
      (_, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const ended = vi.fn()
    check(newName()).catch(ended)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(ended).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(ended).toHaveBeenCalledOnce()
  })

  it.each([
    ['an unavailable name', true, false],
    ['a refused owner', false, true],
  ])('should ask about %s each time', async (_, unavailable, walletRefused) => {
    const name = newName()
    answered(unavailable, walletRefused)
    expect(await check(name)).toEqual({ unavailable, walletRefused })
    answered(false)
    expect(await check(name)).toEqual({ unavailable: false, walletRefused: false })
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('should keep the answer that a name is available to an owner for 5 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const name = newName()
    answered(false)
    expect((await check(name)).unavailable).toBe(false)
    vi.setSystemTime(Date.now() + FIVE_MINUTES - 1)
    expect((await check(name, OWNER.toLowerCase() as Address)).unavailable).toBe(false)
    expect(mockFetch).toHaveBeenCalledOnce()
    answered(false, true)
    expect((await check(name, OTHER_OWNER)).walletRefused).toBe(true)
    answered(false)
    expect((await check(name, OWNER, 2)).unavailable).toBe(false)
    expect(mockFetch).toHaveBeenCalledTimes(3)
    vi.setSystemTime(Date.now() + 1)
    answered(true)
    expect((await check(name)).unavailable).toBe(true)
    expect(mockFetch).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['a status other than 200', () => answer({ unavailable: false, walletRefused: false }, 429)],
    ['an answer without walletRefused', () => answer({ unavailable: false })],
    ['an answer without unavailable', () => answer({ walletRefused: false })],
    ['an answer without a Boolean', () => answer({ unavailable: 'no', walletRefused: false })],
    ['an answer that is not an object', () => answer(null)],
    [
      'an answer that is not JSON',
      () => mockFetch.mockResolvedValueOnce(new Response('<html></html>')),
    ],
    ['a failed request', () => mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
  ])('should have no answer from %s, and ask again', async (_, setAnswer) => {
    const name = newName()
    setAnswer()
    await expect(check(name)).rejects.toThrow()
    answered(false)
    expect((await check(name)).unavailable).toBe(false)
  })

  it('should make no request in a build without the service', async () => {
    vi.stubEnv('NEXT_PUBLIC_NAMES_SERVICE_URL', '')
    expect(await check(newName())).toEqual({ unavailable: false, walletRefused: false })
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

type Props = { enabled: boolean; owner?: Address; declaration?: number }

const renderCheck = (name: string, initialProps: Props) =>
  renderHook(
    ({ enabled, owner, declaration }: Props) => useNameCheck({ name, owner, declaration, enabled }),
    { initialProps },
  )

describe('useNameCheck', () => {
  it.each([
    [{ unavailable: true, walletRefused: false }, 'unavailable'],
    [{ unavailable: false, walletRefused: true }, 'walletRefused'],
    [{ unavailable: true, walletRefused: true }, 'walletRefused'],
    [{ unavailable: false, walletRefused: false }, 'available'],
  ] as const)('should wait for the answer %o, then say %s', async (body, status) => {
    answer(body)
    const { result } = renderCheck(newName(), { enabled: true, owner: OWNER, declaration: 1 })
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe(status))
  })

  it('should ask once without an answer, and again on retry', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { result } = renderCheck(newName(), { enabled: true, owner: OWNER, declaration: 1 })
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(mockFetch).toHaveBeenCalledOnce()
    answered(false)
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.status).toBe('available'))
  })

  it('should make no request until it is enabled, with an owner and a declaration', async () => {
    const { result, rerender } = renderCheck(newName(), {
      enabled: false,
      owner: OWNER,
      declaration: 1,
    })
    expect(result.current.status).toBe('unasked')
    rerender({ enabled: true, owner: undefined, declaration: 1 })
    expect(result.current.status).toBe('unasked')
    rerender({ enabled: true, owner: OWNER, declaration: undefined })
    expect(result.current.status).toBe('unasked')
    expect(mockFetch).not.toHaveBeenCalled()
    answered(false)
    rerender({ enabled: true, owner: OWNER, declaration: 1 })
    await waitFor(() => expect(result.current.status).toBe('available'))
    expect(mockFetch).toHaveBeenCalledOnce()
  })

  it('should ask again for another owner', async () => {
    answered(false)
    const { result, rerender } = renderCheck(newName(), {
      enabled: true,
      owner: OWNER,
      declaration: 1,
    })
    await waitFor(() => expect(result.current.status).toBe('available'))
    answered(false, true)
    rerender({ enabled: true, owner: OTHER_OWNER, declaration: 1 })
    await waitFor(() => expect(result.current.status).toBe('walletRefused'))
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('should wait without an answer while its request is paused', () => {
    onlineManager.setOnline(false)
    const { result } = renderCheck(newName(), { enabled: true, owner: OWNER, declaration: 1 })
    expect(result.current.status).toBe('loading')
  })

  it('should ask neither again by itself nor on focus, and keep no answer in the cache', () => {
    answered(false)
    renderCheck(newName(), { enabled: true, owner: OWNER, declaration: 1 })
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ retry: false, refetchOnWindowFocus: false, gcTime: 0 }),
    )
  })

  it('should ask again every 5 minutes while the name is unavailable', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    answered(true)
    const { result } = renderCheck(newName(), { enabled: true, owner: OWNER, declaration: 1 })
    await waitFor(() => expect(result.current.status).toBe('unavailable'))
    answered(false)
    const pass = (time: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(time)
      })
    await pass(FIVE_MINUTES)
    await waitFor(() => expect(result.current.status).toBe('available'))
    await pass(2 * FIVE_MINUTES)
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })
})
