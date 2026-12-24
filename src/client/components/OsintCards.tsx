import React from "react";
import { ShieldAlert, ShieldCheck, KeyRound, UserCheck, ExternalLink, Globe, Archive, FileText, CreditCard, Bug, Radio, MapPin } from "lucide-react";
import type { ScanResult } from "../../shared/types";

export function IpDeepProfileCard({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  if (result.targetType !== "ip" || !result.ips?.length) return null;
  const ip = result.ips[0];
  const flags = ip.flags;
  const isTor = Boolean(ip.ipIntel?.isTorExit);
  const firstGeoWithCoords = ip.geoSources?.find((g) => g.lat != null && g.lon != null) || (ip.geo.lat != null && ip.geo.lon != null ? ip.geo : undefined);

  const usageBadgeClass =
    ip.usageType === "mobile-cgnat"
      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
      : ip.usageType === "vpn-proxy"
        ? "bg-purple-500/15 border-purple-500/40 text-purple-300"
        : ip.usageType === "cdn-edge"
          ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
          : ip.usageType === "residential-isp"
            ? "bg-teal-500/15 border-teal-500/40 text-teal-300"
            : "bg-cyanx/15 border-cyanx/40 text-cyanx";

  const flagPill = (label: string, active: boolean | undefined, tone: "amber" | "red" | "green" | "cyan" = "cyan") => {
    const activeClass =
      tone === "red"
        ? "bg-red-500/15 border-red-500/40 text-red-300"
        : tone === "amber"
          ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
          : tone === "green"
            ? "bg-green-500/15 border-green-500/35 text-green-400"
            : "bg-cyanx/15 border-cyanx/40 text-cyanx";
    return (
      <span
        className={`px-2.5 py-1 rounded border text-xs font-medium ${
          active ? activeClass : "bg-panel border-line text-muted"
        }`}
      >
        {label}: <strong>{active ? "Da" : "Nu"}</strong>
      </span>
    );
  };

  return (
    <section className="section space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Radio size={18} className="text-cyanx" />
          <h2>Profil Detaliat Adresă IP — {ip.ip}</h2>
        </div>
        <span className={`px-3 py-1 rounded-md border text-xs font-bold ${usageBadgeClass}`}>
          {ip.usageLabel || "Rețea Standard"}
        </span>
      </div>

      {/* Verdict explanation + technical flags */}
      <div className="rounded-lg border border-line bg-panel2/80 p-4 space-y-3">
        {ip.usageExplanation && <p className="text-sm text-ink/90">{ip.usageExplanation}</p>}
        <div className="flex flex-wrap gap-2">
          {flagPill("Rețea Mobilă (APN/CGNAT)", flags?.isMobile, "amber")}
          {flagPill("Datacenter / Hosting", flags?.isHosting, "cyan")}
          {flagPill("Proxy / VPN", flags?.isProxy, "red")}
          {flagPill("Tor Exit", isTor, "red")}
          {flagPill("Anycast CDN", flags?.isAnycast, "cyan")}
          {ip.fcrdnsConfirmed !== undefined &&
            flagPill("FCrDNS (PTR valid)", ip.fcrdnsConfirmed, ip.fcrdnsConfirmed ? "green" : "amber")}
        </div>
      </div>

      {/* 2 Detailed Cards: RIPE / Block Anatomy + Multi-Source Geolocation */}
      <div className="grid gap-4 lg:grid-cols-2 text-xs">
        {/* Card 1: Anatomie Bloc IP & RIPE */}
        <div className="rounded-lg border border-line bg-panel2/70 p-4 space-y-2">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-cyanx mb-2">
            Anatomie Bloc IP, Rețea & RIPE
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-4">
            <div className="wrap-anywhere">
              <span className="text-muted block">Operator / ISP</span>
              <span className="font-semibold text-ink">{ip.isp || ip.asn.org || "Nedeterminat"}</span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">ASN & AS Name</span>
              <span className="font-mono text-ink">
                {ip.asn.asn ? `AS${ip.asn.asn}` : "-"} {ip.asName ? `(${ip.asName})` : ""}
              </span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Hostname (PTR)</span>
              <span className="font-mono text-cyanx">{ip.ptr?.[0] || "lipsă"}</span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Netname (RIPE)</span>
              <span className="font-mono font-semibold text-amber-300">{ip.networkName || "-"}</span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Sub-alocare RIPE (inetnum)</span>
              <span className="font-mono text-ink">
                {ip.ripeInetnum || "-"}
                {ip.cidrSize ? ` (${ip.cidrSize.toLocaleString("ro-RO")} IP-uri)` : ""}
              </span>
              {ip.cidrRange && <span className="block font-mono text-[11px] text-muted">{ip.cidrRange}</span>}
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Rută BGP Anunțată</span>
              <span className="font-mono text-ink">{ip.announcedPrefix || ip.asn.cidr || "-"}</span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Descriere RIPE</span>
              <span className="text-ink">{ip.ripeDescr || ip.rirAllocationOwner || "-"}</span>
            </div>
            <div className="wrap-anywhere">
              <span className="text-muted block">Status & Maintainer</span>
              <span className="font-mono text-ink">
                {ip.ripeStatus || "-"} {ip.ripeMaintainer ? `• ${ip.ripeMaintainer}` : ""}
              </span>
            </div>
            {(ip.ripeCreated || ip.ripeLastModified) && (
              <div className="wrap-anywhere">
                <span className="text-muted block">Creat / Modificat (RIPE)</span>
                <span className="font-mono text-ink">
                  {ip.ripeCreated || "?"} / {ip.ripeLastModified || "?"}
                </span>
              </div>
            )}
            {ip.operatorDomain && (
              <div className="wrap-anywhere">
                <span className="text-muted block">Domeniu Operator</span>
                <button type="button" onClick={() => onPivot(ip.operatorDomain!)} className="font-mono text-cyanx hover:underline">
                  {ip.operatorDomain}
                </button>
              </div>
            )}
            {ip.abuseEmail && (
              <div className="wrap-anywhere sm:col-span-2">
                <span className="text-muted block">Contact Abuse</span>
                <span className="font-mono text-ink">{ip.abuseEmail}</span>
              </div>
            )}
            {ip.ripeOrgAddress && (
              <div className="wrap-anywhere sm:col-span-2">
                <span className="text-muted block">Sediu Organizație (RIPE)</span>
                <span className="text-ink/85">{ip.ripeOrgAddress}</span>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Consens Geolocație Multi-Sursă */}
        <div className="rounded-lg border border-line bg-panel2/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-cyanx">
              <MapPin size={13} /> Consens Geolocație Multi-Sursă
            </div>
            {ip.timezone && <span className="font-mono text-[11px] text-muted">{ip.timezone}</span>}
          </div>

          {ip.geoConsensus && (
            <div
              className={`rounded border px-2.5 py-1.5 text-xs ${
                ip.geoConsensus.level === "high"
                  ? "bg-green-500/10 border-green-500/30 text-green-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-200"
              }`}
            >
              {ip.geoConsensus.label}
            </div>
          )}

          {ip.geoSources && ip.geoSources.length > 0 && (
            <div className="overflow-x-auto rounded border border-line">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-panel text-[10px] uppercase text-muted">
                  <tr>
                    <th className="px-2.5 py-1.5">Sursă</th>
                    <th className="px-2.5 py-1.5">Oraș / Regiune</th>
                    <th className="px-2.5 py-1.5">Țară</th>
                    <th className="px-2.5 py-1.5">Cod Poștal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {ip.geoSources.map((g, i) => (
                    <tr key={i} className="bg-panel/60">
                      <td className="px-2.5 py-1.5 font-semibold text-cyanx">{g.source}</td>
                      <td className="px-2.5 py-1.5 text-ink">
                        {[g.city, g.region].filter(Boolean).join(", ") || "-"}
                      </td>
                      <td className="px-2.5 py-1.5 text-ink">{g.country || "-"}</td>
                      <td className="px-2.5 py-1.5 font-mono text-muted">{g.postal || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {firstGeoWithCoords && firstGeoWithCoords.lat != null && firstGeoWithCoords.lon != null && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-mono text-muted">
                Coordonate: <strong className="text-ink">{firstGeoWithCoords.lat.toFixed(4)}, {firstGeoWithCoords.lon.toFixed(4)}</strong>
              </span>
              <div className="flex gap-2">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${firstGeoWithCoords.lat}&mlon=${firstGeoWithCoords.lon}#map=11/${firstGeoWithCoords.lat}/${firstGeoWithCoords.lon}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-panel border border-line hover:border-cyanx/50 text-cyanx"
                >
                  OpenStreetMap <ExternalLink size={11} />
                </a>
                <a
                  href={`https://www.google.com/maps?q=${firstGeoWithCoords.lat},${firstGeoWithCoords.lon}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-panel border border-line hover:border-cyanx/50 text-cyanx"
                >
                  Google Maps <ExternalLink size={11} />
                </a>
              </div>
            </div>
          )}

          {(ip.usageType === "mobile-cgnat" || ip.usageType === "residential-isp") && (
            <div className="text-[11px] text-muted italic">
              Notă: Pe rețele mobile (APN/CGNAT) și rezidențiale ISP, coordonatele indică nodul/gateway-ul operatorului telecom, nu locația fizică exactă a dispozitivului.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function EmailOsintCard({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const osint = result.emailOsint;
  if (!osint) return null;

  return (
    <section className="section">
      <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-ink">
        <UserCheck size={18} className="text-cyanx" />
        <h2>Identitate Email & Handle OSINT</h2>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 text-sm">
        {/* Clasificare & Gravatar */}
        <div className="rounded border border-line bg-panel2 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase text-muted">Profil & Clasificare</div>
          {osint.classification && (
            <div className="flex flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded bg-cyanx/10 border border-cyanx/30 text-cyanx text-xs font-medium">
                {osint.classification.category}
              </span>
              {osint.classification.isDisposable && (
                <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-400 text-xs font-medium">
                  Domeniu temporar
                </span>
              )}
            </div>
          )}

          {osint.gravatar?.found ? (
            <div className="flex items-start gap-3 pt-1">
              {osint.gravatar.avatarUrl && (
                <img src={osint.gravatar.avatarUrl} alt="Gravatar" className="w-12 h-12 rounded-full border border-line object-cover" />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-ink">{osint.gravatar.displayName || "Profil Gravatar activ"}</div>
                {osint.gravatar.location && <div className="text-xs text-muted">{osint.gravatar.location}</div>}
                {osint.gravatar.about && <div className="text-xs text-ink/80 mt-1 line-clamp-2">{osint.gravatar.about}</div>}
                {osint.gravatar.profileUrl && (
                  <a
                    href={osint.gravatar.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-cyanx hover:underline mt-1"
                  >
                    Vezi profil Gravatar <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-muted italic">
              {osint.email ? "Nu a fost găsit un profil public Gravatar pentru această adresă." : `Analiză directă pe handle: @${osint.handle}`}
            </div>
          )}
        </div>

        {/* Breșe Publice (XposedOrNot) */}
        {osint.breaches && (
          <div className="rounded border border-line bg-panel2 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-muted">Expunere în Breșe Publice</span>
              <span className="text-[11px] text-muted">{osint.breaches.source}</span>
            </div>
            {!osint.breaches.checked ? (
              <div className="text-xs text-muted italic">Serviciul de verificare nu a răspuns în timp util.</div>
            ) : osint.breaches.count === 0 ? (
              <div className="flex items-center gap-2 text-green-400 font-medium text-sm">
                <ShieldCheck size={16} /> Nicio breșă publică raportată
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                  <ShieldAlert size={16} /> Detectată în {osint.breaches.count} breșe publice
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                  {osint.breaches.names.map((b, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-xs">
                      {b}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Chei PGP */}
        <div className="rounded border border-line bg-panel2 p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted">
            <KeyRound size={13} className="text-cyanx" /> Chei Publice PGP ({osint.pgpKeys.length})
          </div>
          {osint.pgpKeys.length === 0 ? (
            <div className="text-xs text-muted italic">Nu au fost găsite chei PGP publice.</div>
          ) : (
            <div className="space-y-2 max-h-36 overflow-y-auto">
              {osint.pgpKeys.map((k, i) => (
                <div key={i} className="p-2 rounded bg-panel border border-line text-xs">
                  <div className="font-mono text-cyanx">
                    0x{k.keyId} {k.createdAt ? <span className="text-muted">({k.createdAt})</span> : null}
                  </div>
                  {k.uids.slice(0, 2).map((u, idx) => (
                    <div key={idx} className="text-ink/85 truncate">{u}</div>
                  ))}
                  {k.relatedEmails.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {k.relatedEmails.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => onPivot(em)}
                          className="text-[11px] font-mono text-purple-300 hover:underline"
                          title="Click pentru analiză directă pe acest email"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Profiluri Cross-Platform pe Handle */}
      {osint.handleProfiles.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-semibold uppercase text-muted mb-2">
            Profiluri publice identificate pentru „@{osint.handle}” ({osint.handleProfiles.length})
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {osint.handleProfiles.map((p, i) => (
              <a
                key={i}
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className="rounded border border-line bg-panel2 p-3 hover:border-cyanx/60 transition-colors flex items-start gap-2.5"
              >
                {p.avatarUrl && (
                  <img src={p.avatarUrl} alt={p.platform} className="w-9 h-9 rounded-full border border-line object-cover shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-sm text-cyanx">{p.platform}</span>
                    <ExternalLink size={12} className="text-muted shrink-0" />
                  </div>
                  <div className="text-xs font-mono text-ink truncate">@{p.username}</div>
                  {p.displayName && <div className="text-xs text-muted truncate">{p.displayName}</div>}
                  {p.extra && <div className="text-[11px] text-muted/80 mt-0.5 truncate">{p.extra}</div>}
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function IpThreatIntelCard({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const ipsWithIntel = result.ips.filter((ip) => ip.ipIntel);
  if (ipsWithIntel.length === 0) return null;

  const riskBadge = (level?: string, score?: number) => {
    switch (level) {
      case "malicious":
        return (
          <span className="px-2.5 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-red-300 font-bold text-xs">
            MALIȚIOS • RISC {score ?? 0}/100
          </span>
        );
      case "suspicious":
        return (
          <span className="px-2.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-xs">
            ACTIVITATE SUSPECTĂ • {score ?? 0}/100
          </span>
        );
      case "benign-riot":
        return (
          <span className="px-2.5 py-0.5 rounded bg-green-500/15 border border-green-500/35 text-green-400 font-semibold text-xs">
            SERVICIU LEGITIM (RIOT)
          </span>
        );
      case "low":
        return (
          <span className="px-2.5 py-0.5 rounded bg-cyanx/15 border border-cyanx/35 text-cyanx font-semibold text-xs">
            RISC SCĂZUT • {score ?? 0}/100
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded bg-green-500/15 border border-green-500/30 text-green-400 font-semibold text-xs">
            CURAT • 0/100
          </span>
        );
    }
  };

  return (
    <section className="section">
      <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-ink">
        <Bug size={18} className="text-cyanx" />
        <h2>Reputație IP, Activitate Malițioasă, Shodan InternetDB & RPKI</h2>
      </div>

      <div className="space-y-4">
        {ipsWithIntel.map((ip) => {
          const intel = ip.ipIntel!;
          const listedZones = intel.dnsbl.lists.filter((l) => l.listed);
          return (
            <div
              key={ip.ip}
              className={`rounded-lg border p-4 ${
                intel.riskLevel === "malicious"
                  ? "border-red-500/45 bg-red-950/15"
                  : intel.riskLevel === "suspicious"
                    ? "border-amber-500/40 bg-amber-950/10"
                    : "border-line bg-panel2"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-line/60">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPivot(ip.ip)}
                    className="font-mono font-bold text-base text-cyanx hover:underline"
                    title="Click pentru analiză dedicată pe acest IP"
                  >
                    {ip.ip}
                  </button>
                  {ip.asn.org && <span className="text-xs text-muted">({ip.asn.org})</span>}
                  {riskBadge(intel.riskLevel, intel.riskScore)}
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  {/* DNSBL badge */}
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      intel.dnsbl.listed
                        ? "bg-red-500/15 border-red-500/40 text-red-400"
                        : "bg-green-500/15 border-green-500/30 text-green-400"
                    }`}
                  >
                    {intel.dnsbl.listed ? `DNSBL: ${listedZones.map((z) => z.list).join(", ")}` : "DNSBL: Curat"}
                  </span>

                  {/* Tor badge */}
                  {intel.isTorExit && (
                    <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 font-semibold">
                      Tor Exit Node
                    </span>
                  )}

                  {/* RPKI badge */}
                  {intel.rpki && intel.rpki !== "unknown" && (
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        intel.rpki === "valid"
                          ? "bg-green-500/15 border-green-500/30 text-green-400"
                          : intel.rpki === "invalid"
                            ? "bg-red-500/15 border-red-500/40 text-red-400"
                            : "bg-amber-500/15 border-amber-500/30 text-amber-300"
                      }`}
                    >
                      RPKI ROA: {intel.rpki === "valid" ? "Valid" : intel.rpki === "invalid" ? "Invalid" : "Fără ROA"}
                    </span>
                  )}
                </div>
              </div>

              {/* Risk reasons & Threat Feeds alert strip */}
              {((intel.threatFeeds && intel.threatFeeds.length > 0) || (intel.riskReasons && intel.riskReasons.length > 0)) && (
                <div className="mb-3 rounded border border-line/70 bg-panel/70 p-2.5 text-xs space-y-1.5">
                  {intel.threatFeeds && intel.threatFeeds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-red-400 font-semibold uppercase text-[11px]">Threat Feeds:</span>
                      {intel.threatFeeds.map((f, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 font-medium">
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                  {intel.riskReasons && intel.riskReasons.length > 0 && (
                    <div className="text-ink/85">{intel.riskReasons.join(" • ")}</div>
                  )}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4 text-xs">
                {/* Live Reputation Sources (GreyNoise / StopForumSpam / DShield / AbuseIPDB) */}
                <div className="space-y-1.5">
                  <div className="uppercase font-semibold text-muted">Reputație & Activitate Suspectă</div>
                  <div>
                    <span className="text-muted">GreyNoise: </span>
                    {intel.greyNoise ? (
                      <span
                        className={
                          intel.greyNoise.classification === "malicious"
                            ? "text-red-400 font-semibold"
                            : intel.greyNoise.riot
                              ? "text-green-400 font-medium"
                              : intel.greyNoise.noise
                                ? "text-amber-300 font-medium"
                                : "text-ink"
                        }
                      >
                        {intel.greyNoise.riot
                          ? `Legitim (${intel.greyNoise.name || "RIOT"})`
                          : intel.greyNoise.classification === "malicious"
                            ? "Malițios"
                            : intel.greyNoise.noise
                              ? "Scanner activ (Noise)"
                              : "Fără activitate ostilă"}
                      </span>
                    ) : (
                      <span className="text-muted/70">neobservat</span>
                    )}
                  </div>
                  <div>
                    <span className="text-muted">StopForumSpam: </span>
                    {intel.stopForumSpam?.appears ? (
                      <span className="text-amber-300 font-medium">
                        {intel.stopForumSpam.frequency} rapoarte {intel.stopForumSpam.lastSeen ? `(ultimul: ${intel.stopForumSpam.lastSeen})` : ""}
                      </span>
                    ) : (
                      <span className="text-green-400/90">Curat</span>
                    )}
                  </div>
                  <div>
                    <span className="text-muted">SANS DShield: </span>
                    {intel.dshield ? (
                      <span className="text-amber-300 font-medium">
                        {intel.dshield.attacks} atacuri / {intel.dshield.count} pachete
                      </span>
                    ) : (
                      <span className="text-green-400/90">Fără atacuri raportate</span>
                    )}
                  </div>
                  {intel.abuseIpDb && (
                    <div>
                      <span className="text-muted">AbuseIPDB: </span>
                      <span className={intel.abuseIpDb.confidenceScore >= 25 ? "text-red-400 font-semibold" : "text-green-400"}>
                        {intel.abuseIpDb.confidenceScore}% ({intel.abuseIpDb.totalReports} rapoarte)
                      </span>
                    </div>
                  )}
                </div>

                {/* Shodan InternetDB Ports & Tags */}
                <div className="space-y-1.5">
                  <div className="uppercase font-semibold text-muted">Shodan InternetDB (Pasiv)</div>
                  {intel.internetDb ? (
                    <>
                      <div>
                        <span className="text-muted">Porturi: </span>
                        <span className="font-mono text-ink">
                          {intel.internetDb.ports.length ? intel.internetDb.ports.join(", ") : "niciunul"}
                        </span>
                      </div>
                      {intel.internetDb.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {intel.internetDb.tags.map((t) => (
                            <span key={t} className="px-1.5 py-0.5 rounded bg-panel border border-line text-cyanx">
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      {intel.internetDb.cpes.length > 0 && (
                        <div className="text-muted pt-0.5">
                          Software (CPE): <span className="font-mono text-ink/85">{intel.internetDb.cpes.slice(0, 4).join(", ")}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-muted italic">Fără date în Shodan InternetDB.</div>
                  )}
                </div>

                {/* CVEs */}
                <div className="space-y-1.5">
                  <div className="uppercase font-semibold text-muted">
                    Vulnerabilități Asociate (CVE: {intel.internetDb?.vulns.length ?? 0})
                  </div>
                  {intel.internetDb?.vulns.length ? (
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                      {intel.internetDb.vulns.slice(0, 12).map((cve) => (
                        <a
                          key={cve}
                          href={`https://nvd.nist.gov/vuln/detail/${cve}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 font-mono hover:bg-red-500/25"
                        >
                          {cve}
                        </a>
                      ))}
                    </div>
                  ) : (
                    <div className="text-green-400/90">Niciun CVE raportat pasiv.</div>
                  )}
                </div>

                {/* BGP Routing History */}
                <div className="space-y-1.5">
                  <div className="uppercase font-semibold text-muted">Istoric Anunțare BGP (RIPEstat)</div>
                  {intel.bgpHistory && intel.bgpHistory.length > 0 ? (
                    <div className="space-y-1">
                      {intel.bgpHistory.slice(0, 4).map((b, i) => (
                        <div key={i} className="font-mono text-ink/90">
                          {b.asn} <span className="text-muted">({b.firstSeen ?? "?"} → {b.lastSeen ?? "prezent"})</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-muted italic">Fără istoric BGP disponibil.</div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function WebOsintCard({ result }: { result: ScanResult }) {
  const web = result.webOsint;
  if (!web) return null;

  const hasAny =
    web.wayback?.available ||
    web.securityTxt?.found ||
    web.robotsTxt?.found ||
    web.sitemap?.found ||
    web.thirdParty.payments.length > 0 ||
    web.thirdParty.crmChat.length > 0 ||
    web.thirdParty.analytics.length > 0;

  if (!hasAny) return null;

  return (
    <section className="section">
      <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-ink">
        <Globe size={18} className="text-cyanx" />
        <h2>Arhivă Web, Fișiere Standard & Ecosistem Comercial</h2>
      </div>

      <div className="grid gap-4 md:grid-cols-3 text-sm">
        {/* Wayback Machine */}
        <div className="rounded border border-line bg-panel2 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted">
            <Archive size={14} className="text-cyanx" /> Wayback Machine (Istoric Site)
          </div>
          {web.wayback?.available ? (
            <>
              <div className="text-xs text-muted">
                Prima captură: <span className="font-mono text-ink font-semibold">{web.wayback.firstCapture ?? "-"}</span>
              </div>
              <div className="text-xs text-muted">
                Ultima captură: <span className="font-mono text-ink font-semibold">{web.wayback.lastCapture ?? "-"}</span>
              </div>
              {web.wayback.archiveUrl && (
                <a
                  href={web.wayback.archiveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-cyanx hover:underline pt-1"
                >
                  Deschide arhiva completă <ExternalLink size={11} />
                </a>
              )}
            </>
          ) : (
            <div className="text-xs text-muted italic">Nu au fost găsite capturi în Internet Archive.</div>
          )}
        </div>

        {/* Fișiere standard */}
        <div className="rounded border border-line bg-panel2 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted">
            <FileText size={14} className="text-cyanx" /> Fișiere Standard Web
          </div>
          <div className="text-xs space-y-1.5">
            <div>
              <span className="text-muted">security.txt: </span>
              {web.securityTxt?.found ? (
                <span className="text-green-400 font-medium">{web.securityTxt.contacts.join(", ")}</span>
              ) : (
                <span className="text-muted/70">absent</span>
              )}
            </div>
            <div>
              <span className="text-muted">sitemap.xml: </span>
              {web.sitemap?.found ? (
                <span className="text-ink">
                  {web.sitemap.urlCount} URL-uri {web.sitemap.lastModified ? `(actualizat ${web.sitemap.lastModified})` : ""}
                </span>
              ) : (
                <span className="text-muted/70">absent</span>
              )}
            </div>
            <div>
              <span className="text-muted">robots.txt: </span>
              {web.robotsTxt?.found ? (
                <span className="text-ink">
                  prezent ({web.robotsTxt.disallowedPaths.length} reguli Disallow)
                  {web.robotsTxt.cmsHints.length ? ` • CMS: ${web.robotsTxt.cmsHints.join(", ")}` : ""}
                </span>
              ) : (
                <span className="text-muted/70">absent</span>
              )}
            </div>
          </div>
        </div>

        {/* Ecosistem comercial */}
        <div className="rounded border border-line bg-panel2 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted">
            <CreditCard size={14} className="text-cyanx" /> Servicii Terțe & Plăți
          </div>
          <div className="text-xs space-y-1.5">
            {web.thirdParty.payments.length > 0 && (
              <div>
                <span className="text-muted">Plăți: </span>
                <span className="text-green-400 font-medium">{web.thirdParty.payments.join(", ")}</span>
              </div>
            )}
            {web.thirdParty.crmChat.length > 0 && (
              <div>
                <span className="text-muted">Chat / CRM: </span>
                <span className="text-ink">{web.thirdParty.crmChat.join(", ")}</span>
              </div>
            )}
            {web.thirdParty.analytics.length > 0 && (
              <div>
                <span className="text-muted">Analytics / Tracking: </span>
                <span className="font-mono text-ink/90">{web.thirdParty.analytics.slice(0, 6).join(", ")}</span>
              </div>
            )}
            {web.thirdParty.assetCdns.length > 0 && (
              <div>
                <span className="text-muted">CDN Media: </span>
                <span className="text-ink">{web.thirdParty.assetCdns.join(", ")}</span>
              </div>
            )}
            {web.thirdParty.payments.length === 0 &&
              web.thirdParty.crmChat.length === 0 &&
              web.thirdParty.analytics.length === 0 &&
              web.thirdParty.assetCdns.length === 0 && (
                <div className="text-muted italic">Nu au fost detectate integrări terțe în pagina principală.</div>
              )}
          </div>
        </div>
      </div>
    </section>
  );
}
