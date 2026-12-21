import { createHash } from "node:crypto";
import { PDFDocument, PDFName, PDFRef } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { markDraft, signReviewPdf } from "./signature";

async function example() {
  const pdf = await PDFDocument.create();
  for (const text of ["Cover", "Assessment", "Sign-off"]) pdf.addPage().drawText(text, { x: 50, y: 700 });
  const raw = await pdf.save();
  const bytes = await markDraft(raw);
  const png = await sharp({ create: { width: 600, height: 180, channels: 3, background: "#123456" } })
    .png()
    .toBuffer();
  const sign = {
    at: "2027-01-06T09:30:00Z",
    by: "test",
    name: "Practice assessor",
    pdfRevision: 2,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    signature: "data:image/png;base64," + png.toString("base64"),
  };
  return { bytes, raw, sign };
}
describe("Signed FRA PDF", () => {
  it("removes every draft label and keeps the preview pages", async () => {
    const { bytes, sign } = await example();
    const marker = PDFName.of("KSSDraftMark");
    const draft = await PDFDocument.load(bytes);
    const signed = await PDFDocument.load(await signReviewPdf(bytes, sign));
    expect(signed.getPageCount()).toBe(draft.getPageCount());
    for (const page of draft.getPages()) {
      const label = page.node.get(marker);
      expect(label).toBeInstanceOf(PDFRef);
      expect(signed.context.lookup(label as PDFRef)).toBeUndefined();
      expect(signed.getPage(draft.getPages().indexOf(page)).node.has(marker)).toBe(false);
    }
    expect(signed.getPage(2).node.Resources()?.get(PDFName.of("XObject"))).toBeDefined();
  });
  it("refuses a modified copy or unmarked preview", async () => {
    const { bytes, raw, sign } = await example();
    await expect(signReviewPdf(Buffer.concat([bytes, Buffer.from("changed")]), sign)).rejects.toThrow(
      "reviewed PDF changed",
    );
    const sha256 = createHash("sha256").update(raw).digest("hex");
    await expect(signReviewPdf(Buffer.from(raw), { ...sign, sha256 })).rejects.toThrow("draft label");
  });
});
