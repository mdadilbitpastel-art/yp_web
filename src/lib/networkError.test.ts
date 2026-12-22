import { describe, it, expect, vi, afterEach } from 'vitest'
import { isBrowserOffline, isNetworkError, NO_INTERNET_MESSAGE } from './networkError'

afterEach(() => vi.unstubAllGlobals())

describe('networkError', () => {
  it('message matches the card wording', () => {
    expect(NO_INTERNET_MESSAGE).toBe('No internet connection. Please check your connection and try again.')
  })

  it('isBrowserOffline follows navigator.onLine and is safe without navigator', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(isBrowserOffline()).toBe(true)
    vi.stubGlobal('navigator', { onLine: true })
    expect(isBrowserOffline()).toBe(false)
    vi.stubGlobal('navigator', undefined)
    expect(isBrowserOffline()).toBe(false)
  })

  it('recognises the fetch network TypeErrors of Chrome, Firefox and Safari', () => {
    vi.stubGlobal('navigator', { onLine: true })
    for (const msg of [
      'Failed to fetch',
      'NetworkError when attempting to fetch resource.',
      'Load failed',
      'Network request failed',
    ]) {
      expect(isNetworkError(new TypeError(msg)), msg).toBe(true)
    }
  })

  it('does not treat other errors as network errors while online', () => {
    vi.stubGlobal('navigator', { onLine: true })
    expect(isNetworkError(new Error('Failed to fetch'))).toBe(false) // not a TypeError
    expect(isNetworkError(new TypeError('x is not a function'))).toBe(false)
    expect(isNetworkError(null)).toBe(false)
    expect(isNetworkError('Failed to fetch')).toBe(false)
  })

  it('any error counts as a network error while the browser is offline', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(isNetworkError(new Error('anything'))).toBe(true)
  })
})
