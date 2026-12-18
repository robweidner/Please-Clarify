import { lookup } from "node:dns/promises";
import { Agent, request } from "undici";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";

export function domain(raw: string) {
  const host = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
  if (
    host.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
  )
    throw Error("domain");
  return host;
}

export async function research(input: string) {
  const host = domain(input);
  // Pin TLS to a verified public IPv4 address. No alternate ports, redirects, cookies or subresources.
  const addresses = await lookup(host, { family: 4, all: true });
  if (
    !addresses.length ||
    addresses.some((a) => ipaddr.parse(a.address).range() !== "unicast")
  )
    throw Error("address");
  const agent = new Agent({
    connect: {
      family: 4,
      lookup: (_name, _options, done) => done(null, addresses[0].address, 4),
    },
    maxResponseSize: 500000,
  });
  try {
    const r = await request("https://" + host + "/", {
      dispatcher: agent,
      signal: AbortSignal.timeout(5500),
      headers: {
        accept: "text/html",
        "accept-encoding": "identity",
        "user-agent": "RobWeidnerDiscovery/1.0",
      },
    });
    if (
      r.statusCode !== 200 ||
      !String(r.headers["content-type"]).includes("text/html")
    )
      throw Error("unavailable");
    const $ = load(await r.body.text());
    $("script,style,noscript,template,nav,footer,form,svg,[hidden]").remove();
    return $("title,h1,h2,h3,p")
      .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get()
      .join("\n")
      .slice(0, 3800);
  } finally {
    await agent.destroy();
  }
}
