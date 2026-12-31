import { NextResponse } from "next/server";
import { addCues, getShow } from "@/lib/store";
import { jsonError } from "@/lib/http";
import type { Status } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { slug } = await ctx.params;
    const body = (await req.json()) as {
      time?: string;
      title?: string;
      owner?: string;
      notes?: string;
      durationMin?: number | null;
      status?: Status;
    };
    await addCues(slug, [
      {
        time: body.time ?? "",
        title: body.title ?? "",
        owner: body.owner,
        notes: body.notes,
        durationMin: body.durationMin,
        status: body.status,
      },
    ]);
    return NextResponse.json(getShow(slug), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
