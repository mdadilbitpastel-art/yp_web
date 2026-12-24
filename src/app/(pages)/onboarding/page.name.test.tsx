// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { saveOnboardingAbout } from '@/lib/onboardingDraft'
import { releaseOnboardingTab } from '@/lib/onboardingTabGuard'

const state = vi.hoisted(() => ({
  profile: { isLoading: false } as { isLoading: boolean; data?: unknown },
  session: null as unknown,
}))

vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => {
  const router = { replace: vi.fn(), push: vi.fn() }
  return { useRouter: () => router, redirect: vi.fn() }
})
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: state.session }) }))
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }))
vi.mock('@/app/hooks/useUserProfile', () => ({ useUserProfile: () => state.profile }))
vi.mock('@/app/hooks/useHasSession', () => ({ useHasSession: () => ({ data: true }) }))
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ resolvedTheme: 'dark' }) }))
vi.mock('@/services/options.services', () => ({
  fetchLocations: vi.fn(),
  fetchInstitutions: vi.fn(),
  fetchSkills: vi.fn(),
}))
vi.mock('@/services/profile.services', () => ({
  createProfile: vi.fn(),
  checkPhoneAvailability: vi.fn(),
}))

import Onboarding from './page'

const MARY = { full_name: 'Mary Jane Smith', email: 'mary@example.com' }
const SEPARATE = { first_name: 'Mary Jane', last_name: 'Smith' }

const stubCookieUser = (user: object | null) =>
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, user })))
const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)
const expectNames = (first: string, last: string) =>
  waitFor(() => {
    expect(input('firstName')?.value).toBe(first)
    expect(input('lastName')?.value).toBe(last)
  })

beforeEach(() => {
  window.sessionStorage.clear()
  releaseOnboardingTab()
  state.profile = { isLoading: false }
  state.session = null
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows a two-word first name whole, from the sign-up cookie', async () => {
  stubCookieUser({ ...MARY, ...SEPARATE })
  render(<Onboarding />)
  await expectNames('Mary Jane', 'Smith')
})

it('uses the profile names when the cookie only has the full name and arrives first', async () => {
  stubCookieUser(MARY)
  state.profile = { isLoading: true }
  const { rerender } = render(<Onboarding />)
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve, 20))

  state.profile = { isLoading: false, data: { data: SEPARATE } }
  rerender(<Onboarding />)
  await expectNames('Mary Jane', 'Smith')
})

it('uses the profile names over a social display name', async () => {
  stubCookieUser(null)
  state.session = { user: { name: 'Mary Jane Smith', email: MARY.email } }
  state.profile = { isLoading: false, data: { data: SEPARATE } }
  render(<Onboarding />)
  await expectNames('Mary Jane', 'Smith')
})

it('still fills the names from the full name when nothing else is known', async () => {
  stubCookieUser({ full_name: 'Ann Lee', email: 'ann@example.com' })
  render(<Onboarding />)
  await expectNames('Ann', 'Lee')
})

it('keeps the names saved in the draft', async () => {
  saveOnboardingAbout({
    firstName: 'Maria', lastName: 'Jones', email: MARY.email,
    phone: '', location: 'London', dob: '', gender: 'Female',
  })
  stubCookieUser({ ...MARY, ...SEPARATE })
  render(<Onboarding />)
  fireEvent.click((await screen.findAllByRole('button', { name: /back/i }))[0])
  await expectNames('Maria', 'Jones')
})
