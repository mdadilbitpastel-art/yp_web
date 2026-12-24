// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readOnboardingDraft, saveOnboardingAbout } from '@/lib/onboardingDraft'
import { releaseOnboardingTab } from '@/lib/onboardingTabGuard'

vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  redirect: vi.fn(),
}))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }))
vi.mock('@/app/hooks/useUserProfile', () => ({ useUserProfile: () => ({ isLoading: false }) }))
vi.mock('@/app/hooks/useHasSession', () => ({ useHasSession: () => ({ data: true }) }))
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ resolvedTheme: 'dark' }) }))
vi.mock('@/services/options.services', () => ({
  fetchLocations: vi.fn(),
  fetchInstitutions: vi.fn(),
  fetchSkills: vi.fn(),
}))
vi.mock('@/services/profile.services', () => ({
  createProfile: vi.fn(),
  checkPhoneAvailability: vi.fn(async () => ({ available: true })),
}))
// Its IP lookup and number parsing are not what is tested here.
vi.mock('@/components/commonUI/PhoneInputWithIP', () => ({
  default: () => null,
  isCallingCodeOnly: () => false,
}))

import Onboarding from './page'

beforeAll(() => {
  // Used by the popover, missing in jsdom.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

beforeEach(() => {
  window.sessionStorage.clear()
  releaseOnboardingTab() // each test is a fresh tab
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Opens the About step, with a DOB restored from the saved draft if given. */
const openAbout = async (dob = '') => {
  saveOnboardingAbout({
    firstName: 'Ann', lastName: 'Lee', email: 'ann@example.com',
    phone: '', location: 'London', dob, gender: 'Female',
  })
  render(<Onboarding />)
  // A saved About step reopens on Education; go back to About.
  const [back] = await screen.findAllByRole('button', { name: /back/i })
  fireEvent.click(back)
  return screen.findByRole('button', { name: dob ? /^\d{2}-\d{2}-\d{4}$/ : 'DOB' })
}

const shownMonth = () => {
  const [month, year] = within(screen.getByRole('dialog')).getAllByRole<HTMLSelectElement>('combobox')
  return { month, year, value: `${year.value}-${Number(month.value) + 1}` }
}
const day = (date: Date) =>
  document.querySelector<HTMLElement>(`[data-day="${date.toLocaleDateString()}"]`)!

it.each(['{Enter}', ' '])('opens from the keyboard with Tab then "%s"', async (key) => {
  const user = userEvent.setup()
  const field = await openAbout('2005-06-15')
  for (let i = 0; i < 30 && document.activeElement !== field; i++) await user.tab()
  expect(document.activeElement).toBe(field)
  await user.keyboard(key)
  expect(await screen.findByRole('dialog')).toBeTruthy()
  await waitFor(() => expect(document.activeElement).toBe(day(new Date(2005, 5, 15))))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('opens on the month of the displayed DOB, also after browsing another year', async () => {
  const user = userEvent.setup()
  const field = await openAbout('2005-06-15')
  await user.click(field)
  expect(shownMonth().value).toBe('2005-6')

  // Changing the year only browses: the DOB changes when a day is picked.
  await user.selectOptions(shownMonth().year, '2001')
  expect(shownMonth().value).toBe('2001-6')
  expect(field.textContent).toBe('15-06-2005')
  await user.keyboard('{Escape}')
  await user.click(field)
  expect(shownMonth().value).toBe('2005-6')

  await user.selectOptions(shownMonth().year, '2001')
  await user.click(day(new Date(2001, 5, 20)))
  expect(field.textContent).toBe('20-06-2001')
  expect(day(new Date(2001, 5, 20)).dataset.selectedSingle).toBe('true')
})

it('clears the DOB, and the cleared value is what gets saved', async () => {
  const user = userEvent.setup()
  await openAbout('2005-06-15')
  await user.click(screen.getByRole('button', { name: 'Clear date' }))
  expect(screen.getByRole('button', { name: 'DOB' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Clear date' })).toBeNull()

  await user.click(screen.getByRole('button', { name: /save & continue/i }))
  await waitFor(() => expect(readOnboardingDraft()?.about?.dob).toBe(''))
})

it('saves the picked day as a local date', async () => {
  const user = userEvent.setup()
  await openAbout('2005-06-15')
  await user.click(screen.getByRole('button', { name: '15-06-2005' }))
  await user.click(day(new Date(2005, 5, 1)))
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: /save & continue/i }))
  await waitFor(() => expect(readOnboardingDraft()?.about?.dob).toBe('2005-06-01'))
})

it('does not offer days that make the user younger than 14', async () => {
  const user = userEvent.setup()
  await user.click(await openAbout())
  const now = new Date()
  const youngest = new Date(now.getFullYear() - 14, now.getMonth(), now.getDate())
  expect(shownMonth().value).toBe(`${youngest.getFullYear()}-${youngest.getMonth() + 1}`)
  expect(day(youngest)).toHaveProperty('disabled', false)
  const tooYoung = day(new Date(youngest.getFullYear(), youngest.getMonth(), youngest.getDate() + 1))
  if (tooYoung) expect(tooYoung).toHaveProperty('disabled', true)
})

it('Enter on the calendar month/year does not save the step', async () => {
  const user = userEvent.setup()
  await user.click(await openAbout('2005-06-15'))
  fireEvent.keyDown(shownMonth().year, { key: 'Enter' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(screen.getByText('15-06-2005')).toBeTruthy()
})
