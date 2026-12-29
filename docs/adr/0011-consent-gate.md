# Shared Consent Gate for third-party embeds

With no analytics, the only non-technical trackers are embeds (and Turnstile when configured). Rather than a site-wide banner or a per-vendor consent stack, every third-party embed sits behind one first-party **Consent Gate**: click-to-load placeholder, POST grant that works without JavaScript, one technical cookie that stores granted purpose tokens and expires in at most 6 months, and a withdraw path for footer Cookie settings. Calendly Prenotazione and Modulo contatti Turnstile (`turnstile`) are the provider adapters; embeds in rich text (below) reuse the same gate, and Substack will when it ships. Cookie-branched embed HTML is loaded as an Astro server island so a future shared route cache can keep the page shell without `Vary: Cookie`. ADR-0005 keeps Prenotazione/Calendly product choices; ADR-0013 owns contact delivery; this ADR owns the shared gate shape.

**Embeds in rich text:** the EmDash editor lets Flavia insert iframes and HTML at any time, and EmDash's own renderer loads them immediately. So all rich text renders through one shared component:

- YouTube, Vimeo and Google Maps load behind the gate, each with its own purpose: consent to one is not consent to another.
- Any other outside site is only linked, never loaded. Visitors cannot consent to a provider the policies do not name, so a new one needs a developer to list it and a policy change.
- HTML blocks that contact nobody render as they are.

**Rejected:**

- A CMP or site-wide cookie banner (Garante FAQ Q11: any valid first-party method is enough; no analytics to justify a banner).
- One cookie per provider, or grant logic duplicated beside each embed.
- A JS-only consent wall (public pages must work without JavaScript).
- Building a Substack embed adapter before that surface exists (one adapter = hypothetical seam for DOM boot; the gate itself is shared because grant/cookie/return-path already had two call sites).
- Gating any iframe under a generic "other sites" purpose, or one purpose per host: the first is not specific consent, the second lets sites load that no policy mentions.
