import type { BrandVariant } from "./brand";

export function brandIconPath(brand: BrandVariant, file: "favicon.ico" | "favicon.svg" | "180.png") {
  return `/brand-icons/${brand}-${file}`;
}
