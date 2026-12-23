import { expect, test } from "bun:test";
import { marksOf, type Moment } from "./moments.ts";

test("a long recording gets a few hundred marks, and every place with an error keeps one", () => {
  const moments = Array.from({ length: 15_000 }, (_, at): Moment => {
    return { key: `${at}`, atMs: at, kind: "log", text: "", failed: at % 1500 === 7 };
  });
  const marks = marksOf(moments, 15_000);
  expect(marks.length).toBeLessThan(500);
  expect(marks.filter(({ failed }) => failed)).toEqual(moments.filter(({ failed }) => failed));
});

test("marks after the end share one place", () => {
  const moments = Array.from({ length: 5000 }, (_, at): Moment => {
    return { key: `${at}`, atMs: at, kind: "log", text: "", failed: false };
  });
  expect(marksOf(moments, 100).length).toBeLessThan(250);
});

test("a short recording keeps all of its marks", () => {
  const moments = [0, 900, 2000, 5000].map((atMs): Moment => {
    return { key: `${atMs}`, atMs, kind: "step", text: "", failed: false };
  });
  expect(marksOf(moments, 9000)).toEqual(moments);
});
