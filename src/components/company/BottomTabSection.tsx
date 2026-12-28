import * as React from 'react'
import Box from '@mui/material/Box'
import Tab from '@mui/material/Tab'

import TabContext from '@mui/lab/TabContext'
import TabList from '@mui/lab/TabList'
import TabPanel from '@mui/lab/TabPanel'

import Image from 'next/image'
import { MapPin } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-toastify'
import { showRequestError } from '@/lib/offlineToast'

import companystyles from '@/moduleCss/comapnyDetails.module.css'
import JobStyles from '@/moduleCss/jobDetails.module.css'
import {
  fetchCompanyJobs,
  applyJob
} from '@/services/jobs.services'
import DefaultJobProfile from '../../../public/images/DefaultJobImage.svg'
import JobCard from '../commonUI/JobCard'
import LogOutModal from '../commonUI/LogOutModal'
import { useRouter } from 'next/navigation'
import { ensureValidToken } from '@/lib/tokenManager'
import { useApplyGate } from '@/app/hooks/useApplyGate'
import { useAuthGate } from '@/app/hooks/useAuthGate'
import { useSaveJob } from '@/app/hooks/useSaveJob'
import { isUnauthenticatedError } from '@/lib/authError'
import { useTheme } from '@/context/ThemeContext'
import { useListingPreserve } from '@/app/hooks/useListingPreserve'
import { useListingState } from '@/app/hooks/useListingState'

// --------------------
// TYPES
// --------------------
interface CompanyJob {
  company_id: any
  id: string
  title: string
  company_name: string
  company_logo_url?: string
  saved_jobs?: '0' | '1'
  applied_jobs?: '0' | '1'
  location?: any[]
  // FIX: added job_link to type so it can be accessed in handleCompanyJobApply
  job_link?: string
  company_color_url?: string
  created_at?: string
}

interface JobState {
  saved_jobs: '0' | '1'
  applied_jobs: '0' | '1'
}

// --------------------
// CONSTANTS
// --------------------
const JOBS_PER_PAGE = 50
const INITIAL_VISIBLE = 4
const LOAD_MORE_COUNT = 4

// --------------------
// COMPONENT
// --------------------
type BottomTabSectionProps = {
  companyId: string
  companyName?: string
  created_at?: string
}

const BottomTabSection = ({
  companyId,
  companyName: companyNameProp,
  created_at: createdAtProp
}: BottomTabSectionProps) => {
  const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'
  const [value, setValue] = React.useState('1')
  const [companyJobsPage] = React.useState(1)

  // Persist how many jobs the user had visible (infinite-scroll position)
  // and the inner scroll-container offset, keyed per company. Restores
  // exactly when user navigates Company-Details → Job/User-Details → back.
  const preserveKey = `company-${companyId}`
  const { saveBeforeNavigate, setScrollContainer } =
    useListingPreserve(preserveKey)
  const [persisted, setPersisted] = useListingState(preserveKey, {
    visibleCount: INITIAL_VISIBLE
  })
  const [visibleCount, setVisibleCount] = React.useState(persisted.visibleCount)
  const sentinelRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    setPersisted({ visibleCount })
  }, [visibleCount, setPersisted])


  // ==================== LOCAL STATE ====================
  const [, setApplyingJobIds] = React.useState<Set<string>>(
    new Set()
  )
  const router = useRouter()
  // Store optimistic state for jobs
  const [, setJobsState] = React.useState<Record<string, JobState>>({})

  // Query client for React Query
  const queryClient = useQueryClient()

  // Use the companyId prop
  const job = {
    data: {
      company_id: companyId
    }
  }

  const hasMoreJobs = true

  const handleChange = (_: React.SyntheticEvent, newValue: string) => {
    setValue(newValue)
  }

  // ==================== FETCH COMPANY JOBS ====================
  const {
    data: companyJobsData,
    isLoading: companyJobsLoading,
    isError: companyJobsError,
    error: companyJobsErrorDetails
  } = useQuery({
    queryKey: ['company-jobs', job?.data?.company_id, companyJobsPage],
    queryFn: () =>
      fetchCompanyJobs({
        limit: JOBS_PER_PAGE,
        page: companyJobsPage,
        id: job?.data?.company_id || ''
      }),
    enabled: value === '1' && !!job?.data?.company_id && hasMoreJobs
  })

  // ==================== DERIVED DATA ====================
  const companyJobs: CompanyJob[] = companyJobsData?.jobs ?? []
  const visibleJobs = companyJobs.slice(0, visibleCount)
  const hasMoreToShow = visibleCount < companyJobs.length
  console.log(companyJobsData, 'Company details')

  // ==================== INFINITE SCROLL ====================
  React.useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) {
          setVisibleCount(prev =>
            Math.min(prev + LOAD_MORE_COUNT, companyJobs.length)
          )
        }
      },
      { threshold: 0.1 }
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [companyJobs.length])

  // ==================== QUERY KEY (shared by all mutations) ====================
  const companyJobsQueryKey = ['company-jobs', companyId, companyJobsPage]

  // ==================== APPLY JOB MUTATION ====================
  const applyJobMutation = useMutation({
    mutationFn: async (jobId: string) => {
      await ensureValidToken()
      return applyJob({ id: jobId })
    },

    onMutate: async (jobId: string) => {
      setApplyingJobIds(prev => new Set(prev).add(jobId))

      await queryClient.cancelQueries({
        queryKey: companyJobsQueryKey
      })

      const previousData = queryClient.getQueryData<any>(companyJobsQueryKey)

      setJobsState(prev => {
        const existingJob = companyJobs.find(j => j.id === jobId)
        return {
          ...prev,
          [jobId]: {
            saved_jobs:
              prev[jobId]?.saved_jobs ?? existingJob?.saved_jobs ?? '0',
            applied_jobs: '1'
          }
        }
      })

      queryClient.setQueryData(companyJobsQueryKey, (old: any) => {
        if (!old?.jobs) return old
        return {
          ...old,
          jobs: old.jobs.map((j: any) =>
            j.id === jobId ? { ...j, applied_jobs: '1' } : j
          )
        }
      })

      return { previousData, jobId }
    },

    onSuccess: (_, jobId) => {
      setApplyingJobIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(jobId)
        return newSet
      })

      toast.success('Job applied successfully!')

      queryClient.invalidateQueries({ queryKey: ['applied-jobs'] })
      queryClient.invalidateQueries({ queryKey: companyJobsQueryKey })
    },

    onError: (error: any, jobId, context: any) => {
      if (isUnauthenticatedError(error)) openGate('apply for this job')
      setApplyingJobIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(jobId)
        return newSet
      })

      setJobsState(prev => {
        const existingJob = companyJobs.find(j => j.id === jobId)
        return {
          ...prev,
          [jobId]: {
            saved_jobs:
              prev[jobId]?.saved_jobs ?? existingJob?.saved_jobs ?? '0',
            applied_jobs: '0'
          }
        }
      })

      if (context?.previousData) {
        queryClient.setQueryData(companyJobsQueryKey, context.previousData)
      }

      showRequestError(error, 'Failed to apply for job')
      console.error('Apply job error:', error.message)
    }
  })

  // ==================== EVENT HANDLERS ====================
  const handleJobClick = (job: CompanyJob) => {
    // console.log('Job clicked:', job)
  }

  // CV gate now lives on the Job Details page (where applying happens). The
  // modal is kept mounted but is no longer triggered from the company page.
  const { gateModal: applyGateModal } = useApplyGate()
  const { ensureAuthed, openGate, gateModal: authGateModal } = useAuthGate()
  const { toggleSave, savingJobIds } = useSaveJob({ ensureAuthed, openGate })

  // Applying is only allowed from a job's own Details page now, so this opens
  // that page; the CV gate + apply live inside Job Details.
  const handleCompanyJobApply = (companyJob: CompanyJob) => {
    if (!companyJob?.id) return
    router.push(`/jobs/${companyJob.id}`)
  }

  // FIX: Fall back to the prop when there are no jobs (empty jobs array has no company_name)
  const companyName =
    companyJobsData?.jobs?.[0]?.company_name || companyNameProp || ''

  // ==================== RENDER ====================
  if (
    !companyJobsLoading &&
    (!companyJobsData?.count || companyJobsData.count === 0)
  )
    return null

  return (
    <div
      id='opportunities-section'
      className={companystyles.company_bottom_tab_section}
    >
      <Box sx={{ width: '100%', typography: 'body1' }}>
        <TabContext value={value}>
          <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <TabList
              className={companystyles.company_bottom_tab_box}
              onChange={handleChange}
            >
              <Tab
                label={`Jobs at ${companyName} (${
                  companyJobsData?.count || 0
                })`}
                value='1'
                className={companystyles.company_bottom_tab_name}
              />
            </TabList>
          </Box>

          {/* ============ TAB 1 ============ */}
          <TabPanel
            value='1'
            className={companystyles.company_other_oppurtunities}
          >
            <div className={companystyles.company_other_oppurtunities_inner}>
              <div
                className={`${JobStyles.jobListing_more_jobs_card_wrapper} scrollbar-hide`}
                style={{ overflowX: 'hidden', overflowY: 'auto' }}
                ref={setScrollContainer}
              >
                {companyJobsError && (
                  <div className='text-center py-8 text-red-500'>
                    Failed to load jobs
                  </div>
                )}

                {!companyJobsLoading && companyJobs.length === 0 && (
                  <div className='text-center py-8'>
                    <p className='text-gray-400'>No jobs available</p>
                  </div>
                )}

                <div className={companystyles.jobListing_more_jobs_cards}>
                  {visibleJobs.map(companyJob => {
                    // The backend sends '1' or 1.
                    const isSaved = String(companyJob.saved_jobs) === '1'
                    return (
                      <div key={companyJob.id} className='col-lg-6'>
                        <JobCard
                          job={companyJob}
                          isLight={isLight}
                          isSaved={isSaved}
                          isSaveBusy={savingJobIds.includes(companyJob.id)}
                          onCardClick={() => {
                            handleJobClick(companyJob)
                            saveBeforeNavigate()
                            router.push(`/jobs/${companyJob.id}`)
                          }}
                          onCompanyClick={companyId =>
                            router.push(`/company/${companyId}`)
                          }
                          onToggleSave={() => toggleSave(companyJob.id, isSaved)}
                          onPrimaryAction={() => handleCompanyJobApply(companyJob)}
                        />
                      </div>
                    )
                  })}
                </div>

                {hasMoreToShow && (
                  <div
                    ref={sentinelRef}
                    className='flex items-center justify-center py-6'
                  >
                    <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500' />
                  </div>
                )}

                {companyJobsLoading && (
                  <div className='flex items-center justify-center py-6'>
                    <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500' />
                  </div>
                )}
              </div>
            </div>
          </TabPanel>
        </TabContext>
      </Box>
      {applyGateModal}
      {authGateModal}
    </div>
  )
}

export default BottomTabSection
