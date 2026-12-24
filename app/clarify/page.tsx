import { headers } from "next/headers";
import BrandLanding from "@/components/BrandLanding";
import HomeJsonLd from "@/components/HomeJsonLd";
import { assignedSample } from "@/lib/clarify/assigned";
import { isClarifyHost } from "@/lib/cloud/brand";
import { clarifyMetadataFor, clarifyViewport } from "./metadata";

export const viewport = clarifyViewport;

export async function generateMetadata() {
  return clarifyMetadataFor((await headers()).get("host"));
}

export default async function Clarify() {
  const host = (await headers()).get("host");
  const clarifyHost = isClarifyHost(host);
  return (
    <>
      <HomeJsonLd brand="please-clarify" host={host} />
      <BrandLanding variant="please-clarify" sample={await assignedSample()} clarifyHost={clarifyHost} />
    </>
  );
}
