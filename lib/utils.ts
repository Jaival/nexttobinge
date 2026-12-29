import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Postgres rejects a malformed uuid with an error, which would surface as a
 * 500. Checking first turns a mistyped or made-up URL into a clean 404.
 */
export function isUuid(value: string) {
  return UUID.test(value)
}

/**
 * The id in a /media/... URL, or null if no title could have it. TMDB and
 * AniList ids are 32-bit integers, and AniList answers anything else with a
 * 400, which would otherwise look like an outage instead of a 404.
 */
export function parseMediaId(value: string): number | null {
  if (!/^\d{1,10}$/.test(value)) return null
  const id = Number(value)
  return id > 0 && id <= 2147483647 ? id : null
}
