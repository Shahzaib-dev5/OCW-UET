ALTER TABLE instructor_applications
    ADD COLUMN department_id BIGINT UNSIGNED NULL,
    ADD INDEX ix_instructor_applications_department_id (department_id),
    ADD CONSTRAINT fk_instructor_applications_department FOREIGN KEY (department_id)
        REFERENCES departments(id) ON DELETE RESTRICT;
