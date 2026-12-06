-- Shared read-only dashboard. Review/apply once, then seed a hashed capability
-- from trusted server configuration. No row is inserted by this source file.
create table private.dashboard_shares (
 share_key_hash text primary key check(share_key_hash ~ '^[a-f0-9]{64}$'),
 owner_id uuid not null references public.profiles(id),
 device_id uuid not null references public.devices(id),
 assignment_id uuid not null,
 expires_at timestamptz not null,
 context jsonb not null default '{}'::jsonb check(jsonb_typeof(context)='object' and pg_column_size(context)<=8192),
 foreign key(assignment_id,owner_id,device_id) references public.device_assignments(id,user_id,device_id)
);
alter table private.dashboard_shares enable row level security;
revoke all on private.dashboard_shares from public,anon,authenticated;

-- All serializers are private allowlists. In particular, arbitrary quality/raw
-- members sent by a device must never become part of the public snapshot.
create function private.shared_dashboard_quality(p_quality jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select coalesce(jsonb_object_agg(channel,jsonb_strip_nulls(jsonb_build_object(
  'calibrated',case when jsonb_typeof(p_quality->channel->'calibrated')='boolean' then p_quality->channel->'calibrated' end,
  'estimated',case when jsonb_typeof(p_quality->channel->'estimated')='boolean' then p_quality->channel->'estimated' end,
  'method',case when p_quality->channel->>'method'=any(array['manual_unverified','aqueous_two_point','relative_adc','percent_field_capacity','DS18B20','solution_tds_estimate']) then p_quality->channel->'method' end,
  'medium',case when p_quality->channel->>'medium'=any(array['soil','soil_extract','solution','aqueous_solution']) then p_quality->channel->'medium' end
 ))),'{}'::jsonb)
 from unnest(array['ph','moisture','temperature','ec']) as channels(channel);
$$;
revoke all on function private.shared_dashboard_quality(jsonb) from public,anon,authenticated;

create function private.shared_dashboard_raw(p_raw jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select coalesce(jsonb_object_agg(channel,coalesce((
  select jsonb_object_agg(field,p_raw->channel->field)
  from unnest(array['gpio','adc','mv','ppm']) as fields(field)
  where jsonb_typeof(p_raw->channel->field)='number'
 ),'{}'::jsonb)),'{}'::jsonb)
 from unnest(array['ph','tds','moisture','temperature']) as channels(channel);
$$;
revoke all on function private.shared_dashboard_raw(jsonb) from public,anon,authenticated;

create function private.shared_dashboard_reading(p_reading jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
begin
 if p_reading is null or jsonb_typeof(p_reading)<>'object' then return null;end if;
 return jsonb_build_object(
  'ph',p_reading->'ph','moisture',p_reading->'moisture',
  'temperature',p_reading->'temperature','ec',p_reading->'ec',
  'quality',private.shared_dashboard_quality(p_reading->'quality'),
  'raw',private.shared_dashboard_raw(p_reading->'raw'),
  'timestamp',coalesce(p_reading->'timestamp',p_reading->'measured_at',p_reading->'captured_at')
 ) || jsonb_strip_nulls(jsonb_build_object(
  'device_id',p_reading->'device_id','sample_id',p_reading->'sample_id',
  'captured_at',p_reading->'captured_at','soil_captured_at',p_reading->'soil_captured_at',
  'solution_captured_at',p_reading->'solution_captured_at','solution_temperature_c',p_reading->'solution_temperature_c'
 ));
end;$$;
revoke all on function private.shared_dashboard_reading(jsonb) from public,anon,authenticated;

create function private.shared_dashboard_session(p_session public.sampling_sessions) returns jsonb
language plpgsql stable set search_path='' as $$
begin
 if p_session.id is null then return null;end if;
 return jsonb_build_object(
  'id',p_session.id,'device_id',p_session.device_id,'stage',p_session.stage,'context',p_session.context,
  'soil_snapshot',private.shared_dashboard_reading(p_session.soil_snapshot),
  'solution_snapshot',private.shared_dashboard_reading(p_session.solution_snapshot),
  'final_reading',private.shared_dashboard_reading(p_session.final_reading),
  'soil_captured_at',p_session.soil_captured_at,'solution_captured_at',p_session.solution_captured_at,
  'solution_temperature_c',p_session.solution_temperature_c,
  'command_id',p_session.command_id,'action',p_session.action,
  'command_requested_at',p_session.command_requested_at,'command_expires_at',p_session.command_expires_at,
  'last_error',p_session.last_error,'created_at',p_session.created_at,'updated_at',p_session.updated_at,'completed_at',p_session.completed_at
 );
end;$$;
revoke all on function private.shared_dashboard_session(public.sampling_sessions) from public,anon,authenticated;

-- The capability identifies exactly one existing owner/device assignment.
-- Approval, confirmed email, expiry and the live assignment are checked on
-- every RPC call; ending/replacing the assignment revokes the share.
create function private.shared_dashboard_binding(p_share_key text) returns private.dashboard_shares
language plpgsql stable security definer set search_path='' as $$
declare share private.dashboard_shares;
begin
 if p_share_key is null or p_share_key!~'^[a-fA-F0-9]{64}$' then
  raise insufficient_privilege using message='Shared dashboard not available';
 end if;
 select s.* into share from private.dashboard_shares s
 join public.device_assignments a on a.id=s.assignment_id and a.user_id=s.owner_id and a.device_id=s.device_id and a.ended_at is null
 join public.devices d on d.id=s.device_id and d.state='active'
 join public.profiles p on p.id=s.owner_id and p.status='approved'
 join auth.users u on u.id=p.id and u.email_confirmed_at is not null
 where s.share_key_hash=encode(sha256(convert_to(lower(p_share_key),'UTF8')),'hex') and s.expires_at>now();
 if not found then raise insufficient_privilege using message='Shared dashboard not available';end if;
 return share;
end;$$;
revoke all on function private.shared_dashboard_binding(text) from public,anon,authenticated;

create function public.read_shared_dashboard(p_share_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare share private.dashboard_shares; current_session public.sampling_sessions; final_session public.sampling_sessions;
 readings jsonb; last_reading jsonb; previous_ec jsonb; criteria jsonb; device jsonb; shared_context jsonb; truncated boolean;
begin
 share=private.shared_dashboard_binding(p_share_key);
 with recent as materialized (
  select t.* from public.device_telemetry t
  where t.user_id=share.owner_id and t.device_id=share.device_id and t.assignment_id=share.assignment_id
  order by t.measured_at desc,t.id desc limit 501
 ), visible as (
  select * from recent order by measured_at desc,id desc limit 500
 )
 select coalesce(jsonb_agg(private.shared_dashboard_reading(to_jsonb(v)) order by v.measured_at,v.id),'[]'::jsonb),
  (select count(*)>500 from recent)
 into readings,truncated from visible v;
 last_reading=readings->(jsonb_array_length(readings)-1);

 select private.shared_dashboard_reading(to_jsonb(t)) into previous_ec from public.device_telemetry t
 where t.user_id=share.owner_id and t.device_id=share.device_id and t.assignment_id=share.assignment_id and t.ec is not null
 order by t.measured_at desc,t.id desc limit 1;

 select s.* into current_session from public.sampling_sessions s
 where s.user_id=share.owner_id and s.device_id=share.device_id and s.assignment_id=share.assignment_id
 order by s.created_at desc,s.id desc limit 1;
 select s.* into final_session from public.sampling_sessions s
 where s.user_id=share.owner_id and s.device_id=share.device_id and s.assignment_id=share.assignment_id and s.stage='finalized'
 order by s.created_at desc,s.id desc limit 1;
 select jsonb_build_object('id',d.id,'label',d.label,'serial_number',d.serial_number) into device
 from public.devices d where d.id=share.device_id;
 select coalesce(jsonb_agg(c.criteria order by c.crop_id),'[]'::jsonb) into criteria
 from (select cc.crop_id,cc.criteria from public.crop_criteria cc where cc.active order by cc.crop_id limit 200) c;

 shared_context=case when share.context<>'{}'::jsonb then share.context else coalesce(current_session.context,'{}'::jsonb) end;
 return jsonb_build_object(
  'readings',readings,'latest',last_reading,'previousEC',previous_ec,'criteria',criteria,
  'sampling',jsonb_build_object('devices',jsonb_build_array(device),
   'session',private.shared_dashboard_session(current_session),'latestFinalized',private.shared_dashboard_session(final_session)),
  'context',shared_context,'expiresAt',share.expires_at,'truncated',truncated,'mode','read-only'
 );
end;$$;
revoke all on function public.read_shared_dashboard(text) from public,anon,authenticated;
grant execute on function public.read_shared_dashboard(text) to anon,authenticated;

create function public.update_shared_dashboard_context(p_share_key text,p_context jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare share private.dashboard_shares; caller uuid:=(select auth.uid());
begin
 if caller is null or not private.is_approved() then raise insufficient_privilege using message='Shared dashboard not available';end if;
 share=private.shared_dashboard_binding(p_share_key);
 if share.owner_id<>caller then raise insufficient_privilege using message='Shared dashboard not available';end if;
 if p_context is null or jsonb_typeof(p_context)<>'object' or pg_column_size(p_context)>8192 then raise invalid_parameter_value using message='Invalid shared context';end if;
 update private.dashboard_shares set context=p_context where share_key_hash=share.share_key_hash;
 return jsonb_build_object('ok',true,'context',p_context,'expiresAt',share.expires_at);
end;$$;
revoke all on function public.update_shared_dashboard_context(text,jsonb) from public,anon,authenticated;
grant execute on function public.update_shared_dashboard_context(text,jsonb) to authenticated;

comment on table private.dashboard_shares is 'Expiring hashed capabilities for read-only snapshots of one approved owner and one active device assignment. No direct Data API access.';
