-- Runs once, when the local database is made. A real project already has all this.
\set pgpass `echo "$POSTGRES_PASSWORD"`
alter user postgres with password :'pgpass';
alter user authenticator with password :'pgpass';
create schema if not exists _realtime;
alter schema _realtime owner to supabase_admin;
