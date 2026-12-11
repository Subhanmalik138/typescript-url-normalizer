import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UrlError,
  isAbsoluteUrl,
  normalizeUrl,
  parseUrl,
  removeDotSegments,
  resolveUrl,
  serializeUrl,
  urlsEquivalent,
} from "../src/url.js";

describe("parseUrl", () => {
  it("splits a full URL into every component", () => {
    const p = parseUrl("https://user:pass@example.com:8443/a/b?x=1&y=2#frag");
    assert.equal(p.scheme, "https");
    assert.equal(p.userinfo, "user:pass");
    assert.equal(p.host, "example.com");
    assert.equal(p.port, 8443);
    assert.equal(p.path, "/a/b");
    assert.equal(p.query, "x=1&y=2");
    assert.equal(p.fragment, "frag");
  });

  it("parses relative references and scheme-relative URLs", () => {
    assert.deepEqual(parseUrl("g?y#s"), {
      path: "g",
      query: "y",
      fragment: "s",
    });
    const p = parseUrl("//cdn.example.com/lib.js");
    assert.equal(p.scheme, undefined);
    assert.equal(p.host, "cdn.example.com");
    assert.equal(p.path, "/lib.js");
  });

  it("parses an IPv6 literal host with a port", () => {
    const p = parseUrl("http://[2001:db8::1]:8080/index");
    assert.equal(p.host, "[2001:db8::1]");
    assert.equal(p.port, 8080);
  });

  it("keeps the last @ as the userinfo separator", () => {
    const p = parseUrl("http://a@b@example.com/");
    assert.equal(p.userinfo, "a@b");
    assert.equal(p.host, "example.com");
  });

  it("round-trips through serializeUrl", () => {
    const url = "https://user@example.com:8443/a/b?x=1#frag";
    assert.equal(serializeUrl(parseUrl(url)), url);
  });

  it("rejects a bad port, an unclosed IPv6 literal and a stray %", () => {
    assert.throws(() => parseUrl("http://example.com:abc/"), UrlError);
    assert.throws(() => parseUrl("http://example.com:99999/"), UrlError);
    assert.throws(() => parseUrl("http://[::1/"), UrlError);
    assert.throws(() => parseUrl("http://example.com/%zz"), UrlError);
    assert.throws(() => parseUrl("http://exa mple.com/"), UrlError);
    assert.throws(() => parseUrl("1http://example.com/"), UrlError);
  });

  it("distinguishes absolute from relative URLs", () => {
    assert.equal(isAbsoluteUrl("https://example.com/"), true);
    assert.equal(isAbsoluteUrl("/a/b"), false);
    assert.equal(isAbsoluteUrl("a/b"), false);
  });
});

describe("removeDotSegments", () => {
  it("follows the RFC 3986 section 5.2.4 examples", () => {
    assert.equal(removeDotSegments("/a/b/c/./../../g"), "/a/g");
    assert.equal(removeDotSegments("/a/b/c/."), "/a/b/c/");
    assert.equal(removeDotSegments("/a/b/c/.."), "/a/b/");
    assert.equal(removeDotSegments("mid/content=5/../6"), "mid/6");
    assert.equal(removeDotSegments("/a/b/c/g;x=1/../y"), "/a/b/c/y");
  });

  it("drops leading .. above the root instead of producing one", () => {
    assert.equal(removeDotSegments("/../g"), "/g");
    assert.equal(removeDotSegments("../../g"), "g");
  });
});

describe("normalizeUrl", () => {
  it("lower-cases scheme and host and strips the default port", () => {
    assert.equal(
      normalizeUrl("HTTP://EXAMPLE.COM:80/A"),
      "http://example.com/A",
    );
    assert.equal(
      normalizeUrl("https://Example.COM:443/a"),
      "https://example.com/a",
    );
    assert.equal(
      normalizeUrl("http://example.com:8080/a"),
      "http://example.com:8080/a",
    );
  });

  it("normalizes percent-encoding: decodes unreserved, upper-cases hex", () => {
    assert.equal(
      normalizeUrl("http://example.com/%7euser/%41%42/%2f%3f"),
      "http://example.com/~user/AB/%2F%3F",
    );
  });

  it("removes dot segments and upgrades an empty path to /", () => {
    assert.equal(
      normalizeUrl("http://example.com/a/b/../c/./d"),
      "http://example.com/a/c/d",
    );
    assert.equal(normalizeUrl("http://example.com"), "http://example.com/");
    assert.equal(normalizeUrl("http://example.com?x=1"), "http://example.com/?x=1");
  });

  it("keeps the path case and the query order by default", () => {
    assert.equal(
      normalizeUrl("http://example.com/Path?b=2&a=1"),
      "http://example.com/Path?b=2&a=1",
    );
    assert.equal(
      normalizeUrl("http://example.com/Path?b=2&a=1", { sortQuery: true }),
      "http://example.com/Path?a=1&b=2",
    );
  });
});

describe("resolveUrl — RFC 3986 section 5.4 normal examples", () => {
  const base = "http://a/b/c/d;p?q";
  const cases: Array<[string, string]> = [
    ["g", "http://a/b/c/g"],
    ["./g", "http://a/b/c/g"],
    ["g/", "http://a/b/c/g/"],
    ["/g", "http://a/g"],
    ["//g", "http://g/"],
    ["?y", "http://a/b/c/d;p?y"],
    ["g?y", "http://a/b/c/g?y"],
    ["#s", "http://a/b/c/d;p?q#s"],
    ["g#s", "http://a/b/c/g#s"],
    ["g?y#s", "http://a/b/c/g?y#s"],
    [";x", "http://a/b/c/;x"],
    ["g;x", "http://a/b/c/g;x"],
    ["g;x?y#s", "http://a/b/c/g;x?y#s"],
    ["", "http://a/b/c/d;p?q"],
    [".", "http://a/b/c/"],
    ["./", "http://a/b/c/"],
    ["..", "http://a/b/"],
    ["../", "http://a/b/"],
    ["../g", "http://a/b/g"],
    ["../..", "http://a/"],
    ["../../", "http://a/"],
    ["../../g", "http://a/g"],
  ];
  for (const [ref, expected] of cases) {
    it(`resolves ${JSON.stringify(ref)}`, () => {
      assert.equal(resolveUrl(base, ref), expected);
    });
  }
});

describe("resolveUrl — RFC 3986 section 5.4.2 abnormal examples", () => {
  const base = "http://a/b/c/d;p?q";
  const cases: Array<[string, string]> = [
    ["../../../g", "http://a/g"],
    ["../../../../g", "http://a/g"],
    ["/./g", "http://a/g"],
    ["/../g", "http://a/g"],
    ["g.", "http://a/b/c/g."],
    [".g", "http://a/b/c/.g"],
    ["g..", "http://a/b/c/g.."],
    ["..g", "http://a/b/c/..g"],
    ["./../g", "http://a/b/g"],
    ["./g/.", "http://a/b/c/g/"],
    ["g/./h", "http://a/b/c/g/h"],
    ["g/../h", "http://a/b/c/h"],
    ["g;x=1/./y", "http://a/b/c/g;x=1/y"],
    ["g;x=1/../y", "http://a/b/c/y"],
    // Same-scheme reference: strict parsers keep it absolute (§5.4.2).
    ["http:g", "http:g"],
  ];
  for (const [ref, expected] of cases) {
    it(`resolves ${JSON.stringify(ref)}`, () => {
      assert.equal(resolveUrl(base, ref), expected);
    });
  }

  it("an absolute reference with another scheme wins outright", () => {
    assert.equal(
      resolveUrl(base, "https://other.example/x/./y"),
      "https://other.example/x/y",
    );
  });

  it("a base without a scheme is rejected", () => {
    assert.throws(() => resolveUrl("/a/b", "c"), UrlError);
  });
});

describe("urlsEquivalent", () => {
  it("treats case, port and encoding differences as equivalent", () => {
    assert.equal(
      urlsEquivalent("HTTP://EXAMPLE.COM:80/%7euser", "http://example.com/~user"),
      true,
    );
    assert.equal(
      urlsEquivalent("http://example.com/a", "http://example.com/b"),
      false,
    );
  });

  it("optionally ignores query-parameter order", () => {
    assert.equal(
      urlsEquivalent("http://e.com/?b=2&a=1", "http://e.com/?a=1&b=2"),
      false,
    );
    assert.equal(
      urlsEquivalent("http://e.com/?b=2&a=1", "http://e.com/?a=1&b=2", {
        sortQuery: true,
      }),
      true,
    );
  });
});
