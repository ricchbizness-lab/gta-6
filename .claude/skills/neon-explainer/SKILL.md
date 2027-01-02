---
name: neon-explainer
description: Fabrique un short vertical 9:16 (TikTok/Reels/Shorts) au format "neon explainer" (voix off rapide, titres neon manuscrits, cartes animees, parties numerotees, grille synthwave, question binaire + carte createur). Seul le branding change d'une video a l'autre (brand.json). Utiliser quand on demande "une video dans le style amintech", "un short explicatif neon", "3 trucs a savoir sur X", ou un short pedagogique rapide avec cartes.
---

# Neon explainer : short explicatif rapide, branding interchangeable

Format reproduit d'apres l'analyse de `amintech_2.mp4` (mesures dans `reference/style_bible.md`).
On reproduit les **codes** (rythme, structure, mise en page), jamais les assets d'un autre createur
(pas son nom, son logo, sa musique, ses captures).

## Fichiers
- `remotion/src/neon/` : gabarit (types.ts, NeonShort.tsx, Cards.tsx, anim.ts, fonts.ts). Composition `neon-<id>`.
- `tools/neon/build.py <id>` : voix -> transcription -> calage des scenes -> fonds -> props + `remotion/public/neon/projects.json`.
- `tools/neon/render.sh <id>` : rendu Remotion + normalisation -14 LUFS -> `out/neon/<id>.mp4`.
- `tools/neon/make_sfx.py` : regenere pop/impact/whoosh/trans_air/trans_synth (deja dans `remotion/public/neon/sfx/`).
- Exemple complet : `projects/vicebeach/` (brand.json + script.json + voice_raw.wav).

## Procedure
1. **Branding** : copier `projects/vicebeach/brand.json` vers `projects/<id>/brand.json`, changer
   `name`, `tagline`, `tags`, `chapterLabel` (PARTIE / ETAPE / PART), couleurs, police titre
   (`kaushan` = brush, `pacifico` = neon script, `bebas` = condense). `avatar` optionnel (chemin dans `remotion/public/`), sinon initiales.
   Contraste : `primary` clair et sature (glow), `panel` sombre opaque >= 0.9.
2. **Script** (`script.json`), structure qui marche (voir style bible) :
   hook (< 2 s) : proposer 3 hooks de 3 familles differentes tires de `reference/hooks.md`, l'humain choisit -> promesse ("3 trucs que personne ne te dit") ->
   3 a 5 parties numerotees, 1 idee chacune -> question binaire "A ou B ? Dis-le en commentaire" -> abonne-toi.
   90 a 130 mots = 22 a 30 s a 290 mots/min. Phrases courtes, un mot fort par phrase.
3. **Voix** : `projects/<id>/voice_raw.wav` (voix de l'humain, ou TTS Higgsfield si autorise par brief.md :
   `qwen_audio_tts`, voix Bram id `549ff70a-3ee7-4f04-a4d9-89a24fab7709`, ~0,07 credit / 160 caracteres ;
   estimer le cout avant). build.py accelere vers `target_wpm` (atempo plafonne a 1,45).
4. **Scenes** : une scene par idee visuelle, 0,7 a 3 s. Champs :
   - `anchor` : 1-3 mots de la voix qui declenchent la scene (premiere occurrence apres la scene precedente ;
     prefixe accepte seulement pour un mot >= 5 lettres). Premiere scene sans ancre (t=0).
   - `chapter` : numero de partie (herite ensuite ; 0 = pas de pastille). `flash: true` au debut de chaque partie.
   - `title` : 1 a 4 mots, ecrit au neon (typewriter).
   - `bg` : index dans `backgrounds` (fonds floutes extraits des sources a `t` secondes).
   - `card` : `stat` (icon, label, sub, value | countTo+prefix, lock), `compare`, `badge` (n), `checklist`
     (title, items[{label, state: done|locked|cross}]), `levels`, `gauge` (left, right, value 0-1, verdict),
     `image` (`frame: {source, t}` extrait auto, ou `src`), `choice` (a, b), `icon`, `creator` (outro).
   - `caption_fixes` : corrections de transcription `[["mal entendu","correct"]]` (noms propres surtout).
   - Optionnel : `music` (chemin d'une piste libre de droits, bouclee) + `music_volume` (0.18), `sfx` (true), `tail` (0.8 s).
5. `python3 -I tools/neon/build.py <id>` puis verifier le calage : lire la table start/titre affichee,
   rendre 6-8 stills (`npx remotion still neon-<id> f.jpg --frame=N --browser-executable=/opt/pw-browsers/chromium_headless_shell`)
   et regarder chevauchements carte/sous-titre, titres coupes, cartes vides.
6. `bash tools/neon/render.sh <id>` (en arriere-plan si > 40 s de video).
7. QC : ffprobe 1080x1920 30 fps ; `clip_pipeline.py` normalize donne -14 LUFS / crete <= -1 dBTP ;
   4 frames verifiees ; sous-titres = texte de la voix ; question + abonne-toi presents.
8. Livrer `out/neon/<id>.mp4` + `out/neon/<id>.txt` (titre, description, hashtags).

## Images des sources (regle validee par l'humain)
- Des qu'un article source contient de vraies captures du jeu, on les met dans la video (carte `image` avec
  `src` + `caption: "Image : <auteur reel>"`). Lire les legendes : creditter l'auteur de la capture
  (ex. la chaine YouTube citee), pas seulement le site.
- Ecarter : images generees par IA (illustrations "trop belles", texte incruste), captures d'articles, logos.
- Domaines bloques : proposer l'ajout exact du domaine a l'environnement (update_environment), jamais de contournement.
- Fichiers dans `remotion/public/neon/ext_<id>/` (ignore par git : on ne committe pas les images de tiers).
- Avec credit, l'image fait 450 px de haut (sinon 520) pour ne pas toucher les sous-titres.

## Miniature + intro (facon Kai)
- `script.json` -> `thumb` : `{image, focus, kicker, lines:[{text, color: white|primary|badge|negative, size, font}], arrow}`.
  3 lignes max, une idee : l'interdit / la consequence. Couleurs de la MARQUE uniquement : mot cle en `primary`
  (neon), ligne d'appui en `secondary` (halo violet), le reste en blanc ; pastille = secondary + liseré primary.
  Pas de jaune/rouge en gros (badge/negative = petits accents). `kickerAlign` pour ne jamais masquer un visage. Verifier que la phrase dit bien la meme chose que l'astuce.
- `bash tools/neon/intro.sh <id>` : rend `out/neon/<id>_miniature.png` (couverture a uploader) et
  `out/neon/<id>_intro.mp4` (miniature 0,9 s -> flash blanc -> video). A lancer apres render.sh.

## Miniatures "premium" (test du 25/11, a valider par l'humain)
- `thumb.style` : `editorial` (DM Serif + italique, aligne a gauche), `cinema` (Oswald capitales espacees, filets),
  `minimal` (Inter 900 serre). Couleur de marque = degrade violet->cyan sur UNE ligne, pas de halo neon.
  Image sur les 2/3 du haut (une capture 16:9 en plein cadre vertical est trop zoomee).
- Tester plusieurs variantes sans toucher au projet : `npx remotion still neon-<id>-thumb f.png --props=variante.json`.

## Zone sure des miniatures (01/12, retour humain sur la grille TikTok)
- La grille du profil TikTok recadre la couverture au centre en 3:4 (y 240-1680 sur 1920) et le compteur de vues
  couvre le bas a gauche. Tout element utile entre y 300 et y 1490 (gabarits deja recales).
- Verifier avant livraison : `bash tools/neon/grid_preview.sh grille.png out/neon/<id>_miniature.png ...`.

## Miniatures "jeu video" (26/11, retour humain : rester dans le theme du jeu)
- Meme typo premium, habillage emprunte au jeu (generique, jamais de logo ni police Rockstar) :
  `mission` (Oswald centre, etoiles de recherche, minimap avec repere `?`, ligne `objective` facon HUD, `*mot*` surligne),
  `postcard` (DM Serif, tirage photo a bord blanc "Souvenir de Leonida", timbre `stamp` + tampon),
  `gps` (Inter 900, notification tel `notif:{app,text}`, repere `pin:{x,y,label}` + route pointillee).
- Miniature SANS mention de credit (retour humain 26/11) : ne pas mettre `thumb.credit`. Le credit reste dans la video.
- `gps` (notif telephone) valide par l'humain : a reutiliser sur une prochaine video.
- Les styles editorial/cinema/minimal restent dispo mais ont ete juges "hors theme jeu".

## Retention (01/12, stats TikTok : 28 % partent a 0:01, 3,9 % vont au bout)
- Plus d'intro miniature dans la video publiee : on poste `out/neon/<id>.mp4` et on livre `<id>_miniature.png` a part
  (l'humain la met en couverture sur TikTok). `intro.sh` sert seulement a rendre la miniature.
- 1re scene `"instant": true` : titre + carte complets des l'image 0, zoom lent. Voix des 0,0 s, 1re phrase = promesse.
- 1er titre = mots-cles de recherche (ex. "Portail Vice City 2002") ; idem en tete de description.
- CTA VOCAL AU MILIEU, juste avant la partie 3, coherent avec le moment (jamais "remets au debut" au milieu) :
  tuto dense -> "Enregistre la video, tu vas en avoir besoin en jeu" ; mystere -> "Abonne-toi, la partie trois c'est la plus folle".
  Scene dediee (carte stat) ; `"subscribe": true` (bouton Abonne-toi) seulement si le CTA est l'abonnement.
  Varier la formulation d'une video a l'autre (banque dans reference/variations.md).
- Pas de CTA vocal a la fin : la derniere phrase boucle sur la premiere ("Tout ca grace a..." -> "Ce portail..."), `tail` 0.25.
- `"subscribe_at": 0.3` : bouton "Abonne-toi" a l'ecran (sans voix) a 30 % de la duree. Duree : on garde 30-40 s.

## CTA de fin (30/11, remplace le 01/12 par la boucle ci-dessus)
- Pour un tuto a etapes : finir par "Si t'as pas compris, remets la video au debut. Et abonne-toi pour plus de secrets de GTA 6."
  (carte stat 🔁 "Remets au debut" puis carte createur). La question binaire reste possible pour les sujets mystere/debat.

## Transitions (26/11, retour humain : le whoosh bruit blanc etait trop fort)
- `script.json` -> `transition` : `air` (defaut, souffle feutre < 3,5 kHz), `synth` (nappe tonale + sub), `whoosh` (ancien).
- Sur une scene `flash`, seul le son de transition joue (plus d'impact empile). Flash = voile couleur de marque
  radial (max 45 %), plus de trame blanche. Cible : transition ~8-10 dB sous la voix.

## Divers
- Fonds : `backgrounds` accepte `{"image": "projects/<id>/img/x.jpg"}` (capture floutee) en plus de `{source, t}`.
- `whisper_model: "medium"` si Whisper decroche sur la fin d'une voix acceleree (hallucination type "Sous-titrage ST'501").

## Musique (03/12)
- Pistes maison (ElevenLabs Music, instrumentales, 60 s) dans `projects/_music/`, volumes calibres dans `volumes.json`
  (meme niveau effectif ~ -37 LUFS, ~22 dB sous la voix) :
  `synthwave_01` (neutre, easter eggs) 0.08 · `mystere_01` (enigmes, creatures, OVNI) 0.095 · `energie_01` (astuces, objets, argent) 0.07.
- Alterner : jamais la meme piste 2 videos de suite. Dans script.json : `"music": "projects/_music/<piste>.mp3", "music_volume": <volumes.json>`.

## Voix (01/12)
- Ne jamais faire DICTER une liste (touches, codes) : afficher la carte `sequence` 5-6 s complete et dire
  "Fais une capture d'ecran de ce tableau" (sert aussi de CTA du milieu).
- build.py raccourcit les pauses TTS > 0,35 s (`max_pause`) : un silence numerique de 0,7 s s'entend comme une coupure.
- Toujours relire la transcription finale : la TTS peut sauter une phrase entiere ou ajouter des mots ("L1 plus").

## Zones (1080x1920, ne pas deplacer sans raison)
Pastille partie y190-310 · titre neon y470-760 · carte y820 (badge y760), hauteur max ~550 ·
sous-titres bas a y1490 (1-3 mots, mot a venir en transparence) · grille synthwave y1540-1920.
Les images de carte sont plafonnees a 520 px de haut pour ne pas toucher les sous-titres.

## Pieges connus
- Une ancre trop courte ("pas", "un") accroche le mauvais mot : prendre 2 mots ou un mot rare.
- Whisper ecrit mal les marques ("Buckmy") : `caption_fixes`.
- Pas de musique fournie par defaut : sans piste, le rendu reste propre (voix + SFX) mais moins "energique".
- Rendre un projet a la fois (concurrency 2), verifier `df -h` avant un lot.

## Format « carte animée » (adopté le 2026-12-25, en 2D)
Format par défaut des prochains sujets avec un trajet sur la carte (secret, easter egg, collectible).
L'humain préfère la version 2D (SVG incliné) : ne PAS mettre `three: true` ni `gl`. La 3D reste dispo mais non utilisée.
Sous-titres plus bas sur ce format (paddingBottom 345). Exemple de référence : `projects/dexter/script.json`.
- `script.json` : `"layout": "map"`, `"map": {w, h, roads, water, fields,
  fences, buildings, trees, pois}` ; chaque scène porte `"map": {at, zoom, go, show, fx, mood, tilt}`.
  Exemple complet : `projects/oeufmap3d/script.json`. Code : `remotion/src/neon/Map3D.tsx` (3D) et `Map.tsx` (état partagé, 2D).
- La carte est calculée en code (aucune image IA) et n'est PAS la vraie géographie de Leonida :
  elle illustre un trajet, jamais de distances ou de positions précises affirmées.
- Texte écrit comme une histoire (une seule découverte, cause → effet, question finale à commenter),
  pas en liste « Un, deux, trois ». Captures du jeu dans le cadre flottant ; une étiquette par étape.
- Rendu 2D ~3 min pour 45 s. (3D : ~4 min en swangle.) Le light leak WebGL ne rend pas en swangle : ne pas l'utiliser.

## Vannes (gag) et bruitages — volume
- **02/01/2027, retour humain : PLUS DE BRUITAGES sur les vannes (« c'est nul »).** Tampon visuel + secousse seulement, pas de `sfx`.
  Les lignes ci-dessous ne servent que si l'humain redemande des bruitages.
- Bruitages Epidemic (via Higgsfield `download_sound_effect`, un téléchargement par son ET par vidéo) dans `remotion/public/neon/ext_<id>/sfx/`.
- Volume des bruitages de vanne : **0,12 à 0,15** (retour humain 2026-12-29 : 0,5–0,6 était beaucoup trop fort après normalisation -14 LUFS).
- Ajouter des `beats` (silence après la chute, 0,5–0,8 s) pour laisser le temps de rire.

## Virality Predictor Higgsfield — calibré le 2026-12-30, NON retenu comme filtre
- Gratuit (solde inchangé), max 16 s, ~6-10 min par analyse. Prédit une « activité cérébrale », pas des vues.
- Calibration : nicole (top, 3 257 vues) global 45 / hook 25 ; blindees1 (flop) 43 / 25 ; kraken 46 / 27.
  → ne sépare pas un top d'un flop : les vues dépendent surtout du sujet (intention de recherche, spoiler/guide).
- Signal constant sur les 3 : creux d'attention de 1 à 4 s (1re carte statique + zoom lent) = cohérent avec
  les 28 % de départs à 1 s. Action : changement d'image ou coupe vers 1 s, pas d'ouverture lente.

## Ouverture coupée (02/01/2027, contre le creux d'attention 1-4 s)
- `"opener"` dans script.json : 2 plans plein écran de vraies captures, coupes nettes, avant la carte.
  Ex. `[{"src":"neon/ext_x/a.jpg","focus":"45% 45%","until":1.0,"text":"Un Kraken géant"},{"src":"neon/ext_x/b.jpg","until":2.1,"zoom":1.35,"text":"dans GTA 6"}]`
- `text` = gros titre Bebas (lisible sans le son), visible dès l'image 0 sur le 1er plan. Pas de son sur les coupes.
- Ne pas remontrer la même capture dans la carte de la 1re scène : mettre une carte stat à la place.
