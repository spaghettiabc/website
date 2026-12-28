import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { main } from "../verify-redirects.mjs";

const rule = (source, destination, type = 301) => ({ source, destination, type });

/** Runs the script for `rules` against a site that serves `pages` and redirects by `live`. */
async function verify(t, { rules, live, pages }) {
	const seedDir = mkdtempSync(path.join(os.tmpdir(), "seed-redirects-"));
	mkdirSync(path.join(seedDir, "content"));
	writeFileSync(path.join(seedDir, "content/redirects.json"), JSON.stringify(rules));
	const server = http.createServer((req, res) => {
		const { pathname } = new URL(req.url, "http://x");
		const hit = live[pathname.replace(/(.)\/$/, "$1")];
		if (hit) res.writeHead(hit[0], { location: hit[1] }).end();
		else res.writeHead(pages.includes(pathname) ? 200 : 404).end();
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => {
		server.close();
		rmSync(seedDir, { recursive: true, force: true });
	});
	const lines = [];
	t.mock.method(console, "log", (line) => lines.push(line));
	t.mock.method(console, "error", (line) => lines.push(line));
	const exit = await main(["--url", `http://127.0.0.1:${server.address().port}`], { seedDir });
	return { exit, out: lines.join("\n") };
}

test("working redirects pass, patterns and queries included", async (t) => {
	const { exit, out } = await verify(t, {
		rules: [rule("/a", "/b"), rule("/tag/[...path]", "/b"), rule("/c", "/b?topic=x", 302)],
		live: { "/a": [301, "/b"], "/tag/sample": [301, "/b"], "/c": [302, "/b?topic=x"] },
		pages: ["/b"],
	});
	assert.equal(exit, 0, out);
	assert.match(out, /3\/3 ok/);
});

test("missing rules, other destinations and dead pages are reported", async (t) => {
	const { exit, out } = await verify(t, {
		rules: [rule("/missing", "/b"), rule("/moved", "/b"), rule("/noquery", "/b?topic=x"), rule("/dead", "/gone"), rule("/ok", "/b")],
		live: { "/moved": [301, "/c"], "/noquery": [301, "/b"], "/dead": [301, "/gone"], "/ok": [301, "/b"] },
		pages: ["/b", "/c"],
	});
	assert.equal(exit, 1);
	assert.match(out, /\/missing\/: expected 301 -> \/b, got 404/);
	assert.match(out, /\/moved\/: expected 301 -> \/b, got 301 -> \/c/);
	assert.match(out, /\/noquery\/: expected 301 -> \/b\?topic=x/);
	assert.match(out, /\/dead\/: lands on \/gone, which answers 404/);
	assert.match(out, /1\/5 ok/);
});
