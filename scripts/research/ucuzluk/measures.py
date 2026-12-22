"""Step 2 of the "ucuzluk" research: candidate measures, each looked at on its own.

The target is definition (d) from step 1 ("Çevresine göre dip": within the two years around
a day, at most 20% of the trading days were cheaper). BIST series are in US dollars.

Every measure uses only the prices up to the day (no look-ahead); windows are in calendar
days so crypto (7 days a week) and stocks (5) are comparable. For each measure:
- AUC: the chance that a random dip day has a "cheaper" value than a random other day
  (0.5 = no information, 1 = perfect), the direction fixed in advance;
- the dip episodes it catches and how often its alarm is right;
- inside the candidates (days already in the cheapest 20% of their past year: half of (d)
  is then known), whether it tells a dip from a falling knife.

Run after fetch.py:  python3 scripts/research/ucuzluk/measures.py
Writes docs/arastirma/ucuzluk/02-olculer.md and its images.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from definitions import (  # noqa: E402
    GAP_DAYS,
    GRID,
    IMG,
    INK,
    MUTED,
    OUT,
    SHADE,
    Series,
    episodes,
    in_usd,
    label_d,
    load,
    pct,
    plain,
)

# ── Series (BIST in dollars) ────────────────────────────────────────────────


def series() -> list[Series]:
    out = [
        Series("BTC", "Bitcoin", *load("BTCUSDT")),
        Series("ETH", "Ethereum", *load("ETHUSDT")),
        Series("USMKT", "ABD piyasası", *load("USMKT")),
    ]
    for code, name in [("XU100", "BIST 100"), ("THYAO", "THYAO"), ("ASELS", "ASELS"), ("GARAN", "GARAN")]:
        out.append(Series(code, f"{name} ($)", *in_usd(code)))
    return out


# ── Measures ─────────────────────────────────────────────────────────────────


@dataclass
class Measure:
    key: str
    name: str
    about: str
    cheap_when: str  # "low" or "high": the direction fixed in advance


MEASURES = [
    Measure("ma1y", "1 yıllık ortalamaya uzaklık", "log(fiyat ÷ son 365 günün ortalaması)", "low"),
    Measure("ma2y", "2 yıllık ortalamaya uzaklık", "log(fiyat ÷ son 730 günün ortalaması)", "low"),
    Measure("ma4y", "4 yıllık ortalamaya uzaklık", "log(fiyat ÷ son 1460 günün ortalaması)", "low"),
    Measure("ddath", "Tüm zamanların zirvesinden düşüş", "fiyat ÷ o güne kadarki en yüksek − 1", "low"),
    Measure("dd1y", "1 yıllık zirveden düşüş", "fiyat ÷ son 365 günün en yükseği − 1", "low"),
    Measure("up1y", "1 yıllık dipten uzaklık", "fiyat ÷ son 365 günün en düşüğü − 1", "low"),
    Measure("rank1y", "1 yıl içindeki sıra", "son 365 günün kaçta kaçı fiyattan ucuz", "low"),
    Measure("rank3y", "3 yıl içindeki sıra", "son 1095 günün kaçta kaçı fiyattan ucuz", "low"),
    Measure("z2y", "2 yıllık z-puanı", "(log fiyat − 730 günlük ortalaması) ÷ standart sapması", "low"),
    Measure("r3m", "3 aylık getiri", "log(fiyat ÷ 91 gün önceki)", "low"),
    Measure("r6m", "6 aylık getiri", "log(fiyat ÷ 182 gün önceki)", "low"),
    Measure("r12m", "12 aylık getiri", "log(fiyat ÷ 365 gün önceki)", "low"),
    Measure("r1m", "1 aylık getiri", "log(fiyat ÷ 30 gün önceki)", "low"),
    Measure("volr", "Oynaklık oranı", "son 90 günün günlük oynaklığı ÷ son 730 günün", "high"),
    Measure("athage", "Zirveden bu yana geçen süre", "tüm zamanların zirvesinden bu yana gün", "high"),
    Measure("dip1yage", "1 yıllık dibin tazeliği", "son 365 günün en düşüğünden bu yana gün", "high"),
    Measure("rsiw", "Haftalık RSI 14", "haftalık kapanışlarla RSI (Wilder), 14 hafta", "low"),
]


def rsi_wilder(x: pd.Series, n: int) -> pd.Series:
    d = x.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    return 100 - 100 / (1 + up / dn)


def compute(s: Series) -> pd.DataFrame:
    p = pd.Series(s.close, index=pd.DatetimeIndex(s.dates.astype("datetime64[ns]")))
    lp = np.log(p)
    first = p.index[0]

    def roll(days: int):
        return p.rolling(f"{days}D")

    def warm(days: int) -> pd.Series:
        return pd.Series(p.index >= first + pd.Timedelta(days=days), index=p.index)

    def at_lag(days: int) -> pd.Series:
        lagged = p.copy()
        lagged.index = lagged.index + pd.Timedelta(days=days)
        return lagged.reindex(p.index, method="ffill")

    f = pd.DataFrame(index=p.index)
    f["ma1y"] = np.log(p / roll(365).mean()).where(warm(365))
    f["ma2y"] = np.log(p / roll(730).mean()).where(warm(730))
    f["ma4y"] = np.log(p / roll(1460).mean()).where(warm(1460))
    f["ddath"] = p / p.cummax() - 1
    f["dd1y"] = (p / roll(365).max() - 1).where(warm(365))
    f["up1y"] = (p / roll(365).min() - 1).where(warm(365))
    f["rank1y"] = p.rolling("365D").apply(lambda w: (w[:-1] < w[-1]).mean() if len(w) > 1 else np.nan, raw=True).where(warm(365))
    f["rank3y"] = p.rolling("1095D").apply(lambda w: (w[:-1] < w[-1]).mean() if len(w) > 1 else np.nan, raw=True).where(warm(1095))
    mu = lp.rolling("730D").mean()
    sd = lp.rolling("730D").std()
    f["z2y"] = ((lp - mu) / sd).where(warm(730))
    for k, days in [("r1m", 30), ("r3m", 91), ("r6m", 182), ("r12m", 365)]:
        f[k] = np.log(p / at_lag(days)).where(warm(days))
    r = lp.diff()
    f["volr"] = (r.rolling("90D").std() / r.rolling("730D").std()).where(warm(730))
    ath_day = p.index.to_series().where(p >= p.cummax()).ffill()
    f["athage"] = (p.index.to_series() - ath_day).dt.days.astype(float)
    # Days since the lowest close of the past year (0 = a new one-year low today).
    lows = p.rolling("365D").apply(lambda w: len(w) - 1 - int(np.argmin(w)), raw=True)
    gaps = p.index.to_series().diff().dt.days.fillna(1)
    f["dip1yage"] = lows.where(warm(365)) * gaps.rolling("365D").mean()
    wk = p.resample("W-FRI").last().dropna()
    rw = rsi_wilder(wk, 14)
    f["rsiw"] = rw.reindex(p.index, method="ffill").where(warm(14 * 7 + 7))
    return f


# ── Scores ───────────────────────────────────────────────────────────────────


def auc(values: np.ndarray, label: np.ndarray, cheap_when: str) -> float:
    """Mann–Whitney AUC: P(value on a dip day is cheaper than on another day), ties halved."""
    ok = ~np.isnan(values) & ~np.isnan(label)
    v, y = values[ok], label[ok]
    pos, neg = v[y == 1], v[y == 0]
    if len(pos) < 20 or len(neg) < 20:
        return float("nan")
    if cheap_when == "low":
        v = -v
    ranks = pd.Series(v).rank().to_numpy()
    rp = ranks[y == 1].sum()
    return float((rp - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def alarm_stats(s: Series, values: np.ndarray, label: np.ndarray, cheap_when: str):
    """The cheapest 20% of the measure's values (in this series) as an alarm: the share of dip
    episodes with an alarm day inside, and the share of alarm days that are dip days."""
    ok = ~np.isnan(values) & ~np.isnan(label)
    if ok.sum() < 100:
        return float("nan"), float("nan"), 0
    v = values[ok]
    cut = np.quantile(v, 0.2 if cheap_when == "low" else 0.8)
    alarm = np.zeros(len(values), dtype=bool)
    alarm[ok] = v <= cut if cheap_when == "low" else v >= cut
    lab = np.where(ok, label, np.nan)
    eps = episodes(s.dates, lab)
    caught = 0
    for a, b, _ in eps:
        inside = (s.dates >= np.datetime64(a)) & (s.dates <= np.datetime64(b))
        caught += bool(alarm[inside].any())
    precision = float((label[alarm] == 1).mean()) if alarm.any() else float("nan")
    return (caught / len(eps) if eps else float("nan")), precision, len(eps)


def groups_of(d: np.ndarray, mask: np.ndarray) -> list[np.ndarray]:
    """The candidate days in runs (closer than GAP_DAYS joined): the independent pieces."""
    idx = np.flatnonzero(mask)
    if len(idx) == 0:
        return []
    out, cur = [], [idx[0]]
    for i in idx[1:]:
        if (d[i] - d[cur[-1]]).astype(int) > GAP_DAYS:
            out.append(np.array(cur))
            cur = []
        cur.append(i)
    out.append(np.array(cur))
    return out


def boot_auc(values, label, groups, cheap_when, n=300, seed=7):
    """A 90% range for the AUC, resampling whole candidate periods (not days)."""
    if len(groups) < 3:
        return float("nan"), float("nan")
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        pick = rng.integers(0, len(groups), len(groups))
        idx = np.concatenate([groups[k] for k in pick])
        a = auc(values[idx], label[idx], cheap_when)
        if a == a:
            out.append(a)
    if len(out) < n // 2:
        return float("nan"), float("nan")
    return float(np.quantile(out, 0.05)), float(np.quantile(out, 0.95))


def fmt(x: float, digits: int = 2) -> str:
    return "—" if x != x else f"{x:.{digits}f}".replace(".", ",")


def main() -> None:
    ss = series()
    frames, labels = {}, {}
    for s in ss:
        frames[s.key] = compute(s)
        labels[s.key] = label_d(s)
        print(s.key, "measures ready")

    # AUC table (all days, then candidates).
    auc_all = pd.DataFrame(index=[m.key for m in MEASURES], columns=[s.key for s in ss], dtype=float)
    auc_cand = auc_all.copy()
    hit = auc_all.copy()
    prec = auc_all.copy()
    base = {}
    cand_base = {}
    cand_n = {}
    for s in ss:
        f, lab = frames[s.key], labels[s.key]
        known = ~np.isnan(lab)
        base[s.key] = float(np.nanmean(lab))
        cand = (f["rank1y"].to_numpy() <= 0.2) & known
        cand_base[s.key] = float(lab[cand].mean()) if cand.any() else float("nan")
        cand_n[s.key] = len(episodes(s.dates, np.where(cand, 1.0, np.where(known, 0.0, np.nan))))
        for m in MEASURES:
            v = f[m.key].to_numpy()
            auc_all.loc[m.key, s.key] = auc(v, lab, m.cheap_when)
            auc_cand.loc[m.key, s.key] = auc(np.where(cand, v, np.nan), lab, m.cheap_when)
            h, pr, _ = alarm_stats(s, v, lab, m.cheap_when)
            hit.loc[m.key, s.key] = h
            prec.loc[m.key, s.key] = pr

    # First vs second half (stability) inside the candidates, on the long series.
    halves = []
    for key in ["USMKT", "XU100", "THYAO", "GARAN"]:
        s = next(x for x in ss if x.key == key)
        f, lab = frames[key], labels[key]
        cand = (f["rank1y"].to_numpy() <= 0.2) & ~np.isnan(lab)
        mid = s.dates[len(s.dates) // 2]
        for m in MEASURES:
            v = np.where(cand, f[m.key].to_numpy(), np.nan)
            early = s.dates < mid
            a1 = auc(np.where(early, v, np.nan), lab, m.cheap_when)
            a2 = auc(np.where(~early, v, np.nan), lab, m.cheap_when)
            halves.append((key, m.key, a1, a2, mid.astype(date)))

    # 90% ranges inside the candidates, resampling candidate periods.
    top = auc_cand.median(axis=1).sort_values(ascending=False).index[:6]
    ranges = {}
    for s in ss:
        f, lab = frames[s.key], labels[s.key]
        cand = (f["rank1y"].to_numpy() <= 0.2) & ~np.isnan(lab)
        g = groups_of(s.dates, cand)
        for k in top:
            m = next(x for x in MEASURES if x.key == k)
            ranges[(k, s.key)] = boot_auc(f[k].to_numpy(), lab, g, m.cheap_when)

    # Redundancy: Spearman correlation, pooled over the series (each series ranked on its own).
    ranked = []
    for s in ss:
        f = frames[s.key][[m.key for m in MEASURES]]
        ranked.append(f.rank(pct=True))
    pooled = pd.concat(ranked)
    corr = pooled.corr(method="pearson")  # of ranks: Spearman
    pairs = []
    keys = [m.key for m in MEASURES]
    for i, a in enumerate(keys):
        for b in keys[i + 1 :]:
            if abs(corr.loc[a, b]) >= 0.85:
                pairs.append((a, b, corr.loc[a, b]))

    charts = [chart(next(x for x in ss if x.key == k), frames[k], labels[k], auc_cand) for k in ["BTC", "XU100"]]
    report(ss, auc_all, auc_cand, hit, prec, base, cand_base, cand_n, halves, pairs, charts, top, ranges)


# ── Chart ────────────────────────────────────────────────────────────────────


def chart(s: Series, f: pd.DataFrame, lab: np.ndarray, auc_cand: pd.DataFrame) -> str:
    """The price with its dip days, and the two measures best inside the candidates."""
    best = auc_cand.median(axis=1).sort_values(ascending=False).index[:2].tolist()
    names = {m.key: m.name for m in MEASURES}
    dt = s.dates.astype(object)
    fig, axes = plt.subplots(3, 1, figsize=(10, 7.6), sharex=True, dpi=110, gridspec_kw={"height_ratios": [1.4, 1, 1]})
    spans = []
    on = lab == 1
    i = 0
    while i < len(on):
        if on[i]:
            j = i
            while j + 1 < len(on) and on[j + 1]:
                j += 1
            spans.append((dt[i], dt[j]))
            i = j + 1
        else:
            i += 1
    for ax in axes:
        for a, b in spans:
            ax.axvspan(a, b, color=SHADE, alpha=0.22, linewidth=0)
        ax.grid(True, color=GRID, linewidth=0.6)
        ax.tick_params(colors=MUTED, labelsize=8)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color(GRID)
    axes[0].plot(dt, s.close, color=INK, linewidth=1.1)
    axes[0].set_yscale("log")
    axes[0].yaxis.set_major_locator(matplotlib.ticker.LogLocator(base=10, subs=(1.0, 2.0, 5.0)))
    axes[0].yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(plain))
    axes[0].yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
    axes[0].set_title(f"{s.title} — yeşil: (d) dip günleri", loc="left", fontsize=10.5, color=INK)
    comma = matplotlib.ticker.FuncFormatter(lambda v, _p: f"{v:g}".replace(".", ",").replace("-", "−"))
    for ax, key in zip(axes[1:], best):
        ax.plot(dt, f[key].to_numpy(), color=INK, linewidth=1.0)
        ax.yaxis.set_major_formatter(comma)
        ax.set_title(names[key], loc="left", fontsize=10.5, color=INK)
    axes[-1].set_xlim(dt[0], dt[-1])
    axes[-1].xaxis.set_major_locator(mdates.YearLocator(base=2 if len(dt) > 4000 else 1))
    axes[-1].xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
    fig.tight_layout()
    name = f"02-{s.key.lower()}.png"
    fig.savefig(IMG / name)
    plt.close(fig)
    from PIL import Image

    Image.open(IMG / name).convert("RGB").save(IMG / name.replace(".png", ".jpg"), quality=85)
    (IMG / name).unlink()
    return name.replace(".png", ".jpg")


# ── Report ───────────────────────────────────────────────────────────────────

READING = [
    "",
    "## Okuma (bu çalıştırmanın sayılarıyla)",
    "",
    "1. **Bölüm 1 yanıltıcı derecede iyi görünüyor.** 0,90'ın üstündeki değerler büyük ölçüde",
    "   tanımın kendisinden geliyor: (d)'nin \"geçmiş yıla göre ucuz\" yarısı bugünden bilinir ve",
    "   1 yıllık ölçüler bunu zaten ölçer. Asıl bilinmeyen, fiyatın sonraki yılda daha da düşüp",
    "   düşmeyeceği. Bu yüzden değerlendirmede **Bölüm 3** esas alınmalı.",
    "2. **Adayların yaklaşık yarısı dip çıkıyor.** Geçmiş yılın en ucuz %20'sindeki günlerin",
    "   %40–64'ü sonradan (d) dibi oldu. Göstergenin işi bu yaklaşık %50'lik başlangıcı yukarı ya da",
    "   aşağı doğru ayırmak.",
    "3. **Uzun vadeli ölçüler işe yarıyor, kısa vadeliler yaramıyor.** BIST 100, THYAO ve GARAN'da",
    "   (dolar) 2 yıllık ortalamaya uzaklık, 2 yıllık z-puanı, 4 yıllık ortalamaya uzaklık ve tüm",
    "   zamanların zirvesinden düşüş, adaylar içinde 0,69–0,81 AUC veriyor ve aralıklarının",
    "   çoğu 0,50'nin üstünde. Yani düşüş, uzun vadeye göre de derinse dip çıkma ihtimali daha",
    "   yüksek. 1 ve 3 aylık getiriler, 1 yıllık dipten uzaklık ve dibin tazeliği ise adaylar",
    "   içinde 0,50 civarında: düşen bıçağı dipten ayırmıyorlar.",
    "4. **ABD piyasasında hiçbir ölçü ayırmıyor (0,52–0,55, aralıklar 0,50'yi içeriyor).** Sürekli",
    "   yükselen, düzeltmeleri sığ bir piyasada düşüşün derinliği dip olup olmadığını söylemiyor.",
    "   ASELS'te de zayıf. Gösterge piyasaya göre dürüst olmalı: bilgi olmayan yerde \"bilgi yok\"",
    "   demeli.",
    "5. **Kripto için karar vermek erken.** Değerler çok yüksek ama yalnızca 5–6 aday döneme dayanıyor;",
    "   4 yıllık ölçüler BTC'de ancak 2021'den sonra hesaplanabildiği için pratikte tek bir dibe",
    "   bakıyor (aralıklar 1,00–1,00 ya da 0,00–1,00 gibi anlamsız). Daha çok coin ve BTC'nin",
    "   2014–2017'si gerekli.",
    "6. **Kararlılık orta.** BIST serilerinde ölçüler ikinci yarıda (2014 sonrası) zayıflıyor (örn.",
    "   2 yıllık ortalamaya uzaklık BIST 100'de 0,87 → 0,71) ama 0,60'ın üstünde kalıyor. İlk yarıda",
    "   2001 ve 2008 gibi derin krizler var; derinlik o zaman daha belirleyiciydi.",
    "7. **Tekrar eden ölçüler.** 2 yıllık z-puanı, 3 yıl içindeki sıra ve 2 yıllık ortalamaya uzaklık",
    "   neredeyse aynı şeyi ölçüyor (0,89–0,94); birini seçmek yeter. Tüm zamanların zirvesinden",
    "   düşüş bunlarla 0,85'in altında ilişkili, ayrı bir bilgi taşıyor.",
    "8. **Bir yön tahmini tutmadı.** \"1 yıllık dibin tazeliği\"nde yüksek değeri (dipten uzun süre",
    "   geçmiş) ucuz saymıştık; tersi çıktı: dip günleri yeni bir 1 yıllık dibe yakın. Bu da büyük",
    "   ölçüde tanımdan geliyor; adaylar içinde zaten zayıf.",
    "",
    "## 3. adım için öneri",
    "",
    "- **Boyutlar:** derinlik (2 yıllık ortalamaya uzaklık), uzun vadeli derinlik (4 yıllık",
    "  ortalamaya uzaklık, olduğu yerde), tüm zamanların zirvesinden düşüş, 12 aylık getiri. Kısa",
    "  vadeli ölçüler dışarıda.",
    "- **Daha çok bağımsız örnek:** daha çok BIST hissesi (İş Yatırım, 2001'den) ve daha çok coin",
    "  (Binance), benzer durumları aynı piyasa grubunun içinde aramak için.",
    "- **Dürüstlük kuralı:** bir piyasada sınavı geçmeyen gösterge orada yüzde değil \"yeterli",
    "  bilgi yok\" yazmalı.",
]


def report(ss, auc_all, auc_cand, hit, prec, base, cand_base, cand_n, halves, pairs, charts, top, ranges) -> None:
    names = {m.key: m for m in MEASURES}
    cols = [s.key for s in ss]
    titles = {s.key: s.title for s in ss}
    order = auc_all.median(axis=1).sort_values(ascending=False).index

    L = [
        "# Ucuzluk araştırması — 2. adım: ölçüler",
        "",
        "_`scripts/research/ucuzluk/measures.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir; geçmişte dip günlerinin hangi ölçülerle ayırt edilebildiğine bakan bir incelemedir._",
        "",
        "**Hedef:** 1. adımdaki (d) \"Çevresine göre dip\" (günün 1 yıl öncesi ve sonrasındaki 2",
        "yılda, işlem günlerinin en fazla %20'si ondan ucuz). **BIST serileri dolar bazında.**",
        "Her ölçü yalnızca o güne kadarki fiyatlarla hesaplandı; süreler takvim günüyle.",
        "",
        "## Ölçüler",
        "",
        "| Ölçü | Tanım | Ucuz yönü (önceden) |",
        "|---|---|---|",
    ]
    for m in MEASURES:
        L.append(f"| {m.name} | {m.about} | {'düşük' if m.cheap_when == 'low' else 'yüksek'} |")
    L += [
        "",
        "## 1. Tüm günlerde ayırt etme gücü (AUC)",
        "",
        "AUC: rastgele bir dip gününde ölçünün, rastgele başka bir güne göre \"daha ucuz\" değerde",
        "olma ihtimali. 0,50 bilgi yok, 1,00 kusursuz; 0,50'nin altı beklenenin tersi demek.",
        "Sütun başlıklarında o serinin dip günü oranı var.",
        "",
        "| Ölçü | " + " | ".join(f"{titles[c]} ({pct(base[c])})" for c in cols) + " | Ortanca |",
        "|---|" + "---|" * (len(cols) + 1),
    ]
    for k in order:
        L.append(
            f"| {names[k].name} | "
            + " | ".join(fmt(auc_all.loc[k, c]) for c in cols)
            + f" | **{fmt(auc_all.loc[k].median())}** |"
        )
    L += [
        "",
        "## 2. Alarm olarak: kaç dip dönemini yakalıyor, ne sıklıkla haklı?",
        "",
        "Ölçünün o serideki en ucuz %20'lik değerleri \"alarm\" sayıldı (bu eşik tüm geçmişe bakarak",
        "seçildi; yalnızca karşılaştırma içindir). Hücre: yakalanan dip dönemi oranı · alarm",
        "günlerinin kaçta kaçı gerçekten dip (karşılaştırma için: serinin dip günü oranı başlıkta).",
        "",
        "| Ölçü | " + " | ".join(f"{titles[c]} ({pct(base[c])})" for c in cols) + " |",
        "|---|" + "---|" * len(cols),
    ]
    for k in order:
        L.append(
            f"| {names[k].name} | "
            + " | ".join(
                f"{pct(hit.loc[k, c]) if hit.loc[k, c] == hit.loc[k, c] else '—'} · {pct(prec.loc[k, c]) if prec.loc[k, c] == prec.loc[k, c] else '—'}"
                for c in cols
            )
            + " |"
        )
    order_c = auc_cand.median(axis=1).sort_values(ascending=False).index
    L += [
        "",
        "## 3. Dip mi, düşen bıçak mı?",
        "",
        "Bir günün (d) dibi olması için iki şart var: geçmiş yıla göre ucuz olmak (bugün bilinir) ve",
        "sonraki yılda da çok az günün daha ucuz olması (bilinmez). Aşağıda yalnızca **adaylar**",
        "var: geçmiş 1 yılın en ucuz %20'sinde olan günler. Soru: adaylardan hangileri gerçekten",
        "dip çıktı, hangileri düşmeye devam etti?",
        "",
        "| Seri | Adayların dip çıkma oranı | Aday dönemi |",
        "|---|---|---|",
    ]
    for c in cols:
        L.append(f"| {titles[c]} | {pct(cand_base[c])} | {cand_n[c]} |")
    L += [
        "",
        "Adaylar içinde AUC (0,50 = ölçü, dip ile düşen bıçağı ayırmıyor):",
        "",
        "| Ölçü | " + " | ".join(titles[c] for c in cols) + " | Ortanca | En düşük |",
        "|---|" + "---|" * (len(cols) + 2),
    ]
    for k in order_c:
        row = auc_cand.loc[k]
        L.append(
            f"| {names[k].name} | "
            + " | ".join(fmt(row[c]) for c in cols)
            + f" | **{fmt(row.median())}** | {fmt(row.min())} |"
        )
    L += [
        "",
        "**Şans payı.** Adaylar içindeki en iyi altı ölçünün AUC'si, aday dönemleri (günler değil,",
        "bütün dönemler) yeniden örneklenerek %90 aralığıyla. Aralık 0,50'yi içeriyorsa o seride",
        "ölçünün şanstan ayrılamadığı söylenebilir.",
        "",
        "| Ölçü | " + " | ".join(titles[c] for c in cols) + " |",
        "|---|" + "---|" * len(cols),
    ]
    for k in top:
        cells = []
        for c in cols:
            lo, hi = ranges[(k, c)]
            cells.append(f"{fmt(auc_cand.loc[k, c])} ({fmt(lo)}–{fmt(hi)})")
        L.append(f"| {names[k].name} | " + " | ".join(cells) + " |")
    L += [
        "",
        "## 4. Kararlılık: adaylar içinde ilk yarı ve ikinci yarı",
        "",
        "Uzun serilerde, adaylar içindeki AUC'nin dönemin ilk ve ikinci yarısında ayrı ayrı değeri.",
        "",
        "| Ölçü | ABD 1. | ABD 2. | BIST 100 ($) 1. | BIST 100 ($) 2. | THYAO ($) 1. | THYAO ($) 2. | GARAN ($) 1. | GARAN ($) 2. |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    by = {(k, m): (a1, a2, mid) for k, m, a1, a2, mid in halves}
    for k in order_c:
        cells = []
        for key in ["USMKT", "XU100", "THYAO", "GARAN"]:
            a1, a2, _ = by[(key, k)]
            cells += [fmt(a1), fmt(a2)]
        L.append(f"| {names[k].name} | " + " | ".join(cells) + " |")
    mids = {k: by[(k, MEASURES[0].key)][2] for k in ["USMKT", "XU100", "THYAO", "GARAN"]}
    L += [
        "",
        "Bölme günleri: " + ", ".join(f"{t} {mids[k].isoformat()}" for k, t in [("USMKT", "ABD"), ("XU100", "BIST 100"), ("THYAO", "THYAO"), ("GARAN", "GARAN")]) + ".",
        "",
        "## 5. Birbirinin tekrarı olan ölçüler",
        "",
        "Sıra korelasyonu (Spearman) 0,85 ve üstü olan çiftler; bunlardan biri yeterli olabilir:",
        "",
    ]
    for a, b, r in sorted(pairs, key=lambda x: -abs(x[2])):
        L.append(f"- {names[a].name} ↔ {names[b].name}: {fmt(r)}")
    L += READING
    L += ["", "## Grafikler", ""]
    for c in charts:
        L += [f"![{c}](img/{c})", ""]
    L += [
        "_Grafiklerde fiyatın altında, adaylar içinde en iyi ortanca AUC'ye sahip iki ölçü var._",
        "",
    ]
    (OUT / "02-olculer.md").write_text("\n".join(L) + "\n")
    print("report written")


if __name__ == "__main__":
    main()
