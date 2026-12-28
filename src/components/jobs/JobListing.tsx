/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
'use client'

import {
  Search,
  Home,
  Users,
  MessageCircle,
  Bell,
  Briefcase,
  Bookmark,
  Star,
  CircleCheck,
  Sparkles,
  LoaderCircle,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'

import {
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient
} from '@tanstack/react-query'
// OPTIMIZED
import {
  fetchJobs,
  fetchRecomendedJobs,
  fetchSavedJobs,
  fetchFeaturedJobs,
  fetchAppliedJobs,
  fetchFilterList,
  applyJob
} from '@/services/jobs.services'
import styles from '@/moduleCss/jobs.module.css'
import styleSheet from '@/_assets/style/style.module.css'
import { useUserProfile } from '@/app/hooks/useUserProfile'
import DefaultJobProfile from '../../../public/images/DefaultJobImage.svg'
import Image from 'next/image'
import UserDefaultImg from '../../../public/profile/default_user_icon.png'
import Tooltip from '@mui/material/Tooltip'
import React from 'react'
import SortByPills, { DEFAULT_SORT_GROUPS } from '../commonUI/SortByPills'
import FilterSortTrigger from '../commonUI/FilterSortTrigger'
import FilterSortModal, { FilterSection } from '../commonUI/FilterSortModal'
import JobCardSkeleton from '../commonUI/loaders/skeletons/JobCardSkeleton'
import { toast } from 'react-toastify'
import { blockIfOffline, showRequestError } from '@/lib/offlineToast'
import { getRequestErrorMessage } from '@/lib/networkError'
import { toSearchTerm, uniqueJobs, writeSearchToUrl } from '@/lib/jobList'
import { useSaveJob } from '@/app/hooks/useSaveJob'
import JobListItem from './JobListItem'
import LoadMoreError from '../home/LoadMoreError'
import mainstyles from '@/moduleCss/jobDetails.module.css'
import { formatDistanceToNow } from 'date-fns/formatDistanceToNow'
// import LogOutModal from "../commonUI/LogOutModal";
import ConfirmModal from '../commonUI/ConfirmModal'
import { useApplyGate } from '@/app/hooks/useApplyGate'
import { useAuthGate } from '@/app/hooks/useAuthGate'
import { isUnauthenticatedError } from '@/lib/authError'
import { useHasSession } from '@/app/hooks/useHasSession'
import { ensureValidToken } from '@/lib/tokenManager'
import Avatar from '../commonUI/Avatar'
import ProfileCardsmall from '../commonUI/ProfileCardsmall'
import RecommendedInfoTooltip from '../commonUI/RecommendedInfoTooltip'
import BriefcaseIcon from '../commonUI/icons/BriefcaseIcon'
import { useListingPreserve } from '@/app/hooks/useListingPreserve'
import { useListingState } from '@/app/hooks/useListingState'
import { useTheme } from '@/context/ThemeContext'
import { IoBriefcaseOutline } from 'react-icons/io5'
import EmptyStateIcon from '@/components/commonUI/EmptyStateIcon'
import { useFitEmptyState } from '@/app/hooks/useFitEmptyState'

type TabType = 'all' | 'featured' | 'saved' | 'recommended' | 'latest'

/**
 * Sidebar tab icon — outline normally, solid once the tab is active. lucide
 * ships stroked paths with `fill: none`, so the filled variant is the same
 * glyph with `fill: currentColor`; colour is inherited from the button, which
 * keeps both themes correct without a second icon set.
 *
 * CircleCheck is the exception: filling its disc would swallow the tick, since
 * both are drawn in currentColor. `knockout` restores the tick by stroking it
 * in the page colour instead.
 */
const TabIcon = ({
  icon: Icon,
  active,
  knockout
}: {
  icon: LucideIcon
  active: boolean
  knockout?: string
}) => (
  <Icon
    size={16}
    className='shrink-0'
    aria-hidden='true'
    fill={active ? 'currentColor' : 'none'}
    {...(active && knockout ? { stroke: knockout } : {})}
  />
)

const JobListing = () => {
  const [showFiltersModal, setShowFiltersModal] = useState(false)
  const [applyConfirmModal, setApplyConfirmModal] = useState<{
    jobId: string
    title: string
  } | null>(null)
  const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'
  // Empty-state block sized to fit the window (no scroll on an empty page).
  const fitEmptyRef = useFitEmptyState<HTMLDivElement>()

  // Persist UI state across back-navigation from /jobs/<id>. Local state is
  // seeded from the persisted blob on first render and mirrored back on
  // change via the single effect below.
  const [persisted, setPersisted] = useListingState('job-list', {
    activeTab: 'all' as TabType,
    showAppliedJobs: false,
    // Per-tab filter + sort slots, keyed by tab ('all' | 'featured' | 'saved' |
    // 'recommended' | 'latest' | 'applied'). Each tab remembers its own filter
    // selection + sort independently; persisted so it survives tab switches and
    // back-navigation until the user clears it (Clear All) or logs out.
    filtersByTab: {} as Record<
      string,
      {
        company_id: string[]
        jobsector: string[]
        employment_type: string[]
        job_location: string[]
      }
    >,
    sortByTab: {} as Record<string, string>,
    serverSearchInput: '',
    // Client-search text per tab (featured / recommended / saved / applied).
    clientSearchByTab: {} as Record<string, string>,
  })

  // `?q=` is the search of the All tab. An address that has one wins over
  // whatever this browser tab searched before.
  const searchParams = useSearchParams()
  const urlSearchQuery = searchParams.get('q') || ''
  const initialTab: TabType = urlSearchQuery ? 'all' : persisted.activeTab
  const initialShowApplied = !urlSearchQuery && persisted.showAppliedJobs
  const initialSearch = urlSearchQuery || persisted.serverSearchInput

  const [activeTab, setActiveTab] = useState<TabType>(initialTab)
  const [showAppliedJobs, setShowAppliedJobs] = useState(initialShowApplied)
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null)

  // ---- Per-tab filter + sort state ----------------------------------------
  // Each tab keeps its own filter selection + sort in a map keyed by the active
  // tab. `selectedFilters` / `sortBy` below are the *derived* values for the
  // active tab, so every existing read stays per-tab automatically and the
  // active tab's list filters by its own saved filter.
  const [filtersByTab, setFiltersByTab] = useState<
    Record<
      string,
      {
        company_id: string[]
        jobsector: string[]
        employment_type: string[]
        job_location: string[]
      }
    >
  >(persisted.filtersByTab || {})
  const [sortByTab, setSortByTab] = useState<Record<string, string>>(
    persisted.sortByTab || {}
  )

  const currentTabKey = showAppliedJobs ? 'applied' : activeTab

  // Stable empty-filter object so tabs with no saved filter keep a constant
  // reference across renders (prevents the client-filter memos from recomputing
  // on every render).
  const emptyFilters = useMemo(
    () => ({
      company_id: [] as string[],
      jobsector: [] as string[],
      employment_type: [] as string[],
      job_location: [] as string[],
    }),
    []
  )

  const selectedFilters = filtersByTab[currentTabKey] ?? emptyFilters
  const sortBy = sortByTab[currentTabKey] ?? 'recently_added'

  const setSelectedFilters = useCallback(
    (
      next:
        | typeof emptyFilters
        | ((prev: typeof emptyFilters) => typeof emptyFilters)
    ) => {
      setFiltersByTab(prev => {
        const cur = prev[currentTabKey] ?? {
          company_id: [],
          jobsector: [],
          employment_type: [],
          job_location: [],
        }
        const value = typeof next === 'function' ? (next as any)(cur) : next
        return { ...prev, [currentTabKey]: value }
      })
    },
    [currentTabKey]
  )

  const setSortBy = useCallback(
    (next: string | ((prev: string) => string)) => {
      setSortByTab(prev => {
        const cur = prev[currentTabKey] ?? 'recently_added'
        const value = typeof next === 'function' ? (next as any)(cur) : next
        return { ...prev, [currentTabKey]: value }
      })
    },
    [currentTabKey]
  )

  // A tab counts as "filtered" when it has any filter selected OR a non-default
  // sort (mirrors the Clear All visibility). Drives whether the Filter/Sort
  // panel opens for a tab: filtered tabs open it, unfiltered tabs stay closed.
  const tabHasFilter = useCallback(
    (tabKey: string) => {
      const f = filtersByTab[tabKey] ?? emptyFilters
      const s = sortByTab[tabKey] ?? 'recently_added'
      return (
        f.company_id.length > 0 ||
        f.jobsector.length > 0 ||
        f.employment_type.length > 0 ||
        f.job_location.length > 0 ||
        s !== 'recently_added'
      )
    },
    [filtersByTab, sortByTab, emptyFilters]
  )

  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: hasSession } = useHasSession()

  const { saveBeforeNavigate, setScrollContainer, resetScroll } =
    // A reload starts at the top, like the tab, search and filters do.
    useListingPreserve('job-list', { resetOnReload: true })

  const [serverSearchInput, setServerSearchInput] = useState(initialSearch)
  // The term the All list is really searched by: follows the text after 500 ms.
  const [serverSearch, setServerSearch] = useState(() =>
    toSearchTerm(initialSearch)
  )
  // Each client-search tab remembers its own search text, so switching tabs
  // never erases another tab's keyword. `clientSearchInput` is the active
  // tab's text (same name as before, so every existing read stays per-tab).
  const [clientSearchByTab, setClientSearchByTab] = useState<Record<string, string>>(
    persisted.clientSearchByTab || {}
  )
  const clientSearchInput = clientSearchByTab[currentTabKey] ?? ''
  const setClientSearchInput = useCallback(
    (value: string) =>
      setClientSearchByTab(prev => ({ ...prev, [currentTabKey]: value })),
    [currentTabKey]
  )
  // The Filter/Sort panel (+ Clear All) is open ONLY for a tab that actually has
  // a filter / non-default sort applied; tabs with nothing applied stay closed.
  // Seeded from the initial tab's saved filter so a filtered tab reopens the
  // panel on reload while an unfiltered tab stays closed. It is re-derived on
  // every tab switch (see handleTabChange / the Applied toggle).
  const [isFilterOpen, setIsFilterOpen] = useState(() => {
    const initTab = initialShowApplied ? 'applied' : initialTab
    const f = persisted.filtersByTab?.[initTab]
    const s = persisted.sortByTab?.[initTab]
    return Boolean(
      (f &&
        (f.company_id.length > 0 ||
          f.jobsector.length > 0 ||
          f.employment_type.length > 0 ||
          f.job_location.length > 0)) ||
        (s && s !== 'recently_added')
    )
  })

  useEffect(() => {
    setPersisted({
      activeTab,
      showAppliedJobs,
      filtersByTab,
      sortByTab,
      serverSearchInput,
      clientSearchByTab,
    })
  }, [activeTab, showAppliedJobs, filtersByTab, sortByTab, serverSearchInput, clientSearchByTab, setPersisted])

  const isAllTab = activeTab === 'all' && !showAppliedJobs

  useEffect(() => {
    const timer = setTimeout(
      () => setServerSearch(toSearchTerm(serverSearchInput)),
      500
    )
    return () => clearTimeout(timer)
  }, [serverSearchInput])

  const isSearchPending = toSearchTerm(serverSearchInput) !== serverSearch

  // Sets the All search at once, without waiting for the typing pause.
  const applyServerSearch = useCallback((text: string) => {
    setServerSearchInput(text)
    setServerSearch(toSearchTerm(text))
  }, [])

  // The Saved / Recommended / Applied services unwrap one extra level
  // (`res.data.data`) while the public jobs service returns the full body
  // (`res.data`). Read each list page's `result` / `total_count` tolerant to
  // BOTH nestings so these strict lists render regardless of the exact backend
  // envelope shape (a single source of truth instead of `page?.data?.result`
  // scattered everywhere). Anonymous users never reach here — the queries are
  // gated on `hasSession === true`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pageResult = (page: any): any[] =>
    page?.data?.result ?? page?.result ?? []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pageTotalCount = (page: any): number =>
    page?.data?.total_count ?? page?.total_count ?? 0

  /* ---------------- USER PROFILE ---------------- */
  const { data: userProfile } = useUserProfile()

  /* ===================== SEARCH <-> URL ===================== */
  // The search that the address bar is known to hold. It tells our own change of
  // the address from one made by Back / Forward or a link.
  const urlTerm = useRef(toSearchTerm(urlSearchQuery))

  // Back, Forward or a link changed the address: the page follows it.
  useEffect(() => {
    // The address itself: the hook can be one step behind a quick change.
    const text = new URLSearchParams(window.location.search).get('q') || ''
    const term = toSearchTerm(text)
    if (term === urlTerm.current) return
    urlTerm.current = term
    if (term) {
      setShowAppliedJobs(false)
      setActiveTab('all')
      if (!isAllTab) setIsFilterOpen(tabHasFilter('all'))
      applyServerSearch(text)
    } else if (isAllTab) {
      applyServerSearch('')
    }
    // Only when the address changes, not when the tab does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearchQuery])

  // The search or the tab changed: the address follows, once per change, so that
  // Back goes through the searches and then leaves the page. A search restored
  // while the page opens is no step of its own.
  const pageOpened = useRef(false)
  useEffect(() => {
    const mode = pageOpened.current ? 'push' : 'replace'
    pageOpened.current = true
    const term = isAllTab ? serverSearch : ''
    if (term === urlTerm.current) return
    urlTerm.current = term
    writeSearchToUrl(term, mode)
  }, [isAllTab, serverSearch])

  // The All list has its own filters and sort, whatever tab is open.
  const allTabFilters = filtersByTab['all'] ?? emptyFilters
  const allTabSortBy = sortByTab['all'] ?? 'recently_added'

  // Another list than before (tab, search, filter or sort): start at its top.
  // Not on the first render, where Back restores the position.
  const listId = JSON.stringify([
    currentTabKey,
    isAllTab ? serverSearch : clientSearchInput,
    selectedFilters,
    sortBy
  ])
  const shownListId = useRef(listId)
  useEffect(() => {
    if (shownListId.current === listId) return
    shownListId.current = listId
    resetScroll()
  }, [listId, resetScroll])

  const arrayToCommaSeparatedString = (arr: string[]): string | undefined => {
    if (!arr || arr.length === 0) return undefined
    return arr.join(', ')
  }

  /* ===================== APPLY JOB MUTATION - OPTIMIZED ===================== */
  const applyJobMutation = useMutation({
    mutationFn: async (jobId: string) => {
      await ensureValidToken()
      return applyJob({ id: jobId })
    },
    onMutate: async jobId => {
      setApplyingJobId(jobId)

      // Cancel ongoing fetches only for affected tabs
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['jobs'] }),
        queryClient.cancelQueries({ queryKey: ['applied-jobs'] })
      ])

      // Update applied-jobs query optimistically by adding the job
      queryClient.setQueryData(['applied-jobs'], (old: any) => {
        if (!old) return old
        const allJobsData = queryClient.getQueryData([
          'jobs',
          { search: urlSearchQuery }
        ]) as any
        const recommendedJobsData = queryClient.getQueryData([
          'recommended-jobs'
        ]) as any

        let jobToAdd = null

        if (allJobsData?.pages) {
          for (const page of allJobsData.pages) {
            const found = page?.data?.result?.find((j: any) => j.id === jobId)
            if (found) {
              jobToAdd = { ...found, applied_jobs: 1 }
              break
            }
          }
        }

        if (!jobToAdd && recommendedJobsData?.pages) {
          for (const page of recommendedJobsData.pages) {
            const found = page?.data?.result?.find((j: any) => j.id === jobId)
            if (found) {
              jobToAdd = { ...found, applied_jobs: 1 }
              break
            }
          }
        }

        if (jobToAdd && old.pages) {
          const newPages = [...old.pages]
          if (newPages[0]?.data?.result) {
            newPages[0] = {
              ...newPages[0],
              data: {
                ...newPages[0].data,
                result: [jobToAdd, ...newPages[0].data.result],
                total_count: (newPages[0].data.total_count || 0) + 1
              }
            }
          }
          return { ...old, pages: newPages }
        }
        return old
      })

      // Update jobs query optimistically(29th jan)
      const markAppliedOnly = (old: any) => {
        if (!old?.pages) return old

        return {
          ...old,
          pages: old.pages.map((page: any) => ({
            ...page,
            data: {
              ...page.data,
              result: page.data.result?.map((job: any) =>
                job.id === jobId ? { ...job, applied_jobs: 1 } : job
              )
            }
          }))
        }
      }

      const updateAppliedFlag = (old: any) => {
        if (!old?.pages) return old
        const newPages = old.pages.map((page: any, index: number) => {
          if (!page?.data?.result) return page
          return {
            ...page,
            data: {
              ...page.data,
              result: page.data.result.map((job: any) =>
                job.id === jobId ? { ...job, applied_jobs: 1 } : job
              )
              // Only increment count on first page
              // total_count: index === 0 ? (page.data.total_count || 0) + 1 : page.data.total_count
            }
          }
        })
        return { ...old, pages: newPages }
      }

      // Update applied flag optimistically for all jobs queries
      const jobsQueries = queryClient.getQueriesData({ queryKey: ['jobs'] })
      jobsQueries.forEach(([queryKey, data]) => {
        if (data) {
          queryClient.setQueryData(queryKey, updateAppliedFlag)
        }
      })

      // queryClient.setQueryData(['applied-jobs'], updateAppliedFlag)
      // queryClient.setQueryData(['recommended-jobs'], updateAppliedFlag)
      // queryClient.setQueryData(['recommended-jobs-top'], updateAppliedFlag)

      // Mark applied flag ONLY (no count change) (29th jan)
      queryClient.setQueriesData({ queryKey: ['jobs'] }, markAppliedOnly)
      queryClient.setQueryData(['recommended-jobs'], markAppliedOnly)
      // queryClient.setQueryData(["recommended-jobs-top"], markAppliedOnly);

      queryClient.setQueryData(
        ['recommended-jobs-top', { limit: 3, page: 1 }],
        (old: any) => {
          if (!old?.data?.result) return old
          return {
            ...old,
            data: {
              ...old.data,
              result: old.data.result.map((job: any) =>
                job.id === jobId ? { ...job, applied_jobs: 1 } : job
              )
            }
          }
        }
      )

      return { jobId }
    },
    onSuccess: () => {
      toast.success('Job applied successfully!')
      setApplyingJobId(null)
      // Only refetch applied jobs tab
      queryClient.invalidateQueries({ queryKey: ['jobs', { tab: 'applied' }] })
      queryClient.invalidateQueries({ queryKey: ['applied-jobs'] })
      // toast.success("Job application submitted successfully!");
    },
    onError: (error: any, jobId) => {
      if (isUnauthenticatedError(error)) openGate('apply for this job')
      setApplyingJobId(null)
      // Revert optimistic updates
      const revertAppliedFlag = (old: any) => {
        if (!old?.pages) return old
        const newPages = old.pages.map((page: any) => {
          if (!page?.data?.result) return page
          return {
            ...page,
            data: {
              ...page.data,
              result: page.data.result.map((job: any) =>
                job.id === jobId ? { ...job, applied_jobs: 0 } : job
              )
            }
          }
        })
        return { ...old, pages: newPages }
      }

      const jobsQueries = queryClient.getQueriesData({ queryKey: ['jobs'] })
      jobsQueries.forEach(([queryKey, data]) => {
        if (data) {
          queryClient.setQueryData(queryKey, revertAppliedFlag)
        }
      })

      queryClient.setQueryData(['applied-jobs'], revertAppliedFlag)
      queryClient.setQueryData(['recommended-jobs'], revertAppliedFlag)
      // queryClient.setQueryData(["recommended-jobs-top"], revertAppliedFlag);

      queryClient.setQueryData(
        ['recommended-jobs-top', { limit: 3, page: 1 }],
        (old: any) => {
          if (!old?.data?.result) return old
          return {
            ...old,
            data: {
              ...old.data,
              result: old.data.result.map((job: any) =>
                job.id === jobId ? { ...job, applied_jobs: 0 } : job
              )
            }
          }
        }
      )

      showRequestError(error, `Failed to apply for job: ${error.message}`)
    }

    // onSettled: () => {
    //   setApplyingJobId(null);

    //   // Refetch clean data instead of corrupting cache
    //   queryClient.invalidateQueries({ queryKey: ["applied-jobs"] });
    //   queryClient.invalidateQueries({ queryKey: ["jobs"] });
    //   queryClient.invalidateQueries({ queryKey: ["recommended-jobs"] });
    //   queryClient.invalidateQueries({ queryKey: ["recommended-jobs-top"] });
    // },
  })

  /* ---------------- FILTER LIST QUERY ---------------- */
  const { data: filterListData } = useQuery({
    queryKey: ['filter-list'],
    queryFn: fetchFilterList,
    enabled: true,
    staleTime: 1000 * 60 * 30, // 30 minutes instead of 5
    gcTime: 1000 * 60 * 60 // 1 hour cache
  })

  // console.log(
  //   'Filter List Data------------------------------>:',
  //   filterListData
  // )

  /* ---------------- ALL JOBS COUNT (unfiltered, for sidebar) ---------------- */
  const { data: allJobsCountData } = useQuery({
    queryKey: ['all-jobs-count'],
    queryFn: () => fetchJobs({ limit: 1, page: 1 }),
    staleTime: 1000 * 60 * 5,
    refetchOnMount: 'always',
  })

  /* ---------------- ALL JOBS WITH INFINITE SCROLL & SERVER SEARCH ---------------- */
  const {
    data: jobsData,
    isLoading: jobsLoading,
    error: jobsError,
    isError: jobsRequestFailed,
    isPaused: jobsPaused,
    isFetchNextPageError,
    refetch: refetchJobs,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage
  } = useInfiniteQuery({
    queryKey: [
      'jobs',
      {
        search: serverSearch,
        filters: allTabFilters,
        sortBy: allTabSortBy,
      }
    ],
    queryFn: async ({ pageParam = 1 }) => {
      // Sectors and types are kept by their label; the backend wants its own ids.
      // Without the list of them the filter would silently be left out.
      const needsIds =
        allTabFilters.jobsector.length > 0 ||
        allTabFilters.employment_type.length > 0
      const lists: any = needsIds
        ? (await queryClient.ensureQueryData({
            queryKey: ['filter-list'],
            queryFn: fetchFilterList
          }))?.data
        : undefined
      return fetchJobs({
        limit: 10,
        page: pageParam,
        search_text: serverSearch,
        company_id: arrayToCommaSeparatedString(allTabFilters.company_id),
        job_sector_id: arrayToCommaSeparatedString(
          allTabFilters.jobsector
            .map(name => {
              const match = lists?.jobsector?.find(
                (s: any) => (s.name ?? s) === name
              )
              return match?.id != null ? String(match.id) : null
            })
            .filter((id): id is string => Boolean(id))
        ),
        employment_type: arrayToCommaSeparatedString(
          allTabFilters.employment_type
            .map(label => {
              const match = lists?.employment_type?.find(
                (et: any) => (et.label || et) === label
              )
              return match?.name ?? null
            })
            .filter((name): name is string => Boolean(name))
        ),
        job_location: arrayToCommaSeparatedString(allTabFilters.job_location),
        sort_by: allTabSortBy,
      })
    },
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = lastPage?.data?.total_count || 0
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1
  })

  /* ---------------- RECOMMENDED JOBS WITH INFINITE SCROLL ---------------- */
  const {
    data: recommendedData,
    isLoading: recommendedLoading,
    hasNextPage: recommendedHasNextPage,
    fetchNextPage: recommendedFetchNextPage,
    isFetchingNextPage: recommendedIsFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ['recommended-jobs'],
    // Recommendations are a soft-auth (public) read now — fetch for anonymous
    // visitors too, not only when signed in.
    enabled: true,
    queryFn: ({ pageParam = 1 }) =>
      fetchRecomendedJobs({ limit: 10, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = pageTotalCount(lastPage)
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1
  })

  /* ---------------- FEATURED JOBS WITH INFINITE SCROLL ---------------- */
  const {
    data: featuredData,
    isLoading: featuredLoading,
    hasNextPage: featuredHasNextPage,
    fetchNextPage: featuredFetchNextPage,
    isFetchingNextPage: featuredIsFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ['featured-jobs'],
    // Featured is now a soft-auth (public) read — fetch for anonymous visitors
    // too, like Recommended. (Saved / Applied below stay gated on hasSession —
    // those are genuinely user-specific lists.)
    enabled: true,
    queryFn: ({ pageParam = 1 }) =>
      fetchFeaturedJobs({ limit: 10, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = pageTotalCount(lastPage)
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1
  })

  /* ---------------- SAVED JOBS WITH INFINITE SCROLL ---------------- */
  const {
    data: savedData,
    isLoading: savedLoading,
    hasNextPage: savedHasNextPage,
    fetchNextPage: savedFetchNextPage,
    isFetchingNextPage: savedIsFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ['saved-jobs'],
    enabled: hasSession === true,
    queryFn: ({ pageParam = 1 }) =>
      fetchSavedJobs({ limit: 10, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = pageTotalCount(lastPage)
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1
  })

  /* ---------------- APPLIED JOBS WITH INFINITE SCROLL ---------------- */
  const {
    data: appliedData,
    isLoading: appliedLoading,
    hasNextPage: appliedHasNextPage,
    fetchNextPage: appliedFetchNextPage,
    isFetchingNextPage: appliedIsFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ['applied-jobs'],
    queryFn: ({ pageParam = 1 }) =>
      fetchAppliedJobs({ limit: 10, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = pageTotalCount(lastPage)
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1,
    enabled: hasSession === true
  })

  // Recommended / Saved / Applied are filtered & sorted client-side, so the
  // visible list is only ever as complete as the pages already fetched. When
  // the user has an active search / filter / sort on one of these tabs, pull
  // every remaining page so the filter applies across the full dataset rather
  // than just the first page.
  const hasActiveClientFilters = useMemo(() => {
    const filtersActive =
      selectedFilters.company_id.length > 0 ||
      selectedFilters.jobsector.length > 0 ||
      selectedFilters.employment_type.length > 0 ||
      selectedFilters.job_location.length > 0
    const sortActive = sortBy && sortBy !== 'recently_added'
    const searchActive = clientSearchInput.trim().length > 0
    return Boolean(filtersActive || sortActive || searchActive)
  }, [selectedFilters, sortBy, clientSearchInput])

  useEffect(() => {
    if (!hasActiveClientFilters) return
    const currentTab = showAppliedJobs ? 'applied' : activeTab
    if (
      currentTab === 'recommended' &&
      recommendedHasNextPage &&
      !recommendedIsFetchingNextPage
    ) {
      recommendedFetchNextPage()
    } else if (
      currentTab === 'featured' &&
      featuredHasNextPage &&
      !featuredIsFetchingNextPage
    ) {
      featuredFetchNextPage()
    } else if (
      currentTab === 'saved' &&
      savedHasNextPage &&
      !savedIsFetchingNextPage
    ) {
      savedFetchNextPage()
    } else if (
      currentTab === 'applied' &&
      appliedHasNextPage &&
      !appliedIsFetchingNextPage
    ) {
      appliedFetchNextPage()
    }
  }, [
    hasActiveClientFilters,
    activeTab,
    showAppliedJobs,
    recommendedHasNextPage,
    recommendedIsFetchingNextPage,
    recommendedFetchNextPage,
    featuredHasNextPage,
    featuredIsFetchingNextPage,
    featuredFetchNextPage,
    savedHasNextPage,
    savedIsFetchingNextPage,
    savedFetchNextPage,
    appliedHasNextPage,
    appliedIsFetchingNextPage,
    appliedFetchNextPage,
  ])

  /* ---------------- TOP PICKS (LIMITED TO 3) ---------------- */
  const { data: topPicksData } = useQuery({
    queryKey: ['recommended-jobs-top', { limit: 3, page: 1 }],
    queryFn: () => fetchRecomendedJobs({ limit: 3, page: 1 }),
    // Soft-auth (public) read — works for anonymous visitors too.
    enabled: true,
    staleTime: 1000 * 60 * 5
  })

  /* ---------------- COMPUTE SAVED JOB IDS FROM SAVED DATA ---------------- */
  const savedJobIds = useMemo(() => {
    const ids = new Set<string>()
    if (savedData?.pages) {
      savedData.pages.forEach(page => {
        pageResult(page).forEach((job: any) => {
          ids.add(job.id)
        })
      })
    }
    return ids
  }, [savedData])

  /* ---------------- COMPUTE APPLIED JOB IDS FROM APPLIED DATA ---------------- */
  const appliedJobIds = useMemo(() => {
    const ids = new Set<string>()
    if (appliedData?.pages) {
      appliedData.pages.forEach(page => {
        pageResult(page).forEach((job: any) => {
          ids.add(job.id)
        })
      })
    }
    return ids
  }, [appliedData])

  /* ---------------- INTERSECTION OBSERVER FOR INFINITE SCROLL ---------------- */
  const observerTarget = useRef<HTMLDivElement>(null)

  // All tab. Re-created after every page, so pages keep loading until the column
  // is full. After a failure the user decides to retry.
  useEffect(() => {
    const target = observerTarget.current
    if (
      !target ||
      !isAllTab ||
      !hasNextPage ||
      isFetchingNextPage ||
      isFetchNextPageError ||
      jobsPaused
    ) {
      return
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) void fetchNextPage()
      },
      { threshold: 0, rootMargin: '0px 0px 200px 0px' }
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [
    isAllTab,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    jobsPaused,
    fetchNextPage
  ])

  // The other tabs.
  useEffect(() => {
    if (!observerTarget.current || isAllTab) return

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) {
          if (
            activeTab === 'recommended' &&
            recommendedHasNextPage &&
            !recommendedIsFetchingNextPage
          ) {
            recommendedFetchNextPage()
          } else if (
            activeTab === 'featured' &&
            featuredHasNextPage &&
            !featuredIsFetchingNextPage
          ) {
            featuredFetchNextPage()
          } else if (
            activeTab === 'saved' &&
            savedHasNextPage &&
            !savedIsFetchingNextPage
          ) {
            savedFetchNextPage()
          } else if (
            showAppliedJobs &&
            appliedHasNextPage &&
            !appliedIsFetchingNextPage
          ) {
            appliedFetchNextPage()
          }
        }
      },
      { threshold: 0, rootMargin: '0px 0px 200px 0px' }
    )

    observer.observe(observerTarget.current)
    return () => observer.disconnect()
    // NOTE: dep array intentionally lean — mirrors CompaniesList.tsx pattern.
    // We exclude isFetching* flags (they would re-attach the observer the
    // moment a fetch starts and re-fire intersection, causing a cascade) and
    // exclude data/count refs. The fetching flags are still read inside the
    // callback as guards via closure; they are stable enough because the
    // observer fires on intersection events, not on every render.
    // rootMargin kept at "0px 0px 200px 0px" (pre-fetch slightly before the
    // sentinel enters the viewport) instead of CompaniesList's "0px" — this
    // preserves the existing UX of JobListing's longer scroll content.
  }, [
    activeTab,
    isAllTab,
    recommendedHasNextPage,
    featuredHasNextPage,
    savedHasNextPage,
    appliedHasNextPage,
    recommendedFetchNextPage,
    featuredFetchNextPage,
    savedFetchNextPage,
    appliedFetchNextPage
  ])

  /* ---------------- BACK-NAV SCROLL RESTORATION ---------------- */
  // Returns the loaded-pages count for the currently-visible infinite query.
  // 'latest' isn't backed by its own query yet — fall back to allJobs.
  const getActivePagesCount = useCallback(() => {
    switch (activeTab) {
      case 'featured':
        return featuredData?.pages?.length ?? 0
      case 'saved':
        return savedData?.pages?.length ?? 0
      case 'recommended':
        return recommendedData?.pages?.length ?? 0
      case 'latest':
        return jobsData?.pages?.length ?? 0
      case 'all':
      default:
        return jobsData?.pages?.length ?? 0
    }
  }, [activeTab, jobsData, featuredData, savedData, recommendedData])

  // CV gate now lives on the Job Details page (where applying happens). The
  // modal is kept mounted but is no longer triggered from the listing.
  const { gateModal: applyGateModal } = useApplyGate()
  const { ensureAuthed, openGate, gateModal: authGateModal } = useAuthGate()
  const { toggleSave, savingJobIds } = useSaveJob({ ensureAuthed, openGate })

  // Save scroll + active tab + loaded pages before navigating to a job detail.
  const navigateToJob = useCallback(
    (jobId: string) => {
      saveBeforeNavigate()
      router.push(`/jobs/${jobId}`)
    },
    [router, saveBeforeNavigate]
  )

  const navigateToCompany = useCallback(
    (companyId: string) => {
      saveBeforeNavigate()
      router.push(`/company/${companyId}`)
    },
    [router, saveBeforeNavigate]
  )

  // MOVE THIS ABOVE all useMemo hooks
  const filterJobsClientSide = (
    jobs: any[],
    searchText: string,
    filters: typeof selectedFilters
  ) => {
    const searchLower = searchText.toLowerCase()

    return jobs.filter(job => {
      const matchesSearch =
        !searchText ||
        searchText.trim().length < 2 ||
        job.title?.toLowerCase().includes(searchLower) ||
        job.company_name?.toLowerCase().includes(searchLower) ||
        job.job_sector?.toLowerCase().includes(searchLower) ||
        job.location?.some((loc: string) =>
          loc.toLowerCase().includes(searchLower)
        )

      const matchesCompany =
        !filters.company_id.length ||
        filters.company_id.includes(String(job.company_id))

      const matchesSector =
        !filters.jobsector.length || filters.jobsector.includes(job.job_sector)

      // const matchesEmploymentType =
      //   !filters.employment_type.length ||
      //   filters.employment_type.includes(job.employment_type);

      const matchesEmploymentType =
        !filters.employment_type.length ||
        filters.employment_type.some(
          selectedType => selectedType === job.employment_type
        )

      const matchesLocation =
        !filters.job_location.length ||
        job.location?.some((loc: string) => filters.job_location.includes(loc))

      return (
        matchesSearch &&
        matchesCompany &&
        matchesSector &&
        matchesEmploymentType &&
        matchesLocation
      )
    })
  }

  /* ---------------- DATA PROCESSING WITH CLIENT-SIDE FILTERING ---------------- */
  const user = userProfile?.data

  const allJobs = useMemo<any[]>(
    () =>
      uniqueJobs(jobsData?.pages.flatMap(page => page?.data?.result || []) || []),
    [jobsData]
  )
  const totalAllJobs = jobsData?.pages[0]?.data?.total_count || 0
  // Sidebar "All Jobs (n)": the jobs that match the search and filters of the All
  // tab, whatever tab is open. Once everything is loaded it is the number of
  // cards. While nothing is known (offline, failed) there is no number: "(0)"
  // would say that no jobs exist.
  const sidebarAllJobsCount: number | undefined = jobsData
    ? hasNextPage
      ? totalAllJobs
      : allJobs.length
    : allJobsCountData?.data?.total_count

  // Offline, React Query pauses a request instead of failing it.
  const jobsFailed = isAllTab && !jobsData && (jobsRequestFailed || jobsPaused)
  // (A paused request does not count as `isFetchingNextPage`.)
  const nextPagePaused = Boolean(jobsData) && jobsPaused
  const nextPageFailed =
    nextPagePaused || (isFetchNextPageError && !isFetchingNextPage)
  const retryJobs = () => {
    if (blockIfOffline()) return
    void (jobsData ? fetchNextPage() : refetchJobs())
  }

  const allRecommendedJobs =
    recommendedData?.pages.flatMap(page => pageResult(page)) || []
  const totalRecommendedJobs = pageTotalCount(recommendedData?.pages[0])

  const filteredRecommendedJobs = useMemo(() => {
    return filterJobsClientSide(
      allRecommendedJobs,
      clientSearchInput,
      selectedFilters
    )
  }, [allRecommendedJobs, clientSearchInput, selectedFilters])

  const allFeaturedJobs =
    featuredData?.pages.flatMap(page => pageResult(page)) || []
  const totalFeaturedJobs = pageTotalCount(featuredData?.pages[0])

  const filteredFeaturedJobs = useMemo(() => {
    return filterJobsClientSide(
      allFeaturedJobs,
      clientSearchInput,
      selectedFilters
    )
  }, [allFeaturedJobs, clientSearchInput, selectedFilters])

  const allSavedJobs =
    savedData?.pages.flatMap(page => pageResult(page)) || []
  const totalSavedJobs = pageTotalCount(savedData?.pages[0])

  const filteredSavedJobs = useMemo(() => {
    return filterJobsClientSide(
      allSavedJobs,
      clientSearchInput,
      selectedFilters
    )
  }, [allSavedJobs, clientSearchInput, selectedFilters])

  /* ---------------- APPLIED JOBS FILTERING ---------------- */
  const allAppliedJobs =
    appliedData?.pages.flatMap(page => pageResult(page)) || []
  const totalAppliedJobs = pageTotalCount(appliedData?.pages?.[0])

  const filteredAppliedJobs = useMemo(() => {
    return filterJobsClientSide(
      allAppliedJobs,
      clientSearchInput,
      selectedFilters
    )
  }, [allAppliedJobs, clientSearchInput, selectedFilters])

  // Per-tab sidebar count: when a tab has its own saved filter (or, for the
  // active tab, an active search) show the filtered result count so the left-
  // side number stays in sync with the right-side list; otherwise show the real
  // server total. Each tab reads its OWN filter slot, so counts are independent.
  // Not known (yet): no number, because "(0)" would say that there are none.
  const sidebarCountFor = (
    list: any[],
    tabKey: string,
    data: { pages: any[] } | undefined
  ): number | undefined => {
    if (!data) {
      // Saved / Applied of a visitor: nothing is asked, and there are none.
      const ownList = tabKey === 'saved' || tabKey === 'applied'
      return ownList && hasSession === false ? 0 : undefined
    }
    const f = filtersByTab[tabKey] ?? emptyFilters
    const search = clientSearchByTab[tabKey] ?? ''
    const hasFilter =
      f.company_id.length > 0 ||
      f.jobsector.length > 0 ||
      f.employment_type.length > 0 ||
      f.job_location.length > 0 ||
      search.trim().length > 0
    return hasFilter ? filterJobsClientSide(list, search, f).length
      : pageTotalCount(data.pages[0])
  }

  const countLabel = (count?: number) =>
    count === undefined ? '' : ` (${count})`

  const allTopPicksJobs = pageResult(topPicksData)

  const filteredTopPicksJobs = useMemo(() => {
    const searchQuery =
      isAllTab ? serverSearch : clientSearchInput

    if (!searchQuery || searchQuery.length < 2) {
      return allTopPicksJobs
    }

    const searchLower = searchQuery.toLowerCase()
    return allTopPicksJobs.filter((job: any) => {
      return (
        job.title?.toLowerCase().includes(searchLower) ||
        job.company_name?.toLowerCase().includes(searchLower) ||
        job.location?.some((loc: string) =>
          loc.toLowerCase().includes(searchLower)
        ) ||
        job.job_sector?.toLowerCase().includes(searchLower)
      )
    })
  }, [allTopPicksJobs, serverSearch, clientSearchInput, isAllTab])

  // Top picks sidebar is always unfiltered
  // const filteredTopPicksJobs = useMemo(() => {
  //   return allTopPicksJobs;
  // }, [allTopPicksJobs]);

  const isLoadingMainContent =
    (activeTab === 'all' && jobsLoading) ||
    (activeTab === 'recommended' && recommendedLoading) ||
    (activeTab === 'featured' && featuredLoading) ||
    (activeTab === 'saved' && savedLoading) ||
    (showAppliedJobs && appliedLoading)

  const rawCurrentJobs = showAppliedJobs
    ? filteredAppliedJobs
    : activeTab === 'all'
    ? allJobs
    : activeTab === 'recommended'
    ? filteredRecommendedJobs
    : activeTab === 'featured'
    ? filteredFeaturedJobs
    : activeTab === 'saved'
    ? filteredSavedJobs
    : []

  // Client-side sort, only when the user picks a non-default sort on a
  // non-'all' tab. 'all' is server-sorted (sort_by is sent to the API), and
  // the default "Recently added" keeps the API's order on every tab — the API
  // ranks featured jobs first, and re-sorting by created_at here used to mix
  // them in with normal jobs and reshuffle cards as infinite-scroll pages
  // arrived.
  const currentJobs = React.useMemo(() => {
    const list = Array.isArray(rawCurrentJobs) ? [...rawCurrentJobs] : []
    const isServerSorted = activeTab === 'all' && !showAppliedJobs
    if (isServerSorted) return list
    if (sortBy === 'a_to_z') {
      list.sort((a: any, b: any) => (a.title || '').localeCompare(b.title || ''))
    } else if (sortBy === 'z_to_a') {
      list.sort((a: any, b: any) => (b.title || '').localeCompare(a.title || ''))
    }
    return list
  }, [rawCurrentJobs, sortBy, activeTab, showAppliedJobs])

  const totalJobs = showAppliedJobs
    ? totalAppliedJobs
    : activeTab === 'all'
    ? totalAllJobs
    : activeTab === 'recommended'
    ? totalRecommendedJobs
    : activeTab === 'featured'
    ? totalFeaturedJobs
    : activeTab === 'saved'
    ? totalSavedJobs
    : 0

  const isFetching = showAppliedJobs
    ? appliedIsFetchingNextPage
    : activeTab === 'all'
    ? isFetchingNextPage
    : activeTab === 'recommended'
    ? recommendedIsFetchingNextPage
    : activeTab === 'featured'
    ? featuredIsFetchingNextPage
    : activeTab === 'saved'
    ? savedIsFetchingNextPage
    : false

  const hasMore = showAppliedJobs
    ? appliedHasNextPage
    : activeTab === 'all'
    ? hasNextPage
    : activeTab === 'recommended'
    ? recommendedHasNextPage
    : activeTab === 'featured'
    ? featuredHasNextPage
    : activeTab === 'saved'
    ? savedHasNextPage
    : false

  const currentSearchQuery =
    isAllTab ? serverSearch : clientSearchInput

  /* ---------------- HANDLERS ---------------- */

  const handleTabChange = (tab: TabType) => {
    // Every tab keeps its own search text (All in serverSearchInput, the others
    // in clientSearchByTab), so nothing is cleared here. Search is cleared only
    // by the X button / Clear All — never by a tab switch.
    setShowAppliedJobs(false) // Reset applied jobs toggle when switching tabs

    // Filters / sort are NOT cleared on a sub-tab switch: each tab keeps its own
    // filter selection + sort (stored per-tab in `filtersByTab` / `sortByTab`).
    // `selectedFilters` / `sortBy` simply resolve to the destination tab's saved
    // values, and the All-tab snapshot keeps the All tab's filter — so every tab
    // shows exactly the filter the user left it with, until Clear All / logout.

    queryClient.invalidateQueries({ queryKey: ['jobs'] })

    setActiveTab(tab)

    // Open the Filter/Sort panel only if the destination tab actually has a
    // filter / non-default sort; otherwise close it — so a tab with nothing
    // applied never shows an empty panel + Clear All.
    setIsFilterOpen(tabHasFilter(tab))
  }

  // NOTE: previously this effect cancelled the ['jobs'] query whenever
  // activeTab !== 'all'. On hard-refresh from a non-'all' tab, the persisted
  // activeTab caused the cancel to fire before the in-flight request returned,
  // leaving the sidebar's "All Jobs (count)" stuck at 0 until the user clicked
  // the All Jobs tab. We need the count regardless of which tab is active, so
  // the cancel has been removed.

  const handleFilterChange = (
    filterType: keyof typeof selectedFilters,
    values: string[]
  ) => {
    setSelectedFilters(prev => ({
      ...prev,
      [filterType]: values
    }))
  }

  const clearAllFilters = () => {
    setSelectedFilters({
      company_id: [],
      jobsector: [],
      employment_type: [],
      job_location: []
    })

    // Clear only the current tab's search; other tabs keep theirs.
    if (activeTab === 'all' && !showAppliedJobs) {
      applyServerSearch('')
    } else {
      setClientSearchInput('')
    }
    setSortBy('recently_added')
  }

  const hasAnyFilterSelected = () => {
    return (
      Object.values(selectedFilters).some(filter => filter.length > 0) ||
      sortBy !== 'recently_added'
    )
  }

  const confirmApplyJob = () => {
    if (!applyConfirmModal) return
    applyJobMutation.mutate(applyConfirmModal.jobId)
    setApplyConfirmModal(null)
  }

  const cancelApplyJob = () => {
    setApplyConfirmModal(null)
  }

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value

    if (activeTab === 'all' && !showAppliedJobs) {
      setServerSearchInput(value)
    } else {
      setClientSearchInput(value)
    }
  }
  const handleClearSearch = () => {
    // Applied is activeTab 'all' + showAppliedJobs: it clears its own text below.
    if (activeTab === 'all' && !showAppliedJobs) {
      applyServerSearch('')
      return
    }

    setClientSearchInput('')
  }

  const handleAppliedJobsToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    setShowAppliedJobs(e.target.checked)
  }

  /* ---------------- SAFE EARLY RETURNS ---------------- */
  // No early return on the profile loading state: that flag depends on the
  // client-only session check, so the server always rendered the full page
  // while a late-hydrating client rendered an empty div → hydration mismatch.
  // The list already shows its own skeletons while loading.

  // if (jobsError) {
  //   return <div className='text-white'>Failed to load jobs</div>
  // }

  const displaySearchInput =
    activeTab === 'all' && !showAppliedJobs
      ? serverSearchInput
      : clientSearchInput

  // Empty-state text per tab (same wording as the mobile app). A search or an
  // active filter wins: the list is empty because of it, not because the user
  // has no saved / applied jobs.
  const isSearchingOrFiltering =
    (displaySearchInput || '').trim().length > 0 ||
    Object.values(selectedFilters).some(filter => filter.length > 0)
  const emptyText: { title: string; subtitle: string | null } =
    isSearchingOrFiltering
      ? {
          title:
            activeTab === 'featured' && !showAppliedJobs
              ? 'No featured jobs found'
              : 'No jobs found',
          subtitle: 'Try adjusting your search or filters',
        }
      : showAppliedJobs
      ? { title: 'No applied jobs yet', subtitle: 'Jobs you apply to will appear here' }
      : activeTab === 'saved'
      ? { title: 'No saved jobs yet', subtitle: 'Jobs you save will appear here' }
      : activeTab === 'recommended'
      ? { title: 'No jobs found', subtitle: null }
      : { title: 'No jobs found', subtitle: 'Try adjusting your search or filters' }

  return (
    <div className='container mx-auto px-4'>
      <div
        className={`${styles.jobListing_main_section_wrapper} max-content-height`}
      >
        <div
          className='flex flex-wrap gap-y-4 -mx-2 mt-6'
          style={{ height: '100%' }}
        >
          {/* Sidebar */}
          <div
            className={`full-width-midium col-lg-4 `}
            style={{ height: '100%' }}
          >
            <aside className={styles.sidebar_main_section}>
              {/* Profile Card */}
              <ProfileCardsmall />

              {/* Navigation */}
              <div className={`${styles.side_job_navigation} order-2 lg:order-1`}>
                {isLoadingMainContent ? (
                  <>
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} style={{ width: `${45 + i * 8}%`, height: 14, borderRadius: 6, background: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)', animation: 'sidebarPulse 1.5s ease-in-out infinite' }} />
                    ))}
                    <style>{`@keyframes sidebarPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}</style>
                  </>
                ) : (
                <>
                <button
                  onClick={() => handleTabChange('all')}
                  className={` ${styles.side_job_navigation_btn} ${
                    activeTab === 'all' && !showAppliedJobs ? styles.active : ''
                  }`}
                >
                  <span className='inline-flex items-center gap-2'>
                    {/* Ionicons briefcase (same glyph as the top nav) rather
                        than lucide's, which reads as a plain rounded box. */}
                    <BriefcaseIcon
                      width={16}
                      height={16}
                      className='shrink-0'
                      filled={activeTab === 'all' && !showAppliedJobs}
                    />
                    All Jobs
                    {countLabel(sidebarAllJobsCount)}
                  </span>
                </button>
                <button
                  onClick={() => handleTabChange('featured')}
                  className={` ${styles.side_job_navigation_btn} ${
                    activeTab === 'featured' && !showAppliedJobs
                      ? styles.active
                      : ''
                  }`}
                >
                  <span className='inline-flex items-center gap-2'>
                    <TabIcon
                      icon={Sparkles}
                      active={activeTab === 'featured' && !showAppliedJobs}
                    />
                    Featured
                    {countLabel(sidebarCountFor(allFeaturedJobs, 'featured', featuredData))}
                  </span>
                </button>
                 <button
                  onClick={() => handleTabChange('saved')}
                  className={` ${styles.side_job_navigation_btn} ${
                    activeTab === 'saved' && !showAppliedJobs
                      ? styles.active
                      : ''
                  }`}
                >
                  <span className='inline-flex items-center gap-2'>
                    <TabIcon
                      icon={Bookmark}
                      active={activeTab === 'saved' && !showAppliedJobs}
                    />
                    Saved
                    {countLabel(sidebarCountFor(allSavedJobs, 'saved', savedData))}
                  </span>
                </button>
                   <button
                  onClick={() => handleTabChange('recommended')}
                  className={` ${styles.side_job_navigation_btn} ${
                    activeTab === 'recommended' && !showAppliedJobs
                      ? styles.active
                      : ''
                  }`}
                >
                  <span className='inline-flex items-center gap-1.5'>
                    <TabIcon
                      icon={Star}
                      active={activeTab === 'recommended' && !showAppliedJobs}
                    />
                    <span className='ml-0.5'>
                      Recommended
                    {countLabel(sidebarCountFor(allRecommendedJobs, 'recommended', recommendedData))}
                    </span>
                    <RecommendedInfoTooltip />
                  </span>
                </button>
                <button
                  onClick={() => {
                    setShowAppliedJobs(true)
                    setActiveTab('all') // Reset active tab to avoid conflicts
                    // Applied keeps its own saved filter + search (per-tab);
                    // the All Jobs search is kept too — don't wipe.
                    // Open the panel only if Applied actually has a filter.
                    setIsFilterOpen(tabHasFilter('applied'))
                  }}
                  className={` ${styles.side_job_navigation_btn} ${
                    showAppliedJobs ? styles.active : ''
                  }`}
                >
                  <span className='inline-flex items-center gap-2'>
                    <TabIcon
                      icon={CircleCheck}
                      active={showAppliedJobs}
                      knockout={isLight ? '#FFFFFF' : '#040F1F'}
                    />
                    Applied
                    {countLabel(sidebarCountFor(allAppliedJobs, 'applied', appliedData))}
                  </span>
                </button>
                </>
                )}
               
             
                {/* <Tooltip title='Coming soon'>
                  <button
                    className={` ${styles.side_job_navigation_btn} ${
                      activeTab === 'latest' ? '' : ''
                    }`}
                  >
                    Latest ({0})
                  </button>
                </Tooltip> */}
              </div>

              {/* Recommended Jobs Section */}
              {/* <div className={`${styles.side_recomended_job} order-1 lg:order-2`}>
                <h4
                  className='font-semibold mb-4'
                  style={isLight ? { color: '#040F1F' } : undefined}
                >
                  Recommended Jobs
                </h4>
                {filteredTopPicksJobs?.length === 0 ? (
                  <p
                    className='text-sm text-slate-400'
                    style={isLight ? { color: '#888888' } : undefined}
                  >
                    No recommended jobs found.
                  </p>
                ) : (
                  <div className={styles.side_recomended_job_list_wrapper}>
                    {filteredTopPicksJobs.map((job: any) => (
                      <div
                        key={job.id}
                        className={`${styles.side_recomended_job_item} card-hover`}
                        onClick={() => navigateToJob(job.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <div className={styles.side_recomended_job_information}>
                          <div className={styles.side_recomended_job_item_logo}>
                            <LogoWithFallback
                              src={job?.company_logo_url}
                              name={job?.company_name || job?.title || ''}
                              size={88}
                              borderRadius={12}
                              alt={`Company Logo`}
                              imgClassName={styles.side_recomended_job_item_logo_img}
                            />
                          </div>
                          <div className={styles.side_recomended_job_item_info}>
                            <p
                              className={
                                styles.side_recomended_job_item_info_title
                              }
                              style={isLight ? { color: '#040F1F' } : undefined}
                            >
                              {job.title}
                            </p>
                            <p
                              className={
                                styles.side_recomended_job_item_info_company
                              }
                              style={isLight ? { color: '#888888' } : undefined}
                            >
                              {job.company_name}
                            </p>
                            {job.location?.length ? (
                              <div className={styles.jobListing_job_item_location_row}>
                                <JobLocations
                                  locations={job.location}
                                  isLight={isLight}
                                  title={job.title}
                                />
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <div className={styles.side_recomended_job_item_btns}>
                          {job?.applied_jobs != 1 ? (
                            <button
                              className={
                                isLight
                                  ? 'light-apply-btn'
                                  : `${mainstyles.jobDetails_job_item_btns} btn-gradient`
                              }
                              onClick={e => {
                                e.stopPropagation()
                                handleApplyJob(job)
                              }}
                            >
                              View Job
                            </button>
                          ) : (
                            <button
                              className={isLight ? 'light-applied-btn' : `${mainstyles.jobDetails_job_item_btns} btn-gradient apply-btn`}
                              onClick={e => {
                                e.stopPropagation()
                                handleApplyJob(job)
                              }}
                              disabled={true}
                            >
                              Applied
                            </button>
                          )}

                          <button
                            onClick={e => {
                              e.stopPropagation()
                              handleSaveJob(
                                job.id,
                                savedJobIds.has(job.id) ||
                                  job?.saved_jobs == 1,
                              )
                            }}
                            disabled={savingJobId === job.id || unsavingJobId === job.id}
                            className={
                              isLight
                                ? 'light-save-btn'
                                : `${mainstyles.jobDetails_job_item_btns}
                              social-media-btn gradient-border-btn
                              ${
                                savedJobIds.has(job.id) ||
                                job?.saved_jobs == 1
                                  ? styles.activeactive
                                  : ''
                              }
                            `
                            }
                          >
                            {savingJobId === job.id
                              ? 'Saving...'
                              : unsavingJobId === job.id
                              ? 'Removing...'
                              : savedJobIds.has(job.id) || job?.saved_jobs == 1
                              ? 'Remove'
                              : 'Save'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div> */}
            </aside>
          </div>

          <div className={`full-width-midium col-lg-8 `}>
            <main className={styles.jobListing_main_section}>
              <div className={styles.jobListing_job_list_header}>
                <div className='col-lg-6 '>
                  <div className={styles.jobListing_job_list_header_left}>
                    <h1
                      className={styles.jobListing_main_section_title}
                      style={isLight ? { color: '#040F1F' } : undefined}
                      // Title text derives from the active tab, which is restored
                      // from sessionStorage on the client (client-only) — differs
                      // from the SSR default. Recoverable; suppress the warning.
                      suppressHydrationWarning
                    >
                      {showAppliedJobs && `Applied Jobs `}
                      {!showAppliedJobs && activeTab === 'all' && `All Jobs `}
                      {!showAppliedJobs &&
                        activeTab === 'featured' &&
                        `Featured Jobs `}
                      {!showAppliedJobs &&
                        activeTab === 'saved' &&
                        `Saved Jobs `}
                      {!showAppliedJobs &&
                        activeTab === 'recommended' &&
                        `Recommended `}
                      {/* {currentSearchQuery &&
                        currentSearchQuery.length >= 2 &&
                        `- Results for "${currentSearchQuery}"`} */}
                    </h1>
                  </div>
                </div>
                <div className='col-lg-6 search-flex'>
                  <div className={styleSheet.search_panel_area}>
                    <form
                      onSubmit={handleSearch}
                      className={styleSheet.search_form}
                    >
                      <span className={styleSheet.search_icon}>
                        <svg
                          xmlns='http://www.w3.org/2000/svg'
                          width={20}
                          height={20}
                          viewBox='0 0 22 22'
                          fill='none'
                        >
                          <path
                            d='M8.34049 13.6818C6.84426 13.6818 5.57716 13.1629 4.53918 12.125C3.50134 11.0871 2.98242 9.81996 2.98242 8.32373C2.98242 6.82751 3.50134 5.5604 4.53918 4.52242C5.57716 3.48459 6.84426 2.96567 8.34049 2.96567C9.83671 2.96567 11.1038 3.48459 12.1418 4.52242C13.1796 5.5604 13.6986 6.82751 13.6986 8.32373C13.6986 8.94947 13.5936 9.5471 13.3836 10.1166C13.1734 10.6861 12.8931 11.1815 12.5426 11.6026L17.5842 16.6442C17.7055 16.7654 17.7676 16.9178 17.7704 17.1015C17.7732 17.2852 17.7111 17.4405 17.5842 17.5674C17.4573 17.6943 17.3034 17.7578 17.1224 17.7578C16.9417 17.7578 16.7878 17.6943 16.6609 17.5674L11.6194 12.5259C11.1813 12.8876 10.6775 13.1707 10.108 13.3751C9.53844 13.5796 8.94929 13.6818 8.34049 13.6818ZM8.34049 12.3677C9.46944 12.3677 10.4257 11.9759 11.2091 11.1923C11.9927 10.4089 12.3845 9.45269 12.3845 8.32373C12.3845 7.19477 11.9927 6.23857 11.2091 5.45512C10.4257 4.67152 9.46944 4.27972 8.34049 4.27972C7.21153 4.27972 6.25532 4.67152 5.47187 5.45512C4.68827 6.23857 4.29647 7.19477 4.29647 8.32373C4.29647 9.45269 4.68827 10.4089 5.47187 11.1923C6.25532 11.9759 7.21153 12.3677 8.34049 12.3677Z'
                            fill='#E3E3E3'
                          />
                        </svg>
                      </span>
                      <input
                        type='text'
                        placeholder='Search'
                        value={displaySearchInput}
                        onChange={handleInputChange}
                        className={styleSheet.search_panel}
                        suppressHydrationWarning
                      />
                      {isAllTab &&
                      isSearchPending &&
                      toSearchTerm(serverSearchInput) ? (
                        <span className={styleSheet.searching_indicator}>
                          <span className='inline-block'>
                            <LoaderCircle className='w-4 h-4 mt-[-3px] text-white animate-spin' />
                          </span>
                        </span>
                      ) : (
                        displaySearchInput && (
                          <button
                            type='button'
                            onClick={handleClearSearch}
                            className={styleSheet.clear_search_button}
                            aria-label='Clear search'
                          >
                            <X className='w-4 h-4 cursor-pointer mt-[-3px]' />
                          </button>
                        )
                      )}

                      <button
                        type='button'
                        className={`${styleSheet.search_panel_filter_icon} rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#20BDFF]`}
                        onClick={() => setIsFilterOpen(!isFilterOpen)}
                        aria-expanded={isFilterOpen}
                        aria-label={
                          tabHasFilter(currentTabKey)
                            ? 'Filter and sort (applied)'
                            : 'Filter and sort'
                        }
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" height={20} width={20} viewBox="0 0 640 640"  style={{transform: "rotate(180deg)", fill: isLight? "#000": "#fff"}} ><path d="M352 96C334.3 96 320 110.3 320 128C320 145.7 334.3 160 352 160L384 160C401.7 160 416 145.7 416 128C416 110.3 401.7 96 384 96L352 96zM352 224C334.3 224 320 238.3 320 256C320 273.7 334.3 288 352 288L448 288C465.7 288 480 273.7 480 256C480 238.3 465.7 224 448 224L352 224zM352 352C334.3 352 320 366.3 320 384C320 401.7 334.3 416 352 416L512 416C529.7 416 544 401.7 544 384C544 366.3 529.7 352 512 352L352 352zM352 480C334.3 480 320 494.3 320 512C320 529.7 334.3 544 352 544L576 544C593.7 544 608 529.7 608 512C608 494.3 593.7 480 576 480L352 480zM182.6 105.4C170.1 92.9 149.8 92.9 137.3 105.4L41.3 201.4C28.8 213.9 28.8 234.2 41.3 246.7C53.8 259.2 74.1 259.2 86.6 246.7L128 205.3L128 512C128 529.7 142.3 544 160 544C177.7 544 192 529.7 192 512L192 205.3L233.4 246.7C245.9 259.2 266.2 259.2 278.7 246.7C291.2 234.2 291.2 213.9 278.7 201.4L182.7 105.4z" /></svg>
                      {/* The panel is hidden but still narrows / sorts the list. */}
                        {!isFilterOpen && tabHasFilter(currentTabKey) && (
                          <span
                            aria-hidden
                            title='Filter or sort applied'
                            style={{
                              position: 'absolute',
                              top: -3,
                              right: -4,
                              width: 9,
                              height: 9,
                              borderRadius: '50%',
                              background: isLight ? '#356FEE' : '#20BDFF',
                            }}
                          />
                        )}
                      </button>
                    </form>
                    {/* Client-search tabs (Featured / Recommended / Saved /
                        Applied) only filter from 2 characters
                        (filterJobsClientSide skips < 2), so the hint says 2
                        and stays until the 2nd character. Applied sets
                        activeTab 'all' + showAppliedJobs, so it is included
                        via showAppliedJobs. */}
                    {(activeTab !== 'all' || showAppliedJobs) &&
                      displaySearchInput.length > 0 &&
                      displaySearchInput.trim().length < 2 && (
                        <div className='text-xs text-gray-400 mt-1'>
                          Type at least 2 characters to search
                        </div>
                      )}
                  </div>
                  {isFilterOpen && hasAnyFilterSelected() && (
                    <button
                      onClick={() => {
                        clearAllFilters()
                        setIsFilterOpen(false)
                      }}
                      className={styleSheet.clear_filters_button}
                      style={isLight ? { color: '#040F1F' } : undefined}
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <div className='col-lg-12'>
                  {/* Closed = only faded out: keep Tab from its hidden buttons. */}
                  <div
                    inert={!isFilterOpen}
                    className={`${styleSheet.filter_section} ${
                      isFilterOpen
                        ? styleSheet.filter_section_open
                        : styleSheet.filter_section_closed
                    }`}
                  >
                    {/* Filter button + inline Sort chip */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <FilterSortTrigger
                        count={
                          (selectedFilters.job_location.length > 0 ? 1 : 0) +
                          (selectedFilters.jobsector.length > 0 ? 1 : 0) +
                          (selectedFilters.company_id.length > 0 ? 1 : 0) +
                          (selectedFilters.employment_type.length > 0 ? 1 : 0)
                        }
                        onClick={() => setShowFiltersModal(true)}
                      />
                      <SortByPills
                        groups={DEFAULT_SORT_GROUPS}
                        value={sortBy}
                        onChange={setSortBy}
                      />
                    </div>
                    <FilterSortModal
                      open={showFiltersModal}
                      onClose={() => setShowFiltersModal(false)}
                      defaultSortValue='recently_added'
                      filters={[
                        {
                          key: 'job_location',
                          title: 'Location',
                          options: Array.isArray(filterListData?.data?.job_location)
                            ? filterListData.data.job_location.map((job_location: any) => ({
                                label: job_location.name || job_location,
                                value: job_location.name || job_location,
                                count: job_location.count,
                              }))
                            : [],
                          selectedValues: selectedFilters.job_location,
                          onChange: values => handleFilterChange('job_location', values),
                        },
                        {
                          key: 'company_id',
                          title: 'Company',
                          options: Array.isArray(filterListData?.data?.company)
                            ? filterListData.data.company.map((company: any) => ({
                                label: company.name || company,
                                value: String(company.id ?? company),
                                count: company.count,
                              }))
                            : [],
                          selectedValues: selectedFilters.company_id,
                          onChange: values => handleFilterChange('company_id', values),
                        },
                        {
                          key: 'jobsector',
                          title: 'Job Sector',
                          options: Array.isArray(filterListData?.data?.jobsector)
                            ? filterListData.data.jobsector.map((sector: any) => ({
                                label: sector.name || sector,
                                value: sector.name || sector,
                                count: sector.count,
                              }))
                            : [],
                          selectedValues: selectedFilters.jobsector,
                          onChange: values => handleFilterChange('jobsector', values),
                        },
                        {
                          key: 'employment_type',
                          title: 'Employment Type',
                          options: Array.isArray(filterListData?.data?.employment_type)
                            ? filterListData.data.employment_type.map((employment_type: any) => ({
                                label: employment_type.label || employment_type,
                                value: employment_type.label || employment_type,
                                count: employment_type.count,
                              }))
                            : [],
                          selectedValues: selectedFilters.employment_type,
                          onChange: values => handleFilterChange('employment_type', values),
                        },
                      ] as FilterSection[]}
                    />

                    {/* <div className={styleSheet.filter_actions}>
                    
                    <button
                      onClick={() => setIsFilterOpen(false)}
                      className={styleSheet.apply_filters_button}
                    >
                      Apply Filters
                    </button> */}
                    {/* </div> */}
                  </div>
                </div>
              </div>

              {isLoadingMainContent ? (
                <div className={styles.jobListing_job_list} ref={setScrollContainer}>
                  <JobCardSkeleton />
                  <JobCardSkeleton />
                  <JobCardSkeleton />
                </div>
              ) : (
                <>
                  <div className={styles.jobListing_job_list} ref={setScrollContainer}>
                    {jobsFailed ? (
                      <LoadMoreError
                        message={getRequestErrorMessage(
                          jobsPaused ? null : jobsError,
                          'Failed to load jobs.'
                        )}
                        onRetry={retryJobs}
                      />
                    ) : currentJobs.length > 0 ? (
                      currentJobs.map((job: any, index: number) => (
                        <JobListItem
                          key={job.id}
                          job={job}
                          index={Math.min(index, 12)}
                          isLight={isLight}
                          isSaved={savedJobIds.has(job.id) || job.saved_jobs == 1}
                          isSaving={savingJobIds.includes(job.id)}
                          onOpenJob={navigateToJob}
                          onOpenCompany={navigateToCompany}
                          onLeave={saveBeforeNavigate}
                          onToggleSave={toggleSave}
                        />
                      ))
                    ) : (
                      <div
                        ref={fitEmptyRef}
                        className='text-center'
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '2px',
                          padding: '20px 0',
                          width: '100%',
                        }}
                      >
                        {/* Same gradient-circle icon as the mobile app. */}
                        <EmptyStateIcon icon={IoBriefcaseOutline} />
                        {/* Title colour/weight same as the other pages' empty states. */}
                        <p style={{ color: isLight ? '#040F1F' : '#fff', margin: 0, fontWeight: '600' }}>
                          {emptyText.title}
                        </p>
                        {emptyText.subtitle && (
                          <p style={{ color: isLight ? '#555' : 'rgb(144 161 185)', margin: 0, fontSize: '12px' }}>
                            {emptyText.subtitle}
                          </p>
                        )}
                      </div>
                    )}
                    {isAllTab
                      ? hasNextPage && (
                          <div
                            ref={observerTarget}
                            className='flex justify-center py-6'
                          >
                            {isFetchingNextPage && (
                              <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500'></div>
                            )}
                            {nextPageFailed && (
                              <LoadMoreError
                                message={getRequestErrorMessage(
                                  nextPagePaused ? null : jobsError,
                                  'More jobs could not be loaded.'
                                )}
                                onRetry={retryJobs}
                              />
                            )}
                          </div>
                        )
                      : ((activeTab === 'recommended' && recommendedHasNextPage) ||
                          (activeTab === 'featured' && featuredHasNextPage) ||
                          (activeTab === 'saved' && savedHasNextPage) ||
                          (showAppliedJobs && appliedHasNextPage)) && (
                          <div ref={observerTarget} className='h-[1px]' />
                        )}
                  </div>

                 
                </>
              )}
            </main>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={!!applyConfirmModal}
        onClose={cancelApplyJob}
        icon={<Briefcase />}
        iconVariant="primary"
        title='Apply for Job'
        message={`Are you sure you want to apply for ${applyConfirmModal?.title ?? 'this job'}?`}
        onConfirm={confirmApplyJob}
        confirmText='Apply'
        cancelText='Cancel'
        isLoading={applyJobMutation.isPending}
        loadingText='Applying...'
      />
      {applyGateModal}
      {authGateModal}
    </div>
  )
}

export default JobListing
