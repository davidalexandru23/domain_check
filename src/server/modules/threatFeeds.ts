import net from "node:net";

type CidrBlock = { network: number; mask: number };

const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

let lastLoadedAt = 0;
let loadingPromise: Promise<void> | null = null;

const spamhausDropCidrs: CidrBlock[] = [];
const blocklistDeIps = new Set<string>();
const cinsArmyIps = new Set<string>();
const emergingThreatsIps = new Set<string>();
const feodoC2Ips = new Set<string>();

const ipv4ToInt = (ip: string): number | null => {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split(".").map(Number);
  return (((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0)) >>> 0;
};

const parseCidr = (raw: string): CidrBlock | null => {
  const [ip, prefixStr] = raw.trim().split("/");
  const ipInt = ipv4ToInt(ip);
  const prefix = Number.parseInt(prefixStr || "", 10);
  if (ipInt === null || !Number.isFinite(prefix) || prefix < 0 || prefix > 32) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { network: (ipInt & mask) >>> 0, mask };
};

const fetchFeedText = async (url: string): Promise<string> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "DomainASM-OSINT/1.0" }
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
};

const populateIpSet = (text: string, target: Set<string>) => {
  if (!text) return;
  target.clear();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) continue;
    if (net.isIPv4(trimmed)) target.add(trimmed);
  }
};

export const ensureThreatFeedsLoaded = async (): Promise<void> => {
  const now = Date.now();
  if (lastLoadedAt > 0 && now - lastLoadedAt < REFRESH_INTERVAL_MS) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const [dropText, blocklistText, cinsText, etText, feodoText] = await Promise.all([
      fetchFeedText("https://www.spamhaus.org/drop/drop.txt"),
      fetchFeedText("https://lists.blocklist.de/lists/all.txt"),
      fetchFeedText("https://cinsscore.com/list/ci-badguys.txt"),
      fetchFeedText("https://rules.emergingthreats.net/blockrules/compromised-ips.txt"),
      fetchFeedText("https://feodotracker.abuse.ch/downloads/ipblocklist.txt")
    ]);

    if (dropText) {
      spamhausDropCidrs.length = 0;
      for (const line of dropText.split("\n")) {
        const clean = line.split(";")[0]?.trim();
        if (!clean) continue;
        const parsed = parseCidr(clean);
        if (parsed) spamhausDropCidrs.push(parsed);
      }
    }

    populateIpSet(blocklistText, blocklistDeIps);
    populateIpSet(cinsText, cinsArmyIps);
    populateIpSet(etText, emergingThreatsIps);
    populateIpSet(feodoText, feodoC2Ips);

    lastLoadedAt = Date.now();
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
};

export const checkLocalThreatFeeds = async (ip: string): Promise<string[]> => {
  if (!net.isIPv4(ip)) return [];
  await ensureThreatFeedsLoaded();

  const hits: string[] = [];
  if (feodoC2Ips.has(ip)) hits.push("Abuse.ch Feodo C2 (Botnet / Malware)");
  if (emergingThreatsIps.has(ip)) hits.push("EmergingThreats (IP Compromis)");
  if (cinsArmyIps.has(ip)) hits.push("CINS Army (Activitate Malițioasă)");
  if (blocklistDeIps.has(ip)) hits.push("Blocklist.de (Atacuri Brute-Force / Abuz)");

  const ipInt = ipv4ToInt(ip);
  if (ipInt !== null) {
    for (const block of spamhausDropCidrs) {
      if (((ipInt & block.mask) >>> 0) === block.network) {
        hits.push("Spamhaus DROP (Rețea Hijacked / Criminală)");
        break;
      }
    }
  }

  return hits;
};
