-- Applied with Supabase apply_migration: device_telemetry_and_crop_criteria.
create table public.crop_criteria (
 crop_id integer primary key references public.cultivos(id),
 criteria jsonb not null check (jsonb_typeof(criteria)='object'),
 active boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table public.crop_criteria enable row level security;
revoke all on public.crop_criteria from anon,authenticated;
grant select on public.crop_criteria to authenticated;
create policy crop_criteria_approved_read on public.crop_criteria for select to authenticated using (active and (select private.is_approved()));

create table private.device_credentials (
 device_id uuid primary key references public.devices(id),
 token_hash text not null unique check(length(token_hash)=64),
 revoked boolean not null default false
);
revoke all on private.device_credentials from public,anon,authenticated;

create table public.device_telemetry (
 id uuid primary key default gen_random_uuid(),
 device_id uuid not null references public.devices(id),
 user_id uuid not null references public.profiles(id),
 assignment_id uuid not null,
 boot_id text not null check(boot_id ~ '^[a-f0-9]{16,32}$'),
 sequence bigint not null check(sequence>=0),
 ph double precision check(ph between 0 and 14),
 moisture double precision check(moisture between 0 and 100),
 temperature double precision check(temperature between -40 and 125),
 ec double precision check(ec between 0 and 100),
 quality jsonb not null check(jsonb_typeof(quality)='object'),
 raw jsonb not null check(jsonb_typeof(raw)='object'),
 measured_at timestamptz not null default now(),
 unique(device_id,boot_id,sequence),
 foreign key(assignment_id,user_id,device_id) references public.device_assignments(id,user_id,device_id)
);
create index device_telemetry_user_time on public.device_telemetry(user_id,measured_at desc,id desc);
create index device_telemetry_assignment on public.device_telemetry(assignment_id);
create index device_telemetry_device_time on public.device_telemetry(device_id,measured_at desc);
alter table public.device_telemetry enable row level security;
revoke all on public.device_telemetry from anon,authenticated;
grant select on public.device_telemetry to authenticated;
create policy device_telemetry_owner_read on public.device_telemetry for select to authenticated
 using ((user_id=(select auth.uid()) and (select private.is_approved())) or (select private.is_admin()));

create function public.ingest_device_telemetry(p_token text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare dev uuid; owner_id uuid; assignment uuid; saved uuid; captured timestamptz; duplicate boolean:=false;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise insufficient_privilege using message='Device not authorized'; end if;
 select d.id into dev from private.device_credentials c join public.devices d on d.id=c.device_id
 where c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and not c.revoked and d.state='active';
 if dev is null then raise insufficient_privilege using message='Device not authorized'; end if;
 -- Serialize assignment changes with incoming data; ownership never comes from the device.
 perform 1 from public.devices where id=dev for update;
 select a.id,a.user_id into assignment,owner_id from public.device_assignments a
 join public.profiles p on p.id=a.user_id join auth.users u on u.id=p.id
 where a.device_id=dev and a.ended_at is null and p.status='approved' and u.email_confirmed_at is not null for share of a,p,u;
 if assignment is null then raise insufficient_privilege using message='Device not assigned'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096
 or not(p_payload ?& array['boot_id','sequence','ph','moisture','temperature','ec','quality','raw'])
 or jsonb_typeof(p_payload->'quality')<>'object' or jsonb_typeof(p_payload->'raw')<>'object' then
 raise invalid_parameter_value using message='Invalid telemetry'; end if;
 insert into public.device_telemetry(device_id,user_id,assignment_id,boot_id,sequence,ph,moisture,temperature,ec,quality,raw)
 values(dev,owner_id,assignment,p_payload->>'boot_id',(p_payload->>'sequence')::bigint,
 (p_payload->>'ph')::double precision,(p_payload->>'moisture')::double precision,
 (p_payload->>'temperature')::double precision,(p_payload->>'ec')::double precision,p_payload->'quality',p_payload->'raw')
 on conflict(device_id,boot_id,sequence) do nothing returning id,measured_at into saved,captured;
 if saved is null then
 duplicate=true;
 select id,measured_at into saved,captured from public.device_telemetry where device_id=dev and boot_id=p_payload->>'boot_id' and sequence=(p_payload->>'sequence')::bigint;
 end if;
 return jsonb_build_object('ok',true,'id',saved,'timestamp',captured,'device_id',dev,'user_id',owner_id,'duplicate',duplicate);
end;
$$;
revoke all on function public.ingest_device_telemetry(text,jsonb) from public,authenticated;
grant execute on function public.ingest_device_telemetry(text,jsonb) to anon;
comment on table public.crop_criteria is 'Operational criteria configured by the owner from workbook v4; not a certification of scientific validation.';
comment on table public.device_telemetry is 'Real ESP32 telemetry. Uncalibrated channels remain NULL; raw signals are retained separately.';
