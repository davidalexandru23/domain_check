import type { OwnershipTimelineItem, SourceRef } from "../../shared/types.js";
import { fetchJson, normalizeTarget, unique } from "../utils.js";

const crtSource: SourceRef = { name: "crt.sh", url: "https://crt.sh", confidence: "medium" };
const certSpotterSource: SourceRef = { name: "CertSpotter", url: "https://sslmate.com/certspotter", confidence: "high" };

export const collectCtSubdomains = async (domain: string, timeoutMs: number) => {
  const normDomain = normalizeTarget(domain);
  const crtTimeout = Math.max(timeoutMs, 15000);
  const csTimeout = Math.min(timeoutMs, 7000);

  // Query crt.sh (multi-year full archive) and CertSpotter (fast recent certs) IN PARALLEL
  const [crtRows, csRows] = await Promise.all([
    fetchJson<any[]>(`https://crt.sh/?q=${encodeURIComponent(normDomain)}&output=json`, crtTimeout).catch(() => [] as any[]),
    fetchJson<any[]>(
      `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(normDomain)}&include_subdomains=true&expand=dns_names&expand=issuer`,
      csTimeout
    )
      .then((res) =>
        (Array.isArray(res) ? res : []).map((r) => ({
          name_value: (r.dns_names || []).join("\n"),
          not_before: r.not_before,
          not_after: r.not_after,
          issuer_name: r.issuer ? r.issuer.name : "",
          _source: certSpotterSource
        }))
      )
      .catch(() => [] as any[])
  ]);

  const rows = [
    ...(Array.isArray(crtRows) ? crtRows.map((r) => ({ ...r, _source: crtSource })) : []),
    ...csRows
  ];

  if (rows.length === 0) {
    return {
      subdomains: [],
      timeline: [],
      ctCerts: [],
      source: { ...crtSource, confidence: "low" as const, note: "Sursele CT nu au răspuns în timp util." }
    };
  }

  const subdomains = rows
    .flatMap((row) => (row.name_value ?? "").split("\n"))
    .map((name) => name.replace(/^\*\./, "").toLowerCase().trim())
    .filter((name) => name.endsWith(normDomain));

  // Deduplicate certificates by (issuer + normalized SANs + year) so we preserve FULL multi-year history
  // instead of truncating older years due to 90-day Let's Encrypt renewals
  const dedupedTimeline = new Map<string, OwnershipTimelineItem>();
  for (const row of rows) {
    if (!row.not_before || !row.issuer_name) continue;
    const issuer =
      row.issuer_name
        .split(",")
        .map((s: string) => s.trim())
        .find((s: string) => s.startsWith("O="))
        ?.replace("O=", "") || row.issuer_name;
    const certNamesList = unique(
      (row.name_value ?? "")
        .split("\n")
        .map((n: string) => n.trim().toLowerCase())
        .filter((n: string) => n.includes(normDomain))
    ).sort();
    const certNames = certNamesList.slice(0, 6).join(", ") + (certNamesList.length > 6 ? ` (+${certNamesList.length - 6})` : "");
    const year = String(row.not_before).slice(0, 4);
    const key = `${issuer.toLowerCase()}|${certNames}|${year}`;
    const existing = dedupedTimeline.get(key);
    // Keep the earliest issuance in that year to show true historical depth
    if (!existing || String(row.not_before) < existing.date) {
      dedupedTimeline.set(key, {
        date: row.not_before,
        type: "certificate",
        value: `${issuer} (${certNames || normDomain})`,
        source: row._source || crtSource
      });
    }
  }

  const timeline = Array.from(dedupedTimeline.values())
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 120);

  const ctCerts = rows
    .filter((row) => row.not_before && row.issuer_name)
    .slice(0, 30)
    .map((row) => {
      const names = (row.name_value ?? "")
        .split("\n")
        .map((n: string) => n.replace(/^\*\./, "").toLowerCase())
        .filter((n: string) => n.includes(normDomain));
      return {
        domain: names[0] || normDomain,
        san: unique(names),
        issuer: row.issuer_name ?? "Unknown",
        notBefore: row.not_before ?? "",
        notAfter: row.not_after ?? ""
      };
    });

  return { subdomains: unique(subdomains).slice(0, 150), timeline, ctCerts, source: crtSource };
};
