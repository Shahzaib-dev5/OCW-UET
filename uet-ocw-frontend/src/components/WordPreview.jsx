import { useRef, useState } from 'react'
import DocumentReader from './DocumentReader'

export default function WordPreview({ word }) {
  const viewportRef = useRef(null)
  const articleRef = useRef(null)
  const [activeEntry, setActiveEntry] = useState(0)

  function goToSection(index) {
    const viewport = viewportRef.current
    const heading = articleRef.current.querySelector(`[data-preview-heading="${index}"]`)
    setActiveEntry(index)
    if (!heading) {
      viewport.scrollTo(0, 0)
      return
    }
    const top = heading.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    heading.focus({ preventScroll: true })
    viewport.scrollTo(0, viewport.scrollTop + top - 16)
  }

  return (
    <DocumentReader
      label="Word preview"
      entries={word.entries}
      activeEntry={activeEntry}
      onNavigate={goToSection}
      viewportRef={viewportRef}
    >
      <article ref={articleRef} className="word-document-preview" dangerouslySetInnerHTML={word.markup} />
    </DocumentReader>
  )
}
