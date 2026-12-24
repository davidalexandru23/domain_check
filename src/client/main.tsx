import React from "react";
import ReactDOM from "react-dom/client";
import {
  Server,
  Activity,
  Building2,
  Globe2,
  Mail,
  MapPin,
  Network,
  Play,
  Radar,
  Shield,
  TerminalSquare,
  BookOpen,
  Clock,
  AlertCircle,
  Layers,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Trash2
} from "lucide-react";
import type { ActiveOptions, ScanJob, ScanMode, ScanResult } from "../shared/types";
import { Documentation } from "./Documentation";
import { EntityGraph } from "./components/EntityGraph";
import { SubdomainExplorer } from "./components/SubdomainExplorer";
import { HostingIntelligenceCard } from "./components/HostingIntelligenceCard";
import { EmailOsintCard, IpDeepProfileCard, IpThreatIntelCard, WebOsintCard } from "./components/OsintCards";
import { CrossScanBanner, ReportActionsBar } from "./components/ScanInsights";
import { WebMxConclusions } from "./components/WebMxConclusions";
import { PhoneOsintCard } from "./components/PhoneOsintCard";
import "./styles.css";

const api = {
  getHeaders() {
    const pass = localStorage.getItem("app_password");
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (pass) headers["x-app-password"] = pass;
    return headers;
  },
  async verifyAuth(password: string) {
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "x-app-password": password }
    });
    return res.ok;
  },
  async startScan(payload: { target: string; mode: ScanMode; options: Partial<ActiveOptions> }) {
    const res = await fetch("/api/scans", {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(payload)
    });
    if (res.status === 401) throw new Error("Neautorizat");
    if (!res.ok) throw new Error("Eroare la inițializarea scanării");
    return (await res.json()) as ScanJob;
  },
  async getScan(id: string) {
    const res = await fetch(`/api/scans/${id}`, {
      headers: this.getHeaders()
    });
    if (res.status === 401) throw new Error("Neautorizat");
    if (!res.ok) throw new Error("Eroare la preluarea stării scanării");
    return (await res.json()) as ScanJob;
  }
};

const defaultOptions: Partial<ActiveOptions> = {
  nmap: true,
  traceroute: false,
  dnsBruteforce: true,
  vhostProbe: false,
  httpFingerprint: true,
  tlsInspect: true,
  bannerGrab: false,
  infrastructureTrace: true,
  wappalyzer: true,
  dirbust: false,
  quicProbe: false,
  dnsAlterations: false,
  dnsAxfr: false,
  jarmFingerprint: false,
  maxPorts: 20,
  maxHosts: 30,
  concurrency: 6,
  rateLimit: 0,
  timeoutMs: 15000
};

// IndexedDB Wrapper
const dbStorage = {
  async getDB() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("domain_asm_db", 1);
      request.onupgradeneeded = (e: any) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("scans")) {
          db.createObjectStore("scans", { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  async saveScan(job: ScanJob) {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("scans", "readwrite");
      tx.objectStore("scans").put(job);
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
  },
  async getScans(): Promise<ScanJob[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("scans", "readonly");
      const request = tx.objectStore("scans").getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = reject;
    });
  },
  async getScan(id: string): Promise<ScanJob | undefined> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("scans", "readonly");
      const request = tx.objectStore("scans").get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
  },
  async deleteScan(id: string): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("scans", "readwrite");
      tx.objectStore("scans").delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = reject;
    });
  },
  async clearScans(): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("scans", "readwrite");
      tx.objectStore("scans").clear();
      tx.oncomplete = () => resolve();
      tx.onerror = reject;
    });
  }
};

// Formatting & translation helpers for clean technical Romanian
const formatIdentity = (value?: string) => {
  if (!value || value === "UNKNOWN" || value === "Unknown") {
    return <span className="text-muted">Nedeterminat</span>;
  }
  return value;
};

const formatConfidenceRating = (rating?: string) => {
  switch (rating) {
    case "HIGH CONFIDENCE":
      return "ÎNCREDERE RIDICATĂ";
    case "MEDIUM CONFIDENCE":
      return "ÎNCREDERE MEDIE";
    case "LOW CONFIDENCE":
      return "ÎNCREDERE SCĂZUTĂ";
    case "NOT ESTABLISHED":
      return "NEDETERMINAT";
    default:
      return rating ?? "NEDETERMINAT";
  }
};

const formatClassification = (cls?: string) => {
  switch (cls) {
    case "direct web origin":
      return "Origin web direct";
    case "probable origin":
      return "Origin web probabil";
    case "possible origin":
      return "Origin web posibil";
    case "CDN/WAF edge":
      return "Edge CDN / WAF";
    case "shared hosting":
      return "Shared Hosting";
    case "email-only":
      return "Doar email (MX)";
    case "unrelated":
      return "Neasociat";
    default:
      return cls ?? "Nedeterminat";
  }
};

const formatStrength = (strength?: string) => {
  switch (strength) {
    case "strong":
      return "Puternic";
    case "medium":
      return "Mediu";
    case "weak":
      return "Slab";
    default:
      return strength ?? "-";
  }
};

const formatStage = (stage?: string) => {
  switch (stage) {
    case "domain":
      return "DNS & Domeniu";
    case "ip":
      return "IP & ASN";
    case "http":
      return "HTTP & TLS";
    case "infrastructure":
      return "Infrastructură";
    case "network":
      return "Rețea & Porturi";
    case "asm":
      return "Corelare Dovezi";
    case "done":
      return "Finalizat";
    case "failed":
      return "Eroare";
    default:
      return "În curs";
  }
};

const formatJobStatus = (status?: string) => {
  switch (status) {
    case "done":
    case "completed":
      return "Finalizat";
    case "running":
    case "scanning":
      return "Rulează";
    case "queued":
    case "pending":
      return "În așteptare";
    case "failed":
      return "Eșuat";
    default:
      return status ?? "";
  }
};

function renderStatus(status?: string) {
  if (!status) return null;
  const upper = status.toUpperCase();
  let label = status;
  let color = "text-muted border-line";
  if (upper === "CONFIRMED") {
    label = "CONFIRMAT";
    color = "text-greenx border-greenx";
  } else if (upper.includes("BGP")) {
    label = "DEDUS DIN BGP";
    color = "text-amberx border-amberx";
  } else if (upper.includes("INFERRED")) {
    label = "DEDUS";
    color = "text-amberx border-amberx";
  } else if (upper === "UNKNOWN") {
    label = "NEDETERMINAT";
  }
  return <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${color}`}>{label}</span>;
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-ink">
        {icon}
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function DataTable({ rows }: { rows: Array<Record<string, React.ReactNode>> }) {
  if (!rows.length) return <div className="empty">Nu există date colectate.</div>;
  const columns = Object.keys(rows[0]);
  return (
    <div className="overflow-x-auto rounded border border-line">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-panel2 text-xs uppercase text-muted">
          <tr>
            {columns.map((column) => (
              <th key={column} className="px-3 py-2 whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, index) => (
            <tr key={index} className="bg-panel/70 hover:bg-panel2/40">
              {columns.map((column) => (
                <td key={column} className="px-3 py-2 align-top text-ink">
                  <div className="max-h-[160px] overflow-y-auto pr-1 whitespace-pre-wrap break-words font-mono text-xs">
                    {row[column]}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EvidenceList({
  title,
  items,
  tone,
  emptyText
}: {
  title: string;
  items: ScanResult["candidates"][number]["supportingSignals"];
  tone: "green" | "red";
  emptyText?: string;
}) {
  const color = tone === "green" ? "text-greenx" : "text-redx";
  return (
    <div>
      <div className="mb-2 text-xs uppercase tracking-wide text-muted font-semibold">{title}</div>
      {items.length === 0 ? (
        <div className="text-sm text-muted/70 italic">{emptyText || "Nu au fost identificate semnale în această categorie."}</div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={`${item.id}-${item.observedData ?? ""}`} className="rounded border border-line bg-panel2 p-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-ink">{item.title}</span>
                <span className={`text-xs font-semibold uppercase ${color}`}>{formatStrength(item.strength)}</span>
              </div>
              <div className="mt-1 text-muted text-xs">{item.description}</div>
              {item.observedData && <div className="mt-1 break-all font-mono text-xs text-ink/70">{item.observedData}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TargetContextBanner({ result }: { result: ScanResult }) {
  if (result.targetType === "domain" || !result.targetType) return null;
  const title =
    result.targetType === "ip"
      ? "Analiză directă de adresă IP"
      : result.targetType === "handle"
        ? "Analiză OSINT pe Handle / Username"
        : "Analiză adresă de email";
  const desc =
    result.targetType === "ip"
      ? `Analiză focalizată pe adresa IP ${result.originalTarget} (ASN, RIPEstat, Shodan InternetDB, DNSBL, RPKI, Reverse IP și porturi deschise).`
      : result.targetType === "handle"
        ? `Căutare paralelă pe platforme publice pentru handle-ul ${result.originalTarget}.`
        : `Analiză completă pe adresa ${result.originalTarget} (Gravatar, PGP, breșe publice, handle OSINT, servere MX, SPF/DMARC/DKIM/BIMI/MTA-STS și istoric MX).`;

  return (
    <div className="rounded border border-cyanx/40 bg-cyanx/5 px-4 py-3 flex items-start gap-3">
      <AlertCircle size={20} className="text-cyanx shrink-0 mt-0.5" />
      <div>
        <h3 className="font-semibold text-cyanx">{title}</h3>
        <p className="text-sm text-ink/80 mt-1">{desc}</p>
      </div>
    </div>
  );
}

function IdentityProfileCard({ result, onPivot }: { result: ScanResult; onPivot: (t: string) => void }) {
  const id = result.identityProfile;
  if (!id) return null;

  return (
    <div className="card border-l-4 border-cyanx">
      <div className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-cyanx">
        <Layers size={16} />
        Profil Infrastructură & Identitate
      </div>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 text-sm">
        {/* 1. Client / Firmă */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Building2 size={14} className="text-cyanx shrink-0" /> Client / Entitate
          </div>
          <div className="font-semibold text-ink wrap-anywhere">
            {id.probableEntity.name || <span className="text-muted font-normal">Nedeterminat</span>}
          </div>
          {id.probableEntity.taxId && (
            <div className="text-xs text-muted">
              CUI / CIF: <span className="font-mono text-ink">{id.probableEntity.taxId}</span>
            </div>
          )}
          {id.probableEntity.contactEmail && (
            <div className="text-xs text-muted wrap-anywhere">
              Contact:{" "}
              <button
                type="button"
                onClick={() => onPivot(id.probableEntity.contactEmail!)}
                className="text-cyanx hover:underline font-mono wrap-anywhere text-left"
                title="Click pentru analiză directă pe acest email"
              >
                {id.probableEntity.contactEmail}
              </button>
            </div>
          )}
          {id.probableEntity.agency && (
            <div className="text-xs text-muted wrap-anywhere">
              Agenție web: <span className="text-ink">{id.probableEntity.agency}</span>
            </div>
          )}
          {id.probableEntity.sources.length > 0 && (
            <div className="text-[11px] text-muted pt-1 wrap-anywhere">Surse: {id.probableEntity.sources.join(", ")}</div>
          )}
        </div>

        {/* 2. Hosting & Tip Server */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Server size={14} className="text-cyanx shrink-0" /> Hosting & Server
          </div>
          <div className="font-semibold text-ink wrap-anywhere">
            {id.hosting.provider || <span className="text-muted font-normal">Nedeterminat</span>}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <span className="px-2 py-0.5 rounded bg-cyanx/10 border border-cyanx/30 text-cyanx text-xs font-medium">
              {id.hosting.serverType}
            </span>
            {id.hosting.sharedDomainCount ? (
              <span className="px-2 py-0.5 rounded bg-panel border border-line text-muted text-xs tabular-nums">
                {id.hosting.sharedDomainCount} domenii pe IP
              </span>
            ) : null}
          </div>
          {id.hosting.originIp && (
            <div className="text-xs text-muted">
              IP non-CDN:{" "}
              <button
                type="button"
                onClick={() => onPivot(id.hosting.originIp!)}
                className="font-mono text-cyanx hover:underline"
                title="Click pentru analiză directă pe acest IP"
              >
                {id.hosting.originIp}
              </button>
            </div>
          )}
          {id.hosting.serverHostname && (
            <div className="text-xs text-muted wrap-anywhere">
              PTR: <span className="font-mono text-ink">{id.hosting.serverHostname}</span>
            </div>
          )}
          {id.hosting.abuseEmail && (
            <div className="text-xs text-muted wrap-anywhere">
              Abuse: <span className="font-mono text-ink">{id.hosting.abuseEmail}</span>
            </div>
          )}
        </div>

        {/* 3. Locație Fizică vs Edge CDN */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <MapPin size={14} className="text-cyanx shrink-0" /> Locație Fizică
          </div>
          <div className="font-semibold text-ink wrap-anywhere">
            {id.location.physicalLocation || (
              <span className="text-muted font-normal">
                {id.location.edgeLocation ? "Ascunsă în spatele CDN" : "Nedeterminată"}
              </span>
            )}
          </div>
          {id.location.datacenter && (
            <div className="text-xs text-muted wrap-anywhere">
              Datacenter: <span className="text-ink">{id.location.datacenter}</span>
            </div>
          )}
          {id.location.isUnicast && (
            <span className="inline-block px-2 py-0.5 rounded bg-green-500/15 border border-green-500/30 text-green-400 text-[11px] font-medium">
              Unicast (locație directă)
            </span>
          )}
          {id.location.edgeLocation && (
            <div className="pt-1.5 border-t border-line/60 text-xs">
              <div className="text-muted">Edge CDN (Anycast):</div>
              <div className="text-ink font-medium wrap-anywhere">{id.location.edgeProvider} — {id.location.edgeLocation}</div>
            </div>
          )}
        </div>

        {/* 4. Stack Infrastructură */}
        <div className="rounded-md border border-line bg-panel2/80 p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Globe2 size={14} className="text-cyanx shrink-0" /> Stack Tehnic
          </div>
          {id.stack.dnsProvider && (
            <div className="text-xs text-muted wrap-anywhere">
              DNS: <span className="text-ink font-medium">{id.stack.dnsProvider}</span>
            </div>
          )}
          {id.stack.cdnWaf && (
            <div className="text-xs text-muted wrap-anywhere">
              CDN / WAF: <span className="text-ink font-medium">{id.stack.cdnWaf}</span>
            </div>
          )}
          {id.stack.webServer && (
            <div className="text-xs text-muted wrap-anywhere">
              Web Server: <span className="text-ink font-medium">{id.stack.webServer}</span>
            </div>
          )}
          {id.stack.mailProvider && (
            <div className="text-xs text-muted wrap-anywhere">
              Email: <span className="text-ink font-medium">{id.stack.mailProvider}</span>
            </div>
          )}
          {id.stack.cmsTech.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {id.stack.cmsTech.slice(0, 5).map((t, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded bg-panel border border-line text-[11px] text-ink wrap-anywhere">
                  {t}
                </span>
              ))}
            </div>
          )}
          {id.stack.saasServices.length > 0 && (
            <div className="text-[11px] text-muted pt-1 wrap-anywhere">
              SaaS (TXT/CNAME): <span className="text-ink/80">{id.stack.saasServices.slice(0, 6).join(", ")}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ScanSummary({ result }: { result: ScanResult }) {
  const isIp = result.targetType === "ip";
  const isEmail = result.targetType === "email";
  const webOrigin = result.topOriginCandidate;
  const mxCount = result.mxInfrastructure?.candidates?.length || 0;
  const mainIp = result.ips[0];

  if (isIp) {
    return (
      <div className="card">
        <h3 className="font-bold mb-4 uppercase text-xs tracking-wide text-muted">Rezumat Scanare IP</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-muted uppercase">Adresă IP</div>
            <div className="font-semibold font-mono text-ink mt-1">{result.originalTarget}</div>
          </div>
          <div>
            <div className="text-xs text-muted uppercase">ASN & Operator</div>
            <div className="font-medium text-ink mt-1">
              {mainIp?.asn?.asn ? `AS${mainIp.asn.asn} — ${mainIp.asn.org ?? ""}` : "Nedeterminat"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted uppercase">Tip Rețea / Utilizare</div>
            <div className="font-medium text-cyanx mt-1">
              {mainIp?.usageLabel || (mainIp?.isAnycast ? "Anycast (CDN / Edge)" : "Unicast")}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted uppercase">Porturi Deschise</div>
            <div className="font-medium text-ink mt-1">
              {result.ports.length > 0 ? result.ports.map((p) => p.port).join(", ") : "Niciun port deschis detectat"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-bold mb-4 uppercase text-xs tracking-wide text-muted">Rezumat Scanare</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        {!isEmail && (
          <>
            <div>
              <div className="text-xs text-muted uppercase">Server Origin Web</div>
              <div className="font-semibold font-mono mt-1">
                {webOrigin?.inconclusive
                  ? `Candidați multipli (${result.candidates?.filter((c) => c.inconclusive).length})`
                  : webOrigin?.ip ?? "Nedeterminat"}
              </div>
              {webOrigin?.inconclusive && (
                <div className="text-xs text-muted font-mono mt-1">
                  {result.candidates
                    ?.filter((c) => c.inconclusive)
                    .map((c) => `#1 ${c.ip}`)
                    .join(", ")}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-muted uppercase">Clasificare</div>
              <div className="font-medium text-ink mt-1">
                {webOrigin?.inconclusive ? "Neconcludent (scor egal)" : formatClassification(webOrigin?.classification)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted uppercase">Nivel de încredere</div>
              <div className="font-medium text-cyanx mt-1">
                {webOrigin?.inconclusive
                  ? `${formatConfidenceRating(webOrigin?.confidenceRating)} (EGALITATE)`
                  : formatConfidenceRating(webOrigin?.confidenceRating)}
              </div>
            </div>
          </>
        )}
        {isEmail && (
          <>
            <div>
              <div className="text-xs text-muted uppercase">Domeniu Email</div>
              <div className="font-semibold text-ink mt-1">{result.domain.domain}</div>
            </div>
            <div>
              <div className="text-xs text-muted uppercase">Furnizor Principal</div>
              <div className="font-medium text-cyanx mt-1">{result.identityProfile?.stack.mailProvider ?? "Nedeterminat"}</div>
            </div>
            <div>
              <div className="text-xs text-muted uppercase">Selectori DKIM</div>
              <div className="font-medium text-ink mt-1">
                {result.dns.dkimSelectors?.length ? result.dns.dkimSelectors.join(", ") : "Neobservați"}
              </div>
            </div>
          </>
        )}
        <div>
          <div className="text-xs text-muted uppercase">Infrastructură Email</div>
          <div className="font-medium mt-1">
            {mxCount > 0 ? `${mxCount} servere MX identificate` : "Niciun server MX identificat"}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmailInfrastructureSection({
  result,
  onPivot,
  title = "Infrastructură & Securitate Email"
}: {
  result: ScanResult;
  onPivot: (t: string) => void;
  title?: string;
}) {
  if (result.targetType === "ip" || result.targetType === "handle") return null;

  const hasSpf = result.dns.txt.some((t) => t.toLowerCase().includes("v=spf1"));
  const hasDmarc = result.dns.txt.some((t) => t.toLowerCase().includes("v=dmarc1"));
  const dkimCount = result.dns.dkimSelectors?.length ?? 0;
  const emailSec = result.dns.emailSecurity;
  const mxs = result.mxInfrastructure?.candidates || [];

  // Group MX candidates by hostname + email provider for clean flow view
  const groupedMx = new Map<string, typeof mxs>();
  mxs.forEach((c) => {
    const key = `${c.hostname}::${c.ownershipChain?.emailProvider?.identity}`;
    if (!groupedMx.has(key)) groupedMx.set(key, []);
    groupedMx.get(key)!.push(c);
  });

  return (
    <section className="section">
      <div className="rounded-lg border border-purple-500/30 bg-purple-950/10 p-5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-500/20 pb-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Mail size={18} className="text-purple-400" />
            <h2>{title}</h2>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/15 border border-purple-500/30 text-purple-300">
            Serviciu Email{result.identityProfile?.stack.mailProvider ? ` • ${result.identityProfile.stack.mailProvider}` : ""}
          </span>
        </div>

        {/* 1. Politici de securitate email */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-purple-300 mb-3">
            Politici de Securitate (SPF / DMARC / DKIM / BIMI / MTA-STS)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className={`p-4 rounded border ${hasSpf ? "bg-green-900/20 border-green-500/30" : "bg-red-900/20 border-red-500/30"}`}>
              <h4 className="font-semibold text-base mb-1.5">SPF (Sender Policy Framework)</h4>
              <p className="text-sm text-ink/85">
                {hasSpf
                  ? "Configurat. Definește serverele autorizate să trimită emailuri în numele domeniului."
                  : "Lipsește politica SPF. Domeniul este expus riscului de spoofing."}
              </p>
              {result.dns.spf?.providers?.length ? (
                <div className="mt-2 text-xs text-muted">
                  Include: <span className="font-mono text-ink/90">{result.dns.spf.providers.join(", ")}</span>
                </div>
              ) : null}
              {result.dns.spf?.ips?.length ? (
                <div className="mt-1 text-xs text-muted">
                  IP-uri autorizate: <span className="font-mono text-cyanx">{result.dns.spf.ips.join(", ")}</span>
                </div>
              ) : null}
            </div>

            <div className={`p-4 rounded border ${hasDmarc ? "bg-green-900/20 border-green-500/30" : "bg-red-900/20 border-red-500/30"}`}>
              <h4 className="font-semibold text-base mb-1.5">DMARC</h4>
              <p className="text-sm text-ink/85">
                {hasDmarc
                  ? "Configurat. Protejează domeniul împotriva falsificării (spoofing) și definește acțiunea pentru mesajele neautentificate."
                  : "Lipsește înregistrarea DMARC (_dmarc)."}
              </p>
            </div>

            <div className={`p-4 rounded border ${dkimCount > 0 ? "bg-green-900/20 border-green-500/30" : "bg-amber-900/20 border-amber-500/30"}`}>
              <h4 className="font-semibold text-base mb-1.5">DKIM</h4>
              <p className="text-sm text-ink/85">
                {dkimCount > 0
                  ? `Semnătură DKIM activă (selectori detectați: ${result.dns.dkimSelectors?.join(", ")}).`
                  : "Nu au fost detectați selectori DKIM comuni (poate folosi un selector personalizat)."}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded border border-line bg-panel2 p-3 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-muted uppercase">BIMI (Logo oficial)</div>
                <div className="mt-0.5 text-ink">
                  {emailSec?.bimi ? "Configurat" : <span className="text-muted">Neconfigurat</span>}
                </div>
              </div>
              {emailSec?.bimi?.logoUrl && (
                <img src={emailSec.bimi.logoUrl} alt="BIMI" className="h-8 w-8 rounded bg-white p-0.5 object-contain" />
              )}
            </div>
            <div className="rounded border border-line bg-panel2 p-3">
              <div className="font-semibold text-muted uppercase">MTA-STS (Criptare TLS)</div>
              <div className="mt-0.5 text-ink">
                {emailSec?.mtaSts ? (
                  <span>Activ{emailSec.mtaSts.mode ? ` — mod: ${emailSec.mtaSts.mode}` : ""}</span>
                ) : (
                  <span className="text-muted">Neconfigurat</span>
                )}
              </div>
            </div>
            <div className="rounded border border-line bg-panel2 p-3">
              <div className="font-semibold text-muted uppercase">TLS-RPT (Raportare TLS)</div>
              <div className="mt-0.5 text-ink truncate">
                {emailSec?.tlsRpt ? emailSec.tlsRpt.rua || "Configurat" : <span className="text-muted">Neconfigurat</span>}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Servere MX & Atribuire Email */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-purple-300">
              Atribuire Servere MX ({mxs.length})
            </h3>
            {mxs.length === 0 && <div className="text-muted text-sm">Nu au fost identificate servere MX.</div>}
            {mxs.map((c, i) => (
              <div key={i} className="card border-l-4 border-purple-500">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-line/40">
                    <tr>
                      <td className="py-1.5 text-muted">Server MX</td>
                      <td className="py-1.5 font-medium font-mono">
                        <button type="button" onClick={() => onPivot(c.hostname)} className="text-cyanx hover:underline">
                          {c.hostname}
                        </button>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-muted">Adresă IP</td>
                      <td className="py-1.5 font-medium font-mono">
                        <button type="button" onClick={() => onPivot(c.ip)} className="text-cyanx hover:underline">
                          {c.ip}
                        </button>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-muted">Origine BGP (ASN)</td>
                      <td className="py-1.5 font-medium">{formatIdentity(c.ownershipChain?.asnOperation?.identity)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-muted">Furnizor email</td>
                      <td className="py-1.5 font-medium">
                        {!c.ownershipChain?.emailProvider?.identity || c.ownershipChain.emailProvider.identity === "UNKNOWN" ? (
                          <span className="text-muted">Nedeterminat (dovezi insuficiente)</span>
                        ) : (
                          <>
                            {c.ownershipChain.emailProvider.identity}
                            <div className="mt-1">{renderStatus(c.ownershipChain.emailProvider.status)}</div>
                          </>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-muted">Locație estimată</td>
                      <td className="py-1.5 font-medium">{formatIdentity(c.ownershipChain?.estimatedLocation?.identity)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-purple-300 mb-3">Flux Email (MX)</h3>
            {groupedMx.size === 0 ? (
              <div className="text-muted text-sm">Nu a fost detectată infrastructură de email.</div>
            ) : (
              Array.from(groupedMx.values()).map((group, i) => {
                const first = group[0];
                return (
                  <div key={i} className="mb-5 space-y-2 rounded border border-purple-500/20 bg-panel/60 p-3">
                    <InfraNode label="Domeniu" val={result.domain.domain} />
                    <InfraNode label="Server MX" val={first.hostname} />
                    <InfraNode label="Adrese IP" val={`${group.length} adrese: ${group.map((g) => g.ip).join(", ")}`} />
                    <InfraNode label="Furnizor Email" val={first.ownershipChain?.emailProvider?.identity || ""} />
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ReverseIpCard({ result, onPivot }: { result: ScanResult; onPivot: (t: string) => void }) {
  const ipWithDomains = result.ips.find((ip) => ip.hostedDomains && ip.hostedDomains.length > 0);
  if (!ipWithDomains || !ipWithDomains.hostedDomains?.length) return null;

  return (
    <Section
      title={`Domenii găzduite pe același IP — Reverse IP (${ipWithDomains.ip}, ${ipWithDomains.hostedDomains.length} domenii)`}
      icon={<Server size={18} />}
    >
      <div className="bg-panel2 p-4 rounded border border-line flex flex-wrap gap-2 max-h-56 overflow-y-auto">
        {ipWithDomains.hostedDomains.map((d: string, i: number) => (
          <button
            key={i}
            type="button"
            onClick={() => onPivot(d)}
            className="px-2 py-1 bg-panel hover:bg-cyanx/10 hover:border-cyanx/50 rounded text-xs font-mono text-cyanx border border-cyanx/20 transition-colors"
            title="Click pentru a scana acest domeniu"
          >
            {d}
          </button>
        ))}
      </div>
    </Section>
  );
}

function AttributionSummary({ result }: { result: ScanResult }) {
  const dec = result.decoupledOwnership;
  if (result.targetType === "email" || result.targetType === "ip" || result.targetType === "handle") return null;

  return (
    <Section title="1. Atribuire Web" icon={<Shield size={18} />}>
      <div className="card border-l-4 border-cyanx">
        <h3 className="font-bold mb-4 uppercase text-sm tracking-wide text-cyanx">Atribuire Infrastructură Web</h3>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-line/40">
            <tr>
              <td className="py-1.5 text-muted">Server Origin probabil</td>
              <td className="py-1.5 font-medium font-mono">{formatIdentity(result.topOriginCandidate?.ip)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Scor de încredere</td>
              <td className="py-1.5 font-medium">{result.topOriginCandidate?.confidences.origin ?? 0}/100</td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Alocare IP (RIR)</td>
              <td className="py-1.5 font-medium">{formatIdentity(dec?.rirAllocation?.identity)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Origine BGP (ASN)</td>
              <td className="py-1.5 font-medium">{formatIdentity(dec?.asnOperation?.identity)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Operator rețea</td>
              <td className="py-1.5 font-medium">
                {!dec?.networkOperation?.identity || dec.networkOperation.identity === "UNKNOWN" ? (
                  <span className="text-muted">Nedeterminat (dovezi insuficiente)</span>
                ) : (
                  <>
                    {dec.networkOperation.identity}
                    <div className="mt-1">
                      {renderStatus(dec.networkOperation.confidence > 80 ? "CONFIRMED" : "INFERRED")}
                    </div>
                  </>
                )}
              </td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Furnizor hosting</td>
              <td className="py-1.5 font-medium">
                {!dec?.hostingProvider?.identity || dec.hostingProvider.identity === "UNKNOWN" ? (
                  <span className="text-muted">Nedeterminat (dovezi insuficiente)</span>
                ) : (
                  <>
                    {dec.hostingProvider.identity}
                    <div className="mt-1">
                      {renderStatus(dec.hostingProvider.confidence > 80 ? "CONFIRMED" : "INFERRED")}
                    </div>
                  </>
                )}
              </td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Operator aplicație</td>
              <td className="py-1.5 font-medium">{formatIdentity(dec?.applicationOperator?.identity)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Client / Deținător probabil</td>
              <td className="py-1.5 font-medium">
                {formatIdentity(result.identityProfile?.probableEntity.name ?? dec?.probableCustomer?.identity)}
              </td>
            </tr>
            <tr>
              <td className="py-1.5 text-muted">Locație estimată</td>
              <td className="py-1.5 font-medium">
                {formatIdentity(result.identityProfile?.location.physicalLocation ?? dec?.estimatedLocation?.identity)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function InfraNode({ label, val }: { label: string; val: string }) {
  const display = !val || val === "UNKNOWN" ? "Nedeterminat" : val;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
      <div className="sm:w-36 sm:text-right text-[11px] uppercase tracking-wider text-muted font-semibold shrink-0">{label}</div>
      <div className="hidden sm:block w-2.5 h-2.5 rounded-full bg-cyanx shadow-[0_0_8px_rgba(56,189,248,0.5)] shrink-0" />
      <div className="flex-1 p-2.5 rounded bg-panel2 border border-line font-medium text-sm wrap-anywhere">{display}</div>
    </div>
  );
}

function InfrastructureChain({ result }: { result: ScanResult }) {
  const web = result.decoupledOwnership;
  const webOrigin = result.topOriginCandidate;
  const isIp = result.targetType === "ip";
  if (result.targetType === "email" || result.targetType === "handle") return null;
  const mainIp = result.ips[0];

  return (
    <Section title={isIp ? "Lanț de Infrastructură IP" : "2. Lanț de Infrastructură Web"} icon={<Network size={18} />}>
      <div className="space-y-2.5">
        {!isIp && <InfraNode label="Domeniu" val={result.domain.domain} />}
        <InfraNode label="Adresă IP" val={isIp ? result.originalTarget ?? mainIp?.ip ?? "" : webOrigin?.ip ?? ""} />
        <InfraNode label="Prefix IP" val={isIp ? mainIp?.announcedPrefix ?? mainIp?.asn?.cidr ?? "" : web?.ipPrefix?.identity ?? ""} />
        <InfraNode label="Alocare RIR" val={isIp ? mainIp?.rirAllocationOwner ?? mainIp?.ripeDescr ?? "" : web?.rirAllocation?.identity ?? ""} />
        <InfraNode label="Origine BGP" val={isIp ? (mainIp?.asn?.asn ? `AS${mainIp.asn.asn}` : "") : web?.asnOperation?.identity ?? ""} />
        <InfraNode label="Operator Rețea" val={isIp ? mainIp?.asn?.org ?? "" : web?.networkOperation?.identity ?? ""} />
        <InfraNode label="Furnizor Hosting" val={result.identityProfile?.hosting.provider ?? web?.hostingProvider?.identity ?? ""} />
        {!isIp && (
          <InfraNode
            label="Client / Operator"
            val={
              result.identityProfile?.probableEntity.name ||
              (web?.probableCustomer?.identity === "UNKNOWN"
                ? web?.applicationOperator?.identity ?? ""
                : web?.probableCustomer?.identity ?? "")
            }
          />
        )}
      </div>
    </Section>
  );
}

function OriginCandidates({ result }: { result: ScanResult }) {
  if (!result.candidates || result.candidates.length === 0) return null;
  return (
    <Section title="3. Candidați Server Origin (Web)" icon={<Radar size={18} />}>
      <div className="space-y-4">
        {result.candidates.map((c) => (
          <div key={c.ip} className={`card p-4 ${c.inconclusive ? "bg-amber-900/20 border border-amber-700/50" : "bg-panel"}`}>
            {c.inconclusive && (
              <div className="text-amber-400 text-xs font-semibold mb-3 flex items-center gap-2">
                <AlertCircle size={14} /> Au fost identificați mai mulți candidați pentru serverul origin (cu dovezi echivalente). Nu se poate selecta cu certitudine o singură origine.
              </div>
            )}
            <div className="flex justify-between items-start mb-4">
              <div>
                <div className="text-xl font-bold font-mono flex items-center gap-2">
                  <span className="text-muted text-sm font-normal">#{c.relativeRank}</span> {c.ip}
                </div>
                <div className="text-sm text-muted mt-1">
                  Clasificare: <span className="text-ink font-medium">{formatClassification(c.classification)}</span>
                </div>
                <div className="text-sm text-muted">
                  Nivel de încredere:{" "}
                  <span className="font-semibold text-cyanx">{formatConfidenceRating(c.confidenceRating)}</span>{" "}
                  <span className="text-xs text-muted/70">(Scor intern: {c.confidences.origin}/100)</span>
                </div>
              </div>
            </div>

            <div className="bg-panel2 p-3 rounded mb-4 text-sm">
              <span className="font-semibold uppercase text-xs text-muted block mb-1">Justificare</span>
              {c.explanation.split("\n").map((line, idx) => (
                <p key={idx} className="mb-1 text-ink/90">
                  {line}
                </p>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <EvidenceList title="Dovezi care susțin concluzia" items={c.supportingSignals || []} tone="green" />
              <div className="space-y-4">
                <EvidenceList
                  title="Dovezi contradictorii"
                  items={c.contradictionSignals || []}
                  tone="red"
                  emptyText="Nu au fost identificate dovezi contradictorii relevante."
                />

                {c.missingEvidence && c.missingEvidence.length > 0 ? (
                  <div className="bg-panel2 p-3 rounded text-sm border-l-2 border-amber-500/50">
                    <span className="font-semibold uppercase text-xs text-amber-500 block mb-1">Dovezi lipsă</span>
                    <ul className="list-disc list-inside text-muted">
                      {c.missingEvidence.map((m: string, i: number) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="text-muted/70 italic text-sm mt-2">Dovezi lipsă: niciuna identificată.</div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function ConclusionDetails({ result }: { result: ScanResult }) {
  if (!result.decoupledOwnership) return null;
  const dec = result.decoupledOwnership;

  const rules = [
    { name: "Furnizor hosting", obj: dec.hostingProvider },
    { name: "Operator aplicație", obj: dec.applicationOperator },
    { name: "Client / Deținător probabil", obj: dec.probableCustomer },
    { name: "Operator rețea", obj: dec.networkOperation }
  ];

  const supported = rules.filter((r) => r.obj && r.obj.identity !== "UNKNOWN");
  const undetermined = rules.filter((r) => r.obj && (r.obj.identity === "UNKNOWN" || r.obj.confidence < 40));

  return (
    <Section title="4. Analiza Concluziei" icon={<BookOpen size={18} />}>
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-greenx">Ce susține concluzia</h3>
          {supported.length === 0 && <div className="text-sm text-muted italic">Nu există elemente confirmate cu încredere ridicată.</div>}
          {supported.map((r) => (
            <div key={r.name} className="p-3 bg-panel2 border border-line rounded">
              <div className="font-semibold text-sm mb-1">
                {r.name}: <span className="text-greenx">{r.obj.identity}</span>
              </div>
              <div className="text-xs text-muted mb-2">{r.obj.explanation}</div>
              {r.obj.signals && r.obj.signals.length > 0 && (
                <div className="text-xs space-y-1">
                  {r.obj.signals.map((s: any, i: number) => (
                    <div key={i} className="pl-2 border-l-2 border-cyanx text-ink/80">
                      {s.title}: {s.observedData}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-amberx">Ce rămâne nedeterminat</h3>
          {undetermined.map((r) => (
            <div key={r.name} className="p-3 bg-panel2 border border-line rounded">
              <div className="font-semibold text-sm mb-1">{r.name}</div>
              <div className="text-xs text-muted mt-1">
                <span className="font-semibold text-ink">Motiv:</span> {r.obj.explanation || "Dovezi publice insuficiente."}
              </div>
            </div>
          ))}
          {result.mxInfrastructure?.candidates?.map((c) => {
            if (c.ownershipChain?.emailProvider?.identity === "UNKNOWN" || c.ownershipChain?.emailProvider?.status === "Inferred from BGP") {
              return (
                <div key={c.ip} className="p-3 bg-panel2 border border-line rounded">
                  <div className="font-semibold text-sm mb-1">
                    Furnizor email ({c.ip}):{" "}
                    <span className={c.ownershipChain.emailProvider.identity === "UNKNOWN" ? "text-amberx font-bold" : "text-greenx"}>
                      {c.ownershipChain.emailProvider.identity === "UNKNOWN" ? "Nedeterminat" : c.ownershipChain.emailProvider.identity}
                    </span>
                  </div>
                  <div className="text-xs text-muted">{c.ownershipChain.emailProvider.explanation}</div>
                </div>
              );
            }
            return null;
          })}
        </div>
      </div>
    </Section>
  );
}

function EvidenceMatrix({ result }: { result: ScanResult }) {
  const categoryMap: Record<string, string> = {
    BGP_ASN: "BGP / ASN",
    DNS: "DNS",
    EMAIL: "Email",
    Email: "Email",
    EMAIL_AUTH: "Autentificare Email",
    Email_Auth: "Autentificare Email",
    PORT_SERVICE: "Servicii / Porturi",
    Port_Service: "Servicii / Porturi",
    REVERSE_DNS: "Reverse DNS (PTR)",
    Reverse_DNS: "Reverse DNS (PTR)",
    RIR_RDAP: "Alocare RIR / RDAP",
    TLS: "TLS / Certificate",
    HTTP: "HTTP",
    Historical: "Date Istorice",
    Infrastructure: "Infrastructură",
    Geolocation: "Geolocație"
  };

  const allSignals: any[] = [];
  if (result.topOriginCandidate?.evidence) {
    Object.values(result.topOriginCandidate.evidence)
      .flat()
      .forEach((s: any) => allSignals.push({ ...s, _context: "Web: " + result.topOriginCandidate!.ip }));
  }
  result.mxInfrastructure?.candidates?.forEach((c) => {
    Object.values(c.evidence)
      .flat()
      .forEach((s: any) => allSignals.push({ ...s, _context: "MX: " + c.ip }));
  });

  if (allSignals.length === 0) return null;

  const grouped = allSignals.reduce((acc, s) => {
    const fam = s.family || "Altele";
    if (!acc[fam]) acc[fam] = [];
    acc[fam].push(s);
    return acc;
  }, {} as Record<string, any[]>);

  return (
    <Section title="5. Matricea Dovezilor" icon={<Activity size={18} />}>
      <div className="space-y-6">
        {Object.keys(grouped)
          .sort()
          .map((fam) => (
            <div key={fam}>
              <h4 className="text-sm font-bold uppercase mb-2 border-b border-line pb-1 text-cyanx">
                {categoryMap[fam] || fam}
              </h4>
              <div className="grid gap-2">
                {grouped[fam].map((s: any, i: number) => (
                  <div key={i} className="flex flex-col md:flex-row md:items-start gap-3 p-2.5 bg-panel2 rounded border border-line text-sm">
                    <div className="w-28 shrink-0 pt-0.5">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                          s.type === "supporting"
                            ? "bg-greenx/10 text-greenx border-greenx/20"
                            : s.type === "contradiction"
                              ? "bg-redx/10 text-redx border-redx/20"
                              : "bg-line/30 text-muted border-line"
                        }`}
                      >
                        {s.type === "neutral" ? "NEUTRU" : s.type === "supporting" ? "SUSȚINE" : "CONTRADICE"}
                      </span>
                    </div>
                    <div className="w-20 shrink-0 text-xs text-muted uppercase font-semibold pt-1">
                      {formatStrength(s.strength)}
                    </div>
                    <div className="w-36 shrink-0 font-mono text-xs text-ink/80 break-words pt-1">{s._context}</div>
                    <div className="w-48 shrink-0 font-medium text-ink break-words pt-0.5">{s.title}</div>
                    <div className="flex-1 text-muted text-xs">
                      <div className="mb-1">{s.description}</div>
                      {s.observedData && (
                        <details className="mt-1.5">
                          <summary className="cursor-pointer text-cyanx/80 hover:text-cyanx select-none">
                            Vezi datele observate
                          </summary>
                          <div className="mt-1.5 font-mono text-muted/80 bg-panel p-2 rounded border border-line overflow-x-auto whitespace-pre-wrap max-h-40 overflow-y-auto">
                            {s.observedData}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
      </div>
    </Section>
  );
}

function DnsHistory({ result }: { result: ScanResult }) {
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | "IP" | "MX" | "NS" | "CERT" | "TXT">("ALL");

  if (!result.dnsHistory || result.dnsHistory.length === 0) return null;

  const dates = result.dnsHistory
    .map((h) => h.firstSeen)
    .filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d)))
    .sort();
  const oldestDate = dates[0];

  const filtered = result.dnsHistory.filter((h) => {
    const t = h.type.toUpperCase();
    if (typeFilter === "IP") return t === "A" || t === "AAAA";
    if (typeFilter === "MX") return t === "MX" || h.value.includes("(mail.") || h.value.includes("(webmail.");
    if (typeFilter === "NS") return t === "NS";
    if (typeFilter === "CERT") return t === "CERT";
    if (typeFilter === "TXT") return t === "TXT";
    return true;
  });

  const filters: Array<{ id: typeof typeFilter; label: string }> = [
    { id: "ALL", label: `Toate (${result.dnsHistory.length})` },
    { id: "IP", label: "A / AAAA" },
    { id: "MX", label: "MX / Mail" },
    { id: "NS", label: "NS" },
    { id: "CERT", label: "Certificate CT" },
    { id: "TXT", label: "TXT" }
  ];

  return (
    <Section title="6. Istoric DNS, MX & Certificate" icon={<Clock size={18} />}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                typeFilter === f.id
                  ? "bg-cyanx/15 border-cyanx text-cyanx"
                  : "bg-panel2 border-line text-muted hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {oldestDate && (
          <span className="px-2.5 py-1 rounded bg-panel2 border border-line text-xs font-mono text-muted">
            Interval istoric: <strong className="text-cyanx">{oldestDate}</strong> → Prezent
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-panel2 text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-2 font-semibold">Tip</th>
              <th className="px-4 py-2 font-semibold">Valoare</th>
              <th className="px-4 py-2 font-semibold">Prima observare</th>
              <th className="px-4 py-2 font-semibold">Ultima observare</th>
              <th className="px-4 py-2 font-semibold">Surse</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((h, i) => (
              <tr key={i} className="hover:bg-panel2/50">
                <td className="px-4 py-2 font-mono font-semibold text-xs">{h.type}</td>
                <td className="px-4 py-2 font-mono text-xs wrap-anywhere">{h.value}</td>
                <td className="px-4 py-2 text-xs whitespace-nowrap tabular-nums">{h.firstSeen || "-"}</td>
                <td className="px-4 py-2 text-xs whitespace-nowrap tabular-nums">
                  {h.lastSeen === "Prezent" ? (
                    <span className="px-2 py-0.5 bg-green-500/20 text-green-400 border border-green-500/30 rounded text-xs">
                      Prezent
                    </span>
                  ) : (
                    h.lastSeen || "-"
                  )}
                </td>
                <td className="px-4 py-2 text-xs text-muted">{h.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function RawEvidence({ result, onPivot }: { result: ScanResult; onPivot: (t: string) => void }) {
  const isIp = result.targetType === "ip";
  return (
    <Section title="7. Date Brute Colectate" icon={<TerminalSquare size={18} />}>
      <div className="space-y-6">
        <div>
          <h4 className="text-xs font-semibold mb-2 text-muted uppercase">Informații IP & Rețea</h4>
          <DataTable
            rows={result.ips.map((ip) => ({
              IP: (
                <button
                  type="button"
                  onClick={() => onPivot(ip.ip)}
                  className="text-cyanx hover:underline font-mono"
                  title="Click pentru analiză directă pe acest IP"
                >
                  {ip.ip}
                </button>
              ),
              ASN: ip.asn?.asn ? `AS${ip.asn.asn}` : "Nedeterminat",
              Operator: ip.asn?.org ?? "Nedeterminat",
              "Alocare / RIPE": ip.ripeDescr ?? ip.rirAllocationOwner ?? ip.networkName ?? "Nedeterminat",
              Prefix: ip.announcedPrefix ?? ip.asn?.cidr ?? "Nedeterminat",
              Locație: ip.isAnycast
                ? "Anycast (CDN)"
                : [ip.geo?.city, ip.geo?.country].filter(Boolean).join(", ") || "Nedeterminată",
              PTR: ip.ptr?.join(", ") || "-"
            }))}
          />
        </div>

        {!isIp && (
          <div>
            <h4 className="text-xs font-semibold mb-2 text-muted uppercase">Înregistrări DNS Active</h4>
            <DataTable
              rows={[
                { Înregistrare: "A", Valoare: result.dns.a.join(", ") || "lipsă" },
                { Înregistrare: "AAAA", Valoare: result.dns.aaaa.join(", ") || "lipsă" },
                { Înregistrare: "NS", Valoare: result.dns.ns.join(", ") || "lipsă" },
                {
                  Înregistrare: "MX",
                  Valoare: result.dns.mx.map((mx) => `${mx.priority} ${mx.exchange}`).join("\n") || "lipsă"
                },
                {
                  Înregistrare: "CNAME",
                  Valoare:
                    Object.entries(result.dns.cnames ?? {})
                      .map(([k, v]) => `${k} → ${v.join(", ")}`)
                      .join("\n") || "lipsă"
                },
                { Înregistrare: "SOA", Valoare: result.dns.soa || "lipsă" },
                { Înregistrare: "TXT", Valoare: result.dns.txt.slice(0, 8).join("\n") || "lipsă" }
              ]}
            />
          </div>
        )}

        {result.ports.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold mb-2 text-muted uppercase">Porturi Deschise</h4>
            <DataTable
              rows={result.ports.map((port) => ({
                Host: port.host,
                Port: port.port,
                Stare: port.state,
                Serviciu: port.service ?? "tcp"
              }))}
            />
          </div>
        )}
      </div>
    </Section>
  );
}

function syntaxHighlight(json: string) {
  json = json.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return json.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    function (match) {
      let cls = "text-cyanx";
      if (/^"/.test(match)) {
        if (/:$/.test(match)) {
          cls = "text-red-400 font-semibold";
        } else {
          cls = "text-green-400";
        }
      } else if (/true|false/.test(match)) {
        cls = "text-blue-400 font-bold";
      } else if (/null/.test(match)) {
        cls = "text-gray-500 italic";
      }
      return '<span class="' + cls + '">' + match + "</span>";
    }
  );
}

function RawJsonOutput({ result }: { result: ScanResult }) {
  const [open, setOpen] = React.useState(false);
  const jsonStr = React.useMemo(() => (open ? JSON.stringify(result, null, 2) : ""), [open, result]);

  return (
    <section className="section">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted hover:text-ink transition-colors"
      >
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <TerminalSquare size={16} />
        Date JSON brute (pentru export / depanare)
      </button>
      {open && (
        <div
          className="mt-4 bg-[#1e1e1e] p-4 rounded border border-line overflow-auto max-h-[600px] text-xs font-mono whitespace-pre"
          dangerouslySetInnerHTML={{ __html: syntaxHighlight(jsonStr) }}
        />
      )}
    </section>
  );
}

function Results({
  job,
  history,
  onPivot,
  onSelectJob
}: {
  job: ScanJob;
  history: ScanJob[];
  onPivot: (target: string) => void;
  onSelectJob: (id: string) => void;
}) {
  if (!job.result) return null;
  const result = job.result;
  const isIp = result.targetType === "ip";
  const isEmail = result.targetType === "email";
  const isHandle = result.targetType === "handle";
  const isPhone = result.targetType === "phone";

  return (
    <div className="mt-6 space-y-6">
      <ReportActionsBar currentJob={job} history={history} />
      <TargetContextBanner result={result} />
      <CrossScanBanner currentJob={job} history={history} onSelectJob={onSelectJob} />

      {/* 0. Direct Phone / VoIP Technical OSINT */}
      {isPhone && <PhoneOsintCard result={result} onPivot={onPivot} />}

      {/* 0b. Parallel Executive Conclusions: Web Domain | Email (MX) */}
      {!isIp && !isHandle && !isPhone && <WebMxConclusions result={result} onPivot={onPivot} />}

      {/* 1. Primary Identity, Deep IP Profile & 2D Correlation Diagram */}
      {isIp && <IpDeepProfileCard result={result} onPivot={onPivot} />}
      {!isHandle && !isPhone && <IdentityProfileCard result={result} onPivot={onPivot} />}
      <EmailOsintCard result={result} onPivot={onPivot} />
      {!isPhone && <EntityGraph result={result} onPivot={onPivot} />}
      {!isHandle && !isPhone && <ScanSummary result={result} />}

      {/* 2. For Email scans, put Email Infrastructure & Security front and center */}
      {isEmail && <EmailInfrastructureSection result={result} onPivot={onPivot} title="Infrastructură & Securitate Email" />}

      {/* 3. Domain / Web / IP Hosting Dissection, Connections & Deep Subdomains */}
      {!isEmail && !isHandle && !isPhone && <HostingIntelligenceCard result={result} onPivot={onPivot} />}
      {!isIp && !isEmail && !isHandle && !isPhone && <SubdomainExplorer result={result} onPivot={onPivot} />}
      {!isPhone && <IpThreatIntelCard result={result} onPivot={onPivot} />}
      {!isPhone && <WebOsintCard result={result} />}
      {!isPhone && <ReverseIpCard result={result} onPivot={onPivot} />}
      {!isIp && !isEmail && !isHandle && !isPhone && <AttributionSummary result={result} />}
      {!isEmail && !isHandle && !isPhone && <InfrastructureChain result={result} />}
      {!isIp && !isEmail && !isHandle && !isPhone && <OriginCandidates result={result} />}
      {!isIp && !isEmail && !isHandle && !isPhone && <ConclusionDetails result={result} />}

      {/* 4. For Domain scans, show Email service in its own clearly delimited section */}
      {!isIp && !isEmail && !isHandle && !isPhone && (
        <EmailInfrastructureSection result={result} onPivot={onPivot} title="Serviciu Email & Securitate (MX / SPF / DMARC / DKIM)" />
      )}

      {/* 5. Evidence, DNS History (also shown for IP when passive DNS finds domains) & Raw Data */}
      {!isHandle && !isPhone && <EvidenceMatrix result={result} />}
      {!isHandle && !isPhone && <DnsHistory result={result} />}
      {!isHandle && !isPhone && <RawEvidence result={result} onPivot={onPivot} />}
      <RawJsonOutput result={result} />
    </div>
  );
}

function Login({ onLogin }: { onLogin: (password: string) => void }) {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const ok = await api.verifyAuth(password);
      if (ok) {
        onLogin(password);
      } else {
        setError("Parolă incorectă");
      }
    } catch {
      setError("Eroare de rețea");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3 text-cyanx">
          <Shield className="h-10 w-10" />
          <h1 className="text-2xl font-bold tracking-tight text-ink">Domain ASM</h1>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-muted">Parolă de acces</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded border border-line bg-panel2 px-3 py-2 text-ink placeholder-muted focus:border-cyanx focus:outline-none"
              placeholder="Introduceți parola..."
              autoFocus
            />
          </div>
          {error && <div className="text-sm text-redx">{error}</div>}
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded bg-cyanx px-4 py-2 font-medium text-panel transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Se verifică..." : "Autentificare"}
          </button>
        </form>
      </div>
    </div>
  );
}

function App() {
  const [target, setTarget] = React.useState("example.com");
  const [options] = React.useState<Partial<ActiveOptions>>(defaultOptions);
  const [job, setJob] = React.useState<ScanJob | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [history, setHistory] = React.useState<ScanJob[]>([]);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [page, setPage] = React.useState<"dashboard" | "docs">("dashboard");

  const [isAuthenticated, setIsAuthenticated] = React.useState(false);
  const [checkingAuth, setCheckingAuth] = React.useState(true);

  React.useEffect(() => {
    const pass = localStorage.getItem("app_password");
    if (!pass) {
      setCheckingAuth(false);
      return;
    }
    api
      .verifyAuth(pass)
      .then((ok) => {
        if (ok) setIsAuthenticated(true);
        else localStorage.removeItem("app_password");
        setCheckingAuth(false);
      })
      .catch(() => {
        setCheckingAuth(false);
      });
  }, []);

  React.useEffect(() => {
    dbStorage.getScans().then((scans) => {
      scans.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setHistory(scans);
    });
  }, []);

  React.useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;
    const timer = window.setInterval(async () => {
      try {
        const updatedJob = await api.getScan(job.id);
        setJob(updatedJob);
        if (updatedJob.status === "done" || updatedJob.status === "failed") {
          await dbStorage.saveScan(updatedJob);
          setHistory((prev) => {
            const filtered = prev.filter((p) => p.id !== updatedJob.id);
            return [updatedJob, ...filtered];
          });
        }
      } catch {
        setError("Nu s-a putut actualiza starea scanării");
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [job]);

  const start = async (overrideTarget?: string) => {
    const query = (overrideTarget ?? target).trim();
    if (!query || loading) return;
    if (overrideTarget) setTarget(overrideTarget);
    setLoading(true);
    setError(null);
    try {
      const newJob = await api.startScan({ target: query, mode: "active-discovery", options });
      setJob(newJob);
      await dbStorage.saveScan(newJob);
      setHistory((prev) => [newJob, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scanarea a eșuat");
    } finally {
      setLoading(false);
    }
  };

  const handlePivot = (newTarget: string) => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    start(newTarget);
  };

  const handleCopyHistory = async (e: React.MouseEvent, id: string, text: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // fallback
    }
  };

  const handleDeleteHistory = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await dbStorage.deleteScan(id);
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (job?.id === id) setJob(null);
  };

  const handleClearHistory = async () => {
    await dbStorage.clearScans();
    setHistory([]);
    setJob(null);
  };

  const loadFromHistory = async (id: string) => {
    try {
      const cachedJob = await dbStorage.getScan(id);
      if (cachedJob) setJob(cachedJob);
    } catch (err) {
      console.error("Failed to load history", err);
    }
  };

  const lastProgress = job?.progress?.at(-1);

  if (checkingAuth) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Se verifică autentificarea...</div>;
  }
  if (!isAuthenticated) {
    return (
      <Login
        onLogin={(p) => {
          localStorage.setItem("app_password", p);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  if (page === "docs") {
    return (
      <main className="min-h-screen text-ink">
        <Documentation onClose={() => setPage("dashboard")} />
      </main>
    );
  }

  return (
    <main className="min-h-screen text-ink">
      <div className="mx-auto max-w-7xl px-4 py-6 overflow-hidden">
        <header className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyanx/30 bg-cyanx/10">
              <Shield className="h-6 w-6 text-cyanx" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-ink">Domain ASM</h1>
              <p className="text-xs text-muted">Analiză infrastructură, subdomenii, atribuire și istoric DNS / MX</p>
            </div>
          </div>
          <div className="flex items-center gap-3 print:hidden">
            <button className="btn-ghost flex items-center gap-2 text-muted hover:text-ink" onClick={() => setPage("docs")}>
              <BookOpen size={16} />
              Documentație
            </button>
          </div>
        </header>

        <div className="mt-6 flex flex-col gap-6 lg:flex-row">
          {/* Main Config & View Area */}
          <div className="flex-1 space-y-6 min-w-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                start();
              }}
              className="card print:hidden"
            >
              <label className="text-xs uppercase tracking-wide text-muted font-semibold">
                Țintă analiză (domeniu, IP, email, @handle sau telefon / VoIP)
              </label>
              <div className="mt-2 flex flex-col sm:flex-row gap-3">
                <input
                  className="input font-medium flex-1"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      start();
                    }
                  }}
                  placeholder="ex: interportgaz.ro, 1.1.1.1, contact@domeniu.ro, @username, 0374123456 sau sip:user@sip2sip.info"
                />
                <button type="submit" className="btn shrink-0" disabled={loading || !target.trim()}>
                  <Play size={16} />
                  {loading ? "Se inițializează..." : "Pornește scanarea"}
                </button>
              </div>
            </form>

            {error && <div className="mt-4 rounded border border-redx/40 bg-redx/10 px-4 py-3 text-sm text-redx">{error}</div>}

            {job && (
              <section className="card print:hidden">
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="text-xs font-mono text-muted">ID scanare: {job.id}</div>
                    <div className="text-base font-semibold mt-0.5">
                      {formatStage(lastProgress?.stage ?? job.status)}: {lastProgress?.message ?? "În așteptare..."}
                    </div>
                  </div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-cyanx">
                    {formatJobStatus(job.status)}
                  </div>
                </div>
                <div className="mt-4 h-2 rounded bg-panel2">
                  <div className="h-2 rounded bg-cyanx transition-all" style={{ width: `${lastProgress?.percent ?? 0}%` }} />
                </div>
              </section>
            )}

            {job && <Results job={job} history={history} onPivot={handlePivot} onSelectJob={loadFromHistory} />}
          </div>

          {/* Sidebar: History */}
          <div className="w-full lg:w-72 flex-shrink-0 print:hidden">
            <div className="card lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] flex flex-col">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-line pb-2">
                <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted font-semibold">
                  <Clock size={14} /> Istoric scanări
                </div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-400 hover:bg-red-500/20 transition-colors"
                    title="Șterge toate căutările din browser și eliberează memoria"
                  >
                    <Trash2 size={11} /> Ștergere căutări
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {history.length === 0 && (
                  <div className="text-sm text-muted p-4 text-center">Nu există scanări salvate local.</div>
                )}
                {history.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => loadFromHistory(item.id)}
                    className={`w-full text-left p-3 rounded border transition-colors cursor-pointer ${
                      job?.id === item.id ? "border-cyanx bg-cyanx/10" : "border-line bg-panel2 hover:bg-panel3"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="font-semibold text-ink break-all text-sm select-text cursor-text"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.request.target}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleCopyHistory(e, item.id, item.request.target)}
                          className="p-1 rounded text-muted hover:text-cyanx hover:bg-panel transition-colors"
                          title="Copiază criteriul"
                        >
                          {copiedId === item.id ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteHistory(e, item.id)}
                          className="p-1 rounded text-muted hover:text-redx hover:bg-panel transition-colors"
                          title="Șterge din istoric"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-muted flex justify-between mt-1.5">
                      <span>{new Date(item.createdAt).toLocaleDateString("ro-RO")}</span>
                      <span
                        className={
                          item.status === "done"
                            ? "text-greenx"
                            : item.status === "failed"
                              ? "text-redx"
                              : "text-amberx"
                        }
                      >
                        {formatJobStatus(item.status)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
