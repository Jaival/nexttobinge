import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { episodeProgress, users, watchlistItems, watchlists } from "@/lib/db/schema";
import { db, env, reset } from "./app-harness";

// Dynamic import, so it loads after the harness's mocks are set up. Signature
// checking is Clerk's real code: the events below are signed like Clerk's.
const { POST } = await import("@/app/api/webhooks/clerk/route");

function send(event: unknown, secret = env.CLERK_WEBHOOK_SECRET) {
  const id = "msg_test";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const body = JSON.stringify(event);
  const signature = createHmac("sha256", Buffer.from(secret.replace("whsec_", ""), "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return POST(
    new NextRequest("http://test.local/api/webhooks/clerk", {
      method: "POST",
      headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
      body,
    })
  );
}

const user = (id: string, email: string | null, firstName = "Ada") => ({
  id,
  first_name: firstName,
  last_name: null,
  image_url: "https://img.clerk.com/a.png",
  primary_email_address_id: email && "email_1",
  email_addresses: email ? [{ id: "email_1", email_address: email }] : [],
});

const created = (...args: Parameters<typeof user>) => ({ type: "user.created", data: user(...args) });
const updated = (...args: Parameters<typeof user>) => ({ type: "user.updated", data: user(...args) });

beforeEach(reset);

test("an event signed with the wrong secret is rejected", async () => {
  const res = await send(created("user_1", "ada@example.com"), `whsec_${btoa("another secret")}`);
  expect(res.status).toBe(400);
  expect(await db.select().from(users)).toHaveLength(0);
});

describe("user.created", () => {
  test("stores the user", async () => {
    expect((await send(created("user_1", "ada@example.com"))).status).toBe(200);
    const [row] = await db.select().from(users);
    expect(row).toMatchObject({ clerkId: "user_1", email: "ada@example.com", name: "Ada" });
  });

  test("a late retry succeeds and doesn't undo a newer update", async () => {
    await send(created("user_1", "ada@example.com"));
    await send(updated("user_1", "ada@example.com", "Augusta"));
    expect((await send(created("user_1", "ada@example.com"))).status).toBe(200);
    const rows = await db.select().from(users);
    expect(rows.map((r) => r.name)).toEqual(["Augusta"]);
  });

  test("several users can have no email", async () => {
    const responses = [await send(created("user_1", null)), await send(created("user_2", null))];
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect((await db.select().from(users)).map((r) => r.email)).toEqual([null, null]);
  });

  test("an address can be reused before the old account's deletion arrives", async () => {
    await send(created("user_old", "ada@example.com"));
    expect((await send(created("user_new", "ada@example.com"))).status).toBe(200);
  });
});

test("user.deleted removes everything that user owns, and nothing else", async () => {
  for (const id of ["user_1", "user_2"]) {
    await send(created(id, `${id}@example.com`));
    const [list] = await db.insert(watchlists).values({ userId: id, name: "Sci-fi" }).returning();
    await db.insert(watchlistItems).values({ watchlistId: list.id, mediaType: "movie", mediaId: "1", title: "Dune" });
    await db.insert(episodeProgress).values({ userId: id, mediaType: "tv", mediaId: "1", title: "x", season: 1, episode: 1 });
  }

  const res = await send({ type: "user.deleted", data: { id: "user_1", deleted: true } });
  expect(res.status).toBe(200);
  expect((await db.select().from(users)).map((r) => r.clerkId)).toEqual(["user_2"]);
  expect((await db.select().from(watchlists)).map((r) => r.userId)).toEqual(["user_2"]);
  expect((await db.select().from(episodeProgress)).map((r) => r.userId)).toEqual(["user_2"]);
  expect(await db.select().from(watchlistItems)).toHaveLength(1);
});
