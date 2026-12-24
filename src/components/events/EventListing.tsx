'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { X } from 'lucide-react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import styles from '@/moduleCss/events.module.css'
import styleSheet from '@/_assets/style/style.module.css'
import ProfileCardsmall from '../commonUI/ProfileCardsmall'
import SortByPills, { DEFAULT_SORT_GROUPS } from '../commonUI/SortByPills'
import FilterSortTrigger from '../commonUI/FilterSortTrigger'
import FilterSortModal, { FilterSection } from '../commonUI/FilterSortModal'
import EventCard from './EventCard'
import EventCardSkeleton from '../commonUI/loaders/skeletons/EventCardSkeleton'
import { useTheme } from '@/context/ThemeContext'
import useDebounce from '@/app/hooks/useDebounce'
import { getEvents, getMyBookings } from '@/services/events.services'
import { fetchFilterList } from '@/services/jobs.services'
import { useHasSession } from '@/app/hooks/useHasSession'
import { useListingPreserve } from '@/app/hooks/useListingPreserve'
import { useListingState } from '@/app/hooks/useListingState'
import { IoCalendarOutline } from 'react-icons/io5'
import EmptyStateIcon from '@/components/commonUI/EmptyStateIcon'
import { isUnauthenticatedError } from '@/lib/authError'
import { isNetworkError, NO_INTERNET_MESSAGE } from '@/lib/networkError'
import { blockIfOffline } from '@/lib/offlineToast'
import { useFitEmptyState } from '@/app/hooks/useFitEmptyState'

type EventTab = 'all' | 'bookings'

const EventListing = () => {
  const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'
  // Empty-state block sized to fit the window (no scroll on an empty page).
  const fitEmptyRef = useFitEmptyState<HTMLDivElement>()
  const queryClient = useQueryClient()
  const {
    data: hasSession,
    error: sessionCheckError,
    isError: sessionCheckFailed,
    isPaused: sessionCheckPaused,
    refetch: recheckSession,
  } = useHasSession()

  // Scroll restoration. Hook saves on scroll (throttled) and restores on
  // mount. saveBeforeNavigate is called inside any handler that triggers
  // a router.push (e.g. detail navigation) so the latest scrollY is
  // captured even between throttle ticks.
  const { saveBeforeNavigate, setScrollContainer } = useListingPreserve(
    'event-list',
    // A reload starts at the top, like the tab, search and filters do.
    { resetOnReload: true },
  )

  // Persist UI state across back-navigation from /events/<id>.
  const [persisted, setPersisted] = useListingState('event-list', {
    activeTab: 'all' as EventTab,
    // Each tab remembers its own search text (switching tabs never erases it).
    searchByTab: { all: '', bookings: '' } as Record<EventTab, string>,
    sortBy: 'recently_added',
    selectedFilters: {
      event_type: [] as string[],
      company_id: [] as string[],
      pricing_type: [] as string[],
    },
  })

  // The booking-detail back button sets a one-shot intent to land on the
  // bookings tab; that takes precedence over the persisted blob. Resolved
  // once via useState's lazy initializer to avoid re-reading sessionStorage
  // on every render.
  const [activeTab, setActiveTab] = useState<EventTab>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('events_active_tab')
      if (saved === 'bookings') {
        sessionStorage.removeItem('events_active_tab')
        return 'bookings'
      }
    }
    return persisted.activeTab
  })
  const [searchByTab, setSearchByTab] = useState<Record<EventTab, string>>(
    persisted.searchByTab ?? { all: '', bookings: '' }
  )
  // Active tab's text — same name as before so the input / clear button read it.
  const searchInput = searchByTab[activeTab] ?? ''
  const setSearchInput = (value: string) =>
    setSearchByTab(prev => ({ ...prev, [activeTab]: value }))
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const [sortBy, setSortBy] = useState<string>(persisted.sortBy)
  const [selectedFilters, setSelectedFilters] = useState<{
    event_type: string[]
    company_id: string[]
    pricing_type: string[]
  }>(persisted.selectedFilters)
  const [showFiltersModal, setShowFiltersModal] = useState(false)

  useEffect(() => {
    setPersisted({ activeTab, searchByTab, sortBy, selectedFilters })
  }, [activeTab, searchByTab, sortBy, selectedFilters, setPersisted])

  // Debounced per tab, so right after a tab switch one tab's text is never
  // applied to the other tab's list/query while the 500ms timer catches up.
  const debouncedAllSearch = useDebounce(searchByTab.all ?? '', 500)
  const debouncedBookingsSearch = useDebounce(searchByTab.bookings ?? '', 500)
  const observerTarget = useRef<HTMLDivElement>(null)

  const arrayToCommaSeparatedString = (arr: string[]): string | undefined => {
    if (!arr || arr.length === 0) return undefined
    return arr.join(', ')
  }

  /* ---------------- ALL EVENTS WITH INFINITE SCROLL ---------------- */
  const eventsFilters = activeTab === 'all' ? selectedFilters : { event_type: [], company_id: [], pricing_type: [] }
  const eventsSearch = activeTab === 'all' ? debouncedAllSearch : ''
  const eventsSortBy = activeTab === 'all' ? sortBy : 'recently_added'

  const {
    data: eventsData,
    isLoading: eventsLoading,
    hasNextPage: eventsHasNextPage,
    fetchNextPage: eventsFetchNextPage,
    isFetchingNextPage: eventsIsFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: [
      'events',
      {
        search: eventsSearch,
        filters: eventsFilters,
        sortBy: eventsSortBy,
      },
    ],
    queryFn: async ({ pageParam = 1 }) => {
      // Public read — events are browseable anonymously.
      return getEvents({
        limit: 10,
        page: pageParam,
        search_text: eventsSearch || undefined,
        company_ids: arrayToCommaSeparatedString(eventsFilters.company_id),
        pricing_type: eventsFilters.pricing_type.length === 1
          ? eventsFilters.pricing_type[0].toLowerCase()
          : undefined,
        event_type: arrayToCommaSeparatedString(eventsFilters.event_type),
        sort_by: eventsSortBy,
      })
    },
    getNextPageParam: (lastPage, allPages) => {
      const currentPage = allPages.length
      const totalCount = lastPage?.data?.total_count || 0
      const totalPages = Math.ceil(totalCount / 10)
      return currentPage < totalPages ? currentPage + 1 : undefined
    },
    initialPageParam: 1,
    enabled: activeTab === 'all',
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  /* ---------------- MY BOOKINGS (fetch all, filter client-side) ---------------- */
  const {
    data: bookingsRawData,
    error: bookingsError,
    isError: bookingsRequestFailed,
    isPaused: bookingsPaused,
    refetch: refetchBookings,
  } = useQuery({
    queryKey: ['my-bookings-all'],
    queryFn: () => getMyBookings({ limit: 10000, page: 1 }),
    enabled: hasSession === true,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  // "No bookings yet" may only show once we KNOW there are none: not while the
  // session check or the list is on its way, and not when either one failed or
  // is paused because the browser is offline.
  const isSignedOut = hasSession === false || isUnauthenticatedError(bookingsError)
  const bookingsUnknown = !bookingsRawData && !isSignedOut
  const bookingsFailed =
    bookingsUnknown &&
    (hasSession === undefined
      ? sessionCheckFailed || sessionCheckPaused
      : bookingsRequestFailed || bookingsPaused)
  const bookingsErrorText =
    sessionCheckPaused || bookingsPaused || isNetworkError(bookingsError ?? sessionCheckError)
      ? NO_INTERNET_MESSAGE
      : 'Something went wrong. Please try again.'
  const bookingsLoading = bookingsUnknown && !bookingsFailed

  const retryBookings = () => {
    if (blockIfOffline()) return
    // The list loads by itself once the session check says "logged in".
    if (hasSession === undefined) void recheckSession()
    else void refetchBookings()
  }

  /* ---------------- EVENTS COUNT (fetched on mount for sidebar) -------- */
  const { data: eventsCountData } = useQuery({
    queryKey: ['events-count'],
    queryFn: () => getEvents({ limit: 1, page: 1 }),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  /* ---------------- BOOKINGS COUNT (fetched on mount for sidebar) -------- */
  const { data: bookingsCountData } = useQuery({
    queryKey: ['my-bookings-count'],
    queryFn: () => getMyBookings({ limit: 1, page: 1 }),
    enabled: hasSession === true,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  /* ---------------- FILTER LIST QUERY ---------------- */
  const { data: filterListData } = useQuery({
    queryKey: ['filter-list'],
    queryFn: fetchFilterList,
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
  })

  /* ---------------- REFETCH ON RETURN (back nav / bfcache) ---------------- */
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['events'], exact: false })
    queryClient.invalidateQueries({ queryKey: ['events-count'] })
    queryClient.invalidateQueries({ queryKey: ['my-bookings-all'] })
    queryClient.invalidateQueries({ queryKey: ['my-bookings-count'] })

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        queryClient.invalidateQueries({ queryKey: ['events'], exact: false })
        queryClient.invalidateQueries({ queryKey: ['events-count'] })
        queryClient.invalidateQueries({ queryKey: ['my-bookings-all'] })
        queryClient.invalidateQueries({ queryKey: ['my-bookings-count'] })
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [queryClient])

  /* ---------------- FLATTEN EVENTS DATA ---------------- */
  const allEvents = eventsData?.pages?.flatMap(
    (page: any) => page?.data?.result || []
  ) || []

  const totalEventsCount = eventsData?.pages?.[0]?.data?.total_count
    ?? eventsCountData?.data?.total_count
    ?? 0

  /* ---------------- CLIENT-SIDE SEARCH & FILTER FOR BOOKINGS ---------------- */
  const allBookings = useMemo(() => {
    const raw = bookingsRawData?.data?.bookings || bookingsRawData?.data?.result || []
    if (!Array.isArray(raw) || raw.length === 0) return raw

    // Past-event filter REMOVED (by request) — show ALL bookings the backend
    // returns, past + upcoming, so a user's past booking stays visible here even
    // after the event drops off the main Events list. `[...raw]` keeps a fresh
    // copy so the later .sort() never mutates the react-query cached data.
    let filtered = [...raw]

    // Search filter
    if (debouncedBookingsSearch && debouncedBookingsSearch.trim() !== '') {
      const search = debouncedBookingsSearch.toLowerCase().trim()
      filtered = filtered.filter((booking: any) => {
        const event = booking.event || booking
        const title = (event.title || '').toLowerCase()
        const location = (event.location || '').toLowerCase()
        const platformName = (event.platform_name || '').toLowerCase()
        const companyName = (event.company_name || '').toLowerCase()
        // booking_number lives on the booking itself (not the nested event),
        // same field the booking card shows — matches the mobile app search.
        const bookingNumber = String(booking.booking_number ?? '').toLowerCase()
        return (
          title.includes(search) ||
          location.includes(search) ||
          platformName.includes(search) ||
          companyName.includes(search) ||
          bookingNumber.includes(search)
        )
      })
    }

    // Event type filter
    if (selectedFilters.event_type.length > 0) {
      filtered = filtered.filter((booking: any) => {
        const event = booking.event || booking
        // Determine event type value: '1' for Virtual, '0' for In-Person
        let eventTypeStr: string
        if (event.event_type !== null && event.event_type !== undefined) {
          eventTypeStr = String(event.event_type)
        } else {
          eventTypeStr = event.event_type_display === 'Virtual' ? '1' : '0'
        }
        return selectedFilters.event_type.includes(eventTypeStr)
      })
    }

    // Company filter
    if (selectedFilters.company_id.length > 0) {
      filtered = filtered.filter((booking: any) => {
        const event = booking.event || booking
        const companyId = String(event.company_id || event.company?.id || '')
        return selectedFilters.company_id.includes(companyId)
      })
    }

    // Pricing type filter
    if (selectedFilters.pricing_type.length === 1) {
      const pricingFilter = selectedFilters.pricing_type[0].toLowerCase()
      filtered = filtered.filter((booking: any) => {
        const event = booking.event || booking
        const pricingType = (event.pricing_type || '').toLowerCase()
        return pricingType === pricingFilter
      })
    }

    // Sort
    if (sortBy === 'a_to_z') {
      filtered.sort((a: any, b: any) => {
        const titleA = (a.event?.title || a.title || '').toLowerCase()
        const titleB = (b.event?.title || b.title || '').toLowerCase()
        return titleA.localeCompare(titleB)
      })
    } else if (sortBy === 'z_to_a') {
      filtered.sort((a: any, b: any) => {
        const titleA = (a.event?.title || a.title || '').toLowerCase()
        const titleB = (b.event?.title || b.title || '').toLowerCase()
        return titleB.localeCompare(titleA)
      })
    }

    return filtered
  }, [bookingsRawData, debouncedBookingsSearch, selectedFilters, sortBy])

  // Sidebar "My Bookings (n)". On that tab: the cards on screen. On All Events
  // the search and filters belong to the events, so n is every booking the user
  // has. `null` = not known yet (or it could not be loaded): no number shown.
  const rawBookings = bookingsRawData?.data?.bookings || bookingsRawData?.data?.result
  const myBookingsCount: number | null = isSignedOut
    ? 0
    : activeTab === 'bookings' && bookingsRawData
      ? allBookings.length
      : Array.isArray(rawBookings)
        ? rawBookings.length
        : bookingsRawData?.data?.total_count
          ?? bookingsCountData?.data?.total_count
          ?? bookingsCountData?.total_count
          ?? null

  const hasBookingFilters = Object.values(selectedFilters).some(values => values.length > 0)
  const isNarrowingBookings = debouncedBookingsSearch.trim() !== '' || hasBookingFilters

  /* ---------------- INTERSECTION OBSERVER FOR INFINITE SCROLL (All Events only) ---------------- */
  useEffect(() => {
    if (!observerTarget.current) return

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) {
          if (activeTab === 'all' && eventsHasNextPage && !eventsIsFetchingNextPage) {
            eventsFetchNextPage()
          }
        }
      },
      { threshold: 0.1 }
    )

    const current = observerTarget.current
    observer.observe(current)

    return () => {
      if (current) observer.unobserve(current)
    }
  }, [eventsHasNextPage, eventsIsFetchingNextPage, eventsFetchNextPage, activeTab])

  /* ---------------- TAB CHANGE HANDLER ---------------- */
  const handleTabChange = (tab: EventTab) => {
    setActiveTab(tab)
    // Search text is NOT cleared: each tab keeps its own (searchByTab).
    setSortBy('recently_added')
    setSelectedFilters({
      event_type: [],
      company_id: [],
      pricing_type: [],
    })
    setIsFilterOpen(false)
  }

  /* ---------------- FILTER HANDLERS ---------------- */
  const handleFilterChange = (
    filterType: keyof typeof selectedFilters,
    values: string[]
  ) => {
    setSelectedFilters(prev => ({
      ...prev,
      [filterType]: values,
    }))
  }

  const clearAllFilters = () => {
    setSelectedFilters({
      event_type: [],
      company_id: [],
      pricing_type: [],
    })
    setSortBy('recently_added')
    setSearchInput('') // current tab only; the other tab keeps its search
    queryClient.invalidateQueries({ queryKey: ['events'], exact: false })
  }

  const hasAnyFilterSelected = () => {
    return Object.values(selectedFilters).some(filter => filter.length > 0) || sortBy !== 'recently_added'
  }

  const handleClearSearch = () => {
    setSearchInput('')
  }

  const isLoading = activeTab === 'all' ? eventsLoading : bookingsLoading

  return (
    <div className='container mx-auto px-4'>
      <div
        className={`${styles.eventListing_main_section_wrapper} max-content-height`}
      >
        <div
          className='flex flex-wrap gap-y-4 -mx-2 mt-6'
          style={{ height: '100%' }}
        >
          {/* Sidebar */}
          <div
            className='full-width-midium col-lg-4'
            style={{ height: '100%' }}
          >
            <aside className={styles.sidebar_main_section}>
              {/* Profile Card */}
              <ProfileCardsmall />

              {/* Navigation */}
              <div className={styles.side_event_navigation}>
                {isLoading ? (
                  <>
                    <div style={{ width: '55%', height: 14, borderRadius: 6, background: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)', animation: 'sidebarPulse 1.5s ease-in-out infinite' }} />
                    <div style={{ width: '65%', height: 14, borderRadius: 6, background: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)', animation: 'sidebarPulse 1.5s ease-in-out infinite' }} />
                    <style>{`@keyframes sidebarPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}</style>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => handleTabChange('all')}
                      className={`${styles.side_event_navigation_btn} ${
                        activeTab === 'all' ? styles.active : ''
                      }`}
                      style={
                        isLight
                          ? activeTab === 'all'
                            ? { fontWeight: 600, color: '#040F1F' }
                            : { color: '#5F6875' }
                          : undefined
                      }
                    >
                      All Events ({totalEventsCount})
                    </button>
                    <button
                      onClick={() => handleTabChange('bookings')}
                      className={`${styles.side_event_navigation_btn} ${
                        activeTab === 'bookings' ? styles.active : ''
                      }`}
                      style={
                        isLight
                          ? activeTab === 'bookings'
                            ? { fontWeight: 600, color: '#040F1F' }
                            : { color: '#5F6875' }
                          : undefined
                      }
                    >
                      My Bookings{myBookingsCount === null ? '' : ` (${myBookingsCount})`}
                    </button>
                  </>
                )}
              </div>
            </aside>
          </div>

          {/* Main Content */}
          <div className='full-width-midium col-lg-8'>
            <main className={styles.eventListing_main_section}>
              <div className={styles.eventListing_job_list_header}>
                <div className='col-lg-6'>
                  <div className={styles.eventListing_job_list_header_left}>
                    <h1
                      className={styles.eventListing_main_section_title}
                      style={isLight ? { color: '#040F1F' } : undefined}
                      // activeTab is restored from sessionStorage on the client
                      // (client-only) so this heading differs from the SSR
                      // default. Recoverable; suppress the hydration warning.
                      suppressHydrationWarning
                    >
                      {activeTab === 'all' ? 'All Events' : 'My Bookings'}
                    </h1>
                  </div>
                </div>
                <div className='col-lg-6 search-flex'>
                  <div className={styleSheet.search_panel_area}>
                    <form
                      onSubmit={e => e.preventDefault()}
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
                        value={searchInput}
                        onChange={e => setSearchInput(e.target.value)}
                        className={styleSheet.search_panel}
                        suppressHydrationWarning
                      />
                      {searchInput && (
                        <button
                          type='button'
                          onClick={handleClearSearch}
                          className={styleSheet.clear_search_button}
                          aria-label='Clear search'
                        >
                          <X className='w-4 h-4 cursor-pointer mt-[-3px]' />
                        </button>
                      )}
                        <span
                          className={styleSheet.search_panel_filter_icon}
                          onClick={() => setIsFilterOpen(!isFilterOpen)}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" height={20} width={20} viewBox="0 0 640 640"  style={{transform: "rotate(180deg)", fill: isLight? "#000": "#fff"}} ><path d="M352 96C334.3 96 320 110.3 320 128C320 145.7 334.3 160 352 160L384 160C401.7 160 416 145.7 416 128C416 110.3 401.7 96 384 96L352 96zM352 224C334.3 224 320 238.3 320 256C320 273.7 334.3 288 352 288L448 288C465.7 288 480 273.7 480 256C480 238.3 465.7 224 448 224L352 224zM352 352C334.3 352 320 366.3 320 384C320 401.7 334.3 416 352 416L512 416C529.7 416 544 401.7 544 384C544 366.3 529.7 352 512 352L352 352zM352 480C334.3 480 320 494.3 320 512C320 529.7 334.3 544 352 544L576 544C593.7 544 608 529.7 608 512C608 494.3 593.7 480 576 480L352 480zM182.6 105.4C170.1 92.9 149.8 92.9 137.3 105.4L41.3 201.4C28.8 213.9 28.8 234.2 41.3 246.7C53.8 259.2 74.1 259.2 86.6 246.7L128 205.3L128 512C128 529.7 142.3 544 160 544C177.7 544 192 529.7 192 512L192 205.3L233.4 246.7C245.9 259.2 266.2 259.2 278.7 246.7C291.2 234.2 291.2 213.9 278.7 201.4L182.7 105.4z" /></svg>
                        </span>
                    </form>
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
              </div>

              {/* Filter Section */}
                <div className='col-lg-12'>
                  <div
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
                          (selectedFilters.company_id.length > 0 ? 1 : 0) +
                          (selectedFilters.event_type.length > 0 ? 1 : 0) +
                          (selectedFilters.pricing_type.length > 0 ? 1 : 0)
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
                          key: 'company_id',
                          title: 'Company',
                          options: Array.isArray(filterListData?.data?.company)
                            ? filterListData.data.company.map((company: any) => ({
                                label: company.name || company,
                                value: String(company.id || company.name || company),
                              }))
                            : [],
                          selectedValues: selectedFilters.company_id,
                          onChange: values => handleFilterChange('company_id', values),
                        },
                        {
                          key: 'event_type',
                          title: 'Event Type',
                          options: [
                            { label: 'Virtual Event', value: '1' },
                            { label: 'Physical Event', value: '0' },
                          ],
                          selectedValues: selectedFilters.event_type,
                          onChange: values => handleFilterChange('event_type', values),
                        },
                        {
                          key: 'pricing_type',
                          title: 'Price',
                          options: [
                            { label: 'Free', value: 'free' },
                            { label: 'Paid', value: 'paid' },
                          ],
                          selectedValues: selectedFilters.pricing_type,
                          onChange: values => handleFilterChange('pricing_type', values),
                        },
                      ] as FilterSection[]}
                    />
                  </div>
                </div>

              {/* Event Cards / Bookings List */}
              <div className={styles.eventListing_event_list} ref={setScrollContainer}>
                {isLoading ? (
                  <EventCardSkeleton count={3} />
                ) : activeTab === 'all' ? (
                  <>
                    {allEvents.length === 0 ? (
                      <div className='text-center' ref={fitEmptyRef} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', padding: '20px 0', width: '100%' }}>
                        {/* Same gradient-circle icon as the mobile app. */}
                        <EmptyStateIcon icon={IoCalendarOutline} />
                        {/* Title colour/weight same as the other pages' empty states. */}
                        <p style={{ color: isLight ? '#040F1F' : '#fff', margin: 0, fontWeight: '600' }}>
                          No events found
                        </p>
                        <p style={{ color: isLight ? '#555' : 'rgb(144 161 185)', margin: 0, fontSize: '12px' }}>
                          Try adjusting your search or filters
                        </p>
                      </div>
                    ) : (
                      <div className={styles.event_cards_grid}>
                        {allEvents.map((event: any) => (
                          <EventCard
                            key={event.id}
                            id={event.id}
                            banner_image_url={event.banner_image_url}
                            sidebar_image_url={event.sidebar_image_url}
                            title={event.title}
                            start_datetime={event.start_datetime}
                            end_datetime={event.end_datetime}
                            location={event.location}
                            platform_name={event.platform_name}
                            offer_price={event.offer_price}
                            list_price={event.list_price}
                            event_type_display={event.event_type_display}
                            pricing_type={event.pricing_type}
                            availability_status={event.availability_status}
                            is_booked={event.booking_status === 'confirmed'}
                            bookingStatus={event.booking_status}
                            external_registration_url={event.external_registration_url}
                            onBeforeNavigate={saveBeforeNavigate}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {bookingsFailed ? (
                      <div ref={fitEmptyRef} className='flex items-center justify-center' style={{ width: '100%' }}>
                        <div role='alert' className='text-center' style={{ display: 'flex', alignItems: 'center', flexDirection: 'column', gap: '2px' }}>
                          <EmptyStateIcon icon={IoCalendarOutline} />
                          <p style={{ color: isLight ? '#040F1F' : '#fff', margin: 0, fontWeight: '600' }}>
                            Your bookings could not be loaded
                          </p>
                          <p style={{ color: isLight ? '#555' : 'rgb(144 161 185)', margin: 0, fontSize: '12px' }}>
                            {bookingsErrorText}
                          </p>
                          <button
                            type='button'
                            onClick={retryBookings}
                            className={styles.event_details_back_to_events_btn}
                            style={{ marginTop: 12 }}
                          >
                            Try again
                          </button>
                        </div>
                      </div>
                    ) : allBookings.length === 0 ? (
                      <div ref={fitEmptyRef} className='flex items-center justify-center' style={{ width: '100%' }}>
                        {/* div, not p: the icon circle is a div (invalid inside <p>). */}
                        <div className='text-center' style={{ display: 'flex', alignItems: 'center', flexDirection: 'column', gap: '2px' }}>
                          {/* Same gradient-circle icon as the mobile app. */}
                          <EmptyStateIcon icon={IoCalendarOutline} />
                          {/* Title + subtitle text as in the mobile app. */}
                          {/* Search / filters without a match vs no bookings at all. */}
                          <p style={{ color: isLight ? '#040F1F' : '#fff', margin: 0, fontWeight: '600' }}>
                            {isNarrowingBookings ? 'No bookings found' : 'No bookings yet'}
                          </p>
                          <p style={{ color: isLight ? '#555' : 'rgb(144 161 185)', margin: 0, fontSize: '12px' }}>
                            {!isNarrowingBookings
                              ? 'Events you book will appear here'
                              : hasBookingFilters
                                ? 'Try adjusting your search or filters'
                                : 'Try adjusting your search'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.event_cards_grid}>
                        {allBookings.map((booking: any) => {
                          const event = booking.event || booking
                          return (
                            <EventCard
                              key={booking.booking_id || booking.id}
                              id={event.id}
                              banner_image_url={event.banner_image_url || ''}
                              sidebar_image_url={event.sidebar_image_url}
                              title={event.title || ''}
                              start_datetime={event.start_datetime || ''}
                              end_datetime={event.end_datetime || ''}
                              location={event.location || null}
                              platform_name={event.platform_name || null}
                              offer_price={booking.total_amount ?? event.offer_price ?? null}
                              list_price={event.list_price || '0'}
                              event_type_display={event.event_type_display || ''}
                              pricing_type={event.pricing_type}
                              availability_status={event.availability_status}
                              bookingId={booking.booking_id}
                              bookingStatus={booking.booking_status}
                              numSeats={booking.num_seats}
                              bookingNumber={booking.booking_number}
                              external_registration_url={event.external_registration_url}
                              onBeforeNavigate={saveBeforeNavigate}
                            />
                          )
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* Infinite Scroll Sentinel */}
                {activeTab === 'all' && eventsHasNextPage && (
                  <div ref={observerTarget} className='text-center py-6'>
                    {eventsIsFetchingNextPage && (
                      <div className='flex items-center justify-center py-6'>
                        <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500'></div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </main>
          </div>
        </div>
      </div>
    </div>
  )
}

export default EventListing
