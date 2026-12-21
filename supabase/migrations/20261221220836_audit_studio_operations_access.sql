-- Operations use the same authenticated visit and FRA workflow as admins.
-- The browser uploads directly to Storage. Test only the reserved destination
-- in a private helper so table and bucket reads do not need broader grants.
create or replace function fa_private.can_upload_studio_evidence(object_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.fa_profiles p
    where p.id = (select auth.uid()) and p.account_status = 'active'
      and p.role in ('admin', 'ops')
  ) and exists (
    select 1 from public.fa_audit_studio_evidence e
    join public.fa_audit_studio_audits a on a.id = e.audit_id
    where e.source_path = object_path and e.status = 'pending' and a.status = 'draft'
      and not exists (select 1 from public.fa_audit_studio_archive x where x.audit_id = a.id)
  );
$$;
revoke all on function fa_private.can_upload_studio_evidence(text) from public, anon, authenticated, service_role;
grant execute on function fa_private.can_upload_studio_evidence(text) to authenticated;

alter policy studio_reserved_upload on storage.objects to authenticated
  with check (bucket_id = 'fa-audit-studio' and fa_private.can_upload_studio_evidence(name));

-- Preserve the existing transactions and grants. Only the active auditor role
-- check changes for cancellation, authenticated publication and FRA sign-off.

-- Cancellation retains evidence and answers, and serializes against save/completion.
create or replace function public.fa_cancel_studio_audit(p_audit uuid, p_revision integer, p_user uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare a public.fa_audit_studio_audits;
begin
 if not exists(select 1 from public.fa_profiles where id=p_user and role in ('admin','ops') and account_status='active') then
  raise exception 'Active auditor required';
 end if;
 select * into a from public.fa_audit_studio_audits where id=p_audit for update;
 if not found then raise exception 'Audit not found'; end if;
 if exists(select 1 from public.fa_audit_studio_archive where audit_id=p_audit) then return; end if;
 if a.status <> 'draft' then raise exception 'Only unfinished drafts can be cancelled'; end if;
 if a.revision <> p_revision then raise exception 'REVISION_CONFLICT'; end if;
 insert into public.fa_audit_studio_archive(audit_id,reason)
 values(p_audit,'Cancelled by ' || p_user::text);
end $$;
revoke all on function public.fa_cancel_studio_audit(uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public.fa_cancel_studio_audit(uuid,integer,uuid) to service_role;

-- Atomic publication needs access to private report/history tables. This narrow
-- definer operation requires the real auth.uid() to match an active auditor. It
-- never changes JWT claims or actor attribution; activity triggers retain auth.uid().
create or replace function public.fa_publish_studio_audit(p_audit uuid,p_store uuid,p_user uuid,p_path text,p_hash text)
returns public.fa_audit_studio_publications language plpgsql security definer set search_path='' as $$
declare a public.fa_audit_studio_audits; s public.fa_stores; existing public.fa_audit_studio_publications;
 yr integer; n integer; latest date; visit date; parent_number integer; vals jsonb; k integer; d date;
begin
 if auth.uid() is null or auth.uid()<>p_user then raise exception 'Authenticated auditor required'; end if;
 if not exists(select 1 from public.fa_profiles where id=p_user and role in ('admin','ops') and account_status='active') then raise exception 'Active auditor required'; end if;
 select * into s from public.fa_stores where id=p_store for update;
 if not found or not s.is_active then raise exception 'Active store required'; end if;
 select * into existing from public.fa_audit_studio_publications where audit_id=p_audit;
 if found then
  if existing.store_id<>p_store then raise exception 'Store mismatch'; end if;
  return existing;
 end if;
 select * into a from public.fa_audit_studio_audits where id=p_audit;
 if not found or a.status<>'completed' or a.store_id<>p_store or coalesce(a.document->>'purpose','practice')<>'store'
    or a.pdf_path is null or a.pdf_sha256 is distinct from p_hash then raise exception 'Completed store audit required'; end if;
 if p_path<>('store/'||p_store||'/audit-studio-'||p_audit||'.pdf') then raise exception 'Invalid report path'; end if;
 visit := (a.document#>>'{site,visitDate}')::date; yr:=extract(year from visit);
 latest:=greatest(s.compliance_audit_1_date,s.compliance_audit_2_date,s.compliance_audit_3_date);
 if latest is not null and visit<latest then raise exception 'A newer store audit already exists'; end if;
 vals:=to_jsonb(s);
 -- Capture current slots again so reports changed since migration remain in history.
 for k in 1..3 loop
  d:=(vals->>('compliance_audit_'||k||'_date'))::date;
  if d is not null then
   insert into public.fa_store_audit_history(store_id,kind,audit_year,audit_number,visit_date,percentage,pdf_path)
   values(p_store,'H&S',extract(year from d),k,d,(vals->>('compliance_audit_'||k||'_overall_pct'))::numeric,vals->>('compliance_audit_'||k||'_pdf_path')) on conflict do nothing;
  end if;
 end loop;
 if s.fire_risk_assessment_date is not null then
  insert into public.fa_store_audit_history(store_id,kind,audit_year,visit_date,percentage,pdf_path)
  values(p_store,'FRA',extract(year from s.fire_risk_assessment_date),s.fire_risk_assessment_date,s.fire_risk_assessment_pct,s.fire_risk_assessment_pdf_path) on conflict do nothing;
 end if;
 select audit_number into parent_number from public.fa_audit_studio_publications where audit_id=a.parent_id and store_id=p_store and audit_year=yr;
 if parent_number is not null then
  -- Only the most recently published revision of this slot can be superseded.
  if exists(select 1 from public.fa_audit_studio_publications where store_id=p_store and audit_year=yr and audit_number=parent_number and published_at>(select published_at from public.fa_audit_studio_publications where audit_id=a.parent_id)) then raise exception 'Revise the latest published report'; end if;
  n:=parent_number;
 else
  select coalesce(max(seq.slot),0)+1 into n from generate_series(1,3) as seq(slot) where extract(year from (vals->>('compliance_audit_'||seq.slot||'_date'))::date)=yr;
 end if;
 if n>3 then raise exception 'Three visits already recorded this year; create a linked revision for a correction'; end if;
 if latest is not null and extract(year from latest)<yr then
  update public.fa_stores set compliance_audit_1_date=null,compliance_audit_1_overall_pct=null,compliance_audit_1_pdf_path=null,
   compliance_audit_2_date=null,compliance_audit_2_overall_pct=null,compliance_audit_2_pdf_path=null,
   compliance_audit_3_date=null,compliance_audit_3_overall_pct=null,compliance_audit_3_pdf_path=null,
   action_plan_1_sent=false,action_plan_2_sent=false,action_plan_3_sent=false,
   compliance_audit_2_planned_date=null,compliance_audit_2_assigned_manager_user_id=null where id=p_store;
 end if;
 execute format('update public.fa_stores set %I=$1,%I=$2,%I=$3,%I=false,updated_at=now(),total_audits_to_date=coalesce(total_audits_to_date,0)+$4 where id=$5',
 'compliance_audit_'||n||'_date','compliance_audit_'||n||'_overall_pct','compliance_audit_'||n||'_pdf_path','action_plan_'||n||'_sent')
 using visit,(a.result->>'percentage')::numeric,p_path,case when parent_number is null then 1 else 0 end,p_store;
 insert into public.fa_audit_studio_publications(audit_id,store_id,audit_year,audit_number,pdf_path,pdf_sha256,published_by)
 values(p_audit,p_store,yr,n,p_path,p_hash,p_user) returning * into existing;
 insert into public.fa_store_audit_history(store_id,kind,audit_year,audit_number,visit_date,percentage,pdf_path)
 values(p_store,'H&S',yr,n,visit,(a.result->>'percentage')::numeric,p_path);
 insert into public.fa_store_actions(store_id,title,description,priority,status,created_by_user_id,due_date,source_audit_date,source_audit_number,source_pdf_path,source_finding_key,ai_generated)
 select p_store,f.question_id||' · '||coalesce(q.value->>'question','Audit finding'),f.note||E'\nAction: '||coalesce(f.action->>'text','')||E'\nOwner: '||coalesce(f.action->>'owner',''),
 'medium','open',p_user,nullif(f.action->>'dueDate','')::date,visit,n,p_path,'studio:'||p_audit||':'||f.question_id,false
 from public.fa_audit_studio_findings f join public.fa_audit_studio_templates t on t.version=a.template_version
 cross join lateral jsonb_array_elements(t.definition->'sections') sec cross join lateral jsonb_array_elements(sec->'checks') q
 where f.audit_id=p_audit and q.value->>'id'=f.question_id;
 return existing;
end $$;
revoke all on function public.fa_publish_studio_audit(uuid,uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.fa_publish_studio_audit(uuid,uuid,uuid,text,text) from service_role;
grant execute on function public.fa_publish_studio_audit(uuid,uuid,uuid,text,text) to authenticated;

-- Issue only on an explicit, separately confirmed FRA signature. Both private
-- uploads are verified by the server before this transaction is requested.
-- No backfill and no side effects for saving an audit or previewing a PDF.
create or replace function public.fa_issue_studio_fra(
  p_draft uuid, p_revision integer, p_actor uuid, p_file uuid, p_signed jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  d public.fa_fra_pilot_drafts;
  preview public.fa_fra_pilot_exports;
  s public.fa_stores;
  assessment date;
  signed_path text;
  store_path text;
  digest text := p_signed #>> '{issued,sha256}';
begin
  if not exists (select 1 from public.fa_profiles where id=p_actor and role in ('admin','ops') and account_status='active') then
    raise exception 'Active auditor required';
  end if;

  select * into d from public.fa_fra_pilot_drafts where id=p_draft for update;
  if not found or d.revision is distinct from p_revision or d.review ? 'signedOff' then
    raise exception 'FRA draft changed';
  end if;
  select * into s from public.fa_stores where id=d.store_id and is_active for update;
  if not found or not exists (
    select 1 from public.fa_audit_studio_audits a
    where a.id=d.source_audit_id and a.store_id=d.store_id and a.revision=d.source_revision
      and a.status='completed' and a.document->>'purpose'='store'
      and a.document #>> '{fraCapture,version}'='fra-pilot-v1'
      and not exists (select 1 from public.fa_audit_studio_archive x where x.audit_id=a.id)
  ) then
    raise exception 'FRA source unavailable';
  end if;

  select * into preview from public.fa_fra_pilot_exports where draft_id=d.id and revision=d.revision;
  if not found or preview.sha256 is distinct from p_signed->>'sha256'
     or preview.report_snapshot->>'templateVersion' is distinct from 'fra-visit-2027-v2'
     or preview.report_snapshot->'review' is distinct from d.review
     or preview.report_snapshot->'capture' is distinct from d.capture
     or preview.report_snapshot #>> '{reference,draftId}' is distinct from d.id::text
     or preview.report_snapshot #>> '{reference,revision}' is distinct from d.revision::text
     or preview.report_snapshot #>> '{reference,storeId}' is distinct from d.store_id::text
     or preview.report_snapshot #>> '{reference,auditId}' is distinct from d.source_audit_id::text
     or preview.report_snapshot #>> '{reference,sourceRevision}' is distinct from d.source_revision::text
     or p_signed->>'by' is distinct from p_actor::text
     or (p_signed->>'at')::timestamptz is null
     or p_signed->>'pdfRevision' is distinct from d.revision::text
     or nullif(btrim(d.review->>'assessor'),'') is null
     or p_signed->>'name' is distinct from btrim(d.review->>'assessor')
     or coalesce(p_signed->>'signature','') not like 'data:image/png;base64,%'
     or d.review->>'limitationsAccepted' is distinct from 'true'
     or coalesce(p_signed #>> '{issued,rating}','') not in ('Tolerable','Moderate','Substantial','Intolerable') then
    raise exception 'FRA approval mismatch';
  end if;
  assessment := (d.review->>'assessmentDate')::date;
  if assessment is null or (d.review->>'reviewDate')::date is null
     or (d.review->>'reviewDate')::date < assessment then
    raise exception 'Invalid FRA dates';
  end if;
  if s.fire_risk_assessment_date > assessment then
    raise exception 'Newer FRA already recorded';
  end if;
  if jsonb_typeof(preview.report_snapshot->'storeBefore') is distinct from 'object'
     or preview.report_snapshot #>> '{storeBefore,date}' is distinct from s.fire_risk_assessment_date::text
     or preview.report_snapshot #>> '{storeBefore,path}' is distinct from s.fire_risk_assessment_pdf_path then
    raise exception 'Store FRA changed since preview';
  end if;

  signed_path := 'fra-pilot/' || d.id || '/' || (d.revision+1) || '-' || p_file || '.pdf';
  store_path := 'store/' || d.store_id || '/fra-studio-' || d.id || '-' || p_file || '.pdf';
  if store_path is distinct from p_signed #>> '{issued,storePath}'
     or coalesce(digest,'') !~ '^[0-9a-f]{64}$'
     or not exists (select 1 from storage.objects where bucket_id='fa-audit-studio' and name=signed_path)
     or not exists (select 1 from storage.objects where bucket_id='fa-attachments' and name=store_path) then
    raise exception 'FRA files unavailable';
  end if;

  -- The store activity log attributes each change to the authenticated assessor.
  perform pg_catalog.set_config('request.jwt.claim.sub',p_actor::text,true);
  if s.fire_risk_assessment_date is not null then
    insert into public.fa_store_audit_history(store_id,kind,audit_year,visit_date,percentage,pdf_path)
    values (d.store_id,'FRA',extract(year from s.fire_risk_assessment_date),s.fire_risk_assessment_date,
      s.fire_risk_assessment_pct,s.fire_risk_assessment_pdf_path)
    on conflict do nothing;
  end if;
  insert into public.fa_fra_pilot_exports(draft_id,revision,pdf_path,sha256,report_snapshot)
  values (d.id,d.revision+1,signed_path,digest,
    jsonb_set(preview.report_snapshot,'{reference,revision}',to_jsonb(d.revision+1)) ||
    jsonb_build_object('signedOff',p_signed));

  update public.fa_fra_pilot_drafts
  set review=d.review || jsonb_build_object('signedOff',p_signed),revision=d.revision+1,updated_at=now()
  where id=d.id;
  update public.fa_stores
  set fire_risk_assessment_date=assessment,fire_risk_assessment_pdf_path=store_path,
      fire_risk_assessment_pct=null,updated_at=now()
  where id=d.store_id;
  insert into public.fa_store_audit_history(store_id,kind,audit_year,visit_date,pdf_path)
  values (d.store_id,'FRA',extract(year from assessment),assessment,store_path);
end
$$;
revoke all on function public.fa_issue_studio_fra(uuid,integer,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.fa_issue_studio_fra(uuid,integer,uuid,uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
