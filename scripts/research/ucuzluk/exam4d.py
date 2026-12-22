"""Step 4d of the "ucuzluk" research: a crypto model sized for a short history.

4c asked the crypto pool for 20 similar situations, each in its own 60-day period, and gave no
answer before the pool knew 40 periods. Settings made for markets with decades of history; crypto
has a few years. Here the same model is sized down, every setting by the same factor, before
running and without looking at results. The rules below were written and committed before this
file was first run.

1. Data, window and assets exactly as in 4c: Binance; BTC, ETH and LTC lengthened with Gate.io;
   1+1-year window; the 13 development coins; the 12 exam coins of splits.json, never used.
2. Sizes, all scaled from the standard model by K / 20 (rounded up):
   - K = 5 neighbours: M = 1 (pull toward the base rate), at least 10 known periods and 2 with a
     dip before an answer;
   - K = 10 neighbours: M = 2, at least 20 periods and 3 with a dip.
   Neighbours still at least 60 days apart; everything else unchanged.
3. Four candidates: A5, B5 (raw / volatility-scaled measures with K = 5), A10, B10 (with K = 10).
   Same selection rule as before: on the development coins, inside the candidates (cheapest 20%
   of the past year) the AUC's 90% range must lie above 0.50 and the Brier skill must beat "rank
   only" (computed with the same M); the highest AUC passing is chosen, or none.
4. Only the chosen one is asked on the 12 exam coins, once. Pass there → crypto may show
   levels in the app; fail → "yeterli bilgi yok" stays.
5. Shown, deciding nothing: on the exam coins, how often a week in the cheapest 20% of its past
   year turned out a dip (the count 4c showed for BTC, ETH and LTC).

Run after fetch.py:  python3 scripts/research/ucuzluk/exam4d.py
Writes docs/arastirma/ucuzluk/04d-kripto-kisa.md.
"""

from __future__ import annotations

import numpy as np

import model as mdl
from definitions import OUT, pct
from exam import cells, exam_walk, per_asset
from exam4c import GATE, candidate_rate, lengthened
from model import calibration, load_group, passes, scored, summary_row

# code: (variant, K, M, MIN_PERIODS, MIN_DIP_PERIODS, title)
SIZES = {
    "A5": ("ham", 5, 1, 10, 2, "Ham dört ölçü, 5 komşu"),
    "B5": ("olcekli", 5, 1, 10, 2, "Ölçekli dört ölçü, 5 komşu"),
    "A10": ("ham", 10, 2, 20, 3, "Ham dört ölçü, 10 komşu"),
    "B10": ("olcekli", 10, 2, 20, 3, "Ölçekli dört ölçü, 10 komşu"),
}


def sized(code: str, pool_assets, asked):
    variant, k, m, mp, mdp, _t = SIZES[code]
    saved = mdl.K, mdl.M, mdl.MIN_PERIODS, mdl.MIN_DIP_PERIODS
    mdl.K, mdl.M, mdl.MIN_PERIODS, mdl.MIN_DIP_PERIODS = k, m, mp, mdp
    try:
        return exam_walk(pool_assets, asked, variant)
    finally:
        mdl.K, mdl.M, mdl.MIN_PERIODS, mdl.MIN_DIP_PERIODS = saved


def main() -> None:
    dev, _ = load_group("crypto", "dev")
    ex, _ = load_group("crypto", "exam")
    for i, a in enumerate(dev):
        if a.key in GATE:
            dev[i], _since, _k = lengthened(a)
    R, S = {}, {}
    for code in SIZES:
        R[code] = sized(code, dev, dev)
        S[code] = summary_row(R[code].df)
        print(code, "done", {k: S[code].get(k) for k in ("auc", "auc_lo", "bss", "gate_bss", "cov")})
    ok = [c for c in SIZES if passes(S[c])]
    chosen = max(ok, key=lambda c: S[c]["auc"]) if ok else None
    if chosen:
        R["exam"] = sized(chosen, dev, ex)
        S["exam"] = summary_row(R["exam"].df)
        print("exam", chosen, S["exam"])
    write_report(R, S, chosen, ex)


def write_report(R, S, chosen, ex) -> None:
    L = [
        "# Ucuzluk araştırması — 4d: kısa geçmişe göre boyutlanmış kripto modeli",
        "",
        "_`scripts/research/ucuzluk/exam4d.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir._",
        "",
        "## Kurallar (çalıştırmadan önce yazıldı)",
        "",
        "4c'deki model 20 benzer durum istiyordu ve havuz 40 dönemi bilmeden cevap vermiyordu:",
        "onlarca yıllık piyasalar için ayarlar. Burada aynı model küçültüldü; her ayar aynı oranla",
        "(K / 20), sonuçlara bakmadan:",
        "",
        "| Aday | Ölçüler | Komşu (K) | Tabana çekme (M) | En az dönem / dipli dönem |",
        "|---|---|---|---|---|",
    ]
    for code, (variant, k, m, mp, mdp, _t) in SIZES.items():
        L.append(f"| {code} | {'ham' if variant == 'ham' else 'oynaklığa bölünmüş'} | {k} | {m} | {mp} / {mdp} |")
    L += [
        "",
        "Veri, 1+1 yıllık pencere ve coinler 4c ile aynı. Geçme kuralı aynı; yalnızca seçilen aday",
        "hiç kullanılmamış 12 sınav coininde bir kez sınanır.",
        "",
        "## Geliştirmede aday seçimi",
        "",
        "| Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |",
        "|---|---|---|---|---|---|",
    ]
    for code, (*_x, title) in SIZES.items():
        r = S[code]
        rule = "**seçildi**" if chosen == code else ("geçti" if passes(r) else ("yeterli veri yok" if r["auc"] != r["auc"] else "geçmedi"))
        L.append(f"| {code}: {title} | %{round(r['cov'] * 100)} | {cells(r)} | {rule} |")
    L += ["", "## Sınav", ""]
    if not chosen:
        L += ["Geliştirmede hiçbir aday kuralı geçmedi; sınava sistem girmedi: kripto **yeterli bilgi yok**.", ""]
    else:
        e = S["exam"]
        final = e["auc"] == e["auc"] and passes(e)
        verdict = "**geçti → kademe**" if final else "**geçmedi → yeterli bilgi yok**"
        L += [
            "| Sistem | Sınav coinleri | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Karar |",
            "|---|---|---|---|---|---|---|",
            f"| {chosen} | {len(ex)} | %{round(e['cov'] * 100)} | {cells(e)} | {verdict} |",
            "",
        ]
        if e["auc"] == e["auc"]:
            cal = calibration(scored(R["exam"].df))
            L += ["| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |", "|---|---|---|---|---|"]
            L += [f"| {lbl} | {n} | {per} | {pct(pm)} | {pct(om)} |" for lbl, n, per, pm, om in cal]
            L += [""]
        L += ["### Sınav coinleri tek tek", ""] + per_asset(R["exam"].df, ex) + [""]
    L += [
        "## Bilgi: sınav coinlerinde \"son 1 yılın en ucuzunda\" olmak (karar vermez)",
        "",
        "| Coin | Aday hafta | Dip çıkan | Ayrı dönem |",
        "|---|---|---|---|",
    ]
    from exam import relabel

    total_n, total_dips = 0, 0.0
    for a in relabel(ex, 365):
        n, rate, blocks = candidate_rate(a)
        if n:
            total_n += n
            total_dips += rate * n
        L.append(f"| {a.title} ({str(a.dates[0])[:4]}–) | {n} | {pct(rate) if n else '—'} | {blocks} |")
    if total_n:
        L += ["", f"Toplam {total_n} aday hafta, %{round(100 * total_dips / total_n)}'i dip çıktı."]
    L += [""] + READING
    (OUT / "04d-kripto-kisa.md").write_text("\n".join(L) + "\n")
    print("report written", chosen)


READING: list[str] = [
    "## Okuma (22.12.2026 verisiyle)",
    "",
    "**1. Hiçbir aday geçmedi; kripto \"yeterli bilgi yok\" olarak kalıyor.** Küçültmek iki şeyi",
    "değiştirdi: model artık geliştirme haftalarının %88–94'ünde cevap veriyor (4c'de %49) ve",
    "oynaklığa bölünmüş ölçülerde (B5, B10) yön düzeldi: AUC 0,56 ve 0,57. Ama %90 aralığın alt",
    "ucu 0,47 ve 0,46: yazı-turadan ayırt edilemiyor. Ham ölçüler (A5, A10) 4c'deki gibi ters",
    "çalıştı (0,43, 0,41).",
    "",
    "**2. Sınav coinlerinde basit sayım, 4c'deki umut verici tabloyu tutmadı.** BTC, ETH ve LTC'de",
    "\"son 1 yılın en ucuz %20'si\" haftalarının %59–65'i dip çıkmıştı; 12 sınav altcoininde bu",
    "oran %29 (OMG %2, ONT %18, TRX %78). Altcoinlerde ucuz bölge çoğu zaman düşüşün devamıydı.",
    "Yani \"ucuz bölge\" kuralı da kripto için gösterilecek kadar güvenilir değil. Bu sayım",
    "kurallarda \"karar vermez\" diye yazılmıştı; model sınav coinlerine hâlâ hiç sorulmadı.",
    "",
    "**3. Daha fazla ayar denemek doğru olmaz.** 4c ve 4d'de toplam sekiz aday denendi. Aynı",
    "geliştirme verisinde ayar çevirmeye devam etmek, sonunda şans eseri geçen birini bulur; bu",
    "geçmişe uydurma olur. Kripto için çözüm zaman: her geçen yıl havuza yeni dönemler ekler.",
    "Önerilen: 2027 sonunda 4d'nin B10 adayıyla aynı kurallarla yeniden bakmak.",
    "",
]


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
