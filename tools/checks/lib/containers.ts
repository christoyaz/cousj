// The local Supabase stack's containers (`pnpm dev:up`): the CLI names them `supabase_<service>_<project_id>`, with
// the project id of supabase/config.toml. Local stack only; never a staging or production host. The one place these
// names are written; containers.test.ts fails on any other copy under tools/.
export const DB_CONTAINER = 'supabase_db_cousj';
export const AUTH_CONTAINER = 'supabase_auth_cousj';
