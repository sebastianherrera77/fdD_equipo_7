-- Prueba transaccional con identidades ficticias. ROLLBACK elimina todos los datos de prueba.
begin;
do $$
declare
 admin_id uuid:=gen_random_uuid(); pending_id uuid:=gen_random_uuid(); a_id uuid:=gen_random_uuid(); b_id uuid:=gen_random_uuid();
 dev_id uuid:=gen_random_uuid(); assignment_id uuid:=gen_random_uuid(); parcel_id uuid:=gen_random_uuid();
 n integer; blocked boolean;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 (admin_id,'admin-'||admin_id||'@allpatech-test.invalid',now(),'{}'),
 (pending_id,'pending-'||pending_id||'@allpatech-test.invalid',now(),'{"role":"admin","status":"approved"}'),
 (a_id,'a-'||a_id||'@allpatech-test.invalid',now(),'{}'),
 (b_id,'b-'||b_id||'@allpatech-test.invalid',now(),'{}');
 if exists(select 1 from public.profiles where id=pending_id and status<>'pending') then raise exception 'FAIL: metadata aprobó un perfil'; end if;
 if exists(select 1 from private.administrators where user_id=pending_id) then raise exception 'FAIL: metadata concedió administrador'; end if;
 update public.profiles set status='approved' where id in(admin_id,a_id,b_id);
 insert into private.administrators(user_id) values(admin_id);
 insert into public.parcels(id,user_id,name) values(parcel_id,a_id,'Parcela ficticia');
 insert into public.devices(id,serial_number) values(dev_id,'TEST-'||dev_id);
 insert into public.device_assignments(id,device_id,user_id) values(assignment_id,dev_id,a_id);
 insert into public.measurements(sample_id,device_id,user_id,assignment_id,parcel_id,ph,moisture,temperature,ec,measured_at)
 values(gen_random_uuid(),dev_id,a_id,assignment_id,parcel_id,6.5,48,24,1.2,now());

 perform set_config('request.jwt.claim.sub',pending_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pending_id,'role','authenticated')::text,true);
 set local role authenticated;
 select count(*) into n from public.profiles; if n<>1 then raise exception 'FAIL: pendiente ve otros perfiles'; end if;
 select count(*) into n from public.measurements; if n<>0 then raise exception 'FAIL: pendiente ve mediciones'; end if;
 update public.profiles set status='approved' where id=pending_id;
 get diagnostics n=row_count; if n<>0 then raise exception 'FAIL: autoaprobación'; end if;
 blocked:=false;
 begin perform 1 from private.administrators; exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'FAIL: acceso a administradores privados'; end if;
 blocked:=false;
 begin insert into public.profiles(id,email,status) values(gen_random_uuid(),'fake@allpatech-test.invalid','approved'); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'FAIL: inserción de perfil manual por cliente'; end if;

 perform set_config('request.jwt.claim.sub',a_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a_id,'role','authenticated')::text,true);
 select count(*) into n from public.measurements; if n<>1 then raise exception 'FAIL: propietario no ve su medición'; end if;
 select count(*) into n from public.devices; if n<>1 then raise exception 'FAIL: propietario no ve su equipo'; end if;
 blocked:=false;
 begin insert into public.measurements(sample_id,device_id,user_id,assignment_id,ph,moisture,temperature,ec,measured_at)
 values(gen_random_uuid(),dev_id,a_id,assignment_id,6,30,20,1,now()); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'FAIL: usuario falsifica mediciones'; end if;
 blocked:=false;
 begin update public.parcels set user_id=b_id where id=parcel_id; exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'FAIL: usuario cambia propietario de parcela'; end if;

 perform set_config('request.jwt.claim.sub',b_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b_id,'role','authenticated')::text,true);
 select count(*) into n from public.measurements; if n<>0 then raise exception 'FAIL: usuario B ve mediciones de A'; end if;

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 select count(*) into n from public.measurements; if n<>1 then raise exception 'FAIL: administrador no puede supervisar'; end if;
 update public.profiles set status='approved' where id=pending_id;
 get diagnostics n=row_count; if n<>1 then raise exception 'FAIL: administrador no puede aprobar'; end if;
 update public.device_assignments set ended_at=now() where id=assignment_id;
 insert into public.device_assignments(device_id,user_id) values(dev_id,b_id);

 perform set_config('request.jwt.claim.sub',b_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b_id,'role','authenticated')::text,true);
 select count(*) into n from public.devices; if n<>1 then raise exception 'FAIL: equipo no se reasignó'; end if;
 select count(*) into n from public.measurements; if n<>0 then raise exception 'FAIL: reasignación filtró historial anterior'; end if;

 perform set_config('request.jwt.claim.sub',a_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a_id,'role','authenticated')::text,true);
 select count(*) into n from public.measurements; if n<>1 then raise exception 'FAIL: propietario anterior perdió su historial'; end if;

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 update public.profiles set status='suspended' where id=a_id;
 select count(*) into n from public.audit_events where action='profile.status_changed' and entity_id=pending_id;
 if n<>1 then raise exception 'FAIL: aprobación sin auditoría'; end if;
 blocked:=false;
 begin update public.profiles set status='suspended' where id=admin_id; exception when raise_exception then blocked:=true; end;
 if not blocked then raise exception 'FAIL: administrador puede suspenderse a sí mismo'; end if;

 perform set_config('request.jwt.claim.sub',a_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a_id,'role','authenticated')::text,true);
 select count(*) into n from public.measurements; if n<>0 then raise exception 'FAIL: suspensión no revoca acceso'; end if;
 select count(*) into n from public.parcels; if n<>0 then raise exception 'FAIL: suspendido ve parcelas'; end if;
 reset role;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
 set local role anon;
 blocked:=false;
 begin perform 1 from public.profiles; exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'FAIL: visitante anónimo ve perfiles'; end if;
 reset role;
end;
$$;
rollback;
select 'passed' as authorization_test, 'fixtures rolled back; no test users retained' as cleanup;
