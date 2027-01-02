// Format "neon explainer" : short vertical explicatif, habillage neon/synthwave.
// Tout le branding passe par Brand ; tout le contenu par Scene[].

export type Brand = {
  name: string; // nom du createur / de la chaine (outro)
  tagline: string; // ex. "Tech & gaming"
  avatar?: string; // chemin dans public/ (optionnel : sinon initiales)
  tags: string[]; // pastilles de l'outro
  chapterLabel: string; // "PARTIE", "ETAPE", "PART"...
  colors: {
    primary: string; // titres, contours, glow
    secondary: string; // degrades, accents
    badge: string; // pastille numero de chapitre
    positive: string; // validations, bouton A
    negative: string; // erreurs, bouton B
    panel: string; // fond des cartes
    text: string;
    grid: string; // grille synthwave
  };
  fonts: { title: "kaushan" | "pacifico" | "bebas"; ui: "montserrat" };
};

export type ChecklistItem = { label: string; state: "done" | "locked" | "cross"; sub?: string }; // sub : 2e ligne plus petite (ex. emplacement)

export type Card =
  | { type: "stat"; icon: string; label: string; sub?: string; value?: string; countTo?: number; prefix?: string; lock?: boolean }
  | { type: "compare"; left: { label: string; value: number }; right: { label: string; value: number }; prefix?: string }
  | { type: "badge"; n: number }
  | { type: "checklist"; title: string; items: ChecklistItem[] }
  | { type: "levels"; items: string[] }
  | { type: "gauge"; left: string; right: string; value: number; verdict?: string }
  | { type: "image"; src: string; caption?: string; focus?: string }
  | { type: "choice"; a: string; b: string }
  | { type: "icon"; glyph: string; color?: string }
  | { type: "phone"; app: string; steps: string[]; stepEvery?: number }
  | { type: "sequence"; title: string; steps: { n?: number; label: string; key: "circle" | "square" | "triangle" | "L1"; place?: string }[] }
  | { type: "creator" };

// Vanne visuelle : tampon qui claque sur l'image + secousse + bruitage dedie (remplace le "pop" de la scene).
export type Gag = { text: string; emoji?: string; sfx?: string; volume?: number; color?: string; rotate?: number; hold?: number };

export type Scene = {
  start: number; // secondes
  gag?: Gag;
  end: number;
  chapter?: number; // 0 = pas de pastille
  title?: string;
  card?: Card;
  flash?: boolean; // transition flash a l'entree (debut de chapitre)
  subscribe?: boolean; // affiche le bouton "Abonne-toi" au debut de cette scene (CTA du milieu)
  map?: MapShot; // layout "map" : plan de camera sur la carte pour cette scene
  instant?: boolean; // accroche : titre et carte deja complets a la 1re image + leger zoom (pas d'ecran vide a 0:00)
};

export type Background = { src: string; from: number; to: number };

export type NeonProps = {
  brand: Brand;
  scenes: Scene[];
  backgrounds: Background[];
  voice: string;
  captions: string;
  music?: string;
  musicVolume?: number;
  sfx: boolean;
  subscribeAt?: number; // fraction de la duree ou apparait le bouton "Abonne-toi" (sans voix), ex. 0.3
  map?: MapWorld; // decor de la carte (layout "map")
  layout?: "card" | "full" | "wide" | "video" | "map"; // full = capture du jeu en plein ecran (zoom lent) + cartes en surimpression
  transition?: "air" | "synth" | "whoosh"; // son des transitions (defaut air ; whoosh = ancien bruit blanc)
  durationInSeconds: number;
  thumb?: Thumb;
  // Ouverture (02/01/2027, creux d'attention 1-4 s) : 2-3 plans plein ecran coupes net avant la 1re scene.
  // until = fin du plan en secondes depuis 0 ; le dernier until = moment ou la carte apparait.
  opener?: { src: string; focus?: string; until: number; zoom?: number; text?: string }[]; // text = gros titre (Bebas)
};

// Miniature verticale (couverture TikTok + intro de 0,9 s avant la video)
export type ThumbLine = { text: string; color?: "white" | "primary" | "secondary" | "badge" | "negative"; size?: number; font?: "ui" | "bebas" | "title" };
export type Thumb = {
  image: string; // chemin dans public/
  focus?: string; // object-position, ex. "40% 30%"
  kicker?: string; // pastille du haut, ex. "GTA 6"
  kickerAlign?: "left" | "center" | "right"; // eviter de masquer un visage
  lines: ThumbLine[];
  arrow?: boolean; // fleche rouge vers l'image
  credit?: string; // credit de l'image (petit, en bas de l'image)
  style?: "neon" | "editorial" | "cinema" | "minimal" | "mission" | "postcard" | "gps"; // habillage (defaut neon)
  pin?: { x: number; y: number; label?: string }; // gps : repere pose sur l'image (px, cadre 1080x1260)
  stars?: number; // mission : etoiles allumees (defaut 3)
  objective?: string; // mission : ligne d'objectif facon HUD (mot entre *etoiles* = surligne)
  stamp?: string; // postcard : texte du timbre
  notif?: { app: string; text: string; top?: number }; // gps : notification telephone en haut
  italic?: number[]; // index des lignes en italique (style editorial)
};

// --- Layout "map" : carte stylisee dessinee en SVG (calculee, pas generee par IA) ---------------
export type Pt = [number, number];
export type MapPoi = { id: string; x: number; y: number; icon?: string; label?: string; bubble?: string; kind?: "pin" | "tower" | "car" | "nest" | "chute" | "town" | "dot"; alt?: number }; // alt : altitude du repere en 3D (unites)
export type MapWorld = {
  w: number; h: number; seed?: number;
  three?: boolean; // rendu en vraie 3D (three.js) au lieu du SVG incline
  roads: { pts: Pt[]; width?: number; main?: boolean }[];
  water?: Pt[][];
  fields?: { pts: Pt[]; color?: string }[];
  fences?: Pt[][];
  buildings?: { x: number; y: number; w: number; h: number; roof?: string }[];
  trees?: number;
  pois: MapPoi[];
};
export type MapShot = {
  at: string | Pt; // id de poi ou coordonnees
  zoom?: number; // 1 = 1 unite carte par pixel
  go?: boolean; // le joueur se deplace jusqu'a ce point (trace pointillee)
  show?: string[]; // pois qui apparaissent (pop)
  fx?: "boom" | "ping";
  mood?: "day" | "dusk" | "night";
  tilt?: number; // inclinaison 3D en degres (defaut 22)
};
