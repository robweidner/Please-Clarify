import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PREVIEW_SIZE } from "@/lib/clarify/preview";
import { PreviewCard } from "@/lib/clarify/preview-card";

// The image of a Please Clarify link preview. /a/<id>/opengraph-image and /a/<id>/twitter-image serve it on
// a pleaseclarify.* host. It draws a first name or nothing (lib/clarify/preview-card.tsx). The routes get
// that name from lib/cloud/preview-name.ts, which gives one only when the asker allowed it.

// The image renderer takes only static font files, so assets/fonts holds them with their licenses.
// The fonts load on first use, so a Grill Them image request never reads them.
const sansDir = join(process.cwd(), "assets/fonts/dm-sans");
const monoDir = join(process.cwd(), "assets/fonts/ibm-plex-mono");
type Fonts = NonNullable<NonNullable<ConstructorParameters<typeof ImageResponse>[1]>["fonts"]>;
let fontsLoad: Promise<Fonts> | undefined;
function loadFonts(): Promise<Fonts> {
  fontsLoad ??= Promise.all([
    readFile(join(sansDir, "DMSans-ExtraBold.ttf")),
    readFile(join(sansDir, "DMSans-Black.ttf")),
    readFile(join(monoDir, "IBMPlexMono-Bold.ttf")),
  ]).then(([heading, wordmark, mono]) => [
    { name: "DM Sans", data: heading, weight: 800 as const, style: "normal" as const },
    { name: "DM Sans", data: wordmark, weight: 900 as const, style: "normal" as const },
    { name: "IBM Plex Mono", data: mono, weight: 700 as const, style: "normal" as const },
  ]);
  return fontsLoad;
}

export async function answerPreviewImage(firstName?: string | null) {
  return new ImageResponse(<PreviewCard firstName={firstName} />, { ...PREVIEW_SIZE, fonts: await loadFonts() });
}
