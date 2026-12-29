import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { watchlistItems, watchlists } from "@/lib/db/schema";
import { db, env, reset, signIn } from "./app-harness";

// Dynamic import, so it loads after the harness's mocks are set up. TMDB is
// replaced at fetch, not by mocking @/lib/tmdb, so its real client runs too.
const { GET } = await import("@/app/api/recommendations/route");

const movie = (id: number) => ({ id, title: `Movie ${id}`, poster_path: null, release_date: "2021-01-01", vote_average: 8 });

/** TMDB's answer per seed movie: recommended ids, or an error status. */
let tmdb: Record<string, number[] | 503> = {};
const requests: Request[] = [];
let fetchSpy: ReturnType<typeof spyOn>;

beforeEach(async () => {
  await reset();
  tmdb = {};
  requests.length = 0;
  fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: string, init?: RequestInit) => {
    requests.push(new Request(url, init));
    const answer = tmdb[/movie\/(\d+)\/recommendations/.exec(url)?.[1] ?? ""];
    if (!Array.isArray(answer)) return new Response("{}", { status: 503 });
    return Response.json({ results: answer.map(movie) });
  }) as unknown as typeof fetch);
});

afterEach(() => {
  fetchSpy.mockRestore();
  env.TMDB_API_KEY = "test-key";
});

async function save(userId: string, ...ids: number[]) {
  const [list] = await db.insert(watchlists).values({ userId, name: "x" }).returning();
  for (const [i, id] of ids.entries()) {
    await db.insert(watchlistItems).values({
      watchlistId: list.id,
      mediaType: "movie",
      mediaId: String(id),
      title: `Movie ${id}`,
      addedAt: new Date(2026, 0, 1 + i),
    });
  }
}

async function rows() {
  const res = await GET();
  const body = (await res.json()) as { rows: { seed: { id: number }; items: { id: number }[] }[] };
  return body.rows.map((row) => [row.seed.id, row.items.map((item) => item.id)]);
}

test("signed out answers 401", async () => {
  signIn(null);
  expect((await GET()).status).toBe(401);
});

test("uses the caller's newest titles, and skips saved and repeated ones", async () => {
  signIn("user_me");
  await save("user_me", 1, 2);
  await save("user_else", 9);
  tmdb = { 1: [10, 11], 2: [1, 10, 12] };
  expect(await rows()).toEqual([
    [2, [10, 12]],
    [1, [11]],
  ]);
});

test("a failing lookup costs its row, not the response", async () => {
  signIn("user_me");
  await save("user_me", 1, 2);
  tmdb = { 1: [10], 2: 503 };
  expect(await rows()).toEqual([[1, [10]]]);
});

test("the answer is never stored by a shared cache", async () => {
  signIn("user_me");
  expect((await GET()).headers.get("Cache-Control")).toStartWith("private");
});

test("a TMDB read token travels in a header, never in the URL", async () => {
  signIn("user_me");
  await save("user_me", 1);
  tmdb = { 1: [10] };
  env.TMDB_API_KEY = "eyJ.read.token";
  await GET();
  expect(requests[0].headers.get("Authorization")).toBe("Bearer eyJ.read.token");
  expect(requests[0].url).not.toContain("eyJ");
  expect(requests[0].url).not.toContain("api_key");
});
