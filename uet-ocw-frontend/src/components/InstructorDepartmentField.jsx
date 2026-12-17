export default function InstructorDepartmentField({ departmentId, departments }) {
  const department = departments.find(({ id }) => String(id) === String(departmentId))
  return (
    <label className="field-label">
      Approved department
      <input readOnly value={department?.name || `Department #${departmentId}`} />
    </label>
  )
}
