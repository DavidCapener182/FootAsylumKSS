import { readFile } from "node:fs/promises";
import path from "node:path";
import { visitChapters } from "./visit-chapters";

const assets = new Set(["visit-guide.pdf", ...visitChapters.map(chapter => `${chapter.id}.mp4`)]);

// Safari asks for a few bytes first and seeks with a second range request.
// Each chapter is a separate, compact file, loaded only on request.
export function guideResponse(bytes: Uint8Array, file: string, range: string | null) {
  const size = bytes.length;
  const headers = new Headers({
    "Content-Type": file.endsWith(".pdf") ? "application/pdf" : "video/mp4",
    "Content-Disposition": `inline; filename="${file}"`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  let first = 0,
    last = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
    const unsatisfied = () => {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    };
    if (!match || !(match[1] || match[2])) return unsatisfied();
    if (!match[1]) first = Math.max(0, size - Number(match[2]));
    else {
      first = Number(match[1]);
      if (match[2]) last = Math.min(last, Number(match[2]));
    }
    if (first > last) return unsatisfied();
    headers.set("Content-Range", `bytes ${first}-${last}/${size}`);
  }
  headers.set("Content-Length", String(last - first + 1));
  return new Response(new Uint8Array(bytes.subarray(first, last + 1)), {
    headers,
    status: range ? 206 : 200,
  });
}

export async function visitGuideMedia(file: string, range: string | null) {
  if (!assets.has(file)) return new Response(null, { status: 404 });
  const bytes = await readFile(path.join(process.cwd(), "docs/admin-guides/audit-studio", file));
  return guideResponse(bytes, file, range);
}
