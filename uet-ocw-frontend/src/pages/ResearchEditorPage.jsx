import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import InstructorDepartmentField from '../components/InstructorDepartmentField'
import { fetchJson, sendJson, uploadFile } from '../data/api'

const emptyPaper = {
  department_id: '', title: '', abstract: '', authors: '', publication_type: 'Journal',
  journal_name: '', conference_name: '', publication_date: '', publication_year: '',
  doi: '', keywords: '', paper_url: '', pdf_url: '', status: 'DRAFT',
}

export default function ResearchEditorPage() {
  const { user, loading, isApprovedInstructor, isAdmin, instructorDepartmentId, setViewMode } = useAuth()
  const navigate = useNavigate()
  const { researchId } = useParams()
  const editing = Boolean(researchId)
  const [faculties, setFaculties] = useState([])
  const [departments, setDepartments] = useState([])
  const [selectedFaculty, setSelectedFaculty] = useState('')
  const [form, setForm] = useState(emptyPaper)
  const [pdfFile, setPdfFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([fetchJson('/faculties'), fetchJson('/departments')])
      .then(([facultyData, departmentData]) => {
        setFaculties(facultyData)
        setDepartments(departmentData)
      })
      .catch((loadError) => setError(loadError.message || 'Unable to load the research paper form.'))
  }, [])

  useEffect(() => {
    if (!editing) return
    fetchJson(`/research-papers/${researchId}`)
      .then((paper) => {
        if (!paper.can_manage) throw new Error('You cannot edit this research paper.')
        setForm({
          department_id: paper.department_id || '', title: paper.title || '', abstract: paper.abstract || '',
          authors: paper.authors || '', publication_type: paper.publication_type || 'Journal',
          journal_name: paper.journal_name || '', conference_name: paper.conference_name || '',
          publication_date: paper.publication_date || '', publication_year: paper.publication_year || '',
          doi: paper.doi || '', keywords: paper.keywords || '', paper_url: paper.paper_url || '',
          pdf_url: paper.pdf_url || '', status: paper.status || 'DRAFT',
        })
        setSelectedFaculty(paper.department?.faculty_id || '')
      })
      .catch((loadError) => setError(loadError.message || 'Unable to load the research paper.'))
  }, [editing, researchId])

  useEffect(() => {
    if (isApprovedInstructor) setViewMode('instructor')
  }, [isApprovedInstructor, setViewMode])

  const visibleDepartments = useMemo(() => selectedFaculty
    ? departments.filter((item) => String(item.faculty_id) === String(selectedFaculty))
    : departments, [departments, selectedFaculty])

  if (loading) return <div className="container page-block"><div className="loading-box">Loading instructor tools...</div></div>
  if (!user) return <Navigate to={`/login?returnTo=${encodeURIComponent('/research/new')}`} replace />
  if (!isApprovedInstructor && !isAdmin) return <Navigate to="/account" replace />

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }))
  const submit = async (event) => {
    event.preventDefault()
    try {
      setSaving(true)
      setError('')
      let pdfUrl = form.pdf_url
      if (pdfFile) {
        const uploaded = await uploadFile({ file: pdfFile, folder: 'research/papers' })
        pdfUrl = uploaded.local_url || uploaded.public_url || uploaded.relative_path || pdfUrl
      }
      const payload = {
        ...form,
        department_id: instructorDepartmentId ?? Number(form.department_id),
        publication_year: form.publication_year ? Number(form.publication_year) : null,
        pdf_url: pdfUrl || null,
      }
      if (editing) delete payload.status
      Object.keys(payload).forEach((key) => { if (payload[key] === '') payload[key] = null })
      const saved = await sendJson(editing ? `/research-papers/${researchId}` : '/research-papers', {
        method: editing ? 'PATCH' : 'POST', body: payload,
      })
      navigate(`/research/${saved.id}`)
    } catch (submitError) {
      setError(submitError.message || 'Unable to save the research paper.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="course-page research-editor-page">
    <header className="course-hero-strip"><div className="container course-hero-inner"><div className="course-hero-copy">
      <nav className="breadcrumb-line"><Link to="/">Home</Link><span>/</span><Link to="/research">Research Papers</Link><span>/</span><span>{editing ? 'Edit' : 'Add'}</span></nav>
      <h2>{editing ? 'Edit research paper' : 'Add research paper'}</h2>
      <p>{editing ? 'Update your paper details and PDF.' : 'Create a draft paper. It appears publicly only after admin approval.'}</p>
    </div></div></header>
    <main className="container page-block course-results-wrap"><section className="content-panel">
      <form className="resource-form course-editor-form" onSubmit={submit}>
        {instructorDepartmentId ? <InstructorDepartmentField departmentId={instructorDepartmentId} departments={departments} /> : <>
        <label className="field-label">Faculty<select value={selectedFaculty} onChange={(event) => { setSelectedFaculty(event.target.value); update('department_id', '') }}><option value="">All faculties</option>{faculties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="field-label">Department<select required value={form.department_id} onChange={(event) => update('department_id', event.target.value)}><option value="">Select department</option>{visibleDepartments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </>}
        <div className="field-label course-approval-note"><span>Approval status</span><strong>Draft until admin publishes</strong></div>
        <label className="field-label wide">Paper title<input required value={form.title} onChange={(event) => update('title', event.target.value)} /></label>
        <label className="field-label wide">Authors<input value={form.authors} onChange={(event) => update('authors', event.target.value)} placeholder="Separate names with commas" /></label>
        <label className="field-label">Publication type<select value={form.publication_type} onChange={(event) => update('publication_type', event.target.value)}><option>Journal</option><option>Conference</option><option>Publication</option><option>Thesis</option><option>Report</option></select></label>
        <label className="field-label">Publication date<input type="date" value={form.publication_date} onChange={(event) => update('publication_date', event.target.value)} /></label>
        <label className="field-label">Journal name<input value={form.journal_name} onChange={(event) => update('journal_name', event.target.value)} /></label>
        <label className="field-label">Conference name<input value={form.conference_name} onChange={(event) => update('conference_name', event.target.value)} /></label>
        <label className="field-label">Publication year<input type="number" min="1900" max="2200" value={form.publication_year} onChange={(event) => update('publication_year', event.target.value)} /></label>
        <label className="field-label">DOI<input value={form.doi} onChange={(event) => update('doi', event.target.value)} /></label>
        <label className="field-label wide">Abstract<textarea value={form.abstract} onChange={(event) => update('abstract', event.target.value)} /></label>
        <label className="field-label wide">Keywords<input value={form.keywords} onChange={(event) => update('keywords', event.target.value)} /></label>
        <label className="field-label wide">External paper URL<input type="url" value={form.paper_url} onChange={(event) => update('paper_url', event.target.value)} /></label>
        <label className="field-label wide">PDF<input type="file" accept="application/pdf,.pdf" onChange={(event) => setPdfFile(event.target.files?.[0] || null)} />{form.pdf_url && <small>Current PDF: {form.pdf_url}</small>}</label>
        <div className="form-actions"><button className="primary-button auth-submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Update Research Paper' : 'Create Research Paper'}</button><Link className="secondary-action-button" to={editing ? `/research/${researchId}` : '/research'}>Cancel</Link></div>
      </form>{error && <div className="alert-box compact">{error}</div>}
    </section></main>
  </div>
}
