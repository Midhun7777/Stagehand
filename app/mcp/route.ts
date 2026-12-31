import { handleBatch } from "@/lib/mcp";
import { configuredOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function baseUrl(req: Request) {
  const configured = configuredOrigin();
  if (configured) return configured;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
  const proto = req.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export function GET() {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "Method not allowed. POST JSON-RPC messages to this URL." },
    },
    { status: 405, headers: { ...cors, Allow: "POST" } }
  );
}

export function DELETE() {
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed." } },
    { status: 405, headers: { ...cors, Allow: "POST" } }
  );
}

let eventId = 0;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: cors }
    );
  }

  const result = await handleBatch(body, baseUrl(req));
  if (result.empty) return new Response(null, { status: 202, headers: cors });

  const accept = req.headers.get("accept") || "";
  if (accept.includes("text/event-stream")) {
    const events = result.responses
      .map((response) => {
        eventId += 1;
        return `id: ${eventId}\nevent: message\ndata: ${JSON.stringify(response)}\n\n`;
      })
      .join("");
    return new Response(events, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  }

  const payload = result.single ? result.responses[0] : result.responses;
  return Response.json(payload, { headers: cors });
}
