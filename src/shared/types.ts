export type ScanMode =
  | "passive"
  | "controlled-active"
  | "active-discovery"
  | "network-map"
  | "dns-only";

export type ScanStatus = "queued" | "running" | "done" | "failed" | "pending" | "scanning" | "completed";

export type ActiveOptions = {
  nmap: boolean;
  traceroute: boolean;
  dnsBruteforce: boolean;
  vhostProbe: boolean;
  httpFingerprint: boolean;
  tlsInspect: boolean;
  bannerGrab: boolean;
  infrastructureTrace: boolean;
  wappalyzer: boolean;
  dirbust: boolean;
  quicProbe: boolean;
  dnsAlterations: boolean;
  dnsAxfr: boolean;
  jarmFingerprint: boolean;
  maxPorts: number;
  maxHosts: number;
  maxDepth: number;
  concurrency: number;
  rateLimit: number;
  timeoutMs: number;
};

export type ScanRequest = {
  targetType?: "domain" | "ip" | "email" | "handle" | "phone";
  target: string;
  mode: ScanMode;
  options?: Partial<ActiveOptions>;
};

export type SourceRef = {
  name: string;
  url?: string;
  confidence: "high" | "medium" | "low";
  note?: string;
};

export type DomainProfile = {
  domain: string;
  registry?: string;
  registrar?: string;
  registrantOrg?: string;
  adminContact?: string;
  techContact?: string;
  statuses: string[];
  nameservers: string[];
  privacyDetected: boolean;
  importantDates: Record<string, string>;
  sources: SourceRef[];
};

export type OwnershipTimelineItem = {
  date: string;
  type: "registrar" | "nameserver" | "certificate" | "dns" | "rdap";
  value: string;
  source: SourceRef;
};

export type DnsRecordSet = {
  a: string[];
  aaaa: string[];
  ns: string[];
  mx: Array<{ exchange: string; priority: number }>;
  txt: string[];
  soa?: string;
  soaParsed?: { mname?: string; rname?: string };
  caa: string[];
  ptr: Record<string, string[]>;
  cnames?: Record<string, string[]>;
  spf?: {
    raw?: string;
    ips: string[];
    includes: string[];
    providers: string[];
  };
  saasVerifications?: string[];
  dkimSelectors?: string[];
  emailSecurity?: {
    bimi?: { raw: string; logoUrl?: string; authorityUrl?: string };
    mtaSts?: { id?: string; mode?: string; maxAge?: number; mx?: string[] };
    tlsRpt?: { raw: string; rua?: string };
  };
  dnssec: boolean;
  ttl: Record<string, number>;
  wildcard: boolean;
  zoneTransfer: "blocked" | "open" | "unknown";
  warnings: string[];
};

export type GeoPoint = {
  country?: string;
  region?: string;
  city?: string;
  lat?: number;
  lon?: number;
  source?: string;
};

export type AsnProfile = {
  asn?: string;
  org?: string;
  cidr?: string;
  rir?: string;
  route?: string;
  facCount?: number;
  ixCount?: number;
  website?: string;
};

export type ProviderConfidence = "high" | "medium" | "low";

export type InfrastructureProvider = {
  role: "domain-owner" | "dns" | "email" | "cdn" | "hosting" | "asn" | "rir" | "upstream" | "peer" | "facility" | "unknown";
  name: string;
  evidence: SourceRef[];
  confidence: ProviderConfidence;
};

export type UpstreamRelation = {
  asn: string;
  org?: string;
  relationship: "upstream" | "peer" | "downstream" | "unknown";
  source: SourceRef;
};

export type AllocationChain = {
  rir?: string;
  networkName?: string;
  allocationOwner?: string;
  parentNetwork?: string;
  startAddress?: string;
  endAddress?: string;
  announcedPrefix?: string;
  originAsn?: string;
  originOrg?: string;
};

export type NetworkLeaseSignal = {
  kind: "in-house" | "direct-provider" | "cdn-proxy" | "reseller" | "subleased" | "suballocated" | "unknown";
  message: string;
  confidence: ProviderConfidence;
  evidence: SourceRef[];
};

export type IpUsageType =
  | "mobile-cgnat"
  | "residential-isp"
  | "vpn-proxy"
  | "cdn-edge"
  | "shared-hosting"
  | "datacenter-vps"
  | "enterprise-inhouse"
  | "unknown";

export type IpGeoSourceEntry = {
  source: string;
  city?: string;
  region?: string;
  country?: string;
  postal?: string;
  lat?: number;
  lon?: number;
};

export type IpProfile = {
  ip: string;
  ptr: string[];
  fcrdnsConfirmed?: boolean;
  hostedDomains?: string[];
  asn: AsnProfile;
  geo: GeoPoint;
  geoSources?: IpGeoSourceEntry[];
  geoConsensus?: {
    level: "high" | "country-only" | "unknown";
    label: string;
  };
  timezone?: string;
  postal?: string;
  isp?: string;
  asName?: string;
  operatorDomain?: string;
  providerType: "cloud" | "cdn" | "isp" | "enterprise" | "unknown";
  usageType?: IpUsageType;
  usageLabel?: string;
  usageExplanation?: string;
  flags?: {
    isMobile: boolean;
    isHosting: boolean;
    isProxy: boolean;
    isAnycast: boolean;
  };
  isAnycast?: boolean;
  abuseEmail?: string;
  ripeDescr?: string;
  ripeMaintainer?: string;
  ripeStatus?: string;
  ripeOrg?: string;
  ripeInetnum?: string;
  ripeCreated?: string;
  ripeLastModified?: string;
  ripeOrgAddress?: string;
  cidrSize?: number;
  cidrRange?: string;
  hostingHints?: string[];
  ipIntel?: IpThreatIntel;
  landlord?: string;
  rirAllocationOwner?: string;
  networkName?: string;
  parentNetwork?: string;
  originAsn?: string;
  announcedPrefix?: string;
  upstreams: UpstreamRelation[];
  peers: UpstreamRelation[];
  ixPresence: string[];
  facilityPresence: string[];
  sources: SourceRef[];
};

export type IpSupplyChain = {
  ip: string;
  providerRole: "cdn" | "hosting" | "email" | "dns" | "unknown";
  allocation: AllocationChain;
  leaseSignals: NetworkLeaseSignal[];
  upstreams: UpstreamRelation[];
  peers: UpstreamRelation[];
  ixPresence: string[];
  facilityPresence: string[];
  confidence: ProviderConfidence;
};

export type InfrastructureSupplyChain = {
  domainOwner?: string;
  roleProviders: InfrastructureProvider[];
  ipChains: IpSupplyChain[];
  verdict:
    | "In-house infrastructure"
    | "Direct provider"
    | "CDN/proxy provider"
    | "Hosted by reseller"
    | "Likely subleased network"
    | "Unknown, insufficient public evidence";
  confidence: ProviderConfidence;
  evidence: SourceRef[];
  warnings: string[];
};

export type NetworkHop = {
  hop: number;
  ip?: string;
  host?: string;
  rttMs?: number;
  asn?: AsnProfile;
  geo?: GeoPoint;
};

export type PortFinding = {
  host: string;
  port: number;
  protocol: "tcp";
  state: "open" | "closed" | "filtered" | "unknown";
  service?: string;
  product?: string;
  version?: string;
  source: "nmap" | "tcp-connect";
};

export type ServiceBanner = {
  host: string;
  port: number;
  banner: string;
  protocol: string;
};

export type TlsProfile = {
  host: string;
  validFrom?: string;
  validTo?: string;
  issuer?: string;
  subject?: string;
  san: string[];
  protocol?: string;
  cipher?: string;
};

export type HttpProfile = {
  url: string;
  status?: number;
  redirects: string[];
  title?: string;
  headers: Record<string, string>;
  cookies: Array<{ name: string; flags: string[] }>;
  technologies: string[];
  edgePop?: { provider: string; code: string; location?: string };
  hostingHints?: string[];
  entityHints?: {
    companyName?: string;
    taxId?: string;
    email?: string;
    phone?: string;
    address?: string;
    agency?: string;
    sources: string[];
  };
  trackingIds?: string[];
  assetCdns?: string[];
  thirdPartyServices?: {
    payments: string[];
    crmChat: string[];
    analytics: string[];
  };
  cspDomains?: string[];
  operatorHints?: {
    wpTheme?: string;
    generator?: string;
    author?: string;
    poweredBy?: string;
    footerAgency?: string;
  };
  sensitiveFiles?: string[];
  vhostResponses?: Record<string, number>;
  quicSupported?: boolean;
  errorSignature?: string;
};



export type EvidenceType = "supporting" | "contradiction" | "neutral";
export type EvidenceFamily =
  | "DNS"
  | "TLS"
  | "HTTP"
  | "Certificate"
  | "BGP_ASN"
  | "RIR_RDAP"
  | "Reverse_DNS"
  | "Historical"
  | "Infrastructure"
  | "Port_Service"
  | "Geolocation"
  | "Email"
  | "Email_Auth";

export type EvidenceSignal = {
  id: string;
  type: EvidenceType;
  family: EvidenceFamily;
  strength: "strong" | "medium" | "weak";
  title: string;
  description: string;
  observedData: string;
  source: string;
  timestamp: string;
  relation: string;
};

export type CandidateClassification =
  | "direct web origin"
  | "probable origin"
  | "possible origin"
  | "CDN/WAF edge"
  | "shared hosting"
  | "unrelated"
  | "email-only";

export type AttributionConfidences = {
  origin: number;
  hosting: number;
  network: number;
  allocation: number;
  application: number;
  customer: number;
  geo: number;
  email: number;
};

export type EvidenceBucket = {
  dns: EvidenceSignal[];
  subdomain: EvidenceSignal[];
  ct: EvidenceSignal[];
  http: EvidenceSignal[];
  tls: EvidenceSignal[];
  ptr: EvidenceSignal[];
  port: EvidenceSignal[];
  bgp: EvidenceSignal[];
  rir: EvidenceSignal[];
  infrastructure: EvidenceSignal[];
  mx: EvidenceSignal[];
  historical: EvidenceSignal[];
};

export type OriginCandidateDetailed = {
  ip: string;
  domain: string;
  classification: "direct web origin" | "probable origin" | "possible origin" | "CDN/WAF edge" | "shared hosting" | "email-only" | "unrelated";
  evidence: EvidenceBucket;
  ownershipChain: DecoupledOwnershipModel;
  confidenceRating: "HIGH CONFIDENCE" | "MEDIUM CONFIDENCE" | "LOW CONFIDENCE" | "NOT ESTABLISHED";
  explanation: string;
  // Legacy fields below (to keep UI from completely breaking if it relies on them)
  score: number; 
  confidences: AttributionConfidences;
  supportingSignals: EvidenceSignal[];
  contradictionSignals: EvidenceSignal[];
  provider: string;
  asn: string;
  location: string;
  relativeRank?: number;
  missingEvidence?: string[];
  inconclusive?: boolean;
};

export type ConfidenceRating = "high" | "medium" | "low" | "none";

export type OwnershipConceptType =
  | "ipPrefix"
  | "rirAllocation"
  | "asnOperation"
  | "networkOperation"
  | "hostingProvider"
  | "applicationOperator"
  | "emailProvider"
  | "probableCustomer"
  | "estimatedLocation";

export type OwnershipConcept = {
  concept: OwnershipConceptType;
  label: string;
  identity: string;
  confidence: number;
  confidenceRating?: ConfidenceRating;
  evidenceCount: number;
  explanation: string;
  details?: Record<string, any>;
  signals?: EvidenceSignal[];
  status?: "Confirmed" | "Inferred from BGP" | "Unknown" | "Inferred";
};

export type DecoupledOwnershipModel = {
  ipPrefix: OwnershipConcept;
  rirAllocation: OwnershipConcept;
  asnOperation: OwnershipConcept;
  networkOperation: OwnershipConcept;
  hostingProvider: OwnershipConcept;
  applicationOperator: OwnershipConcept;
  probableCustomer: OwnershipConcept;
  estimatedLocation: OwnershipConcept;
};

export type EmailOwnershipModel = {
  ipPrefix: OwnershipConcept;
  rirAllocation: OwnershipConcept;
  asnOperation: OwnershipConcept;
  networkOperation: OwnershipConcept;
  emailProvider: OwnershipConcept;
  applicationOperator: OwnershipConcept;
  probableCustomer: OwnershipConcept;
  estimatedLocation: OwnershipConcept;
};

export type MxCandidateDetailed = {
  ip: string;
  hostname: string;
  priority: number;
  ownershipChain: EmailOwnershipModel;
  evidence: EvidenceBucket;
};

export type MxInfrastructureSummary = {
  domain: string;
  mxRecords: { exchange: string; priority: number }[];
  ips: string[];
  providers: string[];
  isolatedFromWebOrigin: boolean;
  candidates: MxCandidateDetailed[];
};

export type NarrativeVerdict = {
  summary: string;
  classification: string;
  confidenceScore: number;
  explanation: string;
  keyEvidence: string[];
};

export type RiskFinding = {
  id: string;
  severity: "info" | "low" | "medium" | "high";
  title: string;
  detail: string;
  evidence?: string;
};

export type OriginCandidate = {
  ip: string;
  source: string;
  provider: string;
  confidence: "high" | "medium" | "low";
};

export type SiteIdentityProfile = {
  probableEntity: {
    name?: string;
    taxId?: string;
    agency?: string;
    contactEmail?: string;
    sources: string[];
  };
  hosting: {
    provider?: string;
    serverType:
      | "Shared Hosting"
      | "VPS / Dedicat"
      | "Cloud / PaaS"
      | "Protejat de CDN"
      | "Rețea Mobilă (CGNAT / PAT)"
      | "ISP Rezidențial / Broadband"
      | "VPN / Proxy"
      | "Necunoscut";
    serverHostname?: string;
    originIp?: string;
    abuseEmail?: string;
    sharedDomainCount?: number;
    evidence: string[];
  };
  location: {
    physicalLocation?: string;
    datacenter?: string;
    isUnicast: boolean;
    edgeLocation?: string;
    edgeProvider?: string;
  };
  stack: {
    dnsProvider?: string;
    cdnWaf?: string;
    webServer?: string;
    cmsTech: string[];
    mailProvider?: string;
    saasServices: string[];
    spfIps: string[];
  };
};

export type HandlePlatformMatch = {
  platform: string;
  url: string;
  username: string;
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  extra?: string;
};

export type EmailOsintProfile = {
  email?: string;
  handle?: string;
  classification?: {
    isRoleBased: boolean;
    isFreeWebmail: boolean;
    isDisposable: boolean;
    category: "Personală / Corporate" | "Adresă de rol (Role-based)" | "Webmail gratuit" | "Email temporar (Disposable)";
  };
  gravatar?: {
    found: boolean;
    displayName?: string;
    avatarUrl?: string;
    location?: string;
    about?: string;
    profileUrl?: string;
    accounts?: Array<{ name: string; url: string }>;
  };
  pgpKeys: Array<{
    keyId: string;
    createdAt?: string;
    uids: string[];
    relatedEmails: string[];
  }>;
  breaches?: {
    checked: boolean;
    count: number;
    names: string[];
    source: string;
  };
  handleProfiles: HandlePlatformMatch[];
};

export type IpThreatIntel = {
  ip: string;
  riskScore?: number;
  riskLevel?: "clean" | "benign-riot" | "low" | "suspicious" | "malicious";
  riskReasons?: string[];
  threatFeeds?: string[];
  greyNoise?: {
    noise: boolean;
    riot: boolean;
    classification?: "malicious" | "benign" | "unknown" | string;
    name?: string;
    lastSeen?: string;
    link?: string;
  };
  stopForumSpam?: {
    appears: boolean;
    frequency: number;
    lastSeen?: string;
    torExit?: boolean;
  };
  dshield?: {
    count: number;
    attacks: number;
    maxRisk?: number;
    threatFeeds?: string[];
  };
  abuseIpDb?: {
    confidenceScore: number;
    totalReports: number;
    lastReportedAt?: string;
  };
  internetDb?: {
    ports: number[];
    hostnames: string[];
    cpes: string[];
    tags: string[];
    vulns: string[];
  };
  dnsbl: {
    listed: boolean;
    lists: Array<{ list: string; listed: boolean }>;
  };
  isTorExit: boolean;
  rpki?: "valid" | "invalid" | "not-found" | "unknown";
  bgpHistory?: Array<{ asn: string; firstSeen?: string; lastSeen?: string }>;
};

export type WebOsintProfile = {
  wayback?: {
    firstCapture?: string;
    lastCapture?: string;
    archiveUrl?: string;
    available: boolean;
  };
  securityTxt?: {
    found: boolean;
    contacts: string[];
    policy?: string;
    encryption?: string;
  };
  robotsTxt?: {
    found: boolean;
    disallowedPaths: string[];
    sitemaps: string[];
    cmsHints: string[];
  };
  sitemap?: {
    found: boolean;
    urlCount: number;
    lastModified?: string;
  };
  humansTxt?: {
    found: boolean;
    snippet?: string;
    credits: string[];
  };
  adsTxt?: {
    found: boolean;
    publishers: Array<{ network: string; publisherId: string; relation?: string }>;
  };
  thirdParty: {
    payments: string[];
    crmChat: string[];
    analytics: string[];
    assetCdns: string[];
  };
};

export type SubdomainDetail = {
  hostname: string;
  category: "Web / App" | "Email" | "Admin / Panel" | "API / Dev" | "VPN / Remote" | "CDN / Assets" | "Infrastructură";
  ips: string[];
  cname?: string;
  provider?: string;
  asn?: string;
  isCdn: boolean;
  isDirectOriginCandidate: boolean;
  httpStatus?: number;
  httpTitle?: string;
  httpServer?: string;
  danglingCname?: boolean;
  sources: string[];
};

export type HostingIntelligenceProfile = {
  hostingRelationship:
    | "Infrastructură In-House / Proprie"
    | "Reseller / Sub-alocare"
    | "Furnizor Direct (VPS / Dedicat)"
    | "Shared Hosting"
    | "CDN / Proxy Edge"
    | "Rețea Mobilă (APN / CGNAT / PAT)"
    | "ISP Rezidențial / Broadband"
    | "VPN / Proxy"
    | "Necunoscut";
  relationshipReason: string;
  ripeDissection?: {
    ip: string;
    inetnum?: string;
    netname?: string;
    status?: string;
    org?: string;
    maintainer?: string;
    descr?: string;
    abuseEmail?: string;
    asn?: string;
    asnOrg?: string;
  };
  controlPanel?: {
    name: string;
    evidence: string[];
  };
  physicalServerName?: string;
  operatorFingerprint: {
    dnsAdmin?: string;
    agency?: string;
    wpTheme?: string;
    generator?: string;
    humansCredits: string[];
    signals: string[];
  };
  bgpUpstreams: Array<{ asn: string; name?: string }>;
  bgpPeers: Array<{ asn: string; name?: string }>;
  datacenters: string[];
  ixPresence: string[];
  connections: {
    reverseNs: Array<{ nameserver: string; domains: string[] }>;
    tlsCoDomains: string[];
    cspDomains: string[];
    adsPublishers: Array<{ network: string; publisherId: string; relation?: string }>;
  };
};

export type PhoneLineTypeCategory =
  | "mobile"
  | "fixed_line"
  | "fixed_voip"
  | "non_fixed_voip"
  | "voip"
  | "toll_free"
  | "premium_rate"
  | "shared_cost"
  | "uan"
  | "pager"
  | "unknown";

export type PhoneInfraCategory =
  | "telecom_isp"
  | "cpaas_voip"
  | "cloud_hyperscaler"
  | "hosting_datacenter"
  | "enterprise_other"
  | "unknown";

export type PhoneOsintProfile = {
  query: string;
  queriedAt: string;
  durationMs: number;
  cached: boolean;
  parsed: {
    raw: string;
    normalized: string;
    kind: "phone" | "sip_uri";
    e164?: string;
    nationalFormat?: string;
    internationalFormat?: string;
    countryCode?: string;
    countryCallingCode?: string;
    nationalNumber?: string;
    isValid?: boolean;
    isPossible?: boolean;
    libLineType?: PhoneLineTypeCategory;
    sipUser?: string;
    sipDomain?: string;
    sipPort?: number;
    sipTransport?: string;
  };
  summary: {
    headline: string;
    lineType: PhoneLineTypeCategory;
    isVoipSuspected: boolean;
    voipConfidence: "confirmed" | "high" | "medium" | "low" | "none";
    currentProvider: string;
    originalAllocator?: string;
    isPorted?: boolean | null;
    mcc?: string;
    mnc?: string;
    primaryInfrastructure?: string;
    infraCategory: PhoneInfraCategory;
    detectedVendors: string[];
    highlights: string[];
  };
  ancom?: {
    matched: boolean;
    prefix: string;
    category: string;
    region?: string;
    originalOperator: string;
    operatorDomain?: string;
    isNomadicVoip: boolean;
    voipLikelihood: "low" | "medium" | "high";
    portabilityNote: string;
    notes: string;
  };
  dnsInfra: {
    enumDomain?: string;
    enumRecords: Array<{
      order: number;
      preference: number;
      flags: string;
      service: string;
      regexp: string;
      replacement: string;
      extractedUri?: string;
    }>;
    inspectedDomain?: string;
    domainSource?: "sip_uri" | "enum_naptr" | "operator_reference";
    domainRegistration?: {
      domain: string;
      registrar?: string;
      status?: string[];
      nameservers?: string[];
      createdAt?: string;
      updatedAt?: string;
    };
    srvRecords: Array<{
      service: string;
      protocol: string;
      host: string;
      port: number;
      priority: number;
      weight: number;
    }>;
    naptrRecords: Array<{
      order: number;
      preference: number;
      flags: string;
      service: string;
      regexp: string;
      replacement: string;
      extractedUri?: string;
    }>;
    ucaasTxtHints: string[];
    hosts: Array<{
      ip: string;
      version: 4 | 6;
      sourceHost?: string;
      ptr: string[];
      asn?: string;
      asnHolder?: string;
      bgpPrefix?: string;
      country?: string;
      rdapNetName?: string;
      rdapOrg?: string;
      rdapHandle?: string;
      rdapAbuseEmail?: string;
      infraCategory: PhoneInfraCategory;
      matchedVendor?: string;
    }>;
    tlsProbes: Array<{
      host: string;
      port: number;
      subjectCn?: string;
      issuer?: string;
      san: string[];
      validFrom?: string;
      validTo?: string;
      protocol?: string;
    }>;
    warnings: string[];
  };
  liveProviders: Array<{
    provider: "telnyx" | "twilio" | "ipqs" | "portabilitate_ro";
    enabled: boolean;
    ok: boolean;
    latencyMs: number;
    error?: string;
    carrierName?: string;
    originalCarrier?: string;
    lineType?: PhoneLineTypeCategory;
    isVoip?: boolean;
    isPorted?: boolean;
    portedDate?: string;
    mcc?: string;
    mnc?: string;
    riskScore?: number;
    prepaid?: boolean;
    active?: boolean;
    country?: string;
  }>;
  providerStatuses: Array<{
    id: string;
    name: string;
    tier: "free" | "optional_api";
    enabled: boolean;
    description: string;
  }>;
  sourcesUsed: string[];
  warnings: string[];
};

export type ScanResult = {
  targetType?: "domain" | "ip" | "email" | "handle" | "phone";
  originalTarget?: string;
  dnsHistory?: DnsHistoryEntry[];
  identityProfile?: SiteIdentityProfile;
  emailOsint?: EmailOsintProfile;
  phoneOsint?: PhoneOsintProfile;
  webOsint?: WebOsintProfile;
  subdomainDetails?: SubdomainDetail[];
  hostingIntel?: HostingIntelligenceProfile;
  id?: string;
  targetDomain?: string;
  timestamp?: string;
  status?: ScanStatus;
  progress?: number;
  currentStage?: string;
  stageName?: string;
  domain: DomainProfile;
  ownership: DecoupledOwnershipModel | OwnershipTimelineItem[] | any;
  dns: DnsRecordSet;
  ips: IpProfile[];
  network: NetworkHop[];
  ports: PortFinding[];
  banners: ServiceBanner[];
  tls: TlsProfile[];
  http: HttpProfile[];
  subdomains: string[];
  infrastructure: InfrastructureSupplyChain;
  risks: RiskFinding[];
  warnings: string[];
  origins: OriginCandidate[];
  candidates: OriginCandidateDetailed[];
  topOriginCandidate?: OriginCandidateDetailed;
  decoupledOwnership?: DecoupledOwnershipModel;
  ownershipModel?: DecoupledOwnershipModel;
  mxInfrastructure: MxInfrastructureSummary;
  narrativeVerdict: NarrativeVerdict;
};

export type ScanProgress = {
  scanId: string;
  status: ScanStatus;
  stage: string;
  message: string;
  percent: number;
  at: string;
};

export type ScanJob = {
  id: string;
  request: ScanRequest;
  status: ScanStatus;
  createdAt: string;
  updatedAt: string;
  progress: ScanProgress[];
  result?: ScanResult;
  error?: string;
};


export type DnsHistoryEntry = {
  type: "A" | "NS" | "MX" | "CERT" | "AAAA" | "CNAME" | "TXT" | string;
  value: string;
  firstSeen?: string;
  lastSeen?: string;
  source: string;
};
