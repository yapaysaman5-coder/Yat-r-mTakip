"""Step 5 of the "ucuzluk" research: what the app ships.

1. The pools of the systems that passed 4b (BIST: A, ABD: C; 2+2-year window), thinned to one
   row per week (the week's last trading day) and rounded, so they fit in the app.
2. A check that the thinning changes nothing that matters: the 4b exam is run again with the
   thinned pool and compared with the full one (AUC, Brier, agreement of levels).
3. The levels (kademe): fixed cut-offs on the model's p, written before this was run; for each,
   how many exam weeks fell there and how many of them really turned out dips.
4. Test fixtures for the app's TypeScript: a few assets' closes and what Python answers for
   them week by week, so the app's numbers can be checked against these exactly.

Run after exam2y.py:  python3 scripts/research/ucuzluk/export.py
Writes src/science/ucuzluk/pools.ts, src/science/ucuzluk/__tests__/fixtures/*.json and
docs/arastirma/ucuzluk/05-gosterge.md.
"""

from __future__ import annotations

import base64
import copy
import json
from pathlib import Path

import numpy as np
import pandas as pd

import model as mdl
from definitions import OUT, load, pct
from exam import exam_walk, relabel
from measures import fmt
from model import Asset, auc_cand, day_no, load_group, rng, scored, skill, summary_row

H = 730
SYSTEMS = {"bist": ("A", "ham", None), "us": ("C", "olcekli4y", "us2")}
CUTS = [0.10, 0.30, 0.50]  # fixed before running: Düşük < 10% ≤ Orta < 30% ≤ Yüksek < 50% ≤ Çok yüksek
LEVELS = ["Düşük", "Orta", "Yüksek", "Çok yüksek"]
Q_RANK, Q_LOG, Q_VOL = 10000, 4000, 10000
NA = -32768
ROOT = Path(__file__).resolve().parents[3]
APP = ROOT / "src/science/ucuzluk"
FIXTURES = APP / "__tests__/fixtures"
# Fixture assets: (group, key, first date kept). One in the pool, two never in it.
FIXTURE_ASSETS = [("bist", "XU100", None), ("bist", "KCHOL", None), ("us", "US_Manuf", "1995-01-01")]


def level_of(p: float) -> int:
    return int(np.searchsorted(CUTS, p, side="right"))


def quantize(a: Asset) -> Asset:
    b = copy.copy(a)
    raw = a.raw.copy()
    raw[:, 0] = np.round(raw[:, 0] * Q_RANK) / Q_RANK
    raw[:, 1:] = np.round(raw[:, 1:] * Q_LOG) / Q_LOG
    b.raw = raw
    b.vol = np.round(a.vol * Q_VOL) / Q_VOL
    return b


def thinned(dev: list[Asset]) -> list[Asset]:
    """Rounded, and only the week's last trading day keeps its label (so only it enters the pool)."""
    out = []
    for a in dev:
        b = quantize(a)
        keep = np.zeros(len(a.dates), dtype=bool)
        keep[mdl.weekly(a)] = True
        b.label = np.where(keep, a.label, np.nan)
        out.append(b)
    return out


def b64(arr: np.ndarray) -> str:
    return base64.b64encode(arr.astype(arr.dtype.newbyteorder("<")).tobytes()).decode()


def i16(values: np.ndarray, scale: float) -> np.ndarray:
    q = np.where(np.isnan(values), NA, np.round(values * scale))
    assert q[q != NA].min() > NA and q.max() <= 32767, (q.min(), q.max())
    return q.astype(np.int16)


def export_pool(group: str, thin: list[Asset], variant: str) -> dict:
    mdl.HORIZON = H
    pool = mdl.build_pool(thin, variant)
    mdl.HORIZON = 365
    raw = np.empty((len(pool.y), 5))
    vol = np.empty(len(pool.y))
    for k in range(len(pool.y)):
        a = thin[int(pool.asset[k])]
        j = int(np.searchsorted(day_no(a.dates), pool.day[k]))
        raw[k], vol[k] = a.raw[j], a.vol[j]
    assert pool.day.min() > -32768 and pool.day.max() < 32767
    return {
        "group": group,
        "variant": variant,
        "horizon": H,
        "rows": int(len(pool.y)),
        "assets": [a.title for a in thin],
        "day": b64(pool.day.astype(np.int16)),
        "asset": b64(pool.asset.astype(np.uint8)),
        "y": b64(pool.y.astype(np.uint8)),
        "rank": b64(i16(raw[:, 0], Q_RANK)),
        "ma2y": b64(i16(raw[:, 1], Q_LOG)),
        "ddath": b64(i16(raw[:, 2], Q_LOG)),
        "r12m": b64(i16(raw[:, 3], Q_LOG)),
        "ma4y": b64(i16(raw[:, 4], Q_LOG)),
        "vol": b64(i16(vol, Q_VOL)),
    }


def levels_table(df: pd.DataFrame) -> list[dict]:
    s = scored(df)
    lv = np.array([level_of(p) for p in s["p"]])
    out = []
    for k, name in enumerate(LEVELS):
        part = s[lv == k]
        out.append(
            {
                "name": name,
                "weeks": int(len(part)),
                "periods": int(len(np.unique(part["day"] // mdl.BLOCK))),
                "dip": float(part["y"].mean()) if len(part) else None,
            }
        )
    return out


def fixture(group: str, key: str, since: str | None, thin: list[Asset], variant: str) -> dict:
    if group == "bist":
        d, c = load(key)
        fd, fx = load("USDTRY")
        idx = np.searchsorted(fd, d, side="right") - 1
        ok = idx >= 0
        ud, uc = d[ok], c[ok] / fx[idx[ok]]
        inputs = {"dates": [str(x)[:10] for x in d], "closes": c.tolist(), "usdDates": [str(x)[:10] for x in fd], "usd": fx.tolist()}
    else:
        d, c = load(key)
        keep = d >= np.datetime64(since) if since else np.ones(len(d), dtype=bool)
        ud, uc = d[keep], c[keep]
        inputs = {"dates": [str(x)[:10] for x in ud], "closes": uc.tolist()}
    a = Asset(key, mdl.title_of(group, key), group, ud, uc)
    r = exam_walk(thin, [a], variant, H)
    weeks = []
    for _, row in r.df.iterrows():
        j = int(row["i"])
        weeks.append(
            {
                "date": str(a.dates[j])[:10],
                "raw": [None if np.isnan(v) else float(v) for v in a.raw[j]],
                "vol": None if np.isnan(a.vol[j]) else float(a.vol[j]),
                "p": None if np.isnan(row["p"]) else float(row["p"]),
                "base": None if np.isnan(row["base"]) else float(row["base"]),
                "picks": [] if row["picks"] is None else [int(x) for x in row["picks"]],
            }
        )
    return {"group": group, "key": key, **inputs, "weeks": weeks}


def main() -> None:
    APP.mkdir(parents=True, exist_ok=True)
    FIXTURES.mkdir(parents=True, exist_ok=True)
    pools, checks, tables, thins = {}, {}, {}, {}
    for g, (code, variant, split) in SYSTEMS.items():
        dev, _ = load_group(g, "dev", split)
        ex, _ = load_group(g, "exam", split)
        dev, ex = relabel(dev, H), relabel(ex, H)
        thin = thinned(dev)
        thins[g] = thin
        full = exam_walk(dev, ex, variant, H)
        small = exam_walk(thin, ex, variant, H)
        a, b = scored(full.df), scored(small.df)
        both = full.df.merge(small.df, on=["asset", "i"], suffixes=("", "_t"))
        both = both[both["p"].notna() & both["p_t"].notna()]
        same = np.mean([level_of(x) == level_of(y) for x, y in zip(both["p"], both["p_t"])])
        checks[g] = {
            "full": summary_row(full.df),
            "thin": summary_row(small.df),
            "same_level": float(same),
            "max_dp": float(np.abs(both["p"] - both["p_t"]).max()),
            "mean_dp": float(np.abs(both["p"] - both["p_t"]).mean()),
            "weeks": int(len(both)),
            "full_n": len(a),
            "thin_n": len(b),
        }
        tables[g] = levels_table(small.df)
        pools[g] = export_pool(g, thin, variant)
        print(g, "checked", checks[g]["same_level"], pools[g]["rows"])
    write_pools(pools, tables, checks)
    for g, key, since in FIXTURE_ASSETS:
        f = fixture(g, key, since, thins[g], SYSTEMS[g][1])
        (FIXTURES / f"{key}.json").write_text(json.dumps(f, separators=(",", ":")))
        print("fixture", key, len(f["weeks"]))
    write_report(pools, tables, checks)


def write_pools(pools: dict, tables: dict, checks: dict) -> None:
    lines = [
        "// Generated by scripts/research/ucuzluk/export.py — do not edit by hand.",
        "// The thinned pools of the systems that passed the 2+2-year exam (docs/arastirma/ucuzluk/04b-sinav-2y.md).",
        "import type { PoolData } from './pool';",
        "",
        f"export const SCALE = {{ rank: {Q_RANK}, log: {Q_LOG}, vol: {Q_VOL}, missing: {NA} }} as const;",
        f"export const CUTS = {json.dumps(CUTS)} as const;",
        "",
    ]
    for g, p in pools.items():
        e = checks[g]["thin"]
        exam = {
            "auc": round(e["auc"], 3),
            "aucLo": round(e["auc_lo"], 3),
            "aucHi": round(e["auc_hi"], 3),
            "brier": round(e["bss"], 3),
            "brierRank": round(e["gate_bss"], 3),
        }
        body = {**p, "levels": tables[g], "exam": exam}
        lines.append(f"export const POOL_{g.upper()}: PoolData = {json.dumps(body, ensure_ascii=False)};")
        lines.append("")
    (APP / "pools.ts").write_text("\n".join(lines))


ADDENDUM = """
## Uygulamadaki panel, iki sınav varlığında

Havuzun hiç görmediği iki varlıkta uygulamanın göstereceği panel (Python'un cevapları; uygulamanın
TypeScript hesabı bunlarla birebir aynı, `src/science/ucuzluk/__tests__`). Yeşil şeritler sonradan
gerçekten 2+2 yıllık dip çıkan günler; son 2 yılın sonucu henüz belli değil.

![KCHOL](img/05-kchol.jpg)

![ABD imalat](img/05-us_manuf.jpg)

## Uygulamadaki hesap

- Havuz `src/science/ucuzluk/pools.ts` (bu betiğin yazdığı, base64 tamsayı dizileri).
- Ölçüler `features.ts`: pandas'ın takvim pencereleri (`365D`, `730D`, `1460D`) birebir.
- Model `model.py`'deki gibi aylık yürüyen havuz, ama telefonda her hafta tüm satırları taramamak
  için k-d ağacında en yakından uzağa arama; aynı komşuları aynı sırayla bulur. Ayın ortalama ve
  sapması birikimli toplamlardan; böylece her hafta ayrı hesaplanır ve en yeni haftalar önce gelir.
- Test: XU100 ve KCHOL (dolar), ABD imalat; her haftanın ölçüleri 1e-9 içinde, 20 komşusu ve p
  birebir aynı.
"""


def write_report(pools: dict, tables: dict, checks: dict) -> None:
    title = {"bist": "BIST ($), A", "us": "ABD, C"}
    L = [
        "# Ucuzluk araştırması — 5. adım: uygulamaya giden gösterge",
        "",
        "_`scripts/research/ucuzluk/export.py` ile üretildi. Yatırım tavsiyesi değildir._",
        "",
        "Tasarım kararları: [05-tasarim.md](05-tasarim.md). Bu dosya, uygulamaya gömülen havuzun 4b'de",
        "sınanan sistemle aynı sonucu verdiğini ve kademelerin sınavda ne anlama geldiğini gösterir.",
        "",
        "## İnceltilmiş havuz aynı sonucu veriyor mu?",
        "",
        "Telefona sığması için havuz günlük değil haftalık satırlardan (haftanın son işlem günü) ve",
        f"yuvarlanmış sayılardan (sıra 1/{Q_RANK}, logaritmik ölçüler 1/{Q_LOG}, oynaklık 1/{Q_VOL}) oluşuyor.",
        "4b sınavı bu havuzla yeniden çalıştırıldı:",
        "",
        "| Piyasa | Havuz | Satır | Brier becerisi | Adaylar içinde AUC (%90) | Aynı kademe | En büyük / ortalama p farkı |",
        "|---|---|---|---|---|---|---|",
    ]
    for g in SYSTEMS:
        c = checks[g]
        for name, r in (("günlük (4b)", c["full"]), ("haftalık, uygulamadaki", c["thin"])):
            extra = f"%{round(c['same_level'] * 100)} ({c['weeks']} hafta) | {fmt(c['max_dp'])} / {fmt(c['mean_dp'])}" if name.startswith("haftalık") else "— | —"
            rows = "—" if name.startswith("günlük") else f"{pools[g]['rows']:,}".replace(",", ".")
            L.append(f"| {title[g]} | {name} | {rows} | {fmt(r['bss'])} | **{fmt(r['auc'])}** ({rng(r['auc_lo'], r['auc_hi'])}) | {extra} |")
    L += [
        "",
        "## Kademeler: sınav varlıklarında ne anlama geliyor?",
        "",
        "Sınırlar modelin iç değeri p üzerinden, bu tablo görülmeden sabitlendi: düşük < %10 ≤ orta",
        "< %30 ≤ yüksek < %50 ≤ çok yüksek. Sayımlar 4b'nin sınav varlıklarından (haftalık havuzla):",
        "",
        "| Piyasa | Kademe | Hafta | Ayrı dönem | Gerçekte dip çıkan |",
        "|---|---|---|---|---|",
    ]
    for g in SYSTEMS:
        for t in tables[g]:
            L.append(f"| {title[g]} | {t['name']} | {t['weeks']} | {t['periods']} | {pct(t['dip']) if t['dip'] is not None else '—'} |")
    L += [
        "",
        "Uygulamadaki \"Neden?\" sayfası bu satırları gösterir: \"geçmişte bu kademedeki haftaların",
        "%X'i sonradan dip çıktı\".",
        "",    ]
    L += ADDENDUM.strip("\n").split("\n") + [""]
    (OUT / "05-gosterge.md").write_text("\n".join(L) + "\n")


def chart_levels() -> list[str]:
    """The app's pane on two exam assets, from the fixtures (the app's TypeScript gives the same)."""
    import matplotlib.dates as mdates
    import matplotlib.pyplot as plt
    import matplotlib.ticker as mticker

    from definitions import IMG, INK, MUTED, SHADE, plain
    from model import spans, save, style

    COLUMN = "#2563EB"
    names = []
    for key, title in (("KCHOL", "KCHOL ($)"), ("US_Manuf", "ABD imalat sektörü")):
        f = json.loads((FIXTURES / f"{key}.json").read_text())
        d = np.array(f["dates"], dtype="datetime64[D]")
        c = np.array(f["closes"], dtype=float)
        if "usd" in f:
            fd = np.array(f["usdDates"], dtype="datetime64[D]")
            fx = np.array(f["usd"], dtype=float)
            k = np.searchsorted(fd, d, side="right") - 1
            d, c = d[k >= 0], c[k >= 0] / fx[k[k >= 0]]
        a = relabel([Asset(key, title, f["group"], d, c)], H)[0]
        dt = a.dates.astype(object)
        weeks = [w for w in f["weeks"] if w["p"] is not None]
        wd = np.array([w["date"] for w in weeks], dtype="datetime64[D]").astype(object)
        lv = np.array([level_of(w["p"]) + 1 for w in weeks])
        fig, (ax1, ax2) = plt.subplots(
            2, 1, figsize=(10, 5.6), sharex=True, dpi=110, gridspec_kw={"height_ratios": [1.5, 1]}
        )
        for ax in (ax1, ax2):
            for s0, e0 in spans(dt, a.label == 1):
                ax.axvspan(s0, e0, color=SHADE, alpha=0.22, linewidth=0)
            style(ax)
        ax1.plot(dt, a.close, color=INK, linewidth=1.1)
        ax1.set_yscale("log")
        ax1.yaxis.set_major_formatter(mticker.FuncFormatter(plain))
        ax1.yaxis.set_minor_formatter(mticker.NullFormatter())
        ax1.set_title(f"{title} — yeşil: sonradan 2+2 yıllık dip çıkan günler", loc="left", fontsize=10.5, color=INK)
        ax2.bar(wd, lv, width=6, color=COLUMN, linewidth=0)
        ax2.set_ylim(0, 4.2)
        ax2.set_yticks([1, 2, 3, 4])
        ax2.set_yticklabels(LEVELS, fontsize=8.5, color=MUTED)
        ax2.set_title("Uygulamadaki Ucuzluk paneli: haftalık kademe", loc="left", fontsize=10.5, color=INK)
        known = a.dates[-1] - np.timedelta64(H, "D")
        ax2.axvspan(known.astype(object), dt[-1], color="#9CA3AF", alpha=0.15, linewidth=0)
        ax2.text(known.astype(object), 4.0, " sonucu henüz belli değil", fontsize=8, color=MUTED, va="center")
        ax2.set_xlim(dt[0], dt[-1])
        ax2.xaxis.set_major_locator(mdates.YearLocator(base=2))
        ax2.xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
        fig.tight_layout()
        path = IMG / f"05-{key.lower()}.jpg"
        save(fig, path)
        names.append(path.name)
    return names


if __name__ == "__main__":
    import sys

    if sys.argv[1:] == ["charts"]:
        print(chart_levels())
    else:
        main()
        print(chart_levels())
