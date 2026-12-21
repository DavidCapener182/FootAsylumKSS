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
} finally {
  await db.close();
}
