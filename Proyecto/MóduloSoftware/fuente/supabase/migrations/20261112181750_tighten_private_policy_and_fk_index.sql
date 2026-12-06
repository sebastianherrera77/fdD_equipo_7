-- Defensa explícita para el registro privado y cobertura completa de la clave foránea.
create policy administrators_no_client_access on private.administrators
for all to anon,authenticated using (false) with check (false);
create index measurements_assignment_owner_device_idx on public.measurements(assignment_id,user_id,device_id);
-- Se conserva el índice anterior: esta corrección es únicamente aditiva.
