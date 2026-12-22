"""
Bar-by-bar Pine Script emulator, written independently of the TypeScript code: every
indicator below is the published Pine source translated statement by statement, and
every built-in follows the Pine reference's own definition (sma loops, ema/rma with
`na(sum[1]) ? sma : ...`, na propagation, division by zero = na).
"""
import json, math, random, sys

NA = float('nan')
def na(x): return x is None or (isinstance(x, float) and math.isnan(x))
def nz(x, y=0.0): return y if na(x) else x
def pmax(*a): return NA if any(na(x) for x in a) else max(a)
def pmin(*a): return NA if any(na(x) for x in a) else min(a)
def pdiv(a, b): return NA if na(a) or na(b) or b == 0 else a / b
def gt(a, b): return (not na(a)) and (not na(b)) and a > b
def lt(a, b): return (not na(a)) and (not na(b)) and a < b
def ge(a, b): return (not na(a)) and (not na(b)) and a >= b
def add(a, b): return NA if na(a) or na(b) else a + b
def sub(a, b): return NA if na(a) or na(b) else a - b
def mul(a, b): return NA if na(a) or na(b) else a * b

class S:
    """A series: values of past bars; s[k] is k bars back."""
    def __init__(self): self.v = []
    def set(self, x):
        self.v.append(x); return x
    def __getitem__(self, k):
        i = len(self.v) - 1 - k
        return self.v[i] if 0 <= i < len(self.v) else NA

class SMA:
    def __init__(self, n): self.n = n; self.s = S()
    def __call__(self, x):
        self.s.set(x)
        if len(self.s.v) < self.n: return NA
        tot = 0.0
        for i in range(self.n):
            v = self.s[i]
            if na(v): return NA
            tot += v / self.n
        return tot

class SUM:
    def __init__(self, n): self.n = n; self.s = S()
    def __call__(self, x):
        self.s.set(x)
        if len(self.s.v) < self.n: return NA
        tot = 0.0
        for i in range(self.n):
            v = self.s[i]
            if na(v): return NA
            tot += v
        return tot

class Smooth:
    def __init__(self, n, alpha): self.sma = SMA(n); self.alpha = alpha; self.out = S()
    def __call__(self, x):
        seed = self.sma(x)  # Pine evaluates sma on every bar
        if na(self.out[0]):
            r = seed
        else:
            r = add(mul(self.alpha, x), (1 - self.alpha) * nz(self.out[0]))
        return self.out.set(r)

def EMA(n): return Smooth(n, 2 / (n + 1))
def RMA(n): return Smooth(n, 1 / n)

class WMA:
    def __init__(self, n): self.n = n; self.s = S()
    def __call__(self, x):
        self.s.set(x)
        if len(self.s.v) < self.n: return NA
        norm = 0.0; tot = 0.0
        for i in range(self.n):
            v = self.s[i]
            if na(v): return NA
            w = (self.n - i) * self.n
            norm += w; tot += v * w
        return tot / norm

class EXT:
    def __init__(self, n, f): self.n = n; self.f = f; self.s = S()
    def __call__(self, x):
        self.s.set(x)
        if len(self.s.v) < self.n: return NA
        w = [self.s[i] for i in range(self.n)]
        if any(na(v) for v in w): return NA
        return self.f(w)
def HIGHEST(n): return EXT(n, max)
def LOWEST(n): return EXT(n, min)
def STDEV(n):
    def f(w):
        m = sum(w) / len(w)
        return math.sqrt(sum((v - m) ** 2 for v in w) / len(w))
    return EXT(n, f)
def DEV(n):
    def f(w):
        m = sum(w) / len(w)
        return sum(abs(v - m) for v in w) / len(w)
    return EXT(n, f)

class VALUEWHEN:
    def __init__(self, occ): self.occ = occ; self.hits = []
    def __call__(self, cond, src):
        if cond: self.hits.append(src)
        k = len(self.hits) - 1 - self.occ
        return self.hits[k] if k >= 0 else NA

class FIXNAN:
    def __init__(self): self.last = NA
    def __call__(self, x):
        if not na(x): self.last = x
        return self.last

class RSI:
    def __init__(self, n): self.up = RMA(n); self.dn = RMA(n); self.prev = NA
    def __call__(self, x):
        ch = sub(x, self.prev); self.prev = x
        u = self.up(pmax(ch, 0.0)); d = self.dn(NA if na(ch) else -min(ch, 0.0))
        if na(u) or na(d): return NA
        return 100.0 if d == 0 else 0.0 if u == 0 else 100 - 100 / (1 + u / d)

def run(bars):
    """bars: list of (o,h,l,c). Returns dict name -> list."""
    out = {}
    def rec(name, v): out.setdefault(name, []).append(v)
    O, H, L, C = S(), S(), S(), S()
    # state per study
    st = {}
    def g(key, factory):
        if key not in st: st[key] = factory()
        return st[key]

    for bi, (o, h, l, c) in enumerate(bars):
        O.set(o); H.set(h); L.set(l); C.set(c)
        tr_f = NA if na(C[1]) else max(h - l, abs(h - C[1]), abs(l - C[1]))   # ta.tr (false)
        tr_t = h - l if na(C[1]) else tr_f                                     # ta.tr(true)

        # ---- MavilimW (IAssyObN) ----
        def mav(tag, src, f=3, s=5):
            t = f + s; F = s + t; Ft = t + F; Sm = F + Ft
            M1 = g(tag+'1', lambda: WMA(f))(src)
            M2 = g(tag+'2', lambda: WMA(s))(M1)
            M3 = g(tag+'3', lambda: WMA(t))(M2)
            M4 = g(tag+'4', lambda: WMA(F))(M3)
            M5 = g(tag+'5', lambda: WMA(Ft))(M4)
            return g(tag+'6', lambda: WMA(Sm))(M5)
        rec('mavw', mav('mv', c))
        # ---- MavW Ort (5kepc9Mz) ----
        rec('ubyz', mav('ub', pmax(C[1], h)))
        rec('abyz', mav('ab', pmin(C[1], l)))
        # ---- A2MK (WNTQYIRN) ----
        SR1 = g('a2sr', lambda: EMA(10))((pmax(C[1], h) + pmin(C[1], l)) / 2 if not na(C[1]) else NA)
        k4 = g('a2k4', lambda: EMA(6))(g('a2h', lambda: HIGHEST(3))(SR1))
        k5 = g('a2k5', lambda: EMA(6))(g('a2l', lambda: LOWEST(3))(SR1))
        rec('a2_sr1', SR1); rec('a2_ysl', k5 if gt(SR1, k4) else k4)
        # ---- TrendStop (pzxh4E8H), pr2 = 1 ----
        up = sub(h, H[1]); down = NA if na(L[1]) else -(l - L[1])
        truerange = g('tsr', lambda: RMA(14))(tr_f)
        plus = g('tsfp', FIXNAN)(pdiv(mul(100, g('tsp', lambda: RMA(14))(up if (gt(up, down) and gt(up, 0)) else 0.0)), truerange))
        minus = g('tsfm', FIXNAN)(pdiv(mul(100, g('tsm', lambda: RMA(14))(down if (gt(down, up) and gt(down, 0)) else 0.0)), truerange))
        M1 = g('tsM1', lambda: EMA(1))(c)
        MACD = sub(g('ts12', lambda: EMA(12))(c), g('ts26', lambda: EMA(26))(c))
        K2 = g('tsvw', lambda: VALUEWHEN(0))(gt(MACD, 0) and gt(plus, minus), M1)
        rec('ts_k2', K2); rec('ts_k3', mul(K2, 0.975))

        # ---- OTT (zVhoDQME): VAR + stops ----
        def var(tag, src, length):
            valpha = 2 / (length + 1)
            hs = g(tag+'src', S); hs.set(src)
            vud1 = src - hs[1] if gt(src, hs[1]) else 0.0
            vdd1 = hs[1] - src if lt(src, hs[1]) else 0.0
            vUD = g(tag+'ud', lambda: SUM(9))(vud1)
            vDD = g(tag+'dd', lambda: SUM(9))(vdd1)
            vCMO = nz(pdiv(sub(vUD, vDD), add(vUD, vDD)))
            V = g(tag+'V', S)
            return V.set(nz(mul(valpha * abs(vCMO), src)) + (1 - valpha * abs(vCMO)) * nz(V[0]))
        def stops(tag, MAvg, percent):
            LS = g(tag+'LS', S); SS = g(tag+'SS', S); D = g(tag+'D', S)
            fark = mul(MAvg, percent * 0.01)
            longStop = sub(MAvg, fark)
            longStopPrev = nz(LS[0], longStop)
            longStop = pmax(longStop, longStopPrev) if gt(MAvg, longStopPrev) else longStop
            shortStop = add(MAvg, fark)
            shortStopPrev = nz(SS[0], shortStop)
            shortStop = pmin(shortStop, shortStopPrev) if lt(MAvg, shortStopPrev) else shortStop
            d = nz(D[0], 1)
            d = 1 if (d == -1 and gt(MAvg, shortStopPrev)) else (-1 if (d == 1 and lt(MAvg, longStopPrev)) else d)
            LS.set(longStop); SS.set(shortStop); D.set(d)
            return longStop if d == 1 else shortStop
        def ott_raw(tag, MAvg, percent):
            MT = stops(tag, MAvg, percent)
            o_ = mul(MT, (200 + percent) / 200) if gt(MAvg, MT) else mul(MT, (200 - percent) / 200)
            return g(tag+'OTT', S).set(o_)
        MAvg = var('ottv', c, 2)
        ottS = ott_raw('ott', MAvg, 1.4)
        rec('ott_support', MAvg); rec('ott_ott', g('ottOTT', S)[2])
        # ---- MOST (EMA 3, %2) ----
        exMov = g('mostE', lambda: EMA(3))(c)
        rec('most_ex', exMov); rec('most_most', stops('most', exMov, 2.0))
        # ---- HOTT / LOTT (HUjKv3nY) ----
        highs = g('hlh', lambda: HIGHEST(10))(h); lows = g('hll', lambda: LOWEST(10))(l)
        ott_raw('hott', var('hv', highs, 2), 0.6); ott_raw('lott', var('lv', lows, 2), 0.6)
        rec('hott', g('hottOTT', S)[2]); rec('lott', g('lottOTT', S)[2])
        # ---- AlphaTrend (o50NYLAZ), novolumedata = true ----
        ATR = g('atA', lambda: SMA(14))(tr_f)
        upT = sub(l, mul(ATR, 1)); downT = add(h, mul(ATR, 1))
        AT = g('atS', S)
        r = g('atR', lambda: RSI(14))(c)
        prev = nz(AT[0])
        v = (prev if lt(upT, prev) else upT) if ge(r, 50) else (prev if gt(downT, prev) else downT)
        AT.set(v); rec('at', v); rec('at2', AT[2])
        # ---- SuperTrend (r6dAP7yi) ----
        atr = g('stA', lambda: RMA(10))(tr_t)
        src = (h + l) / 2
        UP = g('stU', S); DN = g('stD', S); TR = g('stT', S)
        u = sub(src, mul(3.0, atr)); u1 = nz(UP[0], u)
        u = pmax(u, u1) if gt(C[1], u1) else u
        dn = add(src, mul(3.0, atr)); dn1 = nz(DN[0], dn)
        dn = pmin(dn, dn1) if lt(C[1], dn1) else dn
        t = nz(TR[0], 1)
        t = 1 if (t == -1 and gt(c, dn1)) else (-1 if (t == 1 and lt(c, up1 := u1)) else t)
        UP.set(u); DN.set(dn); TR.set(t)
        rec('st_up', u if t == 1 else NA); rec('st_down', NA if t == 1 else dn)
        # ---- T3 (8, 0.7) ----
        s_ = 0.7
        e1 = g('t31', lambda: EMA(8))((h + l + 2 * c) / 4)
        e2 = g('t32', lambda: EMA(8))(e1); e3 = g('t33', lambda: EMA(8))(e2)
        e4 = g('t34', lambda: EMA(8))(e3); e5 = g('t35', lambda: EMA(8))(e4); e6 = g('t36', lambda: EMA(8))(e5)
        c1 = -s_**3; c2 = 3*s_*s_ + 3*s_**3; c3 = -6*s_*s_ - 3*s_ - 3*s_**3; c4 = 1 + 3*s_ + s_**3 + 3*s_*s_
        rec('t3', add(add(mul(c1, e6), mul(c2, e5)), add(mul(c3, e4), mul(c4, e3))))
        # ---- Trailing stop (Kıvanç) ----
        rec('stop', g('tsl', lambda: VALUEWHEN(1))(gt(l, L[1]), L[1]))
        # ---- HMA 9 ----
        hw = g('hm1', lambda: WMA(4))(c); fw = g('hm2', lambda: WMA(9))(c)
        rec('hma', g('hm3', lambda: WMA(3))(sub(mul(2, hw), fw)))
        rec('wma', g('wm', lambda: WMA(9))(c))
        # ---- Bollinger 20,2 ----
        bm = g('bbm', lambda: SMA(20))(c); bs = g('bbs', lambda: STDEV(20))(c)
        rec('bb_mid', bm); rec('bb_upper', add(bm, mul(2, bs))); rec('bb_lower', sub(bm, mul(2, bs)))
        # ---- Keltner 20,2, ATR 10 ----
        km = g('kcm', lambda: EMA(20))(c); ka = g('kca', lambda: RMA(10))(tr_t)
        rec('kc_mid', km); rec('kc_upper', add(km, mul(2, ka))); rec('kc_lower', sub(km, mul(2, ka)))
        # ---- Donchian 20 ----
        du = g('dcu', lambda: HIGHEST(20))(h); dl = g('dcl', lambda: LOWEST(20))(l)
        rec('dc_upper', du); rec('dc_lower', dl); rec('dc_mid', NA if na(du) or na(dl) else (du + dl) / 2)
        # ---- Ichimoku (unshifted lines) ----
        def don(tag, n):
            a = g(tag+'l', lambda: LOWEST(n))(l); b = g(tag+'h', lambda: HIGHEST(n))(h)
            return NA if na(a) or na(b) else (a + b) / 2
        conv = don('ic9', 9); base = don('ic26', 26)
        rec('ich_tenkan', conv); rec('ich_kijun', base)
        rec('ich_leadA', NA if na(conv) or na(base) else (conv + base) / 2); rec('ich_leadB', don('ic52', 52))
        # ---- MACD ----
        m = sub(g('mc12', lambda: EMA(12))(c), g('mc26', lambda: EMA(26))(c))
        sg = g('mcs', lambda: EMA(9))(m)
        rec('macd', m); rec('macd_signal', sg); rec('macd_hist', sub(m, sg))
        # ---- Stoch 14,1,3 ----
        hh = g('sth', lambda: HIGHEST(14))(h); ll = g('stl', lambda: LOWEST(14))(l)
        k = g('stk', lambda: SMA(1))(pdiv(mul(100, sub(c, ll)), sub(hh, ll)))
        rec('stoch_k', k); rec('stoch_d', g('std', lambda: SMA(3))(k))
        # ---- Stoch RSI 3,3,14,14 ----
        r1 = g('srR', lambda: RSI(14))(c)
        rh = g('srh', lambda: HIGHEST(14))(r1); rl = g('srl', lambda: LOWEST(14))(r1)
        sk = g('srk', lambda: SMA(3))(pdiv(mul(100, sub(r1, rl)), sub(rh, rl)))
        rec('srsi_k', sk); rec('srsi_d', g('srd', lambda: SMA(3))(sk))
        # ---- DMI 14,14 ----
        up2 = sub(h, H[1]); dn2 = NA if na(L[1]) else -(l - L[1])
        pdm = NA if na(up2) else (up2 if (up2 > dn2 and up2 > 0) else 0.0)
        mdm = NA if na(dn2) else (dn2 if (dn2 > up2 and dn2 > 0) else 0.0)
        trur = g('dmT', lambda: RMA(14))(tr_f)
        pl = g('dmfp', FIXNAN)(pdiv(mul(100, g('dmp', lambda: RMA(14))(pdm)), trur))
        mi = g('dmfm', FIXNAN)(pdiv(mul(100, g('dmm', lambda: RMA(14))(mdm)), trur))
        sm = add(pl, mi)
        adx = mul(100, g('dmA', lambda: RMA(14))(NA if na(sm) else abs(pl - mi) / (1 if sm == 0 else sm)))
        rec('dmi_adx', adx); rec('dmi_plus', pl); rec('dmi_minus', mi)
        # ---- ATR 14, CCI 20, %R 14, RSI 14, SAR ----
        rec('atr', g('atr14', lambda: RMA(14))(tr_t))
        hlc3 = (h + l + c) / 3
        cm = g('ccm', lambda: SMA(20))(hlc3); cd = g('ccd', lambda: DEV(20))(hlc3)
        rec('cci', pdiv(sub(hlc3, cm), mul(0.015, cd)))
        wh = g('wrh', lambda: HIGHEST(14))(h); wl = g('wrl', lambda: LOWEST(14))(l)
        rec('willr', pdiv(mul(100, sub(c, wh)), sub(wh, wl)))
        rec('rsi', g('rsi14', lambda: RSI(14))(c))
        # ---- MATEA, RicardoSantos (Moving Average Trend Expansion Analysis, v5) ----
        m1 = g('mt1', lambda: SMA(1))(c); m2 = g('mt2', lambda: SMA(24))(c); m3 = g('mt3', lambda: SMA(120))(c)
        o1 = mul(pdiv(sub(m1, m2), c), 100.0); o2 = mul(pdiv(sub(m1, m3), c), 100.0)
        sm1 = g('mts1', S); sm2 = g('mts2', S)
        sm1.set(g('mtsm1', lambda: SMA(2))(o1)); sm2.set(g('mtsm2', lambda: SMA(24))(o2))
        def scolor(x):
            if gt(x[0], x[1]) and gt(x[0], 0): return 0     # green
            if gt(x[0], x[1]) and lt(x[0], 0): return 1     # olive
            if lt(x[0], x[1]) and lt(x[0], 0): return 2     # maroon
            if lt(x[0], x[1]) and gt(x[0], 0): return 3     # orange
            return 4                                        # black
        rec('matea_sm1', sm1[0]); rec('matea_sm2', sm2[0])
        rec('matea_c1', scolor(sm1)); rec('matea_c2', scolor(sm2))
        # Caps analysis (float upper = na each bar; upper[1] is the previous bar's value).
        up_s = g('mtup', S); lo_s = g('mtlo', S)
        uh = nz(up_s[0]); lh = nz(lo_s[0])
        up = sm2[0] if ge(sm2[0], uh) else uh
        lo = sm2[0] if (not na(sm2[0]) and sm2[0] <= lh) else lh
        up_s.set(up); lo_s.set(lo)
        def pcross(x):  # ta.cross(x, 0) = crossover or crossunder
            over = gt(x[0], 0) and (not na(x[1])) and x[1] <= 0
            under = lt(x[0], 0) and (not na(x[1])) and x[1] >= 0
            return over or under
        # Signals are rare (a cross of zero), so the dense parts are compared: the caps and
        # whether each line crossed; signal1 = upper where x1, signal2 = lower where x2.
        rec('matea_upper', up); rec('matea_lower', lo)
        rec('matea_x1', 1 if pcross(sm2) else 0); rec('matea_x2', 1 if pcross(sm1) else 0)

    out['sar'] = pine_sar(bars)
    return out

def pine_sar(bars, start=0.02, inc=0.02, mx=0.2):
    # From the Pine reference's ta.sar listing.
    res = []; result = NA; maxMin = NA; acc = NA; isBelow = False
    for i, (o, h, l, c) in enumerate(bars):
        first = False
        if i == 1:
            if c > bars[0][3]:
                isBelow = True; maxMin = h; result = bars[0][2]
            else:
                isBelow = False; maxMin = l; result = bars[0][1]
            first = True; acc = start
        result = add(result, mul(acc, sub(maxMin, result)))
        if isBelow:
            if gt(result, l):
                first = True; isBelow = False; result = pmax(h, maxMin); maxMin = l; acc = start
        else:
            if lt(result, h):
                first = True; isBelow = True; result = pmin(l, maxMin); maxMin = h; acc = start
        if not first:
            if isBelow:
                if gt(h, maxMin): maxMin = h; acc = min(acc + inc, mx)
            else:
                if lt(l, maxMin): maxMin = l; acc = min(acc + inc, mx)
        if isBelow:
            result = pmin(result, bars[i-1][2] if i >= 1 else NA)
            if i > 1: result = pmin(result, bars[i-2][2])
        else:
            result = pmax(result, bars[i-1][1] if i >= 1 else NA)
            if i > 1: result = pmax(result, bars[i-2][1])
        res.append(result)
    return res

def make_bars(n, seed):
    rnd = random.Random(seed)
    bars = []; c = 100.0
    for i in range(n):
        if 120 <= i < 132:          # a flat stretch: equal prices, zero ranges
            o = h = l = c
        else:
            o = c * (1 + rnd.gauss(0, 0.004))
            c = o * (1 + rnd.gauss(0.0005, 0.018))
            h = max(o, c) * (1 + abs(rnd.gauss(0, 0.006)))
            l = min(o, c) * (1 - abs(rnd.gauss(0, 0.006)))
        bars.append((round(o, 4), round(h, 4), round(l, 4), round(c, 4)))
    return bars

if __name__ == '__main__':
    bars = make_bars(300, 7)
    out = run(bars)
    json.dump({'bars': bars, 'out': {k: [None if na(v) else v for v in vs] for k, vs in out.items()}}, open(sys.argv[1], 'w'))
    print({k: sum(1 for v in vs if not na(v)) for k, vs in out.items()})
