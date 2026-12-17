import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { fetchJson, sendJson } from '../data/api'
import { useAuth } from '../auth/AuthContext'
import './AccountPage.css'

const statusLabels = {
  NONE: 'Not applied',
  PENDING: 'Under review',
  APPROVED: 'Approved',
  REJECTED: 'Declined',
  REVOKED: 'Revoked',
}

const applicationFields = [
  { name: 'qualifications', label: 'Qualifications', hint: 'Degrees, certifications or relevant experience', rows: 2 },
  { name: 'expertise', label: 'Areas of expertise', hint: 'The subjects or skills you want to teach', rows: 2 },
  { name: 'teaching_bio', label: 'Teaching bio', hint: 'A short introduction for your students', rows: 3 },
  { name: 'contact_details', label: 'Contact details', hint: 'Email or phone number' },
  { name: 'affiliation', label: 'Affiliation', hint: 'School, company or independent', optional: true },
]

function formatLabel(value) {
  return value.toLowerCase().replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
}

export default function AccountPage() {
  const { user, loading, refreshUser, isApprovedInstructor, setViewMode } = useAuth()
  const [details, setDetails] = useState(null)
  const [applicationOpen, setApplicationOpen] = useState(false)
  const instructorHeadingRef = useRef(null)
  const accountId = user?.id
  const account = details?.accountId === accountId ? details : null

  useEffect(() => {
    if (accountId == null) return
    let active = true
    Promise.allSettled([
      fetchJson('/course-enrollments'),
      fetchJson('/course-enrollments/resources'),
      fetchJson('/instructor-applications/me'),
    ]).then(([courses, resources, application]) => {
      if (active) setDetails({ accountId, courses, resources, application })
    })
    return () => { active = false }
  }, [accountId])

  if (loading && !user) return <div className="container page-block"><div className="loading-box">Loading account…</div></div>
  if (!user) return <Navigate to="/login?returnTo=%2Faccount" replace />

  const name = user.full_name?.trim() || user.username || 'Account'
  const initials = name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()
  const application = account?.application.value
  const instructorStatus = isApprovedInstructor ? 'APPROVED' : application?.status || user.instructor_status || 'NONE'
  const needsDepartment = instructorStatus === 'PENDING' && Boolean(application) && !application.department_id
  const canApply = !isApprovedInstructor && (needsDepartment || ['NONE', 'REJECTED', 'REVOKED'].includes(instructorStatus))
  const isReapplying = ['REJECTED', 'REVOKED'].includes(instructorStatus)
  let instructorMessage = 'Apply to teach courses and share learning resources.'
  if (isApprovedInstructor) instructorMessage = 'Your application was approved. You can now manage courses.'
  else if (!canApply && account?.application.status === 'rejected') instructorMessage = 'Application details are temporarily unavailable.'
  else if (needsDepartment) instructorMessage = 'Select a department to complete your application.'
  else if (instructorStatus === 'PENDING') instructorMessage = 'Your application is under review.'
  else if (isReapplying) instructorMessage = application?.review_reason || 'You can submit a new application.'

  function onApplicationSaved(saved) {
    setDetails((current) => ({ ...current, application: { status: 'fulfilled', value: saved } }))
    setApplicationOpen(false)
    requestAnimationFrame(() => instructorHeadingRef.current?.focus())
    refreshUser()
  }

  return (
    <div className="account-page">
      <div className="container account-page-inner">
        <h1>My account</h1>
        <div className="account-profile-layout">
          <section className="account-profile" aria-labelledby="account-profile-name">
            <div className="account-avatar" aria-hidden="true">{initials}</div>
            <h2 id="account-profile-name">{name}</h2>
            <p className="account-profile-email">{user.email}</p>
            <dl className="account-profile-details">
              <div>
                <dt>Account role</dt>
                <dd>{formatLabel(user.role?.name || 'STUDENT')}</dd>
              </div>
              <div>
                <dt>Instructor status</dt>
                <dd>{statusLabels[instructorStatus] || formatLabel(instructorStatus)}</dd>
              </div>
              {application?.department && (
                <div>
                  <dt>{isApprovedInstructor ? 'Approved department' : 'Requested department'}</dt>
                  <dd>{application.department.name}</dd>
                </div>
              )}
            </dl>
          </section>

          <div className="account-main">
            <section aria-labelledby="account-learning-title">
              <h2 id="account-learning-title">My learning</h2>
              <div className="account-learning-grid">
                <EnrollmentList title="Courses" result={account?.courses} links={[['Browse courses', '/courses']]} />
                <EnrollmentList
                  title="Books and skills"
                  result={account?.resources}
                  links={[['Browse books', '/books'], ['Explore skills', '/skills-development']]}
                />
              </div>
            </section>

            <section className="account-instructor" aria-labelledby="account-instructor-title">
              <div>
                <h2 id="account-instructor-title" ref={instructorHeadingRef} tabIndex={-1}>Instructor application</h2>
                <p className="account-instructor-status" aria-live="polite">{instructorMessage}</p>
              </div>
              {isApprovedInstructor && (
                <Link className="account-primary-action" to="/my-courses" onClick={() => setViewMode('instructor')}>Open instructor tools</Link>
              )}
              {canApply && (
                <button className="account-primary-action" type="button" onClick={() => setApplicationOpen(true)}>
                  {needsDepartment ? 'Select department' : isReapplying ? 'Apply again' : 'Become an instructor'}
                </button>
              )}
            </section>
          </div>
        </div>
      </div>
      {applicationOpen && canApply && (
        <InstructorApplicationDialog application={application} completing={needsDepartment} onClose={() => setApplicationOpen(false)} onSaved={onApplicationSaved} />
      )}
    </div>
  )
}

function EnrollmentList({ title, result, links }) {
  const items = result?.value || []
  const emptyMessage = !result ? 'Loading requests…' : result.status === 'rejected' ? 'Requests could not be loaded.' : 'No requests yet.'

  return (
    <section className="account-learning-card">
      <h3>{title}</h3>
      {items.length ? (
        <ul className="account-enrollments">
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.course?.title || item.resource?.title || `${formatLabel(item.resource_type || 'Resource')} #${item.resource_id || item.course_id || item.id}`}</strong>
              {item.status && (
                <span className="account-status-badge" data-status={item.status}>{statusLabels[item.status] || formatLabel(item.status)}</span>
              )}
              {item.review_reason && <p>{item.review_reason}</p>}
            </li>
          ))}
        </ul>
      ) : <p className="account-learning-empty">{emptyMessage}</p>}
      <div className="account-learning-links">
        {links.map(([label, to]) => <Link key={to} to={to}>{label} <span aria-hidden="true">→</span></Link>)}
      </div>
    </section>
  )
}

function InstructorApplicationDialog({ application, completing, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const [form, setForm] = useState(() => Object.fromEntries(applicationFields.map(({ name }) => [name, application?.[name] || ''])))
  const [catalog, setCatalog] = useState(null)
  const [facultyId, setFacultyId] = useState(application?.faculty_id ? String(application.faculty_id) : '')
  const [departmentId, setDepartmentId] = useState(application?.department_id ? String(application.department_id) : '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const selectedFaculty = catalog?.faculties.find(({ id }) => String(id) === facultyId)
  const departments = selectedFaculty ? catalog.departments.filter(({ faculty_id }) => faculty_id === selectedFaculty.id) : []
  const selectedDepartment = departments.find((department) => String(department.id) === departmentId)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([fetchJson('/faculties'), fetchJson('/departments')])
      .then(([faculties, items]) => {
        const departments = items.filter(({ is_active, faculty_id }) => is_active && faculty_id != null)
        const availableFaculties = new Set(departments.map(({ faculty_id }) => faculty_id))
        if (active) setCatalog({ faculties: faculties.filter(({ is_active, id }) => is_active && availableFaculties.has(id)), departments })
      })
      .catch(() => {
        if (active) setError('The faculty and department list could not be loaded. Reopen the application to try again.')
      })
    return () => { active = false }
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (submitting || !selectedDepartment) return
    const body = Object.fromEntries(Object.entries(form).map(([name, value]) => [name, value.trim()]))
    const missingField = applicationFields.find(({ name, optional }) => !optional && !body[name])
    if (missingField) {
      setError(`Please enter your ${missingField.label.toLowerCase()}.`)
      event.currentTarget.elements.namedItem(missingField.name)?.focus()
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const saved = await sendJson('/instructor-applications', {
        body: { ...body, faculty_id: Number(facultyId), department_id: selectedDepartment.id },
      })
      onSaved(saved)
    } catch (submitError) {
      setError(submitError.message || 'Unable to submit your application. Please try again.')
      setSubmitting(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="account-application-dialog"
      aria-labelledby="account-application-title"
      aria-describedby="account-application-intro"
      onCancel={(event) => {
        event.preventDefault()
        if (!submitting) onClose()
      }}
    >
      <form onSubmit={submit}>
        <header className="account-dialog-header">
          <div>
            <h2 id="account-application-title">{completing ? 'Select your department' : application ? 'Apply again' : 'Become an instructor'}</h2>
            <p id="account-application-intro">Choose the department where you’d like to teach and add material.</p>
          </div>
          <button type="button" className="account-dialog-close" aria-label="Close application" onClick={onClose} disabled={submitting}>×</button>
        </header>
        <fieldset className="account-dialog-fields" disabled={submitting}>
          <div className="account-field">
            <label htmlFor="account-application-faculty">Faculty</label>
            <select id="account-application-faculty" required disabled={!catalog?.faculties.length} value={selectedFaculty?.id || ''} onChange={(event) => {
              setFacultyId(event.target.value)
              setDepartmentId('')
            }}>
              <option value="">{catalog ? (catalog.faculties.length ? 'Select faculty' : 'No faculties available') : 'Loading faculties…'}</option>
              {catalog?.faculties.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          <div className="account-field">
            <label htmlFor="account-application-department">Department</label>
            <select id="account-application-department" required disabled={!selectedFaculty} value={selectedDepartment?.id || ''} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">{selectedFaculty ? 'Select department' : 'Select a faculty first'}</option>
              {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {applicationFields.map(({ name, label, hint, rows, optional }) => {
            const Control = rows ? 'textarea' : 'input'
            return (
              <div key={name} className={rows ? 'account-field account-field-wide' : 'account-field'}>
                <label htmlFor={`account-${name}`}>{label} {optional && <small>(optional)</small>}</label>
                <small id={`account-${name}-hint`}>{hint}</small>
                <Control
                  id={`account-${name}`}
                  name={name}
                  rows={rows}
                  value={form[name]}
                  aria-describedby={`account-${name}-hint`}
                  required={!optional}
                  onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))}
                />
              </div>
            )
          })}
          {error && <p className="account-dialog-error" role="alert">{error}</p>}
        </fieldset>
        <footer className="account-dialog-actions">
          <button type="button" className="account-secondary-action" disabled={submitting} onClick={onClose}>Cancel</button>
          <button type="submit" className="account-primary-action" disabled={submitting || !selectedDepartment}>{submitting ? 'Submitting…' : 'Submit application'}</button>
        </footer>
      </form>
    </dialog>
  )
}
