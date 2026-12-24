import dns from "node:dns/promises";
import type {
  ActiveOptions,
  ScanProgress,
  ScanRequest,
  ScanResult,
  OriginCandidate,
  MxInfrastructureSummary,
  NarrativeVerdict,
  DomainProfile,
  DnsRecordSet,
  DnsHistoryEntry,
  IpProfile,
  HttpProfile,
  TlsProfile,
  PortFinding
} from "../shared/types.js";
import { serverConfig } from "./config.js";
import { getDnsDeepScan, discoverSubdomains, probeDkimSelectors, emptyDns, generateDnsAlterations, probeAxfr } from "./modules/dns.js";
import { getDomainProfile } from "./modules/domain.js";
import { collectHttp, inspectTls } from "./modules/http.js";
import { collectCtSubdomains } from "./modules/passive.js";
import { fetchDnsHistory, deduplicateDnsHistory } from "./modules/history.js";
import { getIpProfile, fetchReverseIpDomains, fetchIpPassiveDnsHistory } from "./modules/ip.js";
import { collectAllEvidence, collectMxEvidence } from "./modules/evidenceEngine.js";
import { grabBanners, runDiscreteNmap, runTraceroute } from "./modules/active.js";
import { buildInfrastructureSupplyChain } from "./modules/infrastructure.js";
import { buildSiteIdentityProfile, isAnycastCdnIp } from "./modules/providers.js";
import { collectEmailOsint } from "./modules/emailOsint.js";
import { collectPhoneOsint } from "./modules/phoneOsint.js";
import { collectIpThreatIntel } from "./modules/ipIntel.js";
import { collectWebOsint } from "./modules/webOsint.js";
import { collectDetailedSubdomains } from "./modules/subdomains.js";
import { buildHostingIntelligenceProfile, fetchReverseNsDomains } from "./modules/connections.js";
import { limitList, unique, parseTargetContext, processInChunks } from "./utils.js";

export type ProgressSink = (progress: Omit<ScanProgress, "scanId" | "at">) => void;

export const mergeOptions = (options?: Partial<ActiveOptions>): ActiveOptions => {
  const merged = { ...serverConfig.defaultOptions, ...options };
  if (!serverConfig.activeEnabled) {
    merged.nmap = false;
    merged.traceroute = false;
    merged.dnsBruteforce = false;
    merged.vhostProbe = false;
    merged.bannerGrab = false;
    merged.infrastructureTrace = false;
    merged.wappalyzer = false;
    merged.dirbust = false;
    merged.quicProbe = false;
    merged.dnsAlterations = false;
    merged.dnsAxfr = false;
    merged.jarmFingerprint = false;
  }
  merged.maxHosts = Math.min(Math.max(1, merged.maxHosts), 100);
  merged.maxPorts = Math.min(Math.max(1, merged.maxPorts), 100);
  merged.maxDepth = Math.min(Math.max(0, merged.maxDepth), 30);
  merged.concurrency = Math.min(Math.max(1, merged.concurrency), 8);
  merged.rateLimit = Math.max(0, merged.rateLimit);
  merged.timeoutMs = Math.min(Math.max(3000, merged.timeoutMs), 60000);
  return merged;
};

const activeAllowed = (mode: ScanRequest["mode"]) => ["controlled-active", "active-discovery", "network-map"].includes(mode);

const ipListFromDns = (dnsResult: ScanResult["dns"]) => unique([...dnsResult.a, ...dnsResult.aaaa]);

export const runScan = async (request: ScanRequest, emit: ProgressSink): Promise<ScanResult> => {
  const { type: targetType, normalized: domain, original, handle } = parseTargetContext(request.target);
  const options = mergeOptions(request.options);

  if (request.mode === "active-discovery") {
    // Enable high-value active modules without forcing dead-weight probes (dirbust/traceroute/vhost/axfr/alterations)
    options.nmap = true;
    options.dnsBruteforce = true;
    options.httpFingerprint = true;
    options.tlsInspect = true;
    options.infrastructureTrace = true;
    options.wappalyzer = true;
    options.maxHosts = Math.min(options.maxHosts, 30);
    options.maxPorts = Math.min(options.maxPorts, 20);
  }

  // Per-scan caches to eliminate redundant network queries
  const peeringCache = new Map<string, Promise<any>>();
  const ipCache = new Map<string, Promise<IpProfile>>();
  const getCachedIpProfile = (ip: string, fetchReverse = false) => {
    if (!ipCache.has(ip)) {
      ipCache.set(ip, getIpProfile(ip, options.timeoutMs, fetchReverse, peeringCache));
    }
    return ipCache.get(ip)!;
  };

  let profile: DomainProfile = { domain, statuses: [], nameservers: [], privacyDetected: false, importantDates: {}, sources: [] };
  let ownership: any[] = [];
  let dnsResult: DnsRecordSet = emptyDns();
  let ct: { subdomains: string[]; timeline: any[]; ctCerts?: any[]; source?: any } = { subdomains: [], timeline: [], ctCerts: [] };
  let bruteSubdomains: string[] = [];
  let dkimSelectors: string[] = [];
  let historyEntries: DnsHistoryEntry[] = [];
  let subdomains: string[] = [];
  let ips: IpProfile[] = [];
  const http: HttpProfile[] = [];
  const tls: TlsProfile[] = [];
  const ports: PortFinding[] = [];
  const banners: any[] = [];
  const network: any[] = [];
  const origins: OriginCandidate[] = [];
  const candidates: any[] = [];
  const mxCandidates: any[] = [];
  const mxProfiles: IpProfile[] = [];
  const mxIps = new Set<string>();
  const candidateSources = new Map<string, Set<string>>();

  const addCandidateSource = (ip: string, source: string) => {
    const set = candidateSources.get(ip) ?? new Set<string>();
    set.add(source);
    candidateSources.set(ip, set);
  };

  // =========================================================================
  // PATH P: DIRECT PHONE / VOIP / SIP TECHNICAL OSINT (Fast ~0.5-2s)
  // =========================================================================
  if (targetType === "phone") {
    emit({ status: "running", stage: "phone", message: `Analiză OSINT Telefon / VoIP (${original}): PNN ANCOM, ENUM, SIP DNS, RIPEstat ASN & RDAP...`, percent: 35 });
    const phoneOsint = await collectPhoneOsint(original, "RO");

    const narrativeVerdict: NarrativeVerdict = {
      summary: phoneOsint.summary.headline,
      classification: phoneOsint.summary.isVoipSuspected ? "voip-osint" : "phone-osint",
      confidenceScore: phoneOsint.summary.voipConfidence === "confirmed" ? 95 : phoneOsint.summary.voipConfidence === "high" ? 80 : 65,
      explanation: phoneOsint.summary.highlights.join(" "),
      keyEvidence: phoneOsint.summary.highlights
    };

    emit({ status: "done", stage: "done", message: "Scanare finalizată", percent: 100 });
    return {
      domain: { ...profile, domain: phoneOsint.parsed.normalized },
      ownership: [],
      dns: dnsResult,
      ips: [],
      network: [],
      ports: [],
      banners: [],
      tls: [],
      http: [],
      subdomains: [],
      infrastructure: { roleProviders: [], ipChains: [], verdict: "Unknown, insufficient public evidence", confidence: "low", evidence: [], warnings: [] },
      origins: [],
      candidates: [],
      mxInfrastructure: { domain: phoneOsint.parsed.normalized, mxRecords: [], ips: [], providers: [], isolatedFromWebOrigin: true, candidates: [] },
      narrativeVerdict,
      phoneOsint,
      warnings: phoneOsint.warnings,
      risks: [],
      targetType: "phone",
      originalTarget: original,
      dnsHistory: []
    } as unknown as ScanResult;
  }

  // =========================================================================
  // PATH 0: DIRECT HANDLE OSINT (Fast ~1-3s)
  // =========================================================================
  if (targetType === "handle") {
    emit({ status: "running", stage: "asm", message: `Căutare profiluri publice pentru @${domain} în paralel...`, percent: 30 });
    const emailOsint = await collectEmailOsint({ handle: handle ?? domain, timeoutMs: options.timeoutMs });

    const narrativeVerdict: NarrativeVerdict = {
      summary: emailOsint.handleProfiles.length
        ? `Au fost găsite ${emailOsint.handleProfiles.length} profiluri publice pentru @${domain}`
        : `Nu au fost găsite profiluri publice pentru @${domain}`,
      classification: "handle-osint",
      confidenceScore: emailOsint.handleProfiles.length ? 85 : 30,
      explanation: emailOsint.handleProfiles.length
        ? `Handle-ul @${domain} a fost identificat pe: ${emailOsint.handleProfiles.map((p) => p.platform).join(", ")}.`
        : `Nicio platformă publică verificată nu a returnat un cont activ pentru @${domain}.`,
      keyEvidence: emailOsint.handleProfiles.map((p) => `${p.platform}: ${p.url}`)
    };

    emit({ status: "done", stage: "done", message: "Scanare finalizată", percent: 100 });
    return {
      domain: profile,
      ownership: [],
      dns: dnsResult,
      ips: [],
      network: [],
      ports: [],
      banners: [],
      tls: [],
      http: [],
      subdomains: [],
      infrastructure: { roleProviders: [], ipChains: [], verdict: "Unknown, insufficient public evidence", confidence: "low", evidence: [], warnings: [] },
      origins: [],
      candidates: [],
      mxInfrastructure: { domain, mxRecords: [], ips: [], providers: [], isolatedFromWebOrigin: true, candidates: [] },
      narrativeVerdict,
      emailOsint,
      warnings: [],
      risks: [],
      targetType,
      originalTarget: original,
      dnsHistory: []
    } as unknown as ScanResult;
  }

  // =========================================================================
  // PATH A: DIRECT IP SCAN (Fast ~2-4s)
  // =========================================================================
  if (targetType === "ip") {
    emit({ status: "running", stage: "ip", message: "Profilare IP, RIPEstat, Shodan InternetDB, DNSBL și Reverse IP...", percent: 20 });
    dnsResult.a = [domain];

    const [ipProf, httpRes, tlsRes] = await Promise.all([
      getCachedIpProfile(domain, true),
      request.mode !== "dns-only" ? collectHttp(domain, options) : Promise.resolve([]),
      request.mode !== "dns-only" && options.tlsInspect ? inspectTls(domain, options.timeoutMs) : Promise.resolve(undefined)
    ]);

    ips = [ipProf];
    http.push(...httpRes);
    if (tlsRes) tls.push(tlsRes);

    emit({ status: "running", stage: "infrastructure", message: "Analiză infrastructură, Threat Intel, Passive DNS și porturi...", percent: 60 });
    const [supplyChain, nmapPorts, threatIntel, ipPdHistory] = await Promise.all([
      buildInfrastructureSupplyChain(undefined, dnsResult, ips, http, options.infrastructureTrace, options.timeoutMs),
      activeAllowed(request.mode) ? runDiscreteNmap(domain, options) : Promise.resolve([]),
      collectIpThreatIntel(domain, ipProf.asn.asn, ipProf.announcedPrefix ?? ipProf.asn.cidr, options.timeoutMs),
      fetchIpPassiveDnsHistory(domain, options.timeoutMs)
    ]);

    ips = supplyChain.ips;
    if (ips[0]) ips[0].ipIntel = threatIntel;
    ports.push(...nmapPorts);
    const dedupIpHistory = deduplicateDnsHistory(ipPdHistory);

    const identityProfile = buildSiteIdentityProfile({
      targetType,
      domain: profile,
      dns: dnsResult,
      ips,
      http,
      tls,
      mxInfrastructure: { domain, mxRecords: [], ips: [], providers: [], isolatedFromWebOrigin: true, candidates: [] },
      dnsHistory: []
    });

    const hostingIntel = buildHostingIntelligenceProfile({
      domain,
      domainProfile: profile,
      dns: dnsResult,
      ips,
      http,
      tls,
      ports,
      subdomains: [],
      reverseNs: []
    });

    const mainIp = ips[0];
    const narrativeVerdict: NarrativeVerdict = {
      summary: `Adresă IP ${domain} — ${mainIp?.usageLabel ?? mainIp?.asn.org ?? "ASN necunoscut"}`,
      classification: mainIp?.usageLabel ?? (mainIp?.isAnycast ? "CDN/WAF edge" : identityProfile.hosting.serverType),
      confidenceScore: 90,
      explanation:
        mainIp?.usageExplanation ||
        (mainIp?.ripeDescr
          ? `Adresa IP aparține rețelei ${mainIp.asn.org ?? "necunoscute"} (${mainIp.ripeDescr}).`
          : `Adresa IP este operată de ${mainIp?.asn.org ?? "un operator necunoscut"}.`),
      keyEvidence: identityProfile.hosting.evidence
    };

    emit({ status: "done", stage: "done", message: "Scanare finalizată", percent: 100 });
    return {
      domain: profile,
      ownership: [],
      dns: dnsResult,
      ips,
      network,
      ports,
      banners,
      tls,
      http,
      subdomains: [],
      infrastructure: supplyChain.infrastructure,
      origins: [],
      candidates: [],
      mxInfrastructure: { domain, mxRecords: [], ips: [], providers: [], isolatedFromWebOrigin: true, candidates: [] },
      narrativeVerdict,
      identityProfile,
      hostingIntel,
      warnings: supplyChain.infrastructure.warnings,
      risks: [],
      targetType,
      originalTarget: original,
      dnsHistory: dedupIpHistory
    } as unknown as ScanResult;
  }

  // =========================================================================
  // PATH B & C: EMAIL OR DOMAIN SCAN
  // =========================================================================
  const isEmail = targetType === "email";

  emit({
    status: "running",
    stage: "domain",
    message: isEmail
      ? "Colectare date DNS, MX, SPF/DMARC/DKIM și istoric email..."
      : "Colectare date DNS, WHOIS, certificate CT și istoric...",
    percent: 10
  });

  const emailCnameLabels = ["mail", "webmail", "autodiscover", "autoconfig", "smtp", "imap"];

  const [domainRes, dnsRes, dkimRes, ctRes, bruteRes, historyRes, emailOsintRes] = await Promise.all([
    getDomainProfile(domain, options.timeoutMs),
    getDnsDeepScan(domain, isEmail ? emailCnameLabels : undefined),
    probeDkimSelectors(domain),
    isEmail || request.mode === "dns-only"
      ? Promise.resolve({ subdomains: [], timeline: [], ctCerts: [], source: undefined })
      : collectCtSubdomains(domain, options.timeoutMs),
    !isEmail && activeAllowed(request.mode)
      ? discoverSubdomains(domain, options.dnsBruteforce, options.maxHosts)
      : Promise.resolve([]),
    fetchDnsHistory(domain, options.timeoutMs),
    isEmail ? collectEmailOsint({ email: original, handle, timeoutMs: options.timeoutMs }) : Promise.resolve(undefined)
  ]);

  profile = domainRes.profile;
  ownership = domainRes.ownership;
  dnsResult = dnsRes;
  dkimSelectors = dkimRes;
  dnsResult.dkimSelectors = dkimSelectors;
  ct = ctRes;
  bruteSubdomains = bruteRes as string[];
  historyEntries = historyRes;

  if (ct.timeline && ct.timeline.length > 0) {
    const certHistory = ct.timeline.map((t: any) => ({
      type: "CERT" as const,
      value: t.value,
      firstSeen: t.date.split("T")[0],
      lastSeen: t.date.split("T")[0],
      source: "Certificate CT"
    }));
    historyEntries = [...historyEntries, ...certHistory];
  }

  // Inject current DNS records and deduplicate everything together
  const today = new Date().toISOString().split("T")[0];
  const currentRecords: DnsHistoryEntry[] = [
    ...dnsResult.a.map((ip) => ({ type: "A" as const, value: ip, firstSeen: today, lastSeen: "Prezent", source: "DNS Live" })),
    ...dnsResult.aaaa.map((ip) => ({ type: "AAAA" as const, value: ip, firstSeen: today, lastSeen: "Prezent", source: "DNS Live" })),
    ...dnsResult.mx.map((mx) => ({ type: "MX" as const, value: `${mx.exchange} (pri ${mx.priority})`, firstSeen: today, lastSeen: "Prezent", source: "DNS Live" })),
    ...dnsResult.ns.map((ns) => ({ type: "NS" as const, value: ns, firstSeen: today, lastSeen: "Prezent", source: "DNS Live" })),
    ...dnsResult.txt.map((txt) => ({ type: "TXT" as const, value: txt.substring(0, 60) + (txt.length > 60 ? "..." : ""), firstSeen: today, lastSeen: "Prezent", source: "DNS Live" }))
  ];
  historyEntries = deduplicateDnsHistory([...currentRecords, ...historyEntries]);

  if (dkimSelectors.length) dnsResult.txt.push(...dkimSelectors.map((selector) => `dkim selector observed: ${selector}`));

  if (!isEmail && options.dnsAxfr) {
    dnsResult.zoneTransfer = await probeAxfr(domain, dnsResult.ns, options.dnsAxfr, options.timeoutMs);
  }

  subdomains = isEmail ? [] : limitList(unique([...ct.subdomains, ...bruteSubdomains]), options.maxHosts);
  if (!isEmail && options.dnsAlterations && subdomains.length > 0) {
    const altered = await generateDnsAlterations(domain, subdomains, options.dnsAlterations, options.maxHosts);
    subdomains = limitList(unique([...subdomains, ...altered]), options.maxHosts);
  }

  // Single parallel DNS resolution pass (no sequential loop, no sleep, no duplicate resolution)
  emit({ status: "running", stage: "ip", message: "Rezolvare IP-uri, profilare ASN și locație fizică...", percent: 35 });

  const candidateIps = new Set<string>();
  for (const ip of ipListFromDns(dnsResult)) {
    candidateIps.add(ip);
    addCandidateSource(ip, domain);
  }
  for (const spfIp of dnsResult.spf?.ips ?? []) {
    candidateIps.add(spfIp);
    addCandidateSource(spfIp, "SPF ip4");
  }

  const webSubdomainsToResolve = isEmail
    ? unique([`mail.${domain}`, `webmail.${domain}`])
    : limitList(unique([`mail.${domain}`, `webmail.${domain}`, ...subdomains]), 35);

  const mxHosts = unique(dnsResult.mx.map((mx) => mx.exchange.toLowerCase().replace(/\.$/, "")));

  await Promise.all([
    ...webSubdomainsToResolve.map(async (sub) => {
      try {
        const host = sub.endsWith(domain) ? sub : `${sub}.${domain}`;
        const res = await dns.resolve4(host);
        res.forEach((ip) => {
          candidateIps.add(ip);
          addCandidateSource(ip, host);
        });
      } catch {
        // ignore unresolvable
      }
    }),
    ...mxHosts.map(async (mxHost) => {
      try {
        const res = await dns.resolve4(mxHost);
        res.forEach((ip) => {
          mxIps.add(ip);
          candidateIps.add(ip);
          addCandidateSource(ip, mxHost);
        });
      } catch {
        // ignore
      }
    })
  ]);

  const ipsToProfile = isEmail
    ? limitList(unique([...Array.from(mxIps), ...(dnsResult.spf?.ips ?? []), ...Array.from(candidateIps)]), 15)
    : limitList(Array.from(candidateIps), Math.min(options.maxHosts, 25));

  ips = await processInChunks(ipsToProfile, 6, (ip) => getCachedIpProfile(ip, false));

  // Reverse IP check on the primary non-CDN origin IP (1 fast request to detect Shared Hosting vs VPS/Dedicated)
  const primaryNonCdnIp = ips.find(
    (ip) => !isAnycastCdnIp(ip) && !/google|microsoft|outlook/i.test(ip.asn.org ?? "")
  );
  const reverseIpPromise = primaryNonCdnIp
    ? fetchReverseIpDomains(primaryNonCdnIp.ip, options.timeoutMs).then((domains) => {
        if (domains.length) primaryNonCdnIp.hostedDomains = domains;
      })
    : Promise.resolve();

  // HTTP & TLS ONLY for domain scans (and EXCLUDE mxHosts which timeout on 80/443!)
  if (!isEmail && request.mode !== "dns-only") {
    emit({ status: "running", stage: "http", message: "Analiză HTTP, TLS, headere CDN și tehnologii...", percent: 52 });
    const webHostsToScan = limitList(
      unique([domain, `www.${domain}`, ...subdomains.filter((s) => !mxHosts.includes(s))]),
      Math.min(options.maxHosts, 10)
    );
    await processInChunks(webHostsToScan, 5, async (host) => {
      const [httpRes, tlsProfile] = await Promise.all([
        collectHttp(host, options),
        options.tlsInspect ? inspectTls(host, options.timeoutMs) : Promise.resolve(undefined)
      ]);
      http.push(...httpRes);
      if (tlsProfile) tls.push(tlsProfile);
    });
  }

  emit({ status: "running", stage: "infrastructure", message: "Analiză infrastructură, Threat Intel, Wayback și fișiere standard...", percent: 66 });

  // Pick up to 3 key IPs for passive Threat Intel (Shodan InternetDB, DNSBL, RPKI)
  const keyIpsForIntel = unique([
    ...(primaryNonCdnIp ? [primaryNonCdnIp.ip] : []),
    ...ips.slice(0, 2).map((i) => i.ip)
  ]).slice(0, 3);

  const rootIsBehindCdn = ips.some((ip) => (dnsResult.a.includes(ip.ip) || dnsResult.aaaa.includes(ip.ip)) && isAnycastCdnIp(ip));

  const [supplyChain, webOsintRes, intelResults, subRes, reverseNsRes] = await Promise.all([
    buildInfrastructureSupplyChain(profile.registrantOrg, dnsResult, ips, http, options.infrastructureTrace, options.timeoutMs),
    !isEmail ? collectWebOsint(domain, http, options.timeoutMs) : Promise.resolve(undefined),
    Promise.all(
      keyIpsForIntel.map((targetIp) => {
        const found = ips.find((i) => i.ip === targetIp);
        return collectIpThreatIntel(targetIp, found?.asn.asn, found?.announcedPrefix ?? found?.asn.cidr, options.timeoutMs);
      })
    ),
    !isEmail
      ? collectDetailedSubdomains({
          domain,
          ctSubdomains: ct.subdomains ?? [],
          historyEntries,
          existingIps: ips,
          rootIsBehindCdn,
          timeoutMs: options.timeoutMs
        })
      : Promise.resolve(undefined),
    !isEmail ? fetchReverseNsDomains(dnsResult.ns, domain, options.timeoutMs) : Promise.resolve([]),
    reverseIpPromise
  ]);
  ips = supplyChain.ips;
  for (const intel of intelResults) {
    const match = ips.find((i) => i.ip === intel.ip);
    if (match) match.ipIntel = intel;
  }
  const subdomainDetails = subRes?.details;
  if (subRes?.allSubdomains.length) {
    subdomains = unique([...subdomains, ...subRes.allSubdomains]).slice(0, 120);
  }

  // Controlled port scan ONLY for domain scans, and ONLY on non-CDN / non-Google-MX IPs (parallel!)
  if (!isEmail && activeAllowed(request.mode) && options.nmap) {
    emit({ status: "running", stage: "network", message: "Scanare rapidă porturi pe serverele non-CDN...", percent: 76 });
    const nmapTargets = ips
      .filter((ip) => !isAnycastCdnIp(ip) && !/google|microsoft|outlook/i.test(ip.asn.org ?? ""))
      .slice(0, 5);

    const portResults = await processInChunks(nmapTargets, 3, (ip) => runDiscreteNmap(ip.ip, options));
    for (const p of portResults) ports.push(...p);

    if (options.traceroute && nmapTargets[0]) {
      network.push(...(await runTraceroute(nmapTargets[0].ip, true, options.timeoutMs)));
    }
    if (options.bannerGrab && ports.length) {
      banners.push(...(await grabBanners(ports, options)));
    }
  }

  // Evidence & Origin Candidate Scoring (for Domain scans; reuse already-fetched CT & PeeringDB data!)
  if (!isEmail) {
    emit({ status: "running", stage: "asm", message: "Corelare dovezi și identificare server origin...", percent: 86 });
    const webCandidateIps = Array.from(candidateIps).slice(0, 20);
    await processInChunks(webCandidateIps, 8, async (ip) => {
      const ipProfile = ips.find((item) => item.ip === ip) ?? (await getCachedIpProfile(ip));
      if (!ips.find((item) => item.ip === ip)) ips.push(ipProfile);

      const candidate = await collectAllEvidence({
        domain,
        ip,
        ipProfile,
        dnsResult,
        httpResults: http,
        tlsResults: tls,
        ports,
        mxIps: Array.from(mxIps),
        subdomainHosts: Array.from(candidateSources.get(ip) ?? []),
        registrantOrg: profile.registrantOrg,
        timeoutMs: Math.min(options.timeoutMs, 5000),
        ctCertificates: ct.ctCerts,
        peeringDbInfo: ipProfile.facilityPresence.length || ipProfile.ixPresence.length
          ? {
              name: ipProfile.asn.org,
              ixPresence: ipProfile.ixPresence,
              facilityPresence: ipProfile.facilityPresence
            }
          : undefined
      });
      candidates.push(candidate);
    });

    candidates.sort((a, b) => b.confidences.origin - a.confidences.origin);
    const webCandidates = candidates.filter((c) => c.classification !== "email-only");

    if (webCandidates.length > 0) {
      let currentRank = 1;
      webCandidates[0].relativeRank = 1;
      for (let i = 1; i < webCandidates.length; i++) {
        if (webCandidates[i].confidences.origin < webCandidates[i - 1].confidences.origin) {
          currentRank = i + 1;
        }
        webCandidates[i].relativeRank = currentRank;
      }

      if (webCandidates.length > 1 && webCandidates[0].confidences.origin === webCandidates[1].confidences.origin) {
        webCandidates.forEach((c) => {
          if (c.confidences.origin === webCandidates[0].confidences.origin) {
            c.inconclusive = true;
            c.explanation =
              "Au fost identificați mai mulți candidați pentru serverul origin (cu dovezi echivalente). Sistemul nu poate selecta cu certitudine o singură origine.\n\n" +
              c.explanation;
          }
        });
      }
    }
    candidates.splice(0, candidates.length, ...webCandidates);
  }

  // MX Infrastructure Attribution (for both Domain and Email scans)
  emit({ status: "running", stage: "asm", message: "Analiză infrastructură email (MX / SPF)...", percent: 94 });
  await processInChunks(dnsResult.mx, 5, async (mx) => {
    let mxTargetIps: string[] = [];
    if (mx.exchange) {
      try {
        mxTargetIps = await dns.resolve4(mx.exchange);
      } catch {
        // ignore
      }
    }
    await processInChunks(unique(mxTargetIps), 5, async (ip) => {
      try {
        const ipProf = ips.find((item) => item.ip === ip) ?? (await getCachedIpProfile(ip));
        if (!ips.find((item) => item.ip === ip)) ips.push(ipProf);
        mxProfiles.push(ipProf);
        const mxCandidate = await collectMxEvidence(
          {
            domain,
            ip,
            ipProfile: ipProf,
            dnsResult,
            httpResults: http,
            tlsResults: tls,
            ports,
            mxIps: Array.from(mxIps),
            subdomainHosts: Array.from(candidateSources.get(ip) ?? []),
            registrantOrg: undefined,
            timeoutMs: options.timeoutMs
          },
          mx.exchange,
          mx.priority
        );
        mxCandidates.push(mxCandidate);
      } catch {
        // continue without MX profile
      }
    });
  });

  const mxInfrastructure: MxInfrastructureSummary = {
    domain,
    mxRecords: dnsResult.mx,
    ips: Array.from(mxIps),
    providers: unique(
      mxProfiles
        .map((p) => p.asn.org ?? p.rirAllocationOwner ?? p.networkName)
        .filter((provider): provider is string => Boolean(provider))
    ),
    isolatedFromWebOrigin: Array.from(mxIps).every((ip) => !dnsResult.a.includes(ip) && !origins.some((origin) => origin.ip === ip)),
    candidates: mxCandidates
  };

  const topOriginCandidate = candidates.length ? candidates[0] : undefined;
  const decoupledOwnership = topOriginCandidate?.ownershipChain;

  const identityProfile = buildSiteIdentityProfile({
    targetType,
    domain: profile,
    dns: dnsResult,
    ips,
    http,
    tls,
    topOriginCandidate,
    mxInfrastructure,
    dnsHistory: historyEntries
  });

  const hostingIntel = buildHostingIntelligenceProfile({
    domain,
    domainProfile: profile,
    dns: dnsResult,
    ips,
    http,
    tls,
    ports,
    subdomainDetails,
    subdomains,
    webOsint: webOsintRes,
    reverseNs: reverseNsRes
  });

  const narrativeVerdict: NarrativeVerdict = isEmail
    ? {
        summary: mxInfrastructure.providers.length
          ? `Infrastructură email operată de ${mxInfrastructure.providers.join(", ")}`
          : `Analiză email pentru ${domain}`,
        classification: "email-infrastructure",
        confidenceScore: mxInfrastructure.candidates.length ? 85 : 40,
        explanation: `Au fost identificate ${dnsResult.mx.length} înregistrări MX pentru domeniul ${domain}.`,
        keyEvidence: identityProfile.hosting.evidence
      }
    : {
        summary: topOriginCandidate
          ? `Candidatul principal origin ${topOriginCandidate.ip} are scorul ${topOriginCandidate.confidences.origin}/100`
          : "Nu a fost identificat un candidat clar pentru serverul origin",
        classification: topOriginCandidate?.classification ?? "unknown",
        confidenceScore: topOriginCandidate?.confidences.origin ?? 0,
        explanation:
          topOriginCandidate?.explanation ??
          "Nu a putut fi selectat un candidat origin susținut de dovezi din datele DNS, HTTP, TLS și de rețea colectate.",
        keyEvidence: topOriginCandidate ? topOriginCandidate.supportingSignals.map((s: any) => s.title) : []
      };

  const partial = {
    domain: profile,
    ownership: [...ownership, ...ct.timeline],
    dns: dnsResult,
    ips,
    network,
    ports,
    banners,
    tls,
    http,
    subdomains,
    infrastructure: supplyChain.infrastructure,
    origins,
    candidates,
    topOriginCandidate,
    decoupledOwnership,
    ownershipModel: decoupledOwnership,
    mxInfrastructure,
    narrativeVerdict,
    identityProfile,
    hostingIntel,
    emailOsint: emailOsintRes,
    webOsint: webOsintRes,
    subdomainDetails,
    warnings: [
      ...supplyChain.infrastructure.warnings,
      ...(ct.source?.note ? [`Avertisment sursă CT: ${ct.source.note}`] : []),
      "Istoricul de proprietate provine exclusiv din surse publice gratuite și poate fi incomplet."
    ]
  };

  emit({ status: "done", stage: "done", message: "Scanare finalizată", percent: 100 });
  return { ...partial, risks: [], targetType, originalTarget: original, dnsHistory: historyEntries } as unknown as ScanResult;
};
