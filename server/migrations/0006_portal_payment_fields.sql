-- Portal Payment module (replaces the "Hiring Portals Payments" Google Form)
ALTER TABLE portal_payments ADD COLUMN candidate_name TEXT;
ALTER TABLE portal_payments ADD COLUMN invoice_file TEXT;
ALTER TABLE portal_payments ADD COLUMN created_by INTEGER;
