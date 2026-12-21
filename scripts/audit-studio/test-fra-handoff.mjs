// PGlite only. No application database connection or live visit is used.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
const db = new PGlite();
const store = randomUUID(),
  photo = randomUUID(),
  removed = randomUUID();
const migration = readFileSync(
  new URL("../../supabase/migrations/20261221195622_audit_studio_fra_drafts.sql", import.meta.url),
  "utf8",
);
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls; create schema fa_private;
    create table fa_stores(id uuid primary key); insert into fa_stores values ('${store}');
    create table fa_audit_studio_templates(version text primary key,definition jsonb);
    insert into fa_audit_studio_templates values ('v3','{"version":"v3"}');
    create table fa_audit_studio_audits(id uuid primary key,store_id uuid,revision int,template_version text,document jsonb,status text);
    create table fa_audit_studio_evidence(audit_id uuid,id uuid,question_id text,status text);
    grant usage on schema fa_private to service_role;
    grant all on fa_audit_studio_audits,fa_audit_studio_evidence,fa_audit_studio_templates to service_role;
  `);
  await db.exec(migration);
  await db.exec(migration);
  const count = async () =>
    Number((await db.query("select count(*) from fa_fra_pilot_drafts")).rows[0].count);
  async function finish(purpose, enabled = true) {
    const id = randomUUID();
    const document = {
      purpose,
      responses: { 15.02: { answer: "no", note: "Door wedged" } },
      evidence: [{ id: photo, questionId: "15.02" }],
    };
    if (enabled) document.fraCapture = { version: "fra-pilot-v1", facts: {} };
    await db.query("insert into fa_audit_studio_audits values ($1,$2,2,'v3',$3,'finalizing')", [
      id,
      store,
      JSON.stringify(document),
    ]);
    await db.query(
      "insert into fa_audit_studio_evidence values ($1,$2,'15.02','ready'), ($1,$3,'15.02','ready')",
      [id, photo, removed],
    );
    await db.query("update fa_audit_studio_audits set status='completed',revision=3 where id=$1", [id]);
    await db.query("update fa_audit_studio_audits set status='completed' where id=$1", [id]);
    return id;
  }
  await db.exec("set role service_role");
  await finish("practice");
  await finish("store", false);
  assert.equal(await count(), 0);
  const id = await finish("store");
  const row = (await db.query("select * from fa_fra_pilot_drafts")).rows[0];
  assert.equal(row.source_audit_id, id);
  assert.equal(row.source_revision, 3);
  assert.equal(row.store_id, store);
  assert.equal(row.source_snapshot.audit.document.responses["15.02"].note, "Door wedged");
  assert.deepEqual(
    row.source_snapshot.evidence.map((f) => f.id),
    [photo],
  );
  assert.deepEqual(row.review, {});
  await db.exec(
    "insert into fa_fra_pilot_drafts select gen_random_uuid(),source_audit_id,source_revision,store_id,source_snapshot,capture,review,revision,created_at,updated_at from fa_fra_pilot_drafts on conflict(source_audit_id,source_revision) do nothing",
  );
  assert.equal(await count(), 1);
  await finish("store");
  assert.equal(await count(), 2);
  await db.exec("reset role; revoke insert on fa_fra_pilot_drafts from service_role; set role service_role");
  const deferred = await finish("store");
  assert.equal(await count(), 2);
  assert.equal(
    (await db.query("select status from fa_audit_studio_audits where id=$1", [deferred])).rows[0].status,
    "completed",
  );
  await db.exec("reset role; set role authenticated");
  await assert.rejects(db.query("select * from fa_fra_pilot_drafts"), /permission denied/);
  await assert.rejects(db.query("select * from fa_fra_pilot_exports"), /permission denied/);
  console.log(
    "PASS · completed stores only, linked revisions, active photos, deduplication, deferred recovery and access limits",
  );
  await db.exec("reset role");
  const history = readFileSync(
    new URL(
      "../../supabase/migrations/20260920020230_audit_studio_store_publication_history.sql",
      import.meta.url,
    ),
    "utf8",
  ).split("create table public.fa_audit_studio_publications")[0];
  await db.exec(history);
  const admin = randomUUID(),
    file = randomUUID(),
    inactive = randomUUID();
  await db.exec(`
    create schema storage;
    create table storage.objects(bucket_id text, name text, primary key (bucket_id,name));
    create table public.fa_profiles(id uuid primary key,role text,account_status text);
    create table public.fa_audit_studio_archive(audit_id uuid primary key);
    alter table public.fa_stores add column is_active boolean default true,
      add column fire_risk_assessment_date date,
      add column fire_risk_assessment_pdf_path text,
      add column fire_risk_assessment_pct numeric,
      add column updated_at timestamptz;
    grant usage on schema storage to service_role;
    grant select on storage.objects, fa_profiles, fa_audit_studio_archive to service_role;
    grant select,update on fa_stores to service_role;
    insert into fa_profiles values ('${admin}', 'admin','active'), ('${inactive}','admin','suspended');
    update fa_stores set fire_risk_assessment_date='2026-01-04',fire_risk_assessment_pdf_path='previous.pdf',fire_risk_assessment_pct=88;
  `);
  const issue = readFileSync(
    new URL("../../supabase/migrations/20261221213418_issue_studio_fra.sql", import.meta.url),
    "utf8",
  );
  await db.exec(issue);
  await db.exec(issue);
  const review = {
    assessor: "Test",
    assessmentDate: "2027-01-05",
    reviewDate: "2028-01-05",
    limitationsAccepted: true,
    likelihood: "Normal",
    consequence: "Moderate Harm",
  };
  const storePath = `store/${store}/fra-studio-${row.id}-${file}.pdf`;
  const privatePath = `fra-pilot/${row.id}/2-${file}.pdf`;
  const approved = {
    name: "Test",
    by: admin,
    at: "2027-01-06T09:15:00Z",
    signature: "data:image/png;base64,TEST",
    pdfRevision: 1,
    sha256: "a".repeat(64),
    issued: { storePath, rating: "Moderate", sha256: "b".repeat(64) },
  };
  const snapshot = {
    reference: { draftId: row.id, revision: 1, storeId: store, auditId: id, sourceRevision: 3 },
    templateVersion: "fra-visit-2027-v2",
    review,
    capture: row.capture,
    storeBefore: { date: "2026-01-04", path: "previous.pdf" },
  };
  await db.query("update fa_fra_pilot_drafts set revision=1,review=$1 where id=$2", [review, row.id]);
  await db.query(
    "insert into fa_fra_pilot_exports(draft_id,revision,pdf_path,sha256,report_snapshot) values ($1,1,'preview.pdf',$2,$3)",
    [row.id, approved.sha256, snapshot],
  );
  const publish = (actor = admin, payload = approved) =>
    db.query("select public.fa_issue_studio_fra($1,1,$2,$3,$4)", [row.id, actor, file, payload]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("reset role; set role " + role);
    await assert.rejects(publish(), /permission denied/);
  }
  await db.exec("reset role; set role service_role");
  await assert.rejects(publish(inactive), /Active Admin required/);
  await assert.rejects(publish(admin, { ...approved, sha256: "f".repeat(64) }), /approval mismatch/);
  await assert.rejects(publish(), /files unavailable/);
  await db.exec(`reset role;
    insert into storage.objects values('fa-audit-studio','${privatePath}'),('fa-attachments','${storePath}');
    insert into fa_audit_studio_archive values ('${id}');
    set role service_role;`);
  await assert.rejects(publish(), /source unavailable/);
  await db.exec("reset role; delete from fa_audit_studio_archive; set role service_role");
  await db.exec("update fa_stores set fire_risk_assessment_date='2027-01-06'");
  await assert.rejects(publish(), /Newer FRA already recorded/);
  await db.exec(
    "update fa_stores set fire_risk_assessment_date='2026-01-04', fire_risk_assessment_pdf_path='changed.pdf'",
  );
  await assert.rejects(publish(), /Store FRA changed/);
  await db.exec(`reset role;
    update fa_stores set fire_risk_assessment_pdf_path='previous.pdf';
    alter table fa_store_audit_history add constraint simulate_failure check(audit_year < 2027);
    set role service_role;`);
  await assert.rejects(publish(), /simulate_failure/);
  assert.equal(
    (await db.query("select fire_risk_assessment_pdf_path from fa_stores")).rows[0]
      .fire_risk_assessment_pdf_path,
    "previous.pdf",
  );
  assert.equal((await db.query("select * from fa_store_audit_history")).rows.length, 0);
  assert.equal((await db.query("select * from fa_fra_pilot_exports")).rows.length, 1);
  assert.deepEqual(
    (await db.query("select review from fa_fra_pilot_drafts where id=$1", [row.id])).rows[0].review,
    review,
  );
  await db.exec(
    "reset role; alter table fa_store_audit_history drop constraint simulate_failure; set role service_role",
  );
  await publish();
  await assert.rejects(publish(), /draft changed/);
  const signed = (await db.query("select revision,review from fa_fra_pilot_drafts where id=$1", [row.id]))
    .rows[0];
  assert.equal(signed.revision, 2);
  assert.deepEqual(signed.review.signedOff, approved);
  const receipt = (await db.query("select * from fa_fra_pilot_exports where revision=2")).rows[0];
  assert.equal(receipt.report_snapshot.reference.revision, 2);
  assert.equal(receipt.pdf_path, privatePath);
  assert.equal(receipt.sha256, approved.issued.sha256);
  assert.deepEqual(
    (
      await db.query(
        "select fire_risk_assessment_date::text as date,fire_risk_assessment_pdf_path as path,fire_risk_assessment_pct as pct from fa_stores",
      )
    ).rows[0],
    { date: review.assessmentDate, path: storePath, pct: null },
  );
  assert.deepEqual(
    (
      await db.query(
        "select kind,visit_date::text as date,pdf_path from fa_store_audit_history order by visit_date",
      )
    ).rows,
    [
      { kind: "FRA", date: "2026-01-04", pdf_path: "previous.pdf" },
      { kind: "FRA", date: review.assessmentDate, pdf_path: storePath },
    ],
  );
  console.log(
    "PASS · separate approval, authorised actor, verified files, stale dates and reports, archive, rollback, signature, tracker, history and replay",
  );
} finally {
  await db.close();
}
