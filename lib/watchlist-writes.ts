import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { watchlists, watchlistItems } from "@/lib/db/schema";
import { MAX_ITEMS, MAX_LISTS, MAX_NAME_LENGTH, MAX_SHOWS } from "@/lib/watchlist-rules";

// Shared by the routes that write watchlists and episode progress.

export const nameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);
export const descriptionSchema = z.string().trim().max(500).nullable();

// Counted before the insert, without a lock: requests sent at the same moment
// can overshoot by a few rows. Fine for an abuse limit, and it keeps every
// normal write free of locking.
type Connection = Pick<typeof db, "$count">;

export async function hasRoomForList(userId: string, connection: Connection = db) {
  return (await connection.$count(watchlists, eq(watchlists.userId, userId))) < MAX_LISTS;
}

export async function hasRoomForItem(watchlistId: string) {
  return (await db.$count(watchlistItems, eq(watchlistItems.watchlistId, watchlistId))) < MAX_ITEMS;
}

/** The message is written for the user: the client shows it as is. */
function limitReached(message: string) {
  return NextResponse.json({ error: "limit_reached", message }, { status: 409 });
}

export const tooManyLists = () =>
  limitReached(`You can have up to ${MAX_LISTS} watchlists. Delete one to make room.`);

export const tooManyItems = () =>
  limitReached(`A watchlist holds up to ${MAX_ITEMS} titles. Remove some or start a new one.`);

export const tooManyShows = () =>
  limitReached(`You can track up to ${MAX_SHOWS} shows. Reset the progress of one to make room.`);
