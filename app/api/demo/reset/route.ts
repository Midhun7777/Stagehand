import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { resetDemoShow } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return NextResponse.json(await resetDemoShow());
  } catch (error) {
    return jsonError(error);
  }
}
