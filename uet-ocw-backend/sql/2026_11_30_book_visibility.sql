CREATE TABLE IF NOT EXISTS book_faculty_visibility (
    book_id BIGINT UNSIGNED NOT NULL,
    faculty_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (book_id, faculty_id),
    KEY ix_book_faculty_visibility_faculty_id (faculty_id),
    CONSTRAINT fk_book_faculty_visibility_book
        FOREIGN KEY (book_id) REFERENCES course_resources(id) ON DELETE CASCADE,
    CONSTRAINT fk_book_faculty_visibility_faculty
        FOREIGN KEY (faculty_id) REFERENCES faculties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS book_department_visibility (
    book_id BIGINT UNSIGNED NOT NULL,
    department_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (book_id, department_id),
    KEY ix_book_department_visibility_department_id (department_id),
    CONSTRAINT fk_book_department_visibility_book
        FOREIGN KEY (book_id) REFERENCES course_resources(id) ON DELETE CASCADE,
    CONSTRAINT fk_book_department_visibility_department
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
