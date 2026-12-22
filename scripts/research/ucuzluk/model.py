"""Step 3 of the "ucuzluk" research: the "similar past situations" model, walked forward.

Target: definition (d) from step 1 ("Çevresine göre dip"). BIST in US dollars.

For a week of an asset, the model looks for the most similar past situations in the same
market group (BIST, crypto, US) and counts how many of them turned out to be dips:

- A situation is described by four numbers known on the day (step 2): where the price sits
  in its past year (rank1y), its distance to the 2-year average, its fall from the highest
  close so far, and the 12-month return. In the "ölçekli" variant the last three are divided
  by the asset's own yearly volatility (past 2 years), so a 30% fall in a calm bank and a
  30% fall in a coin are not taken as the same thing.
- Only situations whose outcome was already known on the query day are used: a day's (d)
  label needs the year after it, so a past day enters the pool 365 days later. The pool and
  its scaling are rebuilt at the start of each month from what was known then.
- The neighbours must be different periods: each at least 60 days from every other one
  (whatever the asset), so one crash seen in 30 stocks counts once. K = 20 such periods.
- Probability = (dips among the 20 + 4 × pool base rate) ÷ (20 + 4): a small pull toward
  the base rate, so 20 periods cannot say 0% or 100%.
- "Yeterli bilgi yok" when the pool knows fewer than 40 periods or fewer than 6 periods with
  a dip.

All choices above were fixed before running. The exam assets in splits.json are not loaded
here; step 4 uses them.

Run after fetch.py and splits.py:  python3 scripts/research/ucuzluk/model.py
Writes docs/arastirma/ucuzluk/03-benzer-durumlar.md and its images.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

from definitions import (  # noqa: E402
    CACHE,
    GRID,
    IMG,
    INK,
    MUTED,
    OUT,
    SHADE,
    Series,
    in_usd,
    label_d,
    load,
    pct,
    plain,
)
from measures import auc, fmt  # noqa: E402

HERE = Path(__file__).parent
K = 20  # distinct periods asked for
M = 4  # pull toward the base rate, in "periods"
BLOCK = 60  # days: one neighbour per calendar block
MIN_PERIODS = 40
MIN_DIP_PERIODS = 6
HORIZON = 365  # days after which a day's label is known (step 4 also tries 730)
FEATURES = ["rank1y", "ma2y", "ddath", "r12m"]
FEATURE_NAMES = {
    "rank1y": "1 yıl içindeki sıra",
    "ma2y": "2 yıllık ortalamaya uzaklık",
    "ddath": "Zirveden düşüş",
    "r12m": "12 aylık getiri",
}
GROUP_TITLES = {"bist": "BIST ($)", "crypto": "Kripto", "us": "ABD piyasası", "emtia": "Emtia (aylık)"}
GROUPS = ["bist", "crypto", "us", "emtia"]

# The candidate systems, written down before the full data was run. Each market gets the
# one that scores best on its development assets, if it passes the rule below; step 4 then
# examines that one on the unseen assets.
CANDIDATES = [
    ("A", "ham", False, "Ham dört ölçü"),
    ("B", "olcekli", False, "Ölçekli dört ölçü"),
    ("C", "olcekli4y", False, "Ölçekli dört ölçü + 4 yıllık ortalamaya uzaklık"),
    ("D", "olcekli", True, "Ölçekli dört ölçü, havuz yalnızca varlığın kendi geçmişi"),
]
# Selection rule: inside the candidates (cheapest 20% of the past year), the AUC's 90% range
# must lie above 0.50, and the Brier skill must beat "rank only"; among those passing, the
# highest AUC wins. None passing: the market shows "yeterli bilgi yok".


# ── Assets ───────────────────────────────────────────────────────────────────


@dataclass
class Asset:
    key: str
    title: str
    group: str
    dates: np.ndarray
    close: np.ndarray
    raw: np.ndarray = field(init=False)  # n × 5: FEATURES, then the 4-year one
    vol: np.ndarray = field(init=False)
    label: np.ndarray = field(init=False)

    def __post_init__(self) -> None:
        self.raw, self.vol = features(self.dates, self.close)
        self.label = label_d(Series(self.key, self.title, self.dates, self.close))

    def X(self, variant: str) -> np.ndarray:
        """ham: the four as they are; olcekli: the last three ÷ yearly volatility;
        olcekli4y: as olcekli, with the distance to the 4-year average added (also scaled);
        tek: only the distance to the 2-year average (step 4 compares against it)."""
        if variant == "tek":
            return self.raw[:, 1:2]
        if variant == "ham":
            return self.raw[:, :4]
        cols = 5 if variant == "olcekli4y" else 4
        out = self.raw[:, :cols].copy()
        out[:, 1:] = out[:, 1:] / self.vol[:, None]
        return out


def features(d: np.ndarray, c: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    p = pd.Series(c, index=pd.DatetimeIndex(d.astype("datetime64[ns]")))
    lp = np.log(p)
    warm = pd.Series(p.index >= p.index[0] + pd.Timedelta(days=730), index=p.index)
    rank1y = p.rolling("365D").apply(lambda w: (w[:-1] < w[-1]).mean() if len(w) > 1 else np.nan, raw=True)
    ma2y = np.log(p / p.rolling("730D").mean())
    ddath = np.log(p / p.cummax())
    lag = p.copy()
    lag.index = lag.index + pd.Timedelta(days=365)
    r12m = np.log(p / lag.reindex(p.index, method="ffill"))
    r = lp.diff()
    vol = r.rolling("730D").std() * np.sqrt(r.rolling("365D").count())
    warm4 = pd.Series(p.index >= p.index[0] + pd.Timedelta(days=1460), index=p.index)
    ma4y = np.log(p / p.rolling("1460D").mean()).where(warm4)
    X = pd.concat([rank1y, ma2y, ddath, r12m, ma4y], axis=1).where(warm, np.nan).to_numpy()
    return X, vol.where(warm).to_numpy()


def title_of(group: str, key: str) -> str:
    if key == "XU100":
        return "BIST 100 ($)"
    if group == "bist":
        return f"{key} ($)"
    if group == "crypto":
        return key.removesuffix("USDT")
    if group == "emtia":
        return COMMODITY_TITLES[key]
    if key.startswith("US_"):
        return INDUSTRY_TITLES[key]
    return "ABD piyasası"


INDUSTRY_TITLES = {
    "US_NoDur": "ABD dayanıksız tüketim",
    "US_Durbl": "ABD dayanıklı tüketim",
    "US_Manuf": "ABD imalat",
    "US_Enrgy": "ABD enerji",
    "US_Chems": "ABD kimya",
    "US_BusEq": "ABD teknoloji ve iş ekipmanı",
    "US_Telcm": "ABD telekom",
    "US_Utils": "ABD kamu hizmetleri",
    "US_Shops": "ABD perakende",
    "US_Hlth": "ABD sağlık",
    "US_Money": "ABD finans",
    "US_Other": "ABD diğer",
}


COMMODITY_TITLES = {
    "GOLD": "Altın",
    "SILVER": "Gümüş",
    "COPPER": "Bakır",
    "ALUMINUM": "Alüminyum",
    "NICKEL": "Nikel",
    "ZINC": "Çinko",
    "TIN": "Kalay",
    "LEAD": "Kurşun",
    "OIL": "Ham petrol",
    "URANIUM": "Uranyum",
}


def load_group(group: str, which: str = "dev", split: str | None = None) -> tuple[list[Asset], list[str]]:
    names = json.loads((HERE / "splits.json").read_text())[split or group][which]
    out, missing = [], []
    for key in names:
        if not (CACHE / f"{key}.csv").exists():
            missing.append(key)
            continue
        d, c = in_usd(key) if group == "bist" else load(key)
        if len(d) < 2 or (d[-1] - d[0]).astype(int) < 4 * 365:
            missing.append(key)
            continue
        out.append(Asset(key, title_of(group, key), group, d, c))
    return out, missing


# ── Walk-forward ─────────────────────────────────────────────────────────────


@dataclass
class Pool:
    X: np.ndarray
    y: np.ndarray
    known: np.ndarray  # day number from which the label is known
    block: np.ndarray
    asset: np.ndarray
    day: np.ndarray
    rank: np.ndarray  # rank1y, whatever the variant's columns (the gate and candidates use it)


def day_no(d: np.ndarray) -> np.ndarray:
    return d.astype("datetime64[D]").astype(np.int64)


def build_pool(assets: list[Asset], variant: str) -> Pool:
    parts = []
    for i, a in enumerate(assets):
        X = a.X(variant)
        ok = ~np.isnan(X).any(axis=1) & ~np.isnan(a.label)
        dn = day_no(a.dates)[ok]
        parts.append((X[ok], a.label[ok], dn + HORIZON, dn // BLOCK, np.full(ok.sum(), i), dn, a.raw[ok, 0]))
    cat = [np.concatenate([p[k] for p in parts]) for k in range(7)]
    return Pool(*cat)


def weekly(a: Asset) -> np.ndarray:
    """Index of the last trading day of each week."""
    wk = pd.Series(np.arange(len(a.dates)), index=pd.DatetimeIndex(a.dates.astype("datetime64[ns]")))
    return wk.resample("W-FRI").last().dropna().astype(int).to_numpy()


@dataclass
class Answer:
    p: float
    base: float
    picks: np.ndarray  # pool indexes of the neighbours (empty when no answer)


def ask(pool: Pool, avail: np.ndarray, z: np.ndarray, Z: np.ndarray, base: float) -> Answer:
    dist = ((Z - z) ** 2).sum(axis=1)
    L = min(len(dist), 6000)
    order = np.argpartition(dist, L - 1)[:L]
    order = order[np.argsort(dist[order])]
    days = pool.day[avail]
    pick = spread(order, days[order])
    if len(pick) < K and L < len(dist):
        order = np.argsort(dist)
        pick = spread(order, days[order])
    yy = pool.y[avail][pick]
    return Answer(float((yy.sum() + M * base) / (len(pick) + M)), base, np.flatnonzero(avail)[pick])


def spread(order: np.ndarray, days: np.ndarray) -> np.ndarray:
    """Nearest first, each at least BLOCK days from every one taken (whatever the asset)."""
    free = np.ones(len(order), dtype=bool)
    out = []
    while len(out) < K:
        k = int(np.argmax(free))
        if not free[k]:
            break
        out.append(order[k])
        free &= np.abs(days - days[k]) >= BLOCK
    return np.array(out, dtype=np.int64)


def walk(assets: list[Asset], variant: str, own_only: bool = False, pool: Pool | None = None) -> pd.DataFrame:
    pool = pool or build_pool(assets, variant)
    rows = []
    queries = []
    for i, a in enumerate(assets):
        X = a.X(variant)
        for j in weekly(a):
            if np.isnan(X[j]).any() or np.isnan(a.raw[j, 0]):
                continue
            queries.append((i, j, int(day_no(a.dates[j : j + 1])[0]), X[j]))
    queries.sort(key=lambda q: q[2])
    month_of = lambda dn: np.datetime64(int(dn), "D").astype("datetime64[M]")  # noqa: E731
    cur, avail_all, Z_all, mu, sd, base_all = None, None, None, None, None, None
    for i, j, dn, x in queries:
        m = month_of(dn)
        if m != cur:
            cur = m
            start = int(m.astype("datetime64[D]").astype(np.int64))
            avail_all = pool.known < start
            if avail_all.sum() > 0:
                Xa = pool.X[avail_all]
                mu, sd = Xa.mean(axis=0), Xa.std(axis=0) + 1e-12
                Z_all = (Xa - mu) / sd
                base_all = float(pool.y[avail_all].mean())
        a = assets[i]
        row = {
            "asset": a.key,
            "i": j,
            "day": dn,
            "y": a.label[j],
            "rank1y": a.raw[j, 0],
            "ma2y": a.raw[j, 1],
            "p": np.nan,
            "base": np.nan,
            "gate": np.nan,
            "picks": None,
        }
        avail = avail_all if not own_only else avail_all & (pool.asset == i)
        if avail is not None and avail.sum() > 0:
            blocks = np.unique(pool.block[avail])
            dip_blocks = np.unique(pool.block[avail & (pool.y == 1)])
            if len(blocks) >= MIN_PERIODS and len(dip_blocks) >= MIN_DIP_PERIODS:
                if own_only:
                    Xa = pool.X[avail]
                    Z, base = (Xa - mu) / sd, float(pool.y[avail].mean())
                else:
                    Z, base = Z_all, base_all
                ans = ask(pool, avail, (x - mu) / sd, Z, base)
                row["p"], row["base"], row["picks"] = ans.p, base, ans.picks
                # Gate only: the dip share of known days at about the same rank1y.
                near = avail & (np.abs(pool.rank - a.raw[j, 0]) <= 0.05)
                n = near.sum()
                row["gate"] = float((pool.y[near].sum() + M * base) / (n + M)) if n else base
        rows.append(row)
    return pd.DataFrame(rows)


def neighbours(assets: list[Asset], variant: str, key: str, when: np.datetime64) -> tuple[Answer, Pool]:
    pool = build_pool(assets, variant)
    i = next(k for k, a in enumerate(assets) if a.key == key)
    a = assets[i]
    j = int(np.searchsorted(a.dates, when, side="right") - 1)
    dn = int(day_no(a.dates[j : j + 1])[0])
    start = int(np.datetime64(dn, "D").astype("datetime64[M]").astype("datetime64[D]").astype(np.int64))
    avail = pool.known < start
    Xa = pool.X[avail]
    mu, sd = Xa.mean(axis=0), Xa.std(axis=0) + 1e-12
    ans = ask(pool, avail, (a.X(variant)[j] - mu) / sd, (Xa - mu) / sd, float(pool.y[avail].mean()))
    return ans, pool


# ── Scores ───────────────────────────────────────────────────────────────────


def scored(df: pd.DataFrame) -> pd.DataFrame:
    return df[~df["y"].isna() & ~df["p"].isna()]


def brier(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def skill(df: pd.DataFrame, col: str = "p") -> float:
    return 1 - brier(df[col].to_numpy(), df["y"].to_numpy()) / brier(df["base"].to_numpy(), df["y"].to_numpy())


def boot(df: pd.DataFrame, stat, n: int = 400, seed: int = 11) -> tuple[float, float]:
    """90% range, resampling 180-day calendar blocks (all assets of a block together)."""
    b = (df["day"] // 180).to_numpy()
    keys = np.unique(b)
    groups = {k: np.flatnonzero(b == k) for k in keys}
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        idx = np.concatenate([groups[k] for k in rng.choice(keys, len(keys))])
        v = stat(df.iloc[idx])
        if v == v:
            out.append(v)
    return (float(np.quantile(out, 0.05)), float(np.quantile(out, 0.95))) if out else (np.nan, np.nan)


def auc_cand(df: pd.DataFrame, col: str = "p") -> float:
    c = df[df["rank1y"] <= 0.2]
    return auc(c[col].to_numpy(), c["y"].to_numpy(), "high")


def calibration(df: pd.DataFrame) -> list[tuple[str, int, int, float, float]]:
    edges = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 1.0001]
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        s = df[(df["p"] >= lo) & (df["p"] < hi)]
        if len(s) == 0:
            continue
        periods = len(np.unique(s["day"] // BLOCK))
        out.append((f"%{round(lo * 100)}–{min(100, round(hi * 100))}", len(s), periods, float(s["p"].mean()), float(s["y"].mean())))
    return out


# ── Charts ───────────────────────────────────────────────────────────────────


def style(ax) -> None:
    ax.grid(True, color=GRID, linewidth=0.6)
    ax.tick_params(colors=MUTED, labelsize=8)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)


def spans(dt: np.ndarray, on: np.ndarray) -> list[tuple]:
    out, i = [], 0
    while i < len(on):
        if on[i]:
            j = i
            while j + 1 < len(on) and on[j + 1]:
                j += 1
            out.append((dt[i], dt[j]))
            i = j + 1
        else:
            i += 1
    return out


def chart_asset(a: Asset, df: pd.DataFrame, name: str, step: str = "03") -> str:
    dt = a.dates.astype(object)
    sub = df[df["asset"] == a.key]
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 6.2), sharex=True, dpi=110, gridspec_kw={"height_ratios": [1.3, 1]})
    for ax in (ax1, ax2):
        for s, e in spans(dt, a.label == 1):
            ax.axvspan(s, e, color=SHADE, alpha=0.22, linewidth=0)
        style(ax)
    ax1.plot(dt, a.close, color=INK, linewidth=1.1)
    ax1.set_yscale("log")
    ax1.yaxis.set_major_locator(matplotlib.ticker.LogLocator(base=10, subs=(1.0, 2.0, 5.0)))
    ax1.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(plain))
    ax1.yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
    ax1.set_title(f"{a.title} — yeşil: sonradan (d) dibi çıkan günler", loc="left", fontsize=10.5, color=INK)
    wd = a.dates[sub["i"].to_numpy()].astype(object)
    ax2.plot(wd, sub["p"].to_numpy() * 100, color=INK, linewidth=1.1)
    ax2.plot(wd, sub["base"].to_numpy() * 100, color=MUTED, linewidth=0.9, linestyle="--")
    ax2.set_ylim(0, 100)
    ax2.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _p: f"%{v:.0f}"))
    ax2.set_title("Model: o hafta bilinenlerle dip ihtimali (kesikli: havuzun genel oranı)", loc="left", fontsize=10.5, color=INK)
    blank = sub["p"].isna().to_numpy()
    for s, e in spans(wd, blank):
        ax2.axvspan(s, e, color="#9CA3AF", alpha=0.15, linewidth=0)
    if blank.any():
        first = np.flatnonzero(blank)[0]
        ax2.text(wd[first], 92, " bilgi yok", fontsize=8, color=MUTED, va="center")
    ax2.set_xlim(dt[0], dt[-1])
    years = (a.dates[-1] - a.dates[0]).astype("timedelta64[D]").astype(int) / 365.25
    ax2.xaxis.set_major_locator(mdates.YearLocator(base=10 if years > 40 else (2 if len(dt) > 4000 else 1)))
    ax2.xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
    fig.tight_layout()
    path = IMG / f"{step}-{name}.jpg"
    save(fig, path)
    return path.name


def chart_calibration(cals: dict[str, list], name: str, step: str = "03") -> str:
    fig, axes = plt.subplots(1, len(cals), figsize=(4.2 * len(cals), 4.2), dpi=110)
    for ax, (title, cal) in zip(np.atleast_1d(axes), cals.items()):
        style(ax)
        ax.plot([0, 100], [0, 100], color=MUTED, linewidth=0.9, linestyle="--")
        xs = [c[3] * 100 for c in cal]
        ys = [c[4] * 100 for c in cal]
        ax.plot(xs, ys, color=INK, linewidth=1.6, marker="o", markersize=5)
        for (lbl, n, per, _pm, _om), x, y in zip(cal, xs, ys):
            ax.annotate(f"{per} dilim", (x, y), textcoords="offset points", xytext=(6, -10), fontsize=7.5, color=MUTED)
        ax.set_xlim(0, 100)
        ax.set_ylim(0, 100)
        ax.set_xlabel("Modelin verdiği ihtimal", fontsize=8.5, color=MUTED)
        ax.set_ylabel("Gerçekte dip çıkan", fontsize=8.5, color=MUTED)
        fmtp = matplotlib.ticker.FuncFormatter(lambda v, _p: f"%{v:.0f}")
        ax.xaxis.set_major_formatter(fmtp)
        ax.yaxis.set_major_formatter(fmtp)
        ax.set_title(title, loc="left", fontsize=10.5, color=INK)
    fig.tight_layout()
    path = IMG / f"{step}-{name}.jpg"
    save(fig, path)
    return path.name


def save(fig, path: Path) -> None:
    png = path.with_suffix(".png")
    fig.savefig(png)
    plt.close(fig)
    from PIL import Image

    Image.open(png).convert("RGB").save(path, quality=85)
    png.unlink()


# ── Main ─────────────────────────────────────────────────────────────────────


@dataclass
class Run:
    df: pd.DataFrame
    pool: Pool
    assets: list[Asset]
    variant: str


def run(assets: list[Asset], variant: str, own_only: bool = False) -> Run:
    pool = build_pool(assets, variant)
    return Run(walk(assets, variant, own_only, pool), pool, assets, variant)


def main() -> None:
    groups, missing, runs = {}, {}, {}
    for g in GROUPS:
        groups[g], missing[g] = load_group(g)
        for code, variant, own, _ in CANDIDATES:
            runs[(g, code)] = run(groups[g], variant, own_only=own)
            print(g, code, "done")
    # Crypto cannot meet the fixed rule (40 known periods) yet; a looser look, labelled so.
    global MIN_PERIODS
    fixed = MIN_PERIODS
    MIN_PERIODS = 20
    for code, variant, own, _ in CANDIDATES[:2]:
        runs[("crypto", f"{code}-gevsek")] = run(groups["crypto"], variant, own_only=own)
    MIN_PERIODS = fixed
    print("runs done")
    write_report(groups, missing, runs)


# ── Report ───────────────────────────────────────────────────────────────────


def summary_row(df: pd.DataFrame) -> dict:
    s = scored(df)
    out = {"weeks": len(df), "cov": float(df["p"].notna().mean()) if len(df) else np.nan, "n": len(s)}
    keys = ["bss", "bss_lo", "bss_hi", "auc", "auc_lo", "auc_hi", "gate_auc", "ma_auc", "gate_bss"]
    if len(s) < 50 or (s["rank1y"] <= 0.2).sum() < 30:
        return out | {k: np.nan for k in keys}
    out["bss"] = skill(s)
    out["bss_lo"], out["bss_hi"] = boot(s, skill)
    out["gate_bss"] = skill(s, "gate")
    out["auc"] = auc_cand(s)
    out["auc_lo"], out["auc_hi"] = boot(s, auc_cand)
    out["gate_auc"] = auc_cand(s, "gate")
    c = s[s["rank1y"] <= 0.2]
    out["ma_auc"] = auc(c["ma2y"].to_numpy(), c["y"].to_numpy(), "low")
    return out


def passes(r: dict) -> bool:
    return r["auc_lo"] == r["auc_lo"] and r["auc_lo"] > 0.5 and r["bss"] > r["gate_bss"]


def choose(S: dict, g: str) -> str | None:
    ok = [c for c, *_ in CANDIDATES if passes(S[(g, c)])]
    return max(ok, key=lambda c: S[(g, c)]["auc"]) if ok else None


def rng(lo: float, hi: float) -> str:
    return f"{fmt(lo)} – {fmt(hi)}"


def fmt_feature(f: str, v: float) -> str:
    if f == "rank1y":
        return pct(v)
    return pct(np.exp(v) - 1)


def example_table(r: Run, row: pd.Series, monthly: bool) -> list[str]:
    pool, assets = r.pool, r.assets
    a = next(x for x in assets if x.key == row["asset"])
    when = pd.Timestamp(a.dates[int(row["i"])])
    span = when.strftime("%m.%Y") + " ayı" if monthly else when.strftime("%d.%m.%Y") + " haftası"
    L = [
        f"**{a.title}, {span}** — model: **{pct(row['p'])}**, havuzun genel oranı {pct(row['base'])}; "
        f"sonradan: **{'dip çıktı' if row['y'] == 1 else 'dip çıkmadı'}**.",
        "",
        "O gün: " + ", ".join(f"{FEATURE_NAMES[f]} {fmt_feature(f, a.raw[int(row['i']), k])}" for k, f in enumerate(FEATURES)) + ".",
        "",
        "| # | Benzer durum | Tarih | Sıra | 2y ort. | Zirveden | 12 ay | Sonra |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for n, k in enumerate(row["picks"], 1):
        b = assets[int(pool.asset[k])]
        jj = int(np.searchsorted(day_no(b.dates), pool.day[k]))
        raw = b.raw[jj]
        L.append(
            f"| {n} | {b.title} | {pd.Timestamp(b.dates[jj]).strftime('%m.%Y')} | "
            + " | ".join(fmt_feature(f, raw[q]) for q, f in enumerate(FEATURES))
            + f" | {'dip' if pool.y[k] == 1 else '—'} |"
        )
    dips = int(sum(pool.y[k] for k in row["picks"]))
    L += ["", f"Dip çıkan: 20 dönemden {dips}. İhtimal: ({dips} + 4 × {pct(row['base'])}) ÷ 24 = {pct(row['p'])}.", ""]
    return L


def examples(r: Run, key: str, monthly: bool = False) -> list[str]:
    x = scored(r.df)
    x = x[(x["asset"] == key) & (x["rank1y"] <= 0.2)]
    L = []
    for y in (1.0, 0.0):
        sub = x[x["y"] == y]
        if len(sub):
            L += example_table(r, sub.loc[sub["p"].idxmax()], monthly)
    return L


def write_report(groups, missing, runs) -> None:
    splits = json.loads((HERE / "splits.json").read_text())
    S = {k: summary_row(r.df) for k, r in runs.items()}
    chosen = {g: choose(S, g) for g in GROUPS}
    names = {c: t for c, _v, _o, t in CANDIDATES}
    L = [
        "# Ucuzluk araştırması — 3. adım: benzer geçmiş durumlar modeli",
        "",
        "_`scripts/research/ucuzluk/model.py` ile gerçek fiyatlardan üretildi. Yatırım tavsiyesi_",
        "_değildir; geçmişteki benzer durumların sonradan ne olduğunu sayan bir araştırmadır._",
        "",
        *(
            [
                f"> **Ara sonuç.** {len(missing['bist'])} BIST hissesinin verisi henüz inmedi; bu sürüm eksik",
                "> veriyle üretildi ve tüm hisseler inince yeniden üretilecek. Sayılar değişebilir.",
                "",
            ]
            if missing["bist"]
            else []
        ),
        "## Nasıl çalışıyor",
        "",
        "Bir varlığın bir haftası için model, aynı piyasa grubunda **geçmişteki en benzer 20 durumu**",
        "bulur ve kaçının sonradan (d) \"çevresine göre dip\" çıktığını sayar.",
        "",
        "- **Benzerlik ölçülerle:** 1 yıl içindeki sıra, 2 yıllık ortalamaya uzaklık, zirveden düşüş,",
        "  12 aylık getiri (2. adımın seçtikleri). Hepsi yalnızca o güne kadarki fiyatlarla.",
        "- **Sonucu bilinen durumlar:** bir günün dip olup olmadığı ancak 1 yıl sonra belli olur;",
        "  o yüzden bir gün havuza 365 gün sonra girer. Havuz her ay başında, o gün bilinenlerle",
        "  yeniden kurulur. Yani her hafta, gerçekte o hafta bilinebilecek olanla hesaplandı.",
        "- **20 farklı dönem:** seçilen komşuların her biri diğerlerinden en az 60 gün uzakta olmalı",
        "  (hangi varlık olursa olsun). 2008 çöküşünü 20 hisse birlikte yaşadıysa bu bir dönem sayılır.",
        "- **İhtimal:** (dip çıkanlar + 4 × havuzun genel oranı) ÷ 24. Küçük bir çekiş: 20 dönem",
        "  %0 ya da %100 diyemez.",
        "- **Yeterli bilgi yok:** havuz 40'tan az dönem ya da dip içeren 6'dan az dönem biliyorsa.",
        "",
        "## Her piyasaya ayrı sistem",
        "",
        "Her piyasa grubu (BIST, kripto, ABD, emtia) için aşağıdaki dört aday, tam veri",
        "çalıştırılmadan önce koda yazıldı. **Yalnızca bu dört aday denendi.**",
        "",
        "| Aday | Sistem |",
        "|---|---|",
    ]
    for c, _v, _o, t in CANDIDATES:
        L.append(f"| {c} | {t} |")
    L += [
        "",
        "_Ölçekli: zirveden düşüş, ortalamalara uzaklık ve 12 aylık getiri, varlığın kendi son 2",
        "yıllık oynaklığına bölünür; sakin bir bankada %30 düşüş ile bir coinde %30 düşüş aynı",
        "sayılmasın diye._",
        "",
        "**Seçim kuralı (önceden yazıldı):** geçmiş yılın en ucuz %20'sindeki haftalarda dip ile",
        "düşen bıçağı ayırma gücünün (AUC) %90 aralığı 0,50'nin tamamen üstünde olmalı ve ihtimallerin",
        "isabeti (Brier becerisi) yalnızca 1 yıl içindeki sıraya bakmaktan iyi olmalı. Geçenler",
        "arasında AUC'si en yüksek olan seçilir. Hiçbiri geçmezse o piyasada gösterge **\"yeterli",
        "bilgi yok\"** yazar. Seçilen sistem 4. adımda görülmemiş sınav varlıklarında sınanacak.",
        "",
        "## Veri ve ayrılmış sınav varlıkları",
        "",
        "Varlıklar ikiye ayrıldı (`splits.json`, sabit tohumla rastgele, sonuçlara bakmadan). Model",
        "yalnızca **geliştirme** varlıklarıyla kuruldu; **sınav** varlıklarının verisine bu adımda",
        "hiç bakılmadı. Borsadan çıkmış (TRKCM, ANACM) ve çökmüş (FTT, WAVES) varlıklar bilerek",
        "dahil: yalnızca ayakta kalanlara bakmak sonucu güzelleştirir. Emtia aylık ortalama",
        "fiyatlarla (Dünya Bankası, IMF); altın geliştirmede, gümüş sınavda.",
        "",
        "| Grup | Geliştirme | Sınav (4. adıma saklı) |",
        "|---|---|---|",
    ]
    for g in GROUPS:
        dev = ", ".join(a.title.replace(" ($)", "") for a in groups[g])
        miss = f" _(inemedi: {', '.join(missing[g])})_" if missing[g] else ""
        ex = ", ".join(COMMODITY_TITLES.get(x, x.removesuffix("USDT")) for x in splits[g]["exam"]) or "—"
        L.append(f"| {GROUP_TITLES[g]} | {dev}{miss} | {ex} |")
    L += [
        "",
        "## Sonuçlar",
        "",
        "- **Kapsam:** haftaların kaçında bir ihtimal verebildi (geri kalanı \"bilgi yok\").",
        "- **Brier becerisi:** ihtimallerin isabeti, \"her hafta havuzun genel oranını söylemek\"e",
        "  göre ne kadar iyi (0 = ondan iyi değil, 1 = kusursuz).",
        "- **Adaylar içinde AUC:** geçmiş yılın en ucuz %20'sindeki haftalarda dip çıkanlara,",
        "  çıkmayanlardan daha yüksek ihtimal verme oranı (0,50 = ayırmıyor). Parantezde %90 aralık",
        "  (180 günlük takvim dilimleri yeniden örneklenerek).",
        "- **Yalnızca sıra:** aynı yöntem, ama yalnızca 1 yıl içindeki sıraya bakarak. **Tek ölçü:**",
        "  yalnızca 2 yıllık ortalamaya uzaklık.",
        "",
        "| Grup | Aday | Kapsam | Brier becerisi (%90) | Adaylar içinde AUC (%90) | Yalnızca sıra (AUC · Brier) | Tek ölçü | Kural |",
        "|---|---|---|---|---|---|---|---|",
    ]
    def line(g: str, code: str, label: str) -> str:
        r = S[(g, code)]
        if r["bss"] != r["bss"]:
            return f"| {GROUP_TITLES[g]} | {label} | {pct(r['cov']) if r['cov'] == r['cov'] else '—'} | — | — | — | — | yeterli veri yok |"
        mark = "**seçildi**" if chosen.get(g) == code else ("geçti" if passes(r) else "geçmedi")
        return (
            f"| {GROUP_TITLES[g]} | {label} | {pct(r['cov'])} | {fmt(r['bss'])} ({rng(r['bss_lo'], r['bss_hi'])}) | "
            f"**{fmt(r['auc'])}** ({rng(r['auc_lo'], r['auc_hi'])}) | {fmt(r['gate_auc'])} · {fmt(r['gate_bss'])} | "
            f"{fmt(r['ma_auc'])} | {mark} |"
        )
    for g in GROUPS:
        for c, *_ in CANDIDATES:
            L.append(line(g, c, c))
    for c in ["A-gevsek", "B-gevsek"]:
        L.append(line("crypto", c, f"{c[0]}, gevşek").replace("**seçildi**", "—").replace("| geçti |", "| (kurala dahil değil) |").replace("| geçmedi |", "| (kurala dahil değil) |"))
    L += [
        "",
        "_Kripto \"gevşek\": sabit kural (40 bilinen dönem) kriptoda sağlanamadığı için yalnızca",
        "inceleme amacıyla 20 dönemle de çalıştırıldı. Bu satırlar seçime katılmıyor._",
        "",
        "### Seçilen sistemler",
        "",
        "| Piyasa | Sistem | Uygulamada |",
        "|---|---|---|",
    ]
    for g in GROUPS:
        c = chosen[g]
        L.append(f"| {GROUP_TITLES[g]} | {f'{c}: {names[c]}' if c else '—'} | {'yüzde (4. adımdaki sınavı geçerse)' if c else 'yeterli bilgi yok'} |")
    L += [
        "",
        "## Kalibrasyon: \"%40\" dendiğinde gerçekten %40 mı?",
        "",
        "Seçilen (ya da seçilemediyse B) sistemin ihtimalleri aralıklara bölündü; her aralıkta",
        "ortalama ihtimal ile gerçekte dip çıkma oranı. \"Dilim\" sütunu haftaların kaç farklı 60",
        "günlük takvim diliminden geldiğini gösterir: az dilimli satırlar güvenilmez.",
        "",
    ]
    cals = {}
    for g in GROUPS:
        code = chosen[g] or "B"
        key = (g, code) if not (g == "crypto" and S[(g, code)]["bss"] != S[(g, code)]["bss"]) else ("crypto", "B-gevsek")
        cal = calibration(scored(runs[key].df))
        if not cal:
            continue
        title = f"{GROUP_TITLES[g]}, {key[1].replace('-gevsek', ', gevşek')}"
        cals[title] = cal
        L += [f"**{title}**", "", "| Aralık | Hafta | Dilim | Ortalama ihtimal | Gerçekte dip |", "|---|---|---|---|---|"]
        for lbl, n, per, pm, om in cal:
            L.append(f"| {lbl} | {n} | {per} | {pct(pm)} | {pct(om)} |")
        L.append("")
    L += [f"![Kalibrasyon](img/{chart_calibration(cals, 'kalibrasyon')})", ""]

    for g in GROUPS:
        code = chosen[g]
        if not code:
            continue
        df = scored(runs[(g, code)].df)
        L += [
            f"## {GROUP_TITLES[g]}: varlık varlık (aday {code})",
            "",
            f"| Varlık | Puanlanan {'ay' if g == 'emtia' else 'hafta'} | Adaylar içinde AUC | Brier becerisi |",
            "|---|---|---|---|",
        ]
        for a in groups[g]:
            s = df[df["asset"] == a.key]
            if len(s) < 30 or (s["rank1y"] <= 0.2).sum() < 10:
                continue
            L.append(f"| {a.title} | {len(s)} | {fmt(auc_cand(s))} | {fmt(skill(s))} |")
        L.append("")

    L += ["## Grafikler", ""]
    shown = [("bist", "XU100"), ("bist", "THYAO"), ("emtia", "GOLD"), ("us", "USMKT")]
    for g, key in shown:
        a = next((x for x in groups[g] if x.key == key), None)
        if a is None:
            continue
        code = chosen[g] or "B"
        L += [f"![{key}](img/{chart_asset(a, runs[(g, code)].df, key.lower())})", ""]
        if not chosen[g]:
            L += [f"_{GROUP_TITLES[g]}: hiçbir aday kuralı geçmedi; grafik B adayıyla, yalnızca inceleme için._", ""]
    btc = next(x for x in groups["crypto"] if x.key == "BTCUSDT")
    L += [f"![BTC](img/{chart_asset(btc, runs[('crypto', 'B-gevsek')].df, 'btc-gevsek')})", "", "_BTC grafiği B adayı ve gevşek kuralla (yalnızca inceleme)._", ""]

    L += [
        "## \"Neden?\" — modelin gösterdiği benzer durumlar",
        "",
        "Uygulamadaki \"Neden?\" ekranı bunu gösterecek: ihtimalin arkasındaki 20 benzer durum ve",
        "sonradan ne oldukları. Örnekler adaylar içinden otomatik seçildi: dip çıkanlar içinde en",
        "yüksek ihtimal verilen hafta ve dip çıkmayanlar içinde en yüksek ihtimal verilen hafta",
        "(yanlış alarm).",
        "",
    ]
    for g, key in [("bist", "XU100"), ("emtia", "GOLD")]:
        code = chosen[g]
        if code:
            L += examples(runs[(g, code)], key, monthly=(g == "emtia"))
    L += READING
    (OUT / "03-benzer-durumlar.md").write_text("\n".join(L) + "\n")
    print("report written", chosen)


READING: list[str] = [
    "## Okuma (22.12.2026 verisiyle)",
    "",
    "**1. BIST ($): sistem çalışıyor ama basit bir ölçüden açıkça iyi değil.** A adayı kuralı",
    "geçti: ucuz haftalarda dip çıkanları %59 oranında doğru sıralıyor (aralık 0,56–0,63) ve",
    "kalibrasyonu çok iyi; \"%38\" denen haftaların %37'si, \"%64\" denenlerin %62'si gerçekten dip",
    "çıktı. Yalnızca 1 yıllık sıraya bakan yöntem ise hiç ayıramıyor (0,52). Ama **tek başına",
    "\"2 yıllık ortalamaya uzaklık\" aynı işi 0,61 ile yapıyor**, yani modelin sıralama gücü",
    "büyük ölçüde bu tek ölçüden geliyor. Modelin artısı, yüzdeyi geçmişte sayılmış gerçek",
    "durumlara bağlaması ve \"Neden?\" diye gösterebilmesi; tek ölçü yalnızca sıralar, yüzde",
    "vermez. Bu fark 4. adımda ayrıca ölçülecek: aynı yöntem yalnızca bu tek ölçüyle de",
    "sınava girecek (seçimi değiştirmez, yalnızca karşılaştırma).",
    "",
    "**2. Seçim veriye duyarlı.** Yalnızca 4 BIST serisiyle yapılan ara çalıştırmada C seçilmişti;",
    "23 seriyle A seçildi ve C kuralı geçemedi (aralığın alt ucu 0,51, ama Brier becerisi",
    "basit yöntemin altında). Kural önceden yazıldığı için sonuca göre değiştirilmedi. A ile",
    "B'nin farkı (0,59 / 0,58) anlamlı değil. Varlık varlık dağılım geniş: TUPRS 0,83,",
    "OTKAR 0,80 ama ENKAI 0,41, VESTL 0,44, DOHOL 0,46. Bu yüzden tek bir hissede gösterilen",
    "yüzde, grubun ortalama başarısından daha az güvenilir okunmalı.",
    "",
    "**3. Emtia (aylık): C seçildi ve burada model tek ölçüyü biraz geçiyor** (0,62 / 0,60).",
    "Kalibrasyon %0–60 arasında iyi; en üst aralıkta (%65 denen 31 ay, 19 dilim) gerçekte %45",
    "çıktı, yani yüksek yüzdeler abartılı. Altın tek başına zayıf (0,54); sınavdaki gümüş bu",
    "yüzden önemli. Veri aylık ortalama olduğu için dipler günlük veriden daha yumuşak",
    "görünür; uygulamada günlük fiyata uygulanınca aynı başarı beklenmemeli, 4. adımda",
    "ayrıca bakılacak.",
    "",
    "**4. ABD piyasası: \"yeterli bilgi yok\".** Dört aday da 0,50'nin altında kaldı (0,36–0,44)",
    "ve kalibrasyon ters dönüyor: \"%64\" denen haftaların yalnızca %5'i dip çıktı. ABD'de",
    "yalnızca tek bir piyasa serisi var (1926'dan beri). Olası açıklama (sınanmadı): az sayıdaki",
    "büyük düşüşte (1929–32, 2000–02, 2008) ucuzlama uzun sürdü; geçmiş benzerleri \"dip yakın\"",
    "dedirtirken gerçekte fiyat düşmeye devam etti. Uygulamada ABD hisseleri için bu gösterge yüzde değil \"yeterli bilgi yok\"",
    "yazacak. Tek tek ABD hisselerinin uzun, hayatta kalma yanlılığı olmayan verisi bulunursa",
    "yeniden denenebilir.",
    "",
    "**5. Kripto: \"yeterli bilgi yok\".** Binance verisi en erken 2017'de başlıyor; kuralın",
    "istediği 40 ayrı dönem birikmiyor. Gevşek kuralla (yalnızca inceleme) bakıldığında da",
    "sonuç kötü (0,34–0,35): modelin daha yüksek yüzde verdiği ucuz haftalar daha seyrek dip",
    "çıktı. Yani sorun yalnızca veri azlığı değil; eldeki veri de yöntemin kriptoda",
    "işlemediğini gösteriyor.",
    "",
    "**6. Bilinen sınırlar.**",
    "- *Hayatta kalma yanlılığı:* BIST listesi bugün işlem gören (ve ANACM gibi birleşmeyle",
    "  çıkan) hisselerden oluşuyor; tamamen batıp kote olmaktan çıkanlar yok. Bu, dip",
    "  oranını olduğundan yüksek gösterebilir.",
    "- *Erken yıllarda bilgi yok:* havuz önce dolmalı; BIST 100 için yüzde ancak 2010'dan",
    "  sonra çıkıyor (grafikteki gri alan).",
    "- *Etiket geç belli olur:* (d) tanımı bir yıl sonrasına baktığı için son 12 ayın sonucu",
    "  henüz bilinmiyor; bu haftalar puanlamaya girmedi.",
    "",
    "**Sonraki adım (4):** seçilen iki sistem (BIST A, emtia C) hiç görmedikleri sınav",
    "varlıklarında (19 BIST hissesi; gümüş, bakır, kurşun, petrol, kalay) aynı kuralla",
    "sınanacak, ayrıca 2+2 yıllık pencereyle kontrol edilecek. Sınavı geçemeyen piyasada",
    "uygulama yine \"yeterli bilgi yok\" gösterecek.",
]


if __name__ == "__main__":
    main()
