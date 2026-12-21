import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { StudioError, uuid } from "@/lib/audit-studio/server";
import { requireFraReviewer } from "./server";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
type Context = { params: { id: string } };
type Handler = (id: string, value: unknown, user: Awaited<ReturnType<typeof requireFraReviewer>>) => Promise<unknown>;
export function endpoint(handle: Handler) {
  return async (req: NextRequest, { params }: Context) => {
    try {
      const user = await requireFraReviewer();
      const id = uuid.parse(params.id);
      if (req.headers.get("origin") !== req.nextUrl.origin)
        throw new StudioError("Request origin was not accepted.", 403);
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        throw new StudioError("Expected JSON.", 415);
      const limit = 3 * 1024 * 1024;
      if (Number(req.headers.get("content-length")) > limit)
        throw new StudioError("This review is too large. Shorten the notes and retry.", 413);
      const raw = await req.text();
      if (Buffer.byteLength(raw) > limit)
        throw new StudioError("This review is too large. Shorten the notes and retry.", 413);
      let input;
      try {
        input = JSON.parse(raw);
      } catch {
        throw new StudioError("Invalid request.");
      }
      return NextResponse.json(await handle(id, input, user), { headers });
    } catch (e) {
      if (e instanceof StudioError)
        return NextResponse.json({ error: e.message }, { status: e.status, headers });
      if (e instanceof ZodError)
        return NextResponse.json(
          { error: "Check the assessment details, dates and attachment references." },
          { status: 422, headers },
        );
      console.error("FRA review failed", e instanceof Error ? e.name : "unknown");
      return NextResponse.json(
        { error: "The assessment could not be processed. Check your connection and try again." },
        { status: 500, headers },
      );
    }
  };
}
