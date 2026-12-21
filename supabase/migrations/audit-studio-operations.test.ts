import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(process.cwd(), 'supabase/migrations')
const read = (name: string) => readFileSync(join(dir, name), 'utf8')
const sql = read(readdirSync(dir).find(name => name.endsWith('_audit_studio_operations_access.sql'))!)

describe('Audit Studio Operations access', () => {
  it.each([
    ['fa_publish_studio_audit', '20260920021630_audit_studio_publication_numbering_fix.sql', 'authenticated'],
    ['fa_cancel_studio_audit', '20261107203844_audit_studio_cancel_drafts.sql', 'service_role'],
    ['fa_issue_studio_fra', '20261221213418_issue_studio_fra.sql', 'service_role'],
  ])('changes only the actor role check in %s and preserves its caller', (name, original, caller) => {
    const body = (source: string) => source.split('function public.' + name + '(')[1].split('$$')[1]
    expect(body(sql)).toEqual(body(read(original))
      .replace("role='admin'", "role in ('admin','ops')")
      .replace('Active Admin required', 'Active auditor required'))
    expect(sql).toMatch(new RegExp('grant execute on function public\\.' + name + '\\([^)]*\\) to ' + caller + ';'))
  })

  it('accepts direct uploads only for reserved evidence on an open draft', () => {
    const policy = sql.split('alter policy studio_reserved_upload')[1].split(';')[0]
    expect(policy).toContain("bucket_id = 'fa-audit-studio' and fa_private.can_upload_studio_evidence(name)")
    const helper = sql.split('$$')[1]
    expect(helper).toContain("p.id = (select auth.uid()) and p.account_status = 'active'")
    expect(helper).toContain("p.role in ('admin', 'ops')")
    expect(helper).toContain("e.source_path = object_path and e.status = 'pending' and a.status = 'draft'")
    expect(helper).toContain('not exists (select 1 from public.fa_audit_studio_archive')
    expect(sql).not.toMatch(/grant (select|update|delete|all)\b/i)
  })
})
