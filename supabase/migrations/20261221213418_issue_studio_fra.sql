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
  if not exists (select 1 from public.fa_profiles where id=p_actor and role='admin' and account_status='active') then
    raise exception 'Active Admin required';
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
