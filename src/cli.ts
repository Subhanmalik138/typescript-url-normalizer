#!/usr/bin/env node
/**
 * urlnorm — RFC 3986 URL parser, normalizer and resolver.
 *
 *   urlnorm parse <url> [--json]
 *   urlnorm normalize <url> [--sort-query] [--json]
 *   urlnorm resolve <base> <ref>
 *   urlnorm compare <a> <b> [--sort-query]
 *   urlnorm query <url> get <key> | set <key> <value> | delete <key> | sort
 *
 * `normalize` with no URL argument reads one URL per line from stdin.
 * Exit codes: 0 ok (or "equivalent" for compare), 1 not equivalent /
 * usage error, 2 invalid URL.
 */

import { readFileSync } from "node:fs";
import {
  UrlError,
  isAbsoluteUrl,
  normalizeUrl,
  parseUrl,
  resolveUrl,
  urlsEquivalent,
} from "./url.js";
import {
  deleteQueryKey,
  getAllQueryValues,
  getQueryValue,
  parseQueryString,
  setQueryValue,
  sortQueryPairs,
  stringifyQuery,
} from "./query.js";

const VERSION = "1.0.0";

const USAGE = `urlnorm ${VERSION} — RFC 3986 URL parser, normalizer and resolver

Usage:
  urlnorm parse <url> [--json]              Show the URL's components
  urlnorm normalize <url> [--sort-query] [--json]
                                             Print the normalized URL
  urlnorm normalize [--sort-query]           Read URLs from stdin, one per line
  urlnorm resolve <base> <ref>               Resolve a reference against a base
  urlnorm compare <a> <b> [--sort-query]     Exit 0 when the URLs are equivalent
  urlnorm query <url> get <key>              Print the first value for a key
  urlnorm query <url> get-all <key>          Print every value for a key
  urlnorm query <url> set <key> <value>      Print the URL with the key set
  urlnorm query <url> delete <key>           Print the URL without the key
  urlnorm query <url> sort                   Print the URL with sorted params

Options:
  --json        Print parse/normalize output as JSON
  --sort-query  Sort query parameters by key when normalizing/comparing
  --help        Show this help
  --version     Show the version`;

function fail(message: string, code = 1): never {
  process.stderr.write(`urlnorm: ${message}\n`);
  process.exit(code);
}

function parseFlags(args: string[]): { rest: string[]; json: boolean; sortQuery: boolean } {
  const rest: string[] = [];
  let json = false;
  let sortQuery = false;
  for (const arg of args) {
    if (arg === "--json") json = true;
    else if (arg === "--sort-query") sortQuery = true;
    else if (arg.startsWith("--")) fail(`Unknown option: ${arg}`);
    else rest.push(arg);
  }
  return { rest, json, sortQuery };
}

function printParse(url: string, json: boolean): void {
  const parts = parseUrl(url);
  if (json) {
    process.stdout.write(`${JSON.stringify(parts, null, 2)}\n`);
    return;
  }
  const rows: Array<[string, string | undefined]> = [
    ["scheme", parts.scheme],
    ["userinfo", parts.userinfo],
    ["host", parts.host],
    ["port", parts.port === undefined ? undefined : String(parts.port)],
    ["path", parts.path],
    ["query", parts.query],
    ["fragment", parts.fragment],
    ["absolute", String(isAbsoluteUrl(url))],
  ];
  for (const [label, value] of rows) {
    if (value !== undefined) process.stdout.write(`${label.padEnd(9)} ${value}\n`);
  }
}

function printNormalize(url: string, sortQuery: boolean, json: boolean): void {
  const normalized = normalizeUrl(url, { sortQuery });
  if (json) {
    process.stdout.write(
      `${JSON.stringify({ input: url, normalized }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`${normalized}\n`);
  }
}

function runQuery(url: string, args: string[]): void {
  const [action, key, value] = args;
  const parts = parseUrl(url);
  const pairs = parseQueryString(parts.query ?? "");
  switch (action) {
    case "get": {
      if (key === undefined) fail("query get needs a key");
      const found = getQueryValue(pairs, key);
      if (found === undefined) process.exit(1);
      process.stdout.write(`${found}\n`);
      break;
    }
    case "get-all": {
      if (key === undefined) fail("query get-all needs a key");
      for (const v of getAllQueryValues(pairs, key)) {
        process.stdout.write(`${v}\n`);
      }
      break;
    }
    case "set": {
      if (key === undefined || value === undefined) {
        fail("query set needs a key and a value");
      }
      parts.query = stringifyQuery(setQueryValue(pairs, key, value));
      process.stdout.write(`${normalizeUrl(serialize(parts))}\n`);
      break;
    }
    case "delete": {
      if (key === undefined) fail("query delete needs a key");
      parts.query = stringifyQuery(deleteQueryKey(pairs, key));
      process.stdout.write(`${normalizeUrl(serialize(parts))}\n`);
      break;
    }
    case "sort": {
      parts.query = stringifyQuery(sortQueryPairs(pairs));
      process.stdout.write(`${normalizeUrl(serialize(parts))}\n`);
      break;
    }
    default:
      fail(`Unknown query action: ${action ?? "(none)"}\n${USAGE}`);
  }
}

/** Serialize parts without re-normalizing the query (already handled). */
function serialize(parts: ReturnType<typeof parseUrl>): string {
  let out = "";
  if (parts.scheme !== undefined) out += `${parts.scheme}:`;
  if (parts.authority !== undefined) out += `//${parts.authority}`;
  out += parts.path;
  if (parts.query !== undefined && parts.query !== "") out += `?${parts.query}`;
  if (parts.fragment !== undefined) out += `#${parts.fragment}`;
  return out;
}

function main(argv: string[]): void {
  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (command === "--version" || command === "-v") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  try {
    switch (command) {
      case "parse": {
        const { rest: args, json } = parseFlags(rest);
        if (args.length !== 1) fail("parse needs exactly one URL");
        printParse(args[0]!, json);
        break;
      }
      case "normalize": {
        const { rest: args, json, sortQuery } = parseFlags(rest);
        if (args.length === 0) {
          // No URL argument: normalize one URL per stdin line.
          const lines = readFileSync(0, "utf8").split("\n");
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed !== "") printNormalize(trimmed, sortQuery, json);
          }
        } else if (args.length === 1) {
          printNormalize(args[0]!, sortQuery, json);
        } else {
          fail("normalize takes at most one URL");
        }
        break;
      }
      case "resolve": {
        const { rest: args } = parseFlags(rest);
        if (args.length !== 2) fail("resolve needs a base URL and a reference");
        process.stdout.write(`${resolveUrl(args[0]!, args[1]!)}\n`);
        break;
      }
      case "compare": {
        const { rest: args, sortQuery } = parseFlags(rest);
        if (args.length !== 2) fail("compare needs two URLs");
        process.exit(urlsEquivalent(args[0]!, args[1]!, { sortQuery }) ? 0 : 1);
        break;
      }
      case "query": {
        const { rest: args } = parseFlags(rest);
        if (args.length < 2) fail("query needs a URL and an action");
        runQuery(args[0]!, args.slice(1));
        break;
      }
      default:
        fail(`Unknown command: ${command}\n${USAGE}`);
    }
  } catch (err) {
    if (err instanceof UrlError) fail(err.message, 2);
    throw err;
  }
}

main(process.argv.slice(2));
