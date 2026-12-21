import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import React from "react";
import sharp from "sharp";
import { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, rgb } from "pdf-lib";
import { launchPuppeteerBrowser } from "@/lib/pdf/puppeteer-browser";
import { VisitReport } from "@/components/fra-pilot/report";
import type { AuditBundle } from "@/lib/audit-studio/types";
import { fileRole, type FraDraft } from "./model";
import type { FraSignOff } from "./capture";

export const sha256 = (value: Buffer | Uint8Array | string) =>
  createHash("sha256").update(value).digest("hex");
const root = "https://fra.invalid";
// Keep the paths literal so the serverless bundle only contains these images.
const diagrams = {
  "kss-logo.png": () => readFile(join(process.cwd(), "public/kss-logo.png")),
  "fire-safety-process-overview.png": () =>
    readFile(join(process.cwd(), "public/fire-safety-process-overview.png")),
  "fra-category-l-fire-alarm-systems.png": () =>
    readFile(join(process.cwd(), "public/fra-category-l-fire-alarm-systems.png")),
  "fire-equipment-systems-icons.png": () =>
    readFile(join(process.cwd(), "public/fire-equipment-systems-icons.png")),
  "fra-methodology-stage-1.png": () => readFile(join(process.cwd(), "public/fra-methodology-stage-1.png")),
  "fra-methodology-stage-2.png": () => readFile(join(process.cwd(), "public/fra-methodology-stage-2.png")),
  "fra-methodology-stage-3.png": () => readFile(join(process.cwd(), "public/fra-methodology-stage-3.png")),
  "fire-safety-measures-posters.png": () =>
    readFile(join(process.cwd(), "public/fire-safety-measures-posters.png")),
  "emergency-evacuation-flow.png": () =>
    readFile(join(process.cwd(), "public/emergency-evacuation-flow.png")),
  "fire-safety-responsibilities-flow.png": () =>
    readFile(join(process.cwd(), "public/fire-safety-responsibilities-flow.png")),
};
type Download = (path: string) => Promise<Buffer>;
type ImageData = { contentType: string; body: Buffer };
export class EvidenceError extends Error {}

async function collectFiles(d: FraDraft, snapshot: AuditBundle, download: Download) {
  const images = new Map<string, ImageData>();
  const files = d.source.files.filter((f) => fileRole(d.capture, f) !== "excluded");
  // Fetch originals by frozen, authorised database references only. Verify their
  // digests and use bounded parallelism when a visit has many full-size photos.
  let next = 0;
  async function collect() {
    while (next < files.length) {
      const f = files[next++];
      const row = snapshot.evidence.find(
        (e) => e.id === f.id && e.audit_id === d.source.auditId && e.questionId === f.questionId,
      );
      try {
        if (!row?.sha256 || row.status !== "ready") throw new Error();
        const bytes = await download(row.source_path);
        if (sha256(bytes) !== row.sha256 || bytes.length !== row.file_size) throw new Error();
        if (f.isPhoto) {
          const body = await sharp(bytes, { limitInputPixels: 60_000_000, failOn: "error" })
            .rotate()
            .resize(1350, 1150, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 83 })
            .toBuffer();
          images.set(root + "/evidence/" + f.id, { body, contentType: "image/jpeg" });
        }
      } catch {
        throw new EvidenceError(
          "Could not verify the attachment for " +
            f.questionId +
            " (" +
            f.name +
            "). Check the original visit file and try again.",
        );
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(files.length, 4) }, collect));
  await Promise.all(
    Object.entries(diagrams).map(async ([path, read]) => {
      images.set(root + "/" + path, { body: await read(), contentType: "image/png" });
    }),
  );
  return images;
}

// Chromium emits each internal link as a named PDF destination. Read the real
// page references after pagination, then check them again on the finished copy.
export function pageNumbers(pdf: PDFDocument, ids: string[]) {
  const destinations = pdf.catalog.lookup(PDFName.of("Dests"), PDFDict);
  const pages = pdf.getPages();
  return Object.fromEntries(
    ids.map((id) => {
      const ref = destinations.lookup(PDFName.of(id), PDFArray).get(0);
      const number = pages.findIndex((p) => p.ref === ref) + 1;
      if (!number) throw new Error("Missing report section " + id);
      return [id, number];
    }),
  );
}
const ink = rgb(0.1, 0.18, 0.25),
  rule = rgb(0.75, 0.8, 0.85);
function printSafe(label: string) {
  return label
    .replace(/[^ -~]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 52);
}
async function footer(pdf: PDFDocument, d: FraDraft) {
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const title = printSafe(d.source.site.storeCode + "   /   " + d.source.site.storeName);
  const total = pdf.getPageCount();
  for (const [i, page] of pdf.getPages().entries()) {
    const { width: w, height: h } = page.getSize();
    const line = (y: number) =>
      page.drawLine({ start: { x: 48, y }, end: { x: w - 48, y }, thickness: 0.65, color: rule });
    if (i) {
      page.drawText("KSS NW LTD    /    FIRE RISK ASSESSMENT", {
        x: 48,
        y: h - 36,
        size: 8.5,
        font: bold,
        color: ink,
      });
      const size = Math.min(8.5, 243 / font.widthOfTextAtSize(title, 1));
      page.drawText(title, {
        x: w - 48 - font.widthOfTextAtSize(title, size),
        y: h - 36,
        size,
        font,
        color: ink,
      });
      line(h - 45);
    }
    line(41);
    page.drawText("CONFIDENTIAL     /     REVIEW COPY     /     NOT ISSUED", {
      x: 48,
      y: 25,
      size: 8,
      font,
      color: ink,
    });
    const counter = "Page " + (i + 1) + " of " + total;
    page.drawText(counter, {
      x: w - 48 - bold.widthOfTextAtSize(counter, 8.5),
      y: 25,
      size: 8.5,
      font: bold,
      color: ink,
    });
  }
  pdf.setTitle("Fire Risk Assessment - " + d.source.site.storeName + " - Review");
  pdf.setAuthor("KSS NW Ltd");
}

// No authenticated browser, public print URL, remote asset requests or raw
// user-supplied HTML. The PDF uses the exact evidence set and saved revision.
export async function renderVisitPdf(d: FraDraft, snapshot: AuditBundle, download: Download) {
  const [{ renderToStaticMarkup }, css, images] = await Promise.all([
    import("react-dom/server"),
    readFile(join(process.cwd(), "components/fra-pilot/report.css"), "utf8"),
    collectFiles(d, snapshot, download),
  ]);
  const markup = renderToStaticMarkup(<VisitReport draft={d} />);
  const browser = await launchPuppeteerBrowser();
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.isNavigationRequest() && req.url() === root + "/") {
        void req
          .respond({
            status: 200,
            contentType: "text/html",
            body:
              '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><style>' +
              css +
              "</style></head><body>" +
              markup +
              "</body></html>",
          })
          .catch(() => {});
        return;
      }
      const image = images.get(req.url());
      void (image ? req.respond({ status: 200, ...image }) : req.abort()).catch(() => {});
    });
    await page.emulateMediaType("print");
    await page.goto(root + "/", { waitUntil: "load", timeout: 45000 });
    const { ids, photos } = await page.evaluate(async () => {
      await document.fonts.ready;
      const all = Array.from(document.images);
      if (all.some((img) => !img.complete || !img.naturalWidth))
        throw new Error("A report image failed to load");
      return {
        ids: Array.from(document.querySelectorAll<HTMLElement>("[data-toc]"), (el) => el.dataset.toc!),
        photos: all
          .filter((img) => img.getAttribute("src")?.startsWith("/evidence/"))
          .map((img) => img.getAttribute("src")!.slice(10)),
      };
    });
    const expected = d.source.files
      .filter((f) => f.isPhoto && fileRole(d.capture, f) !== "excluded")
      .map((f) => f.id);
    if (JSON.stringify(photos.sort()) !== JSON.stringify(expected.sort()))
      throw new Error("The photo manifest did not match.");
    const print = async () =>
      PDFDocument.load(
        await page.pdf({
          format: "A4",
          margin: { top: "22mm", bottom: "20mm", left: "17mm", right: "17mm" },
          printBackground: true,
          tagged: true,
          timeout: 60000,
        }),
      );
    const numbers = pageNumbers(await print(), ids);
    await page.evaluate((values) => {
      document.querySelectorAll<HTMLElement>("[data-toc]").forEach((el) => {
        el.textContent = String(values[el.dataset.toc!]);
      });
    }, numbers);
    const pdf = await print();
    if (JSON.stringify(pageNumbers(pdf, ids)) !== JSON.stringify(numbers))
      throw new Error("Contents pages changed during pagination.");
    await footer(pdf, d);
    return Buffer.from(await pdf.save());
  } finally {
    await browser.close();
  }
}

// Sign the PDF the assessor actually opened. Do not rebuild it from a newer
// template or a later version of the store record.
export async function signReviewPdf(bytes: Buffer, signed: FraSignOff) {
  if (sha256(bytes) !== signed.sha256) throw new Error("The reviewed PDF changed.");
  const pdf = await PDFDocument.load(bytes);
  const last = pdf.getPage(pdf.getPageCount() - 1);
  const signature = await pdf.embedPng(signed.signature);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const note = "SIGNED REVIEW     /     " + signed.at.replace("T", " ").slice(0, 19) + " UTC";
  const opts = { size: 9, font: bold, color: ink };
  pdf.getPage(0).drawText("SIGNED REVIEW", { ...opts, x: 48, y: pdf.getPage(0).getHeight() - 36 });
  last.drawRectangle({
    x: 48,
    y: 64,
    width: last.getWidth() - 96,
    height: 146,
    borderWidth: 0.6,
    borderColor: rule,
  });
  last.drawText(note, { ...opts, x: 60, y: 185 });
  last.drawImage(signature, { x: 60, y: 104, width: 225, height: 67.5 });
  last.drawText("Reviewed PDF SHA-256    " + signed.sha256, { x: 60, y: 81, size: 8, font, color: ink });
  return Buffer.from(await pdf.save());
}
