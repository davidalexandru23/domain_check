import dns from "node:dns/promises";
import net from "node:net";
import type { IpThreatIntel } from "../../shared/types.js";
import { fetchJson } from "../utils.js";

const DNSBL_ZONES = [
  "zen.spamhaus.org",
  "bl.spamcop.net",
  "b.barracudacentral.org",
  "dnsbl.sorbs.net"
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
          // Spamhaus returns 127.255.255.252/254/255 for query errors, ignore those
          const validHit = res.some((r) => r.startsWith("127.0.0."));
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

export const collectIpThreatIntel = async (
  ip: string,
  asn: string | undefined,
  prefix: string | undefined,
  timeoutMs: number
): Promise<IpThreatIntel> => {
  const [internetDb, dnsblTor, ripe] = await Promise.all([
    fetchShodanInternetDb(ip, timeoutMs),
    checkDnsblAndTor(ip),
    fetchRipeRpkiAndHistory(ip, asn, prefix, timeoutMs)
  ]);

  return {
    ip,
    internetDb,
    dnsbl: dnsblTor.dnsbl,
    isTorExit: dnsblTor.isTorExit,
    rpki: ripe.rpki,
    bgpHistory: ripe.bgpHistory
  };
};
