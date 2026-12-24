import type { ActiveOptions } from "../shared/types.js";

const intEnv = (name: string, fallback: number) => {
  const raw = process.env[name];
  const value = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(value) ? value : fallback;
};

const boolEnv = (name: string, fallback: boolean) => {
  const raw = process.env[name];
  if (raw == null) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
};

export const serverConfig = {
  port: intEnv("PORT", 5105),
  appPassword: process.env.APP_PASSWORD || "",
  defaultOptions: {
    nmap: boolEnv("ENABLE_NMAP", true),
    traceroute: boolEnv("ENABLE_TRACEROUTE", false),
    dnsBruteforce: true,
    vhostProbe: false,
    httpFingerprint: true,
    tlsInspect: true,
    bannerGrab: false,
    infrastructureTrace: boolEnv("ENABLE_INFRASTRUCTURE_TRACE", true),
    wappalyzer: true,
    dirbust: false,
    quicProbe: false,
    dnsAlterations: false,
    dnsAxfr: false,
    jarmFingerprint: false,
    maxPorts: intEnv("SCAN_MAX_PORTS", 20),
    maxHosts: intEnv("SCAN_MAX_HOSTS", 30),
    maxDepth: 5,
    concurrency: 6,
    rateLimit: intEnv("SCAN_DEFAULT_RATE_LIMIT_MS", 0),
    timeoutMs: intEnv("SCAN_DEFAULT_TIMEOUT_MS", 15000)
  } satisfies ActiveOptions,
  activeEnabled: boolEnv("ENABLE_ACTIVE_SCAN", true),
  phoneOsint: {
    cacheTtlSeconds: intEnv("OSINT_CACHE_TTL_SECONDS", 3600),
    dnsTimeoutMs: intEnv("OSINT_DNS_TIMEOUT_MS", 4000),
    tlsTimeoutMs: intEnv("OSINT_TLS_TIMEOUT_MS", 3500),
    apiTimeoutMs: intEnv("OSINT_API_TIMEOUT_MS", 6000),
    telnyxApiKey: (process.env.TELNYX_API_KEY ?? "").trim(),
    twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID ?? "").trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN ?? "").trim(),
    ipqsApiKey: (process.env.IPQS_API_KEY ?? "").trim(),
    portabilitateRoApiKey: (process.env.PORTABILITATE_RO_API_KEY ?? "").trim(),
    portabilitateRoUrl: (process.env.PORTABILITATE_RO_URL ?? "https://www.portabilitate.info/api/v1/lookup").trim()
  }
};
