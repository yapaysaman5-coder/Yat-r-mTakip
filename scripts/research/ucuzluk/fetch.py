"""Downloads the daily prices the "ucuzluk" research uses into .cache/ (not committed).

Sources (the app's own, asked plainly, without pretending to be a browser):
- Binance public market data (data-api.binance.vision): BTCUSDT, ETHUSDT daily candles.
- İş Yatırım (HisseTekil): BIST stocks, with BIST 100 and USD/TRY on the same rows.
- Kenneth R. French Data Library: US market (all NYSE/AMEX/NASDAQ stocks) daily returns,
  Mkt-RF + RF, a total-return series (dividends included), from the copy in the tests.

Run: python3 scripts/research/ucuzluk/fetch.py [BTCUSDT THYAO USMKT ...]
"""

import csv
import io
import json
import time
import urllib.request
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

CACHE = Path(__file__).parent / ".cache"
CACHE.mkdir(exist_ok=True)


def get(url: str, tries: int = 4) -> bytes:
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retried, then raised
            if attempt == tries - 1:
                raise
            print(f"  retry {url[:80]}: {e}")
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("unreachable")


def write(name: str, rows: list[tuple[str, float]]) -> None:
    rows = sorted({d: c for d, c in rows if c > 0}.items())
    if not rows:
        print(f"{name}: no data")
        return
    with open(CACHE / f"{name}.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "close"])
        w.writerows(rows)
    print(f"{name}: {len(rows)} days, {rows[0][0]} → {rows[-1][0]}")


def binance(symbol: str) -> None:
    rows: list[tuple[str, float]] = []
    start = 1_483_228_800_000  # 2017-01-01; the first candle comes back if it is later
    while True:
        url = (
            "https://data-api.binance.vision/api/v3/klines"
            f"?symbol={symbol}&interval=1d&startTime={start}&limit=1000"
        )
        page = json.loads(get(url))
        if not page:
            break
        for k in page:
            day = datetime.fromtimestamp(k[0] / 1000, tz=timezone.utc).date().isoformat()
            rows.append((day, float(k[4])))
        if len(page) < 1000:
            break
        start = page[-1][0] + 86_400_000
    write(symbol, rows)


def isyatirim(stock: str, first_year: int) -> None:
    own: list[tuple[str, float]] = []
    xu100: list[tuple[str, float]] = []
    usdtry: list[tuple[str, float]] = []
    # Years, each kept on disk, so a stopped download goes on from where it was. The server
    # waits ~16 s before any answer and long transfers sometimes get cut: a year that fails
    # three times is asked again in quarters.
    parts = CACHE / "parts"
    parts.mkdir(exist_ok=True)
    this_year = date.today().year

    def ask(y: int, a: str, b: str, tries: int) -> bytes:
        url = (
            "https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/"
            f"HisseTekil?hisse={stock}&startdate={a}-{y}&enddate={b}-{y}"
        )
        return get(url, tries=tries)

    def kept(path: Path) -> bool:  # an empty file is a cut answer, not data
        return path.exists() and path.stat().st_size > 0

    def year_rows(y: int) -> list:
        whole = parts / f"{stock}-{y}.json"
        if kept(whole):
            return json.loads(whole.read_text()).get("value") or []
        started = any(kept(parts / f"{stock}-{y}-{q}.json") for q in ("01-01", "01-04", "01-07", "01-10"))
        try:
            if started:
                raise RuntimeError("quarters already begun")
            raw = ask(y, "01-01", "31-12", 3)
            rows = json.loads(raw).get("value") or []  # checked before it is kept
            if y != this_year:  # the running year is not final
                whole.write_bytes(raw)
            return rows
        except Exception:  # noqa: BLE001 - asked again in quarters
            pass
        rows = []
        for a, b in (("01-01", "31-03"), ("01-04", "30-06"), ("01-07", "30-09"), ("01-10", "31-12")):
            part = parts / f"{stock}-{y}-{a}.json"
            if kept(part):
                rows += json.loads(part.read_bytes()).get("value") or []
                continue
            for _ in range(8):  # the server sometimes answers with an empty body
                raw = ask(y, a, b, 8)
                try:
                    got = json.loads(raw).get("value") or []
                    break
                except ValueError:
                    time.sleep(5)
            else:
                raise RuntimeError(f"{stock} {y} {a}: no readable answer")
            if y != this_year:
                part.write_bytes(raw)
            rows += got
        return rows

    for y in range(first_year, this_year + 1):
        for r in year_rows(y):
            d, m, yy = r["HGDG_TARIH"].split("-")
            day = f"{yy}-{m}-{d}"
            if r.get("HGDG_KAPANIS"):
                own.append((day, float(r["HGDG_KAPANIS"])))
            if r.get("END_DEGER"):
                xu100.append((day, float(r["END_DEGER"])))
            if r.get("DD_DEGER"):
                usdtry.append((day, float(r["DD_DEGER"])))
    write(stock, own)
    if stock == "THYAO":
        write("XU100", xu100)
        write("USDTRY", usdtry)


def french_market() -> None:
    """From the copy stored with the app's tests (the library's own server now redirects
    to a host this environment does not reach): 5-factor daily file, July 1963 on."""
    path = (
        Path(__file__).parents[3]
        / "src/data/market/__tests__/fixtures/F-F_Research_Data_5_Factors_2x3_daily_CSV.zip"
    )
    z = zipfile.ZipFile(path)
    text = z.read(z.namelist()[0]).decode("latin-1")
    level = 100.0
    rows: list[tuple[str, float]] = []
    for line in text.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 7 or not parts[0].isdigit() or len(parts[0]) != 8:
            continue
        mkt_rf, rf = float(parts[1]), float(parts[6])
        level *= 1 + (mkt_rf + rf) / 100
        d = parts[0]
        rows.append((f"{d[:4]}-{d[4:6]}-{d[6:]}", level))
    write("USMKT", rows)


# The 12 US industry portfolios (value-weighted daily returns, CRSP, from July 1926), from
# the library's own server. Portfolios, not stocks: no survivor bias inside an industry.
INDUSTRIES = ["NoDur", "Durbl", "Manuf", "Enrgy", "Chems", "BusEq", "Telcm", "Utils", "Shops", "Hlth", "Money", "Other"]


def french_industries() -> None:
    raw = get("https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/12_Industry_Portfolios_daily_CSV.zip")
    z = zipfile.ZipFile(io.BytesIO(raw))
    lines = z.read(z.namelist()[0]).decode("latin-1").splitlines()
    start = next(i for i, l in enumerate(lines) if "Value Weighted Returns -- Daily" in l)
    head = [h.strip() for h in lines[start + 1].split(",")[1:]]
    assert head == INDUSTRIES, head
    level = {k: 100.0 for k in INDUSTRIES}
    rows: dict[str, list[tuple[str, float]]] = {k: [] for k in INDUSTRIES}
    for line in lines[start + 2 :]:
        parts = [p.strip() for p in line.split(",")]
        if len(parts) != 13 or not parts[0].isdigit():
            break  # end of the value-weighted table
        d = parts[0]
        for k, v in zip(INDUSTRIES, parts[1:]):
            r = float(v)
            if r <= -99:  # missing
                continue
            level[k] *= 1 + r / 100
            rows[k].append((f"{d[:4]}-{d[4:6]}-{d[6:]}", level[k]))
    for k in INDUSTRIES:
        write(f"US_{k}", rows[k])


# Gate.io (formerly Bter) has daily USDT candles from January 2014 for BTC and LTC (ETH from
# March 2016), years before Binance (August 2017). Used only to lengthen those series. Checked
# against Binance on 1000 overlapping BTC days: median ratio 1.0001, 98% of days within 3%.
GATE_COINS = ["BTC", "ETH", "LTC"]


def gate(coin: str) -> None:
    start, end = 1388534400, int(time.time())  # 2014-01-01 → now
    rows: list[tuple[str, float]] = []
    a = start
    while a < end:
        b = min(a + 998 * 86400, end)
        url = f"https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair={coin}_USDT&interval=1d&from={a}&to={b}"
        for r in json.loads(get(url)):
            if r[7] == "true":  # finished days only
                d = datetime.fromtimestamp(int(r[0]), timezone.utc).date().isoformat()
                rows.append((d, float(r[2])))
        a = b + 86400
        time.sleep(1)
    write(f"{coin}USDT_GATE", rows)


RAW = "https://raw.githubusercontent.com/datasets"
# Monthly averages (not closes). Gold and silver: World Bank Pink Sheet (datahub core
# datasets); the gold price was fixed until the early 1970s and silver until 1967, so those
# years are left out. The rest: IMF primary commodity prices, from 1980.
IMF_COLUMNS = {
    "COPPER": "Copper",
    "ALUMINUM": "Aluminum",
    "NICKEL": "Nickel",
    "ZINC": "Zinc",
    "TIN": "Tin",
    "LEAD": "Lead",
    "OIL": "Crude Oil - petroleum-simple average of three spot prices",
    "URANIUM": "Uranium",
}


def gold_silver() -> None:
    rows = csv.DictReader(io.StringIO(get(f"{RAW}/gold-prices/main/data/monthly.csv").decode()))
    write("GOLD", [(f"{r['Date']}-01", float(r["Price"])) for r in rows if r["Date"] >= "1972-01"])
    rows = csv.DictReader(io.StringIO(get(f"{RAW}/silver-prices/main/data/monthly.csv").decode()))
    write("SILVER", [(r["date"], float(r["price_usd_per_troy_ounce"])) for r in rows if r["date"] >= "1968-01-01"])


def imf() -> None:
    rows = list(csv.DictReader(io.StringIO(get(f"{RAW}/commodity-prices/main/data/commodity-prices_v2.csv").decode())))
    for name, col in IMF_COLUMNS.items():
        write(name, [(r["Date"], float(r[col])) for r in rows if r.get(col)])


COMMODITIES = ["GOLD", "SILVER", *IMF_COLUMNS]

# Step 3 widens the set. Delisted names are in on purpose (TRKCM and ANACM merged into SISE
# in 2020; FTT, WAVES, OMG, EOS, XMR and IOTA were dropped or crashed), so that the sample
# is not only the survivors. LUNA is left out: Binance reused its symbol for a new coin.
MORE_BIST = (
    "AKBNK ISCTR YKBNK VAKBN HALKB SKBNK SAHOL KCHOL DOHOL ALARK ENKAI TKFEN EREGL KRDMD "
    "TUPRS PETKM SISE ARCLK VESTL FROTO TOASO OTKAR BIMAS MGROS ULKER AEFES CCOLA TCELL "
    "TTKOM NETAS SASA ECILC TAVHL AYGAZ DEVA ISGYO TRKCM ANACM"
).split()
MORE_COINS = (
    "BNB XRP LTC ADA TRX ETC XLM LINK DOGE BCH NEO ATOM ZEC DASH VET QTUM ONT FTT WAVES "
    "OMG EOS XMR IOTA"
).split()

if __name__ == "__main__":
    import sys

    only = set(sys.argv[1:])
    jobs = {
        "BTCUSDT": lambda: binance("BTCUSDT"),
        "ETHUSDT": lambda: binance("ETHUSDT"),
        "THYAO": lambda: isyatirim("THYAO", 2001),
        "ASELS": lambda: isyatirim("ASELS", 2001),
        "GARAN": lambda: isyatirim("GARAN", 2001),
        "USMKT": french_market,
    }
    jobs["GOLD"] = gold_silver
    jobs["IMF"] = imf
    jobs["INDUSTRY"] = french_industries
    for coin in GATE_COINS:
        jobs[f"{coin}USDT_GATE"] = lambda coin=coin: gate(coin)
    for code in MORE_BIST:
        jobs[code] = lambda code=code: isyatirim(code, 2001)
    for coin in MORE_COINS:
        jobs[f"{coin}USDT"] = lambda coin=coin: binance(f"{coin}USDT")
    names = [n for n in sys.argv[1:] if n in jobs] or list(jobs)  # in the order asked
    for name in names:
        job = jobs[name]
        if only and (CACHE / f"{name}.csv").exists() and "--again" not in sys.argv:
            continue
        try:
            job()
        except Exception as e:  # noqa: BLE001 - one stock failing should not stop the rest
            print(f"{name}: failed ({e}); left out")
