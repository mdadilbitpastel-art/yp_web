// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readOnboardingDraft, saveOnboardingAbout, saveOnboardingEducation } from '@/lib/onboardingDraft'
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
  checkPhoneAvailability: vi.fn(async () => ({ data: { available: true } })),
}))
import { checkPhoneAvailability } from '@/services/profile.services'
import Onboarding from './page'

// The real phone field lists every country, which makes role queries slow.
vi.setConfig({ testTimeout: 20_000 })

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
  vi.mocked(checkPhoneAvailability).mockClear()
})

const seed = (withEducation: boolean, phone = '') => {
  saveOnboardingAbout({
    firstName: 'Ann', lastName: 'Lee', email: 'ann@example.com',
    phone, location: 'London', dob: '2005-06-15', gender: 'Female',
  })
  if (withEducation) {
    saveOnboardingEducation({
      careerStatus: 'At university', currentSituation: '', institution: 'Test University',
      fieldOfStudy: 'Computer Science', customFieldOfStudy: '', startYear: '2022',
      endYear: '2025', additionalSkills: ['React'],
    })
  }
}

/** The step before the last saved one: complete, so Enter used to leave it. */
const openSavedStep = async (user: ReturnType<typeof userEvent.setup>) => {
  render(<Onboarding />)
  await user.click((await screen.findAllByRole('button', { name: /back/i }))[0])
}

const reload = () => {
  cleanup()
  render(<Onboarding />)
}

const location = () => screen.findByPlaceholderText<HTMLInputElement>('Location*')
/** 15 June 2005 -> 20 June 2005, in the calendar. */
const changeDob = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: '15-06-2005' }))
  const picked = new Date(2005, 5, 20).toLocaleDateString()
  await user.click(document.querySelector(`[data-day="${picked}"]`)!)
  await user.keyboard('{Escape}')
}
// Long enough for a wrongly triggered (async) step change to show.
const settle = () => new Promise((r) => setTimeout(r, 50))

it('Enter in the Location search adds it, stays on About and keeps a changed DOB after reload', async () => {
  const user = userEvent.setup()
  seed(false)
  await openSavedStep(user)

  await changeDob(user)

  await user.click(await location())
  await user.type(screen.getByPlaceholderText('Search Locations...'), 'Bristol{Enter}')
  await settle()
  expect((await location()).value).toBe('Bristol')

  reload()
  expect((await location()).value).toBe('Bristol')
  expect(screen.getByRole('button', { name: '20-06-2005' })).toBeTruthy()
  expect(screen.getByDisplayValue('Ann')).toBeTruthy()

  // Completing the step moves on, and a reload then opens the next step.
  await user.click(screen.getByRole('button', { name: /save & continue/i }))
  await waitFor(() => expect(screen.queryByPlaceholderText('Location*')).toBeNull())
  expect(readOnboardingDraft()?.about).toMatchObject({ dob: '2005-06-20', location: 'Bristol' })
  reload()
  await screen.findAllByRole('button', { name: /back/i })
  expect(screen.queryByPlaceholderText('Location*')).toBeNull()
})

it('Enter in the Skills search adds it, stays on Education and keeps the step after reload', async () => {
  const user = userEvent.setup()
  seed(true)
  await openSavedStep(user)

  await user.click(await screen.findByTitle('React'))
  await user.type(screen.getByPlaceholderText('Search top skills...'), 'GraphQL{Enter}Rust{Enter}')
  await settle()
  expect(screen.getByText('3 skill(s) selected')).toBeTruthy()

  reload()
  expect(await screen.findByText('3 skill(s) selected')).toBeTruthy()
  expect(screen.getByTitle('GraphQL')).toBeTruthy()
  expect(screen.getByDisplayValue('Test University')).toBeTruthy()
})

it('Enter in a normal field moves on once and saves what the form holds now', async () => {
  const user = userEvent.setup()
  seed(false, '+447911123456')
  await openSavedStep(user)
  await changeDob(user)
  await user.type(await screen.findByDisplayValue('Ann'), 'a{Enter}')
  await waitFor(() => expect(screen.queryByPlaceholderText('Location*')).toBeNull())
  expect(readOnboardingDraft()?.about).toMatchObject({ dob: '2005-06-20', firstName: 'Anna' })
  expect(checkPhoneAvailability).toHaveBeenCalledTimes(1)
})

it('saves a DOB that was changed while the phone number was being checked', async () => {
  const user = userEvent.setup()
  seed(false, '+447911123456')
  await openSavedStep(user)
  let finishCheck: (result: { data: { available: boolean } }) => void = () => {}
  vi.mocked(checkPhoneAvailability).mockReturnValueOnce(new Promise((r) => { finishCheck = r }))
  await user.type(await screen.findByDisplayValue('Ann'), '{Enter}')
  await changeDob(user)
  finishCheck({ data: { available: true } })
  await waitFor(() => expect(screen.queryByPlaceholderText('Location*')).toBeNull())
  expect(readOnboardingDraft()?.about?.dob).toBe('2005-06-20')
})

it('a half-typed phone number is still refused after a reload', async () => {
  const user = userEvent.setup()
  seed(false, '+4479')
  await openSavedStep(user)
  await changeDob(user)

  reload()
  expect(await screen.findByText('Please enter a valid phone number')).toBeTruthy()
  expect(screen.getByRole('button', { name: /save & continue/i })).toHaveProperty('disabled', true)
  await user.type(screen.getByDisplayValue('Ann'), '{Enter}')
  await settle()
  expect(await location()).toBeTruthy()
  expect(checkPhoneAvailability).not.toHaveBeenCalled()
})

it('Enter on Education saves a skill that was just added', async () => {
  const user = userEvent.setup()
  seed(true)
  saveOnboardingEducation({
    ...readOnboardingDraft()!.education!, fieldOfStudy: 'Other', customFieldOfStudy: 'Robotics',
  })
  await openSavedStep(user)
  await user.click(await screen.findByTitle('React'))
  await user.type(screen.getByPlaceholderText('Search top skills...'), 'Rust{Enter}')
  await user.type(screen.getByDisplayValue('Robotics'), '{Enter}')
  await waitFor(() => expect(screen.queryByDisplayValue('Robotics')).toBeNull())
  expect(readOnboardingDraft()?.education?.additionalSkills).toEqual(['React', 'Rust'])
})
