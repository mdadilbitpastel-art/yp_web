// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { toast } from 'react-toastify'
import { NO_INTERNET_MESSAGE } from '@/lib/networkError'

const m = vi.hoisted(() => ({ session: true }))
vi.mock('react-toastify', () => ({ toast: { error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ status: 'unauthenticated' }) }))
vi.mock('@/app/hooks/useHasSession', () => ({ useHasSession: () => ({ data: m.session }) }))
vi.mock('@/app/hooks/useUserProfile', () => ({ useUserProfile: () => ({ data: undefined }) }))
vi.mock('@/components/commonUI/ConfirmModal', () => ({ default: () => null }))

import { useAuthGate } from './useAuthGate'

const gateOpen = (r: { current: ReturnType<typeof useAuthGate> }) =>
  (r.current.gateModal as React.ReactElement<{ isOpen: boolean }>).props.isOpen

beforeEach(() => vi.mocked(toast.error).mockClear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('useAuthGate', () => {
  it.each([true, false])('offline (logged in: %s): message, action not run, no login prompt', (session) => {
    m.session = session
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const proceed = vi.fn()
    const { result } = renderHook(() => useAuthGate())
    act(() => result.current.ensureAuthed('save this job', proceed))
    expect(proceed).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(NO_INTERNET_MESSAGE, expect.anything())
    expect(gateOpen(result)).toBe(false)
  })

  it('online: runs when logged in, prompts login when not', () => {
    const proceed = vi.fn()
    m.session = true
    const first = renderHook(() => useAuthGate())
    act(() => first.result.current.ensureAuthed('save this job', proceed))
    expect(proceed).toHaveBeenCalledTimes(1)
    m.session = false
    const second = renderHook(() => useAuthGate())
    act(() => second.result.current.ensureAuthed('save this job', proceed))
    expect(proceed).toHaveBeenCalledTimes(1)
    expect(gateOpen(second.result)).toBe(true)
    expect(toast.error).not.toHaveBeenCalled()
  })
})
