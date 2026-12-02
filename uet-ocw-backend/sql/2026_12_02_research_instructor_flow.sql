ALTER TABLE research_papers
    ADD COLUMN owner_id BIGINT UNSIGNED NULL AFTER department_id,
    ADD COLUMN review_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' AFTER status,
    ADD INDEX ix_research_papers_owner_id (owner_id),
    ADD INDEX ix_research_papers_review_status (review_status),
    ADD CONSTRAINT fk_research_papers_owner
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL;

UPDATE research_papers
SET review_status = 'APPROVED'
WHERE status = 'PUBLISHED';
