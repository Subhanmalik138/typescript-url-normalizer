import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { describe, it } from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CLI = "dist/src/cli.js";

function run(args: string[], stdin?: string): Promise<{
  stdout: string;
  stderr: string;
  code: number;
}> {
  return new Promise((resolvePromise) => {
    const child = spawn("node", [CLI, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("close", (code) => resolvePromise({ stdout, stderr, code: code ?? 1 }));
    if (stdin !== undefined) child.stdin.end(stdin);
    else child.stdin.end();
  });
}

describe("CLI", () => {
  it("parse prints components", async () => {
    const { stdout, code } = await run([
      "parse",
      "https://example.com:8443/a?x=1#frag",
    ]);
    assert.equal(code, 0);
    assert.match(stdout, /scheme\s+https/);
    assert.match(stdout, /host\s+example\.com/);
    assert.match(stdout, /port\s+8443/);
  });

  it("parse --json prints a JSON object", async () => {
    const { stdout } = await execFileAsync("node", [
      CLI,
      "parse",
      "https://example.com/a",
      "--json",
    ]);
    assert.equal(JSON.parse(stdout).host, "example.com");
  });

  it("normalize prints the canonical URL", async () => {
    const { stdout } = await execFileAsync("node", [
      CLI,
      "normalize",
      "HTTP://EXAMPLE.COM:80/a/./b/../c",
    ]);
    assert.equal(stdout.trim(), "http://example.com/a/c");
  });

  it("normalize reads URLs from stdin when no argument is given", async () => {
    const { stdout } = await run(["normalize"], "HTTP://EXAMPLE.COM:80/a\nhttps://Example.com/\n");
    assert.equal(stdout, "http://example.com/a\nhttps://example.com/\n");
  });

  it("resolve follows RFC 3986", async () => {
    const { stdout } = await execFileAsync("node", [
      CLI,
      "resolve",
      "http://a/b/c/d;p?q",
      "../g",
    ]);
    assert.equal(stdout.trim(), "http://a/b/g");
  });

  it("compare exits 0 for equivalent URLs and 1 otherwise", async () => {
    const ok = await run(["compare", "HTTP://EXAMPLE.COM:80/%7e", "http://example.com/~"]);
    assert.equal(ok.code, 0);
    const no = await run(["compare", "http://example.com/a", "http://example.com/b"]);
    assert.equal(no.code, 1);
  });

  it("query get/set/delete/sort rewrite the URL", async () => {
    const get = await execFileAsync("node", [
      CLI,
      "query",
      "http://e.com/?a=1&b=2&a=3",
      "get",
      "a",
    ]);
    assert.equal(get.stdout.trim(), "1");

    const set = await execFileAsync("node", [
      CLI,
      "query",
      "http://e.com/?a=1&b=2",
      "set",
      "b",
      "hello world",
    ]);
    assert.equal(set.stdout.trim(), "http://e.com/?a=1&b=hello%20world");

    const del = await execFileAsync("node", [
      CLI,
      "query",
      "http://e.com/?a=1&b=2&a=3",
      "delete",
      "a",
    ]);
    assert.equal(del.stdout.trim(), "http://e.com/?b=2");

    const sorted = await execFileAsync("node", [
      CLI,
      "query",
      "http://e.com/?b=2&a=1",
      "sort",
    ]);
    assert.equal(sorted.stdout.trim(), "http://e.com/?a=1&b=2");
  });

  it("an invalid URL exits 2 with a message on stderr", async () => {
    const { stderr, code } = await run(["normalize", "http://example.com/%zz"]);
    assert.equal(code, 2);
    assert.match(stderr, /Invalid percent-encoding/);
  });
});
