"""Instructor-owned research paper workflow regressions."""

from unittest import TestCase

from flask_jwt_extended import create_access_token
from sqlalchemy import Integer, MetaData

from app import create_app
from app.extensions import db
from app.models.department import Department
from app.models.faculty import Faculty
from app.models.role import Role
from app.models.user import User


class TestConfig:
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_ENGINE_OPTIONS = {}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JWT_SECRET_KEY = "research-instructor-tests-only-secret-key"


class ResearchInstructorFlowTests(TestCase):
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
                Role(id=1, name="TEACHER"), Role(id=2, name="STUDENT"), Role(id=3, name="ADMIN"),
                Faculty(id=1, name="Engineering"),
                Department(id=1, faculty_id=1, name="Computer Science"),
                User(id=1, username="owner", email="owner@example.test", password_hash="unused", role_id=1, instructor_status="APPROVED"),
                User(id=2, username="other", email="other@example.test", password_hash="unused", role_id=1, instructor_status="APPROVED"),
                User(id=3, username="student", email="student@example.test", password_hash="unused", role_id=2, instructor_status="NONE"),
                User(id=4, username="admin", email="admin@example.test", password_hash="unused", role_id=3, instructor_status="NONE"),
            ])
            db.session.commit()
            self.headers = {
                user_id: {"Authorization": f"Bearer {create_access_token(identity=str(user_id))}"}
                for user_id in (1, 2, 3, 4)
            }

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()

    def test_approved_instructor_creates_private_owned_draft(self):
        response = self._create_paper()
        self.assertEqual(response.status_code, 201, response.get_data(as_text=True))
        paper = response.get_json()["data"]
        self.assertEqual(paper["owner_id"], 1)
        self.assertEqual(paper["status"], "DRAFT")
        self.assertEqual(paper["review_status"], "PENDING")
        self.assertTrue(paper["can_manage"])
        self.assertEqual(self.client.get("/api/research-papers").get_json()["data"], [])
        owner_list = self.client.get("/api/research-papers", headers=self.headers[1]).get_json()["data"]
        self.assertEqual([item["id"] for item in owner_list], [paper["id"]])

    def test_only_owner_or_admin_can_update_and_delete(self):
        paper_id = self._create_paper().get_json()["data"]["id"]
        denied = self.client.patch(
            f"/api/research-papers/{paper_id}", headers=self.headers[2], json={"title": "Stolen edit"},
        )
        self.assertEqual(denied.status_code, 403)
        updated = self.client.patch(
            f"/api/research-papers/{paper_id}", headers=self.headers[1], json={"title": "Owner edit"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["data"]["title"], "Owner edit")
        self.assertEqual(updated.get_json()["data"]["status"], "DRAFT")
        self.assertEqual(self.client.delete(f"/api/research-papers/{paper_id}", headers=self.headers[2]).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/research-papers/{paper_id}", headers=self.headers[1]).status_code, 200)

    def test_admin_can_publish_instructor_paper(self):
        paper_id = self._create_paper().get_json()["data"]["id"]
        response = self.client.patch(
            f"/api/research-papers/{paper_id}", headers=self.headers[4], json={"status": "PUBLISHED"},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(response.get_json()["data"]["review_status"], "APPROVED")
        public = self.client.get("/api/research-papers").get_json()["data"]
        self.assertEqual([item["id"] for item in public], [paper_id])

    def test_unapproved_user_cannot_create_paper(self):
        response = self.client.post("/api/research-papers", headers=self.headers[3], json={
            "department_id": 1, "title": "Student paper",
        })
        self.assertEqual(response.status_code, 403)

    def _create_paper(self):
        return self.client.post("/api/research-papers", headers=self.headers[1], json={
            "department_id": 1,
            "title": "Instructor research",
            "authors": "Ada Lovelace",
            "publication_type": "Journal",
            "abstract": "A draft abstract.",
            "status": "PUBLISHED",
        })

