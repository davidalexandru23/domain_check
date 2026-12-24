import React from "react";
import { Phone, Radio, Server, ShieldCheck, Network, Lock } from "lucide-react";
import type { ScanResult } from "../../shared/types";

const LINE_TYPE_LABELS: Record<string, string> = {
  mobile: "Mobil",
  fixed_line: "Fix geografic",
  fixed_voip: "VoIP Fix (Enterprise / SIP)",
  non_fixed_voip: "VoIP Non-Fix (Virtual / App)",
  voip: "VoIP / SIP",
  toll_free: "TelVerde / Toll-Free",
  premium_rate: "Suprataxă (Premium)",
  shared_cost: "Cost partajat",
  uan: "UAN",
  pager: "Pager",
  unknown: "Necunoscut"
};

const INFRA_CATEGORY_LABELS: Record<string, string> = {
  telecom_isp: "Telecom / ISP",
  cpaas_voip: "CPaaS / Operator VoIP",
  cloud_hyperscaler: "Cloud / Hyperscaler",
  hosting_datacenter: "Hosting / Datacenter",
  enterprise_other: "Enterprise / Alt ASN",
  unknown: "Necunoscut"
};

export function PhoneOsintCard({
  result,
  onPivot
}: {
  result: ScanResult;
  onPivot: (target: string) => void;
}) {
  const po = result.phoneOsint;
  if (!po) return null;

  const { parsed, summary, ancom, dnsInfra, liveProviders, providerStatuses } = po;

  const voipBadge =
    summary.voipConfidence === "confirmed"
      ? { text: "VoIP Confirmat", cls: "bg-purple-500/20 border-purple-500/40 text-purple-300" }
      : summary.voipConfidence === "high"
        ? { text: "VoIP Probabilitate Ridicată", cls: "bg-purple-500/15 border-purple-500/30 text-purple-300" }
        : summary.voipConfidence === "medium"
          ? { text: "Posibil VoIP", cls: "bg-amber-500/15 border-amber-500/30 text-amber-300" }
          : { text: "Non-VoIP / Nativ", cls: "bg-green-500/15 border-green-500/30 text-green-400" };

  return (
    <div className="space-y-6">
      {/* Executive Summary Banner */}
      <div className="card border-l-4 border-cyanx space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-cyanx">
              <Phone size={15} />
              OSINT Tehnic Telefon &amp; VoIP
            </div>
            <h2 className="text-lg font-bold text-ink">{summary.headline}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`px-2.5 py-1 rounded border text-xs font-semibold ${voipBadge.cls}`}>
              {voipBadge.text}
            </span>
            <span className="px-2.5 py-1 rounded border border-cyanx/30 bg-cyanx/10 text-cyanx text-xs font-semibold">
              {LINE_TYPE_LABELS[summary.lineType] ?? summary.lineType}
            </span>
            <span className="px-2.5 py-1 rounded border border-line bg-panel2 text-muted text-xs font-mono">
              {po.durationMs} ms{po.cached ? " (cache)" : ""}
            </span>
          </div>
        </div>

        {summary.highlights.length > 0 && (
          <ul className="list-disc pl-5 space-y-1 text-sm text-ink/90">
            {summary.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line/60">
          <span className="text-xs text-muted mr-1">Surse:</span>
          {providerStatuses.map((ps) => (
            <span
              key={ps.id}
              title={ps.description}
              className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${
                ps.enabled
                  ? ps.tier === "free"
                    ? "bg-green-500/10 border-green-500/30 text-green-400"
                    : "bg-purple-500/15 border-purple-500/30 text-purple-300"
                  : "bg-panel2 border-line text-muted opacity-60"
              }`}
            >
              {ps.name}
              {!ps.enabled ? " (.env opțional)" : ""}
            </span>
          ))}
        </div>
      </div>

      {/* Parallel 2-column Grid: Provider/Numbering | SIP/ENUM */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-cyanx">
            <Radio size={15} />
            Identitate, Furnizor &amp; Plan Numerotație
          </div>
          <dl className="grid grid-cols-[140px_1fr] gap-y-2 gap-x-3 text-xs">
            <dt className="text-muted">Tip input</dt>
            <dd className="text-ink font-mono">{parsed.kind}</dd>

            <dt className="text-muted">Normalizat</dt>
            <dd className="text-ink font-mono">{parsed.normalized}</dd>

            {parsed.internationalFormat && (
              <>
                <dt className="text-muted">Format internațional</dt>
                <dd className="text-ink font-mono">{parsed.internationalFormat}</dd>
              </>
            )}
            {parsed.countryCode && (
              <>
                <dt className="text-muted">Țară</dt>
                <dd className="text-ink">
                  {parsed.countryCode} (+{parsed.countryCallingCode})
                </dd>
              </>
            )}
            <dt className="text-muted">Furnizor curent / dedus</dt>
            <dd className="text-ink font-semibold">{summary.currentProvider}</dd>

            {summary.originalAllocator && (
              <>
                <dt className="text-muted">Alocator inițial</dt>
                <dd className="text-ink">{summary.originalAllocator}</dd>
              </>
            )}
            {summary.isPorted !== null && summary.isPorted !== undefined && (
              <>
                <dt className="text-muted">Portat</dt>
                <dd className={summary.isPorted ? "text-amber-400 font-semibold" : "text-green-400"}>
                  {summary.isPorted ? "DA (portat)" : "NU"}
                </dd>
              </>
            )}
            {(summary.mcc || summary.mnc) && (
              <>
                <dt className="text-muted">MCC / MNC</dt>
                <dd className="text-ink font-mono">
                  {summary.mcc || "-"} / {summary.mnc || "-"}
                </dd>
              </>
            )}
            {ancom?.prefix && (
              <>
                <dt className="text-muted">Bloc ANCOM PNN</dt>
                <dd className="text-ink">
                  <span className="font-mono">{ancom.prefix}</span> ({ancom.category})
                  {ancom.region ? ` — ${ancom.region}` : ""}
                </dd>
              </>
            )}
          </dl>
          {ancom?.notes && <p className="text-xs text-muted pt-2 border-t border-line/60">{ancom.notes}</p>}
        </div>

        <div className="card space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-purple-400">
            <Server size={15} />
            Descoperire SIP / ENUM &amp; TLS
          </div>
          {dnsInfra.inspectedDomain && (
            <div className="text-xs text-muted">
              Domeniu inspectat:{" "}
              <button
                type="button"
                onClick={() => onPivot(dnsInfra.inspectedDomain!)}
                className="font-mono text-cyanx hover:underline"
                title="Click pentru scanare completă de domeniu"
              >
                {dnsInfra.inspectedDomain}
              </button>{" "}
              <span className="text-muted">({dnsInfra.domainSource})</span>
            </div>
          )}

          {dnsInfra.enumRecords.length > 0 ? (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase text-muted">ENUM (e164.arpa)</div>
              {dnsInfra.enumRecords.map((e, i) => (
                <div key={i} className="text-xs font-mono text-ink bg-panel2 rounded px-2.5 py-1.5 border border-line">
                  {e.service} → {e.extractedUri || e.regexp || e.replacement}
                </div>
              ))}
            </div>
          ) : dnsInfra.enumDomain ? (
            <div className="text-xs text-muted">
              Fără înregistrări publice ENUM pe <span className="font-mono">{dnsInfra.enumDomain}</span>.
            </div>
          ) : null}

          {dnsInfra.srvRecords.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-line text-left text-muted">
                    <th className="py-1.5 pr-2">Protocol</th>
                    <th className="py-1.5 pr-2">Host SIP / SBC</th>
                    <th className="py-1.5 pr-2">Port</th>
                    <th className="py-1.5">Prio</th>
                  </tr>
                </thead>
                <tbody>
                  {dnsInfra.srvRecords.map((r, i) => (
                    <tr key={i} className="border-b border-line/50">
                      <td className="py-1.5 pr-2 font-mono text-purple-300">{r.protocol}</td>
                      <td className="py-1.5 pr-2 font-mono text-ink">{r.host}</td>
                      <td className="py-1.5 pr-2 font-mono">{r.port}</td>
                      <td className="py-1.5 font-mono text-muted">{r.priority}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-xs text-muted">Nicio înregistrare SIP SRV (_sips/_sip) publicată pe domeniul inspectat.</div>
          )}

          {dnsInfra.tlsProbes.length > 0 && (
            <div className="pt-2 border-t border-line/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-green-400">
                <Lock size={12} /> Certificat TLS SIP (pasiv)
              </div>
              {dnsInfra.tlsProbes.map((t, i) => (
                <div key={i} className="rounded bg-panel2 border border-line p-2.5 text-xs space-y-0.5">
                  <div className="font-mono text-ink">
                    {t.host}:{t.port} · {t.protocol || "TLS"}
                  </div>
                  <div className="text-muted">
                    CN: <span className="font-mono text-ink">{t.subjectCn || "-"}</span> · Issuer:{" "}
                    <span className="text-ink">{t.issuer || "-"}</span>
                  </div>
                  {t.san.length > 0 && (
                    <div className="text-[11px] text-muted font-mono">SAN: {t.san.slice(0, 6).join(", ")}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Network / IP / ASN / Datacenter Table */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-cyanx">
          <Network size={15} />
          Infrastructură Rețea, IP-uri, ASN &amp; Datacenter (RIPEstat + RDAP)
        </div>
        {dnsInfra.hosts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-2 pr-3">IP / Host</th>
                  <th className="py-2 pr-3">ASN &amp; Organizație</th>
                  <th className="py-2 pr-3">Categorie</th>
                  <th className="py-2">PTR (Reverse DNS)</th>
                </tr>
              </thead>
              <tbody>
                {dnsInfra.hosts.map((h, i) => (
                  <tr key={i} className="border-b border-line/50 align-top">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onPivot(h.ip)}
                        className="font-mono text-cyanx hover:underline font-semibold"
                        title="Click pentru analiză directă pe acest IP"
                      >
                        {h.ip}
                      </button>
                      {h.sourceHost && <div className="text-[11px] text-muted font-mono">{h.sourceHost}</div>}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-ink">
                        {h.asn || "N/A"} {h.asnHolder || h.rdapOrg || h.rdapNetName || ""}
                      </div>
                      {h.bgpPrefix && (
                        <div className="text-[11px] text-muted font-mono">
                          Prefix: {h.bgpPrefix}
                          {h.country ? ` · ${h.country}` : ""}
                        </div>
                      )}
                      {h.rdapAbuseEmail && <div className="text-[11px] text-muted">Abuse: {h.rdapAbuseEmail}</div>}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="px-2 py-0.5 rounded bg-panel2 border border-line text-ink text-[11px]">
                        {INFRA_CATEGORY_LABELS[h.infraCategory] ?? h.infraCategory}
                      </span>
                      {h.matchedVendor && <div className="text-[11px] text-cyanx mt-0.5">{h.matchedVendor}</div>}
                    </td>
                    <td className="py-2 font-mono text-[11px] text-ink/85">
                      {h.ptr.length ? h.ptr.join(", ") : <span className="text-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs text-muted">Nu s-au rezolvat IP-uri directe pentru acest target.</div>
        )}
      </div>

      {/* Optional Live Carrier Providers */}
      <div className="card space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
          <ShieldCheck size={15} className="text-cyanx" />
          Conectori Live Carrier / Portabilitate (.env opțional)
        </div>
        {liveProviders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-1.5 pr-3">Provider</th>
                  <th className="py-1.5 pr-3">Status</th>
                  <th className="py-1.5 pr-3">Carrier</th>
                  <th className="py-1.5 pr-3">Tip / VoIP</th>
                  <th className="py-1.5">Portat / Risc</th>
                </tr>
              </thead>
              <tbody>
                {liveProviders.map((lp, i) => (
                  <tr key={i} className="border-b border-line/50">
                    <td className="py-1.5 pr-3 font-semibold text-ink">
                      {lp.provider} ({lp.latencyMs}ms)
                    </td>
                    <td className="py-1.5 pr-3">
                      {lp.ok ? (
                        <span className="text-green-400">OK</span>
                      ) : (
                        <span className="text-red-400">{lp.error || "Eroare"}</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-ink">{lp.carrierName || "—"}</td>
                    <td className="py-1.5 pr-3 text-ink">
                      {lp.lineType ? LINE_TYPE_LABELS[lp.lineType] ?? lp.lineType : "—"}
                      {lp.isVoip ? " · VoIP" : ""}
                    </td>
                    <td className="py-1.5 text-muted">
                      {lp.isPorted !== undefined ? (lp.isPorted ? "Portat" : "Neportat") : "—"}
                      {lp.riskScore !== undefined ? ` · Risc: ${lp.riskScore}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-muted">
            Rulează pe modul 100% gratuit. Poți configura opțional în <code className="text-ink">.env</code> chei pentru{" "}
            <span className="text-ink">Telnyx</span>, <span className="text-ink">Twilio Lookup v2</span>,{" "}
            <span className="text-ink">IPQualityScore</span> sau <span className="text-ink">Portabilitate RO</span> pentru
            verificare live de portabilitate și VoIP non-fix.
          </p>
        )}
      </div>
    </div>
  );
}
