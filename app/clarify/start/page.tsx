import type { Metadata } from "next";
import { headers } from "next/headers";
import Start from "@/components/clarify/Start";
import { clarifyMetadataFor, clarifyViewport } from "../metadata";

export const viewport = clarifyViewport;

export async function generateMetadata(): Promise<Metadata> {
  const base = clarifyMetadataFor((await headers()).get("host"));
  const title = "What do you keep asking? | Please Clarify";
  const description = "Tell us what you do. Get a question you can send to someone today.";
  const url = "/clarify/start";
  return {
    ...base,
    title,
    description,
    alternates: { canonical: url },
    openGraph: { ...base.openGraph, title, description, url },
    twitter: { ...base.twitter, title, description },
    referrer: "no-referrer",
    robots: { index: false, follow: false },
  };
}

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string | string[] }>;
}) {
  const { company } = await searchParams;
  return <Start company={typeof company === "string" ? company.trim().slice(0, 100) : ""} />;
}
