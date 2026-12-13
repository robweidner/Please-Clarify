"use client";
import { useLayoutEffect, useState } from "react";
import { CLARIFY_PALETTE, type BrandVariant } from "@/lib/cloud/brand";
import { BRAND_TITLE, NEUTRAL_THEME, NEUTRAL_TITLE, knownBrand } from "@/lib/answer-link";
import { useAnswerIcon } from "@/components/DocumentIcons";
import ClarifyAnswer from "@/components/clarify/ClarifyAnswer";
import NeutralAnswer from "@/components/neutral/NeutralAnswer";
import GrillAnswer from "./GrillAnswer";
import { useAnswerLink, type AnswerLink } from "./useAnswerLink";

// One answer link, three looks. A valid reply that names a brand the page knows gets that product's page,
// on either domain. Everything else is neutral: the first paint, a link that cannot be opened, a failed
// read, and a valid reply with no brand or an unknown one. The host never picks the look.

const BRAND_THEME: Record<BrandVariant, string> = { "grill-them": "#0b0a0a", "please-clarify": CLARIFY_PALETTE.paper };

// The brand of a link: the one that its valid reply names. A link that cannot be opened and a failed read
// have no brand, whatever else the state holds.
export function linkBrand(link: AnswerLink): BrandVariant | null {
  return link.unavailable || link.loadErr ? null : knownBrand(link.info?.brand_variant);
}

// The look for one state of a link. `focus` is true after the visitor pressed "Try again": the screen
// that then opens takes the focus, in each of the three looks.
export function AnswerView({ link, focus = false }: { link: AnswerLink; focus?: boolean }) {
  const brand = linkBrand(link);
  if (brand === "please-clarify") return <ClarifyAnswer link={link} focus={focus} />;
  if (brand === "grill-them") return <GrillAnswer link={link} focus={focus} />;
  return <NeutralAnswer link={link} focus={focus} />;
}

// The view, plus what lives outside it: the tab icon, the tab title and the browser color. All three are
// neutral until the brand is known, and they go back to neutral when the page moves to another link.
export function AnswerScreen({ link }: { link: AnswerLink }) {
  const brand = linkBrand(link);
  const [retried, setRetried] = useState(false);
  useAnswerIcon(brand);
  useLayoutEffect(() => {
    const title = brand ? BRAND_TITLE[brand] : NEUTRAL_TITLE;
    const theme = brand ? BRAND_THEME[brand] : NEUTRAL_THEME;
    const apply = () => {
      if (document.title !== title) document.title = title;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta && meta.getAttribute("content") !== theme) meta.setAttribute("content", theme);
    };
    apply();
    // The neutral title that the server sends can reach the head after this runs, so the head is watched.
    const head = new MutationObserver(apply);
    head.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["content"] });
    return () => head.disconnect();
  }, [brand]);

  const load = () => { setRetried(true); link.load(); };
  return <AnswerView link={{ ...link, load }} focus={retried} />;
}

export default function AnswerPage({ id, t }: { id: string; t: string }) {
  return <AnswerScreen link={useAnswerLink(id, t)} />;
}
