"""Step 1 of the "ucuzluk" research: three candidate definitions of a cheap day, looked at
on real prices. Each definition judges a day by what the price did AFTER it, so it is a
hindsight label (the thing a future indicator would try to estimate), never an indicator.

(a) "Sınırlı düşüş, belirgin yükseliş": over the next 365 days the price never went more
    than 20% below the day's close and at some point rose at least 30% above it.
(b) "Sonraki yılın dibi": on at least 80% of the trading days of the next 365 days the
    price was above the day's close.
(c) "1 ve 2 yıl sonra kârda": the close 365 days later and the close 730 days later are both
    above the day's close.
(d) "Çevresine göre dip" (added after looking at a–c): within the two years around the day
    (365 days before and after), at most 20% of the trading days were cheaper than it. Cheap
    against the past as well as the future, so a strong rally's later days do not count.

Run after fetch.py:  python3 scripts/research/ucuzluk/definitions.py
Writes docs/arastirma/ucuzluk/01-ucuz-tanimlari.md and its images.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

HERE = Path(__file__).parent
CACHE = HERE / ".cache"
ROOT = HERE.parents[2]
OUT = ROOT / "docs" / "arastirma" / "ucuzluk"
IMG = OUT / "img"

YEAR = 365
GAP_DAYS = 30  # labelled days closer than this belong to one episode


@dataclass
class Series:
    key: str
    title: str
    dates: np.ndarray  # datetime64[D]
    close: np.ndarray


def load(name: str) -> tuple[np.ndarray, np.ndarray]:
    with open(CACHE / f"{name}.csv") as f:
        rows = list(csv.DictReader(f))
    d = np.array([r["date"] for r in rows], dtype="datetime64[D]")
    c = np.array([float(r["close"]) for r in rows])
    return d, c


def in_usd(name: str) -> tuple[np.ndarray, np.ndarray]:
    d, c = load(name)
    fd, fx = load("USDTRY")
    idx = np.searchsorted(fd, d, side="right") - 1  # the rate on the day or the last before
    ok = idx >= 0
    return d[ok], c[ok] / fx[idx[ok]]


def series() -> list[Series]:
    out = [
        Series("BTC", "Bitcoin (USD)", *load("BTCUSDT")),
        Series("ETH", "Ethereum (USD)", *load("ETHUSDT")),
        Series("USMKT", "ABD piyasası, temettüler dahil (USD)", *load("USMKT")),
    ]
    for code, name in [("XU100", "BIST 100"), ("THYAO", "THYAO"), ("ASELS", "ASELS"), ("GARAN", "GARAN")]:
        if not (CACHE / f"{code}.csv").exists():
            continue
        out.append(Series(f"{code}-TL", f"{name} (TL)", *load(code)))
        out.append(Series(f"{code}-USD", f"{name} (USD)", *in_usd(code)))
    return out


# ── The three labels ─────────────────────────────────────────────────────────


def forward_bounds(d: np.ndarray, days: int) -> tuple[np.ndarray, np.ndarray]:
    """For each day: the index range (exclusive start, inclusive end) of the next `days` days."""
    end = np.searchsorted(d, d + np.timedelta64(days, "D"), side="right") - 1
    return np.arange(len(d)), end


def label_a(s: Series) -> np.ndarray:
    c, d = s.close, s.dates
    _, end = forward_bounds(d, YEAR)
    out = np.full(len(c), np.nan)
    last = d[-1]
    for i in range(len(c)):
        if d[i] + np.timedelta64(YEAR, "D") > last or end[i] <= i:
            continue
        w = c[i + 1 : end[i] + 1]
        out[i] = float(w.min() >= 0.8 * c[i] and w.max() >= 1.3 * c[i])
    return out


def label_b(s: Series) -> np.ndarray:
    c, d = s.close, s.dates
    _, end = forward_bounds(d, YEAR)
    out = np.full(len(c), np.nan)
    last = d[-1]
    for i in range(len(c)):
        if d[i] + np.timedelta64(YEAR, "D") > last or end[i] <= i:
            continue
        w = c[i + 1 : end[i] + 1]
        out[i] = float((w > c[i]).mean() >= 0.8)
    return out


def close_at(d: np.ndarray, c: np.ndarray, when: np.ndarray) -> np.ndarray:
    idx = np.searchsorted(d, when, side="right") - 1
    return c[idx]


def label_c(s: Series) -> np.ndarray:
    c, d = s.close, s.dates
    out = np.full(len(c), np.nan)
    ok = d + np.timedelta64(2 * YEAR, "D") <= d[-1]
    p1 = close_at(d, c, d[ok] + np.timedelta64(YEAR, "D"))
    p2 = close_at(d, c, d[ok] + np.timedelta64(2 * YEAR, "D"))
    out[ok] = ((p1 > c[ok]) & (p2 > c[ok])).astype(float)
    return out


def label_d(s: Series) -> np.ndarray:
    c, d = s.close, s.dates
    out = np.full(len(c), np.nan)
    lo = np.searchsorted(d, d - np.timedelta64(YEAR, "D"), side="left")
    hi = np.searchsorted(d, d + np.timedelta64(YEAR, "D"), side="right") - 1
    for i in range(len(c)):
        if d[i] - np.timedelta64(YEAR, "D") < d[0] or d[i] + np.timedelta64(YEAR, "D") > d[-1]:
            continue
        w = c[lo[i] : hi[i] + 1]
        out[i] = float((w < c[i]).mean() <= 0.2)
    return out


DEFS = [
    ("a", "Sınırlı düşüş, belirgin yükseliş", label_a),
    ("b", "Sonraki yılın dibi", label_b),
    ("c", "1 ve 2 yıl sonra kârda", label_c),
    ("d", "Çevresine göre dip", label_d),
]


# ── Summaries ────────────────────────────────────────────────────────────────


def episodes(d: np.ndarray, lab: np.ndarray) -> list[tuple[date, date, int]]:
    """Runs of cheap days, joining runs less than GAP_DAYS apart: (start, end, cheap days)."""
    days = d[lab == 1]
    if len(days) == 0:
        return []
    out = []
    start = prev = days[0]
    n = 1
    for x in days[1:]:
        if (x - prev).astype(int) > GAP_DAYS:
            out.append((start.astype(date), prev.astype(date), n))
            start, n = x, 0
        prev = x
        n += 1
    out.append((start.astype(date), prev.astype(date), n))
    return out


def drawdown(c: np.ndarray) -> np.ndarray:
    return c / np.maximum.accumulate(c) - 1


def pct(x: float) -> str:
    v = round(x * 100)
    return f"−%{-v}" if v < 0 else f"%{v}"


def month(x: date) -> str:
    names = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"]
    return f"{names[x.month - 1]} {x.year}"


def biggest_move(s: Series) -> str:
    """The largest one-day change (a check for unadjusted splits), with its sign and day."""
    r = s.close[1:] / s.close[:-1] - 1
    k = int(np.argmax(np.abs(np.log1p(r))))
    sign = "+" if r[k] > 0 else "−"
    return f"{sign}{pct(abs(float(r[k])))} ({s.dates[k + 1].astype(date).isoformat()})"


# ── Charts ───────────────────────────────────────────────────────────────────

def plain(v: float, _pos: int) -> str:
    """Axis numbers as written in Turkish: 45.000, 1,5."""
    if v >= 100:
        return f"{v:,.0f}".replace(",", ".")
    if v >= 1:
        return f"{v:.1f}".rstrip("0").rstrip(".").replace(".", ",")
    return f"{v:.3f}".rstrip("0").replace(".", ",")


INK = "#1F2430"
MUTED = "#6B7280"
GRID = "#E5E7EB"
SHADE = "#2A9D8F"  # one hue: the cheap days of each panel


def chart(s: Series, labels: dict[str, np.ndarray]) -> str:
    fig, axes = plt.subplots(len(DEFS), 1, figsize=(10, 10.6), sharex=True, dpi=110)
    dt = s.dates.astype("datetime64[D]").astype(object)
    for ax, (key, name, _) in zip(axes, DEFS):
        lab = labels[key]
        ax.plot(dt, s.close, color=INK, linewidth=1.1)
        ax.set_yscale("log")
        ax.yaxis.set_major_locator(matplotlib.ticker.LogLocator(base=10, subs=(1.0, 2.0, 5.0)))
        ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(plain))
        ax.yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
        # Cheap days: thin vertical spans, merged where they touch.
        on = lab == 1
        i = 0
        while i < len(on):
            if on[i]:
                j = i
                while j + 1 < len(on) and on[j + 1]:
                    j += 1
                ax.axvspan(dt[i], dt[j] + timedelta(days=1), color=SHADE, alpha=0.28, linewidth=0)
                i = j + 1
            else:
                i += 1
        unknown = np.isnan(lab)
        # Unknown at the start (d needs a year before) and at the end.
        if unknown[0]:
            k = int(np.argmin(unknown))
            ax.axvspan(dt[0], dt[k], color=GRID, alpha=0.7, linewidth=0)
        if unknown[-1]:
            k = len(unknown) - int(np.argmin(unknown[::-1]))
            first_unknown = dt[k]
            ax.axvspan(first_unknown, dt[-1], color=GRID, alpha=0.7, linewidth=0)
            ax.text(
                first_unknown,
                0.04,
                " henüz bilinmiyor",
                transform=ax.get_xaxis_transform(),
                color=MUTED,
                fontsize=8,
            )
        share = np.nanmean(lab)
        ax.set_title(
            f"({key}) {name} — ucuz günler: {pct(share)}",
            loc="left",
            fontsize=10.5,
            color=INK,
        )
        ax.grid(True, color=GRID, linewidth=0.6)
        ax.tick_params(colors=MUTED, labelsize=8)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color(GRID)
    axes[-1].set_xlim(dt[0], dt[-1])
    axes[-1].xaxis.set_major_locator(mdates.YearLocator(base=2 if len(dt) > 4000 else 1))
    axes[-1].xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
    fig.suptitle(
        f"{s.title}: dört tanıma göre sonradan ucuz çıkan günler (yeşil bant)",
        x=0.01,
        ha="left",
        fontsize=12,
        color=INK,
    )
    fig.tight_layout(rect=(0, 0, 1, 0.97))
    IMG.mkdir(parents=True, exist_ok=True)
    name = f"01-{s.key.lower()}.png"
    fig.savefig(IMG / name)
    plt.close(fig)
    # JPG for the repo (smaller), then drop the PNG.
    try:
        from PIL import Image

        Image.open(IMG / name).convert("RGB").save(IMG / name.replace(".png", ".jpg"), quality=85)
        (IMG / name).unlink()
        name = name.replace(".png", ".jpg")
    except ImportError:
        pass
    return name


# ── Report ───────────────────────────────────────────────────────────────────


READING = [
    "",
    "## Okuma (bu çalıştırmanın sayılarıyla)",
    "",
    "1. **(a), (b) ve (c) çok cömert.** Günlerin %16–75'ini ucuz sayıyorlar. Kripto ve BIST'te",
    "   ucuz dedikleri günlerin büyük kısmı bir yükselişin ortası: o gün fiyat zaten önceki yılın",
    "   en düşüğünün %50+ üstündeydi (BTC ve ETH'de %63–74, BIST serilerinde %37–58). Bu tanımlar",
    "   \"ucuz muydu?\" sorusunu değil, \"buradan almak sonradan kazandırdı mı?\" sorusunu",
    "   cevaplıyor. Oranları da çoğunlukla varlığın genel eğilimine bağlı: sakin ve sürekli",
    "   yükselen ABD piyasasında yükseliş ortası az (%3–4) ama (c) günlerin %75'ine ucuz diyor.",
    "2. **TL yanıltıyor.** Enflasyon nominal TL fiyatını sürekli yukarı taşıdığı için BIST'in TL",
    "   serilerinde tanımlar çok daha sık ucuz der (BIST 100'de (c): TL'de %69, dolarda %36).",
    "   Ucuzluk BIST için **dolar** ya da enflasyondan arındırılmış TL üzerinden ölçülmeli.",
    "3. **(d) sezgiye en yakın tanım.** Günlerin yalnızca %10–16'sını işaretliyor ve neredeyse",
    "   hiçbiri bir yükselişin ortasında değil (%0–13). (d)'nin dip günlerinin büyük kısmını",
    "   (%51–100) diğer tanımlar da ucuz sayıyor; yani (d) onların ortak çekirdeği. BTC'de",
    "   işaretlediği dönemler Aralık 2018, Mart 2020 ve Haziran 2022 – Ocak 2023 dipleri.",
    "4. **Bedeli: az sayıda ayrı dönem.** (d) daha seyrek olduğu için öğrenilecek bağımsız örnek",
    "   azalıyor: BTC'de 5, ETH'de 8 dip dönemi var. Kripto geçmişi kısa; ileride birden çok",
    "   varlığı birlikte kullanmak gerekecek. ABD piyasasında 63 yılda 44 dönem var.",
    "5. **Veri notları.** En büyük günlük hareketler bilinen olaylar: Mart 2020, Ekim 1987,",
    "   Şubat 2001, Ağustos 2018. İki şüpheli gün kontrol edildi, ikisi de gerçek: ASELS'in",
    "   3 Mart 2003'teki −%22'si o gün BIST 100'ün de %12,5 düştüğü gün (1 Mart tezkeresinin",
    "   reddinden sonraki ilk seans). THYAO'nun 9 Aralık 2004'teki −%18'i 3–8 Aralık arası işlem",
    "   görmemesinin (fiyat sabit, ortalama fiyat 0) ardından geliyor; düzeltilmemiş fiyat da",
    "   8,2'den 6,7'ye iniyor, yani bir düzeltme hatası değil.",
    "",
    "## Karar için sorular",
    "",
    "- Ana hedef **(d)** olsun mu? (a) ikinci bir bakış olarak (\"riski sınırlı fırsat\") tutulabilir.",
    "- (d)'nin eşiği **%20** mi kalsın, yoksa daha seyrek ve sert dipler için **%10** mu olsun?",
    "- Pencere **1 yıl önce + 1 yıl sonra** mı? Haftalık, uzun vadeli bakış için 2 + 2 yıl da denenebilir.",
    "- BIST için **dolar** mı, **enflasyondan arındırılmış TL** mi? İkincisi için TÜFE serisi",
    "  uygulamada zaten var.",
]


def main() -> None:
    rows = []
    detail = []
    for s in series():
        labels = {k: f(s) for k, _, f in DEFS}
        img = chart(s, labels)
        dd = drawdown(s.close)
        first, last = s.dates[0].astype(date), s.dates[-1].astype(date)
        cells = []
        lines = [f"### {s.title}", "", f"![{s.title}](img/{img})", ""]
        lines.append(
            f"Veri: {first.isoformat()} → {last.isoformat()} ({len(s.close)} işlem günü). "
            f"En büyük tek günlük hareket: {biggest_move(s)}."
        )
        lines.append("")
        lines.append("| Tanım | Ucuz gün oranı | Ayrı dönem | Ucuz günlerde zirveden ortanca düşüş | Tüm günlerde | Son bilinen gün |")
        lines.append("|---|---|---|---|---|---|")
        for key, name, _ in DEFS:
            lab = labels[key]
            known = ~np.isnan(lab)
            share = float(np.nanmean(lab))
            eps = episodes(s.dates, lab)
            dd_cheap = float(np.median(dd[lab == 1])) if (lab == 1).any() else float("nan")
            dd_all = float(np.median(dd[known]))
            last_known = s.dates[known][-1].astype(date) if known.any() else None
            cells.append(f"{pct(share)} · {len(eps)}")
            lines.append(
                f"| ({key}) {name} | {pct(share)} | {len(eps)} | "
                f"{pct(dd_cheap) if dd_cheap == dd_cheap else '—'} | {pct(dd_all)} | "
                f"{last_known.isoformat() if last_known else '—'} |"
            )
        lines.append("")
        # Where the definitions agree.
        a, b, c = (labels[k] for k in "abc")
        both = ~np.isnan(a) & ~np.isnan(b) & ~np.isnan(c)
        if both.any():
            all3 = float(((a == 1) & (b == 1) & (c == 1))[both].mean())
            any1 = float(((a == 1) | (b == 1) | (c == 1))[both].mean())
            lines.append(
                f"(a), (b), (c) üçünün de ucuz dediği günler: {pct(all3)}; en az birinin dediği: {pct(any1)}."
            )
            lines.append("")
        # How much of (d)'s cheap days the others also call cheap, and the reverse.
        dd_ = labels["d"]
        for k in "abc":
            x = labels[k]
            ok = ~np.isnan(x) & ~np.isnan(dd_)
            if (dd_[ok] == 1).any() and (x[ok] == 1).any():
                cover = float((x[ok][dd_[ok] == 1] == 1).mean())
                inside = float((dd_[ok][x[ok] == 1] == 1).mean())
                gen = {"a": "nın", "b": "nin", "c": "nin"}[k]  # a'nın, be'nin, ce'nin
                too = "da" if k == "a" else "de"
                lines.append(
                    f"- ({k}) ile (d): (d)'nin dip günlerinden ({k})'{gen} {too} ucuz saydığı: {pct(cover)}; "
                    f"({k})'{gen} ucuz günlerinden dip olan: {pct(inside)}."
                )
        lines.append("")
        # Rallies counted as cheap: share of each label's cheap days that were already 50%+
        # above the lowest close of the year before.
        lo_year = np.array(
            [
                s.close[max(0, np.searchsorted(s.dates, s.dates[i] - np.timedelta64(YEAR, "D"))) : i + 1].min()
                for i in range(len(s.close))
            ]
        )
        above = s.close / lo_year - 1 >= 0.5
        parts = []
        for k, _, _ in DEFS:
            x = labels[k]
            if (x == 1).any():
                parts.append(f"({k}) {pct(float(above[x == 1].mean()))}")
        lines.append(
            "Ucuz sayılan günlerden, önceki 1 yılın en düşüğünün şimdiden %50+ üstünde olanlar "
            "(yükselişin ortası): " + ", ".join(parts) + "."
        )
        lines.append("")
        # The episodes of (b), the strictest-looking one, with their dates.
        eps_b = episodes(s.dates, labels["b"])
        if eps_b:
            longest = sorted(eps_b, key=lambda e: -e[2])[:6]
            lines.append(
                "(b)'nin en uzun ucuz dönemleri: "
                + "; ".join(f"{month(e[0])} – {month(e[1])} ({e[2]} gün)" for e in sorted(longest))
                + "."
            )
            lines.append("")
        rows.append(f"| {s.title} | {first.year}–{last.year} | " + " | ".join(cells) + " |")
        lines.append("")
        detail.extend(lines)

    head = [
        "# Ucuzluk araştırması — 1. adım: \"ucuz\" ne demek?",
        "",
        "_Bu belge `scripts/research/ucuzluk/definitions.py` ile gerçek fiyatlardan üretildi._",
        "_Yatırım tavsiyesi değildir; bir göstergenin neyi tahmin etmeye çalışacağını seçmek için_",
        "_geçmişe bakan bir incelemedir._",
        "",
        "## Amaç",
        "",
        "Bir ucuzluk göstergesi bir şeyi tahmin edecekse, o şeyin ne olduğu önce tanımlanmalı.",
        "Aşağıdaki dört tanım bir günü **ondan sonra olanlara** bakarak ucuz sayar; yani bunlar",
        "geriye dönük birer etikettir, gösterge değildir. Sonraki adımlarda gösterge, bugünün",
        "verisiyle bu etiketin ihtimalini tahmin etmeye çalışacak.",
        "",
        "| Tanım | Bir gün ucuzdur, eğer… | Bakılan süre |",
        "|---|---|---|",
        "| **(a) Sınırlı düşüş, belirgin yükseliş** | Sonraki 365 günde fiyat o günün %20'sinden fazla altına hiç inmedi **ve** bir noktada en az %30 üstüne çıktı | 1 yıl |",
        "| **(b) Sonraki yılın dibi** | Sonraki 365 günün işlem günlerinin en az %80'inde fiyat o günün üstündeydi | 1 yıl |",
        "| **(c) 1 ve 2 yıl sonra kârda** | 365 gün sonraki **ve** 730 gün sonraki kapanış o günün üstünde | 2 yıl |",
        "| **(d) Çevresine göre dip** _(a–c'ye bakınca eklendi)_ | Günün 1 yıl öncesi ve 1 yıl sonrasını kapsayan 2 yılda, işlem günlerinin en fazla %20'si ondan ucuz | 1 yıl önce + 1 yıl sonra |",
        "",
        "Son 1 yılın (c'de 2 yılın) günleri için henüz sonuç yok; (d) ilk yıl için de bilinmez:",
        "grafiklerde gri bölge.",
        "",
        "## Veri",
        "",
        "- **Kripto:** Binance herkese açık piyasa verisi (`data-api.binance.vision`), USDT paritesi,",
        "  Ağustos 2017'den. Yahoo bu sunucudan istek kabul etmediği için 2014–2017 arası bu adımda yok.",
        "- **BIST:** İş Yatırım (`HisseTekil`), 2001'den; aynı satırlarda BIST 100 ve Dolar/TL kuru",
        "  gelir. Her BIST serisi hem **TL** hem **dolar** olarak incelendi.",
        "- **ABD piyasası:** Kenneth R. French Veri Kütüphanesi, tüm NYSE/AMEX/NASDAQ hisselerinin",
        "  günlük getirisi (piyasa primi + risksiz faiz), Temmuz 1963'ten (uygulamanın testlerindeki",
        "  5 faktör dosyası; kütüphanenin sunucusu buradan erişilemeyen bir adrese yönlendiriyor);",
        "  temettüler dahil bir toplam getiri endeksi. Yahoo erişilemediği için tek tek ABD hissesi",
        "  bu adımda yok.",
        "",
        "## Özet",
        "",
        "Her hücre: ucuz gün oranı · ayrı ucuz dönem sayısı (30 günden yakın günler bir dönem sayılır).",
        "",
        "| Seri | Yıllar | (a) | (b) | (c) | (d) |",
        "|---|---|---|---|---|---|",
    ]
    OUT.mkdir(parents=True, exist_ok=True)
    text = "\n".join(head + rows + READING + ["", "## Seriler", ""] + detail + [""])
    (OUT / "01-ucuz-tanimlari.md").write_text(text)
    print("\n".join(rows))


if __name__ == "__main__":
    main()
