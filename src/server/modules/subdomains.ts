import dns from "node:dns/promises";
import type { DnsHistoryEntry, IpProfile, SubdomainDetail } from "../../shared/types.js";
import { fetchJson, fetchText, normalizeTarget, processInChunks, unique } from "../utils.js";
import { identifyKnownProvider, isAnycastCdnIp } from "./providers.js";

const ENTERPRISE_WORDLIST = [
  "www", "mail", "webmail", "smtp", "imap", "pop", "mx", "autodiscover", "autoconfig",
  "cpanel", "whm", "plesk", "ftp", "sftp", "vpn", "remote", "rdp", "citrix", "owa",
  "exchange", "api", "app", "portal", "admin", "panel", "dashboard", "auth", "sso",
  "login", "id", "dev", "stage", "staging", "test", "qa", "uat", "beta", "demo",
  "docs", "status", "monitor", "grafana", "jenkins", "gitlab", "git", "jira",
  "confluence", "cdn", "static", "assets", "media", "files", "shop", "store",
  "blog", "crm", "erp", "direct", "origin", "ns1", "ns2"
];

const classifySubdomain = (hostname: string, domain: string): SubdomainDetail["category"] => {
  const prefix = hostname.replace(new RegExp(`\\.?${domain.replace(/\./g, "\\.")}$`, "i"), "").toLowerCase();
  if (/mail|smtp|imap|pop|mx|owa|exchange|autodiscover|autoconfig/.test(prefix)) return "Email";
  if (/admin|cpanel|whm|plesk|panel|dashboard|manage|auth|sso|login|portal/.test(prefix)) return "Admin / Panel";
  if (/api|dev|stage|staging|test|qa|uat|beta|demo|git|jenkins|jira|confluence|grafana/.test(prefix)) return "API / Dev";
  if (/vpn|remote|rdp|citrix|gateway|ssh|bastion/.test(prefix)) return "VPN / Remote";
  if (/cdn|static|assets|media|img|images|files|download|s3/.test(prefix)) return "CDN / Assets";
  if (/^ns\d*$|^dns|direct|origin|ftp|sftp|monitor|status/.test(prefix)) return "Infrastructură";
  return "Web / App";
};

const cleanSub = (raw: string, normDomain: string): string | undefined => {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\*\./, "")
    .replace(/\.$/, "");
  if (!cleaned || cleaned === normDomain || !cleaned.endsWith(`.${normDomain}`)) return undefined;
  if (!/^[a-z0-9.-]+$/.test(cleaned)) return undefined;
  return cleaned;
};

const fetchOtxSubdomains = async (domain: string, timeoutMs: number): Promise<string[]> => {
  try {
    const res = await fetchJson<{ passive_dns?: Array<{ hostname?: string }> }>(
      `https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(domain)}/passive_dns`,
      Math.min(timeoutMs, 4500)
    );
    return unique(
      (res.passive_dns ?? [])
        .map((r) => (r.hostname ? cleanSub(r.hostname, domain) : undefined))
        .filter((s): s is string => Boolean(s))
    );
  } catch {
    return [];
  }
};

const fetchAnubisSubdomains = async (domain: string, timeoutMs: number): Promise<string[]> => {
  try {
    const res = await fetchJson<string[]>(
      `https://jldc.me/anubis/subdomains/${encodeURIComponent(domain)}`,
      Math.min(timeoutMs, 4500)
    );
    if (!Array.isArray(res)) return [];
    return unique(res.map((s) => cleanSub(s, domain)).filter((s): s is string => Boolean(s)));
  } catch {
    return [];
  }
};

const fetchHackerTargetSubdomains = async (domain: string, timeoutMs: number): Promise<string[]> => {
  try {
    const text = await fetchText(
      `https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(domain)}`,
      Math.min(timeoutMs, 4500)
    );
    if (!text || text.includes("API count exceeded") || text.toLowerCase().includes("error")) return [];
    return unique(
      text
        .split("\n")
        .map((line) => cleanSub(line.split(",")[0] ?? "", domain))
        .filter((s): s is string => Boolean(s))
    );
  } catch {
    return [];
  }
};

const probeWordlistSubdomains = async (domain: string): Promise<string[]> => {
  const results = await processInChunks(ENTERPRISE_WORDLIST, 15, async (word) => {
    const host = `${word}.${domain}`;
    try {
      const a = await dns.resolve4(host);
      if (a.length) return host;
    } catch {
      try {
        const cname = await dns.resolveCname(host);
        if (cname.length) return host;
      } catch {
        // ignore
      }
    }
    return undefined;
  });
  return unique(results.filter((s): s is string => Boolean(s)));
};

const extractHistorySubdomains = (domain: string, history: DnsHistoryEntry[]): string[] => {
  const found: string[] = [];
  const regex = new RegExp(`([a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.${domain.replace(/\./g, "\\.")})`, "gi");
  for (const h of history) {
    const matches = (h.value || "").match(regex);
    if (matches) {
      for (const m of matches) {
        const c = cleanSub(m, domain);
        if (c) found.push(c);
      }
    }
  }
  return unique(found);
};

const lightHttpProbe = async (host: string): Promise<{ status?: number; title?: string; server?: string }> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`https://${host}`, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; DomainASM-OSINT/1.0)" }
    });
    clearTimeout(timer);
    const server = res.headers.get("server") || undefined;
    const text = (await res.text()).slice(0, 12000);
    const title = text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim().slice(0, 80);
    return { status: res.status, title, server };
  } catch {
    clearTimeout(timer);
    return {};
  }
};

export const collectDetailedSubdomains = async (params: {
  domain: string;
  ctSubdomains: string[];
  historyEntries: DnsHistoryEntry[];
  existingIps: IpProfile[];
  rootIsBehindCdn: boolean;
  timeoutMs: number;
}): Promise<{ allSubdomains: string[]; details: SubdomainDetail[] }> => {
  const norm = normalizeTarget(params.domain);

  // 1. Multi-source parallel discovery
  const [otxSubs, anubisSubs, htSubs, bruteSubs] = await Promise.all([
    fetchOtxSubdomains(norm, params.timeoutMs),
    fetchAnubisSubdomains(norm, params.timeoutMs),
    fetchHackerTargetSubdomains(norm, params.timeoutMs),
    probeWordlistSubdomains(norm)
  ]);

  const histSubs = extractHistorySubdomains(norm, params.historyEntries);
  const ctSubs = unique(params.ctSubdomains.map((s) => cleanSub(s, norm)).filter((s): s is string => Boolean(s)));

  // Track discovery sources per subdomain
  const sourceMap = new Map<string, Set<string>>();
  const register = (list: string[], label: string) => {
    for (const s of list) {
      const set = sourceMap.get(s) ?? new Set<string>();
      set.add(label);
      sourceMap.set(s, set);
    }
  };

  register(ctSubs, "CT");
  register(otxSubs, "OTX");
  register(anubisSubs, "Anubis");
  register(htSubs, "HackerTarget");
  register(histSubs, "Istoric DNS");
  register(bruteSubs, "DNS Live");

  const allSubdomains = Array.from(sourceMap.keys()).sort((a, b) => {
    // Prioritize subdomains seen in DNS Live or multiple sources
    const aScore = (sourceMap.get(a)?.has("DNS Live") ? 10 : 0) + (sourceMap.get(a)?.size ?? 0);
    const bScore = (sourceMap.get(b)?.has("DNS Live") ? 10 : 0) + (sourceMap.get(b)?.size ?? 0);
    if (bScore !== aScore) return bScore - aScore;
    return a.localeCompare(b);
  });

  const ipMap = new Map(params.existingIps.map((p) => [p.ip, p]));

  // 2. Enrich up to 45 subdomains in parallel (DNS A + CNAME)
  const targetList = allSubdomains.slice(0, 45);
  const resolved: SubdomainDetail[] = await processInChunks(targetList, 12, async (hostname): Promise<SubdomainDetail> => {
    const [ips, cnames] = await Promise.all([
      dns.resolve4(hostname).catch(() => [] as string[]),
      dns.resolveCname(hostname).catch(() => [] as string[])
    ]);
    const cname = cnames[0]?.toLowerCase().replace(/\.$/, "");
    const firstIpProfile = ips.map((ip) => ipMap.get(ip)).find(Boolean);

    const providerFromCname = identifyKnownProvider(cname);
    const providerFromIp = firstIpProfile
      ? identifyKnownProvider(firstIpProfile.ripeDescr) ||
        identifyKnownProvider(firstIpProfile.asn.org) ||
        firstIpProfile.asn.org
      : undefined;

    const provider = providerFromCname || providerFromIp;
    const isCdn = Boolean(
      (firstIpProfile && isAnycastCdnIp(firstIpProfile)) ||
        /cloudflare|cloudfront|fastly|akamai|incapsula|imperva|sucuri|bunny/i.test(`${cname ?? ""} ${provider ?? ""}`)
    );

    const category = classifySubdomain(hostname, norm);
    const isDirectOriginCandidate = Boolean(
      ips.length > 0 &&
        !isCdn &&
        !/google|microsoft|outlook/i.test(provider ?? "") &&
        (params.rootIsBehindCdn || category === "Email" || category === "Admin / Panel" || category === "Infrastructură")
    );

    const danglingCname = Boolean(
      cname &&
        ips.length === 0 &&
        /azurewebsites|herokuapp|github\.io|s3\.amazonaws|cloudfront|pantheonsite|wpengine|myshopify|ghost\.io|zendesk/i.test(cname)
    );

    return {
      hostname,
      category,
      ips,
      cname,
      provider,
      asn: firstIpProfile?.asn.asn ? `AS${firstIpProfile.asn.asn}` : undefined,
      isCdn,
      isDirectOriginCandidate,
      danglingCname,
      sources: Array.from(sourceMap.get(hostname) ?? [])
    };
  });

  // 3. Light parallel HTTP probe on top 18 active web/admin/api subdomains
  const httpCandidates = resolved
    .filter((d) => d.ips.length > 0 && d.category !== "Email")
    .slice(0, 18);

  await processInChunks(httpCandidates, 6, async (detail) => {
    const res = await lightHttpProbe(detail.hostname);
    detail.httpStatus = res.status;
    detail.httpTitle = res.title;
    detail.httpServer = res.server;
    if (!detail.provider && res.server) {
      const p = identifyKnownProvider(res.server);
      if (p) detail.provider = p;
    }
    if (/cloudflare|cloudfront|fastly|akamai|incapsula|imperva|sucuri/i.test(res.server ?? "")) {
      detail.isCdn = true;
      detail.isDirectOriginCandidate = false;
    }
  });

  // Sort: Active + Direct Origin first, then active, then passive-only
  resolved.sort((a, b) => {
    if (a.isDirectOriginCandidate !== b.isDirectOriginCandidate) return a.isDirectOriginCandidate ? -1 : 1;
    if ((a.ips.length > 0) !== (b.ips.length > 0)) return a.ips.length > 0 ? -1 : 1;
    return a.hostname.localeCompare(b.hostname);
  });

  return { allSubdomains, details: resolved };
};
