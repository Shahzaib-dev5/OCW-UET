ALTER TABLE internships
    ADD COLUMN owner_id BIGINT UNSIGNED NULL,
    ADD INDEX ix_internships_owner_id (owner_id),
    ADD CONSTRAINT fk_internships_owner FOREIGN KEY (owner_id)
        REFERENCES users(id) ON DELETE SET NULL;
