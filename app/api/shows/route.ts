import { NextResponse } from "next/server";
import { createShow, listShows } from "@/lib/store";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ shows: listShows() });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { title?: string; venue?: string; eventDate?: string; slug?: string };
    const show = await createShow({
      title: body.title ?? "",
      venue: body.venue ?? "",
      eventDate: body.eventDate ?? "",
      slug: body.slug,
    });
    return NextResponse.json(show, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
