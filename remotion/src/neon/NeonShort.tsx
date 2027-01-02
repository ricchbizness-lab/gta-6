import React, { useEffect, useMemo, useState } from "react";
import {
  AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, spring,
  staticFile, useCurrentFrame, useVideoConfig,
} from "remotion";
import { createTikTokStyleCaptions, type Caption, type TikTokPage } from "@remotion/captions";
import type { Brand, Gag, NeonProps, Scene } from "./types";
import { CardView } from "./Cards";
import { pop } from "./anim";
import { TITLE_FONTS, UI_FONT } from "./fonts";
import { MapImageCard, MapLabel, MapLayer } from "./Map";
import { Map3DLayer } from "./Map3D";

// --- Grille synthwave en perspective, defilement continu ---------------------------
const SynthGrid: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const H = 380, W = 1080, vx = 540;
  const phase = ((frame / fps) * 0.9) % 1;
  const rows = Array.from({ length: 10 }, (_, i) => {
    const t = (i + phase) / 10;
    return H * t * t; // espacement croissant vers le spectateur
  });
  const cols = Array.from({ length: 23 }, (_, i) => (i - 11) * 160);
  return (
    <svg width={W} height={H} style={{ position: "absolute", bottom: 0, left: 0, opacity: 0.85 }}>
      <defs>
        <linearGradient id="gfade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="1" />
          <stop offset="0.35" stopColor="#000" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g stroke={color} strokeWidth="2.5" style={{ filter: `drop-shadow(0 0 6px ${color})` }}>
        {rows.map((y, i) => <line key={`r${i}`} x1="0" x2={W} y1={y} y2={y} />)}
        {cols.map((dx, i) => <line key={`c${i}`} x1={vx} y1={0} x2={vx + dx * 4} y2={H} />)}
      </g>
      <rect width={W} height={H} fill="url(#gfade)" />
    </svg>
  );
};

// --- Pastille de chapitre ------------------------------------------------------------
const ChapterPill: React.FC<{ brand: Brand; n: number }> = ({ brand, n }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 18, background: "rgba(14,11,20,0.92)", border: `5px solid ${brand.colors.primary}`, borderRadius: 60, padding: "10px 46px 10px 12px", boxShadow: `0 0 22px ${brand.colors.primary}88` }}>
    <div style={{ width: 74, height: 74, borderRadius: "50%", background: brand.colors.badge, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: UI_FONT, fontWeight: 900, fontSize: 46, color: "#14101c" }}>{n}</div>
    <div style={{ fontFamily: UI_FONT, fontWeight: 900, fontSize: 46, color: "#fff", letterSpacing: 1 }}>{brand.chapterLabel} {n}</div>
  </div>
);

// --- Titre neon, ecrit lettre par lettre ---------------------------------------------
const NeonTitle: React.FC<{ brand: Brand; text: string; localFrame: number }> = ({ brand, text, localFrame }) => {
  const { fps } = useVideoConfig();
  const n = Math.ceil(interpolate(localFrame, [0, 0.35 * fps], [0, text.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const c = brand.colors.primary;
  const big = brand.fonts.title === "bebas";
  // Une seule ligne : la taille baisse pour les titres longs (2 lignes chevauchaient les cartes)
  const base = big ? 150 : 118;
  const size = Math.round(base * Math.min(1, (big ? 22 : 18) / Math.max(1, text.length)));
  return (
    <div style={{ fontFamily: TITLE_FONTS[brand.fonts.title], fontSize: size, lineHeight: 1.08, color: "#fff", textAlign: "center", maxWidth: 1000, whiteSpace: "nowrap", WebkitTextStroke: `3px ${c}`, textShadow: `0 0 8px ${c}, 0 0 22px ${c}, 0 0 44px ${c}aa, 0 6px 0 rgba(0,0,0,0.35)` }}>
      {text.slice(0, n)}
    </div>
  );
};

// --- Sous-titres : 1 a 3 mots, le mot prononce s'allume -------------------------------
const NeonCaptions: React.FC<{ src: string; bottom?: number }> = ({ src, bottom = 430 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [caps, setCaps] = useState<Caption[] | null>(null);
  const [h] = useState(() => delayRender("neon captions"));
  useEffect(() => {
    fetch(staticFile(src)).then((r) => r.json()).then((d) => { setCaps(d); continueRender(h); });
  }, [h, src]);
  const pages: TikTokPage[] = useMemo(() => (caps ? createTikTokStyleCaptions({ captions: caps, combineTokensWithinMilliseconds: 2500 }).pages : []), [caps]);
  if (!caps) return null;
  const ms = (frame / fps) * 1000;
  const page = pages.filter((p) => p.startMs <= ms).pop();
  if (!page) return null;
  const last = page.tokens[page.tokens.length - 1];
  if (ms > last.toMs + 250) return null;
  // Pas de retour a la ligne : on reduit la police si la page est trop longue pour 1080 px (~24 car. a 68 px)
  const len = page.tokens.map((t) => t.text).join("").trim().length;
  const fs = len > 24 ? Math.max(44, Math.floor((68 * 24) / len)) : 68;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: bottom }}>
      <div style={{ fontFamily: UI_FONT, fontWeight: 800, fontSize: fs, color: "#fff", whiteSpace: "pre", textShadow: "0 4px 14px rgba(0,0,0,0.8), 0 0 2px #000" }}>
        {page.tokens.map((t, i) => (
          <span key={i} style={{ opacity: t.fromMs <= ms ? 1 : 0.35 }}>{t.text}</span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

// --- Vanne : secousse courte + tampon qui claque -----------------------------------------
const Shake: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const amp = interpolate(frame, [0, 2, 10], [0, 18, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const dx = Math.sin(frame * 2.7) * amp, dy = Math.cos(frame * 3.3) * amp * 0.6;
  return <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px)` }}>{children}</AbsoluteFill>;
};

const GagStamp: React.FC<{ brand: Brand; gag: Gag; top: number }> = ({ brand, gag, top }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 11, stiffness: 260, mass: 0.6 } });
  const scale = interpolate(s, [0, 1], [2.4, 1]);
  const op = interpolate(frame, [0, 2], [0, 1], { extrapolateRight: "clamp" });
  const col = gag.color ?? brand.colors.negative;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: top - 110, pointerEvents: "none" }}>
      <div style={{ opacity: op, transform: `rotate(${gag.rotate ?? -7}deg) scale(${scale})`, display: "flex", alignItems: "center", gap: 22,
        padding: "22px 40px", borderRadius: 26, background: "rgba(8,8,14,0.82)", border: `7px solid ${col}`,
        boxShadow: `0 0 30px ${col}aa, 0 18px 40px rgba(0,0,0,0.6)`, maxWidth: 980 }}>
        {gag.emoji && <span style={{ fontSize: 110, lineHeight: 1 }}>{gag.emoji}</span>}
        <span style={{ fontFamily: UI_FONT, fontWeight: 900, fontSize: gag.text.length > 16 ? 62 : 84, lineHeight: 1.02, color: "#fff",
          textTransform: "uppercase", letterSpacing: 1, textAlign: "center", textShadow: `0 0 14px ${col}` }}>{gag.text}</span>
      </div>
    </AbsoluteFill>
  );
};

// --- Scene : pastille + titre + carte --------------------------------------------------
const MapSceneView: React.FC<{ brand: Brand; scene: Scene }> = ({ brand, scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = (scene.end - scene.start) * fps;
  const out = interpolate(frame, [total - 5, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lf = scene.instant ? frame + 30 : frame;
  const c = scene.card;
  // sortie en glissade vers la gauche (la carte suivante arrive par la droite)
  const outX = interpolate(frame, [total - 5, total], [0, -420], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ opacity: out, transform: `translateX(${outX}px)` }}>
      {scene.title && <MapLabel brand={brand} text={scene.title} lf={lf} />}
      {c && c.type === "image" && <MapImageCard brand={brand} src={c.src} focus={c.focus} lf={lf} frames={total} />}
      {c && c.type !== "image" && c.type !== "badge" && (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 430 }}>
          <CardView brand={brand} card={c} localFrame={lf} />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

const SceneView: React.FC<{ brand: Brand; scene: Scene; full?: boolean }> = ({ brand, scene, full }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = (scene.end - scene.start) * fps;
  const out = interpolate(frame, [total - 3, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Accroche : animations d'entree deja terminees a la 1re image, et zoom lent pour qu'il y ait du mouvement des 0:00
  const lf = scene.instant ? frame + 30 : frame;
  const zoom = scene.instant ? interpolate(frame, [0, total], [1, 1.08], { extrapolateRight: "clamp" }) : 1;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      {scene.title && (
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 470 }}>
          <div style={full ? { filter: "drop-shadow(0 4px 18px rgba(0,0,0,0.9))" } : undefined}><NeonTitle brand={brand} text={scene.title} localFrame={lf} /></div>
        </AbsoluteFill>
      )}
      {scene.card && !(full && scene.card.type === "image") && (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: scene.card.type === "badge" ? 760 : 820 }}>
          <div style={{ transform: `scale(${zoom})` }}><CardView brand={brand} card={scene.card} localFrame={lf} /></div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// Bouton "Abonne-toi" a l'ecran (sans voix), entre la pastille de partie et le titre
const SubscribePill: React.FC<{ brand: Brand }> = ({ brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = pop(frame, fps);
  const out = interpolate(frame, [2.2 * fps, 2.5 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pulse = 1 + 0.04 * Math.sin(frame / 4);
  return (
    <AbsoluteFill style={{ alignItems: "center", paddingTop: 345 }}>
      <div style={{ opacity: Math.min(1, p * 1.5) * out, transform: `scale(${(0.6 + 0.4 * p) * pulse})`, display: "flex", alignItems: "center", gap: 14, padding: "10px 30px", borderRadius: 40, background: `linear-gradient(90deg, ${brand.colors.secondary}, ${brand.colors.primary})`, boxShadow: `0 0 20px ${brand.colors.primary}aa`, fontFamily: UI_FONT, fontWeight: 900, fontSize: 36, color: "#fff" }}>
        <span style={{ fontSize: 40 }}>＋</span>Abonne-toi
      </div>
    </AbsoluteFill>
  );
};

// Flash adouci (26/11) : plus de trame blanche pure, voile couleur de marque qui monte et retombe.
const Flash: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 1, 6], [0.25, 0.45, 0], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 45%, ${color} 0%, rgba(0,0,0,0) 75%)`, opacity: o }} />;
};

// --- Plein ecran : la capture du jeu remplit l'ecran (zoom lent), la derniere image reste sous les cartes non-image ---
const FullImage: React.FC<{ src: string; focus?: string; frames: number; wide?: boolean }> = ({ src, focus, frames, wide }) => {
  const frame = useCurrentFrame();
  const z = interpolate(frame, [0, Math.max(1, frames)], [1.04, 1.14], { extrapolateRight: "clamp" });
  if (wide) {
    // Large : capture nette sur toute la largeur (peu recadree), meme image floutee en fond
    return (
      <AbsoluteFill style={{ overflow: "hidden", background: "#07070c" }}>
        <Img src={staticFile(src)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(28px) brightness(0.45) saturate(1.2)", transform: "scale(1.15)" }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 640, height: 800, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}>
          <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: focus ?? "50% 50%", transform: `scale(${z})` }} />
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: focus ?? "50% 50%", transform: `scale(${z})` }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(5,5,10,0.55) 0%, rgba(5,5,10,0) 30%, rgba(5,5,10,0) 58%, rgba(5,5,10,0.75) 80%, rgba(5,5,10,0.9) 100%)" }} />
    </AbsoluteFill>
  );
};

// --- Ouverture coupee : plans plein ecran de la capture du jeu, zoom arriere rapide (punch), coupe franche ---
const OpenerShot: React.FC<{ brand: Brand; src: string; focus?: string; frames: number; zoom?: number; text?: string; instant?: boolean }> = ({ brand, src, focus, frames, zoom = 1.22, text, instant }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = instant ? 1 : pop(frame, fps); // 1er plan : texte deja la a l'image 0
  const z = interpolate(frame, [0, Math.max(1, frames)], [zoom, 1.04], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#07070c" }}>
      <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: focus ?? "50% 50%", transform: `scale(${z})`, filter: "brightness(1.25) contrast(1.08) saturate(1.15)" }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(5,5,10,0.35) 0%, rgba(5,5,10,0) 25%, rgba(5,5,10,0) 60%, rgba(5,5,10,0.7) 85%, rgba(5,5,10,0.85) 100%)" }} />
      {/* gros texte lisible sans le son, dans la zone sure (sous les 150 px du haut) */}
      {text && (
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 330 }}>
          <div style={{ transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.6), maxWidth: 940, textAlign: "center", fontFamily: TITLE_FONTS.bebas, fontSize: 132, lineHeight: 0.95, color: "#fff", textTransform: "uppercase", textShadow: `0 0 28px ${brand.colors.primary}, 0 6px 24px rgba(0,0,0,0.95)` }}>{text}</div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

export const NeonShort: React.FC<NeonProps> = ({ brand, scenes, backgrounds, voice, captions, music, musicVolume = 0.18, sfx, transition = "air", subscribeAt, durationInSeconds, layout = "card", map, opener }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = frame / fps;
  const cur = scenes.find((s) => s.start <= t && t < s.end) ?? scenes[scenes.length - 1];
  const chap = cur?.chapter ?? 0;
  const pillPop = pop(frame - Math.round((scenes.find((s) => s.chapter === chap)?.start ?? 0) * fps), fps);
  const F = (s: number) => Math.round(s * fps);
  return (
    <AbsoluteFill style={{ background: "#0b0910" }}>
      {layout === "card" && backgrounds.map((b, i) => (
        <Sequence key={i} from={F(b.from)} durationInFrames={Math.max(1, F(b.to - b.from))}>
          <OffthreadVideo src={staticFile(b.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Sequence>
      ))}
      {layout === "card" && <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, rgba(10,8,16,0.25), rgba(10,8,16,0.7))" }} />}
      {layout === "card" && <SynthGrid color={brand.colors.grid} />}
      {/* layout "video" : la video source (recalee sur la voix) occupe tout l'ecran, sans flou ni grille */}
      {layout === "video" && backgrounds.map((b, i) => (
        <Sequence key={"v" + i} from={F(b.from)} durationInFrames={Math.max(1, F(b.to - b.from))}>
          <OffthreadVideo src={staticFile(b.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Sequence>
      ))}
      {layout === "video" && <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(8,6,14,0.82) 0%, rgba(8,6,14,0.35) 22%, rgba(8,6,14,0) 34%, rgba(8,6,14,0) 66%, rgba(8,6,14,0.55) 100%)" }} />}
      {layout === "map" && map && (map.three ? <Map3DLayer brand={brand} world={map} scenes={scenes} /> : <MapLayer brand={brand} world={map} scenes={scenes} />)}
      {layout !== "card" && layout !== "video" && layout !== "map" && (() => {
        let last: { src: string; focus?: string } | null = null;
        return scenes.map((s, i) => {
          if (s.card?.type === "image") last = { src: s.card.src, focus: s.card.focus };
          if (!last) return null;
          const cur = last;
          return (
            <Sequence key={"full" + i} from={F(s.start)} durationInFrames={Math.max(1, F(s.end - s.start))}>
              <FullImage src={cur.src} focus={cur.focus} frames={F(s.end - s.start)} wide={layout === "wide"} />
            </Sequence>
          );
        });
      })()}

      {chap > 0 && (
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 190 }}>
          <div style={{ transform: `scale(${0.6 + 0.4 * pillPop})` }}><ChapterPill brand={brand} n={chap} /></div>
        </AbsoluteFill>
      )}

      {scenes.map((s, i) => (
        <Sequence key={i} from={F(s.start)} durationInFrames={Math.max(1, F(s.end - s.start))}>
          {layout === "map" ? (s.gag ? <Shake><MapSceneView brand={brand} scene={s} /></Shake> : <MapSceneView brand={brand} scene={s} />) : s.gag ? <Shake><SceneView brand={brand} scene={s} full={layout !== "card"} /></Shake> : <SceneView brand={brand} scene={s} full={layout !== "card"} />}
          {s.subscribe && <SubscribePill brand={brand} />}
          {sfx && s.card && !s.flash && !s.gag && <Audio src={staticFile(s.card.type === "badge" ? "neon/sfx/impact.wav" : "neon/sfx/pop.wav")} volume={s.card.type === "badge" ? 0.9 : 0.45} />}
          {s.flash && (
            <Sequence durationInFrames={7}>
              <Flash color={brand.colors.primary} />
              {sfx && <Audio src={staticFile(transition === "whoosh" ? "neon/sfx/whoosh.wav" : `neon/sfx/trans_${transition}.wav`)} volume={transition === "whoosh" ? 0.6 : transition === "synth" ? 0.8 : 0.22} />}
            </Sequence>
          )}
        </Sequence>
      ))}

      {subscribeAt !== undefined && durationInSeconds && (
        <Sequence from={F(subscribeAt * durationInSeconds)} durationInFrames={F(2.5)}>
          <SubscribePill brand={brand} />
        </Sequence>
      )}
      {opener && opener.map((o, i) => {
        const from = i === 0 ? 0 : opener[i - 1].until;
        return (
          <Sequence key={"op" + i} from={F(from)} durationInFrames={Math.max(1, F(o.until - from))}>
            <OpenerShot brand={brand} src={o.src} focus={o.focus} frames={F(o.until - from)} zoom={o.zoom} text={o.text} instant={i === 0} />
          </Sequence>
        );
      })}
      {/* coupe franche a la fin de chaque plan (dont l'arrivee sur la carte) */}
      {opener && opener.map((o, i) => (
        <Sequence key={"opcut" + i} from={F(o.until)} durationInFrames={7}>
          <Flash color={brand.colors.primary} />
        </Sequence>
      ))}

      {/* Vannes : le tampon reste ~1,6 s meme si la scene suivante commence avant (lisible sans le son) */}
      {scenes.map((s, i) => s.gag && (
        <Sequence key={`gag${i}`} from={F(s.start)} durationInFrames={F(s.gag.hold ?? 1.6)}>
          <GagStamp brand={brand} gag={s.gag} top={layout === "wide" ? 1040 : 980} />
          {s.gag.sfx && <Audio src={staticFile(s.gag.sfx)} volume={s.gag.volume ?? 0.6} />}
        </Sequence>
      ))}

      {/* format carte : sous-titres plus bas (bas a ~1580 px, reste dans la zone sure de 320 px) */}
      <NeonCaptions src={captions} bottom={layout === "map" ? 345 : 430} />
      <Audio src={staticFile(voice)} />
      {music && <Audio src={staticFile(music)} loop volume={(f) => musicVolume * interpolate(f, [F(durationInSeconds) - F(1.5), F(durationInSeconds)], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />}
    </AbsoluteFill>
  );
};
