-- Keep the posted date for statements and cash flow. NULL marks rows predating this migration.
ALTER TABLE transactions ADD COLUMN activity_date TEXT;
