import React from "react";
import { Server, Cpu, Users, Globe, ArrowRight, Link2, Shield, Building2 } from "lucide-react";
import type { ScanResult } from "../../shared/types";

type ConnTab = "reverseNs" | "tlsCo" | "csp" | "ads";

export function HostingIntelligenceCard({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const hi = result.hostingIntel;
  const [activeTab, setActiveTab] = React.useState<ConnTab>("reverseNs");

  const reverseNsCount = hi?.connections.reverseNs.reduce((sum, g) => sum + g.domains.length, 0) ?? 0;
  const tlsCoCount = hi?.connections.tlsCoDomains.length ?? 0;
  const cspCount = hi?.connections.cspDomains.length ?? 0;
  const adsCount = hi?.connections.adsPublishers.length ?? 0;
  const totalConnections = reverseNsCount + tlsCoCount + cspCount + adsCount;

  // Auto-select first non-empty tab
  React.useEffect(() => {
    if (reverseNsCount > 0) setActiveTab("reverseNs");
    else if (tlsCoCount > 0) setActiveTab("tlsCo");
    else if (cspCount > 0) setActiveTab("csp");
    else if (adsCount > 0) setActiveTab("ads");
  }, [result.originalTarget, reverseNsCount, tlsCoCount, cspCount, adsCount]);

  if (!hi) return null;

  const relColor =
    hi.hostingRelationship === "Infrastructură In-House / Proprie"
      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
      : hi.hostingRelationship === "Reseller / Sub-alocare"
        ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
        : hi.hostingRelationship === "Shared Hosting"
          ? "bg-purple-500/15 border-purple-500/40 text-purple-300"
          : hi.hostingRelationship === "CDN / Proxy Edge"
            ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
            : "bg-cyanx/15 border-cyanx/40 text-cyanx";

  const tabs: Array<{ id: ConnTab; label: string; count: number }> = [
    { id: "reverseNs", label: "Reverse NS (Custom)", count: reverseNsCount },
    { id: "tlsCo", label: "TLS SAN Co-Hosting", count: tlsCoCount },
    { id: "csp", label: "Domenii CSP", count: cspCount },
    { id: "ads", label: "ads.txt Publishers", count: adsCount }
  ];

  return (
    <section className="section space-y-5">
      {/* Header + Relationship Verdict */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Cpu size={18} className="text-cyanx" />
          <h2>Analiză Hosting, Operator & Lanț Fizic</h2>
        </div>
        <span className={`px-3 py-1 rounded-md border text-xs font-semibold ${relColor}`}>
          {hi.hostingRelationship}
        </span>
      </div>

      {/* Physical Supply Chain Visual Strip */}
      <div className="rounded-lg border border-line bg-panel2/70 p-3.5">
        <div className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2.5">
          Lanț Fizic & Administrativ (Transit → Datacenter → Alocare RIPE → Server → Operator)
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="rounded border border-line bg-panel px-2.5 py-1.5">
            <span className="text-muted block text-[10px] uppercase">Transit BGP</span>
            <span className="font-medium text-ink">
              {hi.bgpUpstreams.length > 0
                ? hi.bgpUpstreams
                    .slice(0, 2)
                    .map((u) => u.name || u.asn)
                    .join(", ")
                : "Nedeterminat"}
            </span>
          </div>
          <ArrowRight size={14} className="text-muted shrink-0" />
          <div className="rounded border border-line bg-panel px-2.5 py-1.5">
            <span className="text-muted block text-[10px] uppercase">Datacenter / IXP</span>
            <span className="font-medium text-ink">
              {hi.datacenters[0] || hi.ixPresence[0] || "Neconfirmat PeeringDB"}
            </span>
          </div>
          <ArrowRight size={14} className="text-muted shrink-0" />
          <div className="rounded border border-line bg-panel px-2.5 py-1.5">
            <span className="text-muted block text-[10px] uppercase">Alocare RIPE</span>
            <span className="font-medium text-ink">
              {hi.ripeDissection?.org || hi.ripeDissection?.netname || "Nedeterminat"}
              {hi.ripeDissection?.status ? ` (${hi.ripeDissection.status})` : ""}
            </span>
          </div>
          <ArrowRight size={14} className="text-muted shrink-0" />
          <div className="rounded border border-line bg-panel px-2.5 py-1.5">
            <span className="text-muted block text-[10px] uppercase">Panou / Server</span>
            <span className="font-medium text-cyanx">
              {hi.controlPanel?.name || hi.physicalServerName || "Nedeterminat"}
            </span>
          </div>
          <ArrowRight size={14} className="text-muted shrink-0" />
          <div className="rounded border border-line bg-panel px-2.5 py-1.5">
            <span className="text-muted block text-[10px] uppercase">Operator / Agenție</span>
            <span className="font-medium text-emerald-300">
              {hi.operatorFingerprint.agency || hi.operatorFingerprint.dnsAdmin || "Nedeterminat"}
            </span>
          </div>
        </div>
        <div className="mt-2.5 text-xs text-muted">{hi.relationshipReason}</div>
      </div>

      {/* 4 Structured Dissection Cards */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-4 text-xs">
        {/* 1. Disecție RIPEstat */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Shield size={13} className="text-cyanx shrink-0" /> Detalii alocare RIPEstat
          </div>
          {hi.ripeDissection ? (
            <>
              <div className="wrap-anywhere">
                <span className="text-muted">IP analizat: </span>
                <button type="button" onClick={() => onPivot(hi.ripeDissection!.ip)} className="font-mono text-cyanx hover:underline">
                  {hi.ripeDissection.ip}
                </button>
              </div>
              {hi.ripeDissection.inetnum && (
                <div className="wrap-anywhere">
                  <span className="text-muted">Interval (inetnum): </span>
                  <span className="font-mono text-ink">{hi.ripeDissection.inetnum}</span>
                </div>
              )}
              {hi.ripeDissection.status && (
                <div>
                  <span className="text-muted">Status RIPE: </span>
                  <span className="px-1.5 py-0.5 rounded bg-panel border border-line font-mono text-cyanx">
                    {hi.ripeDissection.status}
                  </span>
                </div>
              )}
              {hi.ripeDissection.netname && (
                <div className="wrap-anywhere">
                  <span className="text-muted">Netname: </span>
                  <span className="font-mono text-ink">{hi.ripeDissection.netname}</span>
                </div>
              )}
              {hi.ripeDissection.maintainer && (
                <div className="wrap-anywhere">
                  <span className="text-muted">Maintainer (mnt-by): </span>
                  <span className="font-mono text-ink">{hi.ripeDissection.maintainer}</span>
                </div>
              )}
              {hi.ripeDissection.descr && (
                <div className="wrap-anywhere text-ink/85 pt-0.5">{hi.ripeDissection.descr}</div>
              )}
            </>
          ) : (
            <div className="text-muted italic">Fără date RIPEstat disponibile.</div>
          )}
        </div>

        {/* 2. Panou Hosting & Nume Fizic Server */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Server size={13} className="text-cyanx shrink-0" /> Panou & Server Fizic
          </div>
          <div>
            <span className="text-muted">Panou administrare: </span>
            <span className="font-semibold text-ink">
              {hi.controlPanel ? hi.controlPanel.name : <span className="text-muted font-normal">Nedetectat</span>}
            </span>
          </div>
          {hi.controlPanel?.evidence.length ? (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {hi.controlPanel.evidence.map((ev, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] text-muted">
                  {ev}
                </span>
              ))}
            </div>
          ) : null}
          <div className="pt-1 wrap-anywhere">
            <span className="text-muted">Nume fizic server: </span>
            <span className="font-mono text-cyanx">
              {hi.physicalServerName || <span className="text-muted font-sans">Nedeterminat</span>}
            </span>
          </div>
        </div>

        {/* 3. Amprentă Operator / Agenție */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Users size={13} className="text-cyanx shrink-0" /> Amprentă Operator / Agenție
          </div>
          {hi.operatorFingerprint.dnsAdmin && (
            <div className="wrap-anywhere">
              <span className="text-muted">Admin DNS (SOA): </span>
              <button
                type="button"
                onClick={() => onPivot(hi.operatorFingerprint.dnsAdmin!)}
                className="font-mono text-cyanx hover:underline text-left"
              >
                {hi.operatorFingerprint.dnsAdmin}
              </button>
            </div>
          )}
          {hi.operatorFingerprint.agency && (
            <div className="wrap-anywhere">
              <span className="text-muted">Agenție / Autor: </span>
              <span className="font-semibold text-emerald-300">{hi.operatorFingerprint.agency}</span>
            </div>
          )}
          {hi.operatorFingerprint.wpTheme && (
            <div className="wrap-anywhere">
              <span className="text-muted">Temă WordPress: </span>
              <span className="font-mono text-ink">{hi.operatorFingerprint.wpTheme}</span>
            </div>
          )}
          {hi.operatorFingerprint.generator && (
            <div className="wrap-anywhere">
              <span className="text-muted">Generator: </span>
              <span className="text-ink">{hi.operatorFingerprint.generator}</span>
            </div>
          )}
          {hi.operatorFingerprint.humansCredits.length > 0 && (
            <div className="pt-1 border-t border-line/60 space-y-0.5">
              <div className="text-muted text-[10px] uppercase">humans.txt</div>
              {hi.operatorFingerprint.humansCredits.slice(0, 3).map((c, i) => (
                <div key={i} className="text-ink/85 wrap-anywhere">{c}</div>
              ))}
            </div>
          )}
          {hi.operatorFingerprint.signals.length === 0 && (
            <div className="text-muted italic">Nu au fost găsite semnături de agenție sau operator.</div>
          )}
        </div>

        {/* 4. BGP Upstreams & Datacentere Fizice */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-2 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Building2 size={13} className="text-cyanx shrink-0" /> BGP Upstreams & Datacentere
          </div>
          <div>
            <div className="text-[10px] uppercase text-muted mb-1">Upstreams Transit ({hi.bgpUpstreams.length})</div>
            {hi.bgpUpstreams.length > 0 ? (
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {hi.bgpUpstreams.map((u, i) => (
                  <div key={i} className="wrap-anywhere">
                    <span className="font-mono text-cyanx">{u.asn}</span>
                    {u.name && <span className="text-ink"> — {u.name}</span>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-muted italic">Neobservați.</div>
            )}
          </div>
          {hi.datacenters.length > 0 && (
            <div className="pt-1 border-t border-line/60">
              <div className="text-[10px] uppercase text-muted mb-1">Datacentere Fizice ({hi.datacenters.length})</div>
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                {hi.datacenters.slice(0, 6).map((dc, i) => (
                  <span key={i} className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] text-ink">
                    {dc}
                  </span>
                ))}
              </div>
            </div>
          )}
          {hi.ixPresence.length > 0 && (
            <div className="pt-1 border-t border-line/60">
              <div className="text-[10px] uppercase text-muted mb-0.5">IXP: </div>
              <div className="text-ink/85 wrap-anywhere">{hi.ixPresence.slice(0, 5).join(", ")}</div>
            </div>
          )}
        </div>
      </div>

      {/* Panel 2: Legături Conexe & Ecosistem Asociat */}
      {totalConnections > 0 && (
        <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Link2 size={16} className="text-cyanx" />
              <span>Legături Conexe & Ecosistem Asociat ({totalConnections})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  disabled={t.count === 0}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                    activeTab === t.id
                      ? "bg-cyanx/15 border-cyanx text-cyanx"
                      : t.count === 0
                        ? "bg-panel2/40 border-line/50 text-muted/40 cursor-not-allowed"
                        : "bg-panel2 border-line text-muted hover:text-ink"
                  }`}
                >
                  {t.label} ({t.count})
                </button>
              ))}
            </div>
          </div>

          {/* Tab content */}
          {activeTab === "reverseNs" && (
            <div className="space-y-3">
              {hi.connections.reverseNs.map((group) => (
                <div key={group.nameserver} className="rounded border border-line bg-panel2/60 p-3">
                  <div className="text-xs text-muted mb-2">
                    Nameserver custom: <span className="font-mono text-cyanx font-semibold">{group.nameserver}</span> ({group.domains.length} domenii asociate)
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                    {group.domains.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onPivot(d)}
                        className="px-2 py-1 rounded bg-panel border border-cyanx/25 hover:border-cyanx text-xs font-mono text-cyanx transition-colors"
                        title="Click pentru analiză directă"
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "tlsCo" && (
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
              {hi.connections.tlsCoDomains.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onPivot(d)}
                  className="px-2 py-1 rounded bg-panel2 border border-purple-500/30 hover:border-purple-400 text-xs font-mono text-purple-300 transition-colors"
                  title="Domeniu aflat pe același certificat SSL — Click pentru analiză"
                >
                  {d}
                </button>
              ))}
            </div>
          )}

          {activeTab === "csp" && (
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
              {hi.connections.cspDomains.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onPivot(d)}
                  className="px-2 py-1 rounded bg-panel2 border border-line hover:border-cyanx/60 text-xs font-mono text-ink hover:text-cyanx transition-colors"
                  title="Domeniu autorizat în Content-Security-Policy — Click pentru analiză"
                >
                  <Globe size={11} className="inline mr-1 text-muted" />
                  {d}
                </button>
              ))}
            </div>
          )}

          {activeTab === "ads" && (
            <div className="overflow-x-auto rounded border border-line">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-panel2 text-muted uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-1.5">Rețea Media</th>
                    <th className="px-3 py-1.5">Publisher ID</th>
                    <th className="px-3 py-1.5">Relație</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {hi.connections.adsPublishers.map((p, i) => (
                    <tr key={i} className="bg-panel">
                      <td className="px-3 py-1.5 font-mono text-ink">{p.network}</td>
                      <td className="px-3 py-1.5 font-mono text-cyanx">{p.publisherId}</td>
                      <td className="px-3 py-1.5 text-muted">{p.relation || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
