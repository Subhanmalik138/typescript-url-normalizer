/**
 * Query-string handling.
 *
 * Pairs preserve insertion order and duplicates — `?a=1&a=2` is two pairs,
 * not one — because that is what the string actually means. Encoding
 * follows `application/x-www-form-urlencoded` on the way in (`+` is a
 * space) and percent-encoding on the way out (space becomes `%20`).
 */

import { UrlError } from "./url.js";

export interface QueryPair {
  key: string;
  value: string;
}

/** Encode one query key or value: everything except the unreserved set. */
export function encodeQueryComponent(text: string): string {
  return encodeURIComponent(text).replace(/[!'()*]/g, (ch) =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** Decode one query key or value; `+` counts as a space. */
export function decodeQueryComponent(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    throw new UrlError(`Invalid percent-encoding in query component "${text}"`);
  }
}

/** Parse `a=1&b=2` (or an empty string) into ordered pairs. */
export function parseQueryString(query: string): QueryPair[] {
  if (query === "") return [];
  return query.split("&").map((item) => {
    const eq = item.indexOf("=");
    if (eq === -1) {
      return { key: decodeQueryComponent(item), value: "" };
    }
    return {
      key: decodeQueryComponent(item.slice(0, eq)),
      value: decodeQueryComponent(item.slice(eq + 1)),
    };
  });
}

/** Serialize pairs back to a query string, encoding keys and values. */
export function stringifyQuery(pairs: QueryPair[]): string {
  return pairs
    .map(
      ({ key, value }) =>
        `${encodeQueryComponent(key)}=${encodeQueryComponent(value)}`,
    )
    .join("&");
}

/** First value for `key`, or `undefined` when the key is absent. */
export function getQueryValue(
  pairs: QueryPair[],
  key: string,
): string | undefined {
  return pairs.find((p) => p.key === key)?.value;
}

/** Every value for `key`, in order. */
export function getAllQueryValues(pairs: QueryPair[], key: string): string[] {
  return pairs.filter((p) => p.key === key).map((p) => p.value);
}

/**
 * Replace every pair for `key` with a single `key=value` pair. The new
 * pair takes the position of the first old one; when the key is absent it
 * is appended.
 */
export function setQueryValue(
  pairs: QueryPair[],
  key: string,
  value: string,
): QueryPair[] {
  const out: QueryPair[] = [];
  let inserted = false;
  for (const pair of pairs) {
    if (pair.key === key) {
      if (!inserted) {
        out.push({ key, value });
        inserted = true;
      }
    } else {
      out.push(pair);
    }
  }
  if (!inserted) out.push({ key, value });
  return out;
}

/** Drop every pair for `key`. */
export function deleteQueryKey(pairs: QueryPair[], key: string): QueryPair[] {
  return pairs.filter((p) => p.key !== key);
}

/** Sort pairs by key, stably (duplicates keep their relative order). */
export function sortQueryPairs(pairs: QueryPair[]): QueryPair[] {
  return pairs
    .map((pair, i) => ({ pair, i }))
    .sort((a, b) =>
      a.pair.key < b.pair.key
        ? -1
        : a.pair.key > b.pair.key
          ? 1
          : a.i - b.i,
    )
    .map((d) => d.pair);
}
