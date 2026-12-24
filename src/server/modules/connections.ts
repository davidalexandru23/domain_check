import type {
  DnsRecordSet,
  DomainProfile,
  HostingIntelligenceProfile,
  HttpProfile,
  IpProfile,
  PortFinding,
  SubdomainDetail,
  TlsProfile,
  WebOsintProfile
} from "../../shared/types.js";
import { fetchText, unique } from "../utils.js";
import { isAnycastCdnIp } from "./providers.js";

const MASSIVE_PUBLIC_NS_REGEX =
  /(cloudflare\.com|awsdns-|googledomains\.com|google\.com|azure-dns|domaincontrol\.com|registrar-servers\.com|namecheaphosting|dns-parking\.com|wixdns\.net|squarespacedns|nsone\.net|ultradns|akam\.net|dynect\.net|digitalocean\.com|linode\.com|hetzner\.com|ovh\.net|gandi\.net|hostinger|wordpress\.com|shopify\.com)/i;

export const fetchReverseNsDomains = async (
  nameservers: string[],
  currentDomain: string,
  timeoutMs: number
): Promise<Array<{ nameserver: string; domains: string[] }>> => {
  const customNs = unique(nameservers.map((n) => n.toLowerCase().replace(/\.$/, "")))
    .filter((ns) => ns && !MASSIVE_PUBLIC_NS_REGEX.test(ns))
    .slice(0, 2);

  if (customNs.length === 0) return [];

  const t = Math.min(timeoutMs, 4000);
  const results = await Promise.all(
    customNs.map(async (ns) => {
      try {
        const text = await fetchText(`https://api.hackertarget.com/findshareddns/?q=${encodeURIComponent(ns)}`, t);
        if (!text || text.includes("API count exceeded") || text.toLowerCase().includes("error") || text.includes("No records")) {
          return { nameserver: ns, domains: [] };
        }
        const domains = unique(
          text
            .split("\n")
            .map((l) => l.trim().toLowerCase())
            .filter((d) => d && d.includes(".") && d !== currentDomain.toLowerCase() && !d.includes(" "))
        ).slice(0, 40);
        return { nameserver: ns, domains };
      } catch {
        return { nameserver: ns, domains: [] };
      }
    })
  );

  return results.filter((r) => r.domains.length > 0);
};

const extractRootDomain = (host: string): string => {
  const clean = host.toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
  const parts = clean.split(".");
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join(".");
};

const extractTlsCoDomains = (tlsProfiles: TlsProfile[], currentDomain: string): string[] => {
  const currentRoot = extractRootDomain(currentDomain);
  const found: string[] = [];
  for (const t of tlsProfiles) {
    for (const san of t.san ?? []) {
      const clean = san.toLowerCase().replace(/^\*\./, "").trim();
      if (!clean || !clean.includes(".")) continue;
      if (extractRootDomain(clean) !== currentRoot && !/cloudflaressl|sni\.cloudflare|fastly|amazonaws|azurewebsites/i.test(clean)) {
        found.push(clean);
      }
    }
  }
  return unique(found).slice(0, 40);
};

const detectControlPanel = (params: {
  ports: PortFinding[];
  ips: IpProfile[];
  subdomains: string[];
  subdomainDetails?: SubdomainDetail[];
  http: HttpProfile[];
}): HostingIntelligenceProfile["controlPanel"] => {
  const allPorts = new Set<number>([
    ...params.ports.map((p) => p.port),
    ...params.ips.flatMap((ip) => ip.ipIntel?.internetDb?.ports ?? [])
  ]);
  const allSubs = unique([
    ...params.subdomains,
    ...(params.subdomainDetails?.map((s) => s.hostname) ?? [])
  ]).map((s) => s.toLowerCase());
  const allHeaders = params.http.map((h) => h.headers);

  // 1. cPanel / WHM
  const cpanelEv: string[] = [];
  if (allPorts.has(2082) || allPorts.has(2083)) cpanelEv.push("Port cPanel (2082/2083)");
  if (allPorts.has(2086) || allPorts.has(2087)) cpanelEv.push("Port WHM (2086/2087)");
  if (allSubs.some((s) => /^(cpanel|whm|cpcontacts|cpcalendars|webdisk)\./.test(s))) {
    cpanelEv.push("Subdomenii cPanel (cpanel./cpcontacts./webdisk.)");
  }
  if (allHeaders.some((h) => /litespeed/i.test(h["server"] ?? "") || h["x-litespeed-cache"])) {
    cpanelEv.push("LiteSpeed Web Server");
  }
  if (cpanelEv.length > 0 && !(allSubs.length === 0 && cpanelEv.length === 1 && cpanelEv[0] === "LiteSpeed Web Server")) {
    return { name: "cPanel / WHM", evidence: cpanelEv };
  }

  // 2. Plesk
  const pleskEv: string[] = [];
  if (allPorts.has(8443) && allHeaders.some((h) => /plesk/i.test(h["x-powered-by"] ?? ""))) pleskEv.push("Port 8443 + Header Plesk");
  else if (allHeaders.some((h) => /plesk/i.test(h["x-powered-by"] ?? ""))) pleskEv.push("Header X-Powered-By: Plesk");
  if (allSubs.some((s) => /^plesk\./.test(s))) pleskEv.push("Subdomeniu plesk.");
  if (pleskEv.length > 0) return { name: "Plesk", evidence: pleskEv };

  // 3. DirectAdmin
  if (allPorts.has(2222) || allSubs.some((s) => /^directadmin\./.test(s))) {
    return { name: "DirectAdmin", evidence: [allPorts.has(2222) ? "Port 2222" : "Subdomeniu directadmin."] };
  }

  // 4. HestiaCP / VestaCP
  if (allPorts.has(8083)) return { name: "HestiaCP / VestaCP", evidence: ["Port 8083"] };

  // 5. Proxmox VE
  if (allPorts.has(8006)) return { name: "Proxmox VE (Virtualizare)", evidence: ["Port 8006"] };

  // 6. Portainer / Docker
  if (allPorts.has(9000) || allPorts.has(9443)) return { name: "Portainer / Docker", evidence: ["Port 9000/9443"] };

  // 7. Managed PaaS / SaaS
  const paasHint = params.http.flatMap((h) => h.hostingHints ?? []).find((x) => /shopify|vercel|netlify|kinsta|pantheon|wp engine/i.test(x));
  if (paasHint) return { name: `Managed PaaS (${paasHint})`, evidence: ["Header HTTP platformă"] };

  return undefined;
};

const cleanOrgWords = (s?: string) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(srl|sa|inc|llc|ltd|limited|gmbh|corp|corporation|company|the|romania|europe|online|hosting|network|networks|telecom|communications|group)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const orgsMatch = (a?: string, b?: string): boolean => {
  const ca = cleanOrgWords(a);
  const cb = cleanOrgWords(b);
  if (!ca || !cb || ca.length < 3 || cb.length < 3) return false;
  return ca.includes(cb) || cb.includes(ca);
};

export const buildHostingIntelligenceProfile = (params: {
  domain: string;
  domainProfile: DomainProfile;
  dns: DnsRecordSet;
  ips: IpProfile[];
  http: HttpProfile[];
  tls: TlsProfile[];
  ports: PortFinding[];
  subdomainDetails?: SubdomainDetail[];
  subdomains: string[];
  webOsint?: WebOsintProfile;
  reverseNs: Array<{ nameserver: string; domains: string[] }>;
}): HostingIntelligenceProfile => {
  const { domain, domainProfile, dns, ips, http, tls, ports, subdomainDetails, subdomains, webOsint, reverseNs } = params;

  // Pick primary non-CDN IP for RIPE dissection (fallback to first IP)
  const webIps = ips.filter((ip) => dns.a.includes(ip.ip) || dns.aaaa.includes(ip.ip));
  const nonCdnIp =
    webIps.find((ip) => !isAnycastCdnIp(ip)) ||
    ips.find((ip) => !isAnycastCdnIp(ip) && !/google|microsoft|outlook/i.test(ip.asn.org ?? "")) ||
    webIps[0] ||
    ips[0];

  const controlPanel = detectControlPanel({ ports, ips, subdomains, subdomainDetails, http });

  // Physical server name from PTR, non-wildcard TLS CN, or SOA mname
  const physicalServerName =
    nonCdnIp?.ptr?.[0] ||
    tls
      .map((t) => t.subject?.match(/CN=([^,]+)/i)?.[1]?.trim())
      .find((cn) => cn && !cn.startsWith("*.") && cn.toLowerCase() !== domain.toLowerCase() && !/cloudflare/i.test(cn)) ||
    dns.soaParsed?.mname;

  // RIPE Dissection & Hosting Relationship classification
  let hostingRelationship: HostingIntelligenceProfile["hostingRelationship"] = "Necunoscut";
  let relationshipReason = "Dovezi publice insuficiente pentru a stabili relația de administrare a serverului.";

  if (nonCdnIp) {
    const ripeOrgOrDescr = nonCdnIp.ripeOrg || nonCdnIp.ripeDescr || nonCdnIp.rirAllocationOwner;
    const asnOrg = nonCdnIp.asn.org;
    const statusUpper = (nonCdnIp.ripeStatus || "").toUpperCase();
    const isCdnOnly = isAnycastCdnIp(nonCdnIp);
    const domainBase = domain.split(".")[0];

    if (isCdnOnly) {
      hostingRelationship = "CDN / Proxy Edge";
      relationshipReason = `IP-ul activ (${nonCdnIp.ip}) aparține rețelei Anycast ${asnOrg || "CDN"}, ascunzând alocarea RIPE a serverului origin.`;
    } else if (nonCdnIp.usageType === "mobile-cgnat") {
      hostingRelationship = "Rețea Mobilă (APN / CGNAT / PAT)";
      relationshipReason = nonCdnIp.usageExplanation || `Pool de date mobile operat de ${asnOrg || "operator telecom"} (${nonCdnIp.networkName || "APN"}).`;
    } else if (nonCdnIp.usageType === "vpn-proxy") {
      hostingRelationship = "VPN / Proxy";
      relationshipReason = nonCdnIp.usageExplanation || `Nod VPN / Proxy detectat (${asnOrg || "operator necunoscut"}).`;
    } else if (nonCdnIp.usageType === "residential-isp") {
      hostingRelationship = "ISP Rezidențial / Broadband";
      relationshipReason = nonCdnIp.usageExplanation || `Adresă IP de acces internet abonat / rezidențial operată de ${asnOrg || "ISP"}.`;
    } else if (
      statusUpper.includes("ASSIGNED PI") ||
      (ripeOrgOrDescr && (orgsMatch(ripeOrgOrDescr, domainProfile.registrantOrg) || orgsMatch(ripeOrgOrDescr, domainBase)))
    ) {
      hostingRelationship = "Infrastructură In-House / Proprie";
      relationshipReason = `Blocul IP (${nonCdnIp.ripeInetnum || nonCdnIp.announcedPrefix || nonCdnIp.ip}) este alocat direct entității (${ripeOrgOrDescr || nonCdnIp.networkName}${statusUpper ? `, status ${statusUpper}` : ""}).`;
    } else if (
      (nonCdnIp.hostedDomains && nonCdnIp.hostedDomains.length >= 10) ||
      controlPanel?.name === "cPanel / WHM" ||
      controlPanel?.name === "Plesk" ||
      controlPanel?.name === "DirectAdmin"
    ) {
      hostingRelationship = "Shared Hosting";
      relationshipReason = `Server administrat în regim Shared Hosting (${controlPanel?.name || "multi-domeniu"}${nonCdnIp.hostedDomains?.length ? `, ${nonCdnIp.hostedDomains.length} domenii pe IP` : ""}).`;
    } else if (
      ripeOrgOrDescr &&
      asnOrg &&
      !orgsMatch(ripeOrgOrDescr, asnOrg) &&
      !/ripe|arin|apnic|lacnic|afrinic/i.test(ripeOrgOrDescr)
    ) {
      hostingRelationship = "Reseller / Sub-alocare";
      relationshipReason = `Rețeaua BGP este operată de ${asnOrg} (AS${nonCdnIp.asn.asn || "?"}), dar alocarea RIPE aparține ${ripeOrgOrDescr}${nonCdnIp.ripeMaintainer ? ` (mnt-by: ${nonCdnIp.ripeMaintainer})` : ""} — indică reseller sau infrastructură sub-închiriată.`;
    } else {
      hostingRelationship = "Furnizor Direct (VPS / Dedicat)";
      relationshipReason = `Server găzduit direct în infrastructura ${asnOrg || ripeOrgOrDescr || "furnizorului"}${statusUpper ? ` (${statusUpper})` : ""}.`;
    }
  }

  // Operator / Agency fingerprint
  const primaryHttp = http.find((h) => h.status && h.status >= 200 && h.status < 500) ?? http[0];
  const opHints = primaryHttp?.operatorHints;
  const dnsAdmin = dns.soaParsed?.rname;
  const agency = opHints?.footerAgency || opHints?.author;
  const humansCredits = webOsint?.humansTxt?.credits ?? [];

  const opSignals: string[] = [];
  if (dnsAdmin) opSignals.push(`SOA Hostmaster: ${dnsAdmin}`);
  if (agency) opSignals.push(`Agenție / Autor: ${agency}`);
  if (opHints?.wpTheme) opSignals.push(`Temă WordPress: ${opHints.wpTheme}`);
  if (opHints?.generator) opSignals.push(`Generator: ${opHints.generator}`);
  if (humansCredits.length) opSignals.push(`humans.txt: ${humansCredits[0]}`);

  // BGP Upstreams, Peers, Datacenters, IXPs from the primary non-CDN IP (or first enriched IP)
  const bgpSourceIp = nonCdnIp?.upstreams.length || nonCdnIp?.facilityPresence.length
    ? nonCdnIp
    : ips.find((i) => i.upstreams.length > 0 || i.facilityPresence.length > 0) ?? nonCdnIp;

  const bgpUpstreams = (bgpSourceIp?.upstreams ?? []).map((u) => ({
    asn: `AS${u.asn.replace(/^AS/i, "")}`,
    name: u.org
  }));
  const bgpPeers = (bgpSourceIp?.peers ?? []).slice(0, 6).map((p) => ({
    asn: `AS${p.asn.replace(/^AS/i, "")}`,
    name: p.org
  }));

  // Connections
  const tlsCoDomains = extractTlsCoDomains(tls, domain);
  const cspDomains = unique(http.flatMap((h) => h.cspDomains ?? [])).filter((d) => d !== domain.toLowerCase());
  const adsPublishers = webOsint?.adsTxt?.publishers ?? [];

  return {
    hostingRelationship,
    relationshipReason,
    ripeDissection: nonCdnIp
      ? {
          ip: nonCdnIp.ip,
          inetnum: nonCdnIp.ripeInetnum,
          netname: nonCdnIp.networkName,
          status: nonCdnIp.ripeStatus,
          org: nonCdnIp.ripeOrg || nonCdnIp.rirAllocationOwner,
          maintainer: nonCdnIp.ripeMaintainer,
          descr: nonCdnIp.ripeDescr,
          abuseEmail: nonCdnIp.abuseEmail,
          asn: nonCdnIp.asn.asn ? `AS${nonCdnIp.asn.asn}` : undefined,
          asnOrg: nonCdnIp.asn.org
        }
      : undefined,
    controlPanel,
    physicalServerName,
    operatorFingerprint: {
      dnsAdmin,
      agency,
      wpTheme: opHints?.wpTheme,
      generator: opHints?.generator,
      humansCredits,
      signals: unique(opSignals)
    },
    bgpUpstreams,
    bgpPeers,
    datacenters: bgpSourceIp?.facilityPresence ?? [],
    ixPresence: bgpSourceIp?.ixPresence ?? [],
    connections: {
      reverseNs,
      tlsCoDomains,
      cspDomains,
      adsPublishers
    }
  };
};
