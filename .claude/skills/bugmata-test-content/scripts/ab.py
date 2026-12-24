#!/usr/bin/env python3
"""Draw lots for a content test, and compare its results.

ab.py assign pieces.csv --values a,b --seed 1   columns: id, group
ab.py compare results.csv                       columns: id, group, value, score
ab.py --self-test

One row is one piece with one score. For a yes or no per visitor, use a test for shares instead.
"""
import argparse
import csv
import math
import random
import statistics
import sys
from itertools import combinations

ROUNDS = 5000
MIN_PIECES = 5
MAX_BY_CHANCE = 0.1


def check_ids(rows):
    ids = [row["id"] for row in rows]
    twice = sorted({i for i in ids if ids.count(i) > 1})
    if twice:
        raise ValueError(f"the same id is there more than once: {', '.join(twice)}")
    if not rows:
        raise ValueError("the file has no rows")


def assign(pieces, values, seed):
    """Spread the values evenly, first inside each group and then over all pieces."""
    check_ids(pieces)
    if len(values) < 2 or len(set(values)) < len(values) or "" in values:
        raise ValueError("give at least two different values, such as a,b")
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


def ranks(numbers):
    """Rank from 1, and equal numbers share their rank."""
    ordered = sorted(numbers)
    return [(2 * ordered.index(n) + ordered.count(n) + 1) / 2 for n in numbers]


def by_chance(rows, a, b, seed=1):
    """Compare a with b inside their groups.

    Returns the rank difference (positive when b is higher) and how often
    labels shuffled inside the groups give a difference at least this big.
    Ranks keep one very successful piece from deciding alone.
    """
    groups = {}
    for row in rows:
        groups.setdefault(row["group"], []).append(row)
    labels, distances = [], []
    for group in groups.values():
        middle = statistics.mean(r["score"] for r in group)
        labels.append([r["value"] for r in group])
        distances += [round(r["score"] - middle, 9) for r in group]
    ranked = ranks(distances)

    def difference(flat):
        in_a = [r for r, v in zip(ranked, flat) if v == a]
        in_b = [r for r, v in zip(ranked, flat) if v == b]
        return statistics.mean(in_b) - statistics.mean(in_a)

    seen = difference([v for group in labels for v in group])
    rng = random.Random(seed)
    hits = 0
    for _ in range(ROUNDS):
        for group in labels:
            rng.shuffle(group)
        hits += abs(difference([v for group in labels for v in group])) >= abs(seen) - 1e-9
    return seen, (hits + 1) / (ROUNDS + 1)


def shared_groups(rows, a, b):
    """Only groups that have both values can tell us something."""
    both = [r for r in rows if r["value"] in (a, b)]
    has = {v: {r["group"] for r in both if r["value"] == v} for v in (a, b)}
    return [r for r in both if r["group"] in has[a] & has[b]]


def too_few(rows, a, b):
    usable = shared_groups(rows, a, b)
    return min(sum(r["value"] == v for r in usable) for v in (a, b)) < MIN_PIECES


def lost_pairs(pieces, drawn, values):
    """Pairs of values that this draw can never compare, whatever the scores are."""
    rows = [{**p, "value": drawn[p["id"]]} for p in pieces]
    return [(a, b) for a, b in combinations(values, 2) if too_few(rows, a, b)]


def compare(rows):
    check_ids(rows)
    clean = []
    for row in rows:
        if not row["value"]:
            raise ValueError(f"{row['id']}: the value is empty")
        try:
            score = float(row["score"])
        except ValueError:
            score = math.nan
        if not math.isfinite(score):
            raise ValueError(f"{row['id']}: the score is not a number, write it like 41.5")
        clean.append({**row, "score": score})
    values = sorted({r["value"] for r in clean})
    if len(values) < 2:
        raise ValueError("there is only one value, so there is nothing to compare")
    lines = []
    for v in values:
        scores = [r["score"] for r in clean if r["value"] == v]
        lines.append(f"{v}: {len(scores)} pieces, middle value {statistics.median(scores):g}")
    tests = []
    for a, b in combinations(values, 2):
        if too_few(clean, a, b):
            lines.append(f"{a} or {b}: fewer than {MIN_PIECES} pieces each in shared groups, so we can't tell")
        else:
            tests.append((a, b, *by_chance(shared_groups(clean, a, b), a, b)))
    for a, b, seen, chance in tests:
        chance = min(1, chance * len(tests))  # more comparisons give chance more tries
        verdict = f"{b if seen > 0 else a} works better here, for now" if chance < MAX_BY_CHANCE else "we can't tell"
        lines.append(f"{a} or {b}: {verdict} (shuffled labels do this in {chance:.0%} of tries)")
    return lines


def read(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        return [{k: (v or "").strip() for k, v in row.items() if k} for row in csv.DictReader(handle)]


def self_test():
    pieces = [{"id": f"p{i}", "group": f"g{i // 2}"} for i in range(12)]
    drawn = assign(pieces, ["a", "b"], 1)
    assert drawn == assign(pieces[::-1], ["a", "b"], 1), "the order of the file must not matter"
    assert all(drawn[f"p{i}"] != drawn[f"p{i + 1}"] for i in range(0, 12, 2)), "a pair gets both values"
    three = list(assign([{"id": str(i), "group": "x"} for i in range(9)], ["a", "b", "c"], 2).values())
    assert all(three.count(v) == 3 for v in "abc")

    def rows(**values):
        return [
            {"id": f"{v}{i}", "group": str(i), "value": v, "score": s}
            for v, scores in values.items()
            for i, s in enumerate(scores)
        ]

    topics = [10, 20, 30, 40, 50, 60, 70, 80]
    assert "we can't tell" in compare(rows(a=topics, b=topics))[-1]
    assert "b works better" in compare(rows(a=topics, b=[s + 5 for s in topics]))[-1], "topics must not hide it"
    assert "a works better" in compare(rows(a=[s + 5 for s in topics], b=topics))[-1]
    assert "we can't tell" in compare(rows(a=topics, b=topics[:-1] + [900]))[-1], "one hit is not a style"
    assert "fewer than" in compare(rows(a=topics, b=[90, 91]))[-1]
    six = rows(a=[1, 2, 3, 4, 5, 6], b=[11, 12, 13, 14, 15, 16], c=[21, 22, 23, 24, 25, 26])
    assert all("works better" in line for line in compare(six)[-3:]), "six each are enough for three values"

    def refuses(action, *args):
        try:
            action(*args)
        except ValueError:
            return True
        return False

    assert refuses(compare, rows(a=topics, b=[float("nan")] * 8))
    assert refuses(compare, rows(a=topics) + rows(a=topics))
    assert refuses(compare, rows(a=topics))
    assert refuses(compare, rows(a=topics) + [{"id": "x", "group": "1", "value": "", "score": 3}])
    assert refuses(compare, rows(a=topics, b=["41,5"] * 8))
    pairs = [{"id": str(i), "group": str(i // 2)} for i in range(18)]
    assert lost_pairs(pairs, assign(pairs, list("abc"), 1), "abc"), "pairs can't hold three values"
    triples = [{"id": str(i), "group": str(i // 3)} for i in range(18)]
    assert not lost_pairs(triples, assign(triples, list("abc"), 1), "abc")
    assert refuses(assign, pieces + pieces[:1], ["a", "b"], 1)
    assert refuses(assign, pieces, ["a", "a"], 1)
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
    try:
        rows = read(args.file)
        if args.command == "compare":
            print("\n".join(compare(rows)))
        else:
            values = [v.strip() for v in args.values.split(",")]
            drawn = assign(rows, values, args.seed)
            for a, b in lost_pairs(rows, drawn, values):
                print(
                    f"ab.py: this can't compare {a} with {b}. Both need {MIN_PIECES} pieces in groups that they share, "
                    "so add pieces or make the groups bigger",
                    file=sys.stderr,
                )
            writer = csv.writer(sys.stdout, lineterminator="\n")
            writer.writerow(["id", "value"])
            writer.writerows(sorted(drawn.items()))
    except OSError as problem:
        sys.exit(f"ab.py: can't read {args.file}: {problem.strerror}")
    except KeyError as missing:
        sys.exit(f"ab.py: the file needs a column called {missing}")
    except ValueError as problem:
        sys.exit(f"ab.py: {problem}")


if __name__ == "__main__":
    main()
