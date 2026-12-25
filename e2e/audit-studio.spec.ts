import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { randomUUID } from "node:crypto";
import { emptyDocument, emptyResponse, TEMPLATE } from "../lib/audit-studio/template";
import { visitSteps } from "../lib/audit-studio/workspace";
import { scoreAudit } from "../lib/audit-studio/scoring";
import { withCurrentInterviewScoring } from "../lib/audit-studio/staff-interviews";
import { validateDocument } from "../lib/audit-studio/validation";
import type { AuditRecord, StudioBootstrap } from "../lib/audit-studio/types";

// Use the real, non-personalised offline shell with test-only responses. Never
// create, cancel, upload evidence to, or complete an audit on a live account.
test.use({ serviceWorkers: "block" });

async function setup(page: Page, filled = false, plan?: "upcoming" | "draft" | "team" | "run") {
  const user = { id: randomUUID(), name: "Sample Auditor" };
  const store = {
    id: randomUUID(),
    store_code: "TEST01",
    store_name: "Sample Store",
    address: "1 Market Street, AA1 1AA",
  };
  const doc = withCurrentInterviewScoring(
    emptyDocument({
      storeName: store.store_name,
      storeCode: store.store_code,
      address: store.address,
      auditor: user.name,
      visitDate: "2026-01-15",
    }),
  );
  doc.purpose = "practice";
  if (filled) {
    for (const section of TEMPLATE.sections)
      for (const question of section.checks)
        doc.responses[question.id] = { ...emptyResponse(), answer: "yes" };
  }
  const audit: AuditRecord = {
    id: randomUUID(),
    store_id: store.id,
    created_by: user.id,
    template_version: TEMPLATE.version,
    status: "draft",
    revision: 1,
    document: doc,
    result: scoreAudit(TEMPLATE, doc),
    created_at: "2026-01-15T10:00:00Z",
    updated_at: "2026-01-15T10:00:00Z",
    completed_at: null,
    parent_id: null,
    pdf_path: null,
    pdf_sha256: null,
    report_error: null,
  };
  const initial: StudioBootstrap = { user, stores: [store], audits: [audit], template: TEMPLATE };
  if (plan) {
    initial.stores.push(
      { ...store, id: randomUUID(), store_name: "York", store_code: "TEST02", region: "A2" },
      { ...store, id: randomUUID(), store_name: "Glasgow", store_code: "TEST03", region: "A1" },
      { ...store, id: randomUUID(), store_name: "Aberdeen", store_code: "TEST04", region: "A1" },
    );
    initial.stores[0] = { ...store, plannedDate: "2099-03-11", assignedToYou: plan !== "team", region: "A2" };
    // A colleague's visit is earlier and must never displace the signed-in auditor's.
    initial.stores[1].plannedDate = "2099-01-05";
    if (plan === "upcoming" || plan === "run") {
      initial.stores.push({
        ...store,
        id: randomUUID(),
        store_name: "Newcastle",
        store_code: "TEST05",
        region: "A2",
        plannedDate: "2099-03-12",
        assignedToYou: true,
      });
    }
    if (plan === "run") {
      doc.purpose = "store";
      doc.site.visitDate = "2099-03-11";
      audit.planned_visit_date = doc.site.visitDate;
      audit.planned_manager_id = user.id;
      for (const [i, routeSequence] of [[0, 1], [2, 2], [3, 3]]) {
        Object.assign(initial.stores[i], { plannedDate: doc.site.visitDate, assignedToYou: true, routeSequence });
      }
    }
    if (plan === "draft") {
      doc.purpose = "store";
      doc.site.visitDate = "2099-03-11";
      initial.audits.unshift({
        ...audit,
        id: randomUUID(),
        store_id: initial.stores[1].id,
        updated_at: "2026-01-16T10:00:00Z",
        document: { ...doc, site: { ...doc.site, storeName: "York" } },
      });
    }
  }
  // The signed-out test shell cannot fetch the two native browser modules via
  // middleware. Use the exact checked-in viewer and worker, with the real PDF.
  for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
    await page.route(`**/pdfjs/${file}`, route =>
      route.fulfill({ path: `public/pdfjs/${file}`, contentType: "text/javascript" }),
    );
  }
  await page.context().route("**/api/audit-studio/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/bootstrap")) return route.fulfill({ json: initial });
    if (path.endsWith("/previous-actions"))
      return route.fulfill({
        json: [
          {
            id: "entry01",
            kind: "FRA",
            title: "Renew the exit sign",
            detail: "Check replacement over the rear door.",
            date: "2025-11-12",
            status: "Open",
          },
          {
            id: "entry02",
            kind: "H&S",
            title: "Update the staff list",
            detail: "Confirm the latest contacts.",
            date: "2025-12-07",
            status: "Open",
          },
        ],
      });
    if (path.endsWith(`/audits/${audit.id}/next-store`) && req.method() === "POST" && plan === "run") {
      const next = initial.stores[2];
      if (req.postDataJSON().storeId !== next.id || audit.status !== "completed")
        return route.fulfill({ status: 409, json: { error: "Unexpected stop." } });
      const document = emptyDocument({
        storeName: next.store_name, storeCode: next.store_code, address: next.address!,
        visitDate: next.plannedDate!, auditor: user.name,
      });
      document.purpose = "store";
      const draft: AuditRecord = {
        ...audit, id: randomUUID(), store_id: next.id, document, status: "draft",
        revision: 0, result: scoreAudit(TEMPLATE, document),
      };
      initial.audits.unshift(draft);
      return route.fulfill({ json: {
        stores: initial.stores, visit: { audit: draft, template: TEMPLATE, evidence: [] },
      } });
    }
    if (path.endsWith("/audits") && req.method() === "POST") {
      const input = req.postDataJSON();
      const document = {
        ...doc,
        purpose: input.purpose,
        site: { ...doc.site, auditor: input.auditor, visitDate: input.visitDate, address: input.address },
      };
      const draft = { ...audit, id: input.id, document };
      initial.audits.unshift(draft);
      return route.fulfill({ json: { audit: draft, template: TEMPLATE, evidence: [] } });
    }
    if (path.endsWith("/evidence") && req.method() === "POST")
      return route.fulfill({ json: { status: "ready", id: req.postDataJSON().id, audit_id: audit.id } });
    if (
      path.endsWith("/complete") &&
      req.method() === "POST" &&
      (audit.document.purpose === "practice" || plan === "run") &&
      audit.document.signOff.auditorSignature
    ) {
      audit.status = "completed";
      if (plan === "run") {
        initial.stores[0] = store;
        const publication = {
          audit_year: 2099,
          audit_number: 1,
          completed_planned_date: audit.planned_visit_date,
          published_at: new Date().toISOString(),
          pdf_path: "test.pdf",
        };
        return route.fulfill({ json: { audit, template: TEMPLATE, evidence: [], publication } });
      }
      return route.fulfill({ json: { audit, template: TEMPLATE, evidence: [] } });
    }
    if (path.endsWith("/report") && audit.status === "completed") {
      const pdf = await PDFDocument.create();
      for (let index = 1; index <= 10; index++) pdf.addPage().drawText(`Sample page ${index}`);
      return route.fulfill({ contentType: "application/pdf", body: Buffer.from(await pdf.save()) });
    }
    if (path.endsWith(`/audits/${audit.id}`)) {
      if (req.method() === "PUT") {
        const changes = req.postDataJSON();
        if (changes.revision !== audit.revision)
          return route.fulfill({ status: 409, json: { error: "Changed elsewhere." } });
        audit.document = validateDocument(changes.document, TEMPLATE);
        audit.result = scoreAudit(TEMPLATE, audit.document);
        audit.revision++;
      }
      return route.fulfill({ json: { audit, template: TEMPLATE, evidence: [] } });
    }
    return route.fulfill({ status: 400, json: { error: "Unexpected test request." } });
  });
  await page.goto("/offline?studio=1");
  await expect(page.getByRole("button", { name: /Continue audit/ })).toBeVisible();
  return audit;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const title = (page: Page) => page.locator("#studio-page-title");

async function openDraft(page: Page) {
  await page.getByRole("button", { name: /Continue audit/ }).click();
  await expect(title(page)).toBeVisible();
}

async function sections(page: Page) {
  const toggle = button(page, "Sections");
  if (await toggle.isVisible()) await toggle.click();
  return page.getByRole("navigation", { name: "Audit sections" });
}

test("the library switches with the keyboard and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  const tabs = page.getByRole("group", { name: "Audit status" });
  const drafts = tabs.getByRole("button", { name: /^Drafts/ });
  const completed = tabs.getByRole("button", { name: /^Completed/ });
  await expect(drafts).toHaveAttribute("aria-pressed", "true");
  await completed.press("Enter");
  await expect(completed).toHaveAttribute("aria-pressed", "true");
  await expect(drafts).toHaveAttribute("aria-pressed", "false");
  await expect(tabs).toHaveAttribute("data-tab", "completed");
  await drafts.click();
  await expect(drafts).toHaveAttribute("aria-pressed", "true");
  expect(await tabs.evaluate(el => getComputedStyle(el, "::before").transitionDuration)).toBe("0s");
  await expect(page.getByRole("button", { name: /Continue audit/ })).toBeVisible();
});

test("every section fits the viewport and has the right checks and reachable navigation", async ({
  page,
}) => {
  await setup(page);
  await openDraft(page);
  const footer = page.getByRole("navigation", { name: "Audit page navigation" });
  for (const [step, section] of visitSteps(TEMPLATE).entries()) {
    await expect(title(page)).toHaveCount(1);
    await expect(page.locator(".studio-heading .studio-kicker")).toHaveText(
      `Step ${String(step + 1).padStart(2, "0")} / 18`,
    );
    expect(await page.locator(".studio-check").evaluateAll(cards => cards.map(node => node.id))).toEqual(
      section.checks.map(q => `audit-question-${q.id}`),
    );
    expect(
      await page.locator("#audit-section-content").evaluate(el => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await expect(footer).toBeInViewport({ ratio: 0.99 });
    await footer.getByRole("button", { name: section.page === 17 ? "Review" : "Next", exact: true }).click();
  }
  await expect(title(page)).toHaveText("Review audit");
  await button(page, "Fix next").click();
  await expect(page.locator('[id="audit-question-04.01"]')).toBeFocused();
});

test("a filtered failure stays available for evidence and actions, then survives a reload", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const index = await sections(page);
  await index.getByRole("textbox").fill("15.01");
  await index.getByRole("button", { name: /15\.01/ }).click();
  await page.getByLabel("Show checks").selectOption("unanswered");
  const check = page.locator('[id="audit-question-15.01"]');
  await check.getByRole("button", { name: "No", exact: true }).click();
  await check.getByLabel("Finding (required)").fill("Exit partially blocked.");
  await check.getByLabel("Action required").fill("Move the carton.");
  await check.getByLabel("Action owner").fill("Manager");
  await check.getByLabel("Due date").fill("2026-01-16");
  await expect(check.getByLabel("Take a photo")).toHaveAttribute("capture", "environment");
  await expect(check.getByText(/Urgent finding/)).toBeVisible();
  await expect(check.getByText(/automatic fail/)).toHaveCount(0);
  await check.getByLabel(/Evidence unavailable/).check();
  await expect(check.getByText(/Urgent finding/)).toHaveCount(0);
  await expect.poll(() => audit.document.responses["15.01"]?.action.owner).toBe("Manager");
  await expect(page.getByRole("button", { name: /save status, Saved online/ })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("studio")).toBe(true);
  await page.reload();
  await expect(title(page)).toHaveText("Fire safety");
  await expect(check.getByLabel("Finding (required)")).toHaveValue("Exit partially blocked.");
  await expect(check.getByLabel(/Evidence unavailable/)).toBeChecked();
  await expect(check.getByLabel("Due date")).toHaveValue("2026-01-16");
});

test("review takes the auditor to missing fields, including closed manager groups and sign-off", async ({
  page,
}) => {
  await setup(page, true);
  await openDraft(page);
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await page.getByText("Optional details", { exact: true }).click();
  await page.getByText("Store manager Q&A", { exact: true }).last().click();
  await button(page, "Record the number of fire exits.").click();
  const exits = page.getByLabel("How many fire exits serve the store?", { exact: true });
  await expect(exits).toBeFocused();
  await exits.fill("2");
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await button(page, "Fix next").click();
  await expect(page.locator("#auditor-signature")).toBeFocused();
  await expect(page.getByLabel("Auditor signature drawing area")).toBeInViewport();
});

test("a practical interview gap opens at its missing severity and can be excluded without deleting it", async ({
  page,
}) => {
  const audit = await setup(page, true);
  await openDraft(page);
  const index = await sections(page);
  await index.getByRole("button", { name: /Staff interviews/ }).click();
  await button(page, "Add colleague").click();
  await page.getByLabel("Colleague name or initials").fill("JD");
  await page.getByLabel("Role", { exact: true }).fill("Assistant");
  await page.getByRole("button", { name: /Assembly point/ }).click();
  await button(page, "Use practical checklist").click();
  await button(page, "Missed").first().click();
  await button(page, "All questions").click();
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: /choose what went wrong/i }).click();
  await expect(page.getByRole("button", { name: /Missed a detail/ })).toBeFocused();
  await page.getByRole("button", { name: /Missed a detail/ }).click();
  await page.getByLabel("What did they miss? (required)").fill("Landmark omitted.");
  await button(page, "Not asked this visit").click();
  await expect(button(page, "Include saved answer")).toBeVisible();
  await expect.poll(() => audit.document.staffInterviews?.[0].answers.assembly?.askedThisVisit).toBe(false);
  expect(audit.document.staffInterviews?.[0].answers.assembly.outcome).toBe("Landmark omitted.");
});
test("a late phone status bar leaves Store visits and New audit clear of the menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Only phones use the fixed workspace menu");
  await page.setViewportSize({ width: 440, height: 956 });
  await setup(page);

  // The offline test shell has no signed-in menu. Recreate its fixed footprint
  // and leave the initial measurement unchanged while the safe area grows.
  await page.locator(".studio-library").evaluate(library => {
    const header = document.createElement("header");
    header.className = "workspace-header fixed inset-x-0 top-0 z-30 border-b";
    header.appendChild(document.createElement("div")).style.height = "68px";
    const main = document.createElement("main");
    main.className = "workspace-main";
    library.before(header, main);
    main.append(library);
    const root = document.documentElement.style;
    root.setProperty("--measured-mobile-header-height", `${header.offsetHeight}px`);
    root.setProperty("--mobile-safe-top", "62px");
  });

  const menu = page.locator(".workspace-header");
  const menuBottom = await menu.evaluate(el => el.getBoundingClientRect().bottom);
  expect(menuBottom).toBe(143);
  for (const control of [page.getByRole("heading", { name: "Store visits" }), button(page, "New audit")]) {
    expect(await control.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(menuBottom);
  }
  await button(page, "New audit").click();
  await expect(page.getByLabel("Choose a store")).toBeVisible();
});

test("starting a practice visit fills the address, warns about duplicates and keeps publication separate", async ({
  page,
}) => {
  await setup(page);
  await button(page, "New audit").click();
  await page.getByLabel("Choose a store").fill("AA1");
  await page.getByRole("button", { name: /Sample Store.*AA1/ }).click();
  await expect(page.getByText(/saves the score, actions and PDF to the store tracker/)).toBeVisible();
  await expect(page.getByText(/fire risk assessment draft will be ready for review/)).toBeVisible();
  await button(page, "Practice").click();
  await expect(page.getByText(/fire risk assessment draft will be ready for review/)).toHaveCount(0);
  await expect(page.getByText(/leave the store tracker unchanged/)).toBeVisible();
  await expect(button(page, "Resume existing draft")).toBeVisible();
  await expect(page.getByLabel("Store address")).toHaveValue("1 Market Street, AA1 1AA");
  await page.getByLabel("Auditor name").fill("Practice Auditor");
  await button(page, "Start practice").click();
  await expect(title(page)).toHaveText("Visit details");
  await expect(page.getByLabel("Auditor", { exact: true })).toHaveValue("Practice Auditor");
  await expect(page.locator(".studio-identity")).toContainText("Practice");
});

test("planned stores appear once before the area groups, with the right editable date and address", async ({
  page,
}) => {
  await setup(page, false, "upcoming");
  await page.getByRole("button", { name: /Sample Store.*Open visit/ }).click();
  await expect(page.getByLabel("Visit date")).toHaveValue("2099-03-11");
  await expect(page.getByLabel("Store address")).toHaveValue("1 Market Street, AA1 1AA");
  await expect(button(page, "Resume existing draft")).toHaveCount(0);
  await page.getByLabel("Visit date").fill("2099-03-12");
  await button(page, "Change").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { level: 3 })).toHaveText([
    /Your planned visits/,
    /Other planned visits/,
    /North & Scotland/,
  ]);
  await expect(dialog.getByRole("region").getByRole("button")).toHaveText([
    /Sample Store/,
    /Newcastle/,
    /York/,
    /Aberdeen/,
    /Glasgow/,
  ]);
  await page.getByLabel("Filter stores by area").selectOption("A1");
  await expect(dialog.getByRole("heading", { level: 3 })).toHaveCount(1);
  await page.getByLabel("Choose a store").fill("TEST03");
  await dialog.getByRole("button", { name: /Glasgow/ }).click();
  await expect(page.getByLabel("Visit date")).not.toHaveValue(/2099/);
});

test("View all opens personal plans first and keeps the team's bookings searchable", async ({ page }) => {
  await setup(page, false, "upcoming");
  await page.getByRole("button", { name: /Your planned visits \(2\).*View all/ }).click();
  const dialog = page.getByRole("dialog");
  const personal = dialog.getByRole("region", { name: "Your planned visits" });
  await expect(personal.getByRole("button")).toHaveText([/Sample Store/, /Newcastle/]);
  await page.getByLabel("Choose a store").fill("York TEST02");
  await expect(personal).toHaveCount(0);
  await dialog.getByRole("button", { name: /York/ }).click();
  await expect(dialog.getByText(/Team visit.*5 Jan 2099/)).toBeVisible();
});

test("a team booking is available without becoming someone else's next visit", async ({ page }) => {
  await setup(page, false, "team");
  await expect(page.getByRole("button", { name: /Open visit/ })).toHaveCount(0);
  await button(page, "New audit").click();
  await expect(page.getByRole("region", { name: "Your planned visits" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Other planned visits" }).getByRole("button"))
    .toHaveText([/York/, /Sample Store/]);
});

test("the matching planned store draft takes priority over a more recent edit", async ({ page }) => {
  await setup(page, false, "draft");
  await expect(page.getByRole("button", { name: /Open visit/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Continue audit/ })).toHaveAccessibleName(
    /Planned visit.*Sample Store/,
  );
  await openDraft(page);
  await expect(page.locator(".studio-identity")).toContainText("Sample Store");
});

test("device edits survive leaving offline and sync on reconnect without allowing a second writer", async ({
  page,
  context,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText(/open in another tab/)).toBeVisible();
  await expect(second.getByLabel("Auditor", { exact: true })).toBeDisabled();
  await second.close();
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: /save status, offline/ })).toBeVisible();
  await page.getByLabel("Previous report (optional)").fill("Saved without signal");
  await button(page, "Back to Audit Studio").click();
  await expect(button(page, "New audit")).toBeDisabled();
  await expect(page.getByText("Changes on this device", { exact: false })).toBeVisible();
  await openDraft(page);
  await expect(page.getByLabel("Previous report (optional)")).toHaveValue("Saved without signal");
  expect(audit.document.site.previousReport).toBe("");
  await context.setOffline(false);
  await expect.poll(() => audit.document.site.previousReport).toBe("Saved without signal");
});

test("evidence shows partial failure and waits for the draft to save after retry", async ({ page, context }) => {
  const audit = await setup(page);
  await openDraft(page);
  const uploaded: string[] = [];
  let releasePhoto!: () => void, releaseDraft!: () => void;
  const pausePhoto = new Promise<void>(resolve => { releasePhoto = resolve; });
  const pauseDraft = new Promise<void>(resolve => { releaseDraft = resolve; });
  await page.route(`**/audits/${audit.id}/evidence`, async route => {
    const name = route.request().postDataJSON().name;
    uploaded.push(name);
    if (name === "second.png" && uploaded.filter(n => n === name).length === 1) {
      await pausePhoto;
      return route.fulfill({ status: 503, json: { error: "Photo interrupted" } });
    }
    await route.fallback();
  });
  await page.route(`**/audits/${audit.id}`, async route => {
    if (route.request().method() === "PUT") await pauseDraft;
    await route.fallback();
  });
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: /save status, offline/ })).toBeVisible();
  const buffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII=",
    "base64",
  );
  await page.getByLabel("Choose photos or PDF files").setInputFiles(
    ["first.png", "second.png"].map(name => ({ name, mimeType: "image/png", buffer })),
  );
  const status = (name: string) => page.locator(".studio-photo").filter({ has: button(page, "View " + name) }).locator(".studio-file-state");
  const saved = page.getByRole("button", { name: /save status, Saved online/ });
  try {
    await expect(status("first.png")).toContainText("On device");
    await expect(status("second.png")).toContainText("On device");
    await context.setOffline(false);
    await expect(status("first.png")).toContainText("Saved online");
    await expect(status("second.png")).toContainText("Uploading");
    await expect(page.getByRole("button", { name: /save status, 1 of 2 attachments/ })).toContainText("1/2 files");
    releasePhoto();
    await expect(status("second.png")).toContainText("Retry needed");
    await expect(status("first.png")).toContainText("Saved online");
    await expect(saved).toHaveCount(0);
    await button(page, "Retry sync for second.png").click();
    await expect(status("second.png")).toContainText("Saved online");
    await expect(page.getByRole("button", { name: /save status, .*Saving draft/ })).toContainText("Saving draft");
    await expect(saved).toHaveCount(0);
    expect(audit.document.evidence).toHaveLength(0);
    releaseDraft();
    await expect(saved).toBeVisible();
    expect(audit.document.evidence).toHaveLength(2);
    expect(uploaded.sort()).toEqual(["first.png", "second.png", "second.png"]);
  } finally {
    releasePhoto();
    releaseDraft();
    await context.setOffline(false);
  }
});

test("a failed draft save keeps the confirmed attachment online and retries only the draft", async ({ page }) => {
  const audit = await setup(page);
  await openDraft(page);
  let uploads = 0, saves = 0;
  await page.route(`**/audits/${audit.id}/evidence`, async route => {
    uploads++;
    await route.fallback();
  });
  await page.route(`**/audits/${audit.id}`, async route => {
    if (route.request().method() === "PUT" && ++saves === 1)
      return route.fulfill({ status: 503, json: { error: "Draft save interrupted" } });
    await route.fallback();
  });
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await page.getByLabel("Choose photos or PDF files").setInputFiles({
    name: "policy.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()),
  });
  const saved = page.getByRole("button", { name: /save status, Saved online/ });
  const editor = page.getByRole("region", { name: "Audit questions" });
  await expect(editor.getByRole("alert")).toContainText("Draft save interrupted");
  await expect(page.getByRole("button", { name: /save status, Needs attention/ })).toContainText("Check save");
  await expect(page.locator(".studio-file-state")).toContainText("Saved online");
  await expect(saved).toHaveCount(0);
  expect(audit.document.evidence).toHaveLength(0);
  await button(page, "Retry sync").click();
  await expect(saved).toBeVisible();
  expect(audit.document.evidence).toHaveLength(1);
  expect(uploads).toBe(1);
  expect(saves).toBe(2);
});

test("an evidence photo and caption survive reload until removal is confirmed", async ({ page }) => {
  const audit = await setup(page);
  await openDraft(page);
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII=",
    "base64",
  );
  await page
    .getByLabel("Choose photos or PDF files")
    .setInputFiles({ name: "test.png", mimeType: "image/png", buffer: image });
  await page.getByText("Caption & location").click();
  await page.getByLabel("Caption", { exact: true }).fill("Sample evidence");
  await expect.poll(() => audit.document.evidence[0]?.caption).toBe("Sample evidence");
  await expect(page.getByRole("button", { name: /save status, Saved online/ })).toBeVisible();
  await page.reload();
  await button(page, "View Sample evidence").click();
  await expect(button(page, "Enlarge photo")).toBeVisible();
  await button(page, "Back to audit").click();
  await button(page, "Remove Sample evidence").click();
  await button(page, "Keep file").click();
  await expect(button(page, "View Sample evidence")).toBeVisible();
  await button(page, "Remove Sample evidence").click();
  await button(page, "Remove").click();
  await expect.poll(() => audit.document.evidence.length).toBe(0);
});

async function drawSignature(page: Page) {
  const pad = page.getByLabel("Auditor signature drawing area");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw Error("Missing signature area");
  // A synthetic line exercises pointer capture on an isolated test record.
  await page.mouse.move(box.x + 12, box.y + 25);
  await page.mouse.down();
  await page.mouse.move(box.x + 75, box.y + 32, { steps: 8 });
  await page.mouse.up();
}

async function publishFirstStop(page: Page) {
  await setup(page, true, "run");
  await expect(page.getByRole("button", { name: /Your planned visits \(4\)/ })).toBeVisible();
  await openDraft(page);
  await drawSignature(page);
  await page.getByRole("navigation", { name: "Audit page navigation" }).getByRole("button", { name: "Review" }).click();
  await button(page, "Finish").click();
  await button(page, "Complete and publish").click();
  await expect(page.getByRole("dialog", { name: "Audit report" })
    .getByRole("button", { name: /Next store.*Glasgow/ })).toBeInViewport({ ratio: 1 });
}

test("next store opens Visit details directly from the finished PDF without copying the last audit", async ({ page }) => {
  await publishFirstStop(page);
  const previous = page.url();
  await page.getByRole("button", { name: /Next store.*Glasgow/ }).click();
  await expect(title(page)).toHaveText("Visit details");
  await expect(page.getByLabel("Store name")).toHaveValue("Glasgow");
  await expect(page.getByLabel("Store code")).toHaveValue("TEST03");
  await expect(page.getByLabel("Auditor", { exact: true })).toHaveValue("Sample Auditor");
  await expect(page.getByLabel("Visit date")).toHaveValue("2099-03-11");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(previous);
  await expect(page.locator(".studio-identity")).toContainText(/0\/\d+ checks/);
  await expect(page.getByRole("button", { name: /Next store/ })).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(page.getByRole("button", { name: /save status, offline/ })).toBeVisible();
  await button(page, "Back to Audit Studio").click();
  await expect(page.getByRole("button", { name: /Glasgow.*Continue audit/ })).toBeVisible();
  await openDraft(page);
  await expect(page.getByLabel("Store name")).toHaveValue("Glasgow");
});

test("next store leaves the saved report open if the run changed during review", async ({ page }) => {
  await publishFirstStop(page);
  await page.route("**/audits/*/next-store", route => route.fulfill({ json: { stores: [], visit: null } }));
  const previous = page.url();
  await button(page, "Back to audit").click();
  await page.getByRole("button", { name: /Next store.*Glasgow/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your route has changed" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Next store/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Completed report" })).toBeVisible();
  await expect(page).toHaveURL(previous);
});

test("publishing a stop returns to the next store on the auditor's run and keeps the list in order", async ({ page }) => {
  await publishFirstStop(page);
  await button(page, "Back to audit").click();
  await expect(page.getByText(/Planned visit complete.*11 Mar 2099/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Next store.*Glasgow/ })).toBeVisible();
  await button(page, "Back to Audit Studio").click();
  await expect(page.getByRole("button", { name: /Drafts 0/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Next on your run.*Glasgow.*Open visit/ })).toBeVisible();
  await expect(page.getByText("No drafts yet")).toHaveCount(0);
  await page.getByRole("button", { name: /Your planned visits \(3\)/ }).click();
  await expect(page.getByRole("region", { name: "Your planned visits" }).getByRole("button"))
    .toHaveText([/Glasgow/, /Aberdeen/, /Newcastle/]);
  await expect(page.getByRole("region", { name: "Other planned visits" }).getByRole("button"))
    .toHaveText([/York/]);
  await page.reload();
  await expect(page.getByRole("button", { name: /Glasgow.*Open visit/ })).toBeVisible();
});

test("sign-off supports undo, explicit confirmation, paged PDF and completed read-only review", async ({
  page,
}) => {
  const audit = await setup(page, true);
  await openDraft(page);
  await drawSignature(page);
  await button(page, "Clear Auditor signature").click();
  await button(page, "Undo last change to Auditor signature").click();
  await expect(page.getByText("Signed", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Audit page navigation" })
    .getByRole("button", { name: "Review" })
    .click();
  await button(page, "Finish").click();
  await button(page, "Keep editing").click();
  expect(audit.status).toBe("draft");
  await button(page, "Finish").click();
  await button(page, "Complete practice").click();
  const viewer = page.getByRole("dialog", { name: "Audit report" });
  await expect(viewer.getByRole("button", { name: /Next store/ })).toHaveCount(0);
  await expect(viewer.getByRole("link", { name: "Download PDF" })).toBeVisible();
  const number = viewer.getByLabel("PDF page number");
  await expect(number).toBeEnabled();
  await number.fill("10");
  await number.press("Enter");
  await expect(viewer.locator("[data-viewing-document]")).toHaveAttribute(
    "data-viewing-document",
    /page 10 of 10/,
  );
  await button(page, "Enlarge page").click();
  await button(page, "Fit page to width").click();
  await button(page, "Back to audit").click();
  await expect(page.getByRole("heading", { name: "Completed report" })).toBeVisible();
  await button(page, "Back to Audit Studio").click();
  await expect(page.getByRole("button", { name: /Completed 1/ })).toHaveAttribute("aria-pressed", "true");
});
test("a conflicting online revision shows the changed fields and requires a deliberate choice", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  audit.revision++;
  audit.document.site.auditor = "Online reviewer";
  audit.document.previousActionReviews = [
    {
      id: "item",
      kind: "FRA",
      title: "Check the sign",
      detail: "",
      date: "2026-01-01",
      status: "Open",
      note: "Photo confirmed",
      outcome: "improved",
    },
  ];
  await page.getByLabel("Auditor", { exact: true }).fill("Device reviewer");
  await expect(page.getByRole("heading", { name: "Choose which changes to keep" })).toBeVisible();
  await page.getByText(/^\d+ differences$/).click();
  await expect(page.getByText("Device reviewer", { exact: true })).toBeVisible();
  await expect(page.getByText("Online reviewer", { exact: true })).toBeVisible();
  await expect(page.getByText(/Previous action · Check the sign/)).toBeVisible();
  await button(page, "Keep this device’s changes").click();
  await button(page, "Compare again").click();
  expect(audit.document.site.auditor).toBe("Online reviewer");
  await button(page, "Use saved online version").click();
  await button(page, "Use online copy").click();
  await expect(page.getByLabel("Auditor", { exact: true })).toHaveValue("Online reviewer");
  await expect(page.getByLabel("Auditor", { exact: true })).toBeEnabled();
});

test("a recorded action needs confirmation before an answer change and retains the note", async ({
  page,
}) => {
  await setup(page);
  await openDraft(page);
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await button(page, "Fix next").click();
  const check = page.locator('[id="audit-question-04.01"]');
  await check.getByRole("button", { name: "No", exact: true }).click();
  await check.getByText("Suggested No notes").click();
  await check.getByRole("checkbox").first().check();
  await check.getByLabel("Action required").fill("Replace the copy.");
  const yes = check.getByRole("button", { name: "Yes", exact: true });
  await yes.click();
  await button(page, "Keep answer").click();
  await expect(check.getByLabel("Action required")).toHaveValue("Replace the copy.");
  await yes.click();
  await button(page, "Change answer").click();
  await expect(check.getByText(/Review your notes/)).toBeVisible();
  await expect(check.getByLabel("Notes", { exact: true })).toHaveValue(/^No - /);
});
test("previous store actions only affect check 16.03 when selected and can be removed after confirmation", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const index = await sections(page);
  await index.getByRole("textbox").fill("16.03");
  await index.getByRole("button", { name: /16\.03/ }).click();
  const check = page.locator('[id="audit-question-16.03"]');
  const yes = check.getByRole("button", { name: "Yes", exact: true });
  await yes.click();
  await button(page, "Load store actions").click();
  await expect(yes).toHaveAttribute("aria-pressed", "true");
  await check.getByRole("button", { name: /Renew the exit sign/ }).click();
  await expect(check.getByText("Incomplete", { exact: true })).toBeVisible();
  await button(page, "Not improved").click();
  await check.getByLabel("What did you check and find?").fill("The original sign is still broken.");
  await expect(check.locator(".studio-derived strong")).toHaveText("No");
  await expect(check.getByLabel("Action owner")).toBeVisible();
  await expect
    .poll(() => audit.document.previousActionReviews?.[0]?.note)
    .toBe("The original sign is still broken.");
  expect(audit.document.previousActionReviews).toHaveLength(1);
  await button(page, "Remove from this visit").click();
  await button(page, "Keep").click();
  await expect(check.getByLabel("What did you check and find?")).toHaveValue(
    "The original sign is still broken.",
  );
  await button(page, "Remove from this visit").click();
  await button(page, "Remove").click();
  await expect(yes).toHaveAttribute("aria-pressed", "true");
  await expect(check.locator(".studio-finding")).toHaveCount(0);
  await button(page, "Back to Audit Studio").click();
  await expect(button(page, "New audit")).toBeEnabled();
  expect(audit.document.previousActionReviews).toHaveLength(0);
});

test("switching a danger finding to unverified never silently discards the explanation", async ({ page }) => {
  await setup(page);
  await openDraft(page);
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await button(page, "Fix next").click();
  const check = page.locator('[id="audit-question-04.01"]');
  await check.getByRole("button", { name: "No", exact: true }).click();
  await check.getByLabel("Immediate serious danger confirmed").check();
  const reason = check.getByLabel(/Describe the immediate danger/);
  await reason.fill("Sample finding and action");
  const unavailable = check.getByLabel(/Evidence unavailable/);
  await unavailable.click();
  await button(page, "Keep verified").click();
  await expect(unavailable).not.toBeChecked();
  await expect(reason).toHaveValue("Sample finding and action");
  await unavailable.click();
  await button(page, "Mark unverified").click();
  await expect(unavailable).toBeChecked();
  await expect(reason).toHaveCount(0);
  await expect(check.getByText(/automatic fail/)).toHaveCount(0);
});

test("unsupported files explain the problem in place and a valid attachment can be added immediately", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const input = page.getByLabel("Choose photos or PDF files");
  await input.setInputFiles({ name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.from("") });
  await expect(page.getByRole("alert").filter({ hasText: /1 byte and 25 MB/ })).toBeVisible();
  await input.setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("sample") });
  await expect(page.getByRole("alert").filter({ hasText: /Attach a JPEG/ })).toBeVisible();
  expect(audit.document.evidence.length).toBe(0);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Sample attachment");
  await input.setInputFiles({
    name: "proof.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await button(page, "View proof.pdf").click();
  await expect(page.locator("[data-viewing-document]")).toHaveAttribute(
    "data-viewing-document",
    /page 1 of 1/,
  );
  await expect(button(page, "Back to audit")).toBeInViewport({ ratio: 0.99 });
  await button(page, "Back to audit").click();
  await expect(page.locator(".studio-evidence [role=alert]")).toHaveCount(0);
  await button(page, "Back to Audit Studio").click();
  await expect(button(page, "New audit")).toBeEnabled();
  expect(audit.document.evidence.length).toBe(1);
});
async function openStaff(page: Page) {
  const nav = await sections(page);
  await nav.getByRole("button", { name: /Staff interviews/ }).click();
  await expect(title(page)).toHaveText("Staff interviews");
  return page.locator(".studio-interview-page");
}

async function findCheck(page: Page, id: string) {
  const nav = await sections(page);
  await nav.getByRole("textbox").fill(id);
  await nav
    .getByRole("button")
    .filter({ has: page.locator(".studio-step", { hasText: id }) })
    .click();
  const check = page.locator(`[id="audit-question-${id}"]`);
  await expect(check).toBeFocused();
  return check;
}

test("visit details, terms, manager, staff and checks follow in order with a staff No overriding the manager", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const next = page.locator(".studio-footer").getByRole("button", { name: "Next", exact: true });
  await expect(title(page)).toHaveText("Visit details");
  await next.click();
  await expect(title(page)).toHaveText("Assessment terms");
  await next.click();
  await expect(title(page)).toHaveText("Store manager Q&A");
  const manager = page.getByLabel("Store manager’s name", { exact: true });
  await expect(manager).toBeInViewport();
  await manager.fill("Test Manager");
  await page.getByLabel("Job title (optional)", { exact: true }).fill("Assistant manager");
  await page.locator("#site-assemblyPoint").fill("East gate by the car park.");
  await page
    .locator("#manager-check-assemblyPoint")
    .getByRole("button", { name: "Yes", exact: true })
    .click();
  await next.click();
  await expect(title(page)).toHaveText("Staff interviews");
  const profile = page.locator(".studio-interview-page");
  const dialog = page.getByRole("dialog");
  await button(page, "Add colleague").click();
  await page.getByLabel("Colleague name or initials").fill("JD");
  await page.getByLabel("Role", { exact: true }).fill("Team member");
  await expect(profile.locator(".studio-topic-list button")).toHaveCount(4);
  await expect(profile.locator("#staff-topic-risks")).toHaveCount(0);
  await button(page, "Start interview").click();
  await expect(dialog.getByRole("heading", { name: "Assembly point" })).toBeVisible();
  const entry = dialog.getByLabel("Colleague’s answer");
  const result = dialog.locator(".studio-interview-status strong");
  await expect(entry).toBeEditable();
  await expect(entry).toBeEmpty();
  await expect(result).toHaveText("06.03 · Yes");
  await expect(dialog.locator(".studio-manager-answer summary")).toHaveCount(0);
  await expect(dialog.getByText("East gate by the car park.")).toBeVisible();
  await expect(entry).toBeEmpty();
  await entry.fill("By the east gate.");
  await dialog.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(result).toHaveText("06.03 · Yes");
  await dialog.getByRole("button", { name: /Next topic, Evacuating the store/ }).click();
  await expect(entry).toBeEmpty();
  await button(page, "All questions").click();
  await button(page, "Add second colleague").click();
  await page.getByLabel("Colleague name or initials").fill("AB");
  await page.getByLabel("Role", { exact: true }).fill("Supervisor");
  await profile.getByRole("button", { name: /Assembly point/ }).click();
  await entry.fill("Named the previous assembly point.");
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await expect(entry).toBeFocused();
  await expect(entry).toHaveValue("Named the previous assembly point.");
  await dialog.getByRole("button", { name: "No", exact: true }).click();
  await dialog.getByRole("button", { name: /Incorrect answer/ }).click();
  await dialog.getByLabel("What did they miss? (required)").fill("Incorrect location.");
  await expect(result).toHaveText("06.03 · No");
  await button(page, "All questions").click();
  await next.click();
  await expect(title(page)).toHaveText("Health and safety policy");
  await button(page, "Back").click();
  await expect(title(page)).toHaveText("Staff interviews");
  await expect
    .poll(() => audit.document.staffInterviews?.[1]?.answers.assembly.outcome)
    .toBe("Incorrect location.");
  expect(audit.document.staffInterviews?.[0]?.answers.evacuation).toBeUndefined();
  expect(audit.document.staffInterviews?.[0]?.answers.assembly.reply).toBe("By the east gate.");
  await page.reload();
  await expect(title(page)).toHaveText("Staff interviews");
  const index = await sections(page);
  await index.getByRole("textbox").fill("06.03");
  await index.getByRole("button", { name: /06\.03/ }).click();
  const check = page.locator('[id="audit-question-06.03"]');
  await expect(check.locator(".studio-derived strong")).toHaveText("No");
  await expect(check.locator(".studio-answer-sources li").first()).toContainText(
    "Manager · Test Manager · Assembly pointYes",
  );
  await expect(check.locator(".studio-answer-sources li").nth(1)).toContainText("JD · Assembly pointYes");
  await expect(check.locator(".studio-answer-sources li").last()).toContainText("AB · Assembly pointNo");
  await expect(check.locator(".studio-gap")).toContainText("1.5 of 2 points");
  await expect(check.getByLabel("Action owner")).toBeVisible();
  await check.getByText("Interview answers", { exact: true }).click();
  await expect(check.getByText(/Named the previous assembly point/)).toBeVisible();
  await check.getByRole("button", { name: "Not asked", exact: true }).last().click();
  await expect(check.locator(".studio-derived strong")).toHaveText("Yes");
  await check.getByRole("button", { name: "Not asked", exact: true }).first().click();
  await expect(check.locator(".studio-derived strong")).toHaveText("Yes");
  await check.getByText("Manager’s answers", { exact: true }).click();
  await button(page, "View manager answers").click();
  await expect(manager).toHaveValue("Test Manager");
  await expect(page.locator("#site-managerRole")).toHaveValue("Assistant manager");
  await page
    .locator("#manager-check-assemblyPoint")
    .getByRole("button", { name: /Clear manager mark/ })
    .click();
  await findCheck(page, "06.03");
  await expect(check.locator(".studio-derived strong")).toHaveText("Not asked");
});

test("a Yes on an extra interview question fills only the linked check and keeps its note", async ({
  page,
}) => {
  await setup(page);
  await openDraft(page);
  const profile = await openStaff(page);
  await button(page, "Add colleague").click();
  const dialog = page.getByRole("dialog");
  const firstSupport = profile.getByRole("list", { name: "Two extra questions" }).getByRole("button").first();
  const checkId = await firstSupport.locator("small").innerText();
  await firstSupport.click();
  await dialog.getByLabel("Colleague’s answer").fill("Explained the manual handling plan.");
  await dialog.getByRole("button", { name: "Yes", exact: true }).click();
  await button(page, `View audit check ${checkId}`).click();
  const check = page.locator(`[id="audit-question-${checkId}"]`);
  await expect(check.locator(".studio-answer [aria-pressed=true]")).toHaveText("Yes");
  await expect(check.locator(".studio-autofill")).toHaveText("Filled in from Staff interviews");
  await expect(check.getByRole("button", { name: /Staff interviews/ })).toContainText("Yes");
  await check.getByText("Interview answers", { exact: true }).click();
  await expect(check.getByText(/Explained the manual handling plan/)).toBeVisible();
});

test("an online version conflict inside a staff interview explains the lock and retains the typed answer", async ({
  page,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  audit.revision++;
  audit.document.site.auditor = "Online reviewer";
  const profile = await openStaff(page);
  await button(page, "Add colleague").click();
  const dialog = page.getByRole("dialog");
  await profile.getByRole("button", { name: /Assembly point/ }).click();
  const reply = dialog.getByLabel("Colleague’s answer");
  await reply.fill("East gate.");
  await expect(dialog.getByText(/The online copy changed/)).toBeVisible();
  await expect(reply).toBeDisabled();
  await expect(reply).toHaveValue("East gate.");
  await button(page, "Compare versions").click();
  await button(page, "Keep this device’s changes").click();
  await button(page, "Use device copy").click();
  await expect(profile).toBeVisible();
  await profile.getByRole("button", { name: /Assembly point/ }).click();
  await expect(reply).toBeEditable();
  await expect(reply).toHaveValue("East gate.");
  await expect.poll(() => audit.document.staffInterviews?.[0]?.answers.assembly.reply).toBe("East gate.");
});
test("four guided questions per colleague keep the same two and four unique supporting topics across offline edits", async ({
  page,
  context,
}) => {
  const audit = await setup(page);
  await openDraft(page);
  const profile = await openStaff(page);
  const dialog = page.getByRole("dialog");
  const ids = () =>
    profile
      .locator(".studio-topic-list button")
      .evaluateAll(buttons => buttons.map(b => b.id.replace("staff-topic-", "")));
  const shared = ["assembly", "evacuation"];
  await button(page, "Add colleague").click();
  await profile.getByLabel("Colleague name or initials").fill("A");
  const first = await ids();
  expect(first.slice(0, 2)).toEqual(shared);
  expect(first).toHaveLength(4);
  await context.setOffline(true);
  await button(page, "Start interview").click();
  for (let i = 0; i < 4; i++) {
    await expect(dialog.locator(".studio-sheet-header p")).toContainText(`${i + 1}/4`);
    await expect(dialog.getByLabel("Colleague’s answer")).toBeEditable();
    if (i === 2) {
      await dialog.getByLabel("Colleague’s answer").fill("Sample from first colleague.");
      await dialog.getByRole("button", { name: "Yes", exact: true }).click();
    }
    if (i < 3) await dialog.getByRole("button", { name: /Next topic/ }).click();
    else await button(page, "Done").click();
  }
  await expect(profile.getByText("1 of 4 marked")).toBeVisible();
  await button(page, "Add second colleague").click();
  await profile.getByLabel("Colleague name or initials").fill("B");
  const second = await ids();
  expect(second.slice(0, 2)).toEqual(shared);
  expect(second).toHaveLength(4);
  expect(new Set([...first.slice(2), ...second.slice(2)]).size).toBe(4);
  await button(page, "A").click();
  expect(await ids()).toEqual(first);
  await button(page, "Back to Audit Studio").click();
  await openDraft(page);
  await expect(profile).toBeVisible();
  expect(await ids()).toEqual(first);
  await button(page, "B").click();
  expect(await ids()).toEqual(second);
  await context.setOffline(false);
  await expect
    .poll(() => audit.document.staffInterviews?.map(s => s.supportingTopicIds))
    .toEqual([first.slice(2), second.slice(2)]);
  expect(Object.keys(audit.document.staffInterviews![0].answers)).toEqual([first[2]]);
  expect(audit.document.staffInterviews![1].answers).toEqual({});
  await expect(page.getByRole("button", { name: /save status, Saved online/ })).toBeVisible();
  await page.reload();
  await expect(profile).toBeVisible();
  expect(await ids()).toEqual(first);
  await button(page, "Remove interview with A").click();
  await button(page, "Remove interview").click();
  expect(await ids()).toEqual(second);
  await button(page, "Add second colleague").click();
  const replacement = await ids();
  expect(new Set([...replacement.slice(2), ...second.slice(2)]).size).toBe(4);
});
test("a first aid interview updates 13.02 in a second tab, which can edit after the first leaves", async ({
  page,
  context,
}) => {
  const audit = await setup(page);
  audit.document.staffInterviews = [
    {
      id: randomUUID(),
      colleague: "JD",
      role: "Sales",
      supportingTopicIds: ["first-aid", "height"],
      answers: {},
    },
  ];
  await openDraft(page);
  await openStaff(page);
  const other = await context.newPage();
  await other.goto(page.url());
  const notice = other.getByText(/open in another tab/);
  await expect(notice).toBeVisible();
  const linked = await findCheck(other, "13.02");
  const selected = linked.locator(".studio-answer [aria-pressed=true]");
  await expect(selected).toHaveCount(0);
  await page.locator("#staff-topic-first-aid").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeInViewport({ ratio: 0.99 });
  await dialog.getByLabel("Colleague’s answer").fill("Knew how to call for help.");
  const yes = dialog.getByRole("button", { name: "Yes", exact: true });
  await yes.click();
  await expect(yes).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toHaveText("Yes");
  await expect(selected).toBeDisabled();
  await expect(other.locator('[id="audit-question-13.01"] .studio-answer [aria-pressed=true]')).toHaveCount(
    0,
  );
  const no = dialog.getByRole("button", { name: "No", exact: true });
  await no.click();
  await expect(no).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toHaveText("No");
  await expect(dialog.getByRole("button", { name: "Add details", exact: true })).toBeVisible();
  await button(page, "Add details").click();
  await expect(dialog.getByRole("button", { name: /Missed a detail/ })).toBeFocused();
  await dialog.getByRole("button", { name: /Incorrect answer/ }).click();
  await button(page, "Explain No").click();
  await expect(dialog.getByLabel("What did they miss? (required)")).toBeFocused();
  await dialog.getByLabel("What did they miss? (required)").fill("Couldn’t find the kit.");
  await button(page, "View audit check 13.02").click();
  await expect(page.locator('[id="audit-question-13.02"]')).toBeFocused();
  await button(page, "Return to staff interview").click();
  await expect(dialog.getByLabel("Colleague’s answer")).toHaveValue("Knew how to call for help.");
  await button(page, "All questions").click();
  await button(page, "Back to Audit Studio").click();
  await expect(notice).toHaveCount(0);
  await expect(linked.getByLabel("Action owner")).toBeEditable();
  await linked.getByLabel("Action owner").fill("Shift leader");
  await expect.poll(() => audit.document.responses["13.02"]?.action.owner).toBe("Shift leader");
});
test("the representative's signing area stays in place between strokes at the end of a phone screen", async ({
  page,
}) => {
  const audit = await setup(page, true);
  audit.document.site.managerName = "Example manager";
  await openDraft(page);
  await button(page, "Use manager’s name · Example manager").click();
  const pad = page.getByLabel("Store representative signature drawing area");
  await pad.evaluate(el => el.scrollIntoView({ block: "center" }));
  const bounds = await pad.boundingBox();
  if (!bounds) throw new Error("No signing area");
  for (const start of [0.15, 0.4, 0.65]) {
    await page.mouse.move(bounds.x + bounds.width * start, bounds.y + 30);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * (start + 0.12), bounds.y + 72, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator("#store-signature").getByText("Signed", { exact: true })).toBeVisible();
    const current = await pad.boundingBox();
    expect(Math.abs(current!.y - bounds.y)).toBeLessThan(1);
  }
  await expect.poll(() => audit.document.signOff.representativeSignature).toMatch(/^data:image\/png/);
  const pixels = () =>
    pad.evaluate(el => {
      const canvas = el as HTMLCanvasElement;
      const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      return [0.15, 0.4, 0.65].map(start =>
        data.some(
          (alpha, i) =>
            i % 4 === 3 &&
            alpha > 0 &&
            (Math.floor(i / 4) % canvas.width) / canvas.width >= start &&
            (Math.floor(i / 4) % canvas.width) / canvas.width < start + 0.14,
        ),
      );
    });
  await expect.poll(pixels).toEqual([true, true, true]);
  await expect(page.getByRole("button", { name: /save status, Saved online/ })).toBeVisible();
  await page.reload();
  await expect.poll(pixels).toEqual([true, true, true]);
});
test("Review names the missing due date and takes the auditor to the date itself", async ({ page }) => {
  const audit = await setup(page, true);
  audit.document.responses["04.01"] = {
    ...emptyResponse(),
    answer: "no",
    note: "Old policy.",
    action: { text: "Update the policy.", owner: "Store manager", dueDate: "" },
  };
  await openDraft(page);
  await page.locator(".studio-toolbar").getByRole("button", { name: "Review" }).click();
  await expect(page.getByText("Add the due date.", { exact: true })).toBeVisible();
  await button(page, "Fix next").click();
  const field = page.getByLabel("Due date", { exact: true });
  await expect(field).toBeInViewport();
  await expect(field).toBeFocused();
  await field.fill("2026-12-28");
  await expect.poll(() => audit.document.responses["04.01"].action.dueDate).toBe("2026-12-28");
});
test("phone navigation stays pinned while jumping, scrolling, typing and interviewing", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.setViewportSize({ width: 390, height: 688 });
  await setup(page);
  await openDraft(page);
  // Reproduce the signed-in workspace around the offline fixture. Its clipped
  // wrapper can move a sticky footer below the title in portrait WebKit.
  await page.locator(".audit-studio-editor").evaluate(editor => {
    const main = document.createElement("main");
    main.className = "workspace-main";
    const wrapper = document.createElement("div");
    wrapper.className = "main-content-wrapper";
    editor.before(main);
    main.append(wrapper);
    wrapper.append(editor);
  });
  const footer = page.getByRole("navigation", { name: "Audit page navigation" });
  await expect(footer).not.toHaveCSS("position", "sticky");
  const pinned = async (panel = false) => {
    await expect
      .poll(() =>
        page.evaluate(inSheet => {
          const node = (name: string) => document.querySelector(name)!.getBoundingClientRect();
          const viewport = window.visualViewport!;
          const top = node(inSheet ? ".studio-interviews .studio-sheet-header" : ".studio-toolbar").top;
          const bar = node(inSheet ? ".studio-interviews .studio-sheet-footer" : ".studio-footer");
          const content = node(inSheet ? ".studio-interviews .studio-sheet-body" : ".studio-scroll");
          return Math.max(
            Math.abs(top - viewport.offsetTop),
            Math.abs(bar.bottom - viewport.offsetTop - viewport.height),
            Math.abs(bar.top - content.bottom),
          );
        }, panel),
      )
      .toBeLessThanOrEqual(1);
  };
  await pinned();
  await page.setViewportSize({ width: 440, height: 956 });
  await pinned();
  await footer.getByRole("button", { name: "Next" }).click();
  await expect(title(page)).toHaveText("Assessment terms");
  await pinned();
  await footer.getByRole("button", { name: "Back" }).click();
  await expect(title(page)).toHaveText("Visit details");
  await page.setViewportSize({ width: 390, height: 688 });
  await pinned();
  await (await sections(page)).getByRole("button", { name: /Store manager Q&A/ }).click();
  await expect(title(page)).toHaveText("Store manager Q&A");
  await page.getByLabel("Find manager questions").selectOption({ label: "Local risks" });
  await expect(page.locator("#site-deliveryControls")).toBeInViewport();
  await pinned();
  // A native focus jump used to scroll the whole document in addition to its question list.
  await page.locator("#site-highStockControls").evaluate(el => el.scrollIntoView({ block: "start" }));
  await page.locator("#site-highStockControls").fill("The team showed me the steps.");
  await pinned();
  await page.setViewportSize({ width: 390, height: 380 });
  await pinned();
  await page.getByLabel("Find manager questions").selectOption({ label: "Premises and records" });
  await pinned();
  await page.setViewportSize({ width: 390, height: 688 });
  await page.locator(".studio-footer").getByRole("button", { name: "Next" }).click();
  await button(page, "Add colleague").click();
  await button(page, "Start interview").click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByRole("heading", { name: "Assembly point" })).toBeVisible();
  await expect(modal.locator(".studio-sheet-footer")).not.toHaveCSS("position", "sticky");
  await modal.getByLabel("Colleague’s answer").fill("By the entrance");
  await modal.locator(".studio-sheet-body").evaluate(el => el.scrollTo(0, el.scrollHeight));
  await pinned(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await pinned(true);
  await modal.locator(".studio-sheet-body").evaluate(el => el.scrollTo(0, 0));
  await pinned(true);
  await page.setViewportSize({ width: 390, height: 688 });
  await pinned(true);
  await expect(modal.getByLabel("Colleague’s answer")).toHaveValue("By the entrance");
  expect(pageErrors).toEqual([]);
});

test("Visit guide opens from the library and its written steps work without a signal", async ({
  page,
  context,
}) => {
  await setup(page);
  const files: string[] = [];
  page.on("request", req => {
    if (req.url().includes("/audit-studio/guide/")) files.push(req.url());
  });
  await button(page, "Visit guide").click();
  const guide = page.getByRole("dialog", { name: "Visit guide" });
  await expect(guide.getByRole("button", { name: /Play all chapters/ })).toBeVisible();
  await expect(guide.getByRole("listitem")).toHaveCount(9);
  await expect(guide.getByRole("link", { name: /Download guide/ })).toHaveAttribute(
    "href",
    "/api/audit-studio/guide/visit-guide.pdf",
  );
  expect(files).toEqual([]);
  await button(page, "Close guide").click();
  await openDraft(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: /Audit tools and save status, offline/ }).click();
  await button(page, "Visit guide").click();
  await expect(guide.getByText(/written steps work offline/)).toBeVisible();
  await guide.getByRole("button", { name: /Staff interviews.*Four questions/ }).click();
  await expect(page.getByText(/two extra questions chosen at random/)).toBeVisible();
  await button(page, "Next chapter").click();
  await expect(page.getByRole("heading", { name: "When an answer is wrong" })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  await button(page, "All chapters").click();
  await expect(guide.getByRole("button", { name: /When an answer is wrong/ })).toBeFocused();
  await button(page, "Back to tools").click();
  await button(page, "Back to audit").click();
  await expect(title(page)).toHaveText("Visit details");
  expect(files).toEqual([]);
});
test("store visits retain unscored fire details offline and reuse the visit photo", async ({ page, context }) => {
  const audit = await setup(page, false, "draft");
  const original = audit.result;
  await openDraft(page);
  await context.setOffline(true);
  await page.getByLabel("Choose photos or PDF files").setInputFiles({
    name: "store.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII=", "base64"),
  });
  await page.getByText("Caption & location").click();
  await page.getByLabel("Caption", { exact: true }).fill("Entrance");
  await page.locator(".fra-extra > summary").click();
  await page.locator("#fra-jurisdiction summary").click();
  await page.getByLabel("Where is the store?", { exact: true }).selectOption("England");
  await page.locator("#fra-scope > summary").click();
  const scope = page.getByRole("textbox", { name: "Visit times and areas checked" });
  await scope.fill("Shop and rear storage, 10 to 11 am");
  await page.locator("#fra-scope .fra-link-files summary").click();
  await page.getByRole("checkbox", {name:/Entrance/}).check();
  await expect(page.locator(".fra-extra > summary")).toContainText("2 of 3 recorded");
  expect(audit.document.fraCapture).toBeUndefined();
  await context.setOffline(false);
  await expect.poll(() => audit.document.fraCapture?.facts.scope?.value).toBe("Shop and rear storage, 10 to 11 am");
  expect(audit.document.fraCapture!.facts.scope.evidenceIds).toEqual([audit.document.evidence[0].id]);
  expect(audit.result).toEqual(original);
  await expect(page.getByRole("button", {name:/save status, Saved online/})).toBeVisible();
  await page.reload();
  await page.locator(".fra-extra > summary").click();
  await page.locator("#fra-scope > summary").click();
  await expect(scope).toHaveValue("Shop and rear storage, 10 to 11 am");
  await button(page,"Remove Entrance").click();
  await button(page,"Remove").click();
  await expect.poll(() => audit.document.fraCapture?.facts.scope.evidenceIds).toEqual([]);
});

test("practice visits do not offer a store fire assessment", async ({page})=>{
  await setup(page);
  await openDraft(page);
  await expect(page.locator(".fra-extra")).toHaveCount(0);
});
