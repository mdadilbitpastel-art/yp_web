'use client'

import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import PhoneInputWithIP, { isCallingCodeOnly } from '@/components/commonUI/PhoneInputWithIP'
import {
  Mail,
  MapPin,
  User,
  Send,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  MessageSquare,
  ImagePlus,
  Film,
  Plus,
  Play,
  X,
  AlertTriangle,
} from 'lucide-react'
import { toast } from 'react-toastify'
import { showRequestError } from '@/lib/offlineToast'
import { submitContactUs } from '@/services/contactus.services'
import { useHasSession } from '@/app/hooks/useHasSession'
import { useUserProfile } from '@/app/hooks/useUserProfile'
import FullScreenMediaModal from '@/components/commonUI/FullScreenMediaModal'
import {
  loadContactDraft,
  saveContactDraftFields,
  saveContactDraftFiles,
  clearContactDraft,
  type ContactDraftFields,
  type ContactDraftOwner,
} from '@/lib/contactDraft'

const MESSAGE_LIMIT = 1000

// ── Attachments (optional) ────────────────────────────────────────────────
// Visitors may attach up to 3 images/videos, each under 4 MB. The accepted
// types mirror the backend's media allow-list (extension -> MIME).
const MAX_FILES = 3
const MAX_FILE_SIZE = 4 * 1024 * 1024 // 4 MB per file

const ACCEPTED_MEDIA: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.3gp': 'video/3gpp',
}
const ACCEPTED_MIMES = new Set(Object.values(ACCEPTED_MEDIA))
const ACCEPTED_EXTS = new Set(Object.keys(ACCEPTED_MEDIA))
const ATTACH_ACCEPT_ATTR = [...ACCEPTED_EXTS, ...ACCEPTED_MIMES].join(',')

// Image types the browser can paint inline. Videos are attempted optimistically
// (any type) and fall back to an icon via onError; .heic/.heif go straight to
// the icon tile since browsers can't decode them for preview.
const PREVIEWABLE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
])

const fileExtOf = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot).toLowerCase() : ''
}

// Some valid files (notably .heic/.heif, occasionally .mov) reach the browser
// with an empty or unexpected MIME, so accept on EITHER a known MIME or a known
// extension — the same way the backend keys off both.
const isAcceptedMedia = (file: File) =>
  ACCEPTED_MIMES.has(file.type) || ACCEPTED_EXTS.has(fileExtOf(file.name))

const isVideoFile = (file: File) =>
  file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|3gp)$/i.test(file.name)

const contactInfo = {
  email: 'info@young-professionals.uk',
  addressLine1: 'Young Professionals UK — Inspiring a New Generation Ltd',
  addressLine2: '6 Bevis Marks, City of London, London EC3A 7BA, UK',
}

const mapSrc =
  'https://www.google.com/maps?q=6%20Bevis%20Marks%2C%20City%20of%20London%2C%20London%20EC3A%207BA&z=15&output=embed'

const mapsLink =
  'https://www.google.com/maps/search/?api=1&query=6+Bevis+Marks,+City+of+London,+London+EC3A+7BA'

const socials = [
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/youngprouk',
    color: '#E4405F',
    path: 'M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.72 3.72 0 0 1-1.38-.9 3.72 3.72 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41 1.27-.06 1.65-.07 4.85-.07M12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63a5.88 5.88 0 0 0-2.13 1.38A5.88 5.88 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.31.81.72 1.49 1.38 2.13a5.88 5.88 0 0 0 2.13 1.38c.76.3 1.64.5 2.91.56 1.28.06 1.69.07 4.95.07s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.88 5.88 0 0 0 2.13-1.38 5.88 5.88 0 0 0 1.38-2.13c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.88 5.88 0 0 0-1.38-2.13A5.88 5.88 0 0 0 19.86.63c-.76-.3-1.64-.5-2.91-.56C15.67.01 15.26 0 12 0Zm0 5.84A6.16 6.16 0 1 0 18.16 12 6.16 6.16 0 0 0 12 5.84Zm0 10.15A4 4 0 1 1 16 12a4 4 0 0 1-4 3.99Zm7.85-10.4a1.44 1.44 0 1 1-1.44-1.44 1.44 1.44 0 0 1 1.44 1.44Z',
  },
  {
    name: 'LinkedIn',
    href: 'https://www.linkedin.com/company/young-professionals-uk',
    color: '#0A66C2',
    path: 'M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05a3.75 3.75 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.07 2.07 0 1 1 0-4.13 2.07 2.07 0 0 1 0 4.13Zm1.78 13.02H3.55V9h3.57v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z',
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/youngprouk',
    color: '#1877F2',
    path: 'M24 12a12 12 0 1 0-13.88 11.85v-8.38H7.08V12h3.04V9.36c0-3 1.79-4.67 4.53-4.67 1.31 0 2.68.23 2.68.23v2.95H15.83c-1.49 0-1.95.92-1.95 1.87V12h3.32l-.53 3.47h-2.79v8.38A12 12 0 0 0 24 12Z',
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@youngprouk',
    color: 'currentColor',
    path: 'M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.9 2.9 0 1 1-2.31-2.84v-3.5a6.37 6.37 0 1 0 5.76 6.34V8.69a8.18 8.18 0 0 0 4.77 1.52V6.75a4.85 4.85 0 0 1-1-.06Z',
  },
]

const contactSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'First name is required')
    .min(2, 'First name must be at least 2 characters')
    .regex(/^[A-Za-zÀ-ɏ' -]+$/, 'Please use letters only'),
  lastName: z
    .string()
    .trim()
    .min(1, 'Last name is required')
    .min(2, 'Last name must be at least 2 characters')
    .regex(/^[A-Za-zÀ-ɏ' -]+$/, 'Please use letters only'),
  email: z
    .string()
    .trim()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  // Optional: empty (or just a dialing code with no number, e.g. "+44") is
  // accepted. Only when a real number is typed do the format/length checks run.
  contactNumber: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || isCallingCodeOnly(v) || /^[+\d\s()-]+$/.test(v),
      'Please enter a valid contact number',
    )
    .refine((v) => {
      if (v === '' || isCallingCodeOnly(v)) return true
      const digits = v.replace(/\D/g, '')
      return digits.length >= 7 && digits.length <= 15
    }, 'Contact number must be 7–15 digits'),
  message: z
    .string()
    .trim()
    .min(1, 'Message is required')
    .min(10, 'Message must be at least 10 characters')
    .max(MESSAGE_LIMIT, `Message must be ${MESSAGE_LIMIT} characters or less`),
  // Optional — an empty array passes every check. Files are also validated at
  // add-time (see addFiles) so bad picks never reach here; this is the submit
  // safety net that keeps the field consistent with the rest of the schema.
  attachments: z
    .array(z.custom<File>())
    .max(MAX_FILES, `You can attach up to ${MAX_FILES} files`)
    .refine((files) => files.every((f) => f.size <= MAX_FILE_SIZE), {
      message: 'Each file must be under 4 MB',
    })
    .refine((files) => files.every(isAcceptedMedia), {
      message: 'Only images and videos are allowed',
    }),
})

type ContactFormValues = z.infer<typeof contactSchema>

const jakarta = { fontFamily: 'var(--font-plus-jakarta)' }
const dmSans = { fontFamily: 'var(--font-dm-sans)' }

// Preview tile for one picked (not yet uploaded) attachment. The blob URL is
// created ONCE per File and revoked on unmount — the same leak-safe pattern the
// feed's CommentImagePreview uses (minting it inline would leak a URL per render).
const AttachmentThumb = ({ file }: { file: File }) => {
  // Create AND revoke the blob URL inside one effect keyed to the file, so each
  // run owns its own URL. The earlier useMemo+cleanup form broke under React
  // StrictMode (dev): the double-invoked cleanup revoked the single memoized URL
  // and it was never recreated, leaving the <img> pointing at a dead URL.
  const [url, setUrl] = useState('')
  // A renderable type can still fail to decode (odd codec) — fall back to the
  // labelled icon rather than showing a broken image.
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    setFailed(false)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  const video = isVideoFile(file)
  const imagePreviewable = PREVIEWABLE_IMAGE_MIMES.has(file.type)

  if (url && !failed && video) {
    return (
      <div className="relative h-full w-full">
        {/* `#t=0.1` seeks ~0.1s in so the browser paints a real first frame as
            the thumbnail instead of a black poster. onError falls back to the
            icon for containers it can't decode (e.g. iPhone .mov in Chrome). */}
        <video
          src={`${url}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
        {/* Centered play badge so a still first frame reads clearly as a video. */}
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
            <Play size={15} fill="currentColor" className="ml-0.5" />
          </span>
        </span>
      </div>
    )
  }
  if (url && !failed && imagePreviewable) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={file.name}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    )
  }
  // .heic/.heif, a container the browser can't paint, or a failed decode —
  // labelled icon instead.
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#eef1fb] text-[#5433FF] dark:bg-white/[0.06] dark:text-[#7fd4ff]">
      {video ? <Film size={18} /> : <ImagePlus size={18} />}
      <span className="max-w-full truncate px-1 text-[9px] font-semibold uppercase">
        {fileExtOf(file.name).replace('.', '') || 'file'}
      </span>
    </div>
  )
}

/**
 * Who is using the form: profile id, null = visitor, undefined = not known yet
 * (or the check failed). Once known it keeps its value while being re-checked.
 *
 * `formKey` changes when that user is gone, which gives a new, empty form. A
 * visitor who logs in keeps the form.
 */
function useFormOwner() {
  const { data: hasSession, isFetching } = useHasSession()
  const { data: profileResponse } = useUserProfile()
  const profileId = profileResponse?.data?.id
  let current: ContactDraftOwner | undefined
  if (!isFetching && hasSession === false) current = null
  else if (!isFetching && hasSession && profileId != null) current = String(profileId)

  const [known, setKnown] = useState<{ ownerId?: ContactDraftOwner; formKey: number }>({
    formKey: 0,
  })
  if (current !== undefined && current !== known.ownerId) {
    setKnown({ ownerId: current, formKey: known.formKey + (known.ownerId ? 1 : 0) })
  }
  return known
}

export default function ContactUs() {
  const { ownerId, formKey } = useFormOwner()
  return <ContactForm key={formKey} ownerId={ownerId} />
}

function ContactForm({ ownerId }: { ownerId?: ContactDraftOwner }) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSent, setIsSent] = useState(false)
  // Email the visitor submitted — captured before reset() clears the form so
  // the success screen can confirm where our reply will go.
  const [sentEmail, setSentEmail] = useState('')
  // Attachments picker ref + the inline (add-time) validation message, shown in
  // red under the attachment tiles exactly like the mockup's "File exceeds 4 MB".
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [attachError, setAttachError] = useState('')
  const [dragging, setDragging] = useState(false)
  // Which empty "+Add" box the user last tapped (offset among the empty slots).
  // On a rejected pick, ONLY that box turns red — the others stay neutral, so
  // there's no "why is box 3 red when I clicked box 2" ambiguity.
  const clickedSlotRef = useRef(0)
  const [errorSlot, setErrorSlot] = useState<number | null>(null)
  // Draft persistence (IndexedDB). `hydrated` flips true once the saved draft
  // has been read+restored, so autosave never runs before restore (which would
  // overwrite the stored draft with the empty initial form). `suppressSave`
  // blocks the autosave the reset() fires right after a successful submit.
  const hydratedRef = useRef(false)
  const suppressSaveRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Full-screen preview via the shared FullScreenMediaModal. Blob URLs are
  // minted when the viewer opens and revoked when it closes, so nothing leaks.
  const [preview, setPreview] = useState<{
    media: { url: string; type: string }[]
    index: number
  } | null>(null)

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    getValues,
    getFieldState,
    formState: { errors, touchedFields, dirtyFields },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    mode: 'onTouched',
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      contactNumber: '',
      message: '',
      attachments: [],
    },
  })

  // Reading it makes the form track it, which getFieldState() below relies on.
  void dirtyFields

  // Signed-in visitors shouldn't have to retype details we already hold.
  // useUserProfile is gated on a session cookie, so anonymous visitors never
  // fetch it — `profile` stays undefined and the form renders empty for them.
  const { data: profileResponse } = useUserProfile()
  const profile = profileResponse?.data

  // Per-field, and only when the profile actually carries the detail: a missing
  // phone or surname leaves that input blank rather than filling it with junk.
  const profileDefaults = useMemo(() => {
    const fullName = (profile?.full_name || '').trim()
    return {
      firstName: profile?.first_name?.trim() || fullName.split(' ')[0] || '',
      lastName:
        profile?.last_name?.trim() ||
        fullName.split(' ').slice(1).join(' ') ||
        '',
      email: profile?.email?.trim() || '',
      contactNumber: (profile?.phone || profile?.phone_number || '').trim(),
    }
  }, [profile])

  // The profile resolves after first paint, so seed each field only while it is
  // still empty — a visitor who started typing before it landed keeps their input.
  useEffect(() => {
    ;(
      Object.entries(profileDefaults) as [keyof ContactFormValues, string][]
    ).forEach(([name, value]) => {
      if (value && !getValues(name)) setValue(name, value)
    })
  }, [profileDefaults, getValues, setValue])

  // ── Draft persistence ─────────────────────────────────────────────────────
  // Once we know who is here, restore their saved draft (text + media) from
  // IndexedDB. What they typed in the meantime wins. Only non-empty text fields are written back, so an empty draft field still gets
  // the profile prefill above. `hydratedRef` gates autosave until this is done.
  useEffect(() => {
    // Unknown user: nothing is restored or saved. Already restored: a visitor
    // who logged in keeps what is in the form.
    if (ownerId === undefined || hydratedRef.current) return
    let cancelled = false
    loadContactDraft(ownerId)
      .then((draft) => {
        if (cancelled || !draft) return
        const f = draft.fields
        for (const [name, value] of Object.entries(f ?? {}) as [
          keyof ContactDraftFields,
          string,
        ][]) {
          if (value && !getFieldState(name).isDirty) setValue(name, value)
        }
        if (draft.files.length && !getValues('attachments')?.length) {
          setValue('attachments', draft.files)
        }
      })
      .finally(() => {
        if (!cancelled) hydratedRef.current = true
      })
    return () => {
      cancelled = true
    }
  }, [ownerId, setValue, getValues, getFieldState])

  // Autosave the text fields (debounced) on every change once hydrated.
  useEffect(() => {
    const sub = watch((values) => {
      if (ownerId === undefined || !hydratedRef.current || suppressSaveRef.current) return
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        const fields = {
          firstName: values.firstName || '',
          lastName: values.lastName || '',
          email: values.email || '',
          contactNumber: values.contactNumber || '',
          message: values.message || '',
        }
        // Only persist once there is some real text — avoids writing an empty
        // draft (and lets a logged-in user's untouched prefill stay transient).
        if (Object.values(fields).some((v) => v.trim())) {
          void saveContactDraftFields(fields, ownerId)
        }
      }, 600)
    })
    return () => {
      sub.unsubscribe()
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [watch, ownerId])

  const messageValue = watch('message') || ''
  const attachments = watch('attachments') || []

  // Autosave the media files whenever the attachment set changes (post-hydrate).
  useEffect(() => {
    if (ownerId === undefined || !hydratedRef.current || suppressSaveRef.current) return
    if (attachments.length) void saveContactDraftFiles(attachments, ownerId)
  }, [attachments, ownerId])

  // Add-time validation: each picked file is checked against the count, size and
  // type rules before it is accepted, so an oversized/unsupported file never
  // enters the list — it just surfaces an inline message (first problem wins).
  const addFiles = (incoming: FileList | File[]) => {
    const current = getValues('attachments') || []
    const next = [...current]
    let problem = ''
    for (const file of Array.from(incoming)) {
      if (next.length >= MAX_FILES) {
        problem = `You can attach up to ${MAX_FILES} files`
        break
      }
      if (!isAcceptedMedia(file)) {
        problem = 'Only images and videos are allowed'
        continue
      }
      if (file.size > MAX_FILE_SIZE) {
        problem = 'File exceeds 4 MB limit. Each file must be under 4 MB.'
        continue
      }
      next.push(file)
    }
    setValue('attachments', next, { shouldValidate: true })
    setAttachError(problem)
    // Red only on the box the user actually tapped; cleared when a pick succeeds.
    setErrorSlot(problem ? clickedSlotRef.current : null)
  }

  const onAttachInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) addFiles(e.target.files)
    // Reset the input so re-picking the SAME file still fires onChange.
    e.target.value = ''
  }

  const removeAttachment = (index: number) => {
    const current = getValues('attachments') || []
    setValue(
      'attachments',
      current.filter((_, i) => i !== index),
      { shouldValidate: true },
    )
    setAttachError('')
    setErrorSlot(null)
  }

  // Open the shared full-screen viewer on the clicked attachment, passing every
  // attachment so its prev/next navigation works across the whole set.
  const openPreview = (index: number) => {
    const current = getValues('attachments') || []
    if (!current.length) return
    const media = current.map((f) => ({
      url: URL.createObjectURL(f),
      type: isVideoFile(f) ? 'video' : 'image',
    }))
    setPreview({ media, index })
  }

  const closePreview = () => {
    setPreview((p) => {
      p?.media.forEach((m) => URL.revokeObjectURL(m.url))
      return null
    })
  }

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragging(false)
    // A drop isn't aimed at one box — attribute any error to the first empty box.
    clickedSlotRef.current = 0
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files)
  }
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragging(true)
  }
  const onDragLeave = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragging(false)
  }

  const onSubmit = async (data: ContactFormValues) => {
    setIsSubmitting(true)
    try {
      await submitContactUs({
        first_name: data.firstName,
        last_name: data.lastName,
        email: data.email,
        phone_no: data.contactNumber,
        message: data.message,
        media: data.attachments,
      })
      toast.success('Message sent successfully!')
      setSentEmail(data.email)
      // The draft is done — drop it, and suppress the autosave that the reset()
      // below would otherwise trigger (which would re-save the prefilled form).
      suppressSaveRef.current = true
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      void clearContactDraft()
      // Clear the message but keep the identity fields, so "Send another
      // message" comes back pre-filled for a signed-in user (and empty for
      // an anonymous one, where profileDefaults is all blanks).
      reset({ ...profileDefaults, message: '', attachments: [] })
      setAttachError('')
      setIsSent(true)
    } catch (err) {
      showRequestError(err, 'Failed to send message. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Switching country resets the phone value to just the calling code (e.g. "+91").
  // Don't paint the field red for that state; submit still rejects it.
  const showPhoneError =
    !!errors.contactNumber && !isCallingCodeOnly(watch('contactNumber') || '')

  const fieldValid = (name: keyof ContactFormValues) =>
    touchedFields[name] && !errors[name] && !!watch(name)

  const inputClasses = (hasError?: boolean) =>
    [
      'w-full rounded-xl border pl-11 pr-10 py-3 text-sm outline-none transition-all duration-200',
      'bg-white text-[#1c2433] placeholder:text-[#9aa3b8]',
      'dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/30',
      hasError
        ? 'border-red-400/80 focus:border-red-400 focus:ring-4 focus:ring-red-500/10 dark:border-red-500/60'
        : 'border-[#D5DAE8] focus:border-[#5433FF]/60 focus:ring-4 focus:ring-[#5433FF]/10 dark:border-white/10 dark:focus:border-[#20BDFF]/50 dark:focus:ring-[#20BDFF]/10',
    ].join(' ')

  return (
    <div className="cu_page w-full max-w-[1200px] mx-auto px-4 md:px-0 py-8 md:py-12">
      {/* ---------- Hero ---------- */}
      <header className="cu_rise text-center mb-10 md:mb-14" style={{ animationDelay: '0ms' }}>
        <span
          className="inline-flex items-center gap-2 rounded-full border border-[#A0AEC0]/50 bg-[#F4F6FF] dark:bg-white/[0.05] dark:border-white/10 px-4 py-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase text-[#5433FF] dark:text-[#7fd4ff]"
          style={jakarta}
        >
          <span className="cu_pulse inline-block h-1.5 w-1.5 rounded-full bg-gradient-to-r from-[#5433FF] to-[#20BDFF]" />
          Get in touch
        </span>
        <h1
          className="mt-5 text-4xl md:text-6xl font-extrabold tracking-tight text-[#101728] dark:text-white"
          style={jakarta}
        >
          Let&apos;s start a{' '}
          <span className="cu_gradient_text">conversation</span>
        </h1>
        <p
          className="mt-4 max-w-2xl mx-auto text-sm md:text-base leading-relaxed text-[#5b6477] dark:text-gray-400"
          style={dmSans}
        >
          Spotted a problem, got an idea, or just want to say hello? Tell us below —
          we read everything and we&apos;ll get back to you as quickly as we can.
          Thanks for being part of the Young Professionals story.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* ---------- Left: contact channels + map ---------- */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Email card */}
          <a
            href={`mailto:${contactInfo.email}`}
            className="cu_rise cu_card group block rounded-2xl border border-[#A0AEC0]/50 bg-[#F4F6FF] dark:bg-[#020c1954] dark:border-white/10 p-5"
            style={{ animationDelay: '80ms' }}
          >
            <div className="flex items-start gap-4">
              <span className="cu_chip flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
                <Mail size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#101728] dark:text-white" style={jakarta}>
                    Email us
                  </h3>
                  <ArrowUpRight
                    size={16}
                    className="text-[#9aa3b8] transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#5433FF] dark:group-hover:text-[#20BDFF]"
                  />
                </div>
                <p className="mt-1 truncate text-sm text-[#5433FF] dark:text-[#7fd4ff]" style={dmSans}>
                  {contactInfo.email}
                </p>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#8a93a6] dark:text-gray-500" style={dmSans}>
                  <Clock size={12} /> We usually reply within 1–2 working days
                </p>
              </div>
            </div>
          </a>

          {/* Address card — opens Google Maps in a new tab */}
          <a
            href={mapsLink}
            target="_blank"
            rel="noopener noreferrer"
            className="cu_rise cu_card group block rounded-2xl border border-[#A0AEC0]/50 bg-[#F4F6FF] dark:bg-[#020c1954] dark:border-white/10 p-5"
            style={{ animationDelay: '160ms' }}
          >
            <div className="flex items-start gap-4">
              <span className="cu_chip flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
                <MapPin size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#101728] dark:text-white" style={jakarta}>
                    Visit us
                  </h3>
                  <ArrowUpRight
                    size={16}
                    className="text-[#9aa3b8] transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#5433FF] dark:group-hover:text-[#20BDFF]"
                  />
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[#5b6477] dark:text-gray-300" style={dmSans}>
                  {contactInfo.addressLine1}
                  <br />
                  {contactInfo.addressLine2}
                </p>
              </div>
            </div>
          </a>

          {/* Map — stretches to keep both columns equal height */}
          <div
            className="cu_rise cu_card relative flex-1 min-h-[280px] overflow-hidden rounded-2xl border border-[#A0AEC0]/50 dark:border-white/10"
            style={{ animationDelay: '240ms' }}
          >
            <iframe
              src={mapSrc}
              className="absolute inset-0 h-full w-full border-0 dark:invert-[0.92] dark:hue-rotate-180 dark:contrast-[0.9]"
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="Young Professionals UK — 6 Bevis Marks, City of London"
            />
            <a
              href={mapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute bottom-3 left-3 rounded-lg bg-white/90 dark:bg-[#040f1f]/90 px-3 py-1.5 text-xs font-semibold text-[#101728] dark:text-white backdrop-blur-sm transition-colors hover:text-[#5433FF] dark:hover:text-[#20BDFF]"
              style={jakarta}
            >
              📍 6 Bevis Marks, City of London
            </a>
          </div>
        </div>

        {/* ---------- Right: form ---------- */}
        <div
          className="cu_rise lg:col-span-7 relative overflow-hidden rounded-2xl border border-[#A0AEC0]/50 bg-[#F4F6FF] dark:bg-[#020c1954] dark:border-white/10"
          style={{ animationDelay: '120ms' }}
        >
          {/* gradient top edge — stays pinned above the scroll area */}
          <span className="absolute inset-x-0 top-0 z-10 h-[3px] bg-gradient-to-r from-[#5433FF] via-[#3a7bff] to-[#20BDFF]" />

          {/* Inner scroll: on desktop the whole form (header, fields, attachments
              and Send button) scrolls as one unit so the taller right column
              stays height-balanced with the left. On mobile it flows naturally. */}
          <div className="cu_scroll p-6 md:p-8 lg:max-h-[640px] lg:overflow-y-auto">
          {isSent ? (
            /* ---------- Success state ---------- */
            <div className="flex min-h-[420px] flex-col items-center justify-center text-center py-10">
              <span className="cu_pop flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#5433FF] to-[#20BDFF] text-white shadow-lg shadow-[#20BDFF]/25">
                <CheckCircle2 size={32} />
              </span>
              <h2 className="mt-6 text-2xl font-extrabold text-[#101728] dark:text-white" style={jakarta}>
                Message sent!
              </h2>
              <p className="mt-2 max-w-sm text-sm text-[#5b6477] dark:text-gray-400" style={dmSans}>
                Thanks for reaching out - our team will get back to you shortly at {sentEmail}
              </p>
              <button
                type="button"
                onClick={() => {
                  // Re-enable autosave so the fresh message persists again.
                  suppressSaveRef.current = false
                  setIsSent(false)
                }}
                className="mt-8 cursor-pointer rounded-xl border border-[#5433FF]/40 dark:border-[#20BDFF]/40 px-6 py-2.5 text-sm font-semibold text-[#5433FF] dark:text-[#7fd4ff] transition-colors hover:bg-[#5433FF]/5 dark:hover:bg-[#20BDFF]/10"
                style={jakarta}
              >
                Send another message
              </button>
            </div>
          ) : (
            <>
              <h2 className="text-xl font-extrabold text-[#101728] dark:text-white" style={jakarta}>
                Send us a message
              </h2>
              <p className="mt-1 mb-6 text-sm text-[#8a93a6] dark:text-gray-400" style={dmSans}>
                We&apos;re always here to help out whatever way we can.
              </p>

              <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* First name */}
                  <div>
                    <label
                      htmlFor="firstName"
                      className="mb-1.5 block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                      style={dmSans}
                    >
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <User size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9aa3b8] dark:text-white/30" />
                      <input
                        id="firstName"
                        placeholder="First name"
                        autoComplete="given-name"
                        aria-invalid={!!errors.firstName}
                        className={inputClasses(!!errors.firstName)}
                        style={dmSans}
                        {...register('firstName')}
                      />
                      {fieldValid('firstName') && (
                        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center">
                          <CheckCircle2 size={16} className="cu_pop text-emerald-500" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Last name */}
                  <div>
                    <label
                      htmlFor="lastName"
                      className="mb-1.5 block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                      style={dmSans}
                    >
                      Last Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <User size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9aa3b8] dark:text-white/30" />
                      <input
                        id="lastName"
                        placeholder="Last name"
                        autoComplete="family-name"
                        aria-invalid={!!errors.lastName}
                        className={inputClasses(!!errors.lastName)}
                        style={dmSans}
                        {...register('lastName')}
                      />
                      {fieldValid('lastName') && (
                        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center">
                          <CheckCircle2 size={16} className="cu_pop text-emerald-500" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                    style={dmSans}
                  >
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9aa3b8] dark:text-white/30" />
                    <input
                      id="email"
                      type="email"
                      placeholder="Email address"
                      autoComplete="email"
                      aria-invalid={!!errors.email}
                      className={inputClasses(!!errors.email)}
                      style={dmSans}
                      {...register('email')}
                    />
                    {fieldValid('email') && (
                      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center">
                        <CheckCircle2 size={16} className="cu_pop text-emerald-500" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Phone */}
                <div>
                  <label
                    htmlFor="contactNumber"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                    style={dmSans}
                  >
                    Contact Number
                  </label>
                  <div className={`relative cu_phone ${showPhoneError ? 'cu_phone_error' : ''}`}>
                    <Controller
                      name="contactNumber"
                      control={control}
                      render={({ field }) => (
                        <PhoneInputWithIP
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          placeholder="Phone number"
                        />
                      )}
                    />
                    {fieldValid('contactNumber') && (
                      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center">
                        <CheckCircle2 size={16} className="cu_pop text-emerald-500" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Message */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="message"
                      className="block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                      style={dmSans}
                    >
                      Message <span className="text-red-500">*</span>
                    </label>
                    <span
                      className={`text-xs tabular-nums ${
                        messageValue.length >= MESSAGE_LIMIT
                          ? 'text-red-500'
                          : 'text-[#8a93a6] dark:text-gray-500'
                      }`}
                      style={dmSans}
                    >
                      {messageValue.length}/{MESSAGE_LIMIT}
                    </span>
                  </div>
                  <div className="relative">
                    <MessageSquare size={16} className="pointer-events-none absolute left-4 top-4 text-[#9aa3b8] dark:text-white/30" />
                    <textarea
                      id="message"
                      rows={4}
                      placeholder="How can we help you?"
                      maxLength={MESSAGE_LIMIT}
                      aria-invalid={!!errors.message}
                      className={`${inputClasses(!!errors.message)} min-h-[140px] resize-none`}
                      style={dmSans}
                      {...register('message')}
                    />
                  </div>
                </div>

                {/* Attachments (optional) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="attachments"
                      className="block text-xs font-semibold tracking-wide text-[#3d4659] dark:text-gray-300"
                      style={dmSans}
                    >
                      Attachments{' '}
                      <span className="font-normal text-[#8a93a6] dark:text-gray-500">
                        (optional)
                      </span>
                    </label>
                    <span
                      className="text-xs tabular-nums text-[#8a93a6] dark:text-gray-500"
                      style={dmSans}
                    >
                      {attachments.length}/{MAX_FILES}
                    </span>
                  </div>

                  {/* Hidden picker shared by the dropzone and the +Add tile */}
                  <input
                    id="attachments"
                    ref={fileInputRef}
                    type="file"
                    accept={ATTACH_ACCEPT_ATTR}
                    multiple
                    onChange={onAttachInputChange}
                    className="hidden"
                  />

                  {attachments.length === 0 ? (
                    /* Empty — full-width dashed dropzone */
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={onDragOver}
                      onDragLeave={onDragLeave}
                      onDrop={onDrop}
                      className={[
                        'flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-[25px] text-center transition-colors',
                        dragging
                          ? 'border-[#5433FF] bg-[#5433FF]/5 dark:border-[#20BDFF] dark:bg-[#20BDFF]/10'
                          : attachError
                            ? 'border-red-400 bg-white dark:border-red-500/70 dark:bg-white/[0.04]'
                            : 'border-[#C6CEE4] bg-white hover:border-[#5433FF]/60 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-[#20BDFF]/50',
                      ].join(' ')}
                    >
                      <span
                        className={`flex h-10 w-10 items-center justify-center rounded-full ${
                          attachError
                            ? 'bg-red-500/10 text-red-500 dark:bg-red-500/15 dark:text-red-400'
                            : 'bg-[#eef1fb] text-[#5433FF] dark:bg-white/[0.06] dark:text-[#7fd4ff]'
                        }`}
                      >
                        <ImagePlus size={18} />
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                          attachError
                            ? 'text-red-500 dark:text-red-400'
                            : 'text-[#3d4659] dark:text-gray-200'
                        }`}
                        style={jakarta}
                      >
                        <Plus size={16} />
                        Add photos or videos
                      </span>
                      <span
                        className="text-xs text-[#8a93a6] dark:text-gray-500"
                        style={dmSans}
                      >
                        Up to {MAX_FILES} files · 4 MB each
                      </span>
                    </button>
                  ) : (
                    /* Filled — thumbnail tiles + add tile. 3 equal columns so
                       the tiles span the full row width with balanced gaps (no
                       empty space on the right). */
                    <div
                      className="grid grid-cols-3 gap-4"
                      onDragOver={onDragOver}
                      onDragLeave={onDragLeave}
                      onDrop={onDrop}
                    >
                      {attachments.map((file, i) => (
                        <div
                          key={`${file.name}-${file.size}-${i}`}
                          className="group relative h-28 w-full overflow-hidden rounded-xl border border-[#D5DAE8] bg-white dark:border-white/10 dark:bg-white/[0.04]"
                        >
                          <button
                            type="button"
                            onClick={() => openPreview(i)}
                            aria-label={`Preview ${file.name}`}
                            className="block h-full w-full cursor-zoom-in"
                          >
                            <AttachmentThumb file={file} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeAttachment(i)}
                            aria-label={`Remove ${file.name}`}
                            className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                      {/* ONE add box filling the remaining space. With 2 slots
                          left (1 uploaded) it spans both columns and shows the
                          full "Add photos or videos" content (same look/icon as
                          the empty box); with 1 slot left it is a compact "+ Add"
                          box. Reddens when the last pick was rejected. */}
                      {attachments.length < MAX_FILES &&
                        (() => {
                          const remaining = MAX_FILES - attachments.length
                          const big = remaining >= 2
                          const isErrorSlot = errorSlot !== null
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                clickedSlotRef.current = 0
                                fileInputRef.current?.click()
                              }}
                              className={[
                                'flex h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed bg-white transition-colors dark:bg-white/[0.04]',
                                remaining === 2 ? 'col-span-2' : 'col-span-1',
                                isErrorSlot
                                  ? 'border-red-400 dark:border-red-500/70'
                                  : 'border-[#C6CEE4] hover:border-[#5433FF]/60 dark:border-white/15 dark:hover:border-[#20BDFF]/50',
                              ].join(' ')}
                            >
                              {big ? (
                                <>
                                  <span
                                    className={`flex h-10 w-10 items-center justify-center rounded-full ${
                                      isErrorSlot
                                        ? 'bg-red-500/10 text-red-500 dark:bg-red-500/15 dark:text-red-400'
                                        : 'bg-[#eef1fb] text-[#5433FF] dark:bg-white/[0.06] dark:text-[#7fd4ff]'
                                    }`}
                                  >
                                    <ImagePlus size={18} />
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                                      isErrorSlot
                                        ? 'text-red-500 dark:text-red-400'
                                        : 'text-[#3d4659] dark:text-gray-200'
                                    }`}
                                    style={jakarta}
                                  >
                                    <Plus size={16} />
                                    Add photos or videos
                                  </span>
                                  <span
                                    className="text-xs text-[#8a93a6] dark:text-gray-500"
                                    style={dmSans}
                                  >
                                    Up to {MAX_FILES} files · 4 MB each
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Plus
                                    size={18}
                                    className={
                                      isErrorSlot
                                        ? 'text-red-500 dark:text-red-400'
                                        : 'text-[#5433FF] dark:text-[#7fd4ff]'
                                    }
                                  />
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      isErrorSlot
                                        ? 'text-red-500 dark:text-red-400'
                                        : 'text-[#5433FF] dark:text-[#7fd4ff]'
                                    }`}
                                    style={jakarta}
                                  >
                                    Add
                                  </span>
                                </>
                              )}
                            </button>
                          )
                        })()}
                    </div>
                  )}

                  {attachError && (
                    <p
                      role="alert"
                      className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-red-500"
                      style={dmSans}
                    >
                      <AlertTriangle size={13} className="shrink-0" />
                      {attachError}
                    </p>
                  )}
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="cu_submit group relative mt-1 w-full cursor-pointer overflow-hidden rounded-xl py-3.5 text-sm font-bold text-white transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
                  style={{
                    ...jakarta,
                    background: 'linear-gradient(91.37deg, #5433FF 3.68%, #20BDFF 95.65%)',
                  }}
                >
                  <span className="relative z-10 inline-flex items-center justify-center gap-2">
                    {isSubmitting ? (
                      <>
                        <span className="cu_spinner h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                        Sending…
                      </>
                    ) : (
                      <>
                        Send Message
                        <Send size={15} className="transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-0.5" />
                      </>
                    )}
                  </span>
                  {/* hover sheen */}
                  <span className="cu_sheen absolute inset-0" aria-hidden="true" />
                </button>
              </form>
            </>
          )}
          </div>
        </div>
      </div>

      {/* ---------- Socials ---------- */}
      <div className="cu_rise mt-12" style={{ animationDelay: '320ms' }}>
        <div className="flex items-center gap-4">
          <span className="h-px flex-1 bg-[#D5DAE8] dark:bg-white/10" />
          <span className="text-sm text-[#8a93a6] dark:text-gray-500" style={dmSans}>
            or find us on
          </span>
          <span className="h-px flex-1 bg-[#D5DAE8] dark:bg-white/10" />
        </div>
        <div className="mt-6 flex items-center justify-center gap-4">
          {socials.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={s.name}
              title={s.name}
              className="cu_card flex h-12 w-12 items-center justify-center rounded-full border border-[#D5DAE8] bg-white text-[#0f1419] dark:border-white/10 dark:bg-white/[0.05] dark:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill={s.color} aria-hidden="true">
                <path d={s.path} />
              </svg>
            </a>
          ))}
        </div>
      </div>

      {/* scoped animations */}
      <style>{`
        .cu_rise {
          opacity: 0;
          animation: cuRise 0.6s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @keyframes cuRise {
          from { opacity: 0; transform: translateY(18px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .cu_pop {
          animation: cuPop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
        @keyframes cuPop {
          from { opacity: 0; transform: scale(0.5); }
          to { opacity: 1; transform: scale(1); }
        }
        .cu_pop.absolute {
          animation: cuPopCentered 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
        @keyframes cuPopCentered {
          from { opacity: 0; transform: translateY(-50%) scale(0.5); }
          to { opacity: 1; transform: translateY(-50%) scale(1); }
        }
        .cu_pulse {
          animation: cuPulse 2s ease-in-out infinite;
        }
        @keyframes cuPulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.5; transform: scale(1.4); }
        }
        .cu_gradient_text {
          background: linear-gradient(91.37deg, #5433ff 3.68%, #20bdff 95.65%);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        .cu_chip {
          background: linear-gradient(135deg, #5433ff, #20bdff);
          box-shadow: 0 6px 16px -6px rgba(84, 51, 255, 0.5);
        }
        /* Phone field — reuse the shared PhoneInput (country code) but match
           the ContactUs input look: rounded-xl, matching bg/border, room for
           the valid tick, and a red border in the error state. */
        .cu_phone .PhoneInput {
          border-radius: 0.75rem;
          background: #ffffff;
          border: 1px solid #d5dae8;
        }
        .dark .cu_phone .PhoneInput {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .cu_phone .PhoneInput .PhoneInputInput {
          padding-right: 40px;
          font-size: 14px;
        }
        .cu_phone.cu_phone_error .PhoneInput {
          border-color: rgba(248, 113, 113, 0.8);
        }
        .dark .cu_phone.cu_phone_error .PhoneInput {
          border-color: rgba(239, 68, 68, 0.6);
        }
        .cu_card {
          transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
        }
        .cu_card:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 32px -12px rgba(84, 51, 255, 0.25);
          border-color: rgba(84, 51, 255, 0.35);
        }
        .dark .cu_card:hover {
          box-shadow: 0 12px 32px -12px rgba(32, 189, 255, 0.2);
          border-color: rgba(32, 189, 255, 0.3);
        }
        .cu_sheen {
          background: linear-gradient(105deg, transparent 40%, rgba(255, 255, 255, 0.35) 50%, transparent 60%);
          transform: translateX(-100%);
        }
        .cu_submit:hover .cu_sheen {
          animation: cuSheen 0.8s ease forwards;
        }
        @keyframes cuSheen {
          to { transform: translateX(100%); }
        }
        .cu_spinner {
          animation: cuSpin 0.7s linear infinite;
        }
        @keyframes cuSpin {
          to { transform: rotate(360deg); }
        }
        /* Inner form scroll — thin, theme-aware scrollbar. */
        .cu_scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(84, 51, 255, 0.35) transparent;
        }
        .cu_scroll::-webkit-scrollbar {
          width: 6px;
        }
        .cu_scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .cu_scroll::-webkit-scrollbar-thumb {
          background: rgba(84, 51, 255, 0.3);
          border-radius: 9999px;
        }
        .dark .cu_scroll::-webkit-scrollbar-thumb {
          background: rgba(32, 189, 255, 0.3);
        }
        @media (prefers-reduced-motion: reduce) {
          .cu_rise, .cu_pop, .cu_pulse { animation: none; opacity: 1; }
          .cu_card, .cu_submit { transition: none; }
        }
      `}</style>

      {/* Full-screen attachment preview — reuses the shared media modal. */}
      <FullScreenMediaModal
        isOpen={!!preview}
        onClose={closePreview}
        media={preview?.media ?? []}
        initialIndex={preview?.index ?? 0}
      />
    </div>
  )
}
