"""Builds the app's card data and script bundle for Edison Format.

Output (public/data/): cards.json (compact card table), scripts.json (Lua sources by file
name), strings.json (EDOPro system strings, counters).
"""
import json, os, sys
from pathlib import Path
sys.path.insert(0, "/home/claude/ygo-edison/src")
os.environ.setdefault("YGO_MODE", "edison")
from ygo_judge.cards import CardDB, SCRIPT_FOLDERS, TYPE_TOKEN, normalize, EDISON_FUNCTIONAL_ERRATA

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/claude/app/public/data")
db = CardDB()

# Italian names/texts from YGOJSON, keyed by password.
it = {}
for c in json.load(open("/home/claude/vendor/ygojson-data/cards.json")):
    t = c.get("text", {}).get("it")
    if not t:
        continue
    for pw in c.get("passwords") or []:
        digits = "".join(ch for ch in pw.split("<")[0] if ch.isdigit())
        if not digits:
            continue
        it[int(digits)] = (t.get("name", ""), t.get("effect", "") + (("\n" + t["pendEffect"]) if t.get("pendEffect") else ""))

pool = {c: v["status"] for c, v in db.pool.items()}
include = set()
for code, card in db.cards.items():
    base = card.alias if card.alias and db.cards.get(card.alias) and db.cards[card.alias].name == card.name else code
    if pool.get(base) in ("legal", "uncertain") or card.type & TYPE_TOKEN:
        include.add(code)

# Pre-errata versions used in Edison: every name the DB now maps to a "(Pre-Errata)" card.
preerrata = {}
for name in EDISON_FUNCTIONAL_ERRATA:
    for c in db.by_name.get(normalize(name), [])[:1]:
        if c.name.endswith("(Pre-Errata)"):
            preerrata[c.code] = c.alias
            include.add(c.code)

cards = {}
for code in sorted(include):
    c = db.cards[code]
    base = preerrata.get(code) or (c.alias if c.alias and db.cards.get(c.alias) and db.cards[c.alias].name == c.name else code)
    name_it, text_it = it.get(base, ("", ""))
    name_en = c.name.replace(" (Pre-Errata)", "")
    lim = db.banlist.get(base, {}).get("limit")
    cards[code] = [
        c.alias, list(c.setcodes), c.type, c.level, c.lscale, c.rscale, c.attribute, c.race, c.atk, c.defense, c.link_marker,
        name_en, name_it, c.text, "" if code in preerrata else text_it,
        [s for s in c.strings] if any(c.strings) else [],
        3 if lim is None else lim, pool.get(base, "token"), 1 if code in preerrata else 0, base,
    ]

# Scripts: libraries at the root, every included card's script, our Edison overrides.
root = db.scripts
scripts = {p.name: p.read_text(encoding="utf-8", errors="replace") for p in root.glob("*.lua")}
missing = 0
for code in include:
    name = f"c{code}.lua"
    src = db.script(name)
    if src is None:
        missing += 1
        continue
    scripts[name] = src.decode("utf-8", errors="replace")
for p in db.edison_scripts.glob("*.lua"):  # overrides, library ones included (proc_spirit, proc_union)
    scripts[p.name] = p.read_text(encoding="utf-8")

system = {str(k): v for k, v in db.system.items()}
system.update(json.load(open(Path(__file__).with_name("strings_it.json"))))  # Italian texts for the common prompts
strings = {"system": system, "counter": db.counters, "victory": db.victory}
OUT.mkdir(parents=True, exist_ok=True)
json.dump({"fields": ["alias", "setcodes", "type", "level", "lscale", "rscale", "attribute", "race", "atk", "def", "link",
                      "name_en", "name_it", "text_en", "text_it", "strings", "limit", "pool", "preerrata", "base"],
           "cards": cards}, open(OUT / "cards.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(scripts, open(OUT / "scripts.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(strings, open(OUT / "strings.json", "w"), ensure_ascii=False, separators=(",", ":"))
no_it = sum(1 for v in cards.values() if not v[12] and v[17] != "token")
print(f"cards {len(cards)}  scripts {len(scripts)} (missing {missing})  pre-errata {len(preerrata)}  without Italian name {no_it}")
