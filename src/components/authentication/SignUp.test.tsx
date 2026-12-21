// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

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

afterEach(() => cleanup())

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
