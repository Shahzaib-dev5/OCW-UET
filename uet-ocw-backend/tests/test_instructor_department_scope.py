from io import BytesIO
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from flask_jwt_extended import create_access_token
from sqlalchemy import Integer, MetaData

from app import create_app
from app.extensions import db
from app.models.course import Course, CourseStatus
from app.models.department import Department
from app.models.enrollment import ApplicationStatus, CourseTeachingApplication, InstructorApplication
from app.models.faculty import Faculty
from app.models.role import Role
from app.models.user import User


class TestConfig:
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_ENGINE_OPTIONS = {}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JWT_SECRET_KEY = "instructor-department-tests-only-key"


class InstructorDepartmentScopeTests(TestCase):
    def setUp(self):
        self.app = create_app(TestConfig)
        self.client = self.app.test_client()
        upload_folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.dict("os.environ", {"UPLOAD_FOLDER": upload_folder}))
        self.enterContext(patch("app.services.file_service.upload_to_google_drive", return_value=(None, None)))

        with self.app.app_context():
            schema = MetaData()
            for table in db.metadata.sorted_tables:
                copied = table.to_metadata(schema)
                for column in copied.primary_key.columns:
                    column.type = Integer()
            schema.create_all(db.engine)
            db.session.add_all([
                Role(id=1, name="STUDENT"),
                Role(id=2, name="ADMIN"),
                Role(id=3, name="TEACHER"),
                Faculty(id=1, name="Engineering"),
                Faculty(id=2, name="Architecture"),
                Department(id=11, faculty_id=1, name="Civil Engineering"),
                Department(id=12, faculty_id=1, name="Electrical Engineering"),
                Department(id=13, faculty_id=2, name="Architecture"),
                Department(id=14, faculty_id=1, name="Inactive", is_active=False),
                User(id=1, role_id=1, username="applicant", email="applicant@example.test", password_hash="unused"),
                User(id=2, role_id=2, username="admin", email="admin@example.test", password_hash="unused"),
                User(id=3, role_id=3, username="legacy", email="legacy@example.test", password_hash="unused"),
            ])
            db.session.commit()
            self.applicant = {"Authorization": f"Bearer {create_access_token(identity='1')}"}
            self.admin = {"Authorization": f"Bearer {create_access_token(identity='2')}"}
            self.legacy = {"Authorization": f"Bearer {create_access_token(identity='3')}"}
        self.addCleanup(self._dispose_database)

    def _dispose_database(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()

    def _apply(self, faculty_id=1, department_id=11):
        return self.client.post(
            "/api/instructor-applications", headers=self.applicant,
            json={"faculty_id": faculty_id, "department_id": department_id, "expertise": "Structural design"},
        )

    def _approve_application(self):
        response = self._apply()
        self.assertEqual(response.status_code, 201, response.get_json())
        application = response.get_json()["data"]
        self.assertEqual(application["department"], {"id": 11, "name": "Civil Engineering"})
        self.assertEqual(application["faculty"], {"id": 1, "name": "Engineering"})
        response = self.client.patch(f"/api/instructor-applications/{application['id']}/approve", headers=self.admin)
        self.assertEqual(response.status_code, 200, response.get_json())
        return application["id"]

    def test_department_must_be_active_and_belong_to_selected_faculty(self):
        for faculty_id, department_id in [(1, None), (1, 13), (1, 14), (2, 11)]:
            with self.subTest(faculty_id=faculty_id, department_id=department_id):
                self.assertEqual(self._apply(faculty_id, department_id).status_code, 400)

        application_id = self._approve_application()
        profile = self.client.get("/api/auth/me", headers=self.applicant).get_json()["data"]
        self.assertEqual(profile["instructor_department_id"], 11)
        retry = self._apply(1, 12).get_json()["data"]
        self.assertEqual((retry["id"], retry["department_id"]), (application_id, 11))

    def test_legacy_pending_application_needs_department_before_review(self):
        with self.app.app_context():
            db.session.add(InstructorApplication(id=20, user_id=1, status=ApplicationStatus.PENDING))
            db.session.get(User, 1).instructor_status = "PENDING"
            db.session.commit()

        self.assertEqual(self.client.patch("/api/instructor-applications/20/approve", headers=self.admin).status_code, 409)
        completion = self._apply()
        self.assertEqual(completion.status_code, 200)
        self.assertEqual(completion.get_json()["data"]["id"], 20)
        self.assertEqual(self.client.patch("/api/instructor-applications/20/reject", headers=self.admin).status_code, 200)
        self.assertEqual(self._apply(1, 12).status_code, 201)
        self.assertEqual(self.client.patch("/api/instructor-applications/20/approve", headers=self.admin).status_code, 409)

    def test_material_creates_and_department_changes_are_scoped(self):
        self._approve_application()
        materials = {
            "/api/courses": {"title": "Design", "slug": "design"},
            "/api/course-resources": {"title": "Design handbook", "resource_type": "BOOK"},
            "/api/skills-development": {"title": "Drafting", "slug": "drafting"},
            "/api/invited-talks": {"talk_title": "Bridges"},
            "/api/research-papers": {"title": "Concrete design"},
        }
        for endpoint, body in materials.items():
            with self.subTest(endpoint=endpoint):
                blocked = self.client.post(endpoint, headers=self.applicant, json={**body, "department_id": 12})
                self.assertEqual(blocked.status_code, 403, blocked.get_json())
                created = self.client.post(endpoint, headers=self.applicant, json={**body, "department_id": 11})
                self.assertEqual(created.status_code, 201, created.get_json())
                material_id = created.get_json()["data"]["id"]
                blocked = self.client.patch(f"{endpoint}/{material_id}", headers=self.applicant, json={"department_id": 12})
                self.assertEqual(blocked.status_code, 403, blocked.get_json())

        global_book = {"title": "Global book", "resource_type": "BOOK", "visibility_scope": "GLOBAL"}
        self.assertEqual(self.client.post("/api/course-resources", headers=self.applicant, json=global_book).status_code, 403)
        self.assertEqual(self.client.post("/api/course-resources", headers=self.legacy, json=global_book).status_code, 201)
        admin_course = {"title": "Admin course", "slug": "admin-course", "department_id": 12}
        self.assertEqual(self.client.post("/api/courses", headers=self.admin, json=admin_course).status_code, 201)

    def test_existing_course_assignments_and_uploads_respect_department(self):
        self._approve_application()
        with self.app.app_context():
            db.session.add_all([
                Course(id=20, department_id=11, title="Approved department", slug="in-department", owner_id=1, status=CourseStatus.PUBLISHED),
                Course(id=21, department_id=12, title="Other department", slug="other-department", status=CourseStatus.PUBLISHED),
                CourseTeachingApplication(teacher_id=1, course_id=21, status=ApplicationStatus.APPROVED),
            ])
            db.session.commit()

        lecture = {"lecture_number": 1, "title": "Structural design"}
        self.assertEqual(self.client.post("/api/lectures", headers=self.applicant, json={**lecture, "course_id": 21}).status_code, 403)
        self.assertEqual(self.client.post("/api/lectures", headers=self.applicant, json={**lecture, "course_id": 20}).status_code, 201)
        self.assertEqual(self.client.post("/api/course-teaching-applications", headers=self.applicant, json={"course_id": 21}).status_code, 403)
        for folder in ["courses/21/resources", "departments/12/books"]:
            with self.subTest(folder=folder):
                response = self.client.post("/api/uploads", headers=self.applicant,
                                            data={"folder": folder, "file": (BytesIO(b"notes"), "notes.txt")})
                self.assertEqual(response.status_code, 403)
        response = self.client.post("/api/uploads", headers=self.applicant,
                                    data={"folder": "books/thumbnails", "file": (BytesIO(b"notes"), "notes.txt")})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["folder"], "departments/11/books/thumbnails")
