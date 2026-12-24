#!/usr/bin/env node
/**
 * redirects:verify --url <url>
 *
 * Requests every rule in seed/content/redirects.json on a live site the way an old link would (trailing slash
 * included) and checks that it lands on a working page in one hop. No token, read-only.
 * Exit: 0 ok · 1 some redirects are wrong · 2 usage.
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LoopError, parseArgs, run } from "../schema/lib/cli.mjs";
import { EXIT } from "../schema/lib/errors.mjs";
import { normalizeUrl } from "../schema/lib/server.mjs";
import { loadContent } from "./load.mjs";

const USAGE = "npm run redirects:verify -- --url <url>";
const SEED_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../seed");
const AT_ONCE = 6;

const isPattern = (path) => path.includes("[");
const fill = (path) => path.replace(/\[(?:\.\.\.)?\w+\]/g, "sample");

/** Like `Promise.all(items.map(fn))`, a few at a time: these requests hit a live site. */
async function mapLimit(items, fn) {
	const out = new Array(items.length);
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const i = next++;
			out[i] = await fn(items[i]);
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, worker));
	return out;
}

/** -> { status, location } without following redirects; status 0 = unreachable */
async function probe(url) {
	try {
		const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
		await res.body?.cancel();
		return { status: res.status, location: res.headers.get("location") };
	} catch {
		return { status: 0, location: null };
	}
}

export async function main(argv = process.argv.slice(2), { seedDir = SEED_DIR } = {}) {
	const opts = parseArgs(argv, { url: "string" }, USAGE);
	if (!opts.url) throw new LoopError(EXIT.USAGE, "USAGE", `--url is required\nusage: ${USAGE}`);
	const baseUrl = normalizeUrl(opts.url);
	const rules = loadContent(seedDir).redirects.filter((r) => r.enabled !== false);

	const targets = [...new Set(rules.map((r) => r.destination).filter((d) => !isPattern(d)))];
	const targetStatus = new Map();
	await mapLimit(targets, async (t) => targetStatus.set(t, (await probe(new URL(t, baseUrl))).status));

	const results = await mapLimit(rules, async (r) => {
		const from = `${fill(r.source)}/`;
		const to = fill(r.destination);
		const type = r.type ?? 301;
		const { status, location } = await probe(new URL(from, baseUrl));
		if (status !== type || !location || new URL(location, baseUrl).href !== new URL(to, baseUrl).href)
			return `${from}: expected ${type} -> ${to}, got ${status || "no answer"}${location ? ` -> ${location}` : ""}`;
		const end = targetStatus.get(r.destination);
		return end === undefined || end === 200 ? null : `${from}: lands on ${to}, which answers ${end || "nothing"}`;
	});
	const problems = results.filter(Boolean);

	for (const p of problems) console.error(`  ${p}`);
	console.log(`redirects:verify ${baseUrl}: ${rules.length - problems.length}/${rules.length} ok`);
	return problems.length ? EXIT.CHECK_FAILED : EXIT.OK;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run(() => main());
