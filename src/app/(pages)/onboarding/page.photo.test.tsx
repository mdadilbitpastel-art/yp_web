// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { toast } from 'react-toastify'
import { saveOnboardingAbout, saveOnboardingEducation } from '@/lib/onboardingDraft'
import { releaseOnboardingTab } from '@/lib/onboardingTabGuard'
import { PHOTO_TYPE_MESSAGE, PHOTO_UNREADABLE_MESSAGE } from '@/lib/photoFile'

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
vi.mock('@/helpers/getCroppedImage', () => ({
  getCroppedImage: vi.fn(async () => new Blob(['cropped'], { type: 'image/jpeg' })),
}))
// The real cropper needs layout; like it, report a crop area once opened.
vi.mock('react-easy-crop', () => ({
  default: function FakeCropper({ onCropComplete }: { onCropComplete: (a: object, b: object) => void }) {
    useLayoutEffect(() => onCropComplete({}, { x: 0, y: 0, width: 10, height: 10 }), []) // eslint-disable-line react-hooks/exhaustive-deps
    return <div data-testid="cropper" />
  },
}))

import Onboarding from './page'

let opens = true
class FakeImage {
  onload?: () => void
  onerror?: () => void
  set src(_: string) {
    queueMicrotask(() => (opens ? this.onload?.() : this.onerror?.()))
  }
}

beforeEach(() => {
  opens = true
  window.sessionStorage.clear()
  releaseOnboardingTab() // each test is a fresh tab
  vi.clearAllMocks()
  vi.stubGlobal('Image', FakeImage)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  // Both earlier steps saved, so the stepper opens on the photo step.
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
})

/** Picks a file; returns the spy on clearing the input (what allows a re-pick). */
const pick = (file: File) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  const clear = vi.fn()
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: clear })
  fireEvent.change(input)
  return clear
}

const openPhotoStep = async () => {
  render(<Onboarding />)
  await screen.findByText('Add a profile photo (optional)')
}

const photo = new File(['x'], 'me.png', { type: 'image/png' })

it('shows an error and no crop window for a text file', async () => {
  await openPhotoStep()
  const clear = pick(new File(['hello'], 'notes.txt', { type: 'text/plain' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(PHOTO_TYPE_MESSAGE))
  expect(screen.queryByTestId('cropper')).toBeNull()
  expect(clear).toHaveBeenCalledWith('')
})

it('shows an error and no crop window for a text file renamed to .jpg', async () => {
  opens = false
  await openPhotoStep()
  pick(new File(['hello'], 'notes.jpg', { type: 'image/jpeg' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(PHOTO_UNREADABLE_MESSAGE))
  expect(screen.queryByTestId('cropper')).toBeNull()
})

it.each(['Crop & Save', 'Cancel'])('reopens the crop window for the same photo after %s', async (button) => {
  await openPhotoStep()
  for (let i = 0; i < 2; i++) {
    const clear = pick(photo)
    await screen.findByTestId('cropper')
    expect(clear).toHaveBeenCalledWith('')
    fireEvent.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(screen.queryByTestId('cropper')).toBeNull())
  }
  expect(toast.error).not.toHaveBeenCalled()
})
