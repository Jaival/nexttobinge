import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { watchlists } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { descriptionSchema, hasRoomForList, nameSchema, tooManyLists } from "@/lib/watchlist-writes";

const createSchema = z.object({ name: nameSchema, description: descriptionSchema.optional() });

export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rows = await db
    .select()
    .from(watchlists)
    .where(eq(watchlists.userId, userId))
    .orderBy(desc(watchlists.createdAt));

  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  if (!(await hasRoomForList(userId))) return tooManyLists();

  const [created] = await db
    .insert(watchlists)
    .values({ userId, ...parsed.data })
    .returning();

  return NextResponse.json(created, { status: 201 });
}
