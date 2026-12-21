import { endpoint } from "@/lib/fra-pilot/http";
import { preparePdf } from "@/lib/fra-pilot/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const POST = endpoint(preparePdf);
