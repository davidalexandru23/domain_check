import React from "react";
import { Network, Search, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { ScanResult } from "../../shared/types";

type FilterType = "all" | "active" | "direct" | "email" | "admin-dev" | "cname";

export function SubdomainExplorer({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const details = result.subdomainDetails ?? [];
  const [filter, setFilter] = React.useState<FilterType>("all");
  const [query, setQuery] = React.useState("");
  const [showAll, setShowAll] = React.useState(false);

  if (details.length === 0) return null;

  const activeCount = details.filter((d) => d.ips.length > 0).length;
  const directCount = details.filter((d) => d.isDirectOriginCandidate).length;
  const cnameCount = details.filter((d) => Boolean(d.cname)).length;

  const filtered = details.filter((d) => {
    if (filter === "active" && d.ips.length === 0) return false;
    if (filter === "direct" && !d.isDirectOriginCandidate) return false;
    if (filter === "email" && d.category !== "Email") return false;
    if (filter === "admin-dev" && d.category !== "Admin / Panel" && d.category !== "API / Dev") return false;
    if (filter === "cname" && !d.cname) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        d.hostname.toLowerCase().includes(q) ||
        d.ips.some((ip) => ip.includes(q)) ||
        (d.cname ?? "").toLowerCase().includes(q) ||
        (d.provider ?? "").toLowerCase().includes(q) ||
        (d.httpTitle ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const visible = showAll ? filtered : filtered.slice(0, 15);

  const pills: Array<{ id: FilterType; label: string; count?: number }> = [
    { id: "all", label: "Toate", count: details.length },
    { id: "active", label: "Active (IP)", count: activeCount },
    { id: "direct", label: "Non-CDN / Direct", count: directCount },
    { id: "email", label: "Email" },
    { id: "admin-dev", label: "Admin / API / Dev" },
    { id: "cname", label: "CNAME", count: cnameCount }
  ];

  return (
    <section className="section">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Network size={18} className="text-cyanx" />
          <h2>Subdomenii Descoperite ({result.subdomains.length} total • {details.length} analizate)</h2>
        </div>

        <div className="flex flex-wrap gap-2 text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded bg-panel2 border border-line text-ink">
            Active: <strong className="text-cyanx">{activeCount}</strong>
          </span>
          {directCount > 0 && (
            <span className="px-2.5 py-1 rounded bg-green-500/10 border border-green-500/30 text-green-400">
              Non-CDN / Direct: <strong>{directCount}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {pills.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                filter === p.id
                  ? "bg-cyanx/15 border-cyanx text-cyanx"
                  : "bg-panel2 border-line text-muted hover:text-ink"
              }`}
            >
              {p.label}
              {p.count !== undefined ? ` (${p.count})` : ""}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrează subdomeniu, IP, CNAME..."
            className="input pl-8 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-panel2 text-[11px] uppercase tracking-wider text-muted border-b border-line">
            <tr>
              <th className="px-3 py-2.5">Subdomeniu</th>
              <th className="px-3 py-2.5">Categorie</th>
              <th className="px-3 py-2.5">IP / CNAME</th>
              <th className="px-3 py-2.5">Furnizor / Stare</th>
              <th className="px-3 py-2.5">HTTP / Titlu</th>
              <th className="px-3 py-2.5">Surse</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/60">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted italic">
                  Niciun subdomeniu nu corespunde filtrului curent.
                </td>
              </tr>
            ) : (
              visible.map((s) => (
                <tr key={s.hostname} className="hover:bg-panel2/60 transition-colors">
                  <td className="px-3 py-2.5 align-top">
                    <button
                      type="button"
                      onClick={() => onPivot(s.hostname)}
                      className="font-mono font-semibold text-cyanx hover:underline text-left wrap-anywhere"
                      title="Click pentru scanare dedicată pe acest subdomeniu"
                    >
                      {s.hostname}
                    </button>
                    {s.danglingCname && (
                      <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[10px]">
                        <ShieldAlert size={11} /> Posibil Dangling CNAME
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-top whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded bg-panel2 border border-line text-ink/90 text-[11px]">
                      {s.category}
                    </span>
                  </td>

                  <td className="px-3 py-2.5 align-top font-mono">
                    {s.ips.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {s.ips.slice(0, 3).map((ip) => (
                          <button
                            key={ip}
                            type="button"
                            onClick={() => onPivot(ip)}
                            className="text-ink hover:text-cyanx hover:underline"
                            title="Click pentru analiză directă pe IP"
                          >
                            {ip}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted/60">nerezolvat</span>
                    )}
                    {s.cname && (
                      <div className="text-[11px] text-amber-300/90 mt-0.5 wrap-anywhere">
                        → {s.cname}
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-top">
                    <div className="flex flex-wrap items-center gap-1">
                      {s.isDirectOriginCandidate ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-green-500/15 border border-green-500/30 text-green-400 text-[10px] font-semibold">
                          <CheckCircle2 size={10} /> Non-CDN / Direct
                        </span>
                      ) : s.isCdn ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px]">
                          CDN
                        </span>
                      ) : null}
                      {s.provider && <span className="text-ink/90 wrap-anywhere">{s.provider}</span>}
                      {s.asn && <span className="font-mono text-muted">{s.asn}</span>}
                    </div>
                  </td>

                  <td className="px-3 py-2.5 align-top max-w-[220px]">
                    {s.httpStatus ? (
                      <div>
                        <span
                          className={`inline-block font-mono px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1.5 ${
                            s.httpStatus < 300
                              ? "bg-green-500/15 text-green-400"
                              : s.httpStatus < 400
                                ? "bg-cyanx/15 text-cyanx"
                                : "bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {s.httpStatus}
                        </span>
                        {s.httpTitle && <span className="text-ink/85 wrap-anywhere">{s.httpTitle}</span>}
                        {!s.httpTitle && s.httpServer && <span className="text-muted">{s.httpServer}</span>}
                      </div>
                    ) : (
                      <span className="text-muted/60">-</span>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-top text-muted whitespace-nowrap">
                    {s.sources.join(", ")}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 15 && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="btn-ghost text-xs border border-line bg-panel2 px-3 py-1.5 text-cyanx hover:border-cyanx/50"
          >
            {showAll ? "Afișează mai puține" : `Afișează toate cele ${filtered.length} subdomenii filtrate`}
          </button>
        </div>
      )}
    </section>
  );
}
