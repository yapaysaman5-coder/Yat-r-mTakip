"""Step 4 of the "ucuzluk" research: the exam on assets the systems have never seen.

The rules below were written and committed before this file was first run. The exam is run
once; whatever comes out is reported, and no setting is changed afterwards.

1. What is examined: the system each market chose in step 3, unchanged.
   BIST ($): A (the four plain measures). Emtia (monthly): C (scaled four + 4-year average).
   ABD and crypto chose none; they stay "yeterli bilgi yok" and are not examined.
2. Pool: only the development assets, as the app will ship them. Exam assets are only asked,
   never added to the pool. Walk-forward exactly as in step 3 (monthly rebuild, a day enters
   the pool 365 days after it, 20 neighbours at least 60 days apart, pull 4 toward the base).
3. Pass rule (the same as step 3, now on the exam assets): inside the candidates (cheapest
   20% of the past year) the AUC's 90% range lies above 0.50, and the Brier skill beats
   "rank only". Passed: the app shows a percentage for that market. Failed: "yeterli bilgi
   yok".
4. Shown, but deciding nothing:
   - the same method using only the distance to the 2-year average ("tek ölçü"), and that
     distance on its own as a ranking;
   - the exam split at 1 January 2015 (before / after);
   - the 2+2-year window: the label looks 730 days to each side, and a day enters the pool
     730 days after it; the same measures and system.
5. Charts and "Neden?" examples, picked before running: KCHOL and SISE for BIST, SILVER for
   emtia.

Run after model.py:  python3 scripts/research/ucuzluk/exam.py
Writes docs/arastirma/ucuzluk/04-sinav.md and its images.
"""

from __future__ import annotations

import copy
import json

import numpy as np
import pandas as pd

import model as mdl
from definitions import OUT, pct
from measures import fmt
from model import (
    GROUP_TITLES,
    Asset,
    Run,
    auc_cand,
    boot,
    build_pool,
    calibration,
    chart_asset,
    chart_calibration,
    day_no,
    examples,
    load_group,
    passes,
    rng,
    scored,
    skill,
    summary_row,
    walk,
)

SYSTEMS = [("bist", "A", "ham", "Ham dört ölçü"), ("emtia", "C", "olcekli4y", "Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık")]
CUT = np.datetime64("2015-01-01")
CHARTS = {"bist": ["KCHOL", "SISE"], "emtia": ["SILVER"]}


def label_window(a: Asset, days: int) -> np.ndarray:
    """(d) with a window of `days` to each side: at most 20% of the closes below today's."""
    c, d = a.close, a.dates
    span = np.timedelta64(days, "D")
    out = np.full(len(c), np.nan)
    lo = np.searchsorted(d, d - span, side="left")
    hi = np.searchsorted(d, d + span, side="right") - 1
    for i in range(len(c)):
        if d[i] - span < d[0] or d[i] + span > d[-1]:
            continue
        out[i] = float((c[lo[i] : hi[i] + 1] < c[i]).mean() <= 0.2)
    return out


def relabel(assets: list[Asset], days: int) -> list[Asset]:
    out = []
    for a in assets:
        b = copy.copy(a)
        b.label = label_window(a, days)
        out.append(b)
    return out


def exam_walk(pool_assets: list[Asset], asked: list[Asset], variant: str, horizon: int = 365) -> Run:
    before, mdl.HORIZON = mdl.HORIZON, horizon
    try:
        pool = build_pool(pool_assets, variant)
        df = walk(asked, variant, pool=pool)
    finally:
        mdl.HORIZON = before
    keys = {a.key for a in pool_assets}
    # Pool indexes point into pool_assets, so those come first.
    return Run(df, pool, pool_assets + [a for a in asked if a.key not in keys], variant)


def main() -> None:
    R, missing, exam_assets = {}, {}, {}
    for g, _code, variant, _t in SYSTEMS:
        dev, _ = load_group(g, "dev")
        ex, missing[g] = load_group(g, "exam")
        exam_assets[g] = ex
        R[(g, "dev")] = exam_walk(dev, dev, variant)
        R[(g, "exam")] = exam_walk(dev, ex, variant)
        R[(g, "tek")] = exam_walk(dev, ex, "tek")
        dev2, ex2 = relabel(dev, 730), relabel(ex, 730)
        R[(g, "dev2")] = exam_walk(dev2, dev2, variant, 730)
        R[(g, "exam2")] = exam_walk(dev2, ex2, variant, 730)
        print(g, "done")
    write_report(R, missing, exam_assets)


# ── Report ───────────────────────────────────────────────────────────────────


def cells(r: dict) -> str:
    if r["auc"] != r["auc"]:
        return "— | — | —"
    return (
        f"{fmt(r['bss'])} ({rng(r['bss_lo'], r['bss_hi'])}) | **{fmt(r['auc'])}** ({rng(r['auc_lo'], r['auc_hi'])}) | "
        f"{fmt(r['gate_auc'])} · {fmt(r['gate_bss'])}"
    )


def per_asset(df: pd.DataFrame, assets: list[Asset]) -> list[str]:
    s = scored(df)
    L = ["| Varlık | Puanlanan dönem | Adaylar içinde AUC | Brier becerisi |", "|---|---|---|---|"]
    for a in assets:
        x = s[s["asset"] == a.key]
        if len(x) < 30 or (x["rank1y"] <= 0.2).sum() < 10:
            L.append(f"| {a.title} | {len(x)} | — | — |")
            continue
        L.append(f"| {a.title} | {len(x)} | {fmt(auc_cand(x))} | {fmt(skill(x))} |")
    return L


def write_report(R: dict, missing: dict, exam_assets: dict) -> None:
    splits = json.loads((mdl.HERE / "splits.json").read_text())
    S = {k: summary_row(r.df) for k, r in R.items()}
    L = [
        "# Ucuzluk araştırması — 4. adım: görülmemiş varlıklarda sınav",
        "",
        "_`scripts/research/ucuzluk/exam.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._",
        "",
        "## Sınavın kuralları",
        "",
        "Bu kurallar sınav çalıştırılmadan önce yazıldı ve depoya kaydedildi; sonuç ne çıkarsa",
        "çıksın sonradan değiştirilmedi. Sınav bir kez yapıldı.",
        "",
        "1. **Sınanan:** 3. adımda her piyasanın seçtiği sistem, hiç değiştirilmeden. BIST ($): A,",
        "   emtia (aylık): C. ABD ve kripto sistem seçemedi; onlar zaten \"yeterli bilgi yok\".",
        "2. **Havuz:** yalnızca geliştirme varlıkları; uygulamaya da bu havuz gömülecek. Sınav",
        "   varlıkları yalnızca soruldu, havuza hiç girmedi. Yöntem 3. adımla aynı (ay başında",
        "   yenilenen havuz, sonucu bilinen günler, birbirinden en az 60 gün uzak 20 benzer durum).",
        "3. **Geçme kuralı (3. adımla aynı):** adaylar içinde AUC'nin %90 aralığı tamamen",
        "   0,50'nin üstünde, Brier becerisi de \"yalnızca sıra\"dan iyi. Geçen piyasada uygulama",
        "   yüzde gösterir; geçemeyende \"yeterli bilgi yok\".",
        "4. **Gösterilen ama karar vermeyen:** yalnızca 2 yıllık ortalamaya uzaklığı kullanan aynı",
        "   yöntem (\"tek ölçü\"); 2015 öncesi / sonrası; 2+2 yıllık pencere.",
        "5. **Grafik ve örnekler** önceden seçildi: BIST için KCHOL ve SISE, emtia için gümüş.",
        "",
        "## Sınav varlıkları",
        "",
        "| Piyasa | Geliştirme (havuz) | Sınav | Eksik |",
        "|---|---|---|---|",
    ]
    for g, *_ in SYSTEMS:
        L.append(
            f"| {GROUP_TITLES[g]} | {len(splits[g]['dev'])} | "
            + ", ".join(a.title for a in exam_assets[g])
            + f" | {', '.join(missing[g]) or '—'} |"
        )
    L += [
        "",
        "## Sonuç",
        "",
        "Sütunlar 3. adımdaki gibi: Brier becerisi \"her hafta havuzun genel oranını söylemek\"e göre",
        "isabet (0 = ondan iyi değil); adaylar içinde AUC, geçmiş yılın en ucuz %20'sindeki",
        "haftalarda dip çıkanlara daha yüksek ihtimal verme oranı (0,50 = ayırmıyor); parantezde %90",
        "aralık.",
        "",
        "| Piyasa | Varlıklar | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Karar |",
        "|---|---|---|---|---|---|---|",
    ]
    verdict = {}
    for g, code, _v, _t in SYSTEMS:
        d, e = S[(g, "dev")], S[(g, "exam")]
        ok = e["auc"] == e["auc"] and passes(e)
        verdict[g] = ok
        L.append(f"| {GROUP_TITLES[g]}, {code} | geliştirme (3. adım) | %{round(d['cov'] * 100)} | {cells(d)} | — |")
        L.append(
            f"| {GROUP_TITLES[g]}, {code} | **sınav** | %{round(e['cov'] * 100)} | {cells(e)} | "
            + ("**geçti → yüzde**" if ok else "**geçmedi → yeterli bilgi yok**")
            + " |"
        )
    L += [
        "",
        "## Karşılaştırma: tek ölçü (karar vermez)",
        "",
        "3. adımda BIST'te \"2 yıllık ortalamaya uzaklık\" tek başına modele denk sıralamıştı.",
        "Sınav varlıklarında aynı karşılaştırma:",
        "",
        "| Piyasa | Seçilen sistem: AUC · Brier | Aynı yöntem, yalnızca 2 yıllık ort. uzaklığı: AUC · Brier | Yalnızca uzaklık, sıralama olarak: AUC |",
        "|---|---|---|---|",
    ]
    for g, code, _v, _t in SYSTEMS:
        e, t = S[(g, "exam")], S[(g, "tek")]
        L.append(f"| {GROUP_TITLES[g]} | {fmt(e['auc'])} · {fmt(e['bss'])} | {fmt(t['auc'])} · {fmt(t['bss'])} | {fmt(e['ma_auc'])} |")
    L += [
        "",
        "## Kalibrasyon: sınav varlıklarında \"%40\" gerçekten %40 mı?",
        "",
        "\"Dilim\": haftaların kaç farklı 60 günlük takvim diliminden geldiği; az dilimli satırlar",
        "güvenilmez.",
        "",
    ]
    cals = {}
    for g, code, _v, _t in SYSTEMS:
        cal = calibration(scored(R[(g, "exam")].df))
        cals[f"{GROUP_TITLES[g]}, {code} — sınav"] = cal
        L += [f"**{GROUP_TITLES[g]}, {code}**", "", "| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |", "|---|---|---|---|---|"]
        L += [f"| {lbl} | {n} | {per} | {pct(pm)} | {pct(om)} |" for lbl, n, per, pm, om in cal]
        L.append("")
    L += [f"![Kalibrasyon]({mdl.IMG.name}/{chart_calibration(cals, 'kalibrasyon', step='04')})", ""]
    for g, code, _v, _t in SYSTEMS:
        unit = "ay" if g == "emtia" else "hafta"
        L += [f"## {GROUP_TITLES[g]}: sınav varlıkları tek tek", ""]
        L += [x.replace("Puanlanan dönem", f"Puanlanan {unit}") for x in per_asset(R[(g, "exam")].df, exam_assets[g])]
        L.append("")
    L += [
        "## Dönem: 2015 öncesi ve sonrası (karar vermez)",
        "",
        "| Piyasa | Dönem | Puanlanan | Adaylar içinde AUC (%90) | Brier becerisi |",
        "|---|---|---|---|---|",
    ]
    cut = int(day_no(np.array([CUT]))[0])
    for g, code, _v, _t in SYSTEMS:
        s = scored(R[(g, "exam")].df)
        for name, part in (("2015 öncesi", s[s["day"] < cut]), ("2015 ve sonrası", s[s["day"] >= cut])):
            if len(part) < 50 or (part["rank1y"] <= 0.2).sum() < 30:
                L.append(f"| {GROUP_TITLES[g]} | {name} | {len(part)} | — | — |")
                continue
            lo, hi = boot(part, auc_cand)
            L.append(f"| {GROUP_TITLES[g]} | {name} | {len(part)} | {fmt(auc_cand(part))} ({rng(lo, hi)}) | {fmt(skill(part))} |")
    L += [
        "",
        "## 2+2 yıllık pencere (karar vermez)",
        "",
        "Aynı ölçüler ve sistem; yalnızca \"dip\" tanımı her iki yana 2 yıl bakıyor ve bir gün",
        "havuza 730 gün sonra giriyor. Uygulamadaki gösterge 1+1 yılı kullanacak; bu tablo, sonucun",
        "pencere seçimine ne kadar bağlı olduğunu gösteriyor.",
        "",
        "| Piyasa | Varlıklar | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) |",
        "|---|---|---|---|---|---|",
    ]
    for g, code, _v, _t in SYSTEMS:
        for k, name in (("dev2", "geliştirme"), ("exam2", "sınav")):
            r = S[(g, k)]
            L.append(f"| {GROUP_TITLES[g]}, {code} | {name} | %{round(r['cov'] * 100)} | {cells(r)} |")
    L += ["", "## Grafikler", ""]
    for g, *_ in SYSTEMS:
        r = R[(g, "exam")]
        for key in CHARTS[g]:
            a = next((x for x in exam_assets[g] if x.key == key), None)
            if a is not None:
                L += [f"![{a.title}]({mdl.IMG.name}/{chart_asset(a, r.df, key.lower(), step='04')})", ""]
    L += [
        "## \"Neden?\" — sınav varlıklarında benzer durumlar",
        "",
        "Adaylar içinden otomatik seçildi: dip çıkanlar içinde en yüksek ihtimal verilen dönem ve",
        "dip çıkmayanlar içinde en yüksek ihtimal verilen dönem (yanlış alarm). Benzer durumların",
        "hepsi geliştirme varlıklarından gelir.",
        "",
    ]
    for g, *_ in SYSTEMS:
        for key in CHARTS[g][:1]:
            L += examples(R[(g, "exam")], key, monthly=(g == "emtia"))
    L += READING
    (OUT / "04-sinav.md").write_text("\n".join(L) + "\n")
    print("report written", verdict)


READING: list[str] = [
    "## Okuma (22.12.2026 verisiyle)",
    "",
    "**1. İki sistem de sınavı geçemedi; kural gereği iki piyasada da gösterge şimdilik",
    "\"yeterli bilgi yok\" diyecek.** İkisinde de geçemeyen koşul aynı ve fark küçük:",
    "",
    "- *Ayırma tuttu.* Görülmemiş varlıklarda ucuz haftalarda dip çıkanlar BIST'te 0,56",
    "  (aralık 0,52–0,61), emtiada 0,62 (aralık 0,55–0,68) ile ayrıldı; ikisi de 0,50'nin üstünde.",
    "- *Yüzdeler basit yöntemden isabetli değil.* Brier becerisi BIST'te 0,27, \"yalnızca 1 yıllık",
    "  sıraya bak\" yönteminde 0,28; emtiada 0,23'e karşı 0,24. Yani verilen yüzdeler, çok daha",
    "  basit bir hesabın yüzdelerinden daha doğru değil.",
    "",
    "**2. Yüzdeler nerede kayıyor?** BIST'te yüksek yüzdeler abartılı: \"%64\" denen haftaların",
    "%52'si, \"%52\" denenlerin %45'i dip çıktı (geliştirmede neredeyse birebirdi). Emtiada tersi:",
    "yüzdeler temkinli kalmış, \"%15\" denen ayların %27'si, \"%52\" denenlerin %68'i dip çıktı.",
    "",
    "**3. BIST'te son on yıl zayıf.** 2015 öncesinde ayırma 0,63 (0,59–0,70), 2015 ve sonrasında",
    "0,54 (0,50–0,60). Hisse bazında dağılım geniş: KRDMD 0,73, SKBNK ve TRKCM 0,71, ama SASA",
    "0,32; HALKB ve SASA'da yüzdeler genel orandan bile kötü (Brier becerisi eksi).",
    "",
    "**4. Tek ölçüyle karşılaştırma.** Yalnızca 2 yıllık ortalamaya uzaklığı kullanan aynı",
    "yöntem sıralamada seçilen sistemle aynı (BIST 0,56, emtia 0,62), ama yüzdeleri belirgin",
    "daha kötü (Brier 0,16 ve 0,18). Dört ölçünün katkısı sıralamada değil, yüzdelerin",
    "ayarında. _Not: bu karşılaştırmanın ilk çalıştırmasında, tek ölçülü sürümde \"1 yıl",
    "içindeki sıra\" yerine yanlış sütun okunuyordu (AUC 0,73 / 0,77 görünmüştü). Hata",
    "düzeltildi; seçilen sistemlerin satırları bu hatadan etkilenmedi ve birebir aynı çıktı._",
    "",
    "**5. 2+2 yıllık pencerede tablo çok farklı, ama bu sınav sayılamaz.** \"Dip\" her iki yana 2",
    "yıl bakınca sınav varlıklarında ayırma BIST'te 0,70 (0,64–0,75), emtiada 0,70 (0,64–0,76);",
    "Brier becerisi de basit yöntemin açıkça üstünde (0,25'e karşı 0,16; 0,26'ya karşı 0,13).",
    "Kural 2+2'de uygulansaydı iki piyasa da geçerdi. Ancak karar penceresi önceden 1+1 olarak",
    "yazılmıştı ve sınav varlıkları artık görüldü; 2+2'ye şimdi geçmek, sonuca bakıp kural",
    "değiştirmek olur. Bu yüzden 2+2 yalnızca yeni bir deneme için aday: yeni bir kural ve hiç",
    "kullanılmamış varlıklarla ayrıca sınanması gerekir.",
    "",
    "**6. Uygulama için anlamı.** Bugünkü kurala göre hiçbir piyasada yüzde gösterilemiyor.",
    "Gösterge paneli yapılsa bile bugün her piyasada \"yeterli bilgi yok\" yazardı.",
]


if __name__ == "__main__":
    main()
