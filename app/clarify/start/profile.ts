"use server";

import { companyProfile } from "@/lib/cloud/company-profile";

export async function lookupCompany(name: string) {
  return typeof name === "string" && name.length <= 100 ? companyProfile(name) : null;
}
