import type { HttpProfile, WebOsintProfile } from "../../shared/types.js";
import { normalizeTarget, unique } from "../utils.js";

const safeFetchText = async (url: string, timeoutMs: number): Promise<string | undefined> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; DomainASM-OSINT/1.0)" }
    });
    if (!res.ok) return undefined;
    return (await res.text()).slice(0, 150000);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
};

const formatWaybackDate = (ts?: string): string | undefined => {
  if (!ts || ts.length < 8) return undefined;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
};

const fetchWaybackSummary = async (domain: string, timeoutMs: number): Promise<WebOsintProfile["wayback"]> => {
  const norm = normalizeTarget(domain);
  const t = Math.min(timeoutMs, 5000);
  try {
    const [firstText, lastText] = await Promise.all([
      safeFetchText(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(norm)}&output=json&limit=1&fl=timestamp&filter=statuscode:200`, t),
      safeFetchText(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(norm)}&output=json&limit=-1&fl=timestamp&filter=statuscode:200`, t)
    ]);

    const parseTs = (raw?: string) => {
      if (!raw) return undefined;
      try {
        const rows = JSON.parse(raw);
        if (Array.isArray(rows) && rows.length > 1 && Array.isArray(rows[1])) {
          return String(rows[1][0]);
        }
      } catch {}
      return undefined;
    };

    const firstTs = parseTs(firstText);
    const lastTs = parseTs(lastText);

    if (!firstTs && !lastTs) {
      return { available: false };
    }

    return {
      available: true,
      firstCapture: formatWaybackDate(firstTs),
      lastCapture: formatWaybackDate(lastTs),
      archiveUrl: `https://web.archive.org/web/*/${norm}`
    };
  } catch {
    return { available: false };
  }
};

const parseSecurityTxt = (text?: string): WebOsintProfile["securityTxt"] => {
  if (!text || !/contact:/i.test(text)) return { found: false, contacts: [] };
  const contacts: string[] = [];
  let policy: string | undefined;
  let encryption: string | undefined;

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf(":");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).toLowerCase();
    const val = trimmed.slice(idx + 1).trim();
    if (key === "contact" && val) contacts.push(val);
    if (key === "policy" && val && !policy) policy = val;
    if (key === "encryption" && val && !encryption) encryption = val;
  }

  return { found: contacts.length > 0, contacts: unique(contacts).slice(0, 5), policy, encryption };
};

const parseRobotsTxt = (text?: string): WebOsintProfile["robotsTxt"] => {
  if (!text || text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
    return { found: false, disallowedPaths: [], sitemaps: [], cmsHints: [] };
  }
  const disallowedPaths: string[] = [];
  const sitemaps: string[] = [];
  const cmsHints: string[] = [];

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (/^disallow:/i.test(trimmed)) {
      const p = trimmed.replace(/^disallow:/i, "").trim();
      if (p && p !== "/") disallowedPaths.push(p);
    } else if (/^sitemap:/i.test(trimmed)) {
      const s = trimmed.replace(/^sitemap:/i, "").trim();
      if (s) sitemaps.push(s);
    }
  }

  const joined = disallowedPaths.join(" ").toLowerCase();
  if (joined.includes("wp-admin") || joined.includes("wp-includes")) cmsHints.push("WordPress");
  if (joined.includes("/administrator/")) cmsHints.push("Joomla");
  if (joined.includes("/catalogsearch/") || joined.includes("/checkout/")) cmsHints.push("Magento / eCommerce");
  if (joined.includes("/cart") && joined.includes("/checkouts")) cmsHints.push("Shopify");

  return {
    found: disallowedPaths.length > 0 || sitemaps.length > 0 || /user-agent:/i.test(text),
    disallowedPaths: unique(disallowedPaths).slice(0, 15),
    sitemaps: unique(sitemaps).slice(0, 5),
    cmsHints: unique(cmsHints)
  };
};

const parseSitemap = (text?: string): WebOsintProfile["sitemap"] => {
  if (!text || (!text.includes("<urlset") && !text.includes("<sitemapindex"))) {
    return { found: false, urlCount: 0 };
  }
  const locs = text.match(/<loc>/gi);
  const lastMods = Array.from(text.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi))
    .map((m) => m[1].trim().split("T")[0])
    .filter(Boolean)
    .sort()
    .reverse();

  return {
    found: true,
    urlCount: locs ? locs.length : 0,
    lastModified: lastMods[0]
  };
};

const parseHumansTxt = (text?: string): WebOsintProfile["humansTxt"] => {
  if (!text || text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
    return { found: false, credits: [] };
  }
  const credits: string[] = [];
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("/*")) continue;
    if (/^(team|developer|agency|design|site|twitter|contact|from|author|company|studio|webmaster)\s*:/i.test(t)) {
      credits.push(t.slice(0, 100));
    }
  }
  const found = credits.length > 0 || (text.length > 15 && text.length < 4000 && /team|site|developer|thanks/i.test(text));
  return {
    found,
    snippet: found ? text.trim().slice(0, 280) : undefined,
    credits: unique(credits).slice(0, 6)
  };
};

const parseAdsTxt = (text?: string): WebOsintProfile["adsTxt"] => {
  if (!text || text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
    return { found: false, publishers: [] };
  }
  const publishers: Array<{ network: string; publisherId: string; relation?: string }> = [];
  const seen = new Set<string>();
  for (const line of text.split("\n")) {
    const clean = line.split("#")[0]?.trim();
    if (!clean || !clean.includes(",")) continue;
    const parts = clean.split(",").map((p) => p.trim());
    if (parts.length >= 2 && parts[0].includes(".") && parts[1]) {
      const key = `${parts[0].toLowerCase()}|${parts[1]}`;
      if (!seen.has(key)) {
        seen.add(key);
        publishers.push({
          network: parts[0].toLowerCase(),
          publisherId: parts[1],
          relation: parts[2]?.toUpperCase()
        });
      }
    }
  }
  return { found: publishers.length > 0, publishers: publishers.slice(0, 25) };
};

export const collectWebOsint = async (
  domain: string,
  httpProfiles: HttpProfile[],
  timeoutMs: number
): Promise<WebOsintProfile> => {
  const norm = normalizeTarget(domain);
  const t = Math.min(timeoutMs, 3500);
  const baseUrl = `https://${norm}`;

  const [wayback, secTxtRaw, robotsRaw, sitemapRaw, humansRaw, adsRaw] = await Promise.all([
    fetchWaybackSummary(norm, timeoutMs),
    safeFetchText(`${baseUrl}/.well-known/security.txt`, t),
    safeFetchText(`${baseUrl}/robots.txt`, t),
    safeFetchText(`${baseUrl}/sitemap.xml`, t),
    safeFetchText(`${baseUrl}/humans.txt`, t),
    safeFetchText(`${baseUrl}/ads.txt`, t)
  ]);

  const thirdParty = {
    payments: unique(httpProfiles.flatMap((h) => h.thirdPartyServices?.payments ?? [])),
    crmChat: unique(httpProfiles.flatMap((h) => h.thirdPartyServices?.crmChat ?? [])),
    analytics: unique([
      ...httpProfiles.flatMap((h) => h.thirdPartyServices?.analytics ?? []),
      ...httpProfiles.flatMap((h) => h.trackingIds ?? [])
    ]),
    assetCdns: unique(httpProfiles.flatMap((h) => h.assetCdns ?? []))
  };

  return {
    wayback,
    securityTxt: parseSecurityTxt(secTxtRaw),
    robotsTxt: parseRobotsTxt(robotsRaw),
    sitemap: parseSitemap(sitemapRaw),
    humansTxt: parseHumansTxt(humansRaw),
    adsTxt: parseAdsTxt(adsRaw),
    thirdParty
  };
};
