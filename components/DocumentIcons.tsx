"use client";

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation.js";
import type { BrandVariant } from "@/lib/cloud/brand";
import { brandIconPath } from "@/lib/cloud/brand-icons";

const AnswerIconContext = createContext<{
  brand: BrandVariant | null;
  setBrand: (brand: BrandVariant | null) => void;
} | null>(null);

export function DocumentIconProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<BrandVariant | null>(null);
  return <AnswerIconContext.Provider value={{ brand, setBrand }}>{children}</AnswerIconContext.Provider>;
}

export function useAnswerIcon(brand: BrandVariant | null) {
  const setBrand = useContext(AnswerIconContext)?.setBrand;
  useLayoutEffect(() => {
    setBrand?.(brand);
    return () => setBrand?.(null);
  }, [brand, setBrand]);
}

export function DocumentIcons({ pageBrand }: { pageBrand: BrandVariant }) {
  const pathname = usePathname();
  const answer = useContext(AnswerIconContext);
  // An answer link, or one of its review screens: the icon follows the brand of the reply, never the host.
  const brand = /^\/a\/(?:review\/)?[^/]+\/?$/.test(pathname) ? answer?.brand : pageBrand;

  // An explicit blank favicon prevents the browser from looking up its host-level default.
  if (!brand) {
    return <link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%201%201'/%3E" type="image/svg+xml" />;
  }

  return (
    <>
      <link rel="icon" href={brandIconPath(brand, "favicon.ico")} type="image/x-icon" sizes="16x16 32x32 48x48" />
      <link rel="icon" href={brandIconPath(brand, "favicon.svg")} type="image/svg+xml" sizes="any" />
      <link rel="apple-touch-icon" href={brandIconPath(brand, "180.png")} sizes="180x180" />
    </>
  );
}
