// Only for `npm run dev:local`, never part of a real build: the small database in supabase/local.
// The address is the page's own, so a phone on the same network works too (see supabase/local/proxy.json).
// The key opens nothing but that toy database.
export const SUPABASE_PROJECT = {
  url: `${location.origin}/local-db`,
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InRpbnktdGlkZXMtbG9jYWwiLCJpYXQiOjE3NjYwMDAwMDAsImV4cCI6MjA4MjAwMDAwMH0.JIKJ_ujM4CtwWDNVdexPwSjs04zDqCaxzheD_RmK5k0',
};
