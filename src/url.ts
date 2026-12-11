/**
 * RFC 3986 URL parsing, normalization and resolution.
 *
 * Everything here is hand-rolled: no dependency on the WHATWG `URL` class,
 * so the parser follows the RFC exactly (including its edge cases, like the
 * strict treatment of a reference whose scheme matches the base).
 */

export class UrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UrlError";
  }
}

export interface UrlParts {
  scheme?: string;
  authority?: string;
  userinfo?: string;
  host?: string;
  port?: number;
  path: string;
  query?: string;
  fragment?: string;
}

/** Well-known default ports, used to strip redundant `:port` suffixes. */
export const DEFAULT_PORTS: Readonly<Record<string, number>> = {
  ftp: 21,
  gopher: 70,
  http: 80,
  https: 443,
  ws: 80,
  wss: 443,
};

const UNRESERVED = /^[A-Za-z0-9\-._~]$/;

/** RFC 3986 Appendix B — the one regex that splits any URI reference. */
const URI_RE =
  /^(([^:/?#]+):)?(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?$/;

const SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*$/;
const HEX_RE = /^[0-9A-Fa-f]{2}$/;

function assertNoBadPercent(component: string, what: string): void {
  for (let i = 0; i < component.length; i++) {
    if (component[i] === "%") {
      if (!HEX_RE.test(component.slice(i + 1, i + 3))) {
        throw new UrlError(
          `Invalid percent-encoding in ${what}: "%${component.slice(i + 1, i + 3)}"`,
        );
      }
      i += 2;
    }
  }
}

function assertNoControlChars(input: string): void {
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      throw new UrlError(
        `URL contains a control character or space at position ${i}`,
      );
    }
  }
}

/**
 * Split an authority into userinfo / host / port.
 * Host may be an IPv6 literal in brackets; the port is the digits after the
 * last colon that follows the closing bracket (or the only colon, for a
 * plain reg-name host).
 */
function parseAuthority(authority: string): {
  userinfo?: string;
  host?: string;
  port?: number;
} {
  let rest = authority;
  let userinfo: string | undefined;
  const at = rest.lastIndexOf("@");
  if (at !== -1) {
    userinfo = rest.slice(0, at);
    rest = rest.slice(at + 1);
    assertNoBadPercent(userinfo, "userinfo");
  }

  let host: string | undefined;
  let port: number | undefined;

  if (rest.startsWith("[")) {
    const close = rest.indexOf("]");
    if (close === -1) {
      throw new UrlError(`Unclosed IPv6 literal in authority "${authority}"`);
    }
    host = rest.slice(0, close + 1);
    const tail = rest.slice(close + 1);
    if (tail.length > 0) {
      if (!tail.startsWith(":")) {
        throw new UrlError(`Unexpected characters after IPv6 literal: "${tail}"`);
      }
      port = parsePort(tail.slice(1), authority);
    }
  } else {
    const colon = rest.lastIndexOf(":");
    if (colon !== -1) {
      host = rest.slice(0, colon);
      port = parsePort(rest.slice(colon + 1), authority);
    } else {
      host = rest;
    }
    if (host !== undefined) assertNoBadPercent(host, "host");
  }

  return { userinfo, host, port };
}

function parsePort(text: string, authority: string): number {
  if (!/^[0-9]+$/.test(text)) {
    throw new UrlError(`Invalid port "${text}" in authority "${authority}"`);
  }
  const port = Number(text);
  if (port > 65535) {
    throw new UrlError(`Port out of range: ${port}`);
  }
  return port;
}

/**
 * Parse any URI reference (absolute or relative) into its components.
 * Throws {@link UrlError} on malformed input: bad scheme, bad port,
 * unclosed IPv6 literal, stray `%`, or control characters.
 */
export function parseUrl(input: string): UrlParts {
  assertNoControlChars(input);
  const m = URI_RE.exec(input);
  if (m === null) {
    throw new UrlError(`Could not parse URL: "${input}"`);
  }

  const scheme = m[2];
  if (scheme !== undefined && !SCHEME_RE.test(scheme)) {
    throw new UrlError(`Invalid scheme "${scheme}"`);
  }
  const authority = m[4];
  const path = m[5] ?? "";
  const query = m[7];
  const fragment = m[9];

  assertNoBadPercent(path, "path");
  if (query !== undefined) assertNoBadPercent(query, "query");
  if (fragment !== undefined) assertNoBadPercent(fragment, "fragment");

  const parts: UrlParts = { path };
  if (scheme !== undefined) parts.scheme = scheme;
  if (authority !== undefined) {
    parts.authority = authority;
    const { userinfo, host, port } = parseAuthority(authority);
    if (userinfo !== undefined) parts.userinfo = userinfo;
    if (host !== undefined) parts.host = host;
    if (port !== undefined) parts.port = port;
  }
  if (query !== undefined) parts.query = query;
  if (fragment !== undefined) parts.fragment = fragment;
  return parts;
}

/** True when the reference carries its own scheme (i.e. it is absolute). */
export function isAbsoluteUrl(input: string): boolean {
  return parseUrl(input).scheme !== undefined;
}

/**
 * Normalize percent-encoding in one component (RFC 3986 §6.2.2.1):
 * triplets that decode to an unreserved character are decoded, and the
 * hex digits of the remaining triplets are upper-cased. Reserved triplets
 * such as `%2F` are deliberately left encoded — decoding them would change
 * the meaning of the component.
 */
export function normalizePercentEncoding(component: string): string {
  return component.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => {
    const ch = String.fromCharCode(parseInt(hex, 16));
    return UNRESERVED.test(ch) ? ch : `%${hex.toUpperCase()}`;
  });
}

/**
 * Remove `.` and `..` segments from a path (RFC 3986 §5.2.4), using the
 * RFC's own input/output-buffer algorithm so `/a/b/c/./../../g` becomes
 * `/a/g` and leading `..` above the root is dropped.
 */
export function removeDotSegments(path: string): string {
  let input = path;
  let output = "";
  while (input.length > 0) {
    if (input.startsWith("../")) {
      input = input.slice(3);
    } else if (input.startsWith("./")) {
      input = input.slice(2);
    } else if (input.startsWith("/./")) {
      input = "/" + input.slice(3);
    } else if (input === "/.") {
      input = "/";
    } else if (input.startsWith("/../")) {
      input = "/" + input.slice(4);
      output = output.slice(0, output.lastIndexOf("/"));
    } else if (input === "/..") {
      input = "/";
      output = output.slice(0, output.lastIndexOf("/"));
    } else if (input === "." || input === "..") {
      input = "";
    } else {
      // Move the first path segment (including a leading slash, if any)
      // from the input buffer to the output buffer.
      const start = input.startsWith("/") ? 1 : 0;
      const nextSlash = input.indexOf("/", start);
      const end = nextSlash === -1 ? input.length : nextSlash;
      output += input.slice(0, end);
      input = input.slice(end);
    }
  }
  return output;
}

/** Re-assemble parsed parts into a URL string. */
export function serializeUrl(parts: UrlParts): string {
  let out = "";
  if (parts.scheme !== undefined) out += `${parts.scheme}:`;
  if (parts.authority !== undefined) out += `//${parts.authority}`;
  out += parts.path;
  if (parts.query !== undefined) out += `?${parts.query}`;
  if (parts.fragment !== undefined) out += `#${parts.fragment}`;
  return out;
}

export interface NormalizeOptions {
  /** Sort query parameters by key (stable) before serializing. */
  sortQuery?: boolean;
}

/**
 * Normalize a URL (RFC 3986 §6.2): scheme and host lower-cased, default
 * port removed, percent-encoding normalized, dot segments removed, and an
 * empty path upgraded to `/` when an authority is present.
 */
export function normalizeUrl(input: string, options: NormalizeOptions = {}): string {
  const parts = parseUrl(input);
  const normalized: UrlParts = { path: "" };

  if (parts.scheme !== undefined) {
    normalized.scheme = parts.scheme.toLowerCase();
  }

  if (parts.host !== undefined) {
    const host = parts.host.toLowerCase();
    const defaultPort =
      normalized.scheme !== undefined
        ? DEFAULT_PORTS[normalized.scheme]
        : undefined;
    const port =
      parts.port !== undefined && parts.port === defaultPort
        ? undefined
        : parts.port;
    const authority =
      (parts.userinfo !== undefined
        ? `${normalizePercentEncoding(parts.userinfo)}@`
        : "") +
      host +
      (port !== undefined ? `:${port}` : "");
    normalized.authority = authority;
    normalized.host = host;
    if (parts.userinfo !== undefined) {
      normalized.userinfo = normalizePercentEncoding(parts.userinfo);
    }
    if (port !== undefined) normalized.port = port;
  }

  normalized.path = removeDotSegments(normalizePercentEncoding(parts.path));
  if (normalized.authority !== undefined && normalized.path === "") {
    normalized.path = "/";
  }

  if (parts.query !== undefined) {
    let query = normalizePercentEncoding(parts.query);
    if (options.sortQuery) {
      query = sortQueryString(query);
    }
    normalized.query = query;
  }

  if (parts.fragment !== undefined) {
    normalized.fragment = normalizePercentEncoding(parts.fragment);
  }

  return serializeUrl(normalized);
}

/** Sort a raw query string's `k=v` pairs by key, stably. */
function sortQueryString(query: string): string {
  if (query === "") return query;
  const pairs = query.split("&");
  const decorated = pairs.map((pair, i) => ({ pair, i }));
  decorated.sort((a, b) => {
    const ka = a.pair.split("=", 1)[0] ?? "";
    const kb = b.pair.split("=", 1)[0] ?? "";
    return ka < kb ? -1 : ka > kb ? 1 : a.i - b.i;
  });
  return decorated.map((d) => d.pair).join("&");
}

/** Merge a base path with a relative path (RFC 3986 §5.2.3). */
function mergePaths(base: UrlParts, refPath: string): string {
  if (base.authority !== undefined && base.path === "") {
    return `/${refPath}`;
  }
  const lastSlash = base.path.lastIndexOf("/");
  if (lastSlash === -1) return refPath;
  return base.path.slice(0, lastSlash + 1) + refPath;
}

/**
 * Resolve a relative reference against a base URL (RFC 3986 §5.2), then
 * normalize the result. Follows §5.2.2 exactly: a reference with a defined
 * scheme is absolute, even when its scheme matches the base — so `http:g`
 * against `http://a/b/c/d;p?q` resolves to `http:g`, not to a merged path
 * (§5.4.2: the same-scheme merge is a backward-compatibility loophole
 * that strict parsers do not apply).
 */
export function resolveUrl(baseInput: string, refInput: string): string {
  const base = parseUrl(baseInput);
  if (base.scheme === undefined) {
    throw new UrlError(`Base URL must be absolute: "${baseInput}"`);
  }
  const ref = parseUrl(refInput);

  const target: UrlParts = { path: "" };

  if (ref.scheme !== undefined) {
    target.scheme = ref.scheme;
    target.authority = ref.authority;
    target.host = ref.host;
    target.userinfo = ref.userinfo;
    target.port = ref.port;
    target.path = removeDotSegments(ref.path);
    target.query = ref.query;
  } else {
    target.scheme = base.scheme;
    if (ref.authority !== undefined) {
      target.authority = ref.authority;
      target.host = ref.host;
      target.userinfo = ref.userinfo;
      target.port = ref.port;
      target.path = removeDotSegments(ref.path);
      target.query = ref.query;
    } else {
      target.authority = base.authority;
      target.host = base.host;
      target.userinfo = base.userinfo;
      target.port = base.port;
      if (ref.path === "") {
        target.path = base.path;
        target.query = ref.query !== undefined ? ref.query : base.query;
      } else {
        target.path = ref.path.startsWith("/")
          ? removeDotSegments(ref.path)
          : removeDotSegments(mergePaths(base, ref.path));
        target.query = ref.query;
      }
    }
  }
  target.fragment = ref.fragment;

  return normalizeUrl(serializeUrl(target));
}

/**
 * Two URLs are equivalent when their normalized forms are identical
 * (RFC 3986 §6.2). Pass `{ sortQuery: true }` to treat query-parameter
 * order as insignificant as well.
 */
export function urlsEquivalent(
  a: string,
  b: string,
  options: NormalizeOptions = {},
): boolean {
  return normalizeUrl(a, options) === normalizeUrl(b, options);
}
