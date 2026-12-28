import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'react-toastify'
import { NO_INTERNET_MESSAGE } from './networkError'
import { blockIfOffline, notifyIfNetworkError, showRequestError } from './offlineToast'

vi.mock('react-toastify', () => ({ toast: { error: vi.fn() } }))

const online = (onLine: boolean) => vi.stubGlobal('navigator', { onLine })
const OFFLINE_CALL = [NO_INTERNET_MESSAGE, { toastId: 'no-internet' }]
const calls = () => vi.mocked(toast.error).mock.calls

beforeEach(() => vi.mocked(toast.error).mockClear())
afterEach(() => vi.unstubAllGlobals())

describe('offlineToast', () => {
  it('blockIfOffline stops and notifies only when offline', () => {
    online(true)
    expect(blockIfOffline()).toBe(false)
    expect(calls()).toEqual([])
    online(false)
    expect(blockIfOffline()).toBe(true)
    expect(calls()).toEqual([OFFLINE_CALL])
  })

  it('showRequestError replaces any failure text while offline, with or without an error', () => {
    online(false)
    showRequestError(new Error('Update failed'), 'Update failed')
    showRequestError(null, 'Network error')
    expect(calls()).toEqual([OFFLINE_CALL, OFFLINE_CALL])
  })

  it('showRequestError recognises a dropped connection while the browser says online', () => {
    online(true)
    showRequestError(new TypeError('Failed to fetch'), 'Failed to save job')
    expect(calls()).toEqual([OFFLINE_CALL])
  })

  it('showRequestError keeps the real message for other failures', () => {
    online(true)
    showRequestError(new Error('Sold out'), 'Sold out')
    showRequestError(null, 'Wrong password')
    expect(calls()).toEqual([['Sold out'], ['Wrong password']])
    expect(notifyIfNetworkError(new Error('Sold out'))).toBe(false)
  })
})
