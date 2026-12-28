# Old WordPress URLs redirect through EmDash

The new site replaces the WordPress one on the same domain, so every URL in the old sitemap must land on a page. The rules are EmDash redirects in `seed/content/redirects.json`, derived once from the WordPress export, checked against the live sitemap on 2026-12-23, and sent by `content:push` like the other real content ([0018](0018-seed-split.md)).

**Decision:**

- 301 everywhere, except the old Italian tour page: 302, because Italian returns later ([0016](0016-temporary-en-only-site.md)).
- Recipes map one to one, except two old posts with three recipes each: they go to the first of the three. Categories, tags, and pages without an equivalent go to the closest hub.
- Old image files, feeds, and `?p=` links stay 404. Images would need one rule per file for no page to land on, and EmDash ignores query strings when matching.
- The WordPress export stays out of the repo: it contains personal data.

**Rejected:** Astro `redirects` or Cloudflare rules. They would be a second place to look, and invisible to Flavia in the admin.
