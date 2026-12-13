import { answerPreviewImage } from "@/lib/cloud/answer-preview";
import { previewFirstName } from "@/lib/clarify/preview";
import { reviewOpen } from "../states";

// The Please Clarify link preview image, for review on any host: /a/review/link-preview.
// ?name=<first name> shows the named form, which no answer link uses yet. The name must pass the same
// rule as a stored one. reviewOpen in ../states says where this image is open. Every other server
// answers 404 here, before it reads ?name=.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!reviewOpen()) return new Response("Not found", { status: 404 });
  const name = new URL(request.url).searchParams.get("name");
  return answerPreviewImage(name ? previewFirstName(name, true) : null);
}
