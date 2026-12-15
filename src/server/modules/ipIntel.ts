import dns from "node:dns/promises";
import net from "node:net";
import type { IpThreatIntel } from "../../shared/types.js";
import { fetchJson } from "../utils.js";
import { checkLocalThreatFeeds } from "./threatFeeds.js";

const DNSBL_ZONES = [
  "zen.spamhaus.org",
  "cbl.abuseat.org",
  "bl.spamcop.net",
  "b.barracudacentral.org",
  "dnsbl.sorbs.net",
  "dnsbl-1.uceprotect.net",
  "all.s5h.net"
];

const reverseIpv4 = (ip: string): string | undefined => {
  if (net.isIPv4(ip)) {
    return ip.split(".").reverse().join(".");
  }
  return undefined;
};

export const fetchShodanInternetDb = async (ip: string, timeoutMs: number): Promise<IpThreatIntel["internetDb"] | undefined> => {
  try {
    const data = await fetchJson<{
      ports?: number[];
      hostnames?: string[];
      cpes?: string[];
      tags?: string[];
      vulns?: string[];
    }>(`https://internetdb.shodan.io/${encodeURIComponent(ip)}`, Math.min(timeoutMs, 4000));
    return {
      ports: Array.isArray(data.ports) ? data.ports : [],
      hostnames: Array.isArray(data.hostnames) ? data.hostnames : [],
      cpes: Array.isArray(data.cpes) ? data.cpes : [],
      tags: Array.isArray(data.tags) ? data.tags : [],
      vulns: Array.isArray(data.vulns) ? data.vulns : []
    };
  } catch {
    return undefined;
  }
};

export const checkDnsblAndTor = async (ip: string): Promise<{ dnsbl: IpThreatIntel["dnsbl"]; isTorExit: boolean }> => {
  const rev = reverseIpv4(ip);
  if (!rev) {
    return { dnsbl: { listed: false, lists: [] }, isTorExit: false };
  }

  const [zoneResults, torRes] = await Promise.all([
    Promise.all(
      DNSBL_ZONES.map(async (zone) => {
        try {
          const res = await dns.resolve4(`${rev}.${zone}`);
          // Ignore Spamhaus error codes (127.255.255.x)
          const validHit = res.some((r) => r.startsWith("127.0.0.") || r.startsWith("127.0.1."));
          return { list: zone, listed: validHit };
        } catch {
          return { list: zone, listed: false };
        }
      })
    ),
    dns
      .resolve4(`${rev}.dnsel.torproject.org`)
      .then((res) => res.includes("127.0.0.2"))
      .catch(() => false)
  ]);

  return {
    dnsbl: {
      listed: zoneResults.some((z) => z.listed),
      lists: zoneResults
    },
    isTorExit: torRes
  };
};

const fetchGreyNoise = async (ip: string, timeoutMs: number): Promise<IpThreatIntel["greyNoise"] | undefined> => {
  if (!net.isIPv4(ip)) return undefined;
  try {
    const data = await fetchJson<any>(`https://api.greynoise.io/v3/community/${encodeURIComponent(ip)}`, Math.min(timeoutMs, 4000));
    if (!data || typeof data !== "object") return undefined;
    return {
      noise: Boolean(data.noise),
      riot: Boolean(data.riot),
      classification: data.classification || undefined,
      name: data.name && data.name !== "unknown" ? data.name : undefined,
      lastSeen: data.last_seen || undefined,
      link: data.link || undefined
    };
  } catch {
    return undefined;
  }
};

const fetchStopForumSpam = async (ip: string, timeoutMs: number): Promise<IpThreatIntel["stopForumSpam"] | undefined> => {
  if (!net.isIPv4(ip)) return undefined;
  try {
    const data = await fetchJson<any>(`https://api.stopforumspam.org/api?ip=${encodeURIComponent(ip)}&json`, Math.min(timeoutMs, 4000));
    const info = data?.ip;
    if (!info) return undefined;
    return {
      appears: Number(info.appears) > 0,
      frequency: Number(info.frequency) || 0,
      lastSeen: info.lastseen ? String(info.lastseen).split(" ")[0] : undefined,
      torExit: Number(info.torexit) > 0
    };
  } catch {
    return undefined;
  }
};

const fetchSansDshield = async (ip: string, timeoutMs: number): Promise<IpThreatIntel["dshield"] | undefined> => {
  if (!net.isIPv4(ip)) return undefined;
  try {
    const data = await fetchJson<any>(`https://isc.sans.edu/api/ip/${encodeURIComponent(ip)}?json`, Math.min(timeoutMs, 4000));
    const info = data?.ip;
    if (!info) return undefined;
    const feeds = info.threatfeeds ? Object.keys(info.threatfeeds) : [];
    const count = Number(info.count) || 0;
    const attacks = Number(info.attacks) || 0;
    if (count === 0 && attacks === 0) return undefined;
    return {
      count,
      attacks,
      maxRisk: info.maxrisk ? Number(info.maxrisk) : undefined,
      threatFeeds: feeds
    };
  } catch {
    return undefined;
  }
};

const fetchOptionalAbuseIpDb = async (ip: string, timeoutMs: number): Promise<IpThreatIntel["abuseIpDb"] | undefined> => {
  const apiKey = process.env.ABUSEIPDB_API_KEY;
  if (!apiKey || !net.isIPv4(ip)) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 4000));
  try {
    const res = await fetch(`https://api.abuseipdb.com/api/v2/check?ipAddress=${encodeURIComponent(ip)}&maxAgeInDays=90`, {
      signal: controller.signal,
      headers: { Accept: "application/json", Key: apiKey }
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as any;
    const d = json?.data;
    if (!d) return undefined;
    return {
      confidenceScore: Number(d.abuseConfidenceScore) || 0,
      totalReports: Number(d.totalReports) || 0,
      lastReportedAt: d.lastReportedAt ? String(d.lastReportedAt).split("T")[0] : undefined
    };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
};

const fetchRipeRpkiAndHistory = async (
  ip: string,
  asn: string | undefined,
  prefix: string | undefined,
  timeoutMs: number
): Promise<{ rpki: IpThreatIntel["rpki"]; bgpHistory: IpThreatIntel["bgpHistory"] }> => {
  const t = Math.min(timeoutMs, 4500);
  const resource = prefix || ip;

  const [rpkiRes, histRes] = await Promise.all([
    asn && prefix
      ? fetchJson<any>(`https://stat.ripe.net/data/rpki-validation/data.json?resource=${encodeURIComponent(asn)}&prefix=${encodeURIComponent(prefix)}`, t).catch(() => undefined)
      : Promise.resolve(undefined),
    fetchJson<any>(`https://stat.ripe.net/data/routing-history/data.json?resource=${encodeURIComponent(resource)}&min_peers=3`, t).catch(() => undefined)
  ]);

  let rpki: IpThreatIntel["rpki"] = "unknown";
  const rawStatus = rpkiRes?.data?.status?.toLowerCase();
  if (rawStatus === "valid") rpki = "valid";
  else if (rawStatus === "invalid") rpki = "invalid";
  else if (rawStatus?.includes("not")) rpki = "not-found";

  const bgpHistory: NonNullable<IpThreatIntel["bgpHistory"]> = [];
  const origins = histRes?.data?.by_origin ?? [];
  for (const entry of origins.slice(0, 6)) {
    const originAsn = entry.origin ? `AS${String(entry.origin).replace(/^AS/i, "")}` : undefined;
    if (!originAsn) continue;
    const timelines = entry.timelines ?? [];
    const firstSeen = timelines[0]?.starttime?.split("T")[0];
    const lastSeen = timelines[timelines.length - 1]?.endtime?.split("T")[0];
    bgpHistory.push({ asn: originAsn, firstSeen, lastSeen });
  }

  return { rpki, bgpHistory };
};

const computeRiskVerdict = (intel: Omit<IpThreatIntel, "riskScore" | "riskLevel" | "riskReasons">) => {
  let score = 0;
  const reasons: string[] = [];

  if (intel.greyNoise?.riot) {
    return {
      riskScore: 0,
      riskLevel: "benign-riot" as const,
      riskReasons: [`Serviciu legitim cunoscut (GreyNoise RIOT${intel.greyNoise.name ? `: ${intel.greyNoise.name}` : ""})`]
    };
  }

  if (intel.threatFeeds && intel.threatFeeds.length > 0) {
    score += Math.min(60, intel.threatFeeds.length * 35);
    reasons.push(`Listat în feed-uri malițioase: ${intel.threatFeeds.join(", ")}`);
  }

  if (intel.greyNoise?.classification === "malicious") {
    score += 45;
    reasons.push("Marcat MALIȚIOS în GreyNoise (activitate ostilă observată)");
  } else if (intel.greyNoise?.noise) {
    score += 20;
    reasons.push("Scanner activ de internet detectat de GreyNoise");
  }

  if (intel.stopForumSpam?.appears) {
    score += intel.stopForumSpam.frequency >= 10 ? 25 : 15;
    reasons.push(`Raportat pe StopForumSpam (${intel.stopForumSpam.frequency} rapoarte)`);
  }

  if (intel.dshield && (intel.dshield.attacks > 0 || intel.dshield.count > 0)) {
    score += 25;
    reasons.push(`Activitate raportată în SANS DShield (${intel.dshield.attacks} atacuri / ${intel.dshield.count} pachete)`);
  }

  if (intel.abuseIpDb && intel.abuseIpDb.confidenceScore >= 25) {
    score += Math.round(intel.abuseIpDb.confidenceScore * 0.5);
    reasons.push(`AbuseIPDB: scor ${intel.abuseIpDb.confidenceScore}% (${intel.abuseIpDb.totalReports} rapoarte)`);
  }

  const listedCount = intel.dnsbl.lists.filter((l) => l.listed).length;
  if (listedCount > 0) {
    score += Math.min(35, listedCount * 15);
    reasons.push(`Listat pe ${listedCount} liste DNSBL`);
  }

  if (intel.isTorExit || intel.stopForumSpam?.torExit) {
    score += 15;
    reasons.push("Nod de ieșire Tor (Exit Node)");
  }

  if (intel.internetDb?.tags.some((t) => /compromised|malware|c2/i.test(t))) {
    score += 35;
    reasons.push("Tag de compromitere în Shodan InternetDB");
  }

  score = Math.min(100, score);

  let riskLevel: IpThreatIntel["riskLevel"] = "clean";
  if (score >= 50) riskLevel = "malicious";
  else if (score >= 20) riskLevel = "suspicious";
  else if (score > 0) riskLevel = "low";

  return { riskScore: score, riskLevel, riskReasons: reasons };
};

export const collectIpThreatIntel = async (
  ip: string,
  asn: string | undefined,
  prefix: string | undefined,
  timeoutMs: number
): Promise<IpThreatIntel> => {
  const [internetDb, dnsblTor, ripe, threatFeeds, greyNoise, stopForumSpam, dshield, abuseIpDb] = await Promise.all([
    fetchShodanInternetDb(ip, timeoutMs),
    checkDnsblAndTor(ip),
    fetchRipeRpkiAndHistory(ip, asn, prefix, timeoutMs),
    checkLocalThreatFeeds(ip),
    fetchGreyNoise(ip, timeoutMs),
    fetchStopForumSpam(ip, timeoutMs),
    fetchSansDshield(ip, timeoutMs),
    fetchOptionalAbuseIpDb(ip, timeoutMs)
  ]);

  const base = {
    ip,
    internetDb,
    dnsbl: dnsblTor.dnsbl,
    isTorExit: dnsblTor.isTorExit || Boolean(stopForumSpam?.torExit),
    rpki: ripe.rpki,
    bgpHistory: ripe.bgpHistory,
    threatFeeds,
    greyNoise,
    stopForumSpam,
    dshield,
    abuseIpDb
  };

  const verdict = computeRiskVerdict(base);

  return {
    ...base,
    ...verdict
  };
};
