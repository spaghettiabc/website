import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	blogCatalogPath,
	blogEntryPath,
	bookEntryPath,
	contactPath,
	contentPublicPath,
	entrySlug,
	legalPagePath,
	LEGAL_PAGE_SLUGS,
	lintSeedRedirects,
	recipeEntryPath,
	recipesCatalogPath,
	tourEntryPath,
	toursCatalogPath,
	trainingPath,
	TRAINING_PAGE_SLUG,
	PREFIXED_PAGE_LOCALES,
	RESERVED_ROOT_SEGMENTS,
} from "./public-routes.ts";

describe("entrySlug", () => {
	it("strips leading slashes and locale prefixes", () => {
		assert.equal(entrySlug("/it/polignano"), "polignano");
		assert.equal(entrySlug("en/en/x"), "x");
		assert.equal(entrySlug(null), "");
	});
});

describe("call-site path helpers", () => {
	it("builds catalog, entry, training, contact, and legal paths without hardcoded segments", () => {
		assert.equal(toursCatalogPath(), "experiences");
		assert.equal(tourEntryPath("polignano"), "experiences/polignano");
		assert.equal(tourEntryPath("/it/polignano"), "experiences/polignano");
		assert.equal(bookEntryPath("puglia"), "books/puglia");
		assert.equal(blogCatalogPath(), "blog");
		assert.equal(blogEntryPath("olive-oil-morning"), "blog/olive-oil-morning");
		assert.equal(blogEntryPath("/it/olive-oil-morning"), "blog/olive-oil-morning");
		assert.equal(recipesCatalogPath(), "recipes");
		assert.equal(recipeEntryPath("cavatelli"), "recipes/cavatelli");
		assert.equal(recipeEntryPath("/it/cavatelli"), "recipes/cavatelli");
		assert.equal(trainingPath(), TRAINING_PAGE_SLUG);
		assert.equal(trainingPath(), contentPublicPath("pages", "training"));
		assert.equal(contactPath(), "contact");
		assert.ok(RESERVED_ROOT_SEGMENTS.has(contactPath()));
		assert.deepEqual(
			[...LEGAL_PAGE_SLUGS],
			["privacy-policy", "cookies-policy", "terms-of-service"],
		);
		for (const slug of LEGAL_PAGE_SLUGS) {
			assert.equal(legalPagePath(slug), slug);
			assert.equal(legalPagePath(slug), contentPublicPath("pages", slug));
		}
	});

	it("keeps libri empty-slug fallthrough (no books hub)", () => {
		assert.equal(bookEntryPath(""), "");
		assert.equal(contentPublicPath("libri", null), "");
	});
});

describe("prefixed locale pages", () => {
	it("generates no prefixed folders while the site is EN-only", () => {
		assert.deepEqual([...PREFIXED_PAGE_LOCALES], []);
	});
});

describe("lintSeedRedirects", () => {
	const problems = (source: string, destination: string) =>
		lintSeedRedirects([{ source, destination }]).map((e) => e.message);

	it("accepts old paths that land on public routes", () => {
		assert.deepEqual(problems("/contacts", "/contact"), []);
		assert.deepEqual(problems("/tours/[slug]", "/experiences/[slug]"), []);
		assert.deepEqual(problems("/newsletter", "/"), []);
	});

	it("rejects sources that would hide live routes", () => {
		assert.match(problems("/contact", "/about-me")[0], /hide the live route/);
		assert.match(problems("/training", "/about-me")[0], /hide the live route/);
		assert.match(problems("/blog/old", "/blog")[0], /hide the live route/);
		assert.match(problems("/[slug]", "/blog")[0], /every page/);
		assert.match(problems("/", "/blog")[0], /homepage/);
	});

	it("rejects dead route prefixes, chains, and trailing slashes", () => {
		assert.match(problems("/a", "/nowhere/b")[0], /no public route serves/);
		assert.match(problems("/a/", "/blog")[0], /ends with a slash/);
		assert.match(
			lintSeedRedirects([
				{ source: "/a", destination: "/b" },
				{ source: "/b", destination: "/blog" },
			])[0].message,
			/chains into/,
		);
	});
});
