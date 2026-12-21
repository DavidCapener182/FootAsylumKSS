import { describe, expect, it } from "vitest";
import { guideResponse, visitGuideMedia } from "./guide-media";
import { visitChapters } from "./visit-chapters";

describe("Visit guide media", () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  it.each([
    ["bytes=0-1", "bytes 0-1/5", [1, 2]],
    ["bytes=2-", "bytes 2-4/5", [3, 4, 5]],
    ["bytes=-2", "bytes 3-4/5", [4, 5]],
    ["bytes=4-99", "bytes 4-4/5", [5]],
  ] as const)("supports media seeking for %s", async (range, expected, data) => {
    const res = guideResponse(bytes, "staff.mp4", range);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(expected);
    expect(res.headers.get("content-length")).toBe(String(data.length));
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual(data);
  });

  it.each(["bytes=-0", "bytes=6-", "bytes=2-0", "bytes=0-1,2-4", "bytes=-", "other=1-2"])(
    "rejects invalid or unsupported ranges for %s",
    range => {
      const res = guideResponse(bytes, "staff.mp4", range);
      expect(res.status).toBe(416);
      expect(res.headers.get("content-range")).toBe("bytes */5");
    },
  );

  it("only serves the named training files", async () => {
    expect((await visitGuideMedia("../other.pdf", null)).status).toBe(404);
    expect((await visitGuideMedia("recording.mp4", null)).status).toBe(404);
    const pdf = await visitGuideMedia("visit-guide.pdf", null);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
  });

  it.each(visitChapters)("includes the $id video with the app", async ({ id }) => {
    const res = await visitGuideMedia(`${id}.mp4`, "bytes=0-7");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("cache-control")).toContain("private");
    expect(Number(res.headers.get("content-range")?.split("/")[1])).toBeLessThan(4_000_000);
    expect(new TextDecoder().decode((await res.arrayBuffer()).slice(4))).toBe("ftyp");
  });
});
