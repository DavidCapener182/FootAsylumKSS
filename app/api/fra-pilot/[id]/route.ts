import { endpoint } from "@/lib/fra-pilot/http";
import { saveDraft } from "@/lib/fra-pilot/server";
import { signReview } from "@/lib/fra-pilot/approval";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const PATCH = endpoint(async (id, value) => {
  const { revision } = await saveDraft(id, value);
  return { revision };
});
export const POST = endpoint(signReview);
