from flask import Blueprint, jsonify, request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, OperationalError

from app.extensions import db
from app.models.course import AccessLevel, Course
from app.models.department import Department
from app.models.faculty import Faculty
from app.models.resource import BookDepartmentVisibility, BookFacultyVisibility, CourseResource, CourseResourceType
from app.services.authz import can_manage_course, can_view_book_learning, can_view_course_learning, can_view_course_record, can_view_course_resources, current_user, enrollment_status_for, is_admin, is_approved_instructor
from app.services.course_moderation import course_content_changed


course_resources_bp = Blueprint(
    "course_resources",
    __name__,
    url_prefix="/api/course-resources"
)


@course_resources_bp.route("", methods=["GET"])
def get_course_resources():
    try:
        query = select(CourseResource).order_by(CourseResource.display_order, CourseResource.id)
        resources = db.session.scalars(query).all()
        resources = [
            resource for resource in resources
            if (resource.course and can_view_course_record(resource.course))
            or (resource.course_id is None and resource.resource_type == CourseResourceType.BOOK)
        ]
    except OperationalError:
        db.session.rollback()
        return _error("Database is unavailable. Check your database settings", 503)

    return jsonify({
        "status": "success",
        "data": [_serialize_resource(resource) for resource in resources]
    })


@course_resources_bp.route("/course/<int:course_id>", methods=["GET"])
def get_resources_by_course(course_id):
    try:
        course = db.session.get(Course, course_id)
        if course is None:
            return _error("Course not found", 404)
        if not can_view_course_record(course):
            return _error("Course is awaiting admin approval", 404)
        resources = db.session.scalars(
            select(CourseResource)
            .where(CourseResource.course_id == course_id)
            .order_by(CourseResource.display_order, CourseResource.id)
        ).all()
    except OperationalError:
        db.session.rollback()
        return _error("Database is unavailable. Check your database settings", 503)

    return jsonify({
        "status": "success",
        "data": [_serialize_resource(resource) for resource in resources]
    })


@course_resources_bp.route("/<int:resource_id>", methods=["GET"])
def get_course_resource(resource_id):
    try:
        resource = db.session.get(CourseResource, resource_id)
    except OperationalError:
        db.session.rollback()
        return _error("Database is unavailable. Check your database settings", 503)

    if resource is None:
        return _error("Course resource not found", 404)
    if resource.course and not can_view_course_record(resource.course):
        return _error("Course resource not found", 404)
    if resource.course_id is None and resource.resource_type != CourseResourceType.BOOK:
        return _error("Course resource not found", 404)
    if resource.resource_type != CourseResourceType.BOOK and not can_view_course_resources(resource.course_id):
        return _error("You must be approved for this course before viewing resources", 403)

    return jsonify({
        "status": "success",
        "data": _serialize_resource(resource)
    })


@course_resources_bp.route("", methods=["POST"])
def create_course_resource():
    payload, error = _get_payload()
    if error:
        return error

    values, visibility, error = _validated_values(payload, require_required_fields=True)
    if error:
        return error
    if not _can_manage_resource(values):
        return _error("Only admin or an approved teacher can add resources for this course", 403)
    if visibility is not None and values.get("resource_type") != CourseResourceType.BOOK:
        return _error("Visibility targets are available only for books", 400)
    if values.get("resource_type") == CourseResourceType.BOOK:
        user = current_user()
        values["owner_id"] = user.id if user else None

    resource = CourseResource(**values)
    _replace_book_visibility(resource, visibility)
    db.session.add(resource)
    try:
        course_content_changed(resource.course_id)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return _error("The selected course does not exist or the data is invalid", 400)

    return jsonify({
        "status": "success",
        "data": _serialize_resource(resource)
    }), 201


@course_resources_bp.route("/<int:resource_id>", methods=["PUT", "PATCH"])
def update_course_resource(resource_id):
    resource = db.session.get(CourseResource, resource_id)
    if resource is None:
        return _error("Course resource not found", 404)

    payload, error = _get_payload()
    if error:
        return error

    values, visibility, error = _validated_values(payload, require_required_fields=False)
    if error:
        return error
    if not _can_update_or_delete_resource(resource):
        return _error("Only admin or an approved teacher can update resources for this course", 403)
    previous_course_id = resource.course_id
    target_course_id = values.get("course_id", resource.course_id)
    target_department_id = values.get("department_id", resource.department_id)
    target_type = values.get("resource_type", resource.resource_type)
    if visibility is not None and target_type != CourseResourceType.BOOK:
        return _error("Visibility targets are available only for books", 400)
    if target_course_id is not None and target_department_id is not None:
        return _error("A resource cannot belong to both a course and a department", 400)
    if not _can_manage_resource({
        "course_id": target_course_id,
        "department_id": target_department_id,
        "resource_type": target_type,
    }):
        return _error("You cannot move this resource to the selected course", 403)

    for field, value in values.items():
        setattr(resource, field, value)
    if visibility is not None:
        _replace_book_visibility(resource, visibility)

    try:
        for changed_course_id in sorted(course_id for course_id in {previous_course_id, target_course_id} if course_id is not None):
            course_content_changed(changed_course_id)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return _error("The selected course does not exist or the data is invalid", 400)

    return jsonify({
        "status": "success",
        "data": _serialize_resource(resource)
    })


@course_resources_bp.route("/<int:resource_id>", methods=["DELETE"])
def delete_course_resource(resource_id):
    resource = db.session.get(CourseResource, resource_id)
    if resource is None:
        return _error("Course resource not found", 404)
    if not _can_update_or_delete_resource(resource):
        return _error("Only admin or an approved teacher can delete resources for this course", 403)

    db.session.delete(resource)
    try:
        course_content_changed(resource.course_id)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return _error("Course resource cannot be deleted because it is in use", 409)

    return jsonify({
        "status": "success",
        "message": "Course resource deleted successfully"
    })


_COURSE_RESOURCE_FIELDS = {
    "course_id",
    "department_id",
    "access_level",
    "title",
    "resource_type",
    "description",
    "file_url",
    "external_url",
    "thumbnail",
    "file_size",
    "mime_type",
    "lecture_number",
    "display_order",
    "is_active",
    "visibility_scope",
    "faculty_ids",
    "department_ids",
}


def _get_payload():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return None, _error("Request body must be a JSON object", 400)
    return payload, None


def _validated_values(payload, require_required_fields):
    unknown_fields = set(payload) - _COURSE_RESOURCE_FIELDS
    if unknown_fields:
        return None, None, _error(f"Unknown fields: {', '.join(sorted(unknown_fields))}", 400)

    if require_required_fields:
        required_fields = ["title", "resource_type"]
        for field in required_fields:
            if field not in payload:
                return None, None, _error(f"{field} is required", 400)

    if "course_id" in payload and payload["course_id"] is not None:
        if not isinstance(payload["course_id"], int) or payload["course_id"] <= 0:
            return None, None, _error("course_id must be a positive integer or null", 400)
        if db.session.get(Course, payload["course_id"]) is None:
            return None, None, _error("Course not found", 404)

    if "department_id" in payload and payload["department_id"] is not None:
        if not isinstance(payload["department_id"], int) or payload["department_id"] <= 0:
            return None, None, _error("department_id must be a positive integer or null", 400)
        if db.session.get(Department, payload["department_id"]) is None:
            return None, None, _error("Department not found", 404)

    if payload.get("course_id") is not None and payload.get("department_id") is not None:
        return None, None, _error("A resource cannot belong to both a course and a department", 400)

    if "title" in payload:
        if not isinstance(payload["title"], str) or not payload["title"].strip():
            return None, None, _error("title must be a non-empty string", 400)

    values = {key: value for key, value in payload.items() if key not in {"visibility_scope", "faculty_ids", "department_ids"}}
    if "title" in values:
        values["title"] = values["title"].strip()

    for field_name in ["description", "file_url", "external_url", "thumbnail", "mime_type"]:
        if field_name in values and values[field_name] is not None and not isinstance(values[field_name], str):
            return None, None, _error(f"{field_name} must be a string or null", 400)

    if "resource_type" in values and values["resource_type"] is not None:
        try:
            values["resource_type"] = CourseResourceType(values["resource_type"])
        except (TypeError, ValueError):
            allowed = ", ".join(item.value for item in CourseResourceType)
            return None, None, _error(f"resource_type must be one of: {allowed}", 400)
    if "access_level" in values and values["access_level"] is not None:
        try:
            values["access_level"] = AccessLevel(str(values["access_level"]).upper())
        except (TypeError, ValueError):
            allowed = ", ".join(item.value for item in AccessLevel)
            return None, None, _error(f"access_level must be one of: {allowed}", 400)

    if "file_size" in values and values["file_size"] is not None:
        if not isinstance(values["file_size"], int) or values["file_size"] < 0:
            return None, None, _error("file_size must be a non-negative integer or null", 400)

    if "lecture_number" in values and values["lecture_number"] is not None:
        if not isinstance(values["lecture_number"], int):
            return None, None, _error("lecture_number must be an integer or null", 400)

    if "display_order" in values and values["display_order"] is not None:
        if not isinstance(values["display_order"], int):
            return None, None, _error("display_order must be an integer or null", 400)

    if "is_active" in values and values["is_active"] is not None:
        if not isinstance(values["is_active"], bool):
            return None, None, _error("is_active must be a boolean or null", 400)

    visibility, error = _validated_book_visibility(payload, values, require_required_fields)
    if error:
        return None, None, error
    return values, visibility, None


def _validated_book_visibility(payload, values, require_required_fields):
    supplied = any(field in payload for field in ("visibility_scope", "faculty_ids", "department_ids"))
    if not supplied:
        return None, None

    scope = str(payload.get("visibility_scope", "")).upper()
    if scope not in {"GLOBAL", "FACULTY", "DEPARTMENT", "COURSE", "MULTIPLE"}:
        return None, _error("visibility_scope must be GLOBAL, FACULTY, DEPARTMENT, COURSE or MULTIPLE", 400)

    faculty_ids, error = _validated_id_list(payload.get("faculty_ids", []), "faculty_ids", Faculty)
    if error:
        return None, error
    department_ids, error = _validated_id_list(payload.get("department_ids", []), "department_ids", Department)
    if error:
        return None, error

    course_id = values.get("course_id")
    department_id = values.get("department_id")
    if scope == "GLOBAL":
        if course_id is not None or department_id is not None or faculty_ids or department_ids:
            return None, _error("Global books cannot have course, department or visibility targets", 400)
    elif scope == "COURSE":
        if course_id is None or department_id is not None or faculty_ids or department_ids:
            return None, _error("Course visibility requires one course and no other targets", 400)
    elif scope == "DEPARTMENT":
        if department_id is None or course_id is not None or faculty_ids or department_ids:
            return None, _error("Department visibility requires one department and no other targets", 400)
    elif scope == "FACULTY":
        if len(faculty_ids) != 1 or course_id is not None or department_id is not None or department_ids:
            return None, _error("Faculty visibility requires exactly one faculty", 400)
    elif scope == "MULTIPLE":
        if course_id is not None or department_id is not None or not (faculty_ids or department_ids):
            return None, _error("Multiple visibility requires at least one faculty or department target", 400)

    return {"scope": scope, "faculty_ids": faculty_ids, "department_ids": department_ids}, None


def _validated_id_list(value, field_name, model):
    if not isinstance(value, list):
        return None, _error(f"{field_name} must be an array", 400)
    if any(not isinstance(item, int) or isinstance(item, bool) or item <= 0 for item in value):
        return None, _error(f"{field_name} must contain positive integers", 400)
    identifiers = list(dict.fromkeys(value))
    existing = set(db.session.scalars(select(model.id).where(model.id.in_(identifiers))).all()) if identifiers else set()
    missing = [identifier for identifier in identifiers if identifier not in existing]
    if missing:
        return None, _error(f"Unknown {field_name}: {', '.join(map(str, missing))}", 404)
    return identifiers, None


def _replace_book_visibility(resource, visibility):
    if visibility is None:
        return
    existing_faculties = {item.faculty_id: item for item in resource.visible_faculties}
    existing_departments = {item.department_id: item for item in resource.visible_departments}
    resource.visible_faculties = [
        existing_faculties.get(faculty_id) or BookFacultyVisibility(faculty_id=faculty_id)
        for faculty_id in visibility["faculty_ids"]
    ]
    resource.visible_departments = [
        existing_departments.get(department_id) or BookDepartmentVisibility(department_id=department_id)
        for department_id in visibility["department_ids"]
    ]


def _can_manage_resource(values):
    course_id = values.get("course_id")
    department_id = values.get("department_id")
    resource_type = values.get("resource_type")
    if course_id is not None:
        return can_manage_course(course_id)
    if department_id is not None and resource_type == CourseResourceType.BOOK:
        user = current_user()
        return user is not None and (is_admin(user) or is_approved_instructor(user))
    if resource_type == CourseResourceType.BOOK:
        user = current_user()
        return user is not None and (is_admin(user) or is_approved_instructor(user))
    return False


def _can_update_or_delete_resource(resource):
    user = current_user()
    if user is None:
        return False
    if is_admin(user):
        return True
    if not is_approved_instructor(user):
        return False
    if resource.course_id is not None:
        return can_manage_course(resource.course_id)
    if resource.resource_type == CourseResourceType.BOOK:
        return resource.owner_id is not None and resource.owner_id == user.id
    return resource.course_id is not None and can_manage_course(resource.course_id)


def _serialize_resource(resource):
    is_book = resource.resource_type == CourseResourceType.BOOK
    can_access = can_view_book_learning(resource.id) if is_book else can_view_course_learning(resource.course_id)
    faculty_ids = sorted(item.faculty_id for item in resource.visible_faculties) if is_book else []
    department_ids = sorted(item.department_id for item in resource.visible_departments) if is_book else []
    return {
        "id": resource.id,
        "course_id": resource.course_id,
        "department_id": resource.department_id,
        "department": _serialize_department(resource.department) if resource.department else None,
        "owner_id": resource.owner_id,
        "course": _serialize_course(resource.course) if resource.course else None,
        "title": resource.title,
        "resource_type": resource.resource_type.value if resource.resource_type else None,
        "access_level": resource.access_level.value if resource.access_level else "PUBLIC",
        "can_access_materials": can_access,
        "can_manage": _can_update_or_delete_resource(resource),
        "visibility_scope": _book_visibility_scope(resource, faculty_ids, department_ids) if is_book else None,
        "faculty_ids": faculty_ids,
        "department_ids": department_ids,
        "enrollment": enrollment_status_for("BOOK", resource.id) if is_book else enrollment_status_for("COURSE", resource.course_id),
        "description": resource.description,
        "file_url": resource.file_url if can_access else None,
        "external_url": resource.external_url if can_access else None,
        "thumbnail": resource.thumbnail,
        "locked": not can_access,
        "file_size": resource.file_size,
        "mime_type": resource.mime_type,
        "lecture_number": resource.lecture_number,
        "display_order": resource.display_order,
        "is_active": resource.is_active,
        "created_at": resource.created_at.isoformat() if resource.created_at else None,
        "updated_at": resource.updated_at.isoformat() if resource.updated_at else None,
    }


def _book_visibility_scope(resource, faculty_ids, department_ids):
    if resource.course_id is not None:
        return "COURSE"
    if resource.department_id is not None:
        return "DEPARTMENT"
    if len(faculty_ids) == 1 and not department_ids:
        return "FACULTY"
    if faculty_ids or department_ids:
        return "MULTIPLE"
    return "GLOBAL"


def _serialize_course(course):
    return {
        "id": course.id,
        "department_id": course.department_id,
        "title": course.title,
        "slug": course.slug,
        "status": course.status.value if course.status else None,
    }


def _serialize_department(department):
    return {
        "id": department.id,
        "faculty_id": department.faculty_id,
        "name": department.name,
        "short_name": department.short_name,
    }


def _error(message, status_code):
    return jsonify({"status": "error", "message": message}), status_code
