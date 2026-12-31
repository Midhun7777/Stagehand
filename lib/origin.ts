import { headers } from "next/headers";

export function configuredOrigin() {
  const configured = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  return configured ? configured.replace(/\/$/, "") : null;
}

export async function requestOrigin() {
  const configured = configuredOrigin();
  if (configured) return configured;
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost:3000";
  const proto = headerList.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
