import { headers } from "next/headers";
import { robotsTxt } from "@/lib/cloud/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const host = (await headers()).get("host");
  return new Response(robotsTxt(host), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
