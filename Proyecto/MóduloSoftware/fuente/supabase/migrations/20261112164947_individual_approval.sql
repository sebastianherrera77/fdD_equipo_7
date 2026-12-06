-- AllpaTech: aprobación individual. No concede acceso de administrador a ningún usuario.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text,
 display_name text not null default '' check (length(display_name)<=120),
 status text not null default 'pending' check (status in ('pending','approved','suspended')),
 approved_at timestamptz,
 reviewed_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index profiles_status_idx on public.profiles(status,created_at);
create index profiles_reviewed_by_idx on public.profiles(reviewed_by);

create table private.administrators (
 user_id uuid primary key references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table private.administrators enable row level security;
revoke all on private.administrators from public,anon,authenticated;

-- Necesitan consultar las tablas privadas y auth.users sin producir recursión de RLS.
-- Sin argumentos: únicamente comprueban la identidad de la sesión actual.
create function private.is_approved() returns boolean
language sql stable security definer set search_path=''
as $$
 select (select auth.uid()) is not null and exists (
  select 1 from public.profiles p join auth.users u on u.id=p.id
  where p.id=(select auth.uid()) and p.status='approved' and u.email_confirmed_at is not null
 );
$$;
create function private.is_admin() returns boolean
language sql stable security definer set search_path=''
as $$
 select (select auth.uid()) is not null and exists (
  select 1 from private.administrators a join public.profiles p on p.id=a.user_id
  join auth.users u on u.id=a.user_id
  where a.user_id=(select auth.uid()) and p.status='approved' and u.email_confirmed_at is not null
 );
$$;
revoke all on function private.is_approved(),private.is_admin() from public,anon,authenticated;
grant execute on function private.is_approved(),private.is_admin() to authenticated;

create table public.parcels (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id),
 name text not null check (length(trim(name)) between 1 and 160),
 region text,
 locality text,
 texture_reference text,
 created_at timestamptz not null default now(),
 unique(id,user_id)
);
create index parcels_user_idx on public.parcels(user_id);

create table public.devices (
 id uuid primary key default gen_random_uuid(),
 serial_number text not null unique check (length(trim(serial_number)) between 1 and 120),
 label text not null default '' check (length(label)<=160),
 model text not null default 'ESP32',
 state text not null default 'active' check (state in ('active','disabled')),
 created_at timestamptz not null default now()
);

create table public.device_assignments (
 id uuid primary key default gen_random_uuid(),
 device_id uuid not null references public.devices(id),
 user_id uuid not null references public.profiles(id),
 started_at timestamptz not null default now(),
 ended_at timestamptz,
 check (ended_at is null or ended_at>=started_at),
 unique(id,user_id,device_id)
);
create unique index one_open_assignment_per_device on public.device_assignments(device_id) where ended_at is null;
create index assignments_user_idx on public.device_assignments(user_id,ended_at);
create index assignments_device_idx on public.device_assignments(device_id,started_at desc);

create table public.measurements (
 id uuid primary key default gen_random_uuid(),
 sample_id uuid not null,
 device_id uuid not null references public.devices(id),
 user_id uuid not null references public.profiles(id),
 assignment_id uuid not null,
 parcel_id uuid,
 ph double precision not null check (ph between 0 and 14),
 moisture double precision not null check (moisture between 0 and 100),
 temperature double precision not null check (temperature between -40 and 125),
 ec double precision not null check (ec between 0 and 100),
 measured_at timestamptz not null,
 received_at timestamptz not null default now(),
 foreign key (assignment_id,user_id,device_id) references public.device_assignments(id,user_id,device_id),
 foreign key (parcel_id,user_id) references public.parcels(id,user_id),
 unique(device_id,sample_id)
);
comment on column public.measurements.ec is 'mS/cm; validación de entrada, no certificación de conversión TDS/CE ni interpretación de salinidad.';
comment on column public.measurements.moisture is 'Porcentaje declarado por el firmware; exige calibración física antes de interpretación agronómica.';
create index measurements_user_time_idx on public.measurements(user_id,measured_at desc);
create index measurements_device_time_idx on public.measurements(device_id,measured_at desc);
create index measurements_assignment_idx on public.measurements(assignment_id);
create index measurements_parcel_idx on public.measurements(parcel_id,user_id);

create table public.audit_events (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references auth.users(id),
 action text not null,
 entity_id uuid not null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index audit_actor_idx on public.audit_events(actor_id);
create index audit_time_idx on public.audit_events(created_at desc);

create function private.sync_auth_profile() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if tg_op='INSERT' then
  insert into public.profiles(id,email,display_name,status)
  values(new.id,new.email,left(coalesce(new.raw_user_meta_data->>'display_name',''),120),'pending');
 else
  update public.profiles set email=new.email where id=new.id;
 end if;
 return new;
end;
$$;
revoke all on function private.sync_auth_profile() from public,anon,authenticated;
create trigger allpatech_new_auth_user after insert on auth.users for each row execute function private.sync_auth_profile();
create trigger allpatech_auth_email_changed after update of email on auth.users for each row execute function private.sync_auth_profile();

create function private.prepare_profile_update() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if new.id<>old.id then raise exception 'La identidad del perfil no puede cambiar'; end if;
 if new.status is distinct from old.status then
  if new.id=(select auth.uid()) and exists(select 1 from private.administrators where user_id=new.id) and new.status<>'approved' then
   raise exception 'No puedes suspender tu propia cuenta de administrador';
  end if;
  new.reviewed_by=(select auth.uid());
  if new.status='approved' then new.approved_at=coalesce(old.approved_at,now()); end if;
 end if;
 new.updated_at=now();
 return new;
end;
$$;
revoke all on function private.prepare_profile_update() from public,anon,authenticated;
create trigger allpatech_profile_update before update on public.profiles for each row execute function private.prepare_profile_update();

create function private.audit_profile_status() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if new.status is distinct from old.status then
  insert into public.audit_events(actor_id,action,entity_id,details)
  values((select auth.uid()),'profile.status_changed',new.id,jsonb_build_object('previous',old.status,'next',new.status));
 end if;
 return new;
end;
$$;
revoke all on function private.audit_profile_status() from public,anon,authenticated;
create trigger allpatech_profile_audit after update on public.profiles for each row execute function private.audit_profile_status();

create function private.guard_assignment() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if tg_op='UPDATE' then
  if new.id<>old.id or new.device_id<>old.device_id or new.user_id<>old.user_id or new.started_at<>old.started_at or old.ended_at is not null then
   raise exception 'La asignación es histórica: ciérrala y crea otra, sin cambiar su propietario';
  end if;
 elsif not exists(select 1 from public.profiles where id=new.user_id and status='approved') then
  raise exception 'El usuario debe estar aprobado antes de asignar un dispositivo';
 end if;
 return new;
end;
$$;
revoke all on function private.guard_assignment() from public,anon,authenticated;
create trigger allpatech_assignment_guard before insert or update on public.device_assignments for each row execute function private.guard_assignment();

create function private.audit_assignment() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 insert into public.audit_events(actor_id,action,entity_id,details)
 values((select auth.uid()),case when tg_op='INSERT' then 'device.assigned' else 'device.assignment_closed' end,new.id,
  jsonb_build_object('device_id',new.device_id,'user_id',new.user_id,'ended_at',new.ended_at));
 return new;
end;
$$;
revoke all on function private.audit_assignment() from public,anon,authenticated;
create trigger allpatech_assignment_audit after insert or update on public.device_assignments for each row execute function private.audit_assignment();

-- Políticas independientes de claims editables: la aprobación se consulta en la base.
alter table public.profiles enable row level security;
alter table public.parcels enable row level security;
alter table public.devices enable row level security;
alter table public.device_assignments enable row level security;
alter table public.measurements enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.profiles,public.parcels,public.devices,public.device_assignments,public.measurements,public.audit_events from anon,authenticated;
grant select on public.profiles,public.parcels,public.devices,public.device_assignments,public.measurements,public.audit_events to authenticated;
grant update(status) on public.profiles to authenticated;
grant insert,update on public.devices to authenticated;
grant insert on public.device_assignments to authenticated;
grant update(ended_at) on public.device_assignments to authenticated;
grant insert on public.parcels to authenticated;
grant update(name,region,locality,texture_reference) on public.parcels to authenticated;
grant all on public.profiles,public.parcels,public.devices,public.device_assignments,public.measurements,public.audit_events to service_role;

create policy profiles_read on public.profiles for select to authenticated
 using (id=(select auth.uid()) or (select private.is_admin()));
create policy profiles_admin_review on public.profiles for update to authenticated
 using ((select private.is_admin())) with check ((select private.is_admin()));

create policy parcels_read on public.parcels for select to authenticated
 using ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())));
create policy parcels_create on public.parcels for insert to authenticated
 with check ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())));
create policy parcels_edit on public.parcels for update to authenticated
 using ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())))
 with check ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())));

create policy devices_read on public.devices for select to authenticated
 using ((select private.is_admin()) or ((select private.is_approved()) and exists(
  select 1 from public.device_assignments a where a.device_id=devices.id and a.user_id=(select auth.uid()) and a.ended_at is null)));
create policy devices_create on public.devices for insert to authenticated with check ((select private.is_admin()));
create policy devices_edit on public.devices for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy assignments_read on public.device_assignments for select to authenticated
 using ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())));
create policy assignments_create on public.device_assignments for insert to authenticated with check ((select private.is_admin()));
create policy assignments_close on public.device_assignments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy measurements_read on public.measurements for select to authenticated
 using ((select private.is_admin()) or (user_id=(select auth.uid()) and (select private.is_approved())));
-- Sin INSERT/UPDATE/DELETE para usuarios: la ingesta autenticada de dispositivos se implementará después.
create policy audit_admin_read on public.audit_events for select to authenticated using ((select private.is_admin()));

-- Perfiles de usuarios existentes, sin aprobar automáticamente a nadie.
insert into public.profiles(id,email,display_name,status)
select id,email,left(coalesce(raw_user_meta_data->>'display_name',''),120),'pending' from auth.users
on conflict(id) do nothing;
