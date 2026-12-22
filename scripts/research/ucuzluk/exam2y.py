"""Step 4b of the "ucuzluk" research: a second round with the 2+2-year window.

Step 4 examined the 1+1-year window and both systems failed; the same run showed the
2+2-year window much stronger, but that could not count, as the window had been fixed
beforehand. This round makes 2+2 the target. The rules below were written and committed
before this file was first run.

1. Target: (d) with 730 days to each side (at most 20% of the closes within 2 years before
   and 2 years after are below the day's close); a day enters the pool 730 days after it.
   Everything else is as in steps 3 and 4 (measures, 20 neighbours at least 60 days apart,
   pull 4 toward the base, monthly rebuild, at least 40 known periods and 6 with a dip).
2. BIST ($) and emtia: the systems chosen in step 3 (A and C), unchanged, on the same exam
   assets as step 4 (the user's choice). Their 2+2 exam numbers were already seen in step 4,
   so this is marked as not an independent exam.
3. ABD: new, never-looked-at assets: the 12 industry portfolios of the Fama/French library
   (value-weighted, from 1926). The market series and 6 industries (chosen at random, seed
   2026, splits.json "us2") are the development side; the other 6 are the exam. The four
   candidates of step 3 are run on the development side, the same selection rule picks one
   (or none), and only that one goes to the exam.
4. Kripto: the four candidates on the development coins; the same rule. If the pool never
   reaches 40 known periods, "yeterli veri yok". A looser look (20 periods) is shown only.
5. Pass rule (unchanged): inside the candidates (cheapest 20% of the past year) the AUC's
   90% range lies above 0.50, and the Brier skill beats "rank only".
6. Shown, deciding nothing: calibration; asset by asset; before / after 1 January 2015.
7. Charts picked before running: KCHOL (BIST), SILVER (emtia), US_Manuf (ABD).

Run after exam.py:  python3 scripts/research/ucuzluk/exam2y.py
Writes docs/arastirma/ucuzluk/04b-sinav-2y.md and its images.
"""

from __future__ import annotations

import numpy as np

import model as mdl
from definitions import OUT, pct
from exam import CUT, cells, exam_walk, per_asset, relabel
from measures import fmt
from model import (
    CANDIDATES,
    GROUP_TITLES,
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
)

H = 730
FIXED = {"bist": "A", "emtia": "C"}
SPLIT = {"bist": None, "emtia": None, "us": "us2", "crypto": None}
ORDER = ["bist", "emtia", "us", "crypto"]
CHARTS = {"bist": "KCHOL", "emtia": "SILVER", "us": "US_Manuf"}
VARIANT = {c: v for c, v, _o, _t in CANDIDATES}
NAMES = {c: t for c, _v, _o, t in CANDIDATES}


def known_periods(dev) -> int:
    """Distinct 60-day periods whose label is known by the last day of the data."""
    pool = build_pool(dev, "ham")
    last = max(int(day_no(a.dates[-1:])[0]) for a in dev)
    return len(np.unique(pool.block[pool.known < last]))


def main() -> None:
    R, S, chosen, assets, info = {}, {}, {}, {}, {}
    mdl.HORIZON = H
    for g in ORDER:
        dev, _ = load_group(g, "dev", SPLIT[g])
        ex, _ = load_group(g, "exam", SPLIT[g])
        dev, ex = relabel(dev, H), relabel(ex, H)
        assets[g] = (dev, ex)
        info[g] = known_periods(dev)
        if g in FIXED:
            chosen[g] = FIXED[g]
        else:
            for code, variant, own, _t in CANDIDATES:
                # D: as in step 3, each asset asks only its own past.
                R[(g, "dev", code)] = mdl.run(dev, variant, own_only=True) if own else exam_walk(dev, dev, variant, H)
                S[(g, "dev", code)] = summary_row(R[(g, "dev", code)].df)
            ok = [c for c, *_ in CANDIDATES if passes(S[(g, "dev", c)])]
            chosen[g] = max(ok, key=lambda c: S[(g, "dev", c)]["auc"]) if ok else None
        if chosen[g] and ex:
            R[(g, "exam")] = exam_walk(dev, ex, VARIANT[chosen[g]], H)
            S[(g, "exam")] = summary_row(R[(g, "exam")].df)
        print(g, "done", chosen[g])
    # Crypto: a looser look, deciding nothing.
    fixed = mdl.MIN_PERIODS
    mdl.MIN_PERIODS = 20
    dev = assets["crypto"][0]
    for code in ("A", "B"):
        R[("crypto", "gevsek", code)] = exam_walk(dev, dev, VARIANT[code], H)
        S[("crypto", "gevsek", code)] = summary_row(R[("crypto", "gevsek", code)].df)
    mdl.MIN_PERIODS = fixed
    mdl.HORIZON = 365
    write_report(R, S, chosen, assets, info)


def verdict(S, g, chosen) -> tuple[bool, str]:
    if chosen[g] is None:
        return False, "geliştirmede sistem seçilemedi → yeterli bilgi yok"
    e = S.get((g, "exam"))
    if e is None or e["auc"] != e["auc"]:
        return False, "sınavda puanlanacak veri yok → yeterli bilgi yok"
    return (True, "**geçti → yüzde**") if passes(e) else (False, "**geçmedi → yeterli bilgi yok**")


def write_report(R, S, chosen, assets, info) -> None:
    title = {g: GROUP_TITLES[g] for g in ORDER}
    L = [
        "# Ucuzluk araştırması — 4b: 2+2 yıllık pencereyle ikinci tur",
        "",
        "_`scripts/research/ucuzluk/exam2y.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._",
        "",
        "## Neden ikinci tur",
        "",
        "4. adımda 1+1 yıllık pencereyle iki sistem de sınavı geçemedi; aynı çalıştırma 2+2 yıllık",
        "pencerenin çok daha güçlü olduğunu gösterdi, ama pencere önceden 1+1 yazıldığı için sayılmadı.",
        "Bu turda hedef baştan 2+2: bir gün, **önceki 2 ve sonraki 2 yıl** içindeki kapanışların en",
        "fazla %20'si ondan düşükse \"dip\" sayılıyor; bir gün havuza 730 gün sonra giriyor.",
        "",
        "## Kurallar (çalıştırmadan önce yazıldı)",
        "",
        "1. Ölçüler, benzer durum sayısı, geçme kuralı 3. ve 4. adımla aynı.",
        "2. **BIST ($) ve emtia:** 3. adımda seçilen A ve C, 4. adımdaki aynı sınav varlıklarıyla",
        "   (senin tercihin). Bu varlıkların 2+2 sonuçları 4. adımda görülmüştü; bu yüzden bu iki",
        "   piyasanın sonucu **bağımsız bir sınav değil**, doğrulama olarak işaretlendi.",
        "3. **ABD:** hiç bakılmamış yeni varlıklar: Fama/French kütüphanesinin 12 sektör portföyü",
        "   (piyasa değeri ağırlıklı, 1926'dan). Piyasa serisi ve rastgele 6 sektör geliştirme,",
        "   diğer 6 sektör sınav. Dört aday geliştirmede yarıştı, kural birini seçti (ya da hiçbirini),",
        "   yalnızca o sınava girdi. Bu, temiz bir sınav.",
        "4. **Kripto:** aynı dört aday ve kural. Havuz 40 bilinen döneme hiç ulaşmazsa \"yeterli veri",
        "   yok\"; 20 dönemle gevşek bakış yalnızca inceleme.",
        "5. Kalibrasyon, varlık varlık sonuçlar ve 2015 öncesi / sonrası yalnızca gösterilir.",
        "",
        "## Sonuç",
        "",
        "| Piyasa | Sistem | Sınav varlıkları | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Karar |",
        "|---|---|---|---|---|---|---|---|",
    ]
    final = {}
    for g in ORDER:
        ok, text = verdict(S, g, chosen)
        final[g] = ok
        code = chosen[g] or "—"
        ex = assets[g][1]
        note = " (bağımsız değil)" if g in FIXED else ""
        e = S.get((g, "exam"))
        if e is None:
            L.append(f"| {title[g]} | {code} | {len(ex)} | — | — | — | — | {text} |")
        else:
            L.append(f"| {title[g]} | {code} | {len(ex)} | %{round(e['cov'] * 100)} | {cells(e)} | {text}{note} |")
    L += [
        "",
        "## Geliştirmede aday seçimi (ABD ve kripto)",
        "",
        "| Piyasa | Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |",
        "|---|---|---|---|---|---|---|",
    ]
    for g in ("us", "crypto"):
        for code, *_ in CANDIDATES:
            r = S[(g, "dev", code)]
            rule = "**seçildi**" if chosen[g] == code else ("geçti" if passes(r) else ("yeterli veri yok" if r["auc"] != r["auc"] else "geçmedi"))
            L.append(f"| {title[g]} | {code}: {NAMES[code]} | %{round(r['cov'] * 100)} | {cells(r)} | {rule} |")
    for code in ("A", "B"):
        r = S[("crypto", "gevsek", code)]
        L.append(f"| {title['crypto']} | {code}, gevşek | %{round(r['cov'] * 100)} | {cells(r)} | (kurala dahil değil) |")
    L += [
        "",
        f"_Havuzun en sonda bildiği ayrı 60 günlük dönem sayısı (kural en az 40): "
        + ", ".join(f"{title[g]} {info[g]}" for g in ORDER)
        + "._",
        "",
        "## Kalibrasyon (sınav varlıkları)",
        "",
        "\"Dilim\": haftaların kaç farklı 60 günlük takvim diliminden geldiği.",
        "",
    ]
    cals = {}
    for g in ORDER:
        if (g, "exam") not in R:
            continue
        cal = calibration(scored(R[(g, "exam")].df))
        cals[f"{title[g]}, {chosen[g]} — 2+2 sınav"] = cal
        L += [f"**{title[g]}, {chosen[g]}**", "", "| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |", "|---|---|---|---|---|"]
        L += [f"| {lbl} | {n} | {per} | {pct(pm)} | {pct(om)} |" for lbl, n, per, pm, om in cal]
        L.append("")
    if cals:
        L += [f"![Kalibrasyon]({mdl.IMG.name}/{chart_calibration(cals, 'kalibrasyon', step='04b')})", ""]
    for g in ORDER:
        if (g, "exam") not in R:
            continue
        unit = "ay" if g == "emtia" else "hafta"
        L += [f"## {title[g]}: sınav varlıkları tek tek", ""]
        L += [x.replace("Puanlanan dönem", f"Puanlanan {unit}") for x in per_asset(R[(g, "exam")].df, assets[g][1])]
        L.append("")
    L += [
        "## Dönem: 2015 öncesi ve sonrası (karar vermez)",
        "",
        "| Piyasa | Dönem | Puanlanan | Adaylar içinde AUC (%90) | Brier becerisi |",
        "|---|---|---|---|---|",
    ]
    cut = int(day_no(np.array([CUT]))[0])
    for g in ORDER:
        if (g, "exam") not in R:
            continue
        s = scored(R[(g, "exam")].df)
        for name, part in (("2015 öncesi", s[s["day"] < cut]), ("2015 ve sonrası", s[s["day"] >= cut])):
            if len(part) < 50 or (part["rank1y"] <= 0.2).sum() < 30:
                L.append(f"| {title[g]} | {name} | {len(part)} | — | — |")
                continue
            lo, hi = boot(part, auc_cand)
            L.append(f"| {title[g]} | {name} | {len(part)} | {fmt(auc_cand(part))} ({rng(lo, hi)}) | {fmt(skill(part))} |")
    L += ["", "## Grafikler", ""]
    for g, key in CHARTS.items():
        if (g, "exam") not in R:
            continue
        a = next((x for x in assets[g][1] if x.key == key), None)
        if a is not None:
            L += [f"![{a.title}]({mdl.IMG.name}/{chart_asset(a, R[(g, 'exam')].df, key.lower(), step='04b')})", ""]
    L += ["## \"Neden?\" — örnekler", ""]
    for g, key in CHARTS.items():
        if (g, "exam") in R:
            L += examples(R[(g, "exam")], key, monthly=(g == "emtia"))
    L += READING
    (OUT / "04b-sinav-2y.md").write_text("\n".join(L) + "\n")
    print("report written", chosen, final)


READING: list[str] = [
    "## Okuma (22.12.2026 verisiyle)",
    "",
    "**1. 2+2 yıllık pencerede üç piyasa kuralı geçti; kripto yine \"yeterli bilgi yok\".**",
    "",
    "- *ABD (temiz sınav):* sistem C, hiç bakılmamış 6 sektörde ucuz haftalarda dip çıkanları",
    "  0,81 (0,75–0,87) ile ayırdı; Brier becerisi 0,48, basit yöntemin 0,33'ünün açıkça üstünde.",
    "  Altı sektörün hepsinde 0,76 ile 0,92 arasında; 2015 sonrası da güçlü (0,90).",
    "- *BIST ($) ve emtia (bağımsız değil):* 4. adımda görülen sayılarla aynı: ikisinde de 0,70,",
    "  Brier becerisi basit yöntemin üstünde. Sınav varlıkları önceden görüldüğü için bu iki",
    "  piyasanın sonucu ABD'ninki kadar güçlü bir kanıt değil.",
    "- *Kripto:* havuz en sonda 33 ayrı dönem biliyor, kural 40 istiyor. 2+2 penceresi 1+1'den",
    "  daha uzun geçmiş istediği için kripto bu kez daha da geride. Binance verisi 2017'de",
    "  başladığı için bu birkaç yıl içinde kendiliğinden değişmez.",
    "",
    "**2. Sıralama iyi, ama yüzdeler her piyasada aynı derecede doğru değil.**",
    "",
    "- *ABD'de yüzdeler fazla temkinli:* \"%37\" denen haftaların %69'u, \"%52\" denenlerin %77'si",
    "  dip çıktı. Model hangi haftanın daha ucuz olduğunu iyi biliyor, ama yüzdesi gerçeğin",
    "  yarısı kadar. Uygulamada bu yüzde olduğu gibi yazılırsa yanıltır.",
    "- *BIST'te yüksek yüzdeler abartılı:* \"%68\" denenlerin %53'ü dip çıktı; alt aralıklarda",
    "  fark küçük.",
    "- *Emtiada yüzdeler en dengeli:* %50'ye kadar neredeyse birebir, en üstte biraz abartılı.",
    "",
    "**3. Varlık bazında zayıf noktalar.** Gümüş tek başına hiç ayıramadı (0,50); altın da 3.",
    "adımda zayıftı. Yani emtia sonucu büyük ölçüde sanayi metalleri ve petrolden geliyor;",
    "değerli metallerde bu göstergeye güvenmek için kanıt yok. BIST'te HALKB'de yüzdeler genel",
    "orandan bile kötü (Brier becerisi −0,78): dolar bazında Mayıs 2013 zirvesinden 2023'e kadar",
    "yaklaşık %94 düştü; ucuz görünen her dönemden sonra daha da ucuzladı.",
    "",
    "**4. ABD sonucunun sınırı.** Sınanan şey sektör portföyleri: yüzlerce hissenin ortalaması.",
    "Tek bir ABD hissesi çok daha oynak ve batabilir; sonucun tek hisselere aynen geçtiği",
    "sınanmadı. Sınav ve geliştirme sektörleri aynı yıllarda aynı krizleri yaşadı; havuza yalnızca",
    "sonucu 2 yıl önce belli olmuş günler girdiği için bu bir sızıntı değil, ama sınavın",
    "\"tamamen farklı varlıklar\" kadar bağımsız olmadığını gösterir.",
    "",
    "**5. 2+2'nin anlamı.** Bu pencerede \"dip\", önceki 2 ve sonraki 2 yılın en ucuz %20'sinde",
    "olmak demek. Daha uzun vadeli bir soru: \"bu fiyat 4 yıllık bir dönemin dibine yakın mı?\"",
    "Cevap ancak 2 yıl sonra belli olur.",
    "",
    "**Sonraki adım için:** ABD yüzdelerinin temkinliliği ve BIST'in üst aralığı gösterge",
    "tasarımında ele alınmalı (yüzde yerine kademe göstermek ya da yüzdeyi geçmiş kalibrasyonla",
    "düzeltmek gibi). Bu düzeltme de yeni bir sınav ister.",
]


if __name__ == "__main__":
    main()
