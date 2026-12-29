/**
 * Which outside site, if any, a rich text embed block would contact. Flavia can
 * add these blocks in the admin at any time, so anything unrecognised must not load.
 */
import type { ConsentPurpose } from "../consent-gate/index.ts";

export type EmbedNode = {
	_type: string;
	_key?: string;
	[field: string]: unknown;
};

export type EmbedProvider = Extract<
	ConsentPurpose,
	"youtube" | "vimeo" | "google-maps"
>;

export type EmbedSource =
	/** Contacts nobody: render it as it is. */
	| { kind: "own" }
	/** Named in the cookie policy: load it after consent. */
	| { kind: "provider"; provider: EmbedProvider; href: string }
	/** Not in the cookie policy, so nobody can consent to it here: link only. */
	| { kind: "unlisted"; host: string; href: string };

/**
 * Opened outside an iframe, Google's embed address shows only an error, so rebuild
 * the map from its `pb` code: `!2d` longitude, `!3d` latitude, and, after a
 * `!1s0x…` place id, `!2s` the place name.
 */
function googleMapsPageUrl(url: URL): string {
	if (!url.pathname.startsWith("/maps/embed")) return url.href;
	const pb = url.searchParams.get("pb") ?? "";
	const [, lng, lat] = /!2d(-?[\d.]+)!3d(-?[\d.]+)/.exec(pb) ?? [];
	if (!lng || !lat) return "https://www.google.com/maps";
	const place = /!1s0x[\da-f:x]+!2s([^!]+)/i.exec(pb)?.[1];
	return place
		? `https://www.google.com/maps/search/${encodeURIComponent(place)}/@${lat},${lng},15z`
		: `https://www.google.com/maps/@${lat},${lng},15z`;
}

/** Adding one here means adding it to the privacy and cookie policies too (ADR 0011). */
const PROVIDERS: Record<
	EmbedProvider,
	{ name: string; owns: (url: URL) => boolean; pageUrl: (url: URL) => string }
> = {
	youtube: {
		name: "YouTube",
		owns: ({ hostname }) =>
			hostname === "youtu.be" ||
			/^((www|m)\.)?youtube(-nocookie)?\.com$/.test(hostname),
		pageUrl: (url) => {
			const id = /^\/embed\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
			// `/embed/videoseries?list=…` is a playlist, not a video with that id.
			return id && id !== "videoseries"
				? `https://www.youtube.com/watch?v=${id}`
				: url.href;
		},
	},
	vimeo: {
		name: "Vimeo",
		owns: ({ hostname }) => /^((www|player)\.)?vimeo\.com$/.test(hostname),
		pageUrl: (url) => {
			const id = /^\/video\/(\d+)\/?$/.exec(url.pathname)?.[1];
			if (!id) return url.href;
			// Unlisted videos open only with their hash.
			const hash = url.searchParams.get("h");
			return `https://vimeo.com/${id}${hash ? `/${encodeURIComponent(hash)}` : ""}`;
		},
	},
	"google-maps": {
		name: "Google Maps",
		owns: ({ hostname, pathname }) =>
			hostname === "maps.google.com" ||
			(/^(www\.)?google\.com$/.test(hostname) && /^\/maps(\/|$)/.test(pathname)),
		pageUrl: googleMapsPageUrl,
	},
};

export function embedProviderName(provider: EmbedProvider): string {
	return PROVIDERS[provider].name;
}

function webUrl(raw: unknown, base?: string): URL | null {
	if (typeof raw !== "string" || !URL.canParse(raw, base)) return null;
	const url = new URL(raw, base);
	return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}

/** Outside addresses in HTML, CSS or JS, except link targets, which load nothing. */
function outsideUrls(...sources: unknown[]): URL[] {
	const code = sources
		.filter((source) => typeof source === "string")
		.join("\n")
		.replaceAll("\\/", "/")
		.replaceAll("&amp;", "&")
		.replace(/(<a\b[^>]*?)\shref\s*=\s*("[^"]*"|'[^']*')/gi, "$1");
	return [...code.matchAll(/(?:https?:)?\/\/[^\s"'`()<>\\]+/gi)]
		.map(([raw]) => webUrl(raw, "https://outside.invalid"))
		.filter((url) => url !== null)
		// The SVG namespace is a name, not an address.
		.filter((url) => url.hostname !== "www.w3.org");
}

function contactedUrls(node: EmbedNode): URL[] {
	switch (node._type) {
		case "iframe": {
			const url = webUrl(node.src);
			// EmDash renders nothing for other protocols.
			return url?.protocol === "https:" ? [url] : [];
		}
		case "embed": {
			const url = webUrl(node.url);
			return [...(url ? [url] : []), ...outsideUrls(node.html)];
		}
		case "htmlBlock":
			return outsideUrls(node.html, node.css, node.js);
		default:
			return [];
	}
}

function providerOf(url: URL): EmbedProvider | undefined {
	return (Object.keys(PROVIDERS) as EmbedProvider[]).find((id) =>
		PROVIDERS[id].owns(url),
	);
}

export function resolveEmbedSource(node: EmbedNode): EmbedSource {
	const urls = contactedUrls(node);
	const [first] = urls;
	if (!first) return { kind: "own" };
	const provider = providerOf(first);
	// Consent to one provider says nothing about another in the same block.
	if (provider && urls.every((url) => providerOf(url) === provider)) {
		return { kind: "provider", provider, href: PROVIDERS[provider].pageUrl(first) };
	}
	const unlisted = urls.find((url) => !providerOf(url)) ?? first;
	return { kind: "unlisted", host: unlisted.hostname, href: unlisted.href };
}
