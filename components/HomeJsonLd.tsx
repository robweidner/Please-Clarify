import { homeJsonLd, jsonLdScript } from "@/lib/cloud/seo";
import type { BrandVariant } from "@/lib/cloud/brand";

export default function HomeJsonLd({ brand, host }: { brand: BrandVariant; host?: string | null }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdScript(homeJsonLd(brand, host)) }}
    />
  );
}
