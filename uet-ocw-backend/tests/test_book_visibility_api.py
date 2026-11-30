"""Book visibility targeting regressions using an isolated database."""

from unittest import TestCase

from flask_jwt_extended import create_access_token
from sqlalchemy import Integer, MetaData

from app import create_app
from app.extensions import db
from app.models.department import Department
from app.models.faculty import Faculty
from app.models.resource import BookDepartmentVisibility, BookFacultyVisibility
from app.models.role import Role
from app.models.user import User


class TestConfig:
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_ENGINE_OPTIONS = {}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JWT_SECRET_KEY = "book-visibility-tests-only-secret-key"


class BookVisibilityApiTests(TestCase):
    def setUp(self):
        self.app = create_app(TestConfig)
        self.client = self.app.test_client()
        with self.app.app_context():
            test_metadata = MetaData()
            for table in db.metadata.sorted_tables:
                copied = table.to_metadata(test_metadata)
                for column in copied.primary_key.columns:
                    column.type = Integer()
            test_metadata.create_all(db.engine)

            db.session.add_all([
                Role(id=1, name="TEACHER"),
                Role(id=2, name="ADMIN"),
                Faculty(id=1, name="Engineering"),
                Faculty(id=2, name="Sciences"),
            ])
            db.session.add_all([
                Department(id=1, faculty_id=1, name="Computer Science"),
                Department(id=2, faculty_id=1, name="Electrical Engineering"),
                Department(id=3, faculty_id=2, name="Mathematics"),
                User(id=1, username="owner", email="owner@example.test", password_hash="unused", role_id=1, instructor_status="APPROVED"),
                User(id=2, username="other", email="other@example.test", password_hash="unused", role_id=1, instructor_status="APPROVED"),
                User(id=3, username="admin", email="admin@example.test", password_hash="unused", role_id=2, instructor_status="NONE"),
            ])
            db.session.commit()
            self.headers = {
                user_id: {"Authorization": f"Bearer {create_access_token(identity=str(user_id))}"}
                for user_id in (1, 2, 3)
            }

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()

    def test_instructor_can_create_one_book_for_multiple_targets(self):
        response = self.client.post("/api/course-resources", headers=self.headers[1], json={
            "title": "Shared handbook",
            "resource_type": "BOOK",
            "visibility_scope": "MULTIPLE",
            "course_id": None,
            "department_id": None,
            "faculty_ids": [1],
            "department_ids": [3],
            "access_level": "PUBLIC",
        })
        self.assertEqual(response.status_code, 201, response.get_data(as_text=True))
        book = response.get_json()["data"]
        self.assertEqual(book["visibility_scope"], "MULTIPLE")
        self.assertEqual(book["faculty_ids"], [1])
        self.assertEqual(book["department_ids"], [3])
        self.assertEqual(book["owner_id"], 1)
        with self.app.app_context():
            self.assertEqual(db.session.query(BookFacultyVisibility).count(), 1)
            self.assertEqual(db.session.query(BookDepartmentVisibility).count(), 1)

    def test_owner_can_replace_multiple_targets_with_whole_faculty(self):
        create = self.client.post("/api/course-resources", headers=self.headers[1], json={
            "title": "Shared handbook", "resource_type": "BOOK", "visibility_scope": "MULTIPLE",
            "course_id": None, "department_id": None, "faculty_ids": [1], "department_ids": [3],
        })
        book_id = create.get_json()["data"]["id"]
        response = self.client.patch(f"/api/course-resources/{book_id}", headers=self.headers[1], json={
            "visibility_scope": "FACULTY", "course_id": None, "department_id": None,
            "faculty_ids": [2], "department_ids": [],
        })
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        saved = response.get_json()["data"]
        self.assertEqual(saved["visibility_scope"], "FACULTY")
        self.assertEqual(saved["faculty_ids"], [2])
        self.assertEqual(saved["department_ids"], [])

    def test_another_instructor_cannot_manage_visibility(self):
        create = self.client.post("/api/course-resources", headers=self.headers[1], json={
            "title": "Owner book", "resource_type": "BOOK", "visibility_scope": "GLOBAL",
            "course_id": None, "department_id": None, "faculty_ids": [], "department_ids": [],
        })
        book_id = create.get_json()["data"]["id"]
        response = self.client.patch(f"/api/course-resources/{book_id}", headers=self.headers[2], json={
            "visibility_scope": "FACULTY", "course_id": None, "department_id": None,
            "faculty_ids": [1], "department_ids": [],
        })
        self.assertEqual(response.status_code, 403)

    def test_multiple_scope_requires_at_least_one_target(self):
        response = self.client.post("/api/course-resources", headers=self.headers[1], json={
            "title": "Invalid book", "resource_type": "BOOK", "visibility_scope": "MULTIPLE",
            "course_id": None, "department_id": None, "faculty_ids": [], "department_ids": [],
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("at least one", response.get_json()["message"])

