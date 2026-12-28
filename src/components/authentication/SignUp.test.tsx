// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'react-toastify'
import { NO_INTERNET_MESSAGE } from '@/lib/networkError'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/auth',
}))
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import SignupPage from './SignUp'

const FIELDS = ['First Name', 'Last Name', 'Email', 'Password', 'Confirm Password']
const field = (placeholder: string) =>
  screen.getByPlaceholderText(placeholder) as HTMLInputElement
// jsdom normalises #ef4444 to rgb().
const RED = 'rgb(239, 68, 68)'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(toast.error).mockClear()
})

describe('SignUp — red border on invalid fields (Issue 8)', () => {
  it('no field is marked invalid before submit', () => {
    render(<SignupPage />)
    for (const name of FIELDS) {
      expect(field(name).getAttribute('aria-invalid')).toBe('false')
      expect(field(name).style.borderColor).toBe('')
    }
  })

  it('submitting the empty form gives all five fields a red border', () => {
    render(<SignupPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    expect(screen.getByText('First name is required')).toBeTruthy()
    expect(screen.getByText('Please confirm your password')).toBeTruthy()
    for (const name of FIELDS) {
      const input = field(name)
      expect(input.getAttribute('aria-invalid'), name).toBe('true')
      // Inline style: must beat the global `.form-input-custom input` border.
      expect(input.style.borderColor, name).toBe(RED)
      expect(input.style.borderWidth, name).toBe('1px')
    }
  })

  it('red border clears on a field once the user types in it', () => {
    render(<SignupPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
    fireEvent.change(field('First Name'), { target: { name: 'firstName', value: 'Ann' } })

    expect(field('First Name').getAttribute('aria-invalid')).toBe('false')
    expect(field('First Name').style.borderColor).toBe('')
    expect(field('Last Name').style.borderColor).toBe(RED)
  })

  it('confirm password follows its own error, not the password error', () => {
    render(<SignupPage />)
    fireEvent.change(field('Password'), { target: { name: 'password', value: 'Valid#Pass1' } })
    fireEvent.change(field('Confirm Password'), { target: { name: 'confirmPassword', value: 'Valid#Pass1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    expect(field('Password').style.borderColor).toBe('')
    expect(field('Confirm Password').style.borderColor).toBe('')
    expect(field('First Name').style.borderColor).toBe(RED)
  })

  it('mismatched confirm password shows a red border while typing', () => {
    render(<SignupPage />)
    fireEvent.change(field('Password'), { target: { name: 'password', value: 'Valid#Pass1' } })
    fireEvent.change(field('Confirm Password'), { target: { name: 'confirmPassword', value: 'Other' } })

    expect(screen.getByText('Passwords do not match')).toBeTruthy()
    expect(field('Confirm Password').style.borderColor).toBe(RED)
    expect(field('Password').style.borderColor).toBe('')
  })
})

describe('SignUp — offline submit (Issue 3)', () => {
  const VALUES: Record<string, [string, string]> = {
    'First Name': ['firstName', 'Ann'],
    'Last Name': ['lastName', 'Lee'],
    Email: ['email', 'ann.lee@example.com'],
    Password: ['password', 'Valid#Pass1'],
    'Confirm Password': ['confirmPassword', 'Valid#Pass1'],
  }
  const fillForm = () => {
    for (const [placeholder, [name, value]] of Object.entries(VALUES)) {
      fireEvent.change(field(placeholder), { target: { name, value } })
    }
  }
  const expectFormIntact = () => {
    for (const [placeholder, [, value]] of Object.entries(VALUES)) {
      expect(field(placeholder).value, placeholder).toBe(value)
    }
  }

  it('browser offline: shows the no-internet message, sends nothing, keeps the form', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<SignupPage />)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(NO_INTERNET_MESSAGE, expect.anything())
    expect(toast.error).not.toHaveBeenCalledWith('Failed to fetch')
    expectFormIntact()
  })

  it('fetch fails with "Failed to fetch": shows the no-internet message, keeps the form', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    render(<SignupPage />)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NO_INTERNET_MESSAGE, expect.anything()))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expectFormIntact()
    // Button is usable again for a retry once the request has failed.
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Sign up' }) as HTMLButtonElement).disabled).toBe(false),
    )
  })

  it('other errors keep their own message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Something else')))
    render(<SignupPage />)
    fillForm()
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something else'))
    expect(toast.error).not.toHaveBeenCalledWith(NO_INTERNET_MESSAGE, expect.anything())
  })
})

describe('SignUp — mismatch error clears when passwords match (Issue 6)', () => {
  const type = (placeholder: string, name: string, value: string) =>
    fireEvent.change(field(placeholder), { target: { name, value } })
  const mismatchShown = () => screen.queryByText('Passwords do not match') !== null

  it('after submit: fixing Password to match clears the error and red border', () => {
    render(<SignupPage />)
    type('Password', 'password', 'Wrong#Pass1')
    type('Confirm Password', 'confirmPassword', 'Valid#Pass1')
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
    expect(mismatchShown()).toBe(true)

    type('Password', 'password', 'Valid#Pass1')

    expect(mismatchShown()).toBe(false)
    expect(field('Confirm Password').getAttribute('aria-invalid')).toBe('false')
    expect(field('Confirm Password').style.borderColor).toBe('')
  })

  it('after submit: editing Password but still different keeps the error', () => {
    render(<SignupPage />)
    type('Password', 'password', 'Wrong#Pass1')
    type('Confirm Password', 'confirmPassword', 'Valid#Pass1')
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))

    type('Password', 'password', 'Still#Wrong2')

    expect(mismatchShown()).toBe(true)
    expect(field('Confirm Password').style.borderColor).toBe(RED)
  })

  it('while typing (no submit): fixing Password to match clears the error', () => {
    render(<SignupPage />)
    type('Password', 'password', 'Wrong#Pass1')
    type('Confirm Password', 'confirmPassword', 'Valid#Pass1')
    expect(mismatchShown()).toBe(true)

    type('Password', 'password', 'Valid#Pass1')

    expect(mismatchShown()).toBe(false)
    expect(field('Confirm Password').style.borderColor).toBe('')
  })

  it('editing Password does not clear the empty Confirm Password error', () => {
    render(<SignupPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
    type('Password', 'password', 'Valid#Pass1')

    expect(screen.getByText('Please confirm your password')).toBeTruthy()
    expect(field('Confirm Password').style.borderColor).toBe(RED)
  })
})

describe('SignUp — typing a long invalid email stays responsive (Issue 5)', () => {
  it('typing 60 letters without "@" one by one does not freeze', () => {
    render(<SignupPage />)
    let value = ''
    const start = performance.now()
    for (let i = 0; i < 60; i++) {
      value += 'a'
      fireEvent.change(field('Email'), { target: { name: 'email', value } })
    }
    const ms = performance.now() - start

    expect(field('Email').value).toBe('a'.repeat(60))
    expect(screen.getByText('Please enter a valid email address')).toBeTruthy()
    // Old regex: ~2 minutes at 52 letters. Generous bound for slow CI/jsdom.
    expect(ms).toBeLessThan(3000)
  })

  it('submitting a long invalid email shows the error quickly', () => {
    render(<SignupPage />)
    fireEvent.change(field('Email'), { target: { name: 'email', value: 'a'.repeat(500) } })
    const start = performance.now()
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
    expect(performance.now() - start).toBeLessThan(1000)
    expect(screen.getByText('Please enter a valid email address')).toBeTruthy()
  })

  it('a valid email still clears the error', () => {
    render(<SignupPage />)
    fireEvent.change(field('Email'), { target: { name: 'email', value: 'a'.repeat(40) } })
    expect(screen.getByText('Please enter a valid email address')).toBeTruthy()
    fireEvent.change(field('Email'), { target: { name: 'email', value: 'ann.lee@example.com' } })
    expect(screen.queryByText('Please enter a valid email address')).toBeNull()
    expect(field('Email').getAttribute('aria-invalid')).toBe('false')
  })
})
