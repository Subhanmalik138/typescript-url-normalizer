import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deleteQueryKey,
  getAllQueryValues,
  getQueryValue,
  parseQueryString,
  setQueryValue,
  sortQueryPairs,
  stringifyQuery,
} from "../src/query.js";

describe("parseQueryString / stringifyQuery", () => {
  it("round-trips pairs, preserving order and duplicates", () => {
    const pairs = parseQueryString("a=1&b=hello+world&a=2&flag");
    assert.deepEqual(pairs, [
      { key: "a", value: "1" },
      { key: "b", value: "hello world" },
      { key: "a", value: "2" },
      { key: "flag", value: "" },
    ]);
    assert.equal(stringifyQuery(pairs), "a=1&b=hello%20world&a=2&flag=");
  });

  it("returns [] for an empty query string", () => {
    assert.deepEqual(parseQueryString(""), []);
    assert.equal(stringifyQuery([]), "");
  });

  it("decodes percent-encoded keys and values", () => {
    assert.deepEqual(parseQueryString("q=caf%C3%A9"), [
      { key: "q", value: "café" },
    ]);
  });
});

describe("query accessors", () => {
  const pairs = parseQueryString("a=1&b=2&a=3");

  it("get returns the first value, getAll returns every value", () => {
    assert.equal(getQueryValue(pairs, "a"), "1");
    assert.deepEqual(getAllQueryValues(pairs, "a"), ["1", "3"]);
    assert.equal(getQueryValue(pairs, "missing"), undefined);
  });

  it("set replaces all duplicates at the first position", () => {
    assert.equal(
      stringifyQuery(setQueryValue(pairs, "a", "9")),
      "a=9&b=2",
    );
    assert.equal(
      stringifyQuery(setQueryValue(pairs, "c", "4")),
      "a=1&b=2&a=3&c=4",
    );
  });

  it("delete removes every pair for the key", () => {
    assert.equal(stringifyQuery(deleteQueryKey(pairs, "a")), "b=2");
  });

  it("sort is stable for duplicate keys", () => {
    assert.equal(
      stringifyQuery(sortQueryPairs(parseQueryString("b=1&a=x&b=2&a=y"))),
      "a=x&a=y&b=1&b=2",
    );
  });
});
