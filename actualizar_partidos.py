#!/usr/bin/env python3
"""Reúne los partidos de las fuentes abiertas y los guarda en partidos.js.
Uso (en un Mac):  python3 actualizar_partidos.py
Fuentes: PDF de División de Honor Juvenil (rfef.es) y calendario público de Madrid (rffm.es).
Si una fuente falla se conservan sus partidos anteriores y se anota el fallo."""
import concurrent.futures, datetime, json, os, re, subprocess, tempfile, time, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(AQUI, "partidos.js")
TEMPORADA_MADRID = "22"  # 2026-2027
PDF = "https://rfef.es/sites/default/files/2026-07/DHJ_Calendario_Grupo_%d.pdf"
# Los códigos de equipo de la RFEF empiezan por el número de la federación territorial.
FED = {1: "Cataluña", 2: "C. Valenciana", 3: "Galicia", 5: "Madrid", 6: "Andalucía", 7: "Asturias", 9: "Aragón", 10: "Murcia",
       11: "Baleares", 12: "Navarra", 13: "Ceuta", 14: "Canarias", 15: "Canarias", 16: "Castilla y León", 17: "Extremadura",
       18: "Cantabria", 19: "La Rioja", 20: "Castilla-La Mancha", 21: "Melilla", 24: "País Vasco"}
EDADES = ("Juvenil", "Cadete", "Infantil", "Alevín")
CLAVE = {"Alevín": "ALEV"}  # la federación lo escribe con y sin tilde


def edad_de(nombre):
    return next((e for e in EDADES if CLAVE.get(e, e.upper()) in nombre.upper()), None)


def bonito(nombre):
    nombre = nombre.capitalize()
    for mal, bien in (("alevin", "alevín"), ("division ", "división "), ("autonomica", "autonómica"), ("f-7", "F-7")):
        nombre = nombre.replace(mal, bien)
    return nombre

JXA = ("ObjC.import('PDFKit');function run(a){return ObjC.unwrap($.PDFDocument.alloc"
       ".initWithURL($.NSURL.fileURLWithPath(a[0])).string)}")


def bajar(url):
    time.sleep(0.3)  # sin prisas: no cargar las webs de las federaciones
    pet = urllib.request.Request(url, headers={"User-Agent": "calendario-scouting/0.1"})
    with urllib.request.urlopen(pet, timeout=40) as r:
        return r.read()


def iso(f):
    d, m, a = f.split("-")
    return f"{a}-{m}-{d}"


def limpio(s):
    return re.sub(r"\s+", " ", s).strip()


def honor_juvenil():
    res = []
    for g in range(1, 8):
        with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
            f.write(bajar(PDF % g)); f.flush()
            txt = subprocess.run(["osascript", "-l", "JavaScript", "-e", JXA, f.name],
                                 capture_output=True, text=True, check=True).stdout
        eq = {limpio(n): int(c) // 100000 for n, c in re.findall(r"\d+\.- (.+?) \((\d{6,7})\)", txt)}
        fecha = jor = None
        antes = len(res)
        for l in map(limpio, txt.splitlines()):
            m = re.match(r"Jornada (\d+) \((\d\d-\d\d-\d{4})\)", l)
            if m:
                jor, fecha = int(m[1]), iso(m[2]); continue
            if not fecha or " - " not in l:
                continue
            for local in eq:
                if l.startswith(local + " - ") and l[len(local) + 3:] in eq:
                    vis = l[len(local) + 3:]
                    res.append(dict(id=f"dhj{g}-{jor}-{list(eq).index(local)}", z=FED[eq[local]], e="Juvenil",
                                    s="M", c="División de Honor Juvenil", g=f"Grupo {g}", j=jor, d=fecha, h="", l=local, v=vis, p=""))
                    break
        n = len(eq)
        if len(res) - antes != n * (n - 1):
            raise ValueError(f"grupo {g}: {len(res) - antes} partidos para {n} equipos")
    return res


def grupo_madrid(t):
    comp, gr = t
    h = bajar("https://www.rffm.es/competicion/calendario?temporada=%s&tipojuego=%s&competicion=%s&grupo=%s"
              % (TEMPORADA_MADRID, comp["juego"], comp["codigo"], gr["codigo"])).decode("utf8")
    cal = json.loads(re.search(r'id="__NEXT_DATA__"[^>]*>(.*?)</script>', h, re.S)[1])["props"]["pageProps"]["calendar"]
    nombre = limpio(comp["nombre"])
    edad = edad_de(nombre)
    res = []
    for r in (cal or {}).get("rounds") or []:
        m = re.search(r"\d\d-\d\d-\d{4}", r["jornada"])
        for x in r.get("equipos") or []:
            f = x.get("fecha") or (m and m[0])
            if not (f and x.get("equipo_local") and x.get("equipo_visitante")):
                continue  # descansos
            hora = x.get("hora") or ""
            res.append(dict(id="mad" + (x.get("codacta") or f"{gr['codigo']}-{r['codjornada']}-{x['codigo_equipo_local']}"),
                            z="Madrid", e=edad, s="F" if "FEMENINO" in nombre else "M", c=bonito(nombre),
                            g=limpio(gr["nombre"]).capitalize(), j=int(r["codjornada"]), d=iso(f),
                            h="" if hora == "00:00" else hora, l=limpio(x["equipo_local"]), v=limpio(x["equipo_visitante"]),
                            p=limpio(x.get("campo") or "")))
    return res


def madrid():
    lista = lambda juego: [dict(c, juego=juego) for c in json.loads(
        bajar(f"https://www.rffm.es/api/competitions?temporada={TEMPORADA_MADRID}&tipojuego={juego}")) if edad_de(c["nombre"])]
    # Fútbol 11 (juego 1): todo. En alevín es solo de segundo año.
    # Fútbol 7 (juego 2): solo alevín femenino, donde juegan las de segundo año (no hay liga femenina de fútbol 11).
    # El alevín F-7 mixto junta primer y segundo año sin separarlos: no se recoge.
    comps = lista(1) + [c for c in lista(2) if edad_de(c["nombre"]) == "Alevín" and "FEMENINO" in c["nombre"].upper()]
    grupos = [(c, g) for c in comps for g in json.loads(bajar(f"https://www.rffm.es/api/groups?competicion={c['codigo']}"))]
    with concurrent.futures.ThreadPoolExecutor(3) as ex:  # solo 3 a la vez
        partes = list(ex.map(grupo_madrid, grupos))
    print("madrid:", len(grupos), "grupos;", sum(not p for p in partes), "sin calendario publicado")
    res = [x for p in partes for x in p]
    if not res:
        raise ValueError("sin partidos")
    return res


def compacto(ps):
    """Listas en vez de textos repetidos, para que la página cargue rápido."""
    eq, ca, gr = {}, {}, {}
    ix = lambda d, k: d.setdefault(k, len(d))
    filas = [[x["id"], ix(gr, (x["e"], x["s"], x["c"], x["g"])), x["z"], x["j"], x["d"], x["h"],
              ix(eq, x["l"]), ix(eq, x["v"]), ix(ca, x["p"])] for x in ps]
    return dict(equipos=list(eq), campos=list(ca), grupos=[list(g) for g in gr], partidos=filas)


def main():
    viejo = {"fuentes": {}}
    if os.path.exists(SALIDA):
        viejo = json.loads(open(SALIDA, encoding="utf8").read().split("=", 1)[1].rstrip().rstrip(";"))
    ahora = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    out = {"fuentes": {}}
    for clave, fn in (("rfef", honor_juvenil), ("madrid", madrid)):
        try:
            out["fuentes"][clave] = dict(ok=True, actualizado=ahora, **compacto(fn()))
        except Exception as e:
            print("FALLO", clave, repr(e))
            out["fuentes"][clave] = {**viejo["fuentes"].get(clave, dict(actualizado="", equipos=[], campos=[], grupos=[], partidos=[])), "ok": False}
    tmp = SALIDA + ".tmp"
    with open(tmp, "w", encoding="utf8") as f:
        f.write("window.PARTIDOS=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    os.replace(tmp, SALIDA)
    for k, v in out["fuentes"].items():
        print(k, "ok" if v["ok"] else "fallo", len(v["partidos"]))


if __name__ == "__main__":
    main()
