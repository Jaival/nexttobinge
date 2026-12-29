import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { watchlistItems, watchlists } from "@/lib/db/schema";
import { MAX_ITEMS, MAX_LISTS } from "@/lib/watchlist-rules";
import { GUEST_LIMIT } from "@/lib/guest-watchlist-rules";
import { ctx, db, request, reset, signIn } from "./app-harness";

// Dynamic imports, so they load after the harness's mocks are set up.
const listsRoute = await import("@/app/api/watchlists/route");
const itemsRoute = await import("@/app/api/watchlists/[id]/items/route");
const copyRoute = await import("@/app/api/watchlists/[id]/copy/route");
const importRoute = await import("@/app/api/watchlists/import/route");

const ME = "user_me";
const DUNE = { mediaType: "movie", mediaId: "438631", title: "Dune" };

const create = (body: unknown) => listsRoute.POST(request("POST", body));
const addItem = (listId: string, body: unknown) => itemsRoute.POST(request("POST", body), ctx({ id: listId }));
const importItems = (items: unknown[]) => importRoute.POST(request("POST", { items }));
const guestItems = (count: number, firstId = 1) =>
  Array.from({ length: count }, (_, i) => ({ id: firstId + i, type: "movie", title: `Movie ${firstId + i}` }));

async function fillLists(count: number, userId = ME) {
  return db
    .insert(watchlists)
    .values(Array.from({ length: count }, (_, i) => ({ userId, name: `List ${i}` })))
    .returning();
}

async function fillItems(watchlistId: string, count: number) {
  await db.insert(watchlistItems).values(
    Array.from({ length: count }, (_, i) => ({
      watchlistId,
      mediaType: "tv" as const,
      mediaId: String(i + 1),
      title: `Show ${i}`,
    }))
  );
}

beforeEach(async () => {
  await reset();
  signIn(ME);
});

test("signed out, creating and importing answer 401", async () => {
  signIn(null);
  const responses = await Promise.all([create({ name: "x" }), importItems(guestItems(1))]);
  expect(responses.map((r) => r.status)).toEqual([401, 401]);
  expect(await db.$count(watchlists)).toBe(0);
});

describe("creating a list", () => {
  test("trims the name and belongs to the caller, whatever the body says", async () => {
    const res = await create({ name: "  Sci-fi  ", userId: "user_else", isPublic: true });
    expect(res.status).toBe(201);
    const [row] = await db.select().from(watchlists);
    expect(row).toMatchObject({ name: "Sci-fi", userId: ME, isPublic: false, description: null });
  });

  test("rejects malformed JSON and bad fields with 400", async () => {
    const malformed = new Request("http://test.local/api", { method: "POST", body: "{" });
    const responses = await Promise.all([
      listsRoute.POST(malformed),
      create({}),
      create({ name: "   " }),
      create({ name: 5 }),
      create({ name: "x".repeat(101) }),
      create({ name: "x", description: "x".repeat(501) }),
      create({ name: "x", description: { a: 1 } }),
    ]);
    expect(responses.map((r) => r.status)).toEqual([400, 400, 400, 400, 400, 400, 400]);
    expect(await db.$count(watchlists)).toBe(0);
  });
});

describe("limits", () => {
  test("no more lists past the maximum, by any route", async () => {
    const [source] = await fillLists(MAX_LISTS);
    const responses = await Promise.all([
      create({ name: "One more" }),
      copyRoute.POST(request("POST"), ctx({ id: source.id })),
      importItems(guestItems(1)),
    ]);
    expect(responses.map((r) => r.status)).toEqual([409, 409, 409]);
    expect(await responses[0].json()).toMatchObject({ error: "limit_reached", message: expect.any(String) });
    expect(await db.$count(watchlists)).toBe(MAX_LISTS);
  });

  test("other people's lists don't count", async () => {
    await fillLists(MAX_LISTS, "user_else");
    expect((await create({ name: "Mine" })).status).toBe(201);
  });

  test("the last free slot in a list can be used, the next one can't", async () => {
    const [list] = await fillLists(1);
    await fillItems(list.id, MAX_ITEMS - 1);
    expect((await addItem(list.id, DUNE)).status).toBe(201);
    const res = await addItem(list.id, { ...DUNE, mediaId: "2" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("limit_reached");
  });

  test("an import that doesn't fit saves nothing", async () => {
    const [list] = await db.insert(watchlists).values({ userId: ME, name: "My watchlist" }).returning();
    await fillItems(list.id, MAX_ITEMS - 1);
    expect((await importItems(guestItems(2))).status).toBe(409);
    expect(await db.$count(watchlistItems)).toBe(MAX_ITEMS - 1);
  });
});

test("adding one title twice at the same moment gives one 201 and one 409", async () => {
  const [list] = await fillLists(1);
  const responses = await Promise.all([addItem(list.id, DUNE), addItem(list.id, DUNE)]);
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  const conflict = responses.find((r) => r.status === 409);
  expect(await conflict?.json()).toEqual({ error: "already_exists" });
  expect(await db.$count(watchlistItems)).toBe(1);
});

describe("importing a guest list", () => {
  test("a retry, and a second tab, add nothing twice", async () => {
    const items = guestItems(3);
    const responses = await Promise.all([importItems(items), importItems(items)]);
    const counts = await Promise.all(responses.map(async (r) => (await r.json()).imported));
    expect(counts.sort()).toEqual([0, 3]);
    expect((await (await importItems(items)).json()).imported).toBe(0);

    const lists = await db.select().from(watchlists).where(eq(watchlists.userId, ME));
    expect(lists.map((l) => l.name)).toEqual(["My watchlist"]);
    expect(await db.$count(watchlistItems)).toBe(3);
  });

  test("rejects an empty list, one over the guest limit, and unknown poster hosts", async () => {
    const responses = await Promise.all([
      importItems([]),
      importItems(guestItems(GUEST_LIMIT + 1)),
      importItems([{ ...guestItems(1)[0], posterUrl: "http://169.254.169.254/latest" }]),
    ]);
    expect(responses.map((r) => r.status)).toEqual([400, 400, 400]);
  });
});
