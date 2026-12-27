-- Run with psql -X -v ON_ERROR_STOP=1 -v app_db=cortex -v app_role=cortex_imports -d postgres -f deploy/bootstrap.sql
-- CORTEX_DB_PASSWORD is needed only on first role creation. Identifiers/literals are quoted by format().
\getenv app_password CORTEX_DB_PASSWORD
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_role', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=:'app_role') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'app_db', :'app_role')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname=:'app_db') \gexec
SELECT pg_get_userbyid(datdba)=:'app_role' AS correct_owner FROM pg_database WHERE datname=:'app_db' \gset
\if :correct_owner
\else
  \echo Refusing to adopt a database owned by another role
  SELECT 1/0;
\endif
