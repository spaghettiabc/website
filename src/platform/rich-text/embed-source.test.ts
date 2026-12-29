import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { isConsentPurpose } from "../consent-gate/index.ts";
import { resolveEmbedSource } from "./embed-source.ts";

const iframe = (src: unknown) => resolveEmbedSource({ _type: "iframe", src });
const html = (markup: string, rest = {}) =>
	resolveEmbedSource({ _type: "htmlBlock", html: markup, ...rest });

function assertProvider(source: ReturnType<typeof resolveEmbedSource>, provider: string, href?: string) {
	assert.equal(source.kind, "provider");
	assert.ok(source.kind === "provider");
	assert.equal(source.provider, provider);
	assert.ok(isConsentPurpose(source.provider), "the consent endpoint accepts it");
	if (href) assert.equal(source.href, href);
}

describe("listed providers", () => {
	it("recognises YouTube and links to the video page", () => {
		const page = "https://www.youtube.com/watch?v=pKIYYgkAGfU";
		assertProvider(iframe("https://www.youtube.com/embed/pKIYYgkAGfU?si=x"), "youtube", page);
		assertProvider(iframe("https://www.youtube-nocookie.com/embed/pKIYYgkAGfU"), "youtube", page);
		assertProvider(resolveEmbedSource({ _type: "embed", url: "https://youtu.be/pKIYYgkAGfU" }), "youtube");
	});

	it("does not mistake a YouTube playlist for a video", () => {
		const src = "https://www.youtube.com/embed/videoseries?list=PL1";
		assertProvider(iframe(src), "youtube", src);
	});

	it("recognises Vimeo and keeps the hash of unlisted videos", () => {
		assertProvider(iframe("https://player.vimeo.com/video/123"), "vimeo", "https://vimeo.com/123");
		assertProvider(iframe("https://player.vimeo.com/video/123?h=ab1"), "vimeo", "https://vimeo.com/123/ab1");
	});

	it("recognises Google Maps, but not the rest of google.com", () => {
		assertProvider(iframe("https://www.google.com/maps/embed?pb=!1m18"), "google-maps");
		assert.equal(iframe("https://www.google.com/mapsfoo").kind, "unlisted");
		assert.equal(iframe("https://www.google.com/search?q=x").kind, "unlisted");
	});

	it("links to a map that opens outside an iframe", () => {
		const embed = (pb: string) => iframe(`https://www.google.com/maps/embed?pb=${pb}`);
		const area = "!1m14!1m12!1m3!1d12000!2d17.2203!3d40.9961!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1";
		assertProvider(embed(`${area}!5e0!3m2!1sen!2sit`), "google-maps", "https://www.google.com/maps/@40.9961,17.2203,15z");
		assertProvider(
			embed(`${area}!3m3!1m2!1s0x1347a1:0x40b6!2sPolignano%20a%20Mare!5e0!3m2!1sen!2sit`),
			"google-maps",
			"https://www.google.com/maps/search/Polignano%20a%20Mare/@40.9961,17.2203,15z",
		);
		assertProvider(iframe("https://www.google.com/maps/embed/v1/place?key=k"), "google-maps", "https://www.google.com/maps");
	});

	it("finds a provider iframe pasted as HTML", () => {
		assertProvider(
			html('<iframe src="https://www.youtube.com/embed/pKIYYgkAGfU?a=1&amp;b=2"></iframe>'),
			"youtube",
		);
	});
});

describe("anything else from outside", () => {
	it("is never loaded, only linked", () => {
		assert.deepEqual(iframe("https://example.com/widget"), {
			kind: "unlisted",
			host: "example.com",
			href: "https://example.com/widget",
		});
	});

	it("includes lookalike hosts", () => {
		for (const host of ["youtube.com.evil.test", "notyoutube.com", "xvimeo.com"]) {
			assert.equal(iframe(`https://${host}/embed/pKIYYgkAGfU`).kind, "unlisted", host);
		}
	});

	it("includes images, styles and scripts in an HTML block", () => {
		assert.equal(html('<img src="//example.com/a.png">').kind, "unlisted");
		assert.equal(html("<p>x</p>", { css: "@import url(https://example.com/a.css)" }).kind, "unlisted");
		assert.equal(html("<p>x</p>", { js: 'fetch("https:\\/\\/example.com")' }).kind, "unlisted");
	});

	it("wins when a block mixes it with a listed provider", () => {
		const source = html(
			'<iframe src="https://player.vimeo.com/video/1"></iframe><script src="https://example.com/t.js"></script>',
		);
		assert.ok(source.kind === "unlisted");
		assert.equal(source.host, "example.com");
	});

	it("covers two listed providers in one block", () => {
		assert.equal(
			html(
				'<iframe src="https://player.vimeo.com/video/1"></iframe><iframe src="https://www.youtube.com/embed/pKIYYgkAGfU"></iframe>',
			).kind,
			"unlisted",
		);
	});
});

describe("own content", () => {
	it("needs no gate", () => {
		assert.equal(html("<p>Ciao</p>").kind, "own");
		assert.equal(html('<p><a class="x" href="https://example.com">link</a></p>').kind, "own");
		assert.equal(html('<svg xmlns="http://www.w3.org/2000/svg"></svg>').kind, "own");
		assert.equal(resolveEmbedSource({ _type: "embed", provider: "video", url: "/media/a.mp4" }).kind, "own");
	});

	it("includes iframe addresses EmDash refuses to render", () => {
		for (const src of [undefined, "", "javascript:alert(1)", "http://example.com"]) {
			assert.equal(iframe(src).kind, "own");
		}
	});
});

it("rich text is rendered only through rich-text.astro", () => {
	const src = fileURLToPath(new URL("../../", import.meta.url));
	const offenders = readdirSync(src, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".astro") && !file.endsWith("rich-text.astro"))
		.filter((file) => /<PortableText\b/.test(readFileSync(join(src, file), "utf8")));
	assert.deepEqual(offenders, []);
});
