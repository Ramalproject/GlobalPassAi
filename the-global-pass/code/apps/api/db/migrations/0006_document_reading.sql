-- Reading uploaded documents to fill application forms.
-- read_values holds the checked values read from the file, so a later application of the same client is filled without reading the file again.

ALTER TABLE client_documents
  ADD COLUMN read_status VARCHAR(16) NOT NULL DEFAULT 'none' AFTER uploaded_by,
  ADD COLUMN read_values JSON NULL AFTER read_status,
  ADD COLUMN read_at DATETIME(3) NULL AFTER read_values,
  ADD COLUMN read_note VARCHAR(255) NULL AFTER read_at;
