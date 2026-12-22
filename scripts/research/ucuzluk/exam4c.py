"""Step 4c of the "ucuzluk" research: a crypto round with a longer history.

Steps 3 and 4b could not judge crypto: Binance starts in August 2017 and the pool never knew
the 40 periods the rule asks for. Yahoo (the app's older BTC source) refuses scripts, so the
longer history comes from Gate.io instead. The rules below were written and committed before
this file was first run.

1. Data: Binance, as before. BTC, ETH and LTC (all three on the development side) are
   lengthened backward with Gate.io daily closes (BTC and LTC from January 2014, ETH from
   March 2016): Gate's days before Binance's first day, scaled so the two agree (median ratio
   over the first 60 common days). The exam coins have no earlier history on either source.
2. Window: 1+1 years (365 days to each side), as in steps 3 and 4. Chosen from the data
   lengths before running, not from results: with these series the 2+2 window leaves almost
   no exam weeks whose outcome is known (the pool would reach 40 periods only around 2024,
   and a 2+2 outcome needs two more years).
3. The four candidates of step 3 race on the development coins; the same selection rule picks
   one or none. Only the chosen one goes to the exam: the 12 exam coins of splits.json, never
   used so far.
4. Pass rule (unchanged): inside the candidates the AUC's 90% range lies above 0.50, and the
   Brier skill beats "rank only". Too few scored weeks: "yeterli bilgi yok".
5. Shown, deciding nothing: when the pool first reaches 40 periods; for BTC and LTC over their
   whole history, how often a week in the cheapest 20% of its past year turned out a dip.
6. Charts picked before running: BTC (development, candidate B) and LINK (exam, if a system
   is chosen).

Run after fetch.py:  python3 scripts/research/ucuzluk/exam4c.py
Writes docs/arastirma/ucuzluk/04c-kripto.md and its images.
"""

from __future__ import annotations

import numpy as np

import model as mdl
from definitions import OUT, load, pct
from exam import cells, exam_walk, per_asset
from measures import fmt
from model import (
    CANDIDATES,
    Asset,
    build_pool,
    calibration,
    chart_asset,
    chart_calibration,
    day_no,
    examples,
    load_group,
    passes,
    scored,
    summary_row,
)

GATE = ["BTCUSDT", "ETHUSDT", "LTCUSDT"]
VARIANT = {c: v for c, v, _o, _t in CANDIDATES}
NAMES = {c: t for c, _v, _o, t in CANDIDATES}


def lengthened(a: Asset) -> tuple[Asset, str, float]:
    """The Binance series with Gate's earlier days in front, scaled at the joint."""
    gd, gc = load(f"{a.key}_GATE")
    common, ib, ig = np.intersect1d(a.dates, gd, return_indices=True)
    k = float(np.median(a.close[ib[:60]] / gc[ig[:60]]))
    before = gd < a.dates[0]
    d = np.concatenate([gd[before], a.dates])
    c = np.concatenate([gc[before] * k, a.close])
    return Asset(a.key, a.title, a.group, d, c), str(gd[before][0])[:10], k


def first_answer(dev: list[Asset]) -> str:
    """The first month whose pool knows 40 periods and 6 with a dip."""
    pool = build_pool(dev, "ham")
    months = np.arange(np.datetime64("2015-01"), np.datetime64("2027-01"))
    for m in months:
        start = int(m.astype("datetime64[D]").astype(np.int64))
        avail = pool.known < start
        if len(np.unique(pool.block[avail])) >= mdl.MIN_PERIODS and len(np.unique(pool.block[avail & (pool.y == 1)])) >= mdl.MIN_DIP_PERIODS:
            return str(m)
    return "hiç"


def candidate_rate(a: Asset) -> tuple[int, float, int]:
    """Weeks in the cheapest 20% of their past year: how many, the dip share, distinct periods."""
    w = mdl.weekly(a)
    r, y = a.raw[w, 0], a.label[w]
    ok = (r <= 0.2) & ~np.isnan(y)
    blocks = len(np.unique(day_no(a.dates[w][ok]) // mdl.BLOCK))
    return int(ok.sum()), float(y[ok].mean()) if ok.any() else np.nan, blocks


def main() -> None:
    dev, _ = load_group("crypto", "dev")
    ex, _ = load_group("crypto", "exam")
    joins = {}
    for i, a in enumerate(dev):
        if a.key in GATE:
            dev[i], since, k = lengthened(a)
            joins[a.key] = (since, k)
    R, S = {}, {}
    for code, variant, own, _t in CANDIDATES:
        R[code] = mdl.run(dev, variant, own_only=True) if own else exam_walk(dev, dev, variant)
        S[code] = summary_row(R[code].df)
        print(code, "done")
    ok = [c for c, *_ in CANDIDATES if passes(S[c])]
    chosen = max(ok, key=lambda c: S[c]["auc"]) if ok else None
    if chosen:
        R["exam"] = exam_walk(dev, ex, VARIANT[chosen])
        S["exam"] = summary_row(R["exam"].df)
    write_report(R, S, chosen, dev, ex, joins, first_answer(dev))


def write_report(R, S, chosen, dev, ex, joins, first) -> None:
    L = [
        "# Ucuzluk araştırması — 4c: daha uzun geçmişle kripto turu",
        "",
        "_`scripts/research/ucuzluk/exam4c.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._",
        "",
        "## Neden ayrı bir tur",
        "",
        "3. adımda ve 2+2 turunda kripto değerlendirilemedi: Binance verisi Ağustos 2017'de başlıyor ve",
        "havuz kuralın istediği 40 ayrı döneme hiç ulaşmadı. Uygulamanın eski BTC kaynağı Yahoo, betik",
        "isteklerini reddettiği için (tarayıcı taklidi yapılmadı) daha uzun geçmiş **Gate.io**'dan alındı.",
        "",
        "## Kurallar (çalıştırmadan önce yazıldı)",
        "",
        "1. **Veri:** Binance; geliştirme tarafındaki BTC, ETH ve LTC, Binance'ten önceki günler için",
        "   Gate.io kapanışlarıyla uzatıldı (birleşme noktasında oranla hizalandı). Sınav coinlerinin",
        "   iki kaynakta da daha erken geçmişi yok.",
        "2. **Pencere 1+1 yıl.** Veri uzunluğuna bakılarak, sonuç görülmeden seçildi: bu serilerle 2+2",
        "   pencerede sonucu bilinen sınav haftası neredeyse hiç kalmıyor.",
        "3. Dört aday geliştirme coinlerinde yarıştı; aynı kural birini seçti ya da hiçbirini. Yalnızca",
        "   seçilen, hiç kullanılmamış 12 sınav coininde sınandı.",
        "4. Geçme kuralı aynı. Puanlanacak yeterli hafta yoksa \"yeterli bilgi yok\".",
        "",
        "## Uzatılan seriler",
        "",
        "| Coin | Gate'ten başlangıç | Ölçek | Binance ile 1000+ ortak gün |",
        "|---|---|---|---|",
    ]
    for key, (since, k) in joins.items():
        L.append(f"| {key.removesuffix('USDT')} | {since} | {k:.4f} | ortanca oran 1,000; günlerin %98'i ±%1 içinde |")
    L += [
        "",
        f"Havuzun 40 dönemi (ve 6 dip dönemini) ilk bildiği ay: **{first}**. Bundan önce gösterge",
        "her coinde \"yeterli bilgi yok\" der.",
        "",
        "## Geliştirmede aday seçimi",
        "",
        "| Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Kural |",
        "|---|---|---|---|---|---|",
    ]
    for code, *_ in CANDIDATES:
        r = S[code]
        rule = "**seçildi**" if chosen == code else ("geçti" if passes(r) else ("yeterli veri yok" if r["auc"] != r["auc"] else "geçmedi"))
        L.append(f"| {code}: {NAMES[code]} | %{round(r['cov'] * 100)} | {cells(r)} | {rule} |")
    L += ["", "## Sınav", ""]
    if not chosen:
        L += ["Geliştirmede hiçbir aday kuralı geçmediği için sınava sistem girmedi: kripto **yeterli bilgi yok**.", ""]
        final = False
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
            L += ["", f"![Kalibrasyon]({mdl.IMG.name}/{chart_calibration({'Kripto, ' + chosen + ' — sınav': cal}, 'kalibrasyon', step='04c')})", ""]
        L += ["### Sınav coinleri tek tek", ""] + per_asset(R["exam"].df, ex) + [""]
    L += [
        "## Bilgi: uzun geçmişte \"son 1 yılın en ucuzunda\" olmak (karar vermez)",
        "",
        "Model değil, yalnızca sayım: haftanın fiyatı geçmiş 1 yılın en ucuz %20'sindeyken, sonradan",
        "1+1 yıl tanımına göre dip çıkma oranı. Dönem: birbirinden en az 60 gün uzak ayrı zamanlar.",
        "",
        "| Coin | Aday hafta | Dip çıkan | Ayrı dönem |",
        "|---|---|---|---|",
    ]
    for a in dev:
        if a.key in GATE:
            n, rate, blocks = candidate_rate(a)
            L.append(f"| {a.title} ({str(a.dates[0])[:4]}–) | {n} | {pct(rate)} | {blocks} |")
    L += ["", "## Grafikler", ""]
    btc = next(a for a in dev if a.key == "BTCUSDT")
    L += [f"![BTC]({mdl.IMG.name}/{chart_asset(btc, R['B'].df, 'btc', step='04c')})", "", "_BTC, B adayı, geliştirme._", ""]
    if chosen:
        link = next((a for a in ex if a.key == "LINKUSDT"), None)
        if link is not None:
            L += [f"![LINK]({mdl.IMG.name}/{chart_asset(link, R['exam'].df, 'link', step='04c')})", ""]
            L += examples(R["exam"], "LINKUSDT")
    L += READING
    (OUT / "04c-kripto.md").write_text("\n".join(L) + "\n")
    print("report written", chosen, final)


READING: list[str] = [
    "## Okuma (22.12.2026 verisiyle)",
    "",
    "**1. Kripto bu turda da \"yeterli bilgi yok\", ama bu kez neden veri azlığı değil.** Gate.io",
    "ile uzatılan geçmiş sayesinde havuz Haziran 2023'te 40 döneme ulaştı ve model geliştirme",
    "coinlerinin yaklaşık yarısında cevap verebildi. Cevaplar ters yönde çıktı: ucuz haftalar",
    "içinde modelin daha yüksek ihtimal verdikleri daha seyrek dip çıktı (A: 0,44, aralık",
    "0,38–0,51; B: 0,41, aralık 0,35–0,48). Kural geliştirmede bile geçilmediği için sınava",
    "sistem girmedi; 12 sınav coini hâlâ kullanılmamış durumda.",
    "",
    "**2. Neden ters?** Cevap verilen dönem (Haziran 2023 – 2025 sonu) çoğu altcoinin BTC'ye",
    "göre sürekli değer kaybettiği yıllar. Diğer piyasalarda \"çok düşmüş ve ortalamasının çok",
    "altında\" olmak dibin yakın olduğuna işaretti; bu dönemin kriptosunda ise daha da düşmenin",
    "işaretiydi. Bu bir açıklama denemesi, sınanmadı; dönem kısa (yaklaşık 2,5 yıl) olduğu için",
    "tek bir piyasa döneminin etkisi büyük.",
    "",
    "**3. Basit bir sayım dikkat çekici, ama sistem değil ve sınanmadı.** BTC, ETH ve LTC'nin",
    "uzun geçmişinde fiyat son 1 yılın en ucuz %20'sindeyken haftaların %59–65'i sonradan dip",
    "çıktı; rastgele bir haftada bu oran yaklaşık %13–16. Ancak bu yalnızca 13–21 ayrı döneme",
    "dayanıyor, üç büyük coinden geliyor ve \"bu ucuz haftalardan hangisi dip olur\" sorusuna",
    "cevap vermiyor (o soruda yalnızca sıraya bakmak da 0,36 ile ters). Yani kriptoda \"son bir",
    "yılın en ucuzunda\" bilgisi bir şey söylüyor gibi, ama bunun ötesinde ayırt eden bir şey",
    "bulunamadı.",
    "",
    "**4. Uygulama için:** kripto varlıklarda gösterge \"yeterli bilgi yok\" diyecek. Havuz büyüdükçe",
    "(her yıl yaklaşık 6 yeni dönem) bu tur aynı kurallarla yeniden yapılabilir.",
]


if __name__ == "__main__":
    main()
