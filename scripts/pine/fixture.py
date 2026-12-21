import json, sys, math
d = json.load(open(sys.argv[1]))
n = len(d['bars'])
idx = sorted(set([i for i in range(n) if i % 3 == 0] + list(range(110, 140)) + list(range(n - 30, n))))
def r(v):
    return None if v is None else float('%.12g' % v)
out = {k: [r(vs[i]) for i in idx] for k, vs in d['out'].items()}
json.dump({'source': 'scratch Pine emulator (bar by bar), see studies.test.ts', 'bars': d['bars'], 'index': idx, 'expected': out}, open(sys.argv[2], 'w'), separators=(',', ':'))
