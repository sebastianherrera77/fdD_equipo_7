-- Applied with Supabase apply_migration: restrict_telemetry_execute.
-- Device requests use anon and a separate device credential, not a user session.
revoke execute on function public.ingest_device_telemetry(text,jsonb) from authenticated;
