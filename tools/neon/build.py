#!/usr/bin/env python3
"""Fabrique un short au format neon a partir d'un dossier projet.

projects/<id>/
  brand.json    identite visuelle (couleurs, polices, nom, avatar, tags)
  script.json   texte de la voix off + scenes (titre, carte, ancre = mots qui declenchent la scene)
  voice_raw.*   voix off brute (enregistree ou TTS)

Etapes : voix accelere au debit cible -> transcription mot a mot -> calage des scenes sur
leurs ancres -> fonds floutes + images -> props Remotion. Rendu ensuite avec render.sh.
"""
import json, re, shutil, subprocess, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build_montage_data as bmd  # noqa: E402

PUBLIC = ROOT / "remotion" / "public"


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"echec : {' '.join(map(str, cmd))[:300]}\n{r.stderr[-1500:]}")
    return r.stdout


def duration(p):
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", p]))


def transcribe(audio, out, lang, model="small"):
    run([sys.executable, "-I", ROOT / "clip_pipeline.py", "transcribe", audio, "--out", out,
         "--model", model, "--lang", lang, "--device", "cpu", "--compute", "int8"])
    segs = json.loads((out / "transcript.json").read_text())
    words = [w for s in segs for w in s["words"] if w["w"]]
    # Whisper perd parfois un passage entier a la frontiere de ses fenetres de 30 s : tout trou > 2,5 s
    # entre deux mots (la voix off n'a pas de vrais silences aussi longs) est retranscrit seul puis reinsere.
    total = duration(audio)
    for w in words:  # un mot "etire" sur plusieurs secondes cache souvent le trou : on le raccourcit
        if w["end"] - w["start"] > 1.5:
            w["end"] = round(w["start"] + 0.35, 3)
    bounds =[0.0] + [x for w in words for x in (w["start"], w["end"])] + [total]
    holes = [(bounds[i], bounds[i + 1]) for i in range(0, len(bounds) - 1, 2) if bounds[i + 1] - bounds[i] > 2.5]
    for k, (a, b) in enumerate(holes):
        a0 = max(0.0, a - 1.0)  # un peu de contexte avant le trou aide whisper
        clip = out / f"hole{k}.wav"
        run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-ss", f"{a0:.3f}", "-to", f"{b + 0.05:.3f}", "-i", audio, clip])
        sub = out / f"hole{k}"
        run([sys.executable, "-I", ROOT / "clip_pipeline.py", "transcribe", clip, "--out", sub,
             "--model", model, "--lang", lang, "--device", "cpu", "--compute", "int8"])
        extra = [dict(w, start=round(w["start"] + a0, 3), end=round(w["end"] + a0, 3))
                 for s in json.loads((sub / "transcript.json").read_text()) for w in s["words"] if w["w"]]
        # On garde ce qui tombe dans le trou, en retirant les mots deja presents juste avant / juste apres
        # (le contexte ajoute fait souvent re-entendre le dernier mot connu).
        norm = lambda t: re.sub(r"[^\w]", "", t.lower())
        before = [norm(w["w"]) for w in words if w["end"] <= a + 0.01][-3:]
        after = [norm(w["w"]) for w in words if w["start"] >= b - 0.01][:2]
        extra = [w for w in extra if w["end"] > a - 0.3 and w["start"] < b - 0.05]
        prev = a - 0.02
        for w in extra:  # ordre strictement croissant et jamais avant le trou, sinon les sous-titres se melangent
            if w["start"] <= prev:
                w["start"] = round(prev + 0.02, 3); w["end"] = max(w["end"], round(w["start"] + 0.08, 3))
            prev = w["start"]
        while extra and norm(extra[0]["w"]) in before:
            extra.pop(0)
        while extra and norm(extra[-1]["w"]) in after:
            extra.pop()
        if extra:
            print(f"trou {a:.1f}-{b:.1f}s retranscrit : {' '.join(w['w'] for w in extra)[:80]}")
            words += extra
    return sorted(words, key=lambda w: w["start"])


def shorten_pauses(path, max_pause, keep=0.2, thresh_db=-45.0):
    """Ramene chaque silence > max_pause a `keep` secondes (fondus de 10 ms). Les pauses longues de la TTS
    sonnent comme des coupures quand il n'y a pas de musique dessous."""
    import wave
    import numpy as np
    with wave.open(str(path)) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, ch).astype(np.float32)
    hop = int(0.01 * sr)
    mono = x.mean(1)
    rms = np.array([np.sqrt((mono[i:i + hop] ** 2).mean() + 1e-9) for i in range(0, len(mono), hop)])
    quiet = 20 * np.log10(rms / 32768 + 1e-9) < thresh_db
    segs, i = [], 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            if (j - i) * hop / sr > max_pause and i > 0 and j < len(quiet):
                segs.append((i * hop, j * hop))
            i = j
        else:
            i += 1
    if not segs:
        return
    k, fade = int(keep * sr), int(0.01 * sr)
    out, pos = [], 0
    for a, b in segs:
        mid = a + k // 2
        out.append(x[pos:mid])
        pos = b - (k - k // 2)
    out.append(x[pos:])
    y = out[0]
    for seg in out[1:]:
        r = np.linspace(1, 0, fade)[:, None]
        y = np.concatenate([y[:-fade], y[-fade:] * r + seg[:fade] * (1 - r), seg[fade:]])
    with wave.open(str(path), "wb") as w:
        w.setnchannels(ch); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(np.clip(y, -32768, 32767).astype(np.int16).tobytes())
    print(f"pauses raccourcies : {len(segs)} (-{sum(b - a for a, b in segs) / sr - len(segs) * keep:.2f} s)")


def norm(w):
    w = unicodedata.normalize("NFKD", w.lower())
    w = "".join(c for c in w if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", w)


def apply_fixes(items, fixes):
    """Remplace des suites de mots mal entendues par le texte exact, sur le meme intervalle de temps."""
    for old, new in fixes:
        pat = [norm(x) for x in old.split()]
        i = 0
        while i <= len(items) - len(pat):
            if [norm(w["w"]) for w in items[i:i + len(pat)]] == pat:
                s, e = items[i]["s"], items[i + len(pat) - 1]["e"]
                toks = new.split(); step = (e - s) / len(toks)
                items[i:i + len(pat)] = [{"w": x, "s": s + k * step, "e": s + (k + 1) * step} for k, x in enumerate(toks)]
                i += len(toks)
            else:
                i += 1
    return items


def main(pid):
    P = ROOT / "projects" / pid
    script = json.loads((P / "script.json").read_text(encoding="utf-8"))
    brand = json.loads((P / "brand.json").read_text(encoding="utf-8"))
    lang = script.get("lang", "fr")
    pub = PUBLIC / "neon" / pid
    if pub.exists():
        shutil.rmtree(pub)
    (pub / "img").mkdir(parents=True)
    work = ROOT / "work" / "neon" / pid
    work.mkdir(parents=True, exist_ok=True)

    # 1) debit de parole : la reference tourne a ~320 mots/min ; on vise script["target_wpm"]
    raw = next(P.glob("voice_raw.*"))
    words = transcribe(raw, work / "raw", lang)
    span = words[-1]["end"] - words[0]["start"]
    wpm = len(words) / span * 60
    target = script.get("target_wpm", 290)
    tempo = max(1.0, min(1.45, target / wpm))
    voice = pub / "voice.wav"
    # Pauses de la TTS : tout silence > max_pause est ramene a ~0,2 s (un silence numerique de 0,7 s s'entend comme une coupure)
    mp = script.get("max_pause", 0.35)
    run(["ffmpeg", "-y", "-nostdin", "-i", raw, "-af", f"atempo={tempo:.4f}", "-ar", "48000", "-ac", "2", voice])
    if mp:
        shorten_pauses(voice, mp)
    print(f"voix : {wpm:.0f} mots/min -> x{tempo:.3f} -> ~{wpm*tempo:.0f} mots/min")

    # 2) mots horodates de la voix finale
    raw_words = transcribe(voice, work / "final", lang, script.get("whisper_model", "small"))
    # 2b) "temps de rire" : silence insere apres une chute ({"after": "moins", "pause": 0.9}), cherche dans l'ordre
    beats = script.get("beats", [])
    if beats:
        import wave
        import numpy as np
        with wave.open(str(voice)) as w:
            sr, ch = w.getframerate(), w.getnchannels()
            x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, ch)
        cuts, pos = [], 0
        for b in beats:
            key = norm(b["after"])
            k = next((i for i in range(pos, len(raw_words)) if norm(raw_words[i]["w"]).startswith(key)), None)
            if k is None:
                sys.exit(f"beat introuvable : '{b['after']}'")
            cuts.append((raw_words[k]["end"] + 0.04, b.get("pause", 0.8)))
            pos = k + 1
        parts, last, shift = [], 0, 0.0
        for t, p in cuts:
            i = int((t + 0) * sr)
            parts += [x[last:i], np.zeros((int(p * sr), ch), np.int16)]
            last = i
        parts.append(x[last:])
        with wave.open(str(voice), "wb") as w:
            w.setnchannels(ch); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes(np.concatenate(parts).tobytes())
        for wd in raw_words:  # decale les mots qui suivent chaque silence
            d = sum(p for t, p in cuts if wd["start"] >= t)
            wd["start"] = round(wd["start"] + d, 3); wd["end"] = round(wd["end"] + d, 3)
        print(f"temps de rire : {len(cuts)} silence(s), +{sum(p for _, p in cuts):.1f} s")
    items = [{"w": w["w"], "s": w["start"] * 1000, "e": max(w["end"], w["start"] + 0.07) * 1000} for w in raw_words]
    items = apply_fixes(bmd.merge_elisions(items), script.get("caption_fixes", []))
    words = [{"w": it["w"], "start": it["s"] / 1000, "end": it["e"] / 1000} for it in items]
    vdur = duration(voice)
    total = round(vdur + script.get("tail", 0.8), 3)

    # 3) calage des scenes : chaque ancre est cherchee apres la precedente
    toks = [norm(w["w"]) for w in words]
    pos, scenes = 0, []
    for i, sc in enumerate(script["scenes"]):
        if i == 0:
            start = 0.0
        else:
            pat = [norm(x) for x in sc["anchor"].split()]
            # correspondance par prefixe : 'abonne' trouve 'abonne-toi', 'jet' trouve 'jetski'
            hit = next((k for k in range(pos, len(toks) - len(pat) + 1)
                        if all(toks[k + j] == p or (len(p) >= 5 and toks[k + j].startswith(p))
                               for j, p in enumerate(pat))), None)
            if hit is None:
                sys.exit(f"ancre introuvable apres le mot {pos} : '{sc['anchor']}'\n"
                         f"texte entendu : {' '.join(w['w'] for w in words[pos:pos+40])}")
            pos = hit + len(pat)
            start = max(0.0, words[hit]["start"] - sc.get("lead", 0.08))
        ch = sc["chapter"] if "chapter" in sc else (scenes[-1]["chapter"] if scenes else 0)  # herite du chapitre precedent
        scenes.append({**{k: v for k, v in sc.items() if k not in ("anchor", "lead", "bg")}, "chapter": ch, "start": round(start, 3), "_bg": sc.get("bg")})
    for i, sc in enumerate(scenes):
        sc["end"] = scenes[i + 1]["start"] if i + 1 < len(scenes) else total

    # 4) images de cartes extraites des sources (frame nette sur fond flou)
    for i, sc in enumerate(scenes):
        card = sc.get("card") or {}
        if card.get("type") == "image" and "frame" in card:
            fr = card.pop("frame")
            dst = pub / "img" / f"s{i}.jpg"
            run(["ffmpeg", "-y", "-nostdin", "-ss", fr["t"], "-i", ROOT / fr["source"], "-frames:v", "1",
                 "-vf", "crop=ih*4/3:ih,scale=800:-2", "-q:v", "3", dst])
            card["src"] = f"neon/{pid}/img/{dst.name}"

    # 5) fonds : un plan flou par groupe de scenes consecutives sur la meme source
    bgs, cur = [], None
    for sc in scenes:
        b = sc.pop("_bg")
        if b is None:
            b = cur["idx"] if cur else 0
        if cur and cur["idx"] == b:
            cur["to"] = sc["end"]
        else:
            cur = {"idx": b, "from": sc["start"], "to": sc["end"]}
            bgs.append(cur)
    backgrounds = []
    rt = script.get("retime")
    if rt:
        # Video source recalee sur la voix : chaque segment source [a, b] dure jusqu'a l'ancre suivante.
        # Vitesse limitee a x0,67-x1,5 ; au-dela on coupe la fin du segment (trop long) ou on fige la
        # derniere image (trop court). Les sous-titres incrustes de la source sont floutes (bande "band").
        segs, posw, targets = rt["segments"], 0, []
        for k, sg in enumerate(segs):
            if k == 0:
                targets.append(0.0); continue
            pat = [norm(x) for x in sg["anchor"].split()]
            hit = next((i for i in range(posw, len(toks) - len(pat) + 1)
                        if all(toks[i + j] == p or (len(p) >= 5 and toks[i + j].startswith(p)) for j, p in enumerate(pat))), None)
            if hit is None:
                sys.exit(f"retime : ancre introuvable '{sg['anchor']}'")
            posw = hit + len(pat)
            targets.append(max(0.0, words[hit]["start"] - 0.05))
        targets.append(total)
        y0, y1 = rt.get("band", [0, 0])
        tmp = work / "retime"; tmp.mkdir(exist_ok=True)
        parts = []
        for k, sg in enumerate(segs):
            a, b = sg["src"]; tgt = targets[k + 1] - targets[k]
            r = tgt / (b - a)
            if r < 0.667:
                b = a + tgt / 0.667; r = 0.667
            pad = 0.0
            if r > 1.5:
                pad = tgt - (b - a) * 1.5; r = 1.5
            vf = f"trim={a}:{b},setpts={r:.4f}*(PTS-STARTPTS)"
            if y1 > y0:
                vf += f",split[m][c];[c]crop=iw:{y1 - y0}:0:{y0},boxblur=22:3[bl];[m][bl]overlay=0:{y0}"
            vf += f",scale=1080:1920,fps=30" + (f",tpad=stop_mode=clone:stop_duration={pad:.3f}" if pad > 0 else "")
            out = tmp / f"p{k:02d}.mp4"
            run(["ffmpeg", "-y", "-nostdin", "-i", ROOT / rt["source"], "-an", "-filter_complex", vf, "-t", f"{tgt:.3f}",
                 "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", out])
            parts.append(out)
            print(f"segment {k} : source {a:.1f}-{b:.1f}s -> {tgt:.1f}s (x{1 / r:.2f}{', fige ' + format(pad, '.1f') + 's' if pad else ''})")
        lst = tmp / "list.txt"
        lst.write_text("".join(f"file '{p}'\n" for p in parts))
        dst = pub / "bg0.mp4"
        run(["ffmpeg", "-y", "-nostdin", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", dst])
        backgrounds = [{"src": f"neon/{pid}/bg0.mp4", "from": 0, "to": total}]
        bgs = []
    for k, g in enumerate(bgs):
        src = script["backgrounds"][g["idx"]]
        dst = pub / f"bg{k}.mp4"
        d = g["to"] - g["from"] + 0.2
        # source video (+ t) ou image fixe (fond flou d'une capture d'article)
        inp = (["-loop", "1", "-framerate", "30", "-i", ROOT / src["image"]] if "image" in src
               else ["-ss", src["t"], "-i", ROOT / src["source"]])
        run(["ffmpeg", "-y", "-nostdin", *inp, "-t", f"{d:.3f}", "-an",
             "-vf", "scale=-2:1920,crop=1080:1920,gblur=sigma=26,eq=brightness=-0.10:saturation=1.15,fps=30",
             "-c:v", "libx264", "-crf", "22", "-preset", "veryfast", "-pix_fmt", "yuv420p", dst])
        backgrounds.append({"src": f"neon/{pid}/{dst.name}", "from": round(g["from"], 3), "to": round(g["to"], 3)})

    # 6) sous-titres : pages de 3 mots max
    bmd.MAX_WORDS_PER_PAGE = 3
    caps = bmd.paginate(items)
    (pub / "captions.json").write_text(json.dumps(caps, ensure_ascii=False))

    # 7) props + registre des compositions
    props = {"brand": brand, "scenes": scenes, "backgrounds": backgrounds, "voice": f"neon/{pid}/voice.wav",
             "captions": f"neon/{pid}/captions.json", "sfx": script.get("sfx", True), "transition": script.get("transition", "air"), **({"subscribeAt": script["subscribe_at"]} if "subscribe_at" in script else {}), "layout": script.get("layout", "card"), "durationInSeconds": total}
    if script.get("thumb"):
        props["thumb"] = script["thumb"]
    if script.get("opener"):  # plans plein ecran coupes avant la 1re scene (creux 1-4 s)
        props["opener"] = script["opener"]
    if script.get("map"):  # layout "map" : carte dessinee en code (aucune image generee)
        props["map"] = script["map"]
    if script.get("music"):
        mdst = pub / "music" / Path(script["music"]).name
        mdst.parent.mkdir(exist_ok=True)
        shutil.copy2(ROOT / script["music"], mdst)
        props["music"] = f"neon/{pid}/music/{mdst.name}"
        props["musicVolume"] = script.get("music_volume", 0.18)
    reg = PUBLIC / "neon" / "projects.json"
    projects = [p for p in json.loads(reg.read_text()) if p["id"] != f"neon-{pid}"]
    projects.append({"id": f"neon-{pid}", "props": props})
    reg.write_text(json.dumps(projects, ensure_ascii=False, indent=1))
    print(f"{len(scenes)} scenes, {len(backgrounds)} fonds, {total:.1f}s -> composition neon-{pid}")
    for s in scenes:
        print(f"  {s['start']:6.2f}-{s['end']:6.2f}  ch{s.get('chapter', 0)}  {s.get('title', '')!s:28.28}  {(s.get('card') or {}).get('type', '')}")


if __name__ == "__main__":
    main(sys.argv[1])
