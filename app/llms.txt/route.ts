import { headers } from "next/headers";
import { llmsTxt } from "@/lib/cloud/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const host = (await headers()).get("host");
  return new Response(llmsTxt(host), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
