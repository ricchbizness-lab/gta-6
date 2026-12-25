// Layout "map" en vraie 3D (three.js via @remotion/three) : relief low-poly, batiments en volume,
// tour radio en treillis, camera qui vole et tourne autour de la cible. Tout est calcule (aucune image generee).
// Les reperes / bulles / trace restent en HTML, projetes avec la meme camera.
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Brand, MapWorld, Pt, Scene } from "./types";
import { pop } from "./anim";
import { Boom, Player, PoiMarker, mapState, useShots } from "./Map";

const U = 100; // pixels de carte par unite 3D
const FOV = 40;

const toXZ = (w: MapWorld, p: Pt): [number, number] => [p[0] / U - w.w / U / 2, p[1] / U - w.h / U / 2];

const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Camera : position et cible calculees a chaque image (aucune animation autonome)
type Cam = { pos: THREE.Vector3; look: THREE.Vector3 };
const camFor = (w: MapWorld, cx: number, cy: number, zoom: number, tilt: number, t: number): Cam => {
  const [x, z] = toXZ(w, [cx, cy]);
  const dist = 22 / zoom;
  const pitch = THREE.MathUtils.degToRad(Math.min(72, 38 + tilt)); // plus "tilt" monte, plus on regarde a plat... ici : vue plongeante
  const yaw = 0.35 * Math.sin(t * 0.18) + t * 0.035; // orbite lente permanente
  const pos = new THREE.Vector3(x + dist * Math.cos(pitch) * Math.sin(yaw), dist * Math.sin(pitch), z + dist * Math.cos(pitch) * Math.cos(yaw));
  // on vise un peu au-dela de la cible pour la cadrer sous la carte image (bas de l'ecran)
  const away = new THREE.Vector3(x - pos.x, 0, z - pos.z).normalize().multiplyScalar(dist * 0.22);
  return { pos, look: new THREE.Vector3(x, 0, z).add(away) };
};

const CameraRig: React.FC<{ cam: Cam }> = ({ cam }) => {
  const { camera } = useThree();
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
  (camera as THREE.PerspectiveCamera).fov = FOV;
  (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
  return null;
};

const Flat: React.FC<{ w: MapWorld; pts: Pt[]; y: number; color: string }> = ({ w, pts, y, color }) => {
  const geo = useMemo(() => {
    const sh = new THREE.Shape(pts.map((p) => { const [x, z] = toXZ(w, p); return new THREE.Vector2(x, -z); }));
    return new THREE.ShapeGeometry(sh);
  }, [w, pts]);
  return <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow><meshStandardMaterial color={color} /></mesh>;
};

const Roads: React.FC<{ w: MapWorld }> = ({ w }) => {
  const segs = useMemo(() => w.roads.flatMap((r) => r.pts.slice(1).map((b, i) => {
    const [x1, z1] = toXZ(w, r.pts[i]), [x2, z2] = toXZ(w, b);
    return { x: (x1 + x2) / 2, z: (z1 + z2) / 2, len: Math.hypot(x2 - x1, z2 - z1) + (r.width ?? 26) / U, ang: Math.atan2(x2 - x1, z2 - z1), wd: (r.width ?? 26) / U, main: !!r.main };
  })), [w]);
  return (
    <>
      {segs.map((s, i) => (
        <group key={i} position={[s.x, 0.02, s.z]} rotation={[0, s.ang, 0]}>
          <mesh receiveShadow><boxGeometry args={[s.wd + 0.12, 0.03, s.len]} /><meshStandardMaterial color="#b9ad8f" /></mesh>
          <mesh position={[0, 0.02, 0]} receiveShadow><boxGeometry args={[s.wd, 0.03, s.len]} /><meshStandardMaterial color="#f3ead2" /></mesh>
          {s.main && <mesh position={[0, 0.04, 0]}><boxGeometry args={[0.05, 0.01, s.len * 0.98]} /><meshStandardMaterial color="#f2c14e" /></mesh>}
        </group>
      ))}
    </>
  );
};

const Trees: React.FC<{ w: MapWorld }> = ({ w }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => {
    const r = rng(w.seed ?? 7);
    const out: { x: number; z: number; s: number }[] = [];
    const near = (p: Pt) =>
      w.roads.some((rd) => rd.pts.some((a, i) => {
        if (!i) return false;
        const b = rd.pts[i - 1], dx = a[0] - b[0], dy = a[1] - b[1], l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - b[0]) * dx + (p[1] - b[1]) * dy) / l2));
        return Math.hypot(p[0] - b[0] - t * dx, p[1] - b[1] - t * dy) < (rd.width ?? 26) + 40;
      })) ||
      (w.buildings ?? []).some((b) => p[0] > b.x - 50 && p[0] < b.x + b.w + 50 && p[1] > b.y - 50 && p[1] < b.y + b.h + 50) ||
      w.pois.some((q) => Math.hypot(q.x - p[0], q.y - p[1]) < 140) ||
      [...(w.water ?? []), ...(w.fields ?? []).map((f) => f.pts), ...(w.fences ?? [])].some((poly) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i], [xj, yj] = poly[j];
          if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
        }
        return c;
      });
    const want = w.trees ?? 500;
    for (let k = 0; k < want * 4 && out.length < want; k++) {
      const cx = r() * w.w, cy = r() * w.h, n = 3 + Math.floor(r() * 7);
      for (let j = 0; j < n && out.length < want; j++) {
        const p: Pt = [cx + (r() - 0.5) * 240, cy + (r() - 0.5) * 240];
        if (!near(p)) { const [x, z] = toXZ(w, p); out.push({ x, z, s: 0.22 + r() * 0.22 }); }
      }
    }
    return out;
  }, [w]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c1 = new THREE.Color("#2f8a4e"), c2 = new THREE.Color("#46a85c");
    list.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.s * 2.1, t.z), q, new THREE.Vector3(t.s, t.s * 1.25, t.s));
      ref.current?.setMatrixAt(i, m);
      ref.current?.setColorAt(i, i % 3 ? c1 : c2);
      m.compose(new THREE.Vector3(t.x, t.s * 0.6, t.z), q, new THREE.Vector3(t.s * 0.25, t.s * 1.2, t.s * 0.25));
      trunks.current?.setMatrixAt(i, m);
    });
    if (ref.current) { ref.current.instanceMatrix.needsUpdate = true; if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true; }
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
  }, [list]);
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, list.length]} castShadow>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading />
      </instancedMesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, list.length]}>
        <cylinderGeometry args={[1, 1, 1, 5]} />
        <meshStandardMaterial color="#7a5236" />
      </instancedMesh>
    </>
  );
};

const Buildings: React.FC<{ w: MapWorld }> = ({ w }) => (
  <>
    {(w.buildings ?? []).map((b, i) => {
      const [x, z] = toXZ(w, [b.x + b.w / 2, b.y + b.h / 2]);
      const h = 0.35 + ((i * 37) % 5) * 0.08;
      return (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={[b.w / U, h, b.h / U]} /><meshStandardMaterial color="#efe4d2" /></mesh>
          <mesh position={[0, h + 0.09, 0]} castShadow rotation={[0, 0, 0]}><boxGeometry args={[b.w / U + 0.06, 0.18, b.h / U + 0.06]} /><meshStandardMaterial color={b.roof ?? "#d9704f"} /></mesh>
        </group>
      );
    })}
  </>
);

const Fences: React.FC<{ w: MapWorld }> = ({ w }) => (
  <>
    {(w.fences ?? []).flatMap((f, k) => f.map((a, i) => {
      const b = f[(i + 1) % f.length];
      const [x1, z1] = toXZ(w, a), [x2, z2] = toXZ(w, b);
      const len = Math.hypot(x2 - x1, z2 - z1);
      return (
        <mesh key={`${k}-${i}`} position={[(x1 + x2) / 2, 0.12, (z1 + z2) / 2]} rotation={[0, Math.atan2(x2 - x1, z2 - z1), 0]} castShadow>
          <boxGeometry args={[0.03, 0.24, len]} /><meshStandardMaterial color="#c94b4b" transparent opacity={0.85} />
        </mesh>
      );
    }))}
  </>
);

// Tour radio : troncons rouges et blancs qui s'affinent + 4 montants
const Tower: React.FC<{ x: number; z: number }> = ({ x, z }) => {
  const N = 10, H = 4.2;
  return (
    <group position={[x, 0, z]}>
      {Array.from({ length: N }, (_, i) => {
        const s0 = 0.55 - (i / N) * 0.4;
        return (
          <mesh key={i} position={[0, (i + 0.5) * (H / N), 0]} castShadow>
            <cylinderGeometry args={[s0 - 0.02, s0, H / N, 4, 1, true]} />
            <meshStandardMaterial color={i % 2 ? "#ffffff" : "#e2453c"} wireframe={false} side={THREE.DoubleSide} transparent opacity={0.92} />
          </mesh>
        );
      })}
      <mesh position={[0, H + 0.3, 0]} castShadow><cylinderGeometry args={[0.03, 0.05, 0.6, 6]} /><meshStandardMaterial color="#e2453c" /></mesh>
      <mesh position={[0, H + 0.05, 0]}><torusGeometry args={[0.25, 0.08, 6, 12]} /><meshStandardMaterial color="#8a6a3a" /></mesh>
    </group>
  );
};

const Scene3D: React.FC<{ world: MapWorld; cam: Cam; dusk: number; night: number }> = ({ world, cam, dusk, night }) => {
  const sun = new THREE.Color("#fff6e0").lerp(new THREE.Color("#ff9a62"), dusk).lerp(new THREE.Color("#6f7cff"), night);
  const tower = world.pois.find((p) => p.kind === "tower");
  const [tx, tz] = tower ? toXZ(world, [tower.x, tower.y]) : [0, 0];
  return (
    <>
      <CameraRig cam={cam} />
      <color attach="background" args={[new THREE.Color("#9fd6ec").lerp(new THREE.Color("#ff9f7a"), dusk).lerp(new THREE.Color("#1d1b4a"), night).getStyle()]} />
      <fog attach="fog" args={[new THREE.Color("#9fd6ec").lerp(new THREE.Color("#ff9f7a"), dusk).lerp(new THREE.Color("#1d1b4a"), night).getStyle(), cam.pos.distanceTo(cam.look) * 1.1, cam.pos.distanceTo(cam.look) * 3]} />
      <hemisphereLight args={["#ffffff", "#4a7a3a", 0.55 * (1 - 0.5 * night)]} />
      <directionalLight position={[cam.look.x + 8, 14, cam.look.z + 5]} target-position={[cam.look.x, 0, cam.look.z]} intensity={1.6 * (1 - 0.55 * night)} color={sun} castShadow
        shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[world.w / U + 40, world.h / U + 40]} /><meshStandardMaterial color="#79c06c" /></mesh>
      {(world.fields ?? []).map((f, i) => <Flat key={"f" + i} w={world} pts={f.pts} y={0.01} color={f.color ?? "#e8d27f"} />)}
      {(world.water ?? []).map((p, i) => <Flat key={"w" + i} w={world} pts={p} y={0.015} color="#3db5d6" />)}
      <Roads w={world} />
      <Fences w={world} />
      <Buildings w={world} />
      <Trees w={world} />
      {tower && <Tower x={tx} z={tz} />}
    </>
  );
};

export const Map3DLayer: React.FC<{ brand: Brand; world: MapWorld; scenes: Scene[] }> = ({ brand, world, scenes }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const shots = useShots(world, scenes);
  if (!shots.length) return null;
  const st = mapState(shots, t);
  const cam = camFor(world, st.cx, st.cy, st.zoom, st.tilt, t);
  // projection des reperes HTML avec une camera identique
  const pc = new THREE.PerspectiveCamera(FOV, width / height, 0.1, 200);
  pc.position.copy(cam.pos); pc.lookAt(cam.look); pc.updateMatrixWorld(); pc.updateProjectionMatrix();
  const proj = (p: Pt, y = 0) => {
    const [x, z] = toXZ(world, p);
    const v = new THREE.Vector3(x, y, z).project(pc);
    return { x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height, ok: v.z < 1 };
  };
  const trail = st.visited.map((p) => proj(p, 0.08));
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <ThreeCanvas width={width} height={height} shadows camera={{ fov: FOV, near: 0.1, far: 200 }}>
        <Scene3D world={world} cam={cam} dusk={st.dusk} night={st.night} />
      </ThreeCanvas>
      {trail.length > 1 && (
        <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
          <polyline points={trail.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke="#fff" strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" opacity={0.6} />
          <polyline points={trail.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={brand.colors.primary} strokeWidth={9} strokeDasharray="2 20" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {world.pois.filter((q) => q.kind !== "dot").map((q) => {
        const at = st.shownAt.get(q.id);
        if (at !== undefined && t < at) return null;
        const pp = at === undefined ? 1 : pop(frame - Math.round(at * fps), fps);
        const s = proj([q.x, q.y], q.alt ?? (q.kind === "tower" ? 4.8 : 0.1));
        if (!s.ok) return null;
        return <div key={q.id} style={{ position: "absolute", left: s.x, top: s.y, transform: "translate(-50%, -100%)" }}><PoiMarker brand={brand} poi={q} p={pp} dim={false} /></div>;
      })}
      {st.player && (() => { const s = proj(st.player, 0.1); return <div style={{ position: "absolute", left: s.x - 30, top: s.y - 30 }}><Player brand={brand} frame={frame} /></div>; })()}
      {st.boomShot && (() => { const s = proj(st.boomShot.pos, 0.2); return <div style={{ position: "absolute", left: s.x, top: s.y }}><Boom lf={frame - Math.round(st.boomShot.t * fps)} fps={fps} /></div>; })()}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,8,18,0.5) 0%, rgba(10,8,18,0.1) 30%, rgba(10,8,18,0) 45%, rgba(10,8,18,0) 72%, rgba(10,8,18,0.4) 100%)" }} />
    </AbsoluteFill>
  );
};
