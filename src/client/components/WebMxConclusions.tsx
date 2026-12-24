import React from "react";
import {
  Globe2,
  Mail,
  Server,
  MapPin,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Layers
} from "lucide-react";
import type { ScanResult } from "../../shared/types";

function formatConfidenceBadge(rating?: string) {
  switch (rating) {
    case "HIGH CONFIDENCE":
      return { label: "Încredere ridicată", cls: "bg-green-500/15 border-green-500/30 text-green-400" };
    case "MEDIUM CONFIDENCE":
      return { label: "Încredere medie", cls: "bg-amber-500/15 border-amber-500/30 text-amber-400" };
    case "LOW CONFIDENCE":
      return { label: "Încredere scăzută", cls: "bg-red-500/15 border-red-500/30 text-red-400" };
    default:
      return null;
  }
}

function buildWebConclusionText(result: ScanResult): string {
  const id = result.identityProfile;
  const domain = result.domain.domain || result.originalTarget || "Domeniul";
  const top = result.topOriginCandidate;
  const hosting = id?.hosting;
  const loc = id?.location;
  const stack = id?.stack;

  const parts: string[] = [];

  if (hosting?.serverType === "Protejat de CDN" || stack?.cdnWaf) {
    const cdnName = stack?.cdnWaf || hosting?.provider || "CDN";
    if (hosting?.originIp) {
      parts.push(
        `Site-ul ${domain} este protejat de ${cdnName}, dar a fost identificat un IP de origine non-CDN (${hosting.originIp}).`
      );
    } else {
      const edgePart = loc?.edgeLocation ? ` (Edge: ${loc.edgeLocation})` : "";
      parts.push(
        `Site-ul ${domain} este protejat în spatele ${cdnName}${edgePart}; IP-ul real al serverului de origine nu este expus public în DNS.`
      );
    }
  } else if (hosting?.provider) {
    const locStr = loc?.physicalLocation ? ` (${loc.physicalLocation})` : "";
    parts.push(
      `Site-ul ${domain} este găzduit pe ${hosting.provider} — tip: ${hosting.serverType}${locStr}.`
    );
  } else if (top?.ip) {
    parts.push(
      `Originea web identificată este ${top.ip} (${top.provider || "furnizor nedeterminat"}).`
    );
  } else {
    parts.push(`Nu a fost identificat un server web activ cu IP public unicast pentru ${domain}.`);
  }

  const techBits: string[] = [];
  if (stack?.webServer) techBits.push(`Web Server: ${stack.webServer}`);
  if (result.hostingIntel?.controlPanel?.name) techBits.push(`Panou: ${result.hostingIntel.controlPanel.name}`);
  if (stack?.cmsTech?.length) techBits.push(stack.cmsTech.slice(0, 3).join(", "));
  if (techBits.length) {
    parts.push(`Amprente tehnice: ${techBits.join(" · ")}.`);
  }

  return parts.join(" ");
}

function buildMxConclusionText(result: ScanResult): string {
  const mxRecords = result.dns.mx ?? [];
  const mxInfra = result.mxInfrastructure;
  const mailProvider =
    result.identityProfile?.stack.mailProvider ||
    mxInfra?.providers?.[0] ||
    mxInfra?.candidates?.[0]?.ownershipChain?.emailProvider?.identity;

  if (mxRecords.length === 0) {
    return "Domeniul nu are înregistrări MX configurate în DNS — nu poate primi emailuri în mod standard.";
  }

  const isolated = mxInfra?.isolatedFromWebOrigin;
  const hasSpf = result.dns.txt.some((t) => t.toLowerCase().includes("v=spf1"));
  const hasDmarc = result.dns.txt.some((t) => t.toLowerCase().includes("v=dmarc1"));

  const providerLabel =
    mailProvider && mailProvider !== "Unknown" ? mailProvider : `server propriu (${mxRecords[0].exchange})`;
  const isolationStr =
    isolated === true
      ? "complet izolat de infrastructura web"
      : isolated === false
        ? "co-localizat pe aceeași infrastructură cu serverul web"
        : "";

  const secParts: string[] = [];
  if (hasSpf && hasDmarc) secParts.push("SPF și DMARC sunt active");
  else if (hasSpf) secParts.push("SPF activ, dar lipsește DMARC (risc de spoofing)");
  else if (hasDmarc) secParts.push("DMARC activ, dar lipsește SPF");
  else secParts.push("lipsesc atât SPF cât și DMARC (expus la spoofing)");

  return `Emailul este gestionat prin ${providerLabel} (${mxRecords.length} ${mxRecords.length === 1 ? "înregistrare MX" : "înregistrări MX"})${isolationStr ? `, ${isolationStr}` : ""}. Securitate: ${secParts.join(", ")}.`;
}

export function WebMxConclusions({
  result,
  onPivot
}: {
  result: ScanResult;
  onPivot: (target: string) => void;
}) {
  if (result.targetType === "ip" || result.targetType === "handle" || result.targetType === "phone") {
    return null;
  }

  const id = result.identityProfile;
  const top = result.topOriginCandidate;
  const mainWebIp = id?.hosting.originIp || top?.ip || result.dns.a[0];
  const mainWebIpProfile = result.ips.find((x) => x.ip === mainWebIp) || result.ips[0];
  const confBadge = formatConfidenceBadge(top?.confidenceRating);

  // MX data
  const mxRecords = [...(result.dns.mx ?? [])].sort((a, b) => a.priority - b.priority);
  const mxInfra = result.mxInfrastructure;
  const topMxCandidate = mxInfra?.candidates?.[0];
  const mailProvider =
    id?.stack.mailProvider ||
    mxInfra?.providers?.find((p) => p && p !== "Unknown") ||
    (topMxCandidate?.ownershipChain?.emailProvider?.identity &&
    topMxCandidate.ownershipChain.emailProvider.identity !== "Unknown"
      ? topMxCandidate.ownershipChain.emailProvider.identity
      : undefined);

  const hasSpf = result.dns.txt.some((t) => t.toLowerCase().includes("v=spf1"));
  const hasDmarc = result.dns.txt.some((t) => t.toLowerCase().includes("v=dmarc1"));
  const dkimCount = result.dns.dkimSelectors?.length ?? 0;
  const hasMtaSts = Boolean(result.dns.emailSecurity?.mtaSts);
  const hasBimi = Boolean(result.dns.emailSecurity?.bimi);

  const webConclusion = buildWebConclusionText(result);
  const mxConclusion = buildMxConclusionText(result);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* LEFT COLUMN: WEB DOMAIN CONCLUSION */}
      <div className="card border-t-2 border-t-cyanx flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-cyanx">
              <Globe2 size={16} />
              Concluzie Domeniu Web
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {id?.hosting.serverType && (
                <span className="px-2 py-0.5 rounded bg-cyanx/10 border border-cyanx/30 text-cyanx text-[11px] font-semibold">
                  {id.hosting.serverType}
                </span>
              )}
              {confBadge && (
                <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${confBadge.cls}`}>
                  {confBadge.label}
                </span>
              )}
            </div>
          </div>

          <p className="text-sm text-ink/90 leading-relaxed">{webConclusion}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Server size={12} className="text-cyanx shrink-0" /> Hosting &amp; IP Principal
              </div>
              <div className="font-semibold text-ink wrap-anywhere">
                {id?.hosting.provider || top?.provider || "Nedeterminat"}
              </div>
              {mainWebIp && (
                <div className="text-muted">
                  IP:{" "}
                  <button
                    type="button"
                    onClick={() => onPivot(mainWebIp)}
                    className="font-mono text-cyanx hover:underline"
                    title="Click pentru analiză directă pe acest IP"
                  >
                    {mainWebIp}
                  </button>
                  {mainWebIpProfile?.asn?.asn ? (
                    <span className="text-muted"> · AS{mainWebIpProfile.asn.asn}</span>
                  ) : null}
                </div>
              )}
              {result.hostingIntel?.hostingRelationship && result.hostingIntel.hostingRelationship !== "Necunoscut" && (
                <div className="text-[11px] text-muted wrap-anywhere">{result.hostingIntel.hostingRelationship}</div>
              )}
            </div>

            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <MapPin size={12} className="text-cyanx shrink-0" /> Locație &amp; Rețea
              </div>
              <div className="font-semibold text-ink wrap-anywhere">
                {id?.location.physicalLocation ||
                  (id?.location.edgeLocation ? "Ascunsă în spatele CDN" : "Nedeterminată")}
              </div>
              {id?.location.datacenter && (
                <div className="text-muted wrap-anywhere">DC: {id.location.datacenter}</div>
              )}
              {id?.location.edgeLocation && (
                <div className="text-[11px] text-muted wrap-anywhere">
                  Edge: {id.location.edgeProvider} — {id.location.edgeLocation}
                </div>
              )}
            </div>

            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Layers size={12} className="text-cyanx shrink-0" /> DNS &amp; Registrar
              </div>
              <div className="text-ink wrap-anywhere">
                DNS: <span className="font-medium">{id?.stack.dnsProvider || result.dns.ns[0] || "Nedeterminat"}</span>
              </div>
              <div className="text-muted wrap-anywhere">
                Registrar: <span className="text-ink/85">{result.domain.registrar || "Nedeterminat"}</span>
              </div>
            </div>

            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <ShieldCheck size={12} className="text-cyanx shrink-0" /> Stack &amp; Tehnologii
              </div>
              <div className="text-ink wrap-anywhere">
                {id?.stack.webServer ? `Server: ${id.stack.webServer}` : "Server web nedeterminat"}
              </div>
              {id?.stack.cmsTech?.length ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {id.stack.cmsTech.slice(0, 4).map((t, i) => (
                    <span key={i} className="px-1.5 py-0.5 rounded bg-panel border border-line text-[10px] text-ink">
                      {t}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-muted">Fără CMS/framework public detectat</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: MX / EMAIL CONCLUSION */}
      <div className="card border-t-2 border-t-purple-400 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-purple-400">
              <Mail size={16} />
              Concluzie Infrastructură Email (MX)
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {mxRecords.length > 0 ? (
                <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[11px] font-semibold">
                  {mailProvider || "Server MX Propriu"}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-400 text-[11px] font-semibold">
                  Fără MX
                </span>
              )}
              {mxRecords.length > 0 && mxInfra && (
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                    mxInfra.isolatedFromWebOrigin
                      ? "bg-green-500/15 border-green-500/30 text-green-400"
                      : "bg-amber-500/15 border-amber-500/30 text-amber-400"
                  }`}
                >
                  {mxInfra.isolatedFromWebOrigin ? "Izolat de Web" : "Co-localizat cu Web"}
                </span>
              )}
            </div>
          </div>

          <p className="text-sm text-ink/90 leading-relaxed">{mxConclusion}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
            {/* Primary MX servers */}
            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Servere MX Principale ({mxRecords.length})
                </span>
                {topMxCandidate?.ip && (
                  <button
                    type="button"
                    onClick={() => onPivot(topMxCandidate.ip)}
                    className="font-mono text-[11px] text-purple-300 hover:underline"
                    title="Click pentru analiză directă pe IP-ul MX principal"
                  >
                    IP MX: {topMxCandidate.ip}
                  </button>
                )}
              </div>
              {mxRecords.length > 0 ? (
                <div className="space-y-1 pt-0.5">
                  {mxRecords.slice(0, 3).map((mx, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-ink truncate">{mx.exchange}</span>
                      <span className="text-muted shrink-0">prio {mx.priority}</span>
                    </div>
                  ))}
                  {mxRecords.length > 3 && (
                    <div className="text-[11px] text-muted">+ încă {mxRecords.length - 3} servere MX (vezi detalii mai jos)</div>
                  )}
                </div>
              ) : (
                <div className="text-muted">Nicio înregistrare MX găsită în DNS.</div>
              )}
            </div>

            {/* MX Network / ASN */}
            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1 min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Rețea &amp; Operator MX
              </div>
              <div className="font-semibold text-ink wrap-anywhere">
                {topMxCandidate?.ownershipChain?.asnOperation?.identity &&
                topMxCandidate.ownershipChain.asnOperation.identity !== "Unknown"
                  ? topMxCandidate.ownershipChain.asnOperation.identity
                  : mailProvider || "Nedeterminat"}
              </div>
              {topMxCandidate?.ownershipChain?.estimatedLocation?.identity &&
                topMxCandidate.ownershipChain.estimatedLocation.identity !== "Unknown" && (
                  <div className="text-muted wrap-anywhere">
                    Locație: {topMxCandidate.ownershipChain.estimatedLocation.identity}
                  </div>
                )}
            </div>

            {/* Email Security Posture */}
            <div className="rounded border border-line bg-panel2/80 p-2.5 space-y-1.5 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {hasSpf && hasDmarc ? (
                  <ShieldCheck size={12} className="text-green-400 shrink-0" />
                ) : (
                  <ShieldAlert size={12} className="text-amber-400 shrink-0" />
                )}
                Securitate Email
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                    hasSpf
                      ? "bg-green-500/15 border-green-500/30 text-green-400"
                      : "bg-red-500/15 border-red-500/30 text-red-400"
                  }`}
                >
                  {hasSpf ? <CheckCircle2 size={10} /> : <XCircle size={10} />} SPF
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                    hasDmarc
                      ? "bg-green-500/15 border-green-500/30 text-green-400"
                      : "bg-red-500/15 border-red-500/30 text-red-400"
                  }`}
                >
                  {hasDmarc ? <CheckCircle2 size={10} /> : <XCircle size={10} />} DMARC
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                    dkimCount > 0
                      ? "bg-green-500/15 border-green-500/30 text-green-400"
                      : "bg-amber-500/15 border-amber-500/30 text-amber-400"
                  }`}
                >
                  {dkimCount > 0 ? <CheckCircle2 size={10} /> : <AlertTriangle size={10} />} DKIM
                  {dkimCount > 0 ? ` (${dkimCount})` : ""}
                </span>
                {hasMtaSts && (
                  <span className="px-1.5 py-0.5 rounded border bg-cyanx/10 border-cyanx/30 text-cyanx text-[10px] font-semibold">
                    MTA-STS
                  </span>
                )}
                {hasBimi && (
                  <span className="px-1.5 py-0.5 rounded border bg-purple-500/15 border-purple-500/30 text-purple-300 text-[10px] font-semibold">
                    BIMI
                  </span>
                )}
              </div>
              {result.dns.spf?.providers?.length ? (
                <div className="text-[11px] text-muted wrap-anywhere">
                  SPF: <span className="text-ink/85">{result.dns.spf.providers.slice(0, 4).join(", ")}</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
