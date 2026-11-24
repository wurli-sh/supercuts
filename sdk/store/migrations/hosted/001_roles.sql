-- Hosted (Supabase / Docker) only: one login role per service, each limited to its own schema (D-25).
-- Passwords are set separately from env (setRolePassword); none live in this file.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'supercuts_relayer') then create role supercuts_relayer login; end if;
  if not exists (select 1 from pg_roles where rolname = 'supercuts_sellers') then create role supercuts_sellers login; end if;
end $$;
revoke all on schema relayer from public;
revoke all on schema sellers from public;
revoke all on all tables in schema relayer from public;
revoke all on all tables in schema sellers from public;
grant usage on schema relayer to supercuts_relayer;
grant select, insert, update, delete on all tables in schema relayer to supercuts_relayer;
grant usage on schema sellers to supercuts_sellers;
grant select, insert, update, delete on all tables in schema sellers to supercuts_sellers;
revoke all on schema sellers from supercuts_relayer;
revoke all on all tables in schema sellers from supercuts_relayer;
revoke all on schema relayer from supercuts_sellers;
revoke all on all tables in schema relayer from supercuts_sellers;
