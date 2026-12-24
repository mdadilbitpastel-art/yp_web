// @vitest-environment jsdom
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { toast } from 'react-toastify'
import { PROFILE_SAVED_MESSAGE, queueProfileSavedToast } from '@/lib/profileSavedToast'

vi.mock('react-toastify', () => ({ toast: { success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}) }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))
vi.mock('@/app/hooks/useUserProfile', () => ({ useUserProfile: () => ({}) }))
vi.mock('@/components/home/FeedLayout', () => ({ default: () => null }))

import Home from './page'

const shown = () => vi.mocked(toast.success).mock.calls.map(([message]) => message)
const open = () => {
  // StrictMode runs effects twice, as `next dev` does.
  render(<StrictMode><Home /></StrictMode>)
  cleanup()
}

beforeEach(() => {
  window.sessionStorage.clear()
  vi.mocked(toast.success).mockClear()
})
afterEach(cleanup)

it('confirms the saved profile once, and not when /home is opened again', () => {
  queueProfileSavedToast()
  open()
  open()
  expect(shown()).toEqual([PROFILE_SAVED_MESSAGE])
})

it('shows no message on an ordinary visit', () => {
  open()
  expect(shown()).toEqual([])
})
