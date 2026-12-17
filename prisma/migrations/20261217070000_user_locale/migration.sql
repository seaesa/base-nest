SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- A constant default: Postgres adds the column without rewriting the table.
ALTER TABLE "users" ADD COLUMN "locale" VARCHAR(8) NOT NULL DEFAULT 'en';
