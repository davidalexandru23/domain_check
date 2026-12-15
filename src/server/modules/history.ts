import { DnsHistoryEntry } from "../../shared/types.js";

type MnemonicResult = {
  data: Array<{
    query: string;
    answer: string;
    rrtype: string;
    firstSeenTimestamp: number;
    lastSeenTimestamp: number;
  }>;
};

export const deduplicateDnsHistory = (history: DnsHistoryEntry[]): DnsHistoryEntry[] => {
  const merged = new Map<string, DnsHistoryEntry>();

  for (const h of history) {
    if (!h.value || !h.type) continue;

    // Normalize value to remove priority markings like " (pri 10)" and trailing dots
    const normValue = h.value.toLowerCase().replace(/ \(pri \d+\)/g, "").replace(/\.$/, "").trim();
    const key = `${h.type}|${normValue}`;
    const existing = merged.get(key);

    if (existing) {
      if (h.value.includes("(pri ") && !existing.value.includes("(pri ")) {
        existing.value = h.value;
      }

      if (h.firstSeen && existing.firstSeen && new Date(h.firstSeen) < new Date(existing.firstSeen)) {
        existing.firstSeen = h.firstSeen;
      }

      if (h.lastSeen === "Prezent" || existing.lastSeen === "Prezent") {
        existing.lastSeen = "Prezent";
      } else if (h.lastSeen && existing.lastSeen && new Date(h.lastSeen) > new Date(existing.lastSeen)) {
        existing.lastSeen = h.lastSeen;
      } else if (h.lastSeen && !existing.lastSeen) {
        existing.lastSeen = h.lastSeen;
      }

      if (h.source && !existing.source.includes(h.source)) {
        existing.source += `, ${h.source}`;
      }
    } else {
      merged.set(key, { ...h });
    }
  }

  const uniqueHistory = Array.from(merged.values());

  // Sort: "Prezent" first, then by firstSeen descending
  return uniqueHistory.sort((a, b) => {
    if (a.lastSeen === "Prezent" && b.lastSeen !== "Prezent") return -1;
    if (b.lastSeen === "Prezent" && a.lastSeen !== "Prezent") return 1;
    return new Date(b.firstSeen || 0).getTime() - new Date(a.firstSeen || 0).getTime();
  });
};

export const fetchDnsHistory = async (domain: string, timeoutMs: number): Promise<DnsHistoryEntry[]> => {
  const history: DnsHistoryEntry[] = [];
  const t = Math.min(timeoutMs, 8000);

  const fetchMnemonic = async (query: string) => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), t);
      const res = await fetch("https://api.mnemonic.no/pdns/v3/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, limit: 500 }),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = (await res.json()) as MnemonicResult;
        if (json.data && Array.isArray(json.data)) {
          for (const item of json.data) {
            const isExact = item.query.toLowerCase() === domain.toLowerCase();
            const displayValue = isExact ? item.answer : `${item.answer} (${item.query})`;
            history.push({
              type: item.rrtype.toUpperCase() as any,
              value: displayValue,
              firstSeen: new Date(item.firstSeenTimestamp).toISOString().split("T")[0],
              lastSeen: new Date(item.lastSeenTimestamp).toISOString().split("T")[0],
              source: "Mnemonic"
            });
          }
        }
      }
    } catch {}
  };

  const fetchRobtex = async (queryDomain: string, label: string) => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), t);
      const res = await fetch(`https://freeapi.robtex.com/pdns/forward/${queryDomain}`, {
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.ok) {
        const text = await res.text();
        for (const line of text.split("\n")) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            history.push({
              type: data.rrtype.toUpperCase() as any,
              value: label ? `${data.rrdata} (${label})` : data.rrdata,
              firstSeen: new Date(data.time_first * 1000).toISOString().split("T")[0],
              lastSeen: new Date(data.time_last * 1000).toISOString().split("T")[0],
              source: "Robtex"
            });
          } catch {}
        }
      }
    } catch {}
  };

  // Optional deep multi-year archive via AlienVault OTX if user configured free OTX_API_KEY
  const fetchOptionalOtx = async () => {
    const key = process.env.OTX_API_KEY;
    if (!key) return;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), t);
      const res = await fetch(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(domain)}/passive_dns`, {
        headers: { "X-OTX-API-KEY": key },
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as { passive_dns?: Array<{ hostname?: string; address?: string; record_type?: string; first?: string; last?: string }> };
        for (const item of json.passive_dns ?? []) {
          if (!item.address || !item.record_type) continue;
          const isExact = (item.hostname ?? "").toLowerCase() === domain.toLowerCase();
          history.push({
            type: item.record_type.toUpperCase(),
            value: isExact ? item.address : `${item.address} (${item.hostname})`,
            firstSeen: item.first?.split("T")[0],
            lastSeen: item.last?.split("T")[0],
            source: "AlienVault OTX"
          });
        }
      }
    } catch {}
  };

  // Optional deep 10+ year archive via SecurityTrails if user configured free SECURITYTRAILS_API_KEY
  const fetchOptionalSecurityTrails = async () => {
    const key = process.env.SECURITYTRAILS_API_KEY;
    if (!key) return;
    const types = ["a", "mx", "ns"];
    await Promise.all(
      types.map(async (rt) => {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), t);
          const res = await fetch(`https://api.securitytrails.com/v1/history/${encodeURIComponent(domain)}/dns/${rt}`, {
            headers: { APIKEY: key, Accept: "application/json" },
            signal: controller.signal
          });
          clearTimeout(timeout);
          if (res.ok) {
            const json = (await res.json()) as { records?: Array<{ first_seen?: string; last_seen?: string; values?: Array<{ ip?: string; host?: string; hostname?: string }> }> };
            for (const rec of json.records ?? []) {
              for (const val of rec.values ?? []) {
                const v = val.ip || val.host || val.hostname;
                if (!v) continue;
                history.push({
                  type: rt.toUpperCase(),
                  value: v,
                  firstSeen: rec.first_seen,
                  lastSeen: rec.last_seen,
                  source: "SecurityTrails"
                });
              }
            }
          }
        } catch {}
      })
    );
  };

  await Promise.all([
    fetchMnemonic(domain),
    fetchMnemonic(`*.${domain}`),
    fetchRobtex(domain, ""),
    fetchRobtex(`mail.${domain}`, "mail.*"),
    fetchRobtex(`webmail.${domain}`, "webmail.*"),
    fetchRobtex(`cpanel.${domain}`, "cpanel.*"),
    fetchRobtex(`ftp.${domain}`, "ftp.*"),
    fetchRobtex(`www.${domain}`, "www.*"),
    fetchOptionalOtx(),
    fetchOptionalSecurityTrails()
  ]);

  return deduplicateDnsHistory(history);
};
