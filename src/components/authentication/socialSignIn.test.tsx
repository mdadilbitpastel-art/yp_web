// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'react-toastify'
import { NO_INTERNET_MESSAGE } from '@/lib/networkError'

const m = vi.hoisted(() => ({ signIn: vi.fn() }))
vi.mock('react-toastify', () => ({ toast: { error: vi.fn() } }))
vi.mock('next-auth/react', () => ({ signIn: m.signIn }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))

import SignInApple from './sign-in-apple'
import SignInGoogle from './sign-in-google'
import SignInLinkedin from './sign-in-linkedin'

const BUTTONS = [
  ['Apple', SignInApple],
  ['Google', SignInGoogle],
  ['LinkedIn', SignInLinkedin],
] as const

const button = () => screen.getByRole('button') as HTMLButtonElement

beforeEach(() => {
  m.signIn.mockReset()
  vi.mocked(toast.error).mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe.each(BUTTONS)('%s sign-in without internet', (_name, Button) => {
  it('offline: message, sign-in not started, button still usable', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<Button />)
    fireEvent.click(button())
    expect(m.signIn).not.toHaveBeenCalled()
    expect(vi.mocked(toast.error).mock.calls).toEqual([[NO_INTERNET_MESSAGE, expect.anything()]])
    expect(button().disabled).toBe(false)
  })

  it('connection drops during sign-in: same message, button usable again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.signIn.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<Button />)
    fireEvent.click(button())
    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([[NO_INTERNET_MESSAGE, expect.anything()]]),
    )
    await waitFor(() => expect(button().disabled).toBe(false))
  })
})
