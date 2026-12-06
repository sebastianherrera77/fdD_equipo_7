-- Integration verification only. Everything, including credential replacement,
-- synthetic telemetry and snapshots, is reverted. Never change ROLLBACK to COMMIT.
begin;
do $verify$
declare dev uuid; owner_id uuid; assignment uuid; sid uuid; started jsonb; again jsonb;
 soil jsonb; wet jsonb; soil_command uuid:=gen_random_uuid(); wet_command uuid:=gen_random_uuid(); answer jsonb; frozen jsonb; fixture_time timestamptz;
begin
 select d.id,a.user_id,a.id into dev,owner_id,assignment
 from public.devices d join public.device_assignments a on a.device_id=d.id and a.ended_at is null
 join public.profiles p on p.id=a.user_id and p.status='approved'
 where d.serial_number='D4E9F4E7F0C8' and d.state='active';
 if dev is null then raise exception 'Expected assigned approved ESP32';end if;
 perform 1 from public.devices where id=dev for update;
 select greatest(now(),coalesce(max(measured_at),now())) into fixture_time from public.device_telemetry where device_id=dev;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('sampling_test.owner',owner_id::text,true);
 perform set_config('sampling_test.device',dev::text,true);
 -- Isolate from any real active session; no other connection sees this change.
 update public.sampling_sessions set stage='cancelled',command_id=null,action=null
 where device_id=dev and stage in ('soil','capture_soil','solution','capture_solution');
 update private.device_credentials set token_hash=encode(sha256(convert_to(repeat('c',64),'UTF8')),'hex'),revoked=false where device_id=dev;
 if not found then raise exception 'Expected provisioned credential';end if;
 soil=jsonb_build_object('boot_id',repeat('e',16),'sequence',1,'ph',null,'moisture',41.8,'temperature',23.5,'ec',null,
  'quality',jsonb_build_object('moisture',jsonb_build_object('calibrated',false,'estimated',true,'method','relative_adc','medium','soil'),
   'temperature',jsonb_build_object('calibrated',true,'method','DS18B20','medium','soil')),
  'raw',jsonb_build_object('moisture',jsonb_build_object('gpio',34,'adc',2300,'mv',2050)));
 perform public.ingest_device_telemetry(repeat('c',64),soil);
 -- now() is stable in this transaction; put this fixture after any recent row.
 update public.device_telemetry set measured_at=fixture_time+interval '1 millisecond' where device_id=dev and boot_id=repeat('e',16) and sequence=1;
 started=public.sampling_start(dev,jsonb_build_object('parcel','transaction-only fixture','texture','Sandy Loam'));
 sid=(started->'session'->>'id')::uuid;
 perform set_config('sampling_test.session',sid::text,true);
 again=public.sampling_start(dev,jsonb_build_object('parcel','must not replace existing context'));
 if again->'session'->>'id'<>sid::text or again->'session'->'context'->>'parcel'<>'transaction-only fixture' then raise exception 'Start is not idempotent';end if;
 answer=public.sampling_action(sid,'capture_soil',soil_command);
 if answer->'session'->>'stage'<>'capture_soil' or answer->'session'->'soil_snapshot'<>'null'::jsonb then raise exception 'Requested capture prematurely saved soil';end if;
 answer=public.ack_sampling_capture(repeat('c',64),jsonb_build_object('session_id',sid,'command_id',soil_command,'action','capture_soil','snapshot',soil));
 if answer->>'stage'<>'solution' then raise exception 'Soil ACK did not advance';end if;
 select soil_snapshot into frozen from public.sampling_sessions where id=sid;
 if (frozen->>'temperature')::numeric<>23.5 or (frozen->>'moisture')::numeric<>41.8 then raise exception 'Soil snapshot invalid';end if;
 -- Simulate another ESP32 boot between phases, wet soil and different temperature.
 wet=jsonb_build_object('boot_id',repeat('f',16),'sequence',2,'ph',7.29,'moisture',90,'temperature',24.25,'ec',0.5,
  'quality',jsonb_build_object('ph',jsonb_build_object('calibrated',false,'estimated',true,'method','manual_unverified','medium','soil_extract'),
   'moisture',jsonb_build_object('calibrated',false,'estimated',true,'method','relative_adc','medium','soil'),
   'temperature',jsonb_build_object('calibrated',true,'method','DS18B20','medium','solution'),
   'ec',jsonb_build_object('calibrated',false,'estimated',true,'method','solution_tds_estimate','medium','aqueous_solution')),
  'raw',jsonb_build_object('ph',jsonb_build_object('gpio',32,'adc',2000,'mv',1774),'tds',jsonb_build_object('gpio',35,'adc',500,'mv',500),'moisture',jsonb_build_object('gpio',34,'adc',400,'mv',400)));
 perform public.ingest_device_telemetry(repeat('c',64),wet);
 update public.device_telemetry set measured_at=fixture_time+interval '2 milliseconds' where device_id=dev and boot_id=repeat('f',16) and sequence=2;
 update public.sampling_sessions set soil_captured_at=now()-interval '3 seconds' where id=sid;
 perform public.sampling_action(sid,'capture_solution',wet_command);
 answer=public.device_sampling_state(repeat('c',64));
 if answer->>'command_id'<>wet_command::text or answer->'soil_snapshot' is distinct from frozen then raise exception 'Device cannot recover frozen soil or command';end if;
 -- Same live soil fields must remain frozen after a wet sensor has changed.
 answer=public.ack_sampling_capture(repeat('c',64),jsonb_build_object('session_id',sid,'command_id',wet_command,'action','capture_solution','snapshot',wet,'solution_temperature_c',24.25));
 if answer->>'stage'<>'finalized' then raise exception 'Solution ACK did not finalize';end if;
 select final_reading into answer from public.sampling_sessions where id=sid;
 if (answer->>'moisture')::numeric<>41.8 or (answer->>'temperature')::numeric<>23.5
 or (answer->>'ph')::numeric<>7.29 or (answer->>'ec')::numeric<>0.5
 or (answer->>'solution_temperature_c')::numeric<>24.25
 or answer->'quality'->'temperature'->>'medium'<>'soil' then raise exception 'Final sample mixed phases';end if;
 again=public.ack_sampling_capture(repeat('c',64),jsonb_build_object('session_id',sid,'command_id',soil_command,'action','capture_soil','snapshot',soil));
 if again->>'stage'<>'finalized' or again->>'duplicate'<>'true' then raise exception 'Old committed ACK replay not idempotent';end if;
 again=public.ack_sampling_capture(repeat('c',64),jsonb_build_object('session_id',sid,'command_id',wet_command,'action','capture_solution','snapshot',wet,'solution_temperature_c',24.25));
 if again->>'duplicate'<>'true' then raise exception 'Solution ACK replay not idempotent';end if;
 if (select soil_snapshot from public.sampling_sessions where id=sid) is distinct from frozen then raise exception 'Frozen soil changed';end if;
 begin
  perform public.sampling_action(sid,'cancel',gen_random_uuid());raise exception 'Final sample allowed mutation';
 exception when object_not_in_prerequisite_state then null;end;
 begin
  perform public.device_sampling_state(repeat('b',64));raise exception 'Wrong device token accepted';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
 begin
  perform public.sampling_action(sid,'capture_soil',gen_random_uuid());raise exception 'Wrong owner accepted';
 exception when insufficient_privilege then null;end;
end;$verify$;

set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('sampling_test.owner'),true);
do $owner$
begin
 if not exists(select 1 from public.sampling_sessions where id=current_setting('sampling_test.session')::uuid and stage='finalized') then raise exception 'Owner cannot read sample';end if;
 if has_table_privilege('authenticated','public.sampling_sessions','insert') or has_table_privilege('authenticated','public.sampling_sessions','update')
 or has_function_privilege('authenticated','public.ack_sampling_capture(text,jsonb)','execute') then raise exception 'Direct user write privileges exposed';end if;
end;$owner$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
do $stranger$
begin
 if exists(select 1 from public.sampling_sessions) then raise exception 'RLS leaks another owner sample';end if;
end;$stranger$;
reset role;
set local role anon;
do $anonymous$
begin
 begin
  perform id from public.sampling_sessions;raise exception 'Anonymous direct read allowed';
 exception when insufficient_privilege then null;end;
 if public.device_sampling_state(repeat('c',64))->>'stage'<>'finalized' then raise exception 'Device cannot read its own finalized capture';end if;
end;$anonymous$;
reset role;
rollback;
select 'Two-stage flow, frozen values, idempotence and RLS verified; all fixtures rolled back.' as verification;
