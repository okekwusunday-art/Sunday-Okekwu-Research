-- Short applicant introduction for publisher and affiliate account review.
ALTER TABLE accounts ADD COLUMN about_yourself TEXT NOT NULL DEFAULT '';
