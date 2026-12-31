import { NextResponse } from "next/server";
import { deleteShow, getShow, updateShow } from "@/lib/store";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { slug } = await ctx.params;
    return NextResponse.json(getShow(slug));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { slug } = await ctx.params;
    const body = (await req.json()) as { title?: string; venue?: string; eventDate?: string };
    const show = await updateShow(slug, body);
    return NextResponse.json(show);
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { slug } = await ctx.params;
    const show = await deleteShow(slug);
    return NextResponse.json({ deleted: show.slug });
  } catch (error) {
    return jsonError(error);
  }
}
