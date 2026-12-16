import { topicFor, type Profile } from "@/lib/clarify/start";

// Only an operator can add a public homepage. Never fetch a URL supplied by a visitor.
// Discard the page text. A failed lookup leaves the role-based interview intact.
export async function companyProfile(
  company: string,
  sites = process.env.CLARIFY_START_SITES || "",
  load = (url: string) =>
    fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(2500),
      next: { revalidate: 86400 },
    }),
): Promise<Profile | null> {
  const name = company
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
  if (!name) return null;
  const site = sites
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .find(
      (domain) =>
        /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(domain) &&
        (name === domain || name.replaceAll(" ", "") === domain.split(".")[0]),
    );
  if (!site) return null;
  try {
    const page = await load("https://" + site + "/");
    if (!page.ok) return null;
    const head = (await page.text()).slice(0, 64000).split(/<\/head>/i)[0];
    const title = head.match(/<title[^>]*>([^<]*)/i)?.[1] || "";
    const description =
      head.match(/<meta\s+(?:name|property)=["'](?:og:)?description["']\s+content=["']([^"']*)/i)?.[1] || "";
    const text = title + " " + description;
    const topic = topicFor(text);
    return topic ? { site, topic, supabase: /\bsupabase\b/i.test(text) } : null;
  } catch {
    return null;
  }
}
