import { NextRequest, NextResponse } from "next/server";
import { resolveBrand } from "@/lib/cloud/brand";
import { setForwardHeaders } from "@/lib/cloud/caller-address";
import { clarifyRedirect } from "@/lib/cloud/domains";

// The create paths. The functions limit creation for each caller address.
const CREATE_PATHS = ["/api/grill", "/api/mcp"];

export async function proxy(request: NextRequest) {
  const { pathname, searchParams, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  if (CREATE_PATHS.includes(pathname)) {
    await setForwardHeaders(headers, {
      VERCEL: process.env.VERCEL,
      CALLER_ADDRESS_HEADER: process.env.CALLER_ADDRESS_HEADER,
      FORWARD_SECRET: process.env.FORWARD_SECRET,
    });
    return NextResponse.next({ request: { headers } });
  }
  const host = headers.get("host");

  if (pathname === "/app" || pathname.startsWith("/a/")) {
    // These pages use the host for their initial branding.
    headers.delete("x-brand-variant");
    return NextResponse.next({ request: { headers } });
  }

  if (pathname === "/clarify") {
    // On pleaseclarify.com the page has one address: the home page. grillthem.app follows the switch.
    const destination = clarifyRedirect(host, search);
    if (destination) return NextResponse.redirect(destination, 308);
  }

  const brand = resolveBrand({ host, pathname, searchBrand: searchParams.get("brand") });
  headers.set("x-brand-variant", brand);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("x-brand-variant", brand);
  return response;
}

export const config = { matcher: ["/", "/clarify/:path*", "/app", "/a/:id", "/a/review/:state", "/api/grill", "/api/mcp"] };
