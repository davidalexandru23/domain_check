import dns from "node:dns/promises";
import type { AsnProfile, GeoPoint, IpProfile, SourceRef } from "../../shared/types.js";
import { classifyProvider, fetchJson, fetchText } from "../utils.js";
import { ANYCAST_CDN_ASNS, detectPtrHostingHints } from "./providers.js";

type IpApiResponse = {
  status?: string;
  country?: string;
  regionName?: string;
  city?: string;
  lat?: number;
  lon?: number;
  as?: string;
  org?: string;
  isp?: string;
  query?: string;
};

type RdapIpResponse = {
  handle?: string;
  name?: string;
  type?: string;
  country?: string;
  startAddress?: string;
  endAddress?: string;
  entities?: Array<{ roles?: string[]; vcardArray?: unknown[] }>;
  remarks?: Array<{ description?: string[] }>;
  links?: Array<{ rel?: string; href?: string }>;
  port43?: string;
};

type RipeWhoisResponse = {
  data?: {
    records?: Array<Array<{ key?: string; value?: string }>>;
  };
};

type RipeAbuseResponse = {
  data?: {
    abuse_contacts?: string[];
  };
};

const sourceIpApi: SourceRef = { name: "IP-API", url: "http://ip-api.com", confidence: "medium" };
const sourceRdap: SourceRef = { name: "RDAP IP", url: "https://rdap.org", confidence: "high" };
const sourceRipeWhois: SourceRef = { name: "RIPEstat WHOIS", url: "https://stat.ripe.net", confidence: "high" };

const parseAsn = (value?: string): AsnProfile => {
  const match = value?.match(/AS(\d+)\s+(.+)/i);
  return {
    asn: match?.[1],
    org: match?.[2] ?? value
  };
};

const vcardProp = (entity: { vcardArray?: unknown[] }, propName: string): string | undefined => {
  const entries = Array.isArray(entity.vcardArray?.[1]) ? (entity.vcardArray?.[1] as unknown[]) : [];
  for (const entry of entries) {
    if (Array.isArray(entry) && entry[0] === propName && typeof entry[3] === "string") {
      return entry[3];
    }
  }
  return undefined;
};

const rdapOrg = (rdap: RdapIpResponse): string | undefined => {
  for (const role of ["registrant", "administrative", "technical"]) {
    const entity = rdap.entities?.find((e) => e.roles?.includes(role));
    if (entity) {
      const org = vcardProp(entity, "org");
      if (org && !org.startsWith("ORG-")) return org;
      const fn = vcardProp(entity, "fn");
      if (fn && !fn.includes("-MNT") && !fn.toLowerCase().startsWith("version")) return fn;
    }
  }
  if (rdap.remarks?.length) {
    for (const rem of rdap.remarks) {
      if (Array.isArray(rem.description)) {
        const line = rem.description.find((d) => d && d.length > 5 && !d.toLowerCase().includes("filtered"));
        if (line) return line;
      }
    }
  }
  return rdap.name ?? rdap.handle;
};

export const fetchReverseIpDomains = async (ip: string, timeoutMs: number): Promise<string[]> => {
  const t = Math.min(timeoutMs, 5000);
  try {
    const htResponse = await fetchText(`https://api.hackertarget.com/reversedns/?q=${encodeURIComponent(ip)}`, t);
    if (htResponse && !htResponse.includes("API count exceeded") && !htResponse.toLowerCase().includes("error")) {
      const domains = htResponse
        .split("\n")
        .map((line) => {
          const parts = line.split(" ");
          return parts.length > 1 ? parts[1].trim() : parts[0].trim();
        })
        .filter((d) => d && d !== ip && d !== "No" && !d.toLowerCase().includes("error") && d.includes("."));
      if (domains.length > 0) return domains;
    }
  } catch {
    // fallback to Robtex
  }

  try {
    const robtex = await fetchJson<{ pas?: Array<{ o?: string }>; act?: Array<{ o?: string }> }>(
      `https://freeapi.robtex.com/ipquery/${encodeURIComponent(ip)}`,
      t
    );
    const all = [...(robtex.act ?? []), ...(robtex.pas ?? [])]
      .map((item) => item.o?.toLowerCase().trim())
      .filter((d): d is string => Boolean(d && d.includes(".") && d !== ip));
    return Array.from(new Set(all)).slice(0, 80);
  } catch {
    return [];
  }
};

export const getIpProfile = async (
  ip: string,
  timeoutMs: number,
  fetchHostedDomains: boolean = false,
  peeringCache?: Map<string, Promise<any>>
): Promise<IpProfile> => {
  const sources: SourceRef[] = [];
  let geo: GeoPoint = {};
  let asn: AsnProfile = {};
  let ptr: string[] = [];
  let rirAllocationOwner: string | undefined;
  let networkName: string | undefined;
  let parentNetwork: string | undefined;
  let announcedPrefix: string | undefined;
  let ripeDescr: string | undefined;
  let ripeMaintainer: string | undefined;
  let ripeStatus: string | undefined;
  let ripeOrg: string | undefined;
  let ripeInetnum: string | undefined;
  let abuseEmail: string | undefined;

  const shortTimeout = Math.min(timeoutMs, 8000);

  // Run IP-API, RDAP, PTR, RIPEstat WHOIS, RIPEstat Abuse, and optional Reverse IP concurrently
  const [ipApiRes, rdapRes, ptrRes, ripeWhoisRes, ripeAbuseRes, hostedDomains] = await Promise.all([
    fetchJson<IpApiResponse>(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,lat,lon,as,org,isp,query`, shortTimeout).catch((err) => ({ _error: err })),
    fetchJson<RdapIpResponse>(`https://rdap.org/ip/${encodeURIComponent(ip)}`, shortTimeout).catch((err) => ({ _error: err })),
    dns.reverse(ip).catch(() => [] as string[]),
    fetchJson<RipeWhoisResponse>(`https://stat.ripe.net/data/whois/data.json?resource=${encodeURIComponent(ip)}`, shortTimeout).catch(() => undefined),
    fetchJson<RipeAbuseResponse>(`https://stat.ripe.net/data/abuse-contact-finder/data.json?resource=${encodeURIComponent(ip)}`, shortTimeout).catch(() => undefined),
    fetchHostedDomains ? fetchReverseIpDomains(ip, shortTimeout) : Promise.resolve([] as string[])
  ]);

  if ("_error" in ipApiRes) {
    sources.push({ ...sourceIpApi, confidence: "low", note: ipApiRes._error instanceof Error ? ipApiRes._error.message : "ip-api failed" });
  } else if (ipApiRes.status === "success") {
    geo = { country: ipApiRes.country, region: ipApiRes.regionName, city: ipApiRes.city, lat: ipApiRes.lat, lon: ipApiRes.lon, source: "IP-API" };
    asn = { ...asn, ...parseAsn(ipApiRes.as), org: parseAsn(ipApiRes.as).org ?? ipApiRes.org ?? ipApiRes.isp };
    sources.push(sourceIpApi);
  }

  if ("_error" in rdapRes) {
    sources.push({ ...sourceRdap, confidence: "low", note: rdapRes._error instanceof Error ? rdapRes._error.message : "ip rdap failed" });
  } else {
    asn = { ...asn, cidr: rdapRes.handle, rir: rdapRes.port43, route: `${rdapRes.startAddress ?? ""}-${rdapRes.endAddress ?? ""}` };
    rirAllocationOwner = rdapOrg(rdapRes);
    networkName = rdapRes.name ?? rdapRes.handle;
    parentNetwork = rdapRes.links?.find((link) => link.rel === "up")?.href;
    announcedPrefix = rdapRes.handle;
    sources.push(sourceRdap);
  }

  ptr = ptrRes;

  // Parse RIPEstat WHOIS (rich inetnum, status, descr, netname, org, mnt-by for European/RO allocations)
  if (ripeWhoisRes?.data?.records?.length) {
    const descrs: string[] = [];
    for (const record of ripeWhoisRes.data.records) {
      for (const field of record) {
        const k = field.key?.toLowerCase();
        const v = field.value?.trim();
        if (!k || !v) continue;
        if (k === "descr" && descrs.length < 3) descrs.push(v);
        if (k === "mnt-by" && !ripeMaintainer) ripeMaintainer = v;
        if ((k === "inetnum" || k === "inet6num" || k === "netrange") && !ripeInetnum) ripeInetnum = v;
        if (k === "status" && !ripeStatus) ripeStatus = v;
        if ((k === "org-name" || k === "orgname") && !ripeOrg) ripeOrg = v;
        if (k === "netname" && !networkName) networkName = v;
        if (k === "org-name" && !rirAllocationOwner) rirAllocationOwner = v;
      }
    }
    if (descrs.length) {
      ripeDescr = descrs.join(" — ");
      if (!rirAllocationOwner || rirAllocationOwner === networkName) {
        rirAllocationOwner = descrs[0];
      }
      sources.push(sourceRipeWhois);
    }
  }

  if (ripeAbuseRes?.data?.abuse_contacts?.length) {
    abuseEmail = ripeAbuseRes.data.abuse_contacts[0];
  }

  // Cached PeeringDB lookup per ASN
  if (asn.asn) {
    try {
      const fetchPdb = () => fetchJson<any>(`https://www.peeringdb.com/api/net?asn=${asn.asn}`, shortTimeout);
      let promise: Promise<any>;
      if (peeringCache) {
        if (!peeringCache.has(asn.asn)) peeringCache.set(asn.asn, fetchPdb().catch(() => undefined));
        promise = peeringCache.get(asn.asn)!;
      } else {
        promise = fetchPdb().catch(() => undefined);
      }
      const peeringdb = await promise;
      const data = peeringdb?.data?.[0];
      if (data) {
        if (data.name) asn.org = data.name;
        asn.website = data.website;
        asn.facCount = data.fac_count;
        asn.ixCount = data.ix_count;
        sources.push({ name: "PeeringDB", url: `https://peeringdb.com/net/${data.id}`, confidence: "high" });
      }
    } catch {
      // ignore
    }
  }

  const providerType = classifyProvider(asn.org);
  const isAnycast = providerType === "cdn" || (asn.asn ? ANYCAST_CDN_ASNS.has(asn.asn) : false);
  const hostingHints = detectPtrHostingHints(ptr);

  return {
    hostedDomains,
    ip,
    ptr,
    asn,
    geo,
    providerType,
    isAnycast,
    abuseEmail,
    ripeDescr,
    ripeMaintainer,
    ripeStatus,
    ripeOrg,
    ripeInetnum,
    hostingHints,
    landlord: asn.org,
    rirAllocationOwner,
    networkName,
    parentNetwork,
    originAsn: asn.asn,
    announcedPrefix,
    upstreams: [],
    peers: [],
    ixPresence: [],
    facilityPresence: [],
    sources
  };
};
