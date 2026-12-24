import type {
  DnsHistoryEntry,
  DnsRecordSet,
  DomainProfile,
  HttpProfile,
  IpProfile,
  MxInfrastructureSummary,
  OriginCandidateDetailed,
  SiteIdentityProfile,
  TlsProfile
} from "../../shared/types.js";
import { unique } from "../utils.js";

export const IATA_LOCATIONS: Record<string, string> = {
  otp: "București, România",
  clj: "Cluj-Napoca, România",
  tsr: "Timișoara, România",
  ias: "Iași, România",
  fra: "Frankfurt, Germania",
  ams: "Amsterdam, Olanda",
  lhr: "Londra, Marea Britanie",
  cdg: "Paris, Franța",
  vie: "Viena, Austria",
  bud: "Budapesta, Ungaria",
  sof: "Sofia, Bulgaria",
  waw: "Varșovia, Polonia",
  prg: "Praga, Cehia",
  zrh: "Zurich, Elveția",
  mxp: "Milano, Italia",
  mad: "Madrid, Spania",
  arn: "Stockholm, Suedia",
  hel: "Helsinki, Finlanda",
  cph: "Copenhaga, Danemarca",
  dub: "Dublin, Irlanda",
  iad: "Ashburn, SUA",
  jfk: "New York, SUA",
  ewr: "Newark, SUA",
  ord: "Chicago, SUA",
  sjc: "San Jose, SUA",
  lax: "Los Angeles, SUA",
  dfw: "Dallas, SUA",
  mia: "Miami, SUA",
  sea: "Seattle, SUA",
  atl: "Atlanta, SUA",
  yyz: "Toronto, Canada",
  sin: "Singapore",
  nrt: "Tokyo, Japonia",
  hkg: "Hong Kong",
  syd: "Sydney, Australia",
  dxb: "Dubai, EAU",
  gru: "São Paulo, Brazilia"
};

export const ANYCAST_CDN_ASNS = new Set([
  "13335", // Cloudflare
  "54113", // Fastly
  "20940", // Akamai
  "16625", // Akamai
  "19551", // Imperva / Incapsula
  "30148", // Sucuri
  "200325", // BunnyCDN
  "15133", // Edgecast / Edgio
  "22822", // Limelight
  "60068"  // CDN77
]);

const PROVIDER_PATTERNS: Array<{ pattern: RegExp; name: string; role?: string }> = [
  // Romania & Regional Hosting
  { pattern: /cyber[\s_-]?folks|mxhost|gazduireweb|hostvision|h88/i, name: "Cyber Folks (România)" },
  { pattern: /romarg/i, name: "ROMARG (România)" },
  { pattern: /hostico|awesome\s*project/i, name: "Hostico (România)" },
  { pattern: /claus\s*web|clausweb/i, name: "Claus Web (România)" },
  { pattern: /gazduire\.ro|hostway/i, name: "Gazduire.ro / Hostway" },
  { pattern: /m247/i, name: "M247 Europe" },
  { pattern: /voxility/i, name: "Voxility" },
  { pattern: /gts\s*telecom|gts\.ro/i, name: "GTS Telecom (România)" },
  { pattern: /nxdata/i, name: "NXDATA (București)" },
  { pattern: /rcs[\s-]*rds|digi\.ro/i, name: "Digi / RCS & RDS" },
  { pattern: /orange\.ro/i, name: "Orange România" },
  { pattern: /vodafone\.ro/i, name: "Vodafone România" },
  { pattern: /xservers/i, name: "XServers (România)" },
  { pattern: /nav\s*communications|nav\.ro/i, name: "NAV Communications (România)" },
  { pattern: /hzone/i, name: "HZone (România)" },
  { pattern: /simplenet/i, name: "SimpleNet (România)" },
  { pattern: /chost/i, name: "cHost (România)" },
  // Global CDN / Cloud / Mail / PaaS
  { pattern: /cloudflare/i, name: "Cloudflare" },
  { pattern: /google|gmail|aspmx|ghs\.googlehosted/i, name: "Google / Google Workspace" },
  { pattern: /outlook|protection\.outlook|microsoft|azure|office365/i, name: "Microsoft 365 / Azure" },
  { pattern: /amazonaws|awsdns|cloudfront|amazon/i, name: "Amazon Web Services (AWS)" },
  { pattern: /hetzner|your-server\.de/i, name: "Hetzner (Germania/Finlanda)" },
  { pattern: /ovh\.net|ovhcloud|\bovh\b/i, name: "OVHcloud" },
  { pattern: /digitalocean/i, name: "DigitalOcean" },
  { pattern: /linode|akamai/i, name: "Akamai / Linode" },
  { pattern: /vultr|choopa/i, name: "Vultr" },
  { pattern: /contabo/i, name: "Contabo" },
  { pattern: /fastly/i, name: "Fastly" },
  { pattern: /shopify|myshopify/i, name: "Shopify" },
  { pattern: /vercel|zeit/i, name: "Vercel" },
  { pattern: /netlify/i, name: "Netlify" },
  { pattern: /heroku/i, name: "Heroku" },
  { pattern: /wpengine/i, name: "WP Engine" },
  { pattern: /kinsta/i, name: "Kinsta" },
  { pattern: /pantheon/i, name: "Pantheon" },
  { pattern: /zoho/i, name: "Zoho" },
  { pattern: /sendgrid/i, name: "SendGrid" },
  { pattern: /mailgun/i, name: "Mailgun" },
  { pattern: /mailchimp|mcsv\.net/i, name: "Mailchimp" },
  { pattern: /sendinblue|brevo/i, name: "Brevo (Sendinblue)" },
  { pattern: /postmarkapp/i, name: "Postmark" },
  { pattern: /protonmail|proton\.ch/i, name: "Proton Mail" },
  { pattern: /bunnycdn|b-cdn\.net/i, name: "BunnyCDN" },
  { pattern: /incapsula|imperva/i, name: "Imperva / Incapsula" },
  { pattern: /sucuri/i, name: "Sucuri" },
  { pattern: /godaddy|secureserver/i, name: "GoDaddy" },
  { pattern: /namecheap|registrar-servers/i, name: "Namecheap" },
  { pattern: /siteground/i, name: "SiteGround" }
];

export const identifyKnownProvider = (value?: string): string | undefined => {
  if (!value) return undefined;
  for (const item of PROVIDER_PATTERNS) {
    if (item.pattern.test(value)) return item.name;
  }
  return undefined;
};

export const isAnycastCdnIp = (ip: IpProfile): boolean => {
  if (ip.isAnycast) return true;
  if (ip.providerType === "cdn") return true;
  if (ip.asn.asn && ANYCAST_CDN_ASNS.has(ip.asn.asn)) return true;
  if (ip.originAsn && ANYCAST_CDN_ASNS.has(ip.originAsn)) return true;
  return false;
};

export const detectPtrHostingHints = (ptrs: string[]): string[] => {
  const hints: string[] = [];
  for (const ptr of ptrs) {
    const known = identifyKnownProvider(ptr);
    if (known) hints.push(`PTR: ${known} (${ptr})`);
    if (/cpanel|whm|shared|host|srv|s\d+\./i.test(ptr)) hints.push(`Server hostname: ${ptr}`);
    const awsMatch = ptr.match(/ec2-[\d-]+\.([a-z0-9-]+)\.compute\.amazonaws\.com/i);
    if (awsMatch) hints.push(`AWS Regiune: ${awsMatch[1]}`);
  }
  return unique(hints);
};

export const decodeEdgePop = (headers: Record<string, string>): { provider: string; code: string; location?: string } | undefined => {
  const cfRay = headers["cf-ray"];
  if (cfRay) {
    const code = cfRay.split("-").pop()?.trim().toUpperCase();
    if (code && code.length === 3) {
      return { provider: "Cloudflare", code, location: IATA_LOCATIONS[code.toLowerCase()] };
    }
  }
  const cfPop = headers["x-amz-cf-pop"];
  if (cfPop) {
    const code = cfPop.slice(0, 3).toUpperCase();
    return { provider: "AWS CloudFront", code, location: IATA_LOCATIONS[code.toLowerCase()] };
  }
  const vercelId = headers["x-vercel-id"];
  if (vercelId) {
    const code = vercelId.split("::")[0]?.slice(0, 3).toUpperCase();
    if (code) return { provider: "Vercel", code, location: IATA_LOCATIONS[code.toLowerCase()] };
  }
  const flyRegion = headers["fly-region"];
  if (flyRegion) {
    const code = flyRegion.trim().toUpperCase();
    return { provider: "Fly.io", code, location: IATA_LOCATIONS[code.toLowerCase()] };
  }
  const servedBy = headers["x-served-by"];
  if (servedBy && /cache-/i.test(servedBy)) {
    const match = servedBy.match(/cache-([a-z]{3})/i);
    const code = match?.[1]?.toUpperCase();
    if (code) return { provider: "Fastly", code, location: IATA_LOCATIONS[code.toLowerCase()] };
  }
  return undefined;
};

export const buildSiteIdentityProfile = (params: {
  targetType: "domain" | "ip" | "email" | "handle";
  domain: DomainProfile;
  dns: DnsRecordSet;
  ips: IpProfile[];
  http: HttpProfile[];
  tls: TlsProfile[];
  topOriginCandidate?: OriginCandidateDetailed;
  mxInfrastructure: MxInfrastructureSummary;
  dnsHistory: DnsHistoryEntry[];
}): SiteIdentityProfile => {
  const { targetType, domain, dns, ips, http, tls, topOriginCandidate, mxInfrastructure, dnsHistory } = params;

  const primaryHttp = http.find((h) => h.status && h.status >= 200 && h.status < 500) ?? http[0];
  const primaryTls = tls[0];

  // 1. Probable Entity (Client / Company)
  const entitySources: string[] = [];
  let entityName: string | undefined;
  let taxId: string | undefined;
  let agency: string | undefined;
  let contactEmail: string | undefined;

  if (primaryHttp?.entityHints?.companyName) {
    entityName = primaryHttp.entityHints.companyName;
    entitySources.push(...primaryHttp.entityHints.sources);
  }
  if (primaryHttp?.entityHints?.taxId) taxId = primaryHttp.entityHints.taxId;
  if (primaryHttp?.entityHints?.agency) agency = primaryHttp.entityHints.agency;
  if (primaryHttp?.entityHints?.email) contactEmail = primaryHttp.entityHints.email;

  if (!entityName && domain.registrantOrg && !domain.privacyDetected) {
    entityName = domain.registrantOrg;
    entitySources.push("WHOIS/RDAP");
  }
  // Check TLS OV/EV Organization
  if (!entityName && primaryTls?.subject) {
    const parts = primaryTls.subject.split(/\s+/);
    if (parts.length > 1 && !/let's encrypt|cloudflare|sni\.cloudflaressl/i.test(primaryTls.subject)) {
      // Only use if it looks like an org name, not just CN
      const orgMatch = primaryTls.subject.match(/O=([^,]+)/i);
      if (orgMatch?.[1]) {
        entityName = orgMatch[1].trim();
        entitySources.push("Certificat TLS (OV/EV)");
      }
    }
  }

  // 2. Identify CDN / Edge vs Real Origin IP
  const webIps = ips.filter((ip) => dns.a.includes(ip.ip) || dns.aaaa.includes(ip.ip));
  const cdnIp = webIps.find(isAnycastCdnIp) ?? ips.find(isAnycastCdnIp);
  const nonCdnOriginIp =
    (topOriginCandidate && ips.find((ip) => ip.ip === topOriginCandidate.ip && !isAnycastCdnIp(ip))) ||
    webIps.find((ip) => !isAnycastCdnIp(ip)) ||
    // Fallback to SPF ip4: or non-CDN mail/subdomain IP (not Google/Microsoft)
    ips.find(
      (ip) =>
        !isAnycastCdnIp(ip) &&
        !/google|microsoft|outlook/i.test(ip.asn.org ?? "") &&
        (dns.spf?.ips.includes(ip.ip) || !mxInfrastructure.ips.includes(ip.ip) || targetType === "ip")
    ) ||
    ips.find((ip) => !isAnycastCdnIp(ip) && !/google|microsoft/i.test(ip.asn.org ?? ""));

  const activeHostIp = nonCdnOriginIp ?? webIps[0] ?? ips[0];
  const hostingEvidence: string[] = [];

  // Determine hosting provider name
  let hostingProvider =
    identifyKnownProvider(activeHostIp?.ripeDescr) ||
    identifyKnownProvider(activeHostIp?.asn.org) ||
    identifyKnownProvider(activeHostIp?.rirAllocationOwner) ||
    identifyKnownProvider(activeHostIp?.abuseEmail) ||
    identifyKnownProvider(activeHostIp?.ptr.join(" ")) ||
    activeHostIp?.asn.org ||
    activeHostIp?.rirAllocationOwner;

  // Check historical / mail.* hints if current web IP is behind CDN
  if (!nonCdnOriginIp && cdnIp) {
    const mailHistoryHint = dnsHistory.find((h) => h.value.includes("(mail.*)") || h.value.includes("(webmail.*)"));
    if (mailHistoryHint) {
      hostingEvidence.push(`Istoric mail.*: ${mailHistoryHint.value}`);
    }
    for (const spfProv of dns.spf?.providers ?? []) {
      const known = identifyKnownProvider(spfProv);
      if (known && !/google|microsoft/i.test(known)) {
        hostingProvider = known;
        hostingEvidence.push(`SPF include: ${spfProv}`);
        break;
      }
    }
  }

  if (activeHostIp?.ripeDescr) hostingEvidence.push(`RIPE descr: ${activeHostIp.ripeDescr}`);
  if (activeHostIp?.asn.asn) hostingEvidence.push(`ASN: AS${activeHostIp.asn.asn} (${activeHostIp.asn.org ?? "N/A"})`);
  if (activeHostIp?.ptr?.[0]) hostingEvidence.push(`PTR: ${activeHostIp.ptr[0]}`);
  if (activeHostIp?.abuseEmail) hostingEvidence.push(`Abuse: ${activeHostIp.abuseEmail}`);

  // Determine server type
  let serverType: SiteIdentityProfile["hosting"]["serverType"] = "Necunoscut";
  const hostedCount = activeHostIp?.hostedDomains?.length;
  const allHttpHints = http.flatMap((h) => h.hostingHints ?? []);
  const hasSharedSan = Boolean(primaryTls && primaryTls.san.length > 15 && !primaryTls.san.every((s) => s.endsWith(domain.domain)));

  if (!nonCdnOriginIp && cdnIp) {
    serverType = "Protejat de CDN";
  } else if (activeHostIp?.usageType === "mobile-cgnat") {
    serverType = "Rețea Mobilă (CGNAT / PAT)";
  } else if (activeHostIp?.usageType === "vpn-proxy") {
    serverType = "VPN / Proxy";
  } else if (activeHostIp?.usageType === "residential-isp") {
    serverType = "ISP Rezidențial / Broadband";
  } else if (
    (hostedCount && hostedCount >= 10) ||
    hasSharedSan ||
    allHttpHints.some((h) => /litespeed|cpanel|plesk|directadmin|shared/i.test(h)) ||
    activeHostIp?.ptr.some((p) => /cpanel|shared|s\d+\./i.test(p))
  ) {
    serverType = "Shared Hosting";
  } else if (
    activeHostIp?.providerType === "cloud" ||
    Object.values(dns.cnames ?? {}).flat().some((c) => /shopify|vercel|netlify|heroku|azurewebsites|cloudfront|wpengine|kinsta/i.test(c))
  ) {
    serverType = "Cloud / PaaS";
  } else if (activeHostIp?.flags?.isHosting || activeHostIp?.usageType === "datacenter-vps" || activeHostIp?.usageType === "enterprise-inhouse") {
    serverType = "VPS / Dedicat";
  } else if (activeHostIp) {
    serverType = "Necunoscut";
  }

  // 3. Location (Physical Unicast vs Edge Anycast)
  const edgePop = http.map((h) => h.edgePop).find(Boolean);
  const edgeProvider = edgePop?.provider ?? (cdnIp ? identifyKnownProvider(cdnIp.asn.org) ?? cdnIp.asn.org : undefined);
  const edgeLocation = edgePop
    ? `${edgePop.location ?? edgePop.code} (PoP: ${edgePop.code})`
    : cdnIp
      ? `Anycast (${cdnIp.asn.org ?? "CDN"})`
      : undefined;

  const physicalGeoParts = nonCdnOriginIp
    ? [nonCdnOriginIp.geo.city, nonCdnOriginIp.geo.country].filter(Boolean)
    : [];
  const physicalLocation = physicalGeoParts.length > 0 ? physicalGeoParts.join(", ") : undefined;
  const datacenter = nonCdnOriginIp?.facilityPresence?.[0];

  // 4. Stack
  const dnsProvider =
    identifyKnownProvider(dns.ns.join(" ")) ||
    identifyKnownProvider(dns.soaParsed?.mname) ||
    dns.ns[0];

  const mailProvider =
    identifyKnownProvider(dns.mx.map((m) => m.exchange).join(" ")) ||
    mxInfrastructure.providers[0] ||
    dns.mx[0]?.exchange;

  const webServerHeader = primaryHttp?.headers["server"];
  const cmsTech = unique([
    ...http.flatMap((h) => h.technologies),
    ...allHttpHints
  ]).filter((t) => !t.startsWith("Server:"));

  const cnameSaas = Object.values(dns.cnames ?? {})
    .flat()
    .map((c) => identifyKnownProvider(c))
    .filter((v): v is string => Boolean(v));

  const saasServices = unique([
    ...(dns.saasVerifications ?? []),
    ...cnameSaas,
    ...(dns.spf?.providers.map((p) => identifyKnownProvider(p) ?? p) ?? []),
    ...http.flatMap((h) => h.assetCdns ?? [])
  ]);

  return {
    probableEntity: {
      name: entityName,
      taxId,
      agency,
      contactEmail,
      sources: unique(entitySources)
    },
    hosting: {
      provider: hostingProvider,
      serverType,
      serverHostname: activeHostIp?.ptr?.[0],
      originIp: nonCdnOriginIp?.ip,
      abuseEmail: activeHostIp?.abuseEmail,
      sharedDomainCount: hostedCount,
      evidence: unique(hostingEvidence)
    },
    location: {
      physicalLocation,
      datacenter,
      isUnicast: Boolean(nonCdnOriginIp),
      edgeLocation,
      edgeProvider
    },
    stack: {
      dnsProvider,
      cdnWaf: edgeProvider,
      webServer: webServerHeader,
      cmsTech,
      mailProvider,
      saasServices,
      spfIps: dns.spf?.ips ?? []
    }
  };
};
