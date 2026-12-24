// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'react-toastify'
import { PROFILE_SAVED_KEY } from '@/lib/profileSavedToast'
import { saveOnboardingAbout, saveOnboardingEducation } from '@/lib/onboardingDraft'
import { createProfile } from '@/services/profile.services'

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
  checkPhoneAvailability: vi.fn(),
}))

import Onboarding from './page'

beforeEach(() => {
  window.sessionStorage.clear()
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
  // Both earlier steps saved, so the stepper opens on the last one.
  saveOnboardingAbout({
    firstName: 'Ann', lastName: 'Lee', email: 'ann@example.com',
    phone: '', location: 'London', dob: '', gender: 'Female',
  })
  saveOnboardingEducation({
    careerStatus: 'At university', currentSituation: '', institution: 'Test University',
    fieldOfStudy: 'Law', customFieldOfStudy: '', startYear: '2020', endYear: '2023',
    additionalSkills: ['Excel'],
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const submitLastStep = async () => {
  render(<Onboarding />)
  await screen.findByText('Add a profile photo (optional)')
  fireEvent.click(screen.getByRole('button', { name: 'Save & Continue' }))
  await waitFor(() => expect(createProfile).toHaveBeenCalledTimes(1))
}

it('queues the success message for /home once the profile is saved', async () => {
  vi.mocked(createProfile).mockResolvedValue({})
  await submitLastStep()
  await waitFor(() => expect(window.sessionStorage.getItem(PROFILE_SAVED_KEY)).toBeTruthy())
  expect(toast.success).not.toHaveBeenCalled()
})

it('queues nothing and shows the error when the save fails', async () => {
  vi.mocked(createProfile).mockRejectedValue(new Error('Save failed'))
  await submitLastStep()
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Save failed'))
  expect(window.sessionStorage.getItem(PROFILE_SAVED_KEY)).toBeNull()
})
