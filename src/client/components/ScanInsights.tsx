import React from "react";
import { Link2, GitCompare, Download, Printer } from "lucide-react";
import type { ScanJob, ScanResult } from "../../shared/types";

const SHARED_PUBLIC_PROVIDER_REGEX =
  /(google|microsoft|outlook|office365|cloudflare|amazon|aws|fastly|akamai|incapsula|imperva|sucuri|yahoo|proton|zoho|mailgun|sendgrid|postmark|sendinblue|brevo|mailchimp|ovh|mimecast|proofpoint|barracuda|bunny|cdn77)/i;

const FREE_WEBMAIL_REGEX = /@(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|proton|protonmail|aol|zoho|gmx|mail|yandex)\./i;

const getCorrelatableWebIps = (res: ScanResult): Set<string> => {
  if (res.targetType === "email" && res.originalTarget && FREE_WEBMAIL_REGEX.test(res.originalTarget)) {
    return new Set();
  }
  const mxIpSet = new Set(res.mxInfrastructure?.ips ?? []);
  const valid = new Set<string>();
  for (const ip of res.ips) {
    if (ip.isAnycast || ip.providerType === "cdn") continue;
    // Skip pure MX IPs (e.g. shared Google/Microsoft mail relays) unless also a direct web A/AAAA record
    const isWebRecord = res.dns.a.includes(ip.ip) || res.dns.aaaa.includes(ip.ip);
    if (mxIpSet.has(ip.ip) && !isWebRecord) continue;
    // Skip shared public hyperscaler/mail/CDN providers
    if (SHARED_PUBLIC_PROVIDER_REGEX.test(ip.asn?.org ?? "") || SHARED_PUBLIC_PROVIDER_REGEX.test(ip.rirAllocationOwner ?? "")) {
      continue;
    }
    // Skip massive shared hosting servers (e.g. 15+ unrelated domains on the same IP)
    if (ip.hostedDomains && ip.hostedDomains.length >= 15) continue;
    valid.add(ip.ip);
  }
  return valid;
};

const PUBLIC_NS_REGEX =
  /(cloudflare\.com|awsdns-|googledomains\.com|google\.com|azure-dns|domaincontrol\.com|registrar-servers\.com|namecheaphosting|dns-parking\.com|wixdns\.net|squarespacedns|nsone\.net|ultradns|akam\.net|digitalocean\.com|hetzner\.com|ovh\.net|hostinger|wordpress\.com|shopify\.com)/i;

const getCustomNameservers = (res: ScanResult) =>
  new Set((res.dns.ns ?? []).map((n) => n.toLowerCase().replace(/\.$/, "")).filter((n) => n && !PUBLIC_NS_REGEX.test(n)));

export function CrossScanBanner({
  currentJob,
  history,
  onSelectJob
}: {
  currentJob: ScanJob;
  history: ScanJob[];
  onSelectJob: (id: string) => void;
}) {
  const res = currentJob.result;
  if (!res) return null;

  const currentIps = getCorrelatableWebIps(res);
  const currentTaxId = res.identityProfile?.probableEntity.taxId;
  const currentTracking = new Set(res.http.flatMap((h) => h.trackingIds ?? []));
  const currentEmail =
    res.identityProfile?.probableEntity.contactEmail && !FREE_WEBMAIL_REGEX.test(res.identityProfile.probableEntity.contactEmail)
      ? res.identityProfile.probableEntity.contactEmail.toLowerCase()
      : undefined;
  const currentCustomNs = getCustomNameservers(res);
  const currentSoaAdmin =
    res.dns.soaParsed?.rname && !PUBLIC_NS_REGEX.test(res.dns.soaParsed.rname) && !/cloudflare|google|aws|godaddy|namecheap/i.test(res.dns.soaParsed.rname)
      ? res.dns.soaParsed.rname.toLowerCase()
      : undefined;
  const currentAdsIds = new Set((res.hostingIntel?.connections.adsPublishers ?? []).map((p) => p.publisherId));
  const currentTlsCo = new Set(res.hostingIntel?.connections.tlsCoDomains ?? []);

  const matches: Array<{ job: ScanJob; reasons: string[] }> = [];

  for (const other of history) {
    if (other.id === currentJob.id || !other.result) continue;
    if (other.request.target.toLowerCase() === currentJob.request.target.toLowerCase()) continue;

    const reasons: string[] = [];
    const oRes = other.result;
    const otherIps = getCorrelatableWebIps(oRes);

    const sharedIps = Array.from(otherIps).filter((ip) => currentIps.has(ip));
    if (sharedIps.length) reasons.push(`IP server dedicat comun: ${sharedIps[0]}`);

    if (currentTaxId && oRes.identityProfile?.probableEntity.taxId === currentTaxId) {
      reasons.push(`CUI/CIF identic: ${currentTaxId}`);
    }

    const sharedTrack = oRes.http.flatMap((h) => h.trackingIds ?? []).find((t) => currentTracking.has(t));
    if (sharedTrack) reasons.push(`Tracking ID comun: ${sharedTrack}`);

    const otherEmail = oRes.identityProfile?.probableEntity.contactEmail?.toLowerCase();
    if (currentEmail && otherEmail && otherEmail === currentEmail) {
      reasons.push(`Email contact comun: ${currentEmail}`);
    }

    const otherCustomNs = getCustomNameservers(oRes);
    const sharedNs = Array.from(otherCustomNs).find((ns) => currentCustomNs.has(ns));
    if (sharedNs) reasons.push(`Nameserver custom comun: ${sharedNs}`);

    const otherSoaAdmin = oRes.dns.soaParsed?.rname?.toLowerCase();
    if (currentSoaAdmin && otherSoaAdmin && otherSoaAdmin === currentSoaAdmin) {
      reasons.push(`Admin DNS (SOA) comun: ${currentSoaAdmin}`);
    }

    const sharedAds = (oRes.hostingIntel?.connections.adsPublishers ?? []).find((p) => currentAdsIds.has(p.publisherId));
    if (sharedAds) reasons.push(`Publisher ID ads.txt comun: ${sharedAds.publisherId}`);

    if (currentTlsCo.has(oRes.domain.domain.toLowerCase())) {
      reasons.push(`Același certificat SSL (SAN)`);
    }

    if (reasons.length > 0) matches.push({ job: other, reasons });
  }

  if (matches.length === 0) return null;

  return (
    <div className="rounded border border-purple-500/40 bg-purple-500/10 px-4 py-3 text-sm">
      <div className="flex items-center gap-2 font-semibold text-purple-300 mb-1.5">
        <Link2 size={16} /> Corelații detectate cu alte scanări salvate local ({matches.length})
      </div>
      <div className="flex flex-wrap gap-2">
        {matches.slice(0, 6).map(({ job, reasons }) => (
          <button
            key={job.id}
            type="button"
            onClick={() => onSelectJob(job.id)}
            className="px-2.5 py-1 rounded bg-panel2 border border-purple-500/30 hover:border-purple-400 text-xs text-left transition-colors"
          >
            <span className="font-semibold text-ink">{job.request.target}</span>
            <span className="text-muted"> — {reasons.join(", ")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScanDiffPanel({ currentJob, history }: { currentJob: ScanJob; history: ScanJob[] }) {
  const [open, setOpen] = React.useState(false);

  const previousJob = React.useMemo(() => {
    return history.find(
      (h) =>
        h.id !== currentJob.id &&
        h.status === "done" &&
        h.result &&
        h.request.target.toLowerCase() === currentJob.request.target.toLowerCase()
    );
  }, [currentJob, history]);

  if (!previousJob?.result || !currentJob.result) return null;

  const cur = currentJob.result;
  const prev = previousJob.result;

  const diffArrays = (a: string[], b: string[]) => ({
    added: a.filter((x) => !b.includes(x)),
    removed: b.filter((x) => !a.includes(x))
  });

  const ipDiff = diffArrays(cur.dns.a, prev.dns.a);
  const mxDiff = diffArrays(
    cur.dns.mx.map((m) => m.exchange),
    prev.dns.mx.map((m) => m.exchange)
  );
  const portDiff = diffArrays(
    cur.ports.map((p) => `${p.host}:${p.port}`),
    prev.ports.map((p) => `${p.host}:${p.port}`)
  );
  const hasChanges =
    ipDiff.added.length + ipDiff.removed.length + mxDiff.added.length + mxDiff.removed.length + portDiff.added.length + portDiff.removed.length > 0;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn-ghost text-xs flex items-center gap-1.5 border border-line px-2.5 py-1.5 rounded text-muted hover:text-ink"
      >
        <GitCompare size={14} />
        {open ? "Ascunde diferențe" : `Compară cu scanarea din ${new Date(previousJob.createdAt).toLocaleDateString("ro-RO")}`}
      </button>

      {open && (
        <div className="mt-3 rounded border border-cyanx/30 bg-panel2 p-4 text-xs space-y-2">
          <div className="font-semibold text-cyanx uppercase">
            Diferențe față de scanarea anterioară ({new Date(previousJob.createdAt).toLocaleString("ro-RO")})
          </div>
          {!hasChanges ? (
            <div className="text-green-400">Nicio modificare detectată pe înregistrările A, MX sau porturi deschise.</div>
          ) : (
            <div className="space-y-1.5 font-mono">
              {ipDiff.added.length > 0 && <div className="text-green-400">+ IP-uri noi (A): {ipDiff.added.join(", ")}</div>}
              {ipDiff.removed.length > 0 && <div className="text-red-400">- IP-uri eliminate (A): {ipDiff.removed.join(", ")}</div>}
              {mxDiff.added.length > 0 && <div className="text-green-400">+ MX nou: {mxDiff.added.join(", ")}</div>}
              {mxDiff.removed.length > 0 && <div className="text-red-400">- MX eliminat: {mxDiff.removed.join(", ")}</div>}
              {portDiff.added.length > 0 && <div className="text-amber-400">+ Porturi noi: {portDiff.added.join(", ")}</div>}
              {portDiff.removed.length > 0 && <div className="text-muted">- Porturi închise: {portDiff.removed.join(", ")}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function exportMarkdownReport(result: ScanResult) {
  const id = result.identityProfile;
  const lines: string[] = [
    `# Raport OSINT — ${result.originalTarget || result.domain.domain}`,
    `Data generării: ${new Date().toLocaleString("ro-RO")}`,
    `Tip țintă: ${result.targetType || "domain"}`,
    ""
  ];

  if (result.phoneOsint) {
    const po = result.phoneOsint;
    lines.push("## OSINT Tehnic Telefon & VoIP");
    lines.push(`- **Rezumat:** ${po.summary.headline}`);
    lines.push(`- **Tip linie:** ${po.summary.lineType} (VoIP: ${po.summary.voipConfidence})`);
    lines.push(`- **Furnizor:** ${po.summary.currentProvider}`);
    if (po.summary.originalAllocator) lines.push(`- **Alocator inițial:** ${po.summary.originalAllocator}`);
    if (po.summary.primaryInfrastructure) lines.push(`- **Infrastructură IP/ASN:** ${po.summary.primaryInfrastructure}`);
    for (const h of po.summary.highlights) lines.push(`- ${h}`);
    lines.push("");
  }

  if (id) {
    lines.push("## Concluzie Domeniu Web & Infrastructură MX");
    lines.push(`- **Web — Hosting:** ${id.hosting.provider || "Nedeterminat"} (${id.hosting.serverType})${id.hosting.originIp ? ` · IP: ${id.hosting.originIp}` : ""}`);
    lines.push(`- **Web — Locație:** ${id.location.physicalLocation || (id.location.edgeLocation ? `Edge CDN: ${id.location.edgeProvider} — ${id.location.edgeLocation}` : "Nedeterminată")}`);
    lines.push(`- **MX — Furnizor Email:** ${id.stack.mailProvider || result.mxInfrastructure?.providers?.[0] || "Nedeterminat"} (${result.mxInfrastructure?.isolatedFromWebOrigin ? "Izolat de Web" : "Co-localizat / N/A"})`);
    lines.push("");
    lines.push("## Profil Infrastructură & Identitate");
    lines.push(`- **Client / Entitate:** ${id.probableEntity.name || "Nedeterminat"}${id.probableEntity.taxId ? ` (CUI: ${id.probableEntity.taxId})` : ""}`);
    lines.push(`- **Furnizor Hosting:** ${id.hosting.provider || "Nedeterminat"} (${id.hosting.serverType})`);
    lines.push(`- **Locație Fizică:** ${id.location.physicalLocation || "Nedeterminată"}${id.location.datacenter ? ` — ${id.location.datacenter}` : ""}`);
    if (id.location.edgeLocation) lines.push(`- **Edge CDN (Anycast):** ${id.location.edgeProvider} — ${id.location.edgeLocation}`);
    if (id.stack.dnsProvider) lines.push(`- **DNS:** ${id.stack.dnsProvider}`);
    if (id.stack.mailProvider) lines.push(`- **Email:** ${id.stack.mailProvider}`);
    if (id.stack.cmsTech.length) lines.push(`- **Tehnologii:** ${id.stack.cmsTech.join(", ")}`);
    if (id.stack.saasServices.length) lines.push(`- **SaaS (TXT/CNAME):** ${id.stack.saasServices.join(", ")}`);
    lines.push("");
  }

  if (result.ips.length) {
    lines.push("## Adrese IP & Rețea");
    for (const ip of result.ips) {
      lines.push(`- **${ip.ip}** — AS${ip.asn.asn || "?"} (${ip.asn.org || "N/A"}) | ${ip.ripeDescr || ip.rirAllocationOwner || "-"} | PTR: ${ip.ptr.join(", ") || "-"}`);
    }
    lines.push("");
  }

  if (result.dns.mx.length) {
    lines.push("## Servere MX");
    for (const mx of result.dns.mx) {
      lines.push(`- \`${mx.priority}\` ${mx.exchange}`);
    }
    lines.push("");
  }

  if (result.emailOsint?.handleProfiles.length) {
    lines.push("## Profiluri Publice (Handle OSINT)");
    for (const p of result.emailOsint.handleProfiles) {
      lines.push(`- **${p.platform}**: [@${p.username}](${p.url})${p.displayName ? ` (${p.displayName})` : ""}`);
    }
    lines.push("");
  }

  if (result.dnsHistory?.length) {
    lines.push("## Istoric DNS & MX (Top 20)");
    for (const h of result.dnsHistory.slice(0, 20)) {
      lines.push(`- \`${h.type}\` ${h.value} (${h.firstSeen || "?"} → ${h.lastSeen || "?"}) [${h.source}]`);
    }
    lines.push("");
  }

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `raport-osint-${(result.originalTarget || result.domain.domain).replace(/[^a-z0-9.-]/gi, "_")}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportActionsBar({ currentJob, history }: { currentJob: ScanJob; history: ScanJob[] }) {
  if (!currentJob.result) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <ScanDiffPanel currentJob={currentJob} history={history} />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => exportMarkdownReport(currentJob.result!)}
          className="btn-ghost text-xs flex items-center gap-1.5 border border-line px-2.5 py-1.5 rounded text-muted hover:text-ink"
        >
          <Download size={14} /> Export Markdown
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="btn-ghost text-xs flex items-center gap-1.5 border border-line px-2.5 py-1.5 rounded text-muted hover:text-ink"
        >
          <Printer size={14} /> Print / PDF
        </button>
      </div>
    </div>
  );
}
