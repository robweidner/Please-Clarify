import { PREVIEW_BRAND, PREVIEW_DOMAIN, isPreviewFirstName, previewLines } from "./preview";

// The picture of a Please Clarify link preview: 1200 x 630, the mark and the name, one sentence and the
// domain. It takes a first name or nothing, so it cannot draw anything else about a Clarification.
// Text that is not one first name gives the anonymous picture. lib/cloud/answer-preview.tsx turns it into a PNG.

const LILAC = "#C8BBFF";
const INK = "#221744";

// The approved Please Clarify mark, unchanged.
// The approved art sets the heading this tight, in em.
const TRACKING = -0.055;

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 38"><path fill="#463dcf" d="M0 15Q0 0 18 0q18 0 18 15T18 30H8L1 36l1-14Z"/><path fill="#fa603a" d="M52 21Q52 7 37 7T22 21Q22 34 37 34h8l6 4-1-10Z"/><path d="M22 21Q22 8 34 7Q41 23 24 29Z" fill="#211844"/><circle cx="14" cy="14" r="3" fill="#fff"/><circle cx="41" cy="20" r="3" fill="#fff"/></svg>`;
const MARK_URI = `data:image/svg+xml,${encodeURIComponent(MARK)}`;

export function PreviewCard({ firstName }: { firstName?: string | null }) {
  const name = isPreviewFirstName(firstName) ? firstName : null;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "76px 84px", background: LILAC, color: INK, fontFamily: "DM Sans", fontWeight: 800 }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MARK_URI} width={66} height={48} alt="" />
        <div style={{ display: "flex", marginLeft: 13, fontSize: 48, fontWeight: 900, lineHeight: 1.2, letterSpacing: -0.0625 * 48 }}>{PREVIEW_BRAND}</div>
      </div>
      {/* A name that is wider than the line breaks onto the next line. It never runs off the picture. */}
      <div style={{ display: "flex", flexDirection: "column", fontSize: 98, lineHeight: 1.02, letterSpacing: TRACKING * 98, wordBreak: "break-word" }}>
        {previewLines(name).map((line) => (
          <div key={line} style={{ display: "flex" }}>{line}</div>
        ))}
      </div>
      <div style={{ display: "flex", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 31, lineHeight: 1.4 }}>{PREVIEW_DOMAIN}</div>
    </div>
  );
}
