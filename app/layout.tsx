import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter, Newsreader } from "next/font/google";
import { DocumentIconProvider, DocumentIcons } from "@/components/DocumentIcons";
import { BRANDS, resolveBrand } from "@/lib/cloud/brand";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Display serif for the Please Clarify headings. Not preloaded, so the Grill Them page never downloads it.
const newsreader = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-newsreader", display: "swap", preload: false });

const { metaTitle: title, description } = BRANDS["grill-them"];

export const metadata: Metadata = {
  metadataBase: new URL("https://grillthem.app"),
  title,
  description,
  applicationName: "Grill Them",
  alternates: { canonical: "/" },
  openGraph: { title, description, type: "website", siteName: "Grill Them", url: "https://grillthem.app", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = { themeColor: "#0b0a0a" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const brand = requestHeaders.get("x-brand-variant") === "please-clarify"
    ? "please-clarify"
    : resolveBrand({ host: requestHeaders.get("host") });

  // Emit these in the initial head even when Next streams the page metadata.
  return (
    <DocumentIconProvider>
      <html lang="en" className={`${inter.variable} ${newsreader.variable}`}>
        <head><DocumentIcons pageBrand={brand} /></head>
        <body className="font-sans antialiased">{children}</body>
      </html>
    </DocumentIconProvider>
  );
}
