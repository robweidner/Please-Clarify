import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { answerPreviewImage } from "@/lib/cloud/answer-preview";
import { isClarifyHost } from "@/lib/cloud/brand";

// The preview image of an answer link. It reads no record, so it shows the same picture with or without
// a valid token. Never render the question, the Asker or a Client here.
// The alt text below is for every host but pleaseclarify.*, where the page sets its own.
export const alt = "A quick question for you";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage() {
  // On a pleaseclarify.* host: the Please Clarify card, in its anonymous form.
  if (isClarifyHost((await headers()).get("host"))) return answerPreviewImage();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center",
          background: "radial-gradient(circle at 50% 0%, #4a3410 0%, #17130f 65%)", color: "#f5f1ee", textAlign: "center",
        }}
      >
        <div style={{ display: "flex", fontSize: 88, fontWeight: 700 }}>A quick question for you</div>
        <div style={{ display: "flex", fontSize: 40, color: "#fcd34d", marginTop: 28 }}>Takes 5 seconds — no sign-in required.</div>
      </div>
    ),
    size,
  );
}
