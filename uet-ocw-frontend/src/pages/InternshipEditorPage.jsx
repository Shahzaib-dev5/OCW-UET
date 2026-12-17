import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { fetchJson, sendJson } from '../data/api'
import InstructorDepartmentField from '../components/InstructorDepartmentField'

const fields = {
  title: 'Title', slug: 'URL slug', category: 'Category', duration: 'Duration',
  eligibility: 'Eligibility', schedule: 'Schedule', thumbnail: 'Thumbnail URL',
  application_url: 'Application URL', start_date: 'Start date', end_date: 'End date',
}

export default function InternshipEditorPage() {
  const { internshipId } = useParams()
  const auth = useAuth()
  const path = '/skills-development'
  if (auth.loading) return <p className="container page-block">Loading account…</p>
  if (!auth.user) {
    const returnTo = internshipId ? `${path}/${internshipId}/edit` : `${path}/new`
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />
  }
  if (!auth.isAdmin && !auth.isApprovedInstructor) return <Navigate to="/account" replace />
  return <ProgramEditor key={internshipId || 'new'} id={internshipId} path={path} isAdmin={auth.isAdmin} instructorDepartmentId={auth.instructorDepartmentId} />
}

function ProgramEditor({ id, path, isAdmin, instructorDepartmentId }) {
  const navigate = useNavigate()
  const endpoint = id ? `${path}/${id}` : path
  const [form, setForm] = useState({})
  const [departments, setDepartments] = useState([])
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([fetchJson('/departments'), id ? fetchJson(endpoint) : null])
      .then(([items, program]) => {
        if (!active) return
        if (program && !program.can_manage) throw new Error('You do not have permission to edit this program.')
        setDepartments(items)
        setForm(program || { status: 'DRAFT' })
        setReady(true)
      })
      .catch((error) => { if (active) setError(error.message) })
    return () => { active = false }
  }, [endpoint, id])

  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const body = Object.fromEntries([...Object.keys(fields), 'description'].map((key) => [key, form[key]?.trim() || null]))
    body.department_id = instructorDepartmentId ?? Number(form.department_id)
    if (isAdmin) body.status = form.status || 'DRAFT'
    try {
      const saved = await sendJson(endpoint, { method: id ? 'PATCH' : 'POST', body })
      navigate(`${path}/${saved.id}`)
    } catch (error) {
      setError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="container page-block">
      <div className="content-panel">
        <h2>{id ? 'Edit skills development program' : 'Add skills development program'}</h2>
        {error && <p className="alert-box" role="alert">{error}</p>}
        {!ready && !error && <p role="status">Loading program editor…</p>}
        {ready && <form className="resource-form course-editor-form" onSubmit={submit}>
          {instructorDepartmentId ? <InstructorDepartmentField departmentId={instructorDepartmentId} departments={departments} /> : <label className="field-label">Department
            <select required value={form.department_id ?? ''} onChange={(event) => change('department_id', event.target.value)}>
              <option value="">Select department</option>
              {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
          {Object.entries(fields).map(([key, label]) => (
            <label key={key} className="field-label">{label}
              <input type={key.endsWith('_date') ? 'date' : 'text'} required={key === 'title' || key === 'slug'}
                value={form[key] ?? ''} onChange={(event) => change(key, event.target.value)} />
            </label>
          ))}
          <label className="field-label wide">Description
            <textarea value={form.description ?? ''} onChange={(event) => change('description', event.target.value)} />
          </label>
          {isAdmin ? <label className="field-label">Status
            <select value={form.status || 'DRAFT'} onChange={(event) => change('status', event.target.value)}>
              {['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED'].map((status) => <option key={status}>{status}</option>)}
            </select>
          </label> : <p className="wide">Changes are saved as a draft until an admin opens the program.</p>}
          <div className="form-actions"><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save Program'}</button></div>
        </form>}
        <Link to={path}>Back to Skills Development</Link>
      </div>
    </section>
  )
}
