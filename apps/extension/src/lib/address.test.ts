import { expect, test } from "bun:test";
import { readAddress } from "./address.ts";

test.each([
  ["bugs.example.com", "https://bugs.example.com"],
  [" https://bugs.example.com/reports/1 ", "https://bugs.example.com"],
  ["http://localhost:4600", "http://localhost:4600"],
])("reads %s", (typed, server) => {
  expect(readAddress(typed)).toEqual({ server });
});

test.each(["", "http://bugs.example.com", "ftp://bugs.example.com", "https://me:pw@x.example"])(
  "refuses %s",
  (typed) => {
    expect(readAddress(typed)).toHaveProperty("problem");
  },
);
