// Runs the shared contract in a real browser: bundles page.ts, serves it and
// the fixtures from localhost (a secure context), and drives it with Playwright.
// OPENCUT_BROWSER names a Chromium-family executable to use instead of the search.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, type Browser } from "playwright-core";
import type { Capabilities } from "../../media/coding.ts";
import type { Outcome } from "../../media/contract.ts";

const fixtures = fileURLToPath(new URL("../../media/fixtures/", import.meta.url));

/** Chromium builds Playwright has downloaded, newest first. */
function downloaded(): string[] {
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === "win32"
      ? join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "ms-playwright")
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Caches", "ms-playwright")
        : join(homedir(), ".cache", "ms-playwright"));
  if (!existsSync(cache)) return [];
  const executables = [
    "chrome-win64/chrome.exe",
    "chrome-win/chrome.exe",
    "chrome-linux64/chrome",
    "chrome-linux/chrome",
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
  ];
  return readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
    .flatMap((name) => executables.map((path) => join(cache, name, path)))
    .filter((path) => existsSync(path));
}

async function launch(): Promise<{ browser: Browser; name: string } | { reasons: string[] }> {
  const options: { name: string; executablePath?: string; channel?: string }[] = process.env.OPENCUT_BROWSER
    ? [{ name: process.env.OPENCUT_BROWSER, executablePath: process.env.OPENCUT_BROWSER }]
    : [
        { name: "Google Chrome", channel: "chrome" },
        ...[chromium.executablePath(), ...downloaded()]
          .filter((path, i, all) => existsSync(path) && all.indexOf(path) === i)
          .map((path) => ({ name: path, executablePath: path })),
      ];
  const reasons: string[] = [];
  for (const { name, ...option } of options) {
    try {
      return { browser: await chromium.launch({ ...option, headless: true }), name };
    } catch (error) {
      reasons.push(`${name}: ${(error instanceof Error ? error.message : String(error)).split("\n")[0]}`);
    }
  }
  return { reasons };
}

async function serve() {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./page.ts", import.meta.url))],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
    logLevel: "silent",
  });
  const script = outputFiles[0]!.text;
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end('<!doctype html><meta charset="utf-8"><script type="module" src="/page.js"></script>');
    } else if (path === "/page.js") {
      response.writeHead(200, { "content-type": "text/javascript" });
      response.end(script);
    } else if (/^\/fixtures\/[\w.-]+$/.test(path)) {
      try {
        const body = await readFile(join(fixtures, path.slice("/fixtures/".length)));
        response.writeHead(200, { "content-type": "application/octet-stream" });
        response.end(body);
      } catch {
        response.writeHead(404).end();
      }
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

test("the browser backend passes the shared contract", { timeout: 240_000 }, async (t) => {
  const launched = await launch();
  if (!("browser" in launched)) {
    t.skip(`no browser could be launched (set OPENCUT_BROWSER, or run npx playwright install chromium): ${launched.reasons.join("; ")}`);
    return;
  }
  const { browser, name } = launched;
  const server = await serve();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // localhost, not 127.0.0.1, so the page is a secure context.
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
    await page.waitForFunction(() => "run" in globalThis);
    const result = await page.evaluate(
      () => (globalThis as unknown as { run(): Promise<{ userAgent: string; capabilities: Capabilities; outcomes: Outcome[] }> }).run(),
    );
    t.diagnostic(`browser: ${name} (${result.userAgent})`);
    t.diagnostic(`capabilities: ${JSON.stringify(result.capabilities)}`);
    for (const outcome of result.outcomes)
      t.diagnostic(`${outcome.status}: ${outcome.name}${outcome.detail ? ` (${outcome.detail})` : ""}`);
    assert.deepEqual(errors, []);
    const failed = result.outcomes.filter((outcome) => outcome.status === "fail");
    assert.deepEqual(failed, [], "contract scenarios failed");
  } finally {
    server.close();
    await browser.close();
  }
});
