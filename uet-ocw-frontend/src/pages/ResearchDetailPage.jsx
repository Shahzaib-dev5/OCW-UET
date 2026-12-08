import { useEffect, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { fetchJson, fileNameFromUrl, fileUrl } from '../data/api'

export default function ResearchDetailPage() {
  const { isInstructorMode, isAdmin } = useAuth()
  const { researchId } = useParams()
  const [paper, setPaper] = useState(null)
  const [authors, setAuthors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [shareStatus, setShareStatus] = useState('')
  const shareTimerRef = useRef(null)

  useEffect(() => {
    async function loadPaper() {
      try {
        setLoading(true)
        setError('')

        const [paperData, authorLinks] = await Promise.all([
          fetchJson(`/research-papers/${researchId}`),
          fetchJson(`/research-paper-authors/paper/${researchId}`),
        ])

        setPaper(paperData)

        const authorResults = await Promise.all(
          authorLinks.map(async (link) => {
            const author = await fetchJson(`/authors/${link.author_id}`)
            return { ...author, author_order: link.author_order }
          })
        )

        setAuthors(authorResults.sort((a, b) => (a.author_order || 0) - (b.author_order || 0)))
      } catch (loadError) {
        setError(loadError.message || 'Unable to load research paper details.')
      } finally {
        setLoading(false)
      }
    }

    loadPaper()
  }, [researchId])

  useEffect(() => () => {
    if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current)
  }, [])

  if (loading) {
    return <div className="container page-block"><div className="loading-box">Loading research paper details...</div></div>
  }

  if (error) {
    return (
      <div className="container page-block">
        <div className="alert-box">{error}</div>
        <Link to="/research" className="primary-button small">Back to research</Link>
      </div>
    )
  }

  if (!paper) {
    return (
      <div className="container page-block">
        <div className="content-panel">
          <p className="eyebrow">Research paper not found</p>
          <h2>We could not find this paper.</h2>
          <Link to="/research" className="primary-button small">Back to research</Link>
        </div>
      </div>
    )
  }

  const summary = stripHtml(paper.abstract || '')

  const handleShare = async () => {
    const shareData = {
      title: paper.title,
      text: summary || 'Research paper from UET Lahore Open Courseware',
      url: window.location.href,
    }

    try {
      if (navigator.share) {
        await navigator.share(shareData)
        return
      }

      await navigator.clipboard.writeText(window.location.href)
      setShareStatus('Link copied')
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current)
      shareTimerRef.current = window.setTimeout(() => setShareStatus(''), 1800)
    } catch {
      setShareStatus('Unable to share')
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current)
      shareTimerRef.current = window.setTimeout(() => setShareStatus(''), 1800)
    }
  }

  const authorNames = authors.map((author) => author.name).filter(Boolean)
  const metadata = [
    ['Authors', authorNames.length ? authorNames.join(', ') : paper.authors],
    ['Publication date', paper.publication_date || paper.publication_year],
    ['Journal', paper.journal_name],
    ['Conference', paper.conference_name],
    ['Department', paper.department?.name],
    ['DOI', paper.doi],
    ['Keywords', paper.keywords],
  ].filter(([, value]) => value)

  return (
    <article className="container page-block research-record">
      <Link to="/research">Back to Research Papers</Link>
      <div className="research-record-layout">
        <div>
          <h1>{paper.title}</h1>
          <dl className="research-record-metadata">
            {metadata.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
            {paper.abstract && (
              <div>
                <dt>Abstract</dt>
                <dd className="html-content" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(paper.abstract) }} />
              </div>
            )}
          </dl>
        </div>
        <aside className="research-record-actions" aria-label="Paper links and actions">
          {paper.paper_url && <a href={fileUrl(paper.paper_url)} target="_blank" rel="noreferrer">View publication</a>}
          {paper.pdf_url && <>
            <a href={fileUrl(paper.pdf_url)} target="_blank" rel="noreferrer">View PDF</a>
            <a href={fileUrl(paper.pdf_url)} download={fileNameFromUrl(paper.pdf_url, paper.title)}>Download PDF</a>
          </>}
          {paper.external_url && <a href={paper.external_url} target="_blank" rel="noreferrer">Open research platform</a>}
          {paper.can_manage && (isInstructorMode || isAdmin) && (
            <Link to={`/research/${paper.id}/edit`}>Edit research paper</Link>
          )}
          <button type="button" className="secondary-action-button" onClick={handleShare}>Share</button>
          {shareStatus && <p role="status">{shareStatus}</p>}
        </aside>
      </div>
    </article>
  )
}

function stripHtml(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}
