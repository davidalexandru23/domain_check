import dns from "node:dns/promises";
import net from "node:net";
import type { AsnProfile, DnsHistoryEntry, GeoPoint, IpGeoSourceEntry, IpProfile, IpUsageType, SourceRef } from "../../shared/types.js";
import { classifyProvider, fetchJson, fetchText, unique } from "../utils.js";
import { ANYCAST_CDN_ASNS, detectPtrHostingHints } from "./providers.js";

type IpApiResponse = {
  status?: string;
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  zip?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  as?: string;
  asname?: string;
  org?: string;
  isp?: string;
  reverse?: string;
  mobile?: boolean;
  proxy?: boolean;
  hosting?: boolean;
  query?: string;
};

type IpInfoResponse = {
  ip?: string;
  hostname?: string;
  city?: string;
  region?: string;
  country?: string;
  loc?: string;
  org?: string;
  postal?: string;
  timezone?: string;
};

type IpWhoisResponse = {
  success?: boolean;
  country?: string;
  region?: string;
  city?: string;
  postal?: string;
  latitude?: number;
  longitude?: number;
  connection?: {
    asn?: number;
    org?: string;
    isp?: string;
    domain?: string;
    type?: string;
  };
  timezone?: {
    id?: string;
    utc?: string;
  };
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
const sourceIpInfo: SourceRef = { name: "ipinfo.io", url: "https://ipinfo.io", confidence: "high" };
const sourceIpWhois: SourceRef = { name: "ipwho.is", url: "https://ipwho.is", confidence: "medium" };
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

const intToIpv4 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");

const computeCidrInfo = (cidr?: string): { size?: number; range?: string } => {
  if (!cidr || !cidr.includes("/")) return {};
  const [ipPart, prefixStr] = cidr.trim().split("/");
  if (!net.isIPv4(ipPart)) return {};
  const prefix = Number.parseInt(prefixStr, 10);
  if (!Number.isFinite(prefix) || prefix < 8 || prefix > 32) return {};
  const parts = ipPart.split(".").map(Number);
  const ipInt = (((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0)) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const start = (ipInt & mask) >>> 0;
  const size = Math.pow(2, 32 - prefix);
  const end = (start + size - 1) >>> 0;
  return { size, range: `${intToIpv4(start)} – ${intToIpv4(end)}` };
};

const computeGeoConsensus = (
  sources: IpGeoSourceEntry[],
  isMobileOrIsp: boolean
): IpProfile["geoConsensus"] => {
  const withCity = sources.filter((s) => s.city);
  if (withCity.length === 0) return { level: "unknown", label: "Locație nedeterminată" };
  const norm = (v?: string) =>
    (v ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();

  const cities = unique(withCity.map((s) => norm(s.city)));
  const countries = unique(sources.map((s) => norm(s.country)).filter(Boolean));

  if (cities.length === 1 && withCity.length >= 2) {
    return { level: "high", label: `Consens ridicat (${withCity.length} surse confirmă ${withCity[0].city})` };
  }
  if (countries.length >= 1) {
    return {
      level: "country-only",
      label: isMobileOrIsp
        ? `Oraș variabil între surse (${unique(withCity.map((s) => s.city!)).join(" / ")}) — tipic pool mobil / gateway operator`
        : `Consens la nivel de țară (orașe raportate: ${unique(withCity.map((s) => s.city!)).join(" / ")})`
    };
  }
  return { level: "unknown", label: "Sursă unică de geolocație" };
};

const classifyIpUsage = (params: {
  isMobileFlag: boolean;
  isHostingFlag: boolean;
  isProxyFlag: boolean;
  isAnycast: boolean;
  providerType: IpProfile["providerType"];
  netname?: string;
  ripeDescr?: string;
  ripeStatus?: string;
  ptr: string[];
  asnOrg?: string;
  isp?: string;
  cidrSize?: number;
  hostedDomainsCount: number;
}): { usageType: IpUsageType; usageLabel: string; usageExplanation: string } => {
  const combined = `${params.netname ?? ""} ${params.ripeDescr ?? ""} ${params.ptr.join(" ")} ${params.isp ?? ""} ${params.asnOrg ?? ""}`.toLowerCase();

  // 1. Mobile Carrier / APN / CGNAT / PAT
  const mobileRegex = /\b(apn|gprs|umts|lte|4g|5g|mobile|cellular|cgnat|cg-nat|pat|wap|mobile internet)\b/i;
  if (params.isMobileFlag || mobileRegex.test(`${params.netname ?? ""} ${params.ripeDescr ?? ""} ${params.ptr.join(" ")}`)) {
    const blockNote = params.cidrSize ? ` (bloc cu ${params.cidrSize.toLocaleString("ro-RO")} IP-uri)` : "";
    return {
      usageType: "mobile-cgnat",
      usageLabel: "Rețea Mobilă (APN / CGNAT / PAT)",
      usageExplanation: `Adresă IP dintr-un pool de date mobile al operatorului ${params.asnOrg || params.isp || "telecom"}${params.netname ? ` (${params.netname})` : ""}${blockNote}. Este o adresă partajată (PAT/CGNAT) folosită de telefoane/modemuri mobile, nu un server web sau VPS.`
    };
  }

  // 2. VPN / Proxy
  if (params.isProxyFlag) {
    return {
      usageType: "vpn-proxy",
      usageLabel: "VPN / Proxy",
      usageExplanation: `Adresa IP este marcată ca nod VPN, proxy sau serviciu de anonimizare (${params.asnOrg || "operator necunoscut"}).`
    };
  }

  // 3. CDN / Anycast Edge
  if (params.isAnycast || params.providerType === "cdn") {
    return {
      usageType: "cdn-edge",
      usageLabel: "CDN / Proxy Edge (Anycast)",
      usageExplanation: `Adresă IP Anycast aparținând rețelei CDN ${params.asnOrg || ""} — acționează ca strat edge/proxy în fața serverelor origin.`
    };
  }

  // 4. Shared Hosting
  if (params.hostedDomainsCount >= 10) {
    return {
      usageType: "shared-hosting",
      usageLabel: "Shared Hosting",
      usageExplanation: `Server de găzduire partajată operat de ${params.asnOrg || "furnizor"} (${params.hostedDomainsCount} domenii detectate pe același IP).`
    };
  }

  // 5. Residential / Broadband ISP
  const residentialRegex = /\b(dynamic|dhcp|pppoe|ftth|fiber|dsl|adsl|vdsl|cable|broadband|residential|subscriber|cust|pool|rds|digi|orange|vodafone|telekom|upc)\b/i;
  if (!params.isHostingFlag && (params.providerType === "isp" || residentialRegex.test(combined))) {
    return {
      usageType: "residential-isp",
      usageLabel: "ISP Rezidențial / Broadband",
      usageExplanation: `Adresă IP de acces internet abonat / rezidențial operată de ${params.asnOrg || params.isp || "ISP"} (posibil dinamică sau CGNAT, nu server dedicat).`
    };
  }

  // 6. Enterprise In-House (ASSIGNED PI)
  if ((params.ripeStatus ?? "").toUpperCase().includes("ASSIGNED PI")) {
    return {
      usageType: "enterprise-inhouse",
      usageLabel: "Infrastructură In-House / Proprie",
      usageExplanation: `Bloc IP alocat direct (ASSIGNED PI) organizației ${params.asnOrg || params.ripeDescr || "deținătoare"}.`
    };
  }

  // 7. Datacenter / VPS / Cloud
  if (params.isHostingFlag || params.providerType === "cloud") {
    return {
      usageType: "datacenter-vps",
      usageLabel: "Server Datacenter / VPS",
      usageExplanation: `Adresă IP din infrastructură de datacenter / cloud (${params.asnOrg || "furnizor hosting"}).`
    };
  }

  return {
    usageType: "unknown",
    usageLabel: "Rețea / Infrastructură Standard",
    usageExplanation: `Adresă IP operată de ${params.asnOrg || params.isp || "operator necunoscut"} (${params.netname || "fără clasificator specific"}).`
  };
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

export const fetchIpPassiveDnsHistory = async (ip: string, timeoutMs: number): Promise<DnsHistoryEntry[]> => {
  const t = Math.min(timeoutMs, 5000);
  const entries: DnsHistoryEntry[] = [];

  await Promise.all([
    // 1. Mnemonic IP Passive DNS
    (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), t);
        const res = await fetch("https://api.mnemonic.no/pdns/v3/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: ip, limit: 100 }),
          signal: controller.signal
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { data?: Array<{ query?: string; rrtype?: string; firstSeenTimestamp?: number; lastSeenTimestamp?: number }> };
          for (const item of json.data ?? []) {
            if (!item.query) continue;
            entries.push({
              type: (item.rrtype || "A").toUpperCase(),
              value: item.query,
              firstSeen: item.firstSeenTimestamp ? new Date(item.firstSeenTimestamp).toISOString().split("T")[0] : undefined,
              lastSeen: item.lastSeenTimestamp ? new Date(item.lastSeenTimestamp).toISOString().split("T")[0] : undefined,
              source: "Mnemonic pDNS"
            });
          }
        }
      } catch {}
    })(),

    // 2. Robtex ipquery (act + pas)
    (async () => {
      try {
        const robtex = await fetchJson<{
          act?: Array<{ o?: string; t?: number }>;
          pas?: Array<{ o?: string; t?: number }>;
        }>(`https://freeapi.robtex.com/ipquery/${encodeURIComponent(ip)}`, t);

        for (const item of robtex.act ?? []) {
          if (!item.o) continue;
          const d = item.t ? new Date(item.t * 1000).toISOString().split("T")[0] : undefined;
          entries.push({ type: "A", value: item.o, firstSeen: d, lastSeen: "Prezent", source: "Robtex" });
        }
        for (const item of (robtex.pas ?? []).slice(0, 40)) {
          if (!item.o) continue;
          const d = item.t ? new Date(item.t * 1000).toISOString().split("T")[0] : undefined;
          entries.push({ type: "A", value: item.o, firstSeen: d, lastSeen: d, source: "Robtex (Istoric)" });
        }
      } catch {}
    })()
  ]);

  return entries;
};

export const getIpProfile = async (
  ip: string,
  timeoutMs: number,
  fetchHostedDomains: boolean = false,
  peeringCache?: Map<string, Promise<any>>
): Promise<IpProfile> => {
  const sources: SourceRef[] = [];
  const geoSources: IpGeoSourceEntry[] = [];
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
  let ripeCreated: string | undefined;
  let ripeLastModified: string | undefined;
  let ripeOrgAddress: string | undefined;
  let abuseEmail: string | undefined;
  let isp: string | undefined;
  let asName: string | undefined;
  let timezone: string | undefined;
  let postal: string | undefined;
  let operatorDomain: string | undefined;
  let isMobileFlag = false;
  let isHostingFlag = false;
  let isProxyFlag = false;

  const shortTimeout = Math.min(timeoutMs, 6500);
  const ipApiFields = "status,country,countryCode,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query";

  // Run all independent sources in parallel
  const [ipApiRes, rdapRes, ptrRes, ripeWhoisRes, ripeAbuseRes, hostedDomains, ipInfoRes, ipWhoisRes] = await Promise.all([
    fetchJson<IpApiResponse>(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=${ipApiFields}`, shortTimeout).catch((err) => ({ _error: err })),
    fetchJson<RdapIpResponse>(`https://rdap.org/ip/${encodeURIComponent(ip)}`, shortTimeout).catch((err) => ({ _error: err })),
    dns.reverse(ip).catch(() => [] as string[]),
    fetchJson<RipeWhoisResponse>(`https://stat.ripe.net/data/whois/data.json?resource=${encodeURIComponent(ip)}`, shortTimeout).catch(() => undefined),
    fetchJson<RipeAbuseResponse>(`https://stat.ripe.net/data/abuse-contact-finder/data.json?resource=${encodeURIComponent(ip)}`, shortTimeout).catch(() => undefined),
    fetchHostedDomains ? fetchReverseIpDomains(ip, shortTimeout) : Promise.resolve([] as string[]),
    fetchHostedDomains ? fetchJson<IpInfoResponse>(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, Math.min(shortTimeout, 4000)).catch(() => undefined) : Promise.resolve(undefined),
    fetchHostedDomains ? fetchJson<IpWhoisResponse>(`https://ipwho.is/${encodeURIComponent(ip)}`, Math.min(shortTimeout, 4000)).catch(() => undefined) : Promise.resolve(undefined)
  ]);

  if ("_error" in ipApiRes) {
    sources.push({ ...sourceIpApi, confidence: "low", note: ipApiRes._error instanceof Error ? ipApiRes._error.message : "ip-api failed" });
  } else if (ipApiRes.status === "success") {
    geo = { country: ipApiRes.country, region: ipApiRes.regionName, city: ipApiRes.city, lat: ipApiRes.lat, lon: ipApiRes.lon, source: "IP-API" };
    geoSources.push({
      source: "IP-API",
      city: ipApiRes.city,
      region: ipApiRes.regionName,
      country: ipApiRes.country,
      postal: ipApiRes.zip,
      lat: ipApiRes.lat,
      lon: ipApiRes.lon
    });
    asn = { ...asn, ...parseAsn(ipApiRes.as), org: parseAsn(ipApiRes.as).org ?? ipApiRes.org ?? ipApiRes.isp };
    isp = ipApiRes.isp || undefined;
    asName = ipApiRes.asname || undefined;
    timezone = ipApiRes.timezone || undefined;
    postal = ipApiRes.zip || undefined;
    isMobileFlag = Boolean(ipApiRes.mobile);
    isHostingFlag = Boolean(ipApiRes.hosting);
    isProxyFlag = Boolean(ipApiRes.proxy);
    if (ipApiRes.reverse && ptrRes.length === 0) ptr = [ipApiRes.reverse];
    sources.push(sourceIpApi);
  }

  if (ipInfoRes && (ipInfoRes.city || ipInfoRes.country)) {
    const [latStr, lonStr] = (ipInfoRes.loc ?? "").split(",");
    const lat = latStr ? Number.parseFloat(latStr) : undefined;
    const lon = lonStr ? Number.parseFloat(lonStr) : undefined;
    geoSources.push({
      source: "ipinfo.io",
      city: ipInfoRes.city,
      region: ipInfoRes.region,
      country: ipInfoRes.country === "RO" ? "Romania" : ipInfoRes.country,
      postal: ipInfoRes.postal,
      lat: Number.isFinite(lat) ? lat : undefined,
      lon: Number.isFinite(lon) ? lon : undefined
    });
    if (!timezone && ipInfoRes.timezone) timezone = ipInfoRes.timezone;
    if (!postal && ipInfoRes.postal) postal = ipInfoRes.postal;
    if (ipInfoRes.hostname && ptrRes.length === 0 && ptr.length === 0) ptr = [ipInfoRes.hostname];
    sources.push(sourceIpInfo);
  }

  if (ipWhoisRes?.success) {
    geoSources.push({
      source: "ipwho.is",
      city: ipWhoisRes.city,
      region: ipWhoisRes.region,
      country: ipWhoisRes.country,
      postal: ipWhoisRes.postal,
      lat: ipWhoisRes.latitude,
      lon: ipWhoisRes.longitude
    });
    if (ipWhoisRes.connection?.domain) operatorDomain = ipWhoisRes.connection.domain;
    if (ipWhoisRes.timezone?.id && ipWhoisRes.timezone?.utc) {
      timezone = `${ipWhoisRes.timezone.id} (UTC${ipWhoisRes.timezone.utc})`;
    }
    sources.push(sourceIpWhois);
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

  if (ptrRes.length > 0) ptr = ptrRes;

  // FCrDNS check when PTR exists (fast local DNS lookup)
  let fcrdnsConfirmed: boolean | undefined;
  if (fetchHostedDomains && ptr.length > 0) {
    try {
      const fwd = await dns.resolve4(ptr[0]);
      fcrdnsConfirmed = fwd.includes(ip);
    } catch {
      fcrdnsConfirmed = false;
    }
  }

  // Parse RIPEstat WHOIS across all records
  if (ripeWhoisRes?.data?.records?.length) {
    const descrs: string[] = [];
    const addresses: string[] = [];
    for (const record of ripeWhoisRes.data.records) {
      for (const field of record) {
        const k = field.key?.toLowerCase();
        const v = field.value?.trim();
        if (!k || !v) continue;
        if (k === "descr" && descrs.length < 3 && !descrs.includes(v)) descrs.push(v);
        if (k === "mnt-by" && !ripeMaintainer) ripeMaintainer = v;
        if ((k === "inetnum" || k === "inet6num" || k === "netrange") && !ripeInetnum) ripeInetnum = v;
        if (k === "status" && !ripeStatus) ripeStatus = v;
        if ((k === "org-name" || k === "orgname") && !ripeOrg) ripeOrg = v;
        if (k === "created" && !ripeCreated) ripeCreated = v.split("T")[0];
        if (k === "last-modified" && !ripeLastModified) ripeLastModified = v.split("T")[0];
        if (k === "address" && addresses.length < 3) addresses.push(v);
        if (k === "netname" && !networkName) networkName = v;
        if (k === "org-name" && !rirAllocationOwner) rirAllocationOwner = v;
      }
    }
    if (addresses.length) ripeOrgAddress = addresses.join(", ");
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

  const providerType = classifyProvider(asn.org || isp);
  const isAnycast = providerType === "cdn" || (asn.asn ? ANYCAST_CDN_ASNS.has(asn.asn) : false);
  const hostingHints = detectPtrHostingHints(ptr);
  const cidrInfo = computeCidrInfo(ripeInetnum || announcedPrefix || asn.cidr);

  const usage = classifyIpUsage({
    isMobileFlag,
    isHostingFlag,
    isProxyFlag,
    isAnycast,
    providerType,
    netname: networkName,
    ripeDescr,
    ripeStatus,
    ptr,
    asnOrg: asn.org,
    isp,
    cidrSize: cidrInfo.size,
    hostedDomainsCount: hostedDomains.length
  });

  const geoConsensus = computeGeoConsensus(
    geoSources,
    usage.usageType === "mobile-cgnat" || usage.usageType === "residential-isp"
  );

  return {
    hostedDomains,
    ip,
    ptr,
    fcrdnsConfirmed,
    asn,
    geo,
    geoSources,
    geoConsensus,
    timezone,
    postal,
    isp,
    asName,
    operatorDomain,
    providerType,
    usageType: usage.usageType,
    usageLabel: usage.usageLabel,
    usageExplanation: usage.usageExplanation,
    flags: {
      isMobile: usage.usageType === "mobile-cgnat" || isMobileFlag,
      isHosting: isHostingFlag,
      isProxy: isProxyFlag,
      isAnycast
    },
    isAnycast,
    abuseEmail,
    ripeDescr,
    ripeMaintainer,
    ripeStatus,
    ripeOrg,
    ripeInetnum,
    ripeCreated,
    ripeLastModified,
    ripeOrgAddress,
    cidrSize: cidrInfo.size,
    cidrRange: cidrInfo.range,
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
