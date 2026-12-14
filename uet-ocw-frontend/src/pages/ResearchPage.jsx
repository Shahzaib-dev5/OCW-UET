import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { deleteJson, fetchJson } from '../data/api'

export default function ResearchPage() {
  const { isApprovedInstructor, isInstructorMode, isAdmin } = useAuth()
  const [faculties, setFaculties] = useState([])
  const [departments, setDepartments] = useState([])
  const [researchPapers, setResearchPapers] = useState([])
  const [selectedFacultyId, setSelectedFacultyId] = useState(null)
  const [selectedDepartmentId, setSelectedDepartmentId] = useState(null)
  const [selectedType, setSelectedType] = useState('All')
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deletingPaperId, setDeletingPaperId] = useState(null)

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true)
        setError('')
        const [facultiesData, departmentsData, researchPapersData] = await Promise.all([
          fetchJson('/faculties'),
          fetchJson('/departments'),
          fetchJson('/research-papers'),
        ])

        setFaculties(facultiesData)
        setDepartments(departmentsData)
        setResearchPapers(researchPapersData)
      } catch (loadError) {
        setError(loadError.message || 'Unable to load research papers.')
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchTerm(searchTerm.trim().toLowerCase())
    }, 200)

    return () => window.clearTimeout(timer)
  }, [searchTerm])

  const facultyDepartments = useMemo(() => {
    if (!selectedFacultyId) return departments
    return departments.filter((department) => String(department.faculty_id) === String(selectedFacultyId))
  }, [departments, selectedFacultyId])

  useEffect(() => {
    if (!selectedFacultyId || !selectedDepartmentId) {
      return
    }

    if (!facultyDepartments.some((department) => String(department.id) === String(selectedDepartmentId))) {
      setSelectedDepartmentId(null)
    }
  }, [facultyDepartments, selectedDepartmentId, selectedFacultyId])

  const availableTypes = useMemo(() => {
    const values = researchPapers.map(getPaperType).filter(Boolean)
    return ['All', ...sortPaperTypes([...new Set(values)])]
  }, [researchPapers])

  const activeType = availableTypes.includes(selectedType) ? selectedType : 'All'

  const filteredPapers = useMemo(() => {
    let visiblePapers = researchPapers

    if (selectedDepartmentId) {
      visiblePapers = visiblePapers.filter((paper) => String(paper.department_id) === String(selectedDepartmentId))
    } else if (selectedFacultyId) {
      const departmentIds = new Set(facultyDepartments.map((department) => String(department.id)))
      visiblePapers = visiblePapers.filter((paper) => departmentIds.has(String(paper.department_id)))
    }

    if (activeType !== 'All') {
      visiblePapers = visiblePapers.filter((paper) => getPaperType(paper) === activeType)
    }

    if (debouncedSearchTerm) {
      visiblePapers = visiblePapers.filter((paper) => {
        const haystack = `${paper.title || ''} ${paper.authors || ''} ${paper.journal_name || ''} ${paper.conference_name || ''}`.toLowerCase()
        return haystack.includes(debouncedSearchTerm)
      })
    }

    return visiblePapers
  }, [activeType, debouncedSearchTerm, facultyDepartments, researchPapers, selectedDepartmentId, selectedFacultyId])

  const clearFilters = () => {
    setSelectedFacultyId(null)
    setSelectedDepartmentId(null)
    setSelectedType('All')
    setSearchTerm('')
  }

  const deletePaper = async (paper) => {
    if (!window.confirm(`Delete "${paper.title || 'this research paper'}"?`)) return
    try {
      setDeletingPaperId(paper.id)
      setError('')
      await deleteJson(`/research-papers/${paper.id}`)
      setResearchPapers((current) => current.filter((item) => item.id !== paper.id))
    } catch (removeError) {
      setError(removeError.message || 'Unable to delete the research paper.')
    } finally {
      setDeletingPaperId(null)
    }
  }

  const canCreatePaper = isAdmin || (isApprovedInstructor && isInstructorMode)
  const showManagementActions = isInstructorMode || isAdmin

  return (
    <div className="course-page research-page">
      <header className="course-hero-strip">
        <div className="container course-hero-inner">
          <div className="course-hero-copy">
            <nav className="breadcrumb-line" aria-label="Breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Research</span>
            </nav>
            <h2>Explore research</h2>
            <p>Publications, papers, and academic work from UET Lahore</p>
          </div>

          <form className="course-toolbar" role="search" onSubmit={(event) => event.preventDefault()}>
            <select
              aria-label="Faculty"
              value={selectedFacultyId || ''}
              onChange={(event) => {
                setSelectedFacultyId(event.target.value)
                setSelectedDepartmentId(null)
              }}
            >
              <option value="">All faculties</option>
              {faculties.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>{faculty.name}</option>
              ))}
            </select>
            <select
              aria-label="Department"
              value={selectedDepartmentId || ''}
              onChange={(event) => setSelectedDepartmentId(event.target.value)}
            >
              <option value="">All departments</option>
              {facultyDepartments.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
            <label className="visually-hidden" htmlFor="research-search">Search research papers</label>
            <input
              id="research-search"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by title, author, or venue"
            />
          </form>
        </div>
      </header>

      <main className="container page-block course-results-wrap">
        {error && <div className="alert-box">{error}</div>}

        {loading ? (
          <div className="loading-box" role="status">Loading research papers…</div>
        ) : (
          <>
            <section className="course-results-bar" aria-label="Research filters and result count">
              <div className="course-type-pills" role="list" aria-label="Publication type filters">
                {availableTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={activeType === type ? 'course-pill active' : 'course-pill'}
                    aria-pressed={activeType === type}
                    onClick={() => setSelectedType(type)}
                  >
                    {type}
                  </button>
                ))}
              </div>
              <div className="books-result-actions">
                <p className="course-result-count" aria-live="polite">
                  {filteredPapers.length} {filteredPapers.length === 1 ? 'paper' : 'papers'}
                </p>
                {canCreatePaper && <Link className="primary-button small" to="/research/new">+ Add Research Paper</Link>}
              </div>
            </section>

            {filteredPapers.length ? (
              <ol className="research-paper-list" role="list" aria-label="Research papers">
                {filteredPapers.map((paper, index) => {
                  const title = paper.title || 'Untitled research paper'
                  const detailsPath = `/research/${paper.id}`
                  const year = paper.publication_year || paper.publication_date?.slice(0, 4)

                  return (
                    <li key={paper.id} className="research-paper-row">
                      <span className="research-paper-number" aria-hidden="true">{index + 1}</span>
                      <Link className="research-paper-title" to={detailsPath}>{title}</Link>
                      <span className="research-paper-authors">
                        <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false">
                          <circle cx="6" cy="5" r="2" />
                          <path d="M2 13v-1a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v1H2Zm9-10a2 2 0 0 1 0 4m.5 2a3 3 0 0 1 2.5 3v1h-2" />
                        </svg>
                        <span>{paper.authors || 'Authors not specified'}</span>
                      </span>
                      <div className="research-paper-meta">
                        <span className="research-paper-year">{year || 'Year unknown'}</span>
                        <span className="research-paper-type">{getPaperType(paper)}</span>
                      </div>
                      <div className="research-paper-actions">
                        {paper.can_manage && showManagementActions && (
                          <div className="research-paper-management">
                            <Link className="lecture-edit-button book-edit-button" to={`${detailsPath}/edit`} aria-label={`Edit ${title}`}><EditIcon /></Link>
                            <button type="button" className="lecture-delete-button book-delete-button" aria-label={`Delete ${title}`} disabled={deletingPaperId === paper.id} onClick={() => deletePaper(paper)}><TrashIcon /></button>
                          </div>
                        )}
                        <Link className="research-paper-arrow" to={detailsPath} aria-label={`View details for ${title}`}>
                          <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false">
                            <path d="M8.5 3H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7.5M10 2.5h3.5V6m0-3.5L7.5 8.5" />
                          </svg>
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <section className="course-empty-state" aria-live="polite">
                <h3>No research papers match your search</h3>
                <p>Try a different keyword, faculty, department, or publication type.</p>
                <button type="button" className="details-button" onClick={clearFilters}>
                  Clear filters
                </button>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function EditIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false"><path d="M3 11.5V13h1.5l7.1-7.1-1.5-1.5L3 11.5zM10.8 3.7l1.5 1.5.7-.7a1.05 1.05 0 0 0-1.5-1.5z" /></svg>
}

function TrashIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 6v6.5h6V6M7 7.5v3.5M9 7.5v3.5" /></svg>
}

function sortPaperTypes(types) {
  const preferredOrder = ['Journal', 'Conference', 'Publication']
  return types.sort((left, right) => {
    const leftOrder = preferredOrder.indexOf(left)
    const rightOrder = preferredOrder.indexOf(right)
    if (leftOrder !== -1 || rightOrder !== -1) {
      return (leftOrder === -1 ? Number.MAX_SAFE_INTEGER : leftOrder) - (rightOrder === -1 ? Number.MAX_SAFE_INTEGER : rightOrder)
    }
    return left.localeCompare(right)
  })
}

function getPaperType(paper) {
  return titleCaseText(paper.publication_type || 'Publication')
}

function titleCaseText(value) {
  return String(value || '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}
