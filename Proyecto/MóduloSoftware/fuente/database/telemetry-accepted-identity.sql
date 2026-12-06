CREATE OR REPLACE FUNCTION public.ingest_device_telemetry(p_token text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
revoke all on function public.ingest_device_telemetry(text,jsonb) from public,authenticated;
grant execute on function public.ingest_device_telemetry(text,jsonb) to anon;
