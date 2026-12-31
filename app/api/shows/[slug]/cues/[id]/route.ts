import { NextResponse } from "next/server";
import { deleteCue, getShow, updateCue } from "@/lib/store";
import { jsonError } from "@/lib/http";
import type { Status } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string; id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { slug, id } = await ctx.params;
    const body = (await req.json()) as {
      time?: string;
      title?: string;
      owner?: string;
      notes?: string;
      durationMin?: number | null;
      status?: Status;
    };
    await updateCue(slug, { cueId: id }, body);
    return NextResponse.json(getShow(slug));
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { slug, id } = await ctx.params;
    await deleteCue(slug, id);
    return NextResponse.json(getShow(slug));
  } catch (error) {
    return jsonError(error);
  }
}
