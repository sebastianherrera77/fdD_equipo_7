begin;
do $test$
declare share private.dashboard_shares; data jsonb; item jsonb;
begin
 select s.* into share from private.dashboard_shares s
 join public.device_assignments a on a.id=s.assignment_id and a.ended_at is null
 join public.profiles p on p.id=s.owner_id and p.status='approved'
 where s.expires_at>now() order by s.expires_at desc limit 1;
 if share.owner_id is null then raise exception 'Configured share missing';end if;
 insert into private.dashboard_shares(share_key_hash,owner_id,device_id,assignment_id,expires_at)
 values(encode(sha256(convert_to(repeat('d',64),'UTF8')),'hex'),share.owner_id,share.device_id,share.assignment_id,now()+interval '1 hour');
 perform set_config('shared_test.owner',share.owner_id::text,true);
 data=public.read_shared_dashboard(repeat('d',64));
 if data->>'mode'<>'read-only' or jsonb_array_length(data->'readings')>500 or jsonb_array_length(data->'criteria')<>150 then raise exception 'Snapshot shape invalid';end if;
 for item in select value from jsonb_array_elements(data->'readings') loop
  if item->>'device_id'<>share.device_id::text or item ?| array['user_id','assignment_id','token','boot_id','sequence'] then raise exception 'Out of scope reading';end if;
 end loop;
 begin perform public.read_shared_dashboard(repeat('c',64));raise exception 'Wrong capability accepted';exception when insufficient_privilege then null;end;
end;$test$;
set local role anon;
do $anon$
begin
 perform public.read_shared_dashboard(repeat('d',64));
 begin perform share_key_hash from private.dashboard_shares;raise exception 'Anonymous table access';exception when insufficient_privilege then null;end;
 begin perform public.update_shared_dashboard_context(repeat('d',64),'{}');raise exception 'Anonymous context update';exception when insufficient_privilege then null;end;
end;$anon$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('shared_test.owner'),true);
do $owner$
begin perform public.update_shared_dashboard_context(repeat('d',64),'{"parcel":"transaction-only shared verification","texture":"Loam"}');end;$owner$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
do $other$
begin
 begin perform public.update_shared_dashboard_context(repeat('d',64),'{}');raise exception 'Different owner updated context';exception when insufficient_privilege then null;end;
end;$other$;
reset role;
update private.dashboard_shares set expires_at=now()-interval '1 second' where share_key_hash=encode(sha256(convert_to(repeat('d',64),'UTF8')),'hex');
do $expired$
begin
 begin perform public.read_shared_dashboard(repeat('d',64));raise exception 'Expired share accepted';exception when insufficient_privilege then null;end;
end;$expired$;
rollback;
select 'Read-only dashboard scope, field filtering, grants, owner context and expiry verified; fixtures rolled back.' as verification;
