# urlnorm — RFC 3986 URL Parser, Normalizer & Resolver

A zero-dependency TypeScript CLI (and library) that parses, normalizes and
resolves URLs exactly the way RFC 3986 describes — no `URL` class, no
shortcuts. Useful wherever URLs need to be compared, deduplicated or
canonicalized: crawlers, caches, link checkers, analytics.

## The problem

Two URLs can point at the same resource while looking completely different:

```
HTTP://EXAMPLE.COM:80/%7euser
http://example.com/~user
```

A crawler that treats those as two pages fetches the same content twice; a
cache stores it twice. Canonicalization fixes that — but only if it follows
the RFC instead of guessing. `urlnorm` implements the RFC's own rules:
scheme/host case normalization, default-port removal, percent-encoding
normalization (decode unreserved, upper-case hex, never decode `%2F`),
dot-segment removal, empty-path upgrade, and the strict §5.2 reference
resolution algorithm, verified against every example in §5.4.

## Design decisions

1. **Hand-rolled parser, zero dependencies.** Parsing is done with the RFC
   3986 Appendix B regex plus small hand-written authority splitting, so
   the behaviour is the RFC's behaviour — including IPv6 literals,
   userinfo with `@`, and ports — not whatever the host platform's `URL`
   class happens to do.
2. **Strict resolution, not WHATWG resolution.** A reference with a
   defined scheme is absolute, even when its scheme matches the base —
   `http:g` against `http://a/...` resolves to `http:g`, per §5.2.2 and
   §5.4.2. The same-scheme merge is a backward-compatibility loophole
   that strict parsers do not apply.
3. **Query strings keep order and duplicates.** `?a=1&a=2` is two pairs,
   not one. Sorting is opt-in (`--sort-query`), never silent, because
   silently reordering a query can change what a server returns.
4. **Errors are values, not crashes.** Malformed input (bad port, stray
   `%`, unclosed IPv6 literal, control characters) raises a typed
   `UrlError`; the CLI maps it to exit code 2 with a one-line message.

## Install & run

```bash
npm install
npm run build

# Normalize a URL
node dist/src/cli.js normalize "HTTP://EXAMPLE.COM:80/a/./b/../c"
# → http://example.com/a/c

# Show the components of a URL
node dist/src/cli.js parse "https://user@example.com:8443/a/b?x=1#frag"

# Resolve a reference against a base (RFC 3986 §5.2)
node dist/src/cli.js resolve "http://a/b/c/d;p?q" "../g"
# → http://a/b/g

# Compare two URLs (exit 0 = equivalent, 1 = different)
node dist/src/cli.js compare "HTTP://EXAMPLE.COM:80/%7e" "http://example.com/~"

# Work with query parameters
node dist/src/cli.js query "http://e.com/?a=1&b=2" set b "hello world"
node dist/src/cli.js query "http://e.com/?b=2&a=1" sort

# Normalize one URL per line from stdin
printf 'HTTP://EXAMPLE.COM:80/a\n' | node dist/src/cli.js normalize
```

Or install it globally and use the `urlnorm` command:

```bash
npm install -g .
urlnorm normalize "HTTP://EXAMPLE.COM:80/a"
```

## Library use

```typescript
import { normalizeUrl, parseUrl, resolveUrl, urlsEquivalent } from "urlnorm";

parseUrl("https://user@example.com:8443/a?x=1");
// { scheme: "https", userinfo: "user", host: "example.com",
//   port: 8443, path: "/a", query: "x=1" }

normalizeUrl("HTTP://EXAMPLE.COM:80/%7euser"); // "http://example.com/~user"
resolveUrl("http://a/b/c/d;p?q", "../g");      // "http://a/b/g"
urlsEquivalent("HTTP://EXAMPLE.COM:80/", "http://example.com/"); // true
```

## Commands

| Command | What it does |
| --- | --- |
| `parse <url> [--json]` | Print scheme, userinfo, host, port, path, query, fragment |
| `normalize <url> [--sort-query] [--json]` | Print the canonical URL; with no URL, reads stdin line by line |
| `resolve <base> <ref>` | Resolve a reference against a base URL |
| `compare <a> <b> [--sort-query]` | Exit 0 when the URLs are equivalent, 1 otherwise |
| `query <url> get <key>` | Print the first value for a key (exit 1 if absent) |
| `query <url> get-all <key>` | Print every value for a key |
| `query <url> set <key> <value>` | Print the URL with the key set (replaces duplicates) |
| `query <url> delete <key>` | Print the URL without the key |
| `query <url> sort` | Print the URL with query parameters sorted by key |

## Tests

```bash
npm test   # tsc build + node:test — 69 tests
```

The suite covers the complete RFC 3986 §5.4 normal and abnormal
resolution examples, percent-encoding edge cases, IPv6/userinfo parsing,
query-string round-trips, and CLI smoke tests (including exit codes).

## Tech stack

- TypeScript (strict mode), Node.js ≥ 22
- `node:test` + `node:assert/strict` — no test framework dependency
- Zero runtime dependencies
