import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveBrand } from "./brand";
import { brandIconPath } from "./brand-icons";

export async function serveBrandIcon(request: Request, file: "favicon.ico" | "180.png") {
  const brand = resolveBrand({ host: request.headers.get("host") });
  const bytes = await readFile(join(process.cwd(), "public", brandIconPath(brand, file)));

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file === "favicon.ico" ? "image/x-icon" : "image/png",
      "Cache-Control": "no-store",
    },
  });
}
