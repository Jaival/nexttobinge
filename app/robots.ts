import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

// Served at /robots.txt. It is a request, not access control: the private
// routes are still protected by proxy.ts. This just stops crawlers wasting
// their budget on pages that only redirect to sign-in.
//
// /search and /tonight are rendered per query, so every crawled URL is a
// function run with no value to index. Filtered browse grids (sort, genre,
// year, rating, format; see lib/browse-filters.ts) are already noindex, but
// crawlers still fetch each combination. "*" is a wildcard (Google syntax).
// A filter param is either first ("?genre=") or later ("&genre=") in the query
// string, so each needs both patterns. Plain "?page=N" stays crawlable.
//
// Preview deployments (one per pull request) are full copies of the site at
// other URLs. Indexed, they'd compete with production as duplicate content,
// so they ask every crawler to stay out. VERCEL_ENV is set by Vercel:
// "production", "preview" or "development".
//
// Crawling is opt-in: only the bots below may crawl, and every other bot is
// asked to stay out. Title pages link to each other without end, and each new
// one is an uncached render plus an ISR write, so one AI training crawler can
// cause nearly all of the bill. GPTBot did (27K requests in four hours, November
// 2026), then Reflectionbot (99% of all requests, December 2026). Blocking them
// by name only helps after the damage, because the next one has a new name.
// Bots that ignore this file need a Vercel firewall rule.
//
// To let a bot in, add its robots.txt name here. A bot obeys only the most
// specific group that names it, so this group carries all the path rules.
const ALLOWED_BOTS = [
  // Search engines. OAI-SearchBot serves ChatGPT search, not training.
  "Googlebot",
  "Bingbot",
  "DuckDuckBot",
  "Applebot",
  "OAI-SearchBot",
  // Link previews, for shared lists and titles.
  "facebookexternalhit",
  "Twitterbot",
  "LinkedInBot",
  "Slackbot",
  "Discordbot",
  "TelegramBot",
  "WhatsApp",
];

// Already covered by the "*" group. Named so that they stay blocked even if that
// group is ever opened up again.
const BLOCKED_BOTS = ["GPTBot", "Reflectionbot"];

const BROWSE_FILTER_PARAMS = ["sort", "genre", "year", "rating", "format"];

export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV === "preview") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: [
      {
        userAgent: ALLOWED_BOTS,
        allow: "/",
        disallow: [
          "/api/",
          "/watchlists",
          "/sign-in",
          "/sign-up",
          "/search",
          "/tonight",
          ...BROWSE_FILTER_PARAMS.flatMap((p) => [`/browse/*?${p}=`, `/browse/*&${p}=`]),
        ],
      },
      { userAgent: BLOCKED_BOTS, disallow: "/" },
      { userAgent: "*", disallow: "/" },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
