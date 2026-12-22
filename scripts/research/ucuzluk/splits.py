"""Fixes, before any model is fitted, which assets the model is built on ("dev") and which
are kept unseen for the exam in step 4 ("exam"). The step-1/2 assets are already seen, so
they are dev; the newly added ones are split at random with a fixed seed.

Run once: python3 scripts/research/ucuzluk/splits.py  (writes splits.json)
"""

import json
import random
from pathlib import Path

from fetch import COMMODITIES, MORE_BIST, MORE_COINS

SEEN_BIST = ["XU100", "THYAO", "ASELS", "GARAN"]
SEEN_COINS = ["BTCUSDT", "ETHUSDT"]


def split(names: list[str], seed: int) -> tuple[list[str], list[str]]:
    rng = random.Random(seed)
    shuffled = sorted(names)
    rng.shuffle(shuffled)
    half = len(shuffled) // 2
    return sorted(shuffled[:half]), sorted(shuffled[half:])


if __name__ == "__main__":
    bist_dev, bist_exam = split(MORE_BIST, 2026)
    coin_dev, coin_exam = split([f"{c}USDT" for c in MORE_COINS], 2026)
    out = {
        "seed": 2026,
        "bist": {"dev": SEEN_BIST + bist_dev, "exam": bist_exam},
        "crypto": {"dev": SEEN_COINS + coin_dev, "exam": coin_exam},
        "us": {"dev": ["USMKT"], "exam": []},
    }
    # Added later (monthly commodities). Gold is built on, silver kept for the exam, so the
    # exam also asks a precious metal; the other commodities are split at random.
    others = [c for c in COMMODITIES if c not in ("GOLD", "SILVER")]
    c_dev, c_exam = split(others, 2026)
    out["emtia"] = {"dev": ["GOLD", *c_dev], "exam": ["SILVER", *c_exam]}
    path = Path(__file__).parent / "splits.json"
    path.write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps(out, indent=2))
