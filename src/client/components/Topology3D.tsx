import React from "react";
import { Box, Pause, Play, RotateCcw, ZoomIn, ZoomOut, Share2 } from "lucide-react";
import type { ScanResult } from "../../shared/types";
import { EntityGraph } from "./EntityGraph";

type Node3D = {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  color: string;
  category: string;
  pivotTarget?: string;
};

type Edge3D = {
  from: string;
  to: string;
  color: string;
};

type ProjectedNode = Node3D & {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
};

function buildTopologyData(result: ScanResult): { nodes: Node3D[]; edges: Edge3D[] } {
  const nodes: Node3D[] = [];
  const edges: Edge3D[] = [];

  const rootLabel = result.originalTarget || result.domain.domain;
  nodes.push({
    id: "root",
    label: rootLabel,
    sublabel: (result.targetType || "domain").toUpperCase(),
    x: 0,
    y: 0,
    z: 0,
    radius: 15,
    color: "#38bdf8",
    category: "Țintă principală"
  });

  const loc = result.identityProfile?.location;
  const host = result.identityProfile?.hosting;
  const ent = result.identityProfile?.probableEntity;

  // Edge / CDN layer (upper right front)
  let webParent = "root";
  if (loc?.edgeProvider) {
    nodes.push({
      id: "cdn",
      label: loc.edgeProvider,
      sublabel: loc.edgeLocation || "Anycast Edge",
      x: 135,
      y: -75,
      z: 55,
      radius: 11,
      color: "#f59e0b",
      category: "CDN / WAF Edge"
    });
    edges.push({ from: "root", to: "cdn", color: "rgba(245, 158, 11, 0.55)" });
    webParent = "cdn";
  }

  // Primary / Origin IP
  const originIp = host?.originIp || result.topOriginCandidate?.ip || result.ips[0]?.ip;
  if (originIp && originIp !== rootLabel) {
    nodes.push({
      id: "ip",
      label: originIp,
      sublabel: host?.serverType || "Server IP",
      x: 175,
      y: 20,
      z: -35,
      radius: 11,
      color: "#0ea5e9",
      category: "Server Origin / IP",
      pivotTarget: originIp
    });
    edges.push({ from: webParent, to: "ip", color: "rgba(56, 189, 248, 0.55)" });
  }

  // Hosting / ASN
  const sameAsCdn = Boolean(host?.provider && loc?.edgeProvider && host.provider.toLowerCase().includes(loc.edgeProvider.toLowerCase()));
  if (host?.provider && !sameAsCdn) {
    nodes.push({
      id: "hosting",
      label: host.provider,
      sublabel: loc?.physicalLocation || "Hosting / ASN",
      x: 145,
      y: 110,
      z: -80,
      radius: 10,
      color: "#10b981",
      category: "Furnizor Hosting"
    });
    edges.push({ from: originIp && originIp !== rootLabel ? "ip" : "root", to: "hosting", color: "rgba(16, 185, 129, 0.5)" });
  }

  // Entity / Client (upper left)
  if (ent?.name) {
    nodes.push({
      id: "entity",
      label: ent.name,
      sublabel: ent.taxId ? `CUI: ${ent.taxId}` : "Entitate / Client",
      x: -155,
      y: -85,
      z: 45,
      radius: 11,
      color: "#34d399",
      category: "Client / Entitate"
    });
    edges.push({ from: "root", to: "entity", color: "rgba(52, 211, 153, 0.5)" });
  }

  // Email / MX plane (lower left)
  const firstMx = result.dns.mx?.[0]?.exchange;
  if (firstMx) {
    nodes.push({
      id: "mx",
      label: firstMx,
      sublabel: result.identityProfile?.stack.mailProvider || `MX (${result.dns.mx.length})`,
      x: -155,
      y: 95,
      z: -45,
      radius: 10,
      color: "#a78bfa",
      category: "Server Email (MX)",
      pivotTarget: firstMx
    });
    edges.push({ from: "root", to: "mx", color: "rgba(167, 139, 250, 0.55)" });
  }

  // Subdomain satellites (up to 10 most relevant active subdomains on orbital ring)
  const subs = (result.subdomainDetails ?? []).filter((s) => s.ips.length > 0 || s.cname).slice(0, 10);
  subs.forEach((sub, idx) => {
    const angle = (idx / Math.max(1, subs.length)) * Math.PI * 2 + 0.4;
    const orbitR = 165;
    const x = Math.cos(angle) * orbitR;
    const z = Math.sin(angle) * orbitR;
    const y = (idx % 2 === 0 ? -1 : 1) * (35 + (idx % 3) * 18);
    const id = `sub-${idx}`;
    nodes.push({
      id,
      label: sub.hostname,
      sublabel: sub.isDirectOriginCandidate
        ? `Direct Non-CDN • ${sub.ips[0] ?? ""}`
        : sub.ips[0] || sub.cname || sub.category,
      x,
      y,
      z,
      radius: sub.isDirectOriginCandidate ? 8.5 : 6.5,
      color: sub.isDirectOriginCandidate ? "#10b981" : "#64748b",
      category: sub.isDirectOriginCandidate ? "Subdomeniu Non-CDN (Direct)" : `Subdomeniu (${sub.category})`,
      pivotTarget: sub.hostname
    });
    edges.push({
      from: "root",
      to: id,
      color: sub.isDirectOriginCandidate ? "rgba(16, 185, 129, 0.45)" : "rgba(100, 116, 139, 0.28)"
    });
  });

  // Handle profiles (for @handle or email scans)
  const profiles = result.emailOsint?.handleProfiles ?? [];
  profiles.slice(0, 8).forEach((p, idx) => {
    const angle = (idx / Math.max(1, profiles.length)) * Math.PI * 2;
    const orbitR = 155;
    const id = `prof-${idx}`;
    nodes.push({
      id,
      label: p.platform,
      sublabel: `@${p.username}`,
      x: Math.cos(angle) * orbitR,
      y: Math.sin(angle * 2) * 55,
      z: Math.sin(angle) * orbitR,
      radius: 9,
      color: "#60a5fa",
      category: "Profil Public"
    });
    edges.push({ from: "root", to: id, color: "rgba(96, 165, 250, 0.45)" });
  });

  return { nodes, edges };
}

export function Topology3D({ result, onPivot }: { result: ScanResult; onPivot: (target: string) => void }) {
  const [mode, setMode] = React.useState<"3d" | "2d">("3d");
  const [autoRotate, setAutoRotate] = React.useState(true);
  const [hovered, setHovered] = React.useState<ProjectedNode | null>(null);

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const rotRef = React.useRef({ x: 0.28, y: -0.35 });
  const zoomRef = React.useRef(1.0);
  const dragRef = React.useRef<{ active: boolean; lastX: number; lastY: number; moved: boolean }>({
    active: false,
    lastX: 0,
    lastY: 0,
    moved: false
  });
  const projectedRef = React.useRef<ProjectedNode[]>([]);

  const { nodes, edges } = React.useMemo(() => buildTopologyData(result), [result]);

  React.useEffect(() => {
    if (mode !== "3d" || nodes.length <= 1) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const W = rect.width;
      const H = rect.height;
      ctx.clearRect(0, 0, W, H);

      if (autoRotate && !dragRef.current.active) {
        rotRef.current.y += 0.0032;
      }

      const cosY = Math.cos(rotRef.current.y);
      const sinY = Math.sin(rotRef.current.y);
      const cosX = Math.cos(rotRef.current.x);
      const sinX = Math.sin(rotRef.current.x);
      const fov = 560 * zoomRef.current;
      const camZ = 470;

      const project = (x: number, y: number, z: number) => {
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const scale = fov / Math.max(120, camZ + z2);
        return { sx: W / 2 + x1 * scale, sy: H / 2 + y2 * scale, depth: z2, scale };
      };

      // Draw subtle tactical equatorial rings
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = 1;
      for (const r of [110, 175]) {
        ctx.beginPath();
        for (let i = 0; i <= 64; i++) {
          const a = (i / 64) * Math.PI * 2;
          const p = project(Math.cos(a) * r, 0, Math.sin(a) * r);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Project all nodes
      const projected: ProjectedNode[] = nodes.map((n) => ({
        ...n,
        ...project(n.x, n.y, n.z)
      }));
      const pMap = new Map(projected.map((p) => [p.id, p]));

      // Draw edges
      for (const e of edges) {
        const a = pMap.get(e.from);
        const b = pMap.get(e.to);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Depth-sort nodes back-to-front
      projected.sort((a, b) => b.depth - a.depth);
      projectedRef.current = projected;

      // Draw nodes & crisp labels
      for (const p of projected) {
        const alpha = Math.max(0.32, Math.min(1, 1 - (p.depth + 220) / 760));
        const r = Math.max(4, p.radius * p.scale);

        // Subtle outer glow
        const grad = ctx.createRadialGradient(p.sx, p.sy, r * 0.2, p.sx, p.sy, r * 2.4);
        grad.addColorStop(0, `${p.color}55`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Core sphere
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fill();

        // Crisp border ring for pivotable nodes
        ctx.strokeStyle = p.pivotTarget ? "#f8fafc" : "rgba(248, 250, 252, 0.35)";
        ctx.lineWidth = p.id === "root" ? 2 : 1;
        ctx.stroke();

        // Label
        const shortLabel = p.label.length > 26 ? p.label.slice(0, 24) + "…" : p.label;
        ctx.font = `${p.id === "root" ? "600 12px" : "500 10.5px"} ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = "center";
        const tw = ctx.measureText(shortLabel).width;
        ctx.fillStyle = "rgba(7, 11, 18, 0.82)";
        ctx.fillRect(p.sx - tw / 2 - 5, p.sy + r + 5, tw + 10, 16);
        ctx.fillStyle = p.id === "root" ? "#f8fafc" : "#cbd5e1";
        ctx.fillText(shortLabel, p.sx, p.sy + r + 16);
        ctx.globalAlpha = 1;
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, nodes, edges, autoRotate]);

  if (nodes.length <= 1) return null;

  if (mode === "2d") {
    return (
      <div className="space-y-2">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setMode("3d")}
            className="btn-ghost text-xs flex items-center gap-1.5 border border-line bg-panel2 px-2.5 py-1 text-cyanx hover:border-cyanx/60"
          >
            <Box size={13} /> Comută la Topologie 3D
          </button>
        </div>
        <EntityGraph result={result} onPivot={onPivot} />
      </div>
    );
  }

  const findNodeAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    // Iterate front-to-back
    const list = projectedRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const hitR = Math.max(14, p.radius * p.scale + 6);
      const dx = mx - p.sx;
      const dy = my - p.sy;
      if (dx * dx + dy * dy <= hitR * hitR) return p;
    }
    return null;
  };

  return (
    <section className="section">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-lg font-semibold text-ink">
          <Box size={18} className="text-cyanx" />
          <h2>Topologie Infrastructură 3D</h2>
          <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-cyanx/10 border border-cyanx/25 text-[11px] font-mono text-cyanx">
            INTERACTIV • {nodes.length} NODURI
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className="btn-ghost border border-line bg-panel2 px-2 py-1 text-muted hover:text-ink flex items-center gap-1"
            title="Pornește / oprește rotația automată"
          >
            {autoRotate ? <Pause size={12} /> : <Play size={12} />}
            <span className="hidden sm:inline">{autoRotate ? "Pauză" : "Orbit"}</span>
          </button>
          <button
            type="button"
            onClick={() => { zoomRef.current = Math.min(1.8, zoomRef.current + 0.15); }}
            className="btn-ghost border border-line bg-panel2 p-1.5 text-muted hover:text-ink"
            title="Zoom In"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => { zoomRef.current = Math.max(0.55, zoomRef.current - 0.15); }}
            className="btn-ghost border border-line bg-panel2 p-1.5 text-muted hover:text-ink"
            title="Zoom Out"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              rotRef.current = { x: 0.28, y: -0.35 };
              zoomRef.current = 1.0;
            }}
            className="btn-ghost border border-line bg-panel2 p-1.5 text-muted hover:text-ink"
            title="Resetează camera"
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            onClick={() => setMode("2d")}
            className="btn-ghost border border-line bg-panel2 px-2 py-1 text-muted hover:text-ink flex items-center gap-1"
          >
            <Share2 size={12} /> 2D
          </button>
        </div>
      </div>

      <div className="relative rounded-lg border border-line bg-[#080d17] overflow-hidden select-none">
        <canvas
          ref={canvasRef}
          className={`w-full h-[340px] sm:h-[380px] block ${hovered?.pivotTarget ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
          onMouseDown={(e) => {
            dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false };
          }}
          onMouseMove={(e) => {
            if (dragRef.current.active) {
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragRef.current.moved = true;
              rotRef.current.y += dx * 0.007;
              rotRef.current.x = Math.max(-1.2, Math.min(1.2, rotRef.current.x + dy * 0.007));
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
            } else {
              setHovered(findNodeAt(e.clientX, e.clientY));
            }
          }}
          onMouseUp={(e) => {
            const wasMoved = dragRef.current.moved;
            dragRef.current.active = false;
            if (!wasMoved) {
              const hit = findNodeAt(e.clientX, e.clientY);
              if (hit?.pivotTarget) onPivot(hit.pivotTarget);
            }
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setHovered(null);
          }}
          onWheel={(e) => {
            e.preventDefault();
            zoomRef.current = Math.max(0.55, Math.min(1.8, zoomRef.current - e.deltaY * 0.0008));
          }}
        />

        {/* Legend bottom-left */}
        <div className="pointer-events-none absolute bottom-2.5 left-3 flex flex-wrap gap-3 text-[11px] text-muted bg-[#070b12]/80 px-2.5 py-1 rounded border border-line/70">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#38bdf8]" /> Țintă / IP</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f59e0b]" /> CDN</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#10b981]" /> Direct / Hosting</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#a78bfa]" /> Email MX</span>
          <span className="hidden md:inline text-muted/70">• Drag: rotație 3D • Scroll: zoom • Click nod: pivot</span>
        </div>

        {/* Hover tooltip */}
        {hovered && (
          <div className="pointer-events-none absolute top-3 right-3 max-w-xs rounded border border-cyanx/40 bg-[#0b1120]/95 px-3 py-2 text-xs shadow-lg">
            <div className="text-[10px] uppercase tracking-wider text-cyanx font-semibold">{hovered.category}</div>
            <div className="font-mono font-semibold text-ink break-all mt-0.5">{hovered.label}</div>
            <div className="text-muted mt-0.5">{hovered.sublabel}</div>
            {hovered.pivotTarget && (
              <div className="text-[10px] text-green-400 mt-1">Click pentru analiză dedicată →</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
