// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'react-toastify'
import {
  PROFILE_SAVED_KEY,
  PROFILE_SAVED_MESSAGE,
  queueProfileSavedToast,
  showQueuedProfileSavedToast,
} from './profileSavedToast'

vi.mock('react-toastify', () => ({ toast: { success: vi.fn() } }))

const shown = () => vi.mocked(toast.success).mock.calls.map(([message]) => message)

beforeEach(() => {
  window.sessionStorage.clear()
  vi.mocked(toast.success).mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('profileSavedToast', () => {
  it('shows the queued message once', () => {
    queueProfileSavedToast()
    expect(shown()).toEqual([])
    showQueuedProfileSavedToast()
    showQueuedProfileSavedToast()
    expect(shown()).toEqual([PROFILE_SAVED_MESSAGE])
  })

  it('shows nothing on an ordinary visit', () => {
    showQueuedProfileSavedToast()
    expect(shown()).toEqual([])
  })

  it('drops an old or unreadable note', () => {
    vi.useFakeTimers()
    queueProfileSavedToast()
    vi.advanceTimersByTime(2 * 60 * 1000 + 1)
    showQueuedProfileSavedToast()
    window.sessionStorage.setItem(PROFILE_SAVED_KEY, 'nonsense')
    showQueuedProfileSavedToast()
    expect(shown()).toEqual([])
    expect(window.sessionStorage.getItem(PROFILE_SAVED_KEY)).toBeNull()
  })

  it('never throws when storage is blocked', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(queueProfileSavedToast).not.toThrow()
    expect(showQueuedProfileSavedToast).not.toThrow()
    expect(shown()).toEqual([])
  })
})
