import enum

from app.extensions import db,BigIntegerUnsigned
from app.models.course import AccessLevel


class CourseResourceType(enum.Enum):
    PDF = "PDF"
    POWERPOINT = "POWERPOINT"
    VIDEO = "VIDEO"
    BOOK = "BOOK"
    DOCUMENT = "DOCUMENT"
    LINK = "LINK"
    AUDIO = "AUDIO"
    OTHER = "OTHER"


class CourseResource(db.Model):
    __tablename__ = "course_resources"

    id = db.Column(
        BigIntegerUnsigned,
        primary_key=True,
        autoincrement=True,
    )

    course_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey(
            "courses.id",
            name="fk_course_resources_course",
            ondelete="CASCADE",
        ),
        nullable=True,
        index=True,
    )
    department_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey(
            "departments.id",
            name="fk_course_resources_department",
            ondelete="CASCADE",
        ),
        nullable=True,
        index=True,
    )
    owner_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey(
            "users.id",
            name="fk_course_resources_owner",
            ondelete="SET NULL",
        ),
        nullable=True,
        index=True,
    )
    access_level = db.Column(
        db.Enum(AccessLevel, name="course_resource_access_level"),
        nullable=False,
        default=AccessLevel.PUBLIC,
        server_default="PUBLIC",
        index=True,
    )

    title = db.Column(
        db.String(255),
        nullable=False,
    )

    resource_type = db.Column(
        db.Enum(
            CourseResourceType,
            name="course_resource_type",
        ),
        nullable=False,
        index=True,
    )

    description = db.Column(
        db.Text,
        nullable=True,
    )

    file_url = db.Column(
        db.String(1000),
        nullable=True,
    )

    external_url = db.Column(
        db.String(1000),
        nullable=True,
    )

    thumbnail = db.Column(
        db.String(500),
        nullable=True,
    )

    file_size = db.Column(
        BigIntegerUnsigned,
        nullable=True,
    )

    mime_type = db.Column(
        db.String(100),
        nullable=True,
    )

    lecture_number = db.Column(
        db.Integer,
        nullable=True,
    )

    display_order = db.Column(
        db.Integer,
        default=0,
        server_default="0",
    )

    is_active = db.Column(
        db.Boolean,
        default=True,
        server_default="1",
    )

    created_at = db.Column(
        db.DateTime,
        server_default=db.func.current_timestamp(),
    )

    updated_at = db.Column(
        db.DateTime,
        server_default=db.func.current_timestamp(),
        onupdate=db.func.current_timestamp(),
    )

    course = db.relationship(
        "Course",
        back_populates="resources",
    )
    department = db.relationship("Department")

    visible_faculties = db.relationship(
        "BookFacultyVisibility",
        back_populates="book",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
    )
    visible_departments = db.relationship(
        "BookDepartmentVisibility",
        back_populates="book",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
    )

    owner = db.relationship("User")

    def __repr__(self):
        return f"<CourseResource {self.title}>"


class BookFacultyVisibility(db.Model):
    __tablename__ = "book_faculty_visibility"

    book_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey("course_resources.id", name="fk_book_faculty_visibility_book", ondelete="CASCADE"),
        primary_key=True,
    )
    faculty_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey("faculties.id", name="fk_book_faculty_visibility_faculty", ondelete="CASCADE"),
        primary_key=True,
    )

    book = db.relationship("CourseResource", back_populates="visible_faculties")
    faculty = db.relationship("Faculty")


class BookDepartmentVisibility(db.Model):
    __tablename__ = "book_department_visibility"

    book_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey("course_resources.id", name="fk_book_department_visibility_book", ondelete="CASCADE"),
        primary_key=True,
    )
    department_id = db.Column(
        BigIntegerUnsigned,
        db.ForeignKey("departments.id", name="fk_book_department_visibility_department", ondelete="CASCADE"),
        primary_key=True,
    )

    book = db.relationship("CourseResource", back_populates="visible_departments")
    department = db.relationship("Department")
