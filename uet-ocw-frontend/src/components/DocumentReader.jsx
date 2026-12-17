import { useEffect, useRef, useState } from 'react'

export default function DocumentReader({ label, entries, activeEntry, onNavigate, controls, viewportRef, children, contentsStatus }) {
  const readerRef = useRef(null)
  const [fullScreen, setFullScreen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    function syncFullScreen() {
      setFullScreen(document.fullscreenElement === readerRef.current)
    }
    document.addEventListener('fullscreenchange', syncFullScreen)
    return () => document.removeEventListener('fullscreenchange', syncFullScreen)
  }, [])

  async function toggleFullScreen() {
    if (expanded) {
      setExpanded(false)
    } else if (fullScreen) {
      await document.exitFullscreen()
    } else if (document.fullscreenEnabled) {
      try {
        await readerRef.current.requestFullscreen()
      } catch {
        setExpanded(true)
      }
    } else {
      setExpanded(true)
    }
  }

  function handleExpandedKeys(event) {
    if (!expanded) return
    if (event.key === 'Escape') setExpanded(false)
    if (event.key !== 'Tab') return
    const focusable = readerRef.current.querySelectorAll('button:not(:disabled), [tabindex="0"], a[href]')
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <section
      ref={readerRef}
      className={expanded ? 'document-reader document-reader--expanded' : 'document-reader'}
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined}
      aria-label={label}
      onKeyDown={handleExpandedKeys}
    >
      <nav className="document-reader-contents" aria-label="Table of contents">
        <h2>Table of contents</h2>
        {entries.length ? (
          <ul>
            {entries.map(({ title, depth }, index) => (
              <li key={index}>
                <button
                  type="button"
                  aria-current={index === activeEntry ? 'location' : undefined}
                  style={{ '--outline-depth': Math.min(depth, 5) }}
                  onClick={() => onNavigate(index)}
                >
                  {title}
                </button>
              </li>
            ))}
          </ul>
        ) : <p role="status">{contentsStatus}</p>}
      </nav>
      <div className="document-reader-main">
        <div className="document-reader-controls" role="group" aria-label="Preview controls">
          {controls}
          <button type="button" onClick={toggleFullScreen}>{fullScreen || expanded ? 'Exit full screen' : 'Full screen'}</button>
        </div>
        <div ref={viewportRef} className="document-reader-viewport" role="region" aria-label="Document content" tabIndex={0}>
          {children}
        </div>
      </div>
    </section>
  )
}
