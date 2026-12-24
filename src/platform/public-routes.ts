/**
 * Public route map — single source for collection→path, reserved root
 * segments, locale page allowlist, and the urlPatterns seed must match.
 * Call-site helpers (catalog, entry, training, legal) build the same paths;
 * keep free of other src imports so Node scripts (sync-locale-pages,
 * schema:check) can load this file under type-stripping without extension
 * resolution games.
 */

type PublicCollectionRoute = {
	urlPattern: string;
	/** Root segment that must not be served as a `pages` catch-all slug. */
	reservedSegment?: string;
	/** Root `src/pages/` files to mirror under each prefixed locale folder. */
	localePages?: readonly string[];
	path: (slug: string) => string;
};

const FIXED_LOCALE_PAGES = [
	"index.astro",
	"404.astro",
	"contact.astro",
] as const;
const FIXED_RESERVED_SEGMENTS = [
	"it",
	"_emdash",
	"_astro",
	"_server-islands",
	"api",
	"contact",
] as const;

/** Formazione landing lives as a `pages` entry at this slug (ADR-0003 / 0010). */
export const TRAINING_PAGE_SLUG = "training";

/**
 * Legal policy pages live as `pages` entries at these slugs (ADR-0012 / D4–D5).
 * Ordered for future footer nav; not in RESERVED_ROOT_SEGMENTS — `[slug].astro` serves them.
 */
export const LEGAL_PAGE_SLUGS = [
	"privacy-policy",
	"cookies-policy",
	"terms-of-service",
] as const;
export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

const PUBLIC_COLLECTIONS: Record<string, PublicCollectionRoute> = {
	homepage: {
		urlPattern: "/",
		path: () => "",
	},
	tours: {
		urlPattern: "/experiences/{slug}",
		reservedSegment: "experiences",
		localePages: ["experiences/index.astro", "experiences/[slug].astro"],
		path: (slug) => (slug ? `experiences/${slug}` : "experiences"),
	},
	libri: {
		urlPattern: "/books/{slug}",
		reservedSegment: "books",
		localePages: ["books/[slug].astro"],
		// No books hub: empty slug yields "" (language switcher falls through).
		path: (slug) => (slug ? `books/${slug}` : ""),
	},
	blog: {
		urlPattern: "/blog/{slug}",
		reservedSegment: "blog",
		localePages: ["blog/index.astro", "blog/[slug].astro"],
		path: (slug) => (slug ? `blog/${slug}` : "blog"),
	},
	recipes: {
		urlPattern: "/recipes/{slug}",
		reservedSegment: "recipes",
		localePages: ["recipes/index.astro", "recipes/[slug].astro"],
		path: (slug) => (slug ? `recipes/${slug}` : "recipes"),
	},
	pages: {
		urlPattern: "/{slug}",
		localePages: ["[slug].astro"],
		path: (slug) => slug,
	},
};

// Mirror of i18n/ui `locales` for defensive slug stripping only — do not import
// ui here (Node ESM cannot resolve extensionless .ts from this graph).
const LOCALE_CODES = ["en", "it"] as const;

/**
 * Strip leading slashes and accidental locale prefixes from an entry id/slug
 * before joining a public path. Owned here so call sites and contentPublicPath
 * share one normalizer (formerly duplicated as i18n `entrySlug`).
 */
export function entrySlug(raw: string | null | undefined): string {
	let s = (raw ?? "").replace(/^\/+/, "");
	const lead = new RegExp(`^(${LOCALE_CODES.join("|")})/`, "i");
	while (lead.test(s)) {
		s = s.replace(lead, "");
	}
	return s;
}

/** Map EmDash collection → public path under a locale for the language switcher. */
export function contentPublicPath(
	collection: string,
	slug: string | null | undefined,
): string {
	const s = entrySlug(slug);
	const route = PUBLIC_COLLECTIONS[collection];
	if (!route) return s;
	return route.path(s);
}

/** Catalogo Tour index path (no leading slash; pass through `localePath`). */
export function toursCatalogPath(): string {
	return contentPublicPath("tours", "");
}

/** Scheda Tour path for an entry id or slug. */
export function tourEntryPath(slug: string | null | undefined): string {
	return contentPublicPath("tours", slug);
}

/** Scheda Edizione path for an entry id or slug. */
export function bookEntryPath(slug: string | null | undefined): string {
	return contentPublicPath("libri", slug);
}

/** Blog index path (no leading slash; pass through `localePath`). */
export function blogCatalogPath(): string {
	return contentPublicPath("blog", "");
}

/** Articolo path for an entry id or slug. */
export function blogEntryPath(slug: string | null | undefined): string {
	return contentPublicPath("blog", slug);
}

/** Catalogo Ricette index path (no leading slash; pass through `localePath`). */
export function recipesCatalogPath(): string {
	return contentPublicPath("recipes", "");
}

/** Scheda Ricetta path for an entry id or slug. */
export function recipeEntryPath(slug: string | null | undefined): string {
	return contentPublicPath("recipes", slug);
}

/** Formazione landing path (`pages` entry at {@link TRAINING_PAGE_SLUG}). */
export function trainingPath(): string {
	return contentPublicPath("pages", TRAINING_PAGE_SLUG);
}

/** Modulo contatti path (fixed page; its copy lives in Impostazioni sito, ADR-0013). */
export function contactPath(): string {
	return "contact";
}

/** Legal policy path (`pages` entry at a {@link LEGAL_PAGE_SLUGS} slug). */
export function legalPagePath(slug: LegalPageSlug): string {
	return contentPublicPath("pages", slug);
}

/** Root segments served by dedicated Astro routes or platform prefixes. */
export const RESERVED_ROOT_SEGMENTS: ReadonlySet<string> = new Set([
	...FIXED_RESERVED_SEGMENTS,
	...Object.values(PUBLIC_COLLECTIONS).flatMap((route) =>
		route.reservedSegment ? [route.reservedSegment] : [],
	),
]);

/**
 * Prefixed locale folders under `src/pages/`. Empty while the site is EN-only
 * (ADR 0016); restore `"it"` with Astro `i18n.locales`.
 */
export const PREFIXED_PAGE_LOCALES: readonly string[] = [];

/** Relative to `src/pages/` — default-locale pages mirrored under prefixed locales. */
export const LOCALE_PAGE_ALLOWLIST: readonly string[] = [
	...FIXED_LOCALE_PAGES,
	...Object.values(PUBLIC_COLLECTIONS).flatMap((route) =>
		route.localePages ? [...route.localePages] : [],
	),
];

/**
 * Seed collections with a public urlPattern must match this map (and every
 * mapped collection must appear in seed). Used by schema:check / generate.
 */
export function lintSeedPublicRoutes(
	collections: readonly { slug?: string; urlPattern?: string | null }[],
): { code: string; message: string }[] {
	const errors: { code: string; message: string }[] = [];
	const bySlug = new Map<string, { urlPattern?: string | null }>();
	for (const c of collections) {
		if (typeof c.slug === "string") bySlug.set(c.slug, c);
	}

	for (const [slug, route] of Object.entries(PUBLIC_COLLECTIONS)) {
		const seedCol = bySlug.get(slug);
		if (!seedCol) {
			errors.push({
				code: "PUBLIC_ROUTES_SEED",
				message: `seed missing collection "${slug}" required by public routes (urlPattern ${route.urlPattern})`,
			});
			continue;
		}
		const actual = seedCol.urlPattern ?? null;
		if (actual !== route.urlPattern) {
			errors.push({
				code: "PUBLIC_ROUTES_SEED",
				message: `collection "${slug}" urlPattern ${JSON.stringify(actual)} does not match public routes ${JSON.stringify(route.urlPattern)}`,
			});
		}
	}

	for (const c of collections) {
		if (!c.slug || c.urlPattern == null || c.urlPattern === "") continue;
		if (!(c.slug in PUBLIC_COLLECTIONS)) {
			errors.push({
				code: "PUBLIC_ROUTES_SEED",
				message: `collection "${c.slug}" has urlPattern ${JSON.stringify(c.urlPattern)} but is not in the public routes map`,
			});
		}
	}

	return errors;
}

/** First path segment; "" for the homepage. */
export function rootSegment(path: string): string {
	return path.split(/[?#]/)[0].split("/")[1] ?? "";
}

/**
 * Offline lint for seed redirects. EmDash matches redirects before pages, so a
 * source on a live route hides that page. Entry slugs live only in the CMS, so
 * whether a destination entry exists is checked by `redirects:verify`.
 */
export function lintSeedRedirects(
	redirects: readonly { source: string; destination: string }[],
): { code: string; message: string }[] {
	const errors: { code: string; message: string }[] = [];
	const fail = (source: string, problem: string) =>
		errors.push({
			code: "SEED_REDIRECT",
			message: `redirect "${source}" ${problem}`,
		});
	const pageSlugs = new Set<string>([TRAINING_PAGE_SLUG, ...LEGAL_PAGE_SLUGS]);
	const entryRoots = new Set(
		Object.values(PUBLIC_COLLECTIONS).flatMap((route) =>
			route.reservedSegment ? [route.reservedSegment] : [],
		),
	);
	const sources = new Set(redirects.map((r) => r.source));

	for (const { source, destination } of redirects) {
		const root = rootSegment(source);
		if (source !== "/" && source.endsWith("/")) {
			fail(source, "ends with a slash; EmDash already matches both forms");
		}
		if (root === "" || root.startsWith("[")) {
			fail(source, "would match the homepage or every page");
		} else if (RESERVED_ROOT_SEGMENTS.has(root) || pageSlugs.has(root)) {
			fail(source, `would hide the live route /${root}`);
		}

		const target = destination.split(/[?#]/)[0];
		if (sources.has(target)) {
			fail(source, `chains into another redirect (${target})`);
		}
		if (target.split("/").length > 2 && !entryRoots.has(rootSegment(target))) {
			fail(source, `points at ${target}, which no public route serves`);
		}
	}

	return errors;
}
