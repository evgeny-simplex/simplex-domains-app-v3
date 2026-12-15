import { mockFunction, renderHook } from '@app/test-utils'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useChainId, useReadContracts } from 'wagmi'

import { useControllerLimits } from './useControllerLimits'

vi.mock('wagmi')
vi.mock('@app/constants/chains', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSnrcAddresses: () => ({ ETHRegistrarController: CONTROLLER }),
}))

const CONTROLLER = '0x5555555555555555555555555555555555555555'
const ORACLE = '0x6666666666666666666666666666666666666666'

const mockUseChainId = mockFunction(useChainId)
const mockUseReadContracts = mockFunction(useReadContracts)

describe('useControllerLimits', () => {
  beforeEach(() => {
    mockUseChainId.mockReturnValue(1)
  })

  it.each([true, false])('reads the direct registration switch from the controller: %s', (open) => {
    mockUseReadContracts.mockReturnValue({
      data: [6, false, ORACLE, '.simplex', ORACLE, open].map((result) => ({
        status: 'success',
        result,
      })),
    } as never)
    const { result } = renderHook(() => useControllerLimits())
    const { contracts } = mockUseReadContracts.mock.lastCall![0] as {
      contracts: { address: string; functionName: string }[]
    }
    expect(contracts[5]).toMatchObject({
      address: CONTROLLER,
      functionName: 'directRegistrationOpen',
    })
    expect(result.current.publicSalesOpen).toBe(open)
  })

  it('leaves the switch unknown while its read fails', () => {
    mockUseReadContracts.mockReturnValue({
      data: [
        ...[6, false, ORACLE, '.simplex', ORACLE].map((result) => ({ status: 'success', result })),
        { status: 'failure', error: new Error('reverted') },
      ],
    } as never)
    const { result } = renderHook(() => useControllerLimits())
    expect(result.current.publicSalesOpen).toBeUndefined()
  })
})
