import { createHash } from "node:crypto";
import { PDFArray, PDFDocument, PDFName, PDFRef, StandardFonts, rgb } from "pdf-lib";
import type { FraSignOff } from "./capture";

const mark = PDFName.of("KSSDraftMark");
const ink = rgb(0.1, 0.18, 0.25);
const rule = rgb(0.75, 0.8, 0.85);

// Loading the finished report first puts the temporary draft labels in their
// own page streams. Signing deletes those streams, leaving the approved pages,
// photographs, contents links and page numbers intact.
export async function markDraft(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const [index, page] of doc.getPages().entries()) {
    const style = { font, color: rgb(0.66, 0.2, 0.06), size: 8 };
    page.drawText("DRAFT   /   NOT SIGNED", { ...style, x: 139, y: 25 });
    if (index === 0)
      page.drawText("DRAFT   /   NOT SIGNED", { ...style, x: 48, y: page.getHeight() - 36, size: 10 });
    const contents = page.node.Contents();
    if (!(contents instanceof PDFArray)) throw new Error("Could not mark draft pages.");
    const stream = contents.get(contents.size() - 1);
    if (!(stream instanceof PDFRef)) throw new Error("Draft label is missing.");
    page.node.set(mark, stream);
  }
  return Buffer.from(await doc.save());
}

export async function signReviewPdf(bytes: Buffer, signed: FraSignOff, legacyReview = false) {
  if (createHash("sha256").update(bytes).digest("hex") !== signed.sha256)
    throw new Error("The reviewed PDF changed.");
  const pdf = await PDFDocument.load(bytes);
  if (!legacyReview) {
    for (const page of pdf.getPages()) {
      const stream = page.node.get(mark);
      const contents = page.node.Contents();
      if (
        !(stream instanceof PDFRef) ||
        !(contents instanceof PDFArray) ||
        contents.get(contents.size() - 1) !== stream
      )
        throw new Error("The current draft label could not be verified.");
      contents.remove(contents.size() - 1);
      page.node.delete(mark);
      pdf.context.delete(stream);
    }
  }
  const last = pdf.getPage(pdf.getPageCount() - 1);
  const signature = await pdf.embedPng(signed.signature);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const when = new Date(signed.at).toLocaleString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: "Europe/London",
  });
  const opts = { size: 9, font: bold, color: ink };
  if (legacyReview)
    pdf.getPage(0).drawText("SIGNED REVIEW", { ...opts, x: 48, y: pdf.getPage(0).getHeight() - 36 });
  last.drawRectangle({
    x: 48,
    y: 64,
    width: last.getWidth() - 96,
    height: 146,
    borderWidth: 0.6,
    borderColor: rule,
  });
  last.drawText(legacyReview ? "Signed review" : "Assessor signature", { ...opts, x: 60, y: 185 });
  last.drawImage(signature, { x: 60, y: 104, width: 225, height: 67.5 });
  last.drawText("Signed on " + when, { x: 60, y: 81, size: 9, font, color: ink });
  return Buffer.from(await pdf.save());
}
