import { PHASE_PRODUCTION_BUILD } from "next/constants";

/** TMDB or AniList answered with something other than 2xx. */
export class UpstreamError extends Error {
  constructor(
    api: string,
    readonly status: number
  ) {
    super(`${api} error: ${status}`);
    this.name = "UpstreamError";
  }
}

/**
 * For `.catch()` on a title lookup: null when the title doesn't exist, and a
 * rethrow for everything else. An outage or a rate limit must not become a
 * 404, which tells Google the page is gone for good; a 5xx tells it to retry.
 */
export function nullIfNotFound(error: unknown): null {
  if (error instanceof UpstreamError && error.status === 404) return null;
  throw error;
}

/**
 * For `.catch()` on data a prerendered page needs. During a build there is no
 * earlier page to fall back on, so an outage costs that page some content, not
 * the deploy. After that, rethrowing is better: Next.js keeps serving the last
 * complete page and tries again.
 *
 * The page must set `revalidate`, or the gap would last until the next deploy.
 */
export function duringBuild<T>(fallback: T) {
  return (error: unknown): T => {
    if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) throw error;
    console.warn("Prerendering without some content:", error);
    return fallback;
  };
}
