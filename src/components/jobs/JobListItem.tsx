'use client'

import { memo, useMemo } from 'react'
import Link from 'next/link'
import { Bookmark, LoaderCircle, Sparkles } from 'lucide-react'
import styles from '@/moduleCss/jobs.module.css'
import { plainText } from '@/lib/companyList'
import { getTimeAgoJobListing } from '@/helpers/dateFormatter'
import { LogoWithFallback } from '../commonUI/InitialAvatar'
import JobLocations from '../commonUI/JobLocations'

// `is_featured` arrives as a boolean today; also accept 1 / "1" / "true" so a
// string "0" from the backend can't light up the strip by being truthy.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isFeaturedJob = (job: any): boolean =>
  job?.is_featured === true ||
  job?.is_featured == 1 ||
  job?.is_featured === 'true'

interface JobListItemProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  job: any
  /** Place in the list, for the staggered entrance (the caller caps it). */
  index: number
  isLight: boolean
  isSaved: boolean
  isSaving: boolean
  onOpenJob: (jobId: string) => void
  onOpenCompany: (companyId: string) => void
  /** A link on the card is followed: remember the list position. */
  onLeave: () => void
  onToggleSave: (jobId: string, isSaved: boolean) => void
}

/**
 * One card of the /jobs list. Memoized: the list can hold hundreds of them, and
 * typing in the search box renders the page on every letter. So every callback
 * must keep its identity between renders.
 */
const JobListItem = memo(function JobListItem ({
  job,
  index,
  isLight,
  isSaved,
  isSaving,
  onOpenJob,
  onOpenCompany,
  onLeave,
  onToggleSave
}: JobListItemProps) {
  const isFeatured = isFeaturedJob(job)
  const shortDescription: unknown = job.short_description
  // Parses HTML. Empty: the card leaves the line out.
  const description = useMemo(
    () =>
      typeof shortDescription === 'string' ? plainText(shortDescription) : '',
    [shortDescription]
  )
  const timeAgo = getTimeAgoJobListing(job.updated_at || job.created_at)

  return (
    <div
      className={`${styles.jobListing_job_item} ${styles.jobListing_job_item_animated} ${
        isFeatured ? styles.jobListing_job_item_featured : ''
        // `job-card-app`: plain marker for the phone-only
        // card layout in jobs.module.css.
      } card-hover job-card-app`}
      onClick={() => onOpenJob(job.id)}
      style={{
        cursor: 'pointer',
        animationDelay: `${index * 55}ms`,
      }}
    >
      {isFeatured ? (
        <span className={styles.jobListing_featured_strip}>
          <Sparkles aria-hidden='true' />
          Featured
        </span>
      ) : null}
      <div className={styles.jobListing_card_main}>
        {/* Row 1: circle logo | title + company | save */}
        <div className={styles.jobListing_job_item_header}>
          <div
            className={styles.jobListing_card_logo}
            onClick={e => {
              // Without a company it is part of the card.
              if (!job?.company_id) return
              e.stopPropagation()
              onOpenCompany(job.company_id)
            }}
          >
            <LogoWithFallback
              src={job?.company_logo_url}
              name={job?.company_name || job?.title || ''}
              size={64}
              borderRadius={14}
              alt={`${job.company_name} logo`}
              imgClassName={styles.jobListing_job_item_logo_img}
            />
          </div>

          {/* Title → company → location, stacked beside the logo */}
          <div className={styles.jobListing_job_item_headtext}>
            <h3
              className={styles.jobListing_job_item_title}
              style={
                isLight ? { color: '#040F1F' } : undefined
              }
            >
              {/* The card's click covers the rest of it; this
                  is the way in for the keyboard and a new tab.
                  No prefetch: one page per card otherwise. */}
              <Link
                href={`/jobs/${job.id}`}
                prefetch={false}
                onClick={e => {
                  e.stopPropagation()
                  onLeave()
                }}
                className='rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#20BDFF]'
              >
                {job.title}
              </Link>
            </h3>
            <p
              className={`${styles.jobListing_job_item_company} ${styles.jobListing_job_item_company_link}`}
              // Coloured in the stylesheet, so that it always reads as a link.
            >
              <svg
                className={styles.jobListing_job_item_company_icon}
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='1.8'
                strokeLinecap='round'
                strokeLinejoin='round'
                aria-hidden='true'
              >
                <path d='M3 21h18' />
                <path d='M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16' />
                <path d='M16 21V9h3a2 2 0 0 1 2 2v10' />
                <path d='M8 7h2M8 11h2M8 15h2' />
              </svg>
              {job.company_id ? (
                <Link
                  href={`/company/${job.company_id}`}
                  prefetch={false}
                  onClick={e => {
                    e.stopPropagation()
                    onLeave()
                  }}
                  className='min-w-0 truncate rounded hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#20BDFF]'
                >
                  {job.company_name}
                </Link>
              ) : (
                <span>{job.company_name}</span>
              )}
            </p>
            {job.location?.length ? (
              <div
                className={styles.jobListing_job_item_location_row}
              >
                <JobLocations
                  locations={job.location}
                  isLight={isLight}
                  title={job.title}
                />
              </div>
            ) : null}
          </div>

          {/* Save (bookmark icon) */}
          <button
            type='button'
            onClick={e => {
              e.stopPropagation()
              onToggleSave(job.id, isSaved)
            }}
            disabled={isSaving}
            aria-label={
              isSaved ? 'Remove from saved' : 'Save job'
            }
            title={isSaved ? 'Saved' : 'Save job'}
            className={`${styles.jobListing_bookmark_btn} ${
              isSaved ? styles.jobListing_bookmark_active : ''
            }`}
          >
            {isSaving ? (
              <LoaderCircle
                className={styles.jobListing_spin}
              />
            ) : (
              <Bookmark
                fill={isSaved ? 'currentColor' : 'none'}
              />
            )}
          </button>
        </div>

        {/* Row 2: posted time + employment type, left-aligned */}
        <div className={styles.jobListing_job_item_chips}>
          <span
            className={styles.jobListing_chip}
            // Hidden, not left out: the phone layout places
            // the first chip in the corner.
            style={
              timeAgo
                ? undefined
                : { display: 'none' }
            }
          >
            <svg
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              aria-hidden='true'
            >
              <circle cx='12' cy='12' r='9' />
              <path d='M12 7v5l3 2' />
            </svg>
            {timeAgo}
          </span>
          {job.employment_type ? (
            <span className={styles.jobListing_chip}>
              <svg
                xmlns='http://www.w3.org/2000/svg'
                viewBox='0 0 2048 2048'
                aria-hidden='true'
              >
                <path d='M0 0h2048v2048H0z' fill='none' />
                <path
                  fill='currentColor'
                  d='M1582 1065q41 72 61 150t21 161v103l-640 321l-640-321q0-60 1-112t9-101t24-98t48-103L256 960v587q29 10 52 28t41 42t26 52t9 59v320H0v-320q0-30 9-58t26-53t40-42t53-28V896L0 832l1024-512l1024 512zM256 1728q0-26-19-45t-45-19t-45 19t-19 45v192h128zm30-896l738 369l738-369l-738-369zm1250 568q0-77-15-143t-53-135l-444 222l-444-222q-33 58-50 122t-18 132v24l512 256z'
                />
              </svg>
              {job.employment_type}
            </span>
          ) : null}
        </div>

        {/* Row 3: short description — only when present */}
        {description && (
          <p
            className={styles.jobListing_job_item_desc}
            style={isLight ? { color: '#555' } : undefined}
          >
            {description}
          </p>
        )}

        {/* Row 4: job sector + View Job button */}
        <div className={styles.jobListing_job_item_footer}>
          {job.job_sector ? (
            <span className={styles.jobListing_sector_chip}>
              <svg
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='1.8'
                strokeLinecap='round'
                strokeLinejoin='round'
                aria-hidden='true'
              >
                <rect x='2' y='7' width='20' height='14' rx='2' />
                <path d='M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' />
              </svg>
              {job.job_sector}
            </span>
          ) : (
            <span />
          )}

          <button
            type='button'
            className={styles.jobListing_view_details}
            onClick={e => {
              e.stopPropagation()
              onOpenJob(job.id)
            }}
          >
            View details
            <svg
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              aria-hidden='true'
            >
              <path d='M5 12h14' />
              <path d='m12 5 7 7-7 7' />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
})

export default JobListItem
