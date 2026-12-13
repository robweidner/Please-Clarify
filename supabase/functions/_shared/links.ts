// Where an answer link points. The grill function builds every answer link with this file.
// Each function takes the value of BASE_URL from its caller. None reads the environment, so a caller
// that passes no address gets the hosted default and never a value from another place.

// The hosted web app has two addresses, one for each product.
export const GRILL_SITE = "https://grillthem.app";
export const CLARIFY_SITE = "https://pleaseclarify.com";
const HOSTED_GRILL_HOSTS = new Set(["grillthem.app", "www.grillthem.app"]);

// The address of the web app: BASE_URL, or the hosted Grill Them address when it is not set.
export function siteBase(baseUrl: string | undefined) {
  return (baseUrl ?? "").trim().replace(/\/+$/, "") || GRILL_SITE;
}

function isHostedGrill(base: string) {
  try {
    const url = new URL(base);
    return url.protocol === "https:" && !url.port && HOSTED_GRILL_HOSTS.has(url.hostname) && url.pathname === "/";
  } catch {
    return false;
  }
}

// The site that shows the answer page of a clarification.
// A Please Clarify clarification opens on pleaseclarify.com when the web app is the hosted one.
// A deployment with its own BASE_URL has one address, so both brands stay on it.
// Every other brand value, a missing one included, gets the address of the web app.
export function answerPageBase(brand: unknown, baseUrl: string | undefined) {
  const base = siteBase(baseUrl);
  return brand === "please-clarify" && isHostedGrill(base) ? CLARIFY_SITE : base;
}

// The link that the recipient opens. The answer token goes in the query, as before.
export function answerPageUrl(brand: unknown, id: string, token: string, baseUrl: string | undefined) {
  return `${answerPageBase(brand, baseUrl)}/a/${id}?t=${token}`;
}
