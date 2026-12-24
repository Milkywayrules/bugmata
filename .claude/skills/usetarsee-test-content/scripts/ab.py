#!/usr/bin/env python3
"""Draw lots for a content test, and compare its results.

ab.py assign pieces.csv --values a,b --seed 1   columns: id, group
ab.py compare results.csv                       columns: id, value, score
ab.py --self-test
"""
import argparse
import csv
import random
import statistics
import sys
from itertools import combinations

ROUNDS = 5000
MIN_PIECES = 5


def assign(pieces, values, seed):
    """Spread the values evenly, first inside each group and then over all pieces."""
    rng = random.Random(seed)
    groups = {}
    for piece in pieces:
        groups.setdefault(piece["group"], []).append(piece["id"])
    used = dict.fromkeys(values, 0)
    result = {}
    for name in sorted(groups):
        ids = sorted(groups[name])
        rng.shuffle(ids)
        in_group = dict.fromkeys(values, 0)
        for piece_id in ids:
            fewest = min((in_group[v], used[v]) for v in values)
            choice = rng.choice([v for v in values if (in_group[v], used[v]) == fewest])
            in_group[choice] += 1
            used[choice] += 1
            result[piece_id] = choice
    return result


def luck(a, b, seed=1):
    """How often shuffled labels give a difference at least this big."""
    rng = random.Random(seed)
    seen = abs(statistics.median(a) - statistics.median(b))
    both = a + b
    hits = 0
    for _ in range(ROUNDS):
        rng.shuffle(both)
        diff = abs(statistics.median(both[: len(a)]) - statistics.median(both[len(a) :]))
        hits += diff >= seen - 1e-12
    return (hits + 1) / (ROUNDS + 1)


def compare(rows):
    scores = {}
    for row in rows:
        scores.setdefault(row["value"], []).append(float(row["score"]))
    lines = [f"{v}: {len(s)} pieces, middle value {statistics.median(s):g}" for v, s in sorted(scores.items())]
    pairs = list(combinations(sorted(scores), 2))
    for a, b in pairs:
        if min(len(scores[a]), len(scores[b])) < MIN_PIECES:
            lines.append(f"{a} or {b}: fewer than {MIN_PIECES} pieces, so we can't tell")
            continue
        # more pairs give luck more chances
        chance = min(1, luck(scores[a], scores[b]) * len(pairs))
        better = max((a, b), key=lambda v: statistics.median(scores[v]))
        verdict = f"{better} works better here, for now" if chance < 0.1 else "we can't tell"
        lines.append(f"{a} or {b}: {verdict} (chance of luck {chance:.0%})")
    return lines


def self_test():
    pieces = [{"id": f"p{i}", "group": f"g{i // 2}"} for i in range(12)]
    drawn = assign(pieces, ["a", "b"], 1)
    assert drawn == assign(pieces[::-1], ["a", "b"], 1), "the order of the file must not matter"
    assert all(drawn[f"p{i}"] != drawn[f"p{i + 1}"] for i in range(0, 12, 2)), "a pair gets both values"
    three = list(assign([{"id": str(i), "group": "x"} for i in range(9)], ["a", "b", "c"], 2).values())
    assert all(three.count(v) == 3 for v in "abc")

    def rows(**values):
        return [{"value": v, "score": s} for v, scores in values.items() for s in scores]

    same = [30, 31, 35, 36, 40, 41, 44, 45]
    assert "we can't tell" in compare(rows(a=same, b=same))[-1]
    assert "b works better" in compare(rows(a=same, b=[s + 20 for s in same]))[-1]
    assert "we can't tell" in compare(rows(a=same, b=same[:-1] + [900]))[-1], "one hit is not a style"
    assert "fewer than" in compare(rows(a=same, b=[90, 91]))[-1]
    print("self-test: passed")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", nargs="?", choices=["assign", "compare"])
    parser.add_argument("file", nargs="?")
    parser.add_argument("--values", default="a,b")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if not args.command or not args.file:
        parser.error("give a command and a file")
    with open(args.file, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    if args.command == "compare":
        print("\n".join(compare(rows)))
    else:
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(["id", "value"])
        writer.writerows(sorted(assign(rows, args.values.split(","), args.seed).items()))


if __name__ == "__main__":
    main()
