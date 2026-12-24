import React from "react";
import { Share2 } from "lucide-react";
import type { ScanResult } from "../../shared/types";

type GraphNode = {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  color: string;
  pivotTarget?: string;
};

type GraphEdge = {
  from: string;
  to: string;
  label?: string;
};

export function EntityGraph({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  const targetLabel = result.originalTarget || result.domain.domain;
  nodes.push({
    id: "root",
    label: targetLabel.length > 26 ? targetLabel.slice(0, 24) + "…" : targetLabel,
    sublabel: result.targetType?.toUpperCase() || "DOMENIU",
    x: 420,
    y: 170,
    color: "#22d3ee"
  });

  // 1. Entity / Client (top-left)
  const ent = result.identityProfile?.probableEntity;
  if (ent?.name) {
    nodes.push({
      id: "entity",
      label: ent.name.length > 24 ? ent.name.slice(0, 22) + "…" : ent.name,
      sublabel: ent.taxId ? `CUI: ${ent.taxId}` : "Entitate / Client",
      x: 140,
      y: 65,
      color: "#34d399"
    });
    edges.push({ from: "root", to: "entity", label: "deținut de" });
  }

  if (ent?.contactEmail && ent.contactEmail !== targetLabel) {
    nodes.push({
      id: "contact-email",
      label: ent.contactEmail.length > 24 ? ent.contactEmail.slice(0, 22) + "…" : ent.contactEmail,
      sublabel: "Email contact (click pentru analiză)",
      x: 140,
      y: 170,
      color: "#a78bfa",
      pivotTarget: ent.contactEmail
    });
    edges.push({ from: "root", to: "contact-email", label: "contact" });
  }

  // 2. CDN / Edge (top-right)
  const loc = result.identityProfile?.location;
  const host = result.identityProfile?.hosting;
  let webSourceId = "root";

  if (loc?.edgeProvider) {
    nodes.push({
      id: "cdn",
      label: loc.edgeProvider,
      sublabel: loc.edgeLocation || "Edge CDN (Anycast)",
      x: 690,
      y: 65,
      color: "#f59e0b"
    });
    edges.push({ from: "root", to: "cdn", label: "CDN / WAF" });
    webSourceId = "cdn";
  }

  // 3. Origin / Primary IP (right)
  const originIp = host?.originIp || result.topOriginCandidate?.ip || result.ips[0]?.ip;
  if (originIp && originIp !== targetLabel) {
    nodes.push({
      id: "ip",
      label: originIp,
      sublabel: host?.serverType || "IP Server (click pentru analiză)",
      x: 715,
      y: 175,
      color: "#38bdf8",
      pivotTarget: originIp
    });
    edges.push({ from: webSourceId, to: "ip", label: loc?.edgeProvider ? "edge / origin" : "rezolvă IP" });
  }

  // 4. Hosting / ASN (bottom-right) — avoid duplicating CDN node when hosting.provider === edgeProvider
  const hostingIsSameAsCdn = Boolean(
    host?.provider &&
      loc?.edgeProvider &&
      host.provider.toLowerCase().includes(loc.edgeProvider.toLowerCase())
  );
  if (host?.provider && !hostingIsSameAsCdn) {
    nodes.push({
      id: "hosting",
      label: host.provider.length > 24 ? host.provider.slice(0, 22) + "…" : host.provider,
      sublabel: loc?.physicalLocation || "Furnizor Hosting / ASN",
      x: 715,
      y: 285,
      color: "#2dd4bf"
    });
    edges.push({ from: originIp && originIp !== targetLabel ? "ip" : "root", to: "hosting", label: "găzduit de" });
  }

  // 5. Email / MX (bottom-left)
  const firstMx = result.dns.mx?.[0]?.exchange;
  if (firstMx) {
    nodes.push({
      id: "mx",
      label: firstMx.length > 26 ? firstMx.slice(0, 24) + "…" : firstMx,
      sublabel: result.identityProfile?.stack.mailProvider || "Server MX (click pentru analiză)",
      x: 150,
      y: 285,
      color: "#c084fc",
      pivotTarget: firstMx
    });
    edges.push({ from: "root", to: "mx", label: `MX (${result.dns.mx.length})` });
  }

  // 6. Handle Profiles (if handle or email scan)
  const profiles = result.emailOsint?.handleProfiles ?? [];
  profiles.slice(0, 4).forEach((p, idx) => {
    const id = `handle-${idx}`;
    const anglePositions = [
      { x: 150, y: 65 },
      { x: 690, y: 65 },
      { x: 150, y: 285 },
      { x: 690, y: 285 }
    ];
    const pos = anglePositions[idx];
    if (!nodes.some((n) => Math.abs(n.x - pos.x) < 40 && Math.abs(n.y - pos.y) < 40)) {
      nodes.push({
        id,
        label: `${p.platform}`,
        sublabel: `@${p.username}`,
        x: pos.x,
        y: pos.y,
        color: "#60a5fa"
      });
      edges.push({ from: "root", to: id, label: "profil" });
    }
  });

  if (nodes.length <= 1) return null;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <section className="section">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Share2 size={18} className="text-cyanx" />
          <h2>Graf Interactiv de Relații</h2>
        </div>
        <span className="text-xs text-muted">Click pe nodurile marcate pentru analiză directă</span>
      </div>
      <div className="rounded border border-line bg-panel2/80 p-2 overflow-x-auto">
        <svg viewBox="0 0 840 350" className="w-full min-w-[640px] h-[300px]">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
            </marker>
          </defs>

          {edges.map((edge, i) => {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) return null;
            const mx = (from.x + to.x) / 2;
            const my = (from.y + to.y) / 2;
            const isHorizontal = Math.abs(from.y - to.y) < 25;
            return (
              <g key={i}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="#334155"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  markerEnd="url(#arrow)"
                />
                {edge.label && (
                  <g transform={`translate(${mx}, ${isHorizontal ? my - 10 : my})`}>
                    <rect x={-38} y={-9} width={76} height={15} rx={4} fill="#0f172a" fillOpacity="0.9" />
                    <text x={0} y={2} textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {nodes.map((n) => {
            const clickable = Boolean(n.pivotTarget);
            return (
              <g
                key={n.id}
                transform={`translate(${n.x}, ${n.y})`}
                onClick={() => n.pivotTarget && onPivot(n.pivotTarget)}
                className={clickable ? "cursor-pointer group" : ""}
              >
                <rect
                  x={-110}
                  y={-28}
                  width={220}
                  height={56}
                  rx={8}
                  fill="#0f172a"
                  stroke={n.color}
                  strokeWidth={n.id === "root" ? 2.2 : 1.3}
                />
                <text x={0} y={-4} textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="600" fontFamily="monospace">
                  {n.label}
                </text>
                {n.sublabel && (
                  <text x={0} y={14} textAnchor="middle" fill="#94a3b8" fontSize="10">
                    {n.sublabel.length > 34 ? n.sublabel.slice(0, 32) + "…" : n.sublabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
