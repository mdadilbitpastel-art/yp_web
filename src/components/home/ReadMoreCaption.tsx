'use client'

import { useState, useMemo } from 'react'
import styles from '@/moduleCss/feeds.module.css'
import { useTheme } from '@/context/ThemeContext'
import { sanitizeDescriptionHtml } from '@/lib/sanitizeHtml'
import { truncateHtmlWords } from '@/lib/truncateHtml'

interface ReadMoreCaptionProps {
  content?: string | null
  wordLimit?: number
}

const ReadMoreCaption: React.FC<ReadMoreCaptionProps> = ({
  content,
  wordLimit = 20,

}) => {
  const [isExpanded, setIsExpanded] = useState(false)
    const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'
  // Shared sanitizer: strips the editor's font/colour/background and renders the
  // (Quill) caption faithfully via `.ql-render`, same as every description.
  const fullHtml = useMemo(() => sanitizeDescriptionHtml(content), [content])
  // The sanitizer returns "" on the server, where there is no DOM to cut in.
  const short = useMemo(
    () =>
      fullHtml
        ? truncateHtmlWords(fullHtml, wordLimit)
        : { html: '', truncated: false },
    [fullHtml, wordLimit]
  )
  if (!fullHtml) return null

  return (
    <div className={styles.feed_post_item_body_caption_wrapper}>
      <div
        className={`ql-render ${styles.feed_post_item_body_caption}`}
        dangerouslySetInnerHTML={{ __html: isExpanded ? fullHtml : short.html }}
        style={isLight ? { color: '#040F1F' } : undefined}
      />
      {short.truncated && (
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className={styles.feed_post_item_body_read_more}
        >
          {isExpanded ? 'show less' : `...${" "}show more`}
        </button>
      )}
    </div>
  )
}

export default ReadMoreCaption