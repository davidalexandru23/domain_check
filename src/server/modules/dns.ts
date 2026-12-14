import dns from "node:dns/promises";
import type { DnsRecordSet } from "../../shared/types.js";
import { normalizeTarget, processInChunks, runCommand, unique } from "../utils.js";

export const emptyDns = (): DnsRecordSet => ({
  a: [],
  aaaa: [],
  ns: [],
  mx: [],
  txt: [],
  caa: [],
  ptr: {},
  cnames: {},
  spf: { ips: [], includes: [], providers: [] },
  saasVerifications: [],
  dkimSelectors: [],
  dnssec: false,
  ttl: {},
  wildcard: false,
  zoneTransfer: "unknown",
  warnings: []
});

const safeResolve = async <T>(fn: () => Promise<T>, warning: string, warnings: string[]): Promise<T | undefined> => {
  try {
    return await fn();
  } catch (error) {
    warnings.push(`${warning}: ${error instanceof Error ? error.message : "failed"}`);
    return undefined;
  }
};

const SAAS_TXT_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /^google-site-verification=/i, name: "Google Search Console / Workspace" },
  { pattern: /^ms=ms\d+/i, name: "Microsoft 365" },
  { pattern: /^facebook-domain-verification=/i, name: "Meta / Facebook Business" },
  { pattern: /^apple-domain-verification=/i, name: "Apple Business" },
  { pattern: /^atlassian-domain-verification=/i, name: "Atlassian (Jira / Confluence)" },
  { pattern: /^adobe-idp-site-verification=/i, name: "Adobe" },
  { pattern: /^zoho-verification=/i, name: "Zoho" },
  { pattern: /^brevo-code:|sendinblue-code:/i, name: "Brevo (Sendinblue)" },
  { pattern: /^hubspot-developer-verification=/i, name: "HubSpot" },
  { pattern: /^shopify-verification=/i, name: "Shopify" },
  { pattern: /^cloudflare-verify=/i, name: "Cloudflare" },
  { pattern: /^docusign=/i, name: "DocuSign" },
  { pattern: /^stripe-verification=/i, name: "Stripe" },
  { pattern: /^mailchimp|mandrill_verify/i, name: "Mailchimp / Mandrill" },
  { pattern: /^miro-verification=/i, name: "Miro" },
  { pattern: /^slack-domain-verification=/i, name: "Slack" },
  { pattern: /^zoom_verify_/i, name: "Zoom" }
];

const parseSaasVerifications = (txtRecords: string[]): string[] => {
  const found: string[] = [];
  for (const record of txtRecords) {
    const trimmed = record.trim();
    for (const item of SAAS_TXT_PATTERNS) {
      if (item.pattern.test(trimmed)) found.push(item.name);
    }
  }
  return unique(found);
};

const extractSpfTokens = (spfRecord: string) => {
  const ips: string[] = [];
  const includes: string[] = [];
  const tokens = spfRecord.split(/\s+/);
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower.startsWith("ip4:")) {
      const ip = token.slice(4).split("/")[0].trim();
      if (ip) ips.push(ip);
    } else if (lower.startsWith("ip6:")) {
      const ip = token.slice(4).split("/")[0].trim();
      if (ip) ips.push(ip);
    } else if (lower.startsWith("include:")) {
      const inc = token.slice(8).trim().toLowerCase().replace(/\.$/, "");
      if (inc) includes.push(inc);
    }
  }
  return { ips: unique(ips), includes: unique(includes) };
};

const parseSpfWithIncludes = async (txtRecords: string[]) => {
  const raw = txtRecords.find((t) => t.toLowerCase().includes("v=spf1"));
  if (!raw) return { raw: undefined, ips: [], includes: [], providers: [] };

  const primary = extractSpfTokens(raw);
  const allIps = [...primary.ips];
  const allIncludes = [...primary.includes];

  // Resolve 1 level of SPF includes in parallel to catch delegated hosting IPs
  const includesToCheck = primary.includes.slice(0, 6);
  await Promise.all(
    includesToCheck.map(async (inc) => {
      try {
        const rows = await dns.resolveTxt(inc);
        const flat = rows.map((r) => r.join("")).find((t) => t.toLowerCase().includes("v=spf1"));
        if (flat) {
          const nested = extractSpfTokens(flat);
          // Only pull non-massive-range individual IPs from non-Google/Microsoft includes
          if (!/google|outlook|microsoft|spf\.protection/i.test(inc)) {
            allIps.push(...nested.ips.slice(0, 5));
          }
          allIncludes.push(...nested.includes);
        }
      } catch {
        // ignore unresolvable include
      }
    })
  );

  return {
    raw,
    ips: unique(allIps).slice(0, 15),
    includes: unique(allIncludes),
    providers: unique(primary.includes)
  };
};

export const resolveKeyCnames = async (domain: string, keys?: string[]): Promise<Record<string, string[]>> => {
  const norm = normalizeTarget(domain);
  const labels = keys ?? ["www", "mail", "webmail", "shop", "app", "cpanel", "ftp", "autodiscover", "autoconfig"];
  const cnames: Record<string, string[]> = {};
  await Promise.all(
    labels.map(async (label) => {
      const host = `${label}.${norm}`;
      try {
        const res = await dns.resolveCname(host);
        if (res.length) cnames[host] = res.map((v) => v.toLowerCase().replace(/\.$/, ""));
      } catch {
        // no CNAME
      }
    })
  );
  return cnames;
};

const fetchEmailSecurityExtensions = async (domain: string): Promise<DnsRecordSet["emailSecurity"]> => {
  const [bimiRows, mtaStsRows, tlsRptRows] = await Promise.all([
    dns.resolveTxt(`default._bimi.${domain}`).catch(() => undefined),
    dns.resolveTxt(`_mta-sts.${domain}`).catch(() => undefined),
    dns.resolveTxt(`_smtp._tls.${domain}`).catch(() => undefined)
  ]);

  const emailSecurity: NonNullable<DnsRecordSet["emailSecurity"]> = {};

  if (bimiRows?.length) {
    const raw = bimiRows.map((r) => r.join("")).find((t) => /v=BIMI1/i.test(t));
    if (raw) {
      const logoUrl = raw.match(/\bl=([^;\s]+)/i)?.[1];
      const authorityUrl = raw.match(/\ba=([^;\s]+)/i)?.[1];
      emailSecurity.bimi = { raw, logoUrl, authorityUrl };
    }
  }

  if (mtaStsRows?.length) {
    const raw = mtaStsRows.map((r) => r.join("")).find((t) => /v=STSv1/i.test(t));
    if (raw) {
      const id = raw.match(/\bid=([^;\s]+)/i)?.[1];
      let mode: string | undefined;
      let maxAge: number | undefined;
      const mx: string[] = [];
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`https://mta-sts.${domain}/.well-known/mta-sts.txt`, { signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) {
          const text = await res.text();
          for (const line of text.split("\n")) {
            const [k, v] = line.split(":").map((s) => s.trim());
            if (k === "mode") mode = v;
            else if (k === "max_age") maxAge = Number.parseInt(v, 10);
            else if (k === "mx" && v) mx.push(v);
          }
        }
      } catch {
        // ignore policy fetch errors
      }
      emailSecurity.mtaSts = { id, mode, maxAge, mx };
    }
  }

  if (tlsRptRows?.length) {
    const raw = tlsRptRows.map((r) => r.join("")).find((t) => /v=TLSRPTv1/i.test(t));
    if (raw) {
      const rua = raw.match(/\brua=([^;\s]+)/i)?.[1];
      emailSecurity.tlsRpt = { raw, rua };
    }
  }

  return emailSecurity;
};

export const getDnsDeepScan = async (target: string, cnameLabels?: string[]): Promise<DnsRecordSet> => {
  const domain = normalizeTarget(target);
  const result = emptyDns();
  const wildcardName = `wildcard-check-${Date.now().toString(36)}.${domain}`;

  const [aRes, aaaaRes, nsRes, mxRes, txtRes, dmarcRes, soaRes, caaRes, dsRes, wildcardRes, cnamesRes, emailSecRes] = await Promise.all([
    safeResolve(() => dns.resolve4(domain), "a lookup", result.warnings),
    safeResolve(() => dns.resolve6(domain), "aaaa lookup", result.warnings),
    safeResolve(() => dns.resolveNs(domain), "ns lookup", result.warnings),
    safeResolve(() => dns.resolveMx(domain), "mx lookup", result.warnings),
    safeResolve(() => dns.resolveTxt(domain), "txt lookup", result.warnings),
    safeResolve(() => dns.resolveTxt(`_dmarc.${domain}`), "dmarc lookup", result.warnings),
    safeResolve(() => dns.resolveSoa(domain), "soa lookup", result.warnings),
    safeResolve(() => dns.resolveCaa(domain), "caa lookup", result.warnings),
    runCommand("dig", ["+short", "DS", domain], 3000),
    safeResolve(() => dns.resolve4(wildcardName), "wildcard lookup", []),
    resolveKeyCnames(domain, cnameLabels),
    fetchEmailSecurityExtensions(domain)
  ]);

  result.emailSecurity = emailSecRes;

  result.a = aRes ?? [];
  result.aaaa = aaaaRes ?? [];
  result.ns = (nsRes ?? []).map((value) => value.toLowerCase());
  result.mx = mxRes ?? [];
  result.txt = (txtRes ?? []).map((row) => row.join(""));
  const dmarc = (dmarcRes ?? []).map((row) => row.join(""));
  result.txt.push(...dmarc.map((record) => `_dmarc: ${record}`));

  if (soaRes) {
    result.soa = `${soaRes.nsname} ${soaRes.hostmaster} serial ${soaRes.serial}`;
    result.soaParsed = {
      mname: soaRes.nsname?.toLowerCase(),
      rname: soaRes.hostmaster?.toLowerCase().replace(/^([^.]+)\./, "$1@")
    };
  }
  result.caa = (caaRes ?? []).map((record) => `${record.critical} ${record.issue ?? record.issuewild ?? record.iodef ?? ""}`.trim());
  result.dnssec = Boolean(dsRes.stdout.trim());
  result.wildcard = Boolean(wildcardRes?.length);
  result.cnames = cnamesRes;
  result.saasVerifications = parseSaasVerifications(result.txt);
  result.spf = await parseSpfWithIncludes(result.txt);

  // Parallel PTR lookups for A/AAAA
  const allIps = unique([...result.a, ...result.aaaa]);
  await Promise.all(
    allIps.map(async (ip) => {
      const ptr = await safeResolve(() => dns.reverse(ip), `ptr ${ip}`, result.warnings);
      result.ptr[ip] = ptr ?? [];
    })
  );

  return result;
};

export const discoverSubdomains = async (domain: string, enabled: boolean, maxHosts: number) => {
  if (!enabled) return [];
  const words = ["www", "mail", "smtp", "webmail", "api", "app", "dev", "stage", "staging", "test", "vpn", "remote", "portal", "admin", "cdn", "assets", "direct", "origin", "cpanel", "whm"];
  const norm = normalizeTarget(domain);
  const results = await processInChunks(words.slice(0, maxHosts), 10, async (word) => {
    const host = `${word}.${norm}`;
    try {
      const ips = await dns.resolve4(host);
      if (ips.length) return host;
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
  return unique(results.filter((h): h is string => Boolean(h))).slice(0, maxHosts);
};

export const generateDnsAlterations = async (domain: string, knownSubdomains: string[], enabled: boolean, maxHosts: number) => {
  if (!enabled || knownSubdomains.length === 0) return [];
  const prefixes = ["dev-", "test-", "staging-", "v1-", "api-"];
  const suffixes = ["-dev", "-test", "-staging", "-v1", "-api"];
  const permutations: string[] = [];

  for (const sub of knownSubdomains.slice(0, 10)) {
    const base = sub.replace(`.${domain}`, "");
    if (base === sub) continue;
    for (const p of prefixes) permutations.push(`${p}${base}.${domain}`);
    for (const s of suffixes) permutations.push(`${base}${s}.${domain}`);
  }

  const results = await processInChunks(unique(permutations).slice(0, maxHosts), 10, async (host) => {
    try {
      const records = await dns.resolve4(host);
      if (records.length) return host;
    } catch {
      // ignore
    }
    return undefined;
  });
  return unique(results.filter((h): h is string => Boolean(h)));
};

export const probeAxfr = async (domain: string, nameservers: string[], enabled: boolean, timeoutMs: number) => {
  if (!enabled || nameservers.length === 0) return "blocked";
  for (const ns of nameservers) {
    try {
      const { stdout } = await runCommand("dig", ["AXFR", domain, `@${ns}`], Math.min(timeoutMs, 5000));
      if (stdout.includes("Transfer failed") || stdout.includes("connection refused") || stdout.includes("failed")) continue;
      if (stdout.includes("IN") && stdout.includes("SOA")) return "open";
    } catch {}
  }
  return "blocked";
};

export const probeDkimSelectors = async (domain: string) => {
  const selectors = ["default", "google", "selector1", "selector2", "mail", "dkim", "k1", "s1"];
  const norm = normalizeTarget(domain);
  const found = await Promise.all(
    selectors.map(async (selector) => {
      try {
        const rows = await dns.resolveTxt(`${selector}._domainkey.${norm}`);
        if (/v=DKIM1/i.test(rows.flat().join(""))) return selector;
      } catch {
        // ignore missing selector
      }
      return undefined;
    })
  );
  return found.filter((s): s is string => Boolean(s));
};
