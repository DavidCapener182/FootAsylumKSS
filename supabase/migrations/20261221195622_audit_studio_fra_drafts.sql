-- Bring new installations up to the existing private 2027 draft store.
-- No backfill. Neither the original visit nor a draft issues a live FRA.
create table if not exists public.fa_fra_pilot_drafts (
  id uuid primary key default gen_random_uuid(),
  source_audit_id uuid not null references public.fa_audit_studio_audits(id),
  source_revision integer not null,
  store_id uuid not null references public.fa_stores(id),
  source_snapshot jsonb not null,
  capture jsonb not null,
  review jsonb not null default '{}'::jsonb,
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_audit_id, source_revision)
);
create table if not exists public.fa_fra_pilot_exports (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.fa_fra_pilot_drafts(id),
  revision integer not null,
  pdf_path text not null,
  sha256 text not null,
  report_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (draft_id, revision)
);

alter table public.fa_fra_pilot_drafts enable row level security;
alter table public.fa_fra_pilot_exports enable row level security;
revoke all on public.fa_fra_pilot_drafts, public.fa_fra_pilot_exports from public, anon, authenticated;
grant select, insert, update on public.fa_fra_pilot_drafts to service_role;
grant select, insert on public.fa_fra_pilot_exports to service_role;

create or replace function fa_private.create_fra_pilot_draft()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed'
    and new.document->>'purpose' = 'store'
    and new.document->'fraCapture'->>'version' = 'fra-pilot-v1' then
    insert into public.fa_fra_pilot_drafts
      (source_audit_id, source_revision, store_id, source_snapshot, capture)
    values (new.id, new.revision, new.store_id, jsonb_build_object(
      'audit', to_jsonb(new),
      'template', (select definition from public.fa_audit_studio_templates where version = new.template_version),
      'evidence', coalesce((select jsonb_agg(to_jsonb(e)) from public.fa_audit_studio_evidence e
        where e.audit_id = new.id and e.status = 'ready' and exists (
          select 1 from jsonb_array_elements(new.document->'evidence') ref
          where ref->>'id' = e.id::text and ref->>'questionId' = e.question_id
        )), '[]'::jsonb)
    ), new.document->'fraCapture')
    on conflict (source_audit_id, source_revision) do nothing;
  end if;
  return new;
exception when others then
  -- The completed document remains the recovery record for the app's retry.
  raise warning 'FRA draft deferred for audit %', new.id;
  return new;
end $$;
revoke all on function fa_private.create_fra_pilot_draft() from public, anon, authenticated;
grant execute on function fa_private.create_fra_pilot_draft() to service_role;
create or replace trigger fra_pilot_after_completion after update of status
  on public.fa_audit_studio_audits for each row execute function fa_private.create_fra_pilot_draft();
