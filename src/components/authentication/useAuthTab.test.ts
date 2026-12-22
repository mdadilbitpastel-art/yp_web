// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

// Mutable stand-in for the URL seen by `useSearchParams`.
let currentSearch = ''
const replace = vi.fn()

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(currentSearch),
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/auth',
}))

import { authTabFromParams, useAuthTab } from './useAuthTab'

const params = (s: string) => new URLSearchParams(s)

describe('authTabFromParams', () => {
  it('reads tab=login as login', () => {
    expect(authTabFromParams(params('tab=login'))).toBe('login')
  })
  it('defaults to signup (missing, signup, unknown)', () => {
    expect(authTabFromParams(params(''))).toBe('signup')
    expect(authTabFromParams(params('tab=signup'))).toBe('signup')
    expect(authTabFromParams(params('tab=xyz'))).toBe('signup')
  })
  it('falls back to the legacy mode param', () => {
    expect(authTabFromParams(params('mode=login'))).toBe('login')
  })
  it('prefers tab over mode', () => {
    expect(authTabFromParams(params('tab=signup&mode=login'))).toBe('signup')
  })
})

describe('useAuthTab', () => {
  beforeEach(() => {
    currentSearch = ''
    replace.mockClear()
  })

  it('starts on the tab named in the URL', () => {
    currentSearch = 'tab=login'
    const { result } = renderHook(() => useAuthTab())
    expect(result.current[0]).toBe('login')
  })

  it('switches to Log in when the URL changes from tab=signup to tab=login without remount (Issue 7)', () => {
    currentSearch = 'tab=signup'
    const { result, rerender } = renderHook(() => useAuthTab())
    expect(result.current[0]).toBe('signup')

    // Header "Log in" → router.push('/auth?tab=login'): same page, new params.
    currentSearch = 'callbackUrl=%2Fhome&tab=login'
    rerender()
    expect(result.current[0]).toBe('login')

    // And back again (e.g. header "Sign up").
    currentSearch = 'callbackUrl=%2Fhome&tab=signup'
    rerender()
    expect(result.current[0]).toBe('signup')
  })

  it('tab button switches immediately and writes the tab to the URL, keeping other params', () => {
    currentSearch = 'callbackUrl=%2Fjobs&tab=login'
    const { result } = renderHook(() => useAuthTab())

    act(() => result.current[1]('signup'))

    expect(result.current[0]).toBe('signup')
    expect(replace).toHaveBeenCalledTimes(1)
    const [url, opts] = replace.mock.calls[0]
    expect(url.startsWith('/auth?')).toBe(true)
    const q = new URLSearchParams(url.slice('/auth?'.length))
    expect(q.get('tab')).toBe('signup')
    expect(q.get('callbackUrl')).toBe('/jobs')
    expect(opts).toEqual({ scroll: false })
  })

  it('after a manual switch to Sign up, a header Log in (URL → tab=login) switches back', () => {
    currentSearch = 'tab=login'
    const { result, rerender } = renderHook(() => useAuthTab())

    act(() => result.current[1]('signup'))
    // Simulate the router applying the replace.
    currentSearch = replace.mock.calls[0][0].split('?')[1]
    rerender()
    expect(result.current[0]).toBe('signup')

    currentSearch = 'tab=login'
    rerender()
    expect(result.current[0]).toBe('login')
  })

  it('does not touch the URL when the clicked tab already matches it', () => {
    currentSearch = 'tab=signup'
    const { result } = renderHook(() => useAuthTab())
    act(() => result.current[1]('signup'))
    expect(replace).not.toHaveBeenCalled()
    expect(result.current[0]).toBe('signup')
  })

  it('drops the legacy mode param when writing tab', () => {
    currentSearch = 'mode=login'
    const { result } = renderHook(() => useAuthTab())
    expect(result.current[0]).toBe('login')
    act(() => result.current[1]('signup'))
    const q = new URLSearchParams(replace.mock.calls[0][0].split('?')[1])
    expect(q.get('mode')).toBeNull()
    expect(q.get('tab')).toBe('signup')
  })
})
