// Layout "map" : carte stylisee dessinee en SVG (formes calculees, aucune image generee).
// La camera survole la carte de scene en scene ; le joueur laisse une trace pointillee ;
// les points d'interet apparaissent debout (billboards) avec icone, etiquette et bulle.
import React, { useMemo } from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Brand, MapPoi, MapShot, MapWorld, Pt, Scene } from "./types";
import { pop } from "./anim";
import { UI_FONT } from "./fonts";

const SCREEN_X = 540;
const SCREEN_Y = 1180; // la cible de la camera est cadree sous la carte image (zone libre de l'ecran)
export const MOVE = 1.0; // duree d'un mouvement de camera (s)
export const WALK = 1.3; // duree d'un deplacement du joueur (s)

const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const ease = Easing.inOut(Easing.cubic);
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const inPoly = (p: Pt, poly: Pt[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
export const d = (pts: Pt[], close = false) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ") + (close ? "Z" : "");

export type Shot = MapShot & { t: number; pos: Pt };

// Plans de camera : un par scene qui en declare un, dans l'ordre du temps
export const useShots = (world: MapWorld, scenes: Scene[]) =>
  useMemo(() => {
    const byId = new Map(world.pois.map((p) => [p.id, [p.x, p.y] as Pt]));
    return scenes.filter((s) => s.map).map((s) => {
      const m = s.map!;
      const pos = typeof m.at === "string" ? byId.get(m.at) ?? [world.w / 2, world.h / 2] : m.at;
      return { ...m, t: s.start, pos } as Shot;
    });
  }, [world, scenes]);

// --- Decor statique (memoise : identique a chaque image) ---------------------------------
const Terrain: React.FC<{ world: MapWorld }> = ({ world }) => {
  const els = useMemo(() => {
    const r = rng(world.seed ?? 7);
    const patches = Array.from({ length: 70 }, () => ({ x: r() * world.w, y: r() * world.h, rad: 120 + r() * 320, o: 0.12 + r() * 0.16 }));
    const trees: { x: number; y: number; s: number; tone: number }[] = [];
    const want = world.trees ?? 500;
    const blocked = (p: Pt) =>
      world.roads.some((rd) => rd.pts.some((a, i) => i > 0 && segDist(p, rd.pts[i - 1], a) < (rd.width ?? 26) + 30)) ||
      (world.water ?? []).some((w) => inPoly(p, w)) ||
      (world.fields ?? []).some((f) => inPoly(p, f.pts)) ||
      (world.buildings ?? []).some((b) => p[0] > b.x - 40 && p[0] < b.x + b.w + 40 && p[1] > b.y - 40 && p[1] < b.y + b.h + 40) ||
      world.pois.some((q) => Math.hypot(q.x - p[0], q.y - p[1]) < 110);
    for (let k = 0; k < want * 4 && trees.length < want; k++) {
      // bosquets : on tire un centre puis des arbres autour
      const cx = r() * world.w, cy = r() * world.h;
      const n = 3 + Math.floor(r() * 7);
      for (let j = 0; j < n && trees.length < want; j++) {
        const p: Pt = [cx + (r() - 0.5) * 220, cy + (r() - 0.5) * 220];
        if (!blocked(p)) trees.push({ x: p[0], y: p[1], s: 22 + r() * 20, tone: r() });
      }
    }
    return { patches, trees: trees.sort((a, b) => a.y - b.y) };
  }, [world]);
  return (
    <svg width={world.w} height={world.h} style={{ position: "absolute", left: 0, top: 0 }}>
      <defs>
        <pattern id="rows" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="26" height="26" fill="transparent" />
          <rect width="11" height="26" fill="rgba(0,0,0,0.07)" />
        </pattern>
      </defs>
      <rect width={world.w} height={world.h} fill="#78c06e" />
      {els.patches.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.rad} fill="#97d885" opacity={p.o} />)}
      {(world.fields ?? []).map((f, i) => (
        <g key={i}>
          <path d={d(f.pts, true)} fill={f.color ?? "#e8d27f"} stroke="#c9b363" strokeWidth={6} />
          <path d={d(f.pts, true)} fill="url(#rows)" />
        </g>
      ))}
      {(world.water ?? []).map((w, i) => (
        <g key={i}>
          <path d={d(w, true)} fill="#cdeef2" transform="translate(0,0)" stroke="#cdeef2" strokeWidth={34} strokeLinejoin="round" />
          <path d={d(w, true)} fill="#3db5d6" stroke="#5fcbe6" strokeWidth={10} strokeLinejoin="round" />
        </g>
      ))}
      {world.roads.map((rd, i) => <path key={"e" + i} d={d(rd.pts)} fill="none" stroke="#b9ad8f" strokeWidth={(rd.width ?? 26) + 12} strokeLinecap="round" strokeLinejoin="round" />)}
      {world.roads.map((rd, i) => <path key={"r" + i} d={d(rd.pts)} fill="none" stroke={rd.main ? "#f6efdc" : "#efe6cf"} strokeWidth={rd.width ?? 26} strokeLinecap="round" strokeLinejoin="round" />)}
      {world.roads.filter((rd) => rd.main).map((rd, i) => <path key={"m" + i} d={d(rd.pts)} fill="none" stroke="#f2c14e" strokeWidth={4} strokeDasharray="30 26" strokeLinecap="round" />)}
      {(world.fences ?? []).map((f, i) => (
        <g key={i}>
          <path d={d(f, true)} fill="rgba(70,60,50,0.10)" stroke="#5b5246" strokeWidth={7} strokeDasharray="4 12" strokeLinecap="round" />
          <path d={d(f, true)} fill="none" stroke="#e85d5d" strokeWidth={3} opacity={0.8} />
        </g>
      ))}
      {(world.buildings ?? []).map((b, i) => (
        <g key={i}>
          <rect x={b.x + 12} y={b.y + 16} width={b.w} height={b.h} rx={6} fill="rgba(20,30,20,0.28)" />
          <rect x={b.x} y={b.y + 10} width={b.w} height={b.h} rx={6} fill="#8a5a44" />
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={6} fill={b.roof ?? "#d9704f"} />
          <line x1={b.x + 6} x2={b.x + b.w - 6} y1={b.y + b.h / 2} y2={b.y + b.h / 2} stroke="rgba(0,0,0,0.18)" strokeWidth={4} />
        </g>
      ))}
      {els.trees.map((t, i) => (
        <g key={i}>
          <ellipse cx={t.x + t.s * 0.35} cy={t.y + t.s * 0.55} rx={t.s} ry={t.s * 0.7} fill="rgba(20,40,20,0.28)" />
          <circle cx={t.x} cy={t.y} r={t.s} fill={t.tone > 0.5 ? "#2f8a4e" : "#3a9a55"} />
          <circle cx={t.x - t.s * 0.3} cy={t.y - t.s * 0.35} r={t.s * 0.45} fill="#5cc06d" opacity={0.75} />
        </g>
      ))}
    </svg>
  );
};

// Tour radio vue de dessus : treillis rouge/blanc + longue ombre
const TowerTop: React.FC<{ p: MapPoi }> = ({ p }) => (
  <svg width={1} height={1} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
    <polygon points={`${p.x - 30},${p.y - 30} ${p.x + 30},${p.y - 30} ${p.x + 330},${p.y + 260} ${p.x + 290},${p.y + 300}`} fill="rgba(20,30,20,0.22)" />
    {[0, 1, 2, 3].map((k) => <rect key={k} x={p.x - 34 + k * 4} y={p.y - 34 + k * 4} width={68 - k * 8} height={68 - k * 8} fill="none" stroke={k % 2 ? "#ffffff" : "#e2453c"} strokeWidth={6} />)}
    <line x1={p.x - 34} y1={p.y - 34} x2={p.x + 34} y2={p.y + 34} stroke="#e2453c" strokeWidth={4} />
    <line x1={p.x + 34} y1={p.y - 34} x2={p.x - 34} y2={p.y + 34} stroke="#e2453c" strokeWidth={4} />
  </svg>
);

// --- Elements debout (toujours face camera, taille constante a l'ecran) ------------------
const Billboard: React.FC<{ x: number; y: number; tilt: number; zoom: number; children: React.ReactNode; z?: number }> = ({ x, y, tilt, zoom, children, z = 0 }) => (
  <div style={{ position: "absolute", left: x, top: y, width: 0, height: 0, zIndex: z }}>
    <div style={{ position: "absolute", left: 0, bottom: 0, transformOrigin: "50% 100%", transform: `translateX(-50%) rotateX(${-tilt}deg) scale(${1 / zoom})` }}>{children}</div>
  </div>
);

export const PoiMarker: React.FC<{ brand: Brand; poi: MapPoi; p: number; dim: boolean }> = ({ brand, poi, p, dim }) => {
  const s = (0.4 + 0.6 * p) * 1.35;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", opacity: Math.min(1, p * 1.6) * (dim ? 0.8 : 1), transform: `scale(${s})`, transformOrigin: "50% 100%" }}>
      {poi.bubble && (
        <div style={{ marginBottom: 10, padding: "10px 22px", borderRadius: 22, background: "#16121f", border: `4px solid ${brand.colors.primary}`, color: "#fff", fontFamily: UI_FONT, fontWeight: 900, fontSize: 40, whiteSpace: "nowrap", boxShadow: "0 8px 20px rgba(0,0,0,0.4)" }}>{poi.bubble}</div>
      )}
      <div style={{ width: 96, height: 96, borderRadius: "50% 50% 50% 0", transform: "rotate(-45deg)", background: `linear-gradient(135deg, ${brand.colors.secondary}, ${brand.colors.primary})`, border: "6px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 10px 18px rgba(0,0,0,0.35)" }}>
        <span style={{ transform: "rotate(45deg)", fontSize: 50, lineHeight: 1 }}>{poi.icon ?? "📍"}</span>
      </div>
      {poi.label && (
        <div style={{ marginTop: 12, padding: "6px 18px", borderRadius: 14, background: "rgba(14,11,20,0.85)", color: "#fff", fontFamily: UI_FONT, fontWeight: 800, fontSize: 30, whiteSpace: "nowrap" }}>{poi.label}</div>
      )}
    </div>
  );
};

export const Player: React.FC<{ brand: Brand; frame: number }> = ({ brand, frame }) => {
  const ring = (frame % 30) / 30;
  return (
    <div style={{ position: "relative", width: 60, height: 60 }}>
      <div style={{ position: "absolute", inset: -40 * ring, borderRadius: "50%", border: `5px solid ${brand.colors.primary}`, opacity: 1 - ring }} />
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "#fff", boxShadow: `0 0 18px ${brand.colors.primary}` }} />
      <div style={{ position: "absolute", inset: 12, borderRadius: "50%", background: brand.colors.primary }} />
    </div>
  );
};

export const Boom: React.FC<{ lf: number; fps: number }> = ({ lf, fps }) => {
  const p = Math.min(1, lf / (0.7 * fps));
  return (
    <div style={{ position: "relative", width: 10, height: 10 }}>
      {[0, 0.15].map((dl, i) => {
        const q = Math.max(0, Math.min(1, p - dl) / (1 - dl));
        return <div key={i} style={{ position: "absolute", left: -150 * q, top: -150 * q, width: 300 * q + 10, height: 300 * q + 10, borderRadius: "50%", border: `${10 * (1 - q) + 2}px solid #ffd34d`, opacity: 1 - q }} />;
      })}
      <div style={{ position: "absolute", left: -60, top: -110, fontSize: 120, transform: `scale(${interpolate(p, [0, 0.3, 1], [0.2, 1.2, 1])})`, opacity: interpolate(p, [0.7, 1], [1, 0]) }}>💥</div>
    </div>
  );
};

// Etat de la carte a l'instant t (partage par la version 2D et la version 3D)
export const mapState = (shots: Shot[], t: number) => {
  let i = 0;
  for (let k = 0; k < shots.length; k++) if (shots[k].t <= t) i = k;
  const cur = shots[i], prev = shots[Math.max(0, i - 1)];
  const p = i === 0 ? 1 : ease(Math.min(1, Math.max(0, (t - cur.t) / MOVE)));
  const dist = Math.hypot(cur.pos[0] - prev.pos[0], cur.pos[1] - prev.pos[1]);
  const hop = 1 - Math.min(0.35, dist / 4000) * Math.sin(Math.PI * p); // recul pendant les grands deplacements
  // derive lente permanente : la carte ne s'arrete jamais
  const cx = lerp(prev.pos[0], cur.pos[0], p) + Math.sin(t * 0.45) * 22;
  const cy = lerp(prev.pos[1], cur.pos[1], p) + Math.cos(t * 0.38) * 16;
  const zoom = lerp(prev.zoom ?? 1, cur.zoom ?? 1, p) * hop * (1 + 0.012 * Math.sin(t * 0.6));
  const tilt = lerp(prev.tilt ?? 22, cur.tilt ?? 22, p);
  const rot = Math.sin(t * 0.25) * 1.2;

  // joueur : suit les plans "go", trace pointillee derriere lui
  const goes = shots.filter((s) => s.go);
  const visited: Pt[] = [];
  let player: Pt | null = null;
  goes.forEach((g, k) => {
    if (g.t > t) return;
    const q = k === 0 ? 1 : ease(Math.min(1, (t - g.t) / WALK));
    const from = visited.length ? visited[visited.length - 1] : g.pos;
    player = [lerp(from[0], g.pos[0], q), lerp(from[1], g.pos[1], q)];
    visited.push(q >= 1 ? g.pos : (player as Pt));
  });

  // apparition des pois : au plan qui les montre ; un poi jamais cite est visible des le debut
  const shownAt = new Map<string, number>();
  shots.forEach((s) => (s.show ?? []).forEach((id) => !shownAt.has(id) && shownAt.set(id, s.t)));

  // ambiance jour / crepuscule / nuit, en fondu
  const moodOp = (m: "dusk" | "night") => {
    let o = 0, carried: string = "day";
    shots.forEach((s) => {
      if (s.t > t) return;
      carried = s.mood ?? carried; // l'ambiance reste jusqu'au prochain changement
      const target = carried === m ? 1 : 0;
      o = lerp(o, target, Math.min(1, (t - s.t) / 0.8));
    });
    return o;
  };
  const dusk = moodOp("dusk"), night = moodOp("night");
  const boomShot = shots.find((s) => s.fx === "boom" && t >= s.t && t < s.t + 0.8);
  return { cx, cy, zoom, tilt, rot, p, visited, player: player as Pt | null, shownAt, dusk, night, boomShot };
};

export const MapLayer: React.FC<{ brand: Brand; world: MapWorld; scenes: Scene[] }> = ({ brand, world, scenes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const shots = useShots(world, scenes);
  if (!shots.length) return null;
  const { cx, cy, zoom, tilt, rot, visited, player, shownAt, dusk, night, boomShot } = mapState(shots, t);

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#5f9f5a" }}>
      <AbsoluteFill style={{ perspective: 1500, perspectiveOrigin: `${SCREEN_X}px ${SCREEN_Y - 300}px` }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: world.w, height: world.h, transformOrigin: "0 0", transformStyle: "preserve-3d",
          transform: `translate(${SCREEN_X}px, ${SCREEN_Y}px) rotateX(${tilt}deg) rotateZ(${rot}deg) scale(${zoom}) translate(${-cx}px, ${-cy}px)` }}>
          <Terrain world={world} />
          {world.pois.filter((q) => q.kind === "tower").map((q) => <TowerTop key={q.id} p={q} />)}
          {visited.length > 1 && (
            <svg width={world.w} height={world.h} style={{ position: "absolute", left: 0, top: 0 }}>
              <path d={d(visited)} fill="none" stroke="#fff" strokeWidth={22} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />
              <path d={d(visited)} fill="none" stroke={brand.colors.primary} strokeWidth={12} strokeDasharray="2 26" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          {world.pois.filter((q) => q.kind !== "dot").map((q) => {
            const at = shownAt.get(q.id);
            if (at !== undefined && t < at) return null;
            const pp = at === undefined ? 1 : pop(frame - Math.round(at * fps), fps);
            return <Billboard key={q.id} x={q.x} y={q.y} tilt={tilt} zoom={zoom} z={Math.round(q.y)}><PoiMarker brand={brand} poi={q} p={pp} dim={false} /></Billboard>;
          })}
          {player && <Billboard x={player[0]} y={player[1] + 30} tilt={tilt} zoom={zoom} z={99999}><Player brand={brand} frame={frame} /></Billboard>}
          {boomShot && <Billboard x={boomShot.pos[0]} y={boomShot.pos[1]} tilt={tilt} zoom={zoom} z={100000}><Boom lf={frame - Math.round(boomShot.t * fps)} fps={fps} /></Billboard>}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#ff8a5c", mixBlendMode: "multiply", opacity: dusk * 0.45 }} />
      <AbsoluteFill style={{ background: "#2b2470", mixBlendMode: "multiply", opacity: night * 0.7 }} />
      {/* haut assombri : la carte image et l'etiquette restent lisibles */}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,8,18,0.55) 0%, rgba(10,8,18,0.15) 30%, rgba(10,8,18,0) 45%, rgba(10,8,18,0) 70%, rgba(10,8,18,0.45) 100%)" }} />
    </AbsoluteFill>
  );
};

// --- Etiquette du haut (remplace le titre neon) ------------------------------------------
export const MapLabel: React.FC<{ brand: Brand; text: string; lf: number }> = ({ brand, text, lf }) => {
  const { fps } = useVideoConfig();
  const p = pop(lf, fps);
  return (
    <AbsoluteFill style={{ alignItems: "center", paddingTop: 318 }}>
      <div style={{ transform: `scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 1.5), padding: "12px 34px", borderRadius: 40, background: "rgba(14,11,20,0.9)", border: `4px solid ${brand.colors.primary}`, boxShadow: `0 0 18px ${brand.colors.primary}88`, fontFamily: UI_FONT, fontWeight: 900, fontSize: 44, color: "#fff", whiteSpace: "nowrap" }}>{text}</div>
    </AbsoluteFill>
  );
};

// --- Capture du jeu dans un cadre flottant (zoom + panoramique lents) ---------------------
export const MapImageCard: React.FC<{ brand: Brand; src: string; focus?: string; lf: number; frames: number }> = ({ brand, src, focus, lf, frames }) => {
  const { fps } = useVideoConfig();
  const p = pop(lf, fps);
  const z = interpolate(lf, [0, Math.max(1, frames)], [1.04, 1.16], { extrapolateRight: "clamp" });
  const px = interpolate(lf, [0, Math.max(1, frames)], [-12, 12], { extrapolateRight: "clamp" });
  const bob = Math.sin(lf / 14) * 5;
  return (
    <AbsoluteFill style={{ alignItems: "center", paddingTop: 410 }}>
      <div style={{ width: 920, height: 518, borderRadius: 30, overflow: "hidden", border: `6px solid ${brand.colors.primary}`, boxShadow: `0 0 26px ${brand.colors.primary}99, 0 24px 50px rgba(0,0,0,0.55)`,
        transform: `translate(${(1 - p) * 320}px, ${(1 - p) * 40 + bob}px) scale(${0.88 + 0.12 * p}) rotate(${(1 - p) * 4}deg)`, opacity: Math.min(1, p * 1.6), background: "#000" }}>
        <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: focus ?? "50% 50%", transform: `scale(${z}) translateX(${px}px)` }} />
      </div>
    </AbsoluteFill>
  );
};
