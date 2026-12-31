import { notFound } from "next/navigation";
import { Board } from "@/components/Board";
import { requestOrigin } from "@/lib/origin";
import { StoreError, getShow } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function ShowPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let show;
  try {
    show = getShow(slug);
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) notFound();
    throw error;
  }
  const origin = await requestOrigin();
  return <Board initial={show} mcpUrl={`${origin}/mcp`} />;
}
