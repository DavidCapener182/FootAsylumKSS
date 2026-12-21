import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(process.cwd(), 'supabase/migrations')
const file = readdirSync(dir).find(name => name.endsWith('_complete_planned_studio_visit.sql'))!
const sql = readFileSync(join(dir, file), 'utf8')
const body = sql.split('$$')[1]

describe('Audit Studio planned visit publication', () => {
  it('retains the authenticated store transaction and exits before touching a replacement booking on retry', () => {
    expect(sql).toContain("security definer set search_path=''")
    expect(sql).toMatch(/revoke all on function public\.fa_publish_studio_audit\([^)]+\) from public,anon,authenticated;/)
    expect(sql).toMatch(/grant execute on function public\.fa_publish_studio_audit\([^)]+\) to authenticated;/)
    expect(sql).not.toMatch(/grant (select|update|delete|all)\b/i)
    expect(body).toContain('auth.uid() is null or auth.uid()<>p_user')
    expect(body).toContain("role in ('admin','ops') and account_status='active'")
    expect(body).toContain('where id=p_store for update')
    expect(body).toContain("a.status<>'completed' or a.store_id<>p_store")
    expect(body).toContain("coalesce(a.document->>'purpose','practice')<>'store'")
    expect(body).toMatch(/return existing;[\s\S]*completed_plan :=/)
  })

  it('never clears the route during year rollover and records only the matched stop, regardless of score', () => {
    expect(body.match(/compliance_audit_2_planned_date=null/g)).toHaveLength(1)
    const match = body.split('if a.parent_id is null and ')[1].split('end if;')[0]
    expect(match).toContain('a.planned_visit_date = s.compliance_audit_2_planned_date')
    expect(match).toContain('a.planned_manager_id is not distinct from s.compliance_audit_2_assigned_manager_user_id')
    expect(match).toContain('a.planned_visit_date <= visit')
    expect(match).toContain('compliance_audit_2_planned_date=null')
    expect(match).toContain('compliance_audit_2_assigned_manager_user_id=null,route_sequence=null where id=p_store')
    expect(match).not.toMatch(/percentage|overall_pct/)
    expect(body).toContain('completed_planned_date,completed_route_sequence')
    expect(body).toContain('case when completed_plan is not null then s.route_sequence end')
  })
})
