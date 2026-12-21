# Audit Studio

Active Admin and Operations users can open Audit Studio under Assurance or from the mobile tab bar. Actions is available under More. It is enabled by default. Set `NEXT_PUBLIC_AUDIT_STUDIO_ENABLED` to `false` to disable it. Drafts and practice audits stay outside live store scores. Confirming **Complete and publish** on a store audit freezes the report and attempts to publish it to the store tracker. A download has no effect on the tracker.

## Workflow

The top of **Drafts** shows the next outstanding visit assigned to your account in Route Planning. Tap **Open visit** to check the store and date or **Continue audit** to resume the matching store draft. If you have more visits, tap **View all**. The **New audit** list shows your bookings first, then other planned visits. Each group starts with today's stops in route order, followed by upcoming visits and any missed dates. Past bookings default to today's date. Confirm the actual visit date before you start. Opening a plan alone does not create a draft or change the booking.

**Complete and publish** finishes the matching planned stop when the report reaches the store tracker. Go back to Audit Studio to see the next outstanding stop on your run at the top of **Drafts**. After the last stop, your next scheduled visit comes first. A score below 75% still requires a separate revisit.

For another store, choose **New audit** and pick an area or search for a store by name, area, code or postcode. Active stores are grouped by their internal region, just like the Stores directory. Names are alphabetical within each group. Unassigned stores come last. Select **Store audit** or **Practice**, then confirm the auditor, local visit date and address. If a draft already exists for that store and type, the start screen also offers to resume it. The library separates drafts from completed reports. Search accepts a combination of store, auditor and date terms.

Follow **Visit details**, **Assessment terms**, **Store manager Q&A** and **Staff interviews** before starting the store checks. On a phone, the header and the navigation stay in place as the questions scroll. Tap **Sections** to search by everyday words, check number or manager topic. Larger screens show the section list beside the questions. This browser remembers the last section. Filters keep the current questions in view while you add findings, actions, owners and due dates.

Enter the manager’s name at the start of step 3. A typed reply gives context. An explicit **Yes** or **No** marks only the check named beside that question. The two local risk prompts are assessed together by the manager interview for 05.02. Its original report wording and number are preserved and its source is labelled.

Interview up to two colleagues separately. Each gets the same two fire questions and two randomly chosen extra questions. The saved extra topics are distinct between colleagues and stable after reopening. Older recorded answers remain accessible. The relevant manager reply appears above the colleague’s answer. A marked staff answer fills its own check, including an extra such as first aid on 13.02. An incorrect staff answer forces **No** even when the manager or another colleague answered correctly. Keep an independent finding about the store in place. A draft retains original auditor responses separately from the calculated answers so removing an interview does not leave a stale Yes.

Version 3 has 17 report sections and 18 visit steps. Staff interviews have their own step without changing check numbers. The 57 scored checks carry 112 raw points, normalised to a percentage. Progress starts at 0 of 55 checks. Assessing 05.02 or 06.03 brings that check into the progress count. Unasked topics earn no credit. Earlier reports retain their template and scoring versions.

Yes earns the check’s weight before any staff deduction. A failed store check earns zero. An interview gap can show No with some points remaining under the grading rules below. N/A excludes the weight. Under 80% fails. At least 80% with a core section under 70% passes with recommendations. Confirmed required escape-route obstruction or an eligible immediate serious danger overrides the percentage. Unverified life safety evidence produces Pending unless failure is already determined.

**Review** separates required details from optional recommendations and links to the checks, interview prompts, manager fields and signatures that need attention. **Fix next** opens the first outstanding requirement. Step 18 (report section 17) lists the follow-up actions and captures signatures. Completion requires all mandatory details and a synchronised draft. The confirmation names the destination before a store audit can affect the tracker.

## Visit guide

Open **Visit guide** beside the search box or from the save status inside a visit. The nine chapters have written steps that remain available in prepared visits. Online, auditors can play one chapter, play the full sequence or download the illustrated PDF. Recordings use a fictional practice store, example evidence and DEMO signatures. No publication occurs in the demonstration.

The same account and role checks as other Studio requests protect `/api/audit-studio/guide/<filename>`. Only the named training assets in `docs/admin-guides/audit-studio` are served. Requests support single byte ranges for mobile playback. Do not include real audits, user information or private source documents in the training files. Keep each chapter below the limit tested in `guide-media.test.ts`. Update `visit-chapters.ts` with the steps and durations when refreshing a recording.

## Persistence and evidence

User-scoped IndexedDB retains the draft, template and files on the device. While online, open the save status in the editor toolbar and check **Prepared for offline** before leaving the connection. The shared cache holds the generic offline page and static app code, including the PDF viewer. Audit API responses, reports, reference documents and evidence stay out of that cache. Reconnect to start or complete an audit or fetch an uncached document.

Synchronisation uses revision checks, explicit conflict resolution, stable operation IDs and resumable uploads. A browser that supports Web Locks allows one editable tab per draft. Other tabs follow device saves and pick up the saved copy before editing becomes available. The library identifies device-only changes. Reopening the draft and reconnecting allows pending changes to sync.

Each question accepts up to ten photos or supporting PDFs, with an overall 300-file limit and 25 MB per file. Evidence remains stored after completion. The private bucket restricts direct reads to active Admins. Both roles can upload to a pending evidence reservation on an open draft. Operations users view evidence through the authenticated Studio API. The database migration ending in `_audit_studio_operations_access.sql` enables uploads, cancellation, publication and FRA sign-off for Operations.

Completed audits and PDFs are frozen; corrections create linked revisions. PDFs include flagged findings from page two, the full introduction, manager Q&A, structured staff interviews, question photos, supporting PDFs and signatures. Interview summaries link to their full question rather than duplicating the full interview in every section. Downloads return the saved report.

## Reference documents

The client update Word/PDF files are excluded from the public repository. The authenticated reference endpoint loads content-addressed files from the private evidence bucket and checks their SHA-256 hashes. Generic branding, introduction and the reviewed question contract are bundled. The local Word parity test runs when the private Word file is available; CI always checks the public question contract.

## Verification and remaining release limits

Focused tests cover scoring, interviews, evidence limits, access gates, offline file persistence, synchronisation and 120-photo PDF generation. Run `npx playwright test e2e/audit-studio.spec.ts` for desktop and mobile browser coverage. The tests use the real offline editor with simulated API data and local PDF modules, without writing to a live store. Physical iPhone Safari and Android camera/gallery, airplane mode, browser restart, expired sessions and authenticated deployment checks remain release checks.

## Store publication and annual history

Audits persist in `fa_audit_studio_audits`; structured manager, interview and previous-action reviews are stored in its validated document. The previous-action picker loads store-linked H&S actions and actions from its latest confirmed FRA. Only the selected reviews affect 16.03. A failed review yields No; unanswered reviews stay pending. Archived reports without linked actions still need manual review.

When completing a store audit, the server verifies the frozen PDF hash, copies the PDF into private store storage, then calls the authenticated atomic publication function. That function requires `auth.uid()` to match the active Admin or Operations user publishing the visit. It locks the store, rejects older visits, and makes retries idempotent. If publication fails, the completed report stays available. Use **Retry saving to store** on the completed audit. Practice audits cannot be published. Findings become store actions. Prior actions remain open until explicitly closed.

The store draft records the original booking date and assigned manager separately from the editable visit details. Publication checks both against the locked store row and records the completed date and route position in `fa_audit_studio_publications` before committing. Only that stop leaves the plan. Future bookings, reassigned visits, rescheduled dates, linked revisions, practice audits and unsuccessful publications leave the plan intact. FRA sign-off is independent.

`fa_audit_studio_publications` records store assignment and `fa_store_audit_history` retains prior report references, dates and scores. Both have RLS and no direct client table access. Existing SharePoint documents stay in SharePoint. The migration does not import their bytes. The authenticated Studio endpoint resolves history URLs.

Audit numbering uses the visit's calendar year and restarts at 1 when the first new-year audit is published. Until that happens, prior H&S slots remain current. FRA fields are preserved independently. The existing tracker supports three numbered visits per year; linked corrections retain their visit number. Previous PDFs remain available in history. Legacy PDF replacement preserves history-linked files.

Verification includes browser loading of Dundee H&S/FRA actions and persisted follow-up review, plus rolled-back database checks for publication, retry, annual reset, retained FRA, actor mismatch and practice rejection. No presentation audits were published as store visits. Create FRA draft remains future work.


### Graded staff interviews

Current drafts use `graded-v2` with optional sampling of up to two colleagues. Each colleague can deduct 0.25 points for a minor omission, 0.5 for an incorrect answer, or the full question weight for an unsafe demonstration. Use the highest severity across that colleague’s prompts for the same question. Add colleagues and cap at the question weight. Failed or unverified store arrangements earn zero. A gap requires severity, explanation, a follow-up action, owner and date. A stopped demonstration must link to a gap. Assess mixed store and staff checks separately. Linked sampled-risk evidence does not deduct again under 05.02. **Not asked this visit** retains the saved answer while excluding it from this visit. The same fractional calculation drives the editor, saved result and PDF. Partial results remain indexed as findings.
