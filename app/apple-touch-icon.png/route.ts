import { serveBrandIcon } from "@/lib/cloud/serve-brand-icon";

export function GET(request: Request) {
  return serveBrandIcon(request, "180.png");
}
