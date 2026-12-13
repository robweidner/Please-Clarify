"use client";
import type { BrandVariant } from "@/lib/cloud/brand";
import { answerBrand } from "@/lib/clarify/answer";
import { useAnswerIcon } from "@/components/DocumentIcons";
import ClarifyAnswer from "@/components/clarify/ClarifyAnswer";
import GrillAnswer from "./GrillAnswer";
import { useAnswerLink } from "./useAnswerLink";

// One answer link, two looks. The Clarification's own brand wins once the status API gives it. Until then,
// and for links the API does not give a brand for, the host the link was opened on decides.
export default function AnswerPage({ id, t, hostBrand }: { id: string; t: string; hostBrand: BrandVariant }) {
  const link = useAnswerLink(id, t);
  const brand = answerBrand(link.info?.brand_variant, hostBrand);
  useAnswerIcon(link.info || link.loadErr ? brand : null);

  return brand === "please-clarify"
    ? <ClarifyAnswer link={link} />
    : <GrillAnswer link={link} />;
}
