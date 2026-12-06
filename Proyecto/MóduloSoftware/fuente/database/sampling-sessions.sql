-- Persistent two-stage samples. Apply once after reviewing in FD7.
create table public.sampling_sessions (
 id uuid primary key default gen_random_uuid(),
 device_id uuid not null references public.devices(id),
 user_id uuid not null references public.profiles(id),
 assignment_id uuid not null,
 stage text not null default 'soil' check(stage in ('soil','capture_soil','solution','capture_solution','finalized','cancelled')),
 context jsonb not null default '{}'::jsonb check(jsonb_typeof(context)='object' and pg_column_size(context)<=8192),
 soil_snapshot jsonb,
 solution_snapshot jsonb,
 final_reading jsonb,
 soil_captured_at timestamptz,
 solution_captured_at timestamptz,
 solution_temperature_c double precision check(solution_temperature_c between 0 and 50),
 command_id uuid,
 action text check(action in ('capture_soil','capture_solution')),
 command_requested_at timestamptz,
 command_expires_at timestamptz,
 command_boot_id text,
 command_min_sequence bigint,
 soil_command_id uuid,
 solution_command_id uuid,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 completed_at timestamptz,
 foreign key(assignment_id,user_id,device_id) references public.device_assignments(id,user_id,device_id),
 check(stage<>'finalized' or (soil_snapshot is not null and solution_snapshot is not null and final_reading is not null and completed_at is not null)),
 check(stage not in ('capture_soil','capture_solution') or (command_id is not null and command_expires_at is not null and action=stage))
);
create unique index sampling_one_active_device on public.sampling_sessions(device_id)
 where stage in ('soil','capture_soil','solution','capture_solution');
create index sampling_sessions_user_device_time on public.sampling_sessions(user_id,device_id,created_at desc,id desc);
create index sampling_sessions_assignment on public.sampling_sessions(assignment_id);
alter table public.sampling_sessions enable row level security;
revoke all on public.sampling_sessions from public,anon,authenticated;
grant select on public.sampling_sessions to authenticated;
create policy sampling_sessions_owner_read on public.sampling_sessions for select to authenticated
 using(user_id=(select auth.uid()) and (select private.is_approved()));

create function private.sampling_device_identity(p_token text)
returns table(device_id uuid,user_id uuid,assignment_id uuid)
language plpgsql security definer set search_path='' as $$
declare dev uuid;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise insufficient_privilege using message='Device not authorized';end if;
 select d.id into dev from private.device_credentials c join public.devices d on d.id=c.device_id
 where c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and not c.revoked and d.state='active';
 if dev is null then raise insufficient_privilege using message='Device not authorized';end if;
 perform 1 from public.devices d where d.id=dev for update;
 return query select dev,a.user_id,a.id from public.device_assignments a
 join public.profiles p on p.id=a.user_id join auth.users u on u.id=p.id
 where a.device_id=dev and a.ended_at is null and p.status='approved' and u.email_confirmed_at is not null
 for share of a,p,u;
 if not found then raise insufficient_privilege using message='Device not assigned';end if;
end;$$;
revoke all on function private.sampling_device_identity(text) from public,anon,authenticated;

create function private.valid_sampling_snapshot(p_snapshot jsonb,p_action text) returns boolean
language plpgsql immutable set search_path='' as $$
declare key text; val double precision; q jsonb; quality_ok boolean;
begin
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or pg_column_size(p_snapshot)>4096
 or not(p_snapshot ?& array['boot_id','sequence','ph','moisture','temperature','ec','quality','raw'])
 or coalesce(p_snapshot->>'boot_id','')!~'^[a-f0-9]{16,32}$'
 or jsonb_typeof(p_snapshot->'sequence')<>'number' or (p_snapshot->>'sequence')!~'^[0-9]+$'
 or (p_snapshot->>'sequence')::numeric>9007199254740991
 or jsonb_typeof(p_snapshot->'quality')<>'object' or jsonb_typeof(p_snapshot->'raw')<>'object' then return false;end if;
 foreach key in array array['ph','moisture','temperature','ec'] loop
  if p_snapshot->key='null'::jsonb then continue;end if;
  if jsonb_typeof(p_snapshot->key)<>'number' then return false;end if;
  val=(p_snapshot->>key)::double precision;
  if (key='ph' and not(val between 0 and 14)) or (key='moisture' and not(val between 0 and 100))
   or (key='temperature' and not(val between -40 and 125)) or (key='ec' and not(val between 0 and 100)) then return false;end if;
  q=p_snapshot->'quality'->key;
  quality_ok=(q->'calibrated'='true'::jsonb and coalesce(q->'estimated','false'::jsonb)<>'true'::jsonb)
   or (q->'calibrated'='false'::jsonb and q->'estimated'='true'::jsonb and
    ((key='ph' and q->>'method'='manual_unverified') or (key='moisture' and q->>'method'='relative_adc') or (key='ec' and q->>'method'='solution_tds_estimate')));
  if not coalesce(quality_ok,false) then return false;end if;
 end loop;
 if p_action='capture_soil' then
  return jsonb_typeof(p_snapshot->'moisture')='number' and jsonb_typeof(p_snapshot->'temperature')='number'
   and p_snapshot->'quality'->'temperature'->>'medium'='soil';
 elsif p_action='capture_solution' then
  return jsonb_typeof(p_snapshot->'ph')='number' and jsonb_typeof(p_snapshot->'ec')='number'
   and jsonb_typeof(p_snapshot->'temperature')='number'
   and (p_snapshot->>'temperature')::double precision between 0 and 50
   and p_snapshot->'quality'->'temperature'->>'medium'='solution';
 end if;
 return false;
end;$$;
revoke all on function private.valid_sampling_snapshot(jsonb,text) from public,anon,authenticated;

create function public.sampling_start(p_device_id uuid,p_context jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=(select auth.uid()); assign_id uuid; s public.sampling_sessions; alive timestamptz;
begin
 if owner_id is null or not private.is_approved() then raise insufficient_privilege using message='Approved account required';end if;
 perform 1 from public.devices where id=p_device_id and state='active' for update;
 if not found then raise insufficient_privilege using message='Device not available';end if;
 select id into assign_id from public.device_assignments where device_id=p_device_id and user_id=owner_id and ended_at is null for share;
 if assign_id is null then raise insufficient_privilege using message='Device not assigned to this account';end if;
 if p_context is null or jsonb_typeof(p_context)<>'object' or pg_column_size(p_context)>8192 then raise invalid_parameter_value using message='Invalid context';end if;
 select * into s from public.sampling_sessions where device_id=p_device_id and stage in ('soil','capture_soil','solution','capture_solution') for update;
 if found then
  if s.user_id=owner_id and s.assignment_id=assign_id then return jsonb_build_object('session',to_jsonb(s));end if;
  -- Reassignment cannot continue a previous owner's session.
  update public.sampling_sessions set stage='cancelled',updated_at=now(),last_error='assignment_changed',command_id=null,action=null where id=s.id;
 end if;
 select max(measured_at) into alive from public.device_telemetry where device_id=p_device_id and assignment_id=assign_id;
 if alive is null or alive<now()-interval '30 seconds' then raise exception using errcode='55000',message='Device offline: wait for fresh telemetry';end if;
 insert into public.sampling_sessions(device_id,user_id,assignment_id,context) values(p_device_id,owner_id,assign_id,p_context) returning * into s;
 return jsonb_build_object('session',to_jsonb(s));
end;$$;
revoke all on function public.sampling_start(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.sampling_start(uuid,jsonb) to authenticated;

create function public.sampling_action(p_session_id uuid,p_action text,p_command_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=(select auth.uid()); s public.sampling_sessions; dev uuid; alive public.device_telemetry;
begin
 if owner_id is null or not private.is_approved() then raise insufficient_privilege using message='Approved account required';end if;
 select device_id into dev from public.sampling_sessions where id=p_session_id and user_id=owner_id;
 if dev is null then raise insufficient_privilege using message='Sample not available';end if;
 perform 1 from public.devices where id=dev for update;
 select * into s from public.sampling_sessions where id=p_session_id and user_id=owner_id for update;
 if not exists(select 1 from public.device_assignments where id=s.assignment_id and device_id=s.device_id and user_id=owner_id and ended_at is null)
 or not exists(select 1 from public.devices where id=dev and state='active') then raise insufficient_privilege using message='Assignment no longer active';end if;
 if p_action='cancel' then
  if s.stage='finalized' then raise exception using errcode='55000',message='A finalized sample is immutable';end if;
  update public.sampling_sessions set stage='cancelled',command_id=null,action=null,updated_at=now() where id=s.id returning * into s;
  return jsonb_build_object('session',to_jsonb(s));
 end if;
 if p_action is null or p_action not in ('capture_soil','capture_solution') or p_command_id is null then raise invalid_parameter_value using message='Invalid sample action';end if;
 if (p_action='capture_soil' and s.soil_command_id=p_command_id) or (p_action='capture_solution' and s.solution_command_id=p_command_id)
 or (s.action=p_action and s.command_id=p_command_id) then return jsonb_build_object('session',to_jsonb(s));end if;
 if not ((p_action='capture_soil' and s.stage='soil') or (p_action='capture_solution' and s.stage='solution')
  or (s.stage=p_action and s.command_expires_at<now())) then raise exception using errcode='55000',message='Sample stage does not accept this action';end if;
 if p_action='capture_solution' and s.soil_captured_at>now()-interval '2 seconds' then raise exception using errcode='55000',message='Prepare the solution before capturing';end if;
 select * into alive from public.device_telemetry where device_id=s.device_id and assignment_id=s.assignment_id order by measured_at desc,id desc limit 1;
 if alive.id is null or alive.measured_at<now()-interval '30 seconds' then raise exception using errcode='55000',message='Device offline: wait for fresh telemetry';end if;
 update public.sampling_sessions set stage=p_action,action=p_action,command_id=p_command_id,command_requested_at=now(),command_expires_at=now()+interval '120 seconds',command_boot_id=alive.boot_id,command_min_sequence=alive.sequence,last_error=null,updated_at=now()
 where id=s.id returning * into s;
 return jsonb_build_object('session',to_jsonb(s));
end;$$;
revoke all on function public.sampling_action(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.sampling_action(uuid,text,uuid) to authenticated;

create function public.device_sampling_state(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ident record; s public.sampling_sessions; alive_boot text;
begin
 select * into ident from private.sampling_device_identity(p_token);
 select * into s from public.sampling_sessions where device_id=ident.device_id and user_id=ident.user_id and assignment_id=ident.assignment_id order by created_at desc,id desc limit 1;
 if not found then return jsonb_build_object('session_id',null,'stage','idle','command_id',null,'action',null);end if;
 select boot_id into alive_boot from public.device_telemetry where device_id=ident.device_id and assignment_id=ident.assignment_id order by measured_at desc,id desc limit 1;
 return jsonb_build_object('session_id',s.id,'stage',s.stage,'command_id',case when s.command_expires_at>=now() then s.command_id else null end,
  'action',case when s.command_expires_at>=now() then s.action else null end,'command_expires_at',s.command_expires_at,'expected_boot_id',alive_boot,
  'soil_snapshot',s.soil_snapshot,'solution_snapshot',s.solution_snapshot,'soil_captured_at',s.soil_captured_at,'solution_captured_at',s.solution_captured_at,'solution_temperature_c',s.solution_temperature_c);
end;$$;
revoke all on function public.device_sampling_state(text) from public,anon,authenticated;
grant execute on function public.device_sampling_state(text) to anon;

create function public.ack_sampling_capture(p_token text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ident record; s public.sampling_sessions; snap jsonb; saved jsonb; result jsonb; alive public.device_telemetry; cmd uuid; sid uuid; act text; solution_temp double precision;
begin
 select * into ident from private.sampling_device_identity(p_token);
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>6000 then raise invalid_parameter_value using message='Invalid capture';end if;
 sid=(p_payload->>'session_id')::uuid;cmd=(p_payload->>'command_id')::uuid;act=p_payload->>'action';snap=p_payload->'snapshot';
 select * into s from public.sampling_sessions where id=sid and device_id=ident.device_id and user_id=ident.user_id and assignment_id=ident.assignment_id for update;
 if not found then raise insufficient_privilege using message='Sample not available';end if;
 -- Verify ownership first, then acknowledge an already committed command without
 -- rechecking telemetry freshness: lost HTTP responses must be safe to retry.
 if (act='capture_soil' and s.soil_command_id=cmd) or (act='capture_solution' and s.solution_command_id=cmd) then
  return jsonb_build_object('ok',true,'session_id',s.id,'stage',s.stage,'duplicate',true);
 end if;
 if cmd is null or s.command_id is distinct from cmd or s.action is distinct from act or s.stage is distinct from act
  or s.command_expires_at is null or s.command_expires_at<now() then raise exception using errcode='55000',message='Capture command expired or not active';end if;
 if not coalesce(private.valid_sampling_snapshot(snap,act),false) then raise invalid_parameter_value using message='Required readings unavailable or invalid';end if;
 select * into alive from public.device_telemetry where device_id=ident.device_id and assignment_id=ident.assignment_id order by measured_at desc,id desc limit 1;
 if alive.id is null or alive.measured_at<now()-interval '30 seconds' or alive.boot_id is distinct from snap->>'boot_id' then
  raise exception using errcode='55000',message='Fresh telemetry from this boot is required';end if;
 if ((snap->>'boot_id')=s.command_boot_id and (snap->>'sequence')::bigint<s.command_min_sequence)
 or ((snap->>'boot_id')<>s.command_boot_id and (snap->>'sequence')::bigint<alive.sequence) then
  raise exception using errcode='55000',message='Capture predates command';end if;
 if act='capture_soil' then
  saved=jsonb_build_object('ph',null,'ec',null,'moisture',snap->'moisture','temperature',snap->'temperature','quality',jsonb_build_object('moisture',snap->'quality'->'moisture','temperature',snap->'quality'->'temperature'),'raw',snap->'raw','boot_id',snap->'boot_id','sequence',snap->'sequence','captured_at',now());
  update public.sampling_sessions set soil_snapshot=saved,soil_captured_at=now(),soil_command_id=cmd,stage='solution',command_id=null,action=null,last_error=null,updated_at=now() where id=s.id returning * into s;
 else
  solution_temp=(p_payload->>'solution_temperature_c')::double precision;
  if solution_temp is null or not(solution_temp between 0 and 50) or abs(solution_temp-(snap->>'temperature')::double precision)>0.01 then raise invalid_parameter_value using message='Solution temperature required';end if;
  if s.soil_snapshot is null or (s.soil_snapshot->>'boot_id'=snap->>'boot_id' and s.soil_snapshot->>'sequence'=snap->>'sequence') then raise exception using errcode='55000',message='A new solution reading is required';end if;
  saved=jsonb_build_object('ph',snap->'ph','ec',snap->'ec','moisture',null,'temperature',snap->'temperature','solution_temperature_c',solution_temp,'quality',jsonb_build_object('ph',snap->'quality'->'ph','ec',snap->'quality'->'ec','temperature',snap->'quality'->'temperature'),'raw',snap->'raw','boot_id',snap->'boot_id','sequence',snap->'sequence','captured_at',now());
  result=jsonb_build_object('sample_id',s.id,'device_id',s.device_id,'ph',saved->'ph','ec',saved->'ec','moisture',s.soil_snapshot->'moisture','temperature',s.soil_snapshot->'temperature','solution_temperature_c',solution_temp,
   'quality',jsonb_build_object('ph',saved->'quality'->'ph','ec',saved->'quality'->'ec','moisture',s.soil_snapshot->'quality'->'moisture','temperature',s.soil_snapshot->'quality'->'temperature'),
   'raw',jsonb_build_object('ph',saved->'raw'->'ph','tds',saved->'raw'->'tds','moisture',s.soil_snapshot->'raw'->'moisture'),'timestamp',now(),'soil_captured_at',s.soil_captured_at,'solution_captured_at',now());
  update public.sampling_sessions set solution_snapshot=saved,solution_temperature_c=solution_temp,solution_captured_at=now(),solution_command_id=cmd,final_reading=result,stage='finalized',completed_at=now(),command_id=null,action=null,last_error=null,updated_at=now() where id=s.id returning * into s;
 end if;
 return jsonb_build_object('ok',true,'session_id',s.id,'stage',s.stage);
end;$$;
revoke all on function public.ack_sampling_capture(text,jsonb) from public,anon,authenticated;
grant execute on function public.ack_sampling_capture(text,jsonb) to anon;
comment on table public.sampling_sessions is 'Two-stage samples: immutable soil capture, then aqueous capture, finalized only after device acknowledgement.';
