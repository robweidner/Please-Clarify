import { headers } from "next/headers";
import { sitemapXml } from "@/lib/cloud/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const host = (await headers()).get("host");
  return new Response(sitemapXml(host), {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}
