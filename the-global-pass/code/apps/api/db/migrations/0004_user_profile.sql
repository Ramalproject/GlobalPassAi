-- Mobile number and nationality of a person. Nationality decides which documents a checklist asks for.

ALTER TABLE users
  ADD COLUMN phone VARCHAR(32) NULL AFTER name,
  ADD COLUMN nationality CHAR(2) NULL AFTER phone;
