// End-to-end smoke test. Run `npm run build` first, then `npm run smoke`.
// Starts the production build on a spare port against a throwaway data file,
// then exercises the pages, the MCP endpoint and the JSON API.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");

if (!fs.existsSync(path.join(root, ".next")) || !fs.existsSync(nextBin)) {
  console.error("Run `npm install && npm run build` first.");
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "stagehand-smoke-"));
fs.copyFileSync(path.join(root, "data", "db.json"), path.join(dataDir, "db.json"));
const dbFile = path.join(dataDir, "db.json");

let serverOutput = "";
const child = spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
  cwd: root,
  env: { ...process.env, NODE_ENV: "production", STAGEHAND_DATA_DIR: dataDir, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (chunk) => (serverOutput += chunk));
child.stderr.on("data", (chunk) => (serverOutput += chunk));
let exited = false;
child.on("exit", () => (exited = true));

function stopServer() {
  if (!exited) child.kill();
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // Windows can hold the file for a moment; the temp folder is disposable.
  }
}
process.on("exit", stopServer);

async function waitForServer() {
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) {
    if (exited) break;
    try {
      const res = await fetch(`${base}/api/shows`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`The production server did not start.\n${serverOutput}`);
}

let passed = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
}

function parseSse(text) {
  const events = text
    .split("\n\n")
    .map((block) =>
      block
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice(6))
        .join("\n")
    )
    .filter(Boolean)
    .map((data) => JSON.parse(data));
  assert.ok(events.length > 0, `expected SSE events, got: ${text.slice(0, 200)}`);
  return events.length === 1 ? events[0] : events;
}

async function rpc(body, accept = "application/json, text/event-stream", rawBody) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: accept },
    body: rawBody ?? JSON.stringify(body),
  });
  const text = await res.text();
  const contentType = res.headers.get("content-type") || "";
  let json = null;
  if (text) json = contentType.includes("text/event-stream") ? parseSse(text) : JSON.parse(text);
  return { res, text, json, contentType };
}

async function callTool(name, args) {
  const { json } = await rpc({ jsonrpc: "2.0", id: 100, method: "tools/call", params: { name, arguments: args } });
  return { text: json?.result?.content?.[0]?.text ?? "", isError: json?.result?.isError === true, raw: json };
}

function readDb() {
  return JSON.parse(fs.readFileSync(dbFile, "utf8"));
}

try {
  await waitForServer();
  console.log(`Server ready on ${base}\n`);

  await check("homepage renders with demo, prompt and connect steps", async () => {
    const res = await fetch(`${base}/`);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes("The crew still has the day"), "headline missing");
    assert.ok(html.includes("/s/lotus-wedding"), "demo link missing");
    assert.ok(html.includes("Add these cues to the Stagehand show lotus-wedding"), "prompt missing");
    assert.ok(/https?:\/\/[^"<]+\/mcp/.test(html), "MCP URL missing");
    assert.ok(html.includes("Sample demo sheet"), "demo should be labelled as a sample");
    assert.ok(html.includes("Not a real booking"), "demo sample note missing");
  });

  await check("demo show page renders the two starting cues and Reset demo", async () => {
    const res = await fetch(`${base}/s/lotus-wedding`);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes("Meera &amp; Arun"), "show title missing");
    assert.ok(html.includes("Baraat arrives"), "cue missing");
    assert.ok(html.includes("Reset demo"), "reset button missing");
    assert.ok(html.includes("Demo sheet"), "demo badge missing");
    assert.ok(html.includes("Not a real booking"), "demo sample note missing");
    assert.ok(!html.includes("Delete show"), "demo show must not offer delete");
  });

  await check("unknown show returns 404", async () => {
    const res = await fetch(`${base}/s/no-such-show`);
    assert.equal(res.status, 404);
  });

  await check("JSON-RPC initialize works as plain JSON", async () => {
    const { res, json } = await rpc(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1.0.0" } },
      },
      "application/json"
    );
    assert.equal(res.status, 200);
    assert.equal(json.result.protocolVersion, "2025-06-18");
    assert.equal(json.result.serverInfo.name, "Stagehand");
    assert.ok(json.result.capabilities.tools);
    assert.match(json.result.instructions, /lotus-wedding/);
  });

  await check("JSON-RPC initialize works over Streamable HTTP SSE", async () => {
    const { res, json, contentType } = await rpc({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1.0.0" } },
    });
    assert.equal(res.status, 200);
    assert.match(contentType, /text\/event-stream/);
    assert.equal(json.result.serverInfo.name, "Stagehand");
  });

  await check("initialized notification returns 202 with no body", async () => {
    const { res, text } = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(res.status, 202);
    assert.equal(text, "");
  });

  await check("tools/list returns all nine tools", async () => {
    const { json } = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const names = json.result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, [
      "add_cue",
      "add_cues",
      "create_show",
      "delete_cue",
      "delete_show",
      "list_cues",
      "list_shows",
      "update_cue",
      "update_show",
    ]);
    for (const tool of json.result.tools) {
      assert.equal(tool.inputSchema.type, "object");
      assert.ok(tool.description.length > 10);
    }
  });

  await check("list_shows names the demo and its crew link", async () => {
    const { text, isError } = await callTool("list_shows", {});
    assert.equal(isError, false);
    assert.match(text, /lotus-wedding: Meera & Arun/);
    assert.match(text, /\[built-in demo\]/);
    assert.match(text, /\/s\/lotus-wedding/);
    assert.match(text, /\(2 cues\)/);
  });

  await check("Claude's add_cues call adds the three demo cues (loose slug)", async () => {
    const { text, isError } = await callTool("add_cues", {
      show: "Lotus-Wedding",
      cues: [
        {
          time: "16:20",
          title: "Buffer before vows",
          owner: "Planner",
          duration_minutes: 10,
          notes: "the couple wants a quiet hold.",
        },
        { time: "18:30", title: "Dinner service", owner: "Caterer", duration_minutes: 90 },
        { time: "20:00", title: "First dance", owner: "DJ", duration_minutes: 15 },
      ],
    });
    assert.equal(isError, false, text);
    assert.match(text, /Added 3 cues to lotus-wedding/);
    assert.match(text, new RegExp(`${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/s/lotus-wedding`));
  });

  await check("the JSON API shows five cues, sorted, with the right fields", async () => {
    const show = await (await fetch(`${base}/api/shows/lotus-wedding`)).json();
    assert.equal(show.cues.length, 5);
    assert.deepEqual(
      show.cues.map((cue) => cue.time),
      ["16:00", "16:20", "17:00", "18:30", "20:00"]
    );
    const dinner = show.cues.find((cue) => cue.title === "Dinner service");
    assert.equal(dinner.owner, "Caterer");
    assert.equal(dinner.durationMin, 90);
    assert.equal(dinner.status, "upcoming");
    const held = show.cues.find((cue) => cue.title === "Buffer before vows");
    assert.equal(held.notes, "the couple wants a quiet hold.");
  });

  await check("add_cues is persisted to the database file", async () => {
    const db = readDb();
    assert.equal(db.shows.find((show) => show.slug === "lotus-wedding").cues.length, 5);
  });

  await check("update_cue finds a cue by exact title and accepts 12-hour time", async () => {
    const { text, isError } = await callTool("update_cue", {
      show: "lotus-wedding",
      match_title: "Dinner service",
      time: "6:45 PM",
    });
    assert.equal(isError, false, text);
    assert.match(text, /Updated 18:45\s+Dinner service/);
  });

  await check("update_cue finds a cue by cue_id and changes status", async () => {
    const { text, isError } = await callTool("update_cue", {
      show: "lotus-wedding",
      cue_id: "cue_baraat",
      status: "done",
      notes: "Band outside, doors open.",
    });
    assert.equal(isError, false, text);
    assert.match(text, /Baraat arrives/);
    assert.match(text, /done — Band outside, doors open\./);
  });

  await check("a person can edit a cue through the REST API", async () => {
    const show = await (await fetch(`${base}/api/shows/lotus-wedding`)).json();
    const dinner = show.cues.find((cue) => cue.title === "Dinner service");
    const res = await fetch(`${base}/api/shows/lotus-wedding/cues/${dinner.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        time: "18:50",
        title: "Dinner service",
        owner: "Caterer",
        notes: "Buffet opens at both ends.",
        durationMin: 90,
        status: "live",
      }),
    });
    assert.equal(res.status, 200);
    const next = await res.json();
    const edited = next.cues.find((cue) => cue.id === dinner.id);
    assert.equal(edited.time, "18:50");
    assert.equal(edited.status, "live");
    assert.equal(edited.notes, "Buffet opens at both ends.");
  });

  await check("a person can add and remove a cue through the REST API", async () => {
    const added = await fetch(`${base}/api/shows/lotus-wedding/cues`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ time: "21:00", title: "Fireworks", owner: "Pyro", status: "upcoming" }),
    });
    assert.equal(added.status, 201);
    const withCue = await added.json();
    const fireworks = withCue.cues.find((cue) => cue.title === "Fireworks");
    assert.ok(fireworks);
    const removed = await fetch(`${base}/api/shows/lotus-wedding/cues/${fireworks.id}`, { method: "DELETE" });
    assert.equal(removed.status, 200);
    const after = await removed.json();
    assert.equal(after.cues.some((cue) => cue.title === "Fireworks"), false);
  });

  await check("MCP can create a second show, add a cue and delete it", async () => {
    const created = await callTool("create_show", {
      title: "Tech Fest 2027",
      venue: "College Ground",
      event_date: "2027-02-20",
      slug: "tech-fest-2027",
    });
    assert.equal(created.isError, false, created.text);
    assert.match(created.text, /Slug: tech-fest-2027/);

    const duplicate = await callTool("create_show", {
      title: "Tech Fest 2027",
      venue: "College Ground",
      event_date: "2027-02-20",
      slug: "tech-fest-2027",
    });
    assert.equal(duplicate.isError, false, duplicate.text);
    assert.match(duplicate.text, /Slug: tech-fest-2027-2/);

    const added = await callTool("add_cue", {
      show: "tech-fest-2027",
      time: "9:00 AM",
      title: "Opening",
      owner: "MC",
      duration_minutes: 15,
    });
    assert.equal(added.isError, false, added.text);
    assert.match(added.text, /09:00\s+Opening/);

    const listed = await callTool("list_cues", { show: "tech-fest-2027" });
    const id = listed.text.match(/\[(cue_[a-f0-9]+)\]/)?.[1];
    assert.ok(id, listed.text);

    const updated = await callTool("update_cue", {
      show: "tech-fest-2027",
      cue_id: id,
      title: "Opening ceremony",
      status: "live",
    });
    assert.equal(updated.isError, false, updated.text);
    assert.match(updated.text, /Opening ceremony/);
    assert.match(updated.text, /live/);

    const removed = await callTool("delete_cue", { show: "tech-fest-2027", cue_id: id });
    assert.equal(removed.isError, false, removed.text);
    const empty = await callTool("list_cues", { show: "tech-fest-2027" });
    assert.match(empty.text, /No cues yet/);
  });

  await check("update_show changes the title and venue", async () => {
    const updated = await callTool("update_show", {
      show: "tech-fest-2027",
      title: "Tech Fest 2027 — Main Day",
      venue: "College Auditorium",
    });
    assert.equal(updated.isError, false, updated.text);
    const res = await fetch(`${base}/api/shows/tech-fest-2027`);
    const show = await res.json();
    assert.equal(show.title, "Tech Fest 2027 — Main Day");
    assert.equal(show.venue, "College Auditorium");
  });

  await check("MCP reports bad input as a tool error, not a crash", async () => {
    const badTime = await callTool("add_cues", {
      show: "lotus-wedding",
      cues: [{ time: "25:99", title: "Never" }],
    });
    assert.equal(badTime.isError, true);
    assert.match(badTime.text, /Time must look like/);

    const missing = await callTool("list_cues", { show: "missing-show" });
    assert.equal(missing.isError, true);
    assert.match(missing.text, /No show named/);

    const unknownTool = await callTool("not_a_tool", {});
    assert.equal(unknownTool.isError, true);
    assert.match(unknownTool.text, /Unknown tool/);
  });

  await check("MCP enforces JSON-RPC and HTTP edge cases", async () => {
    const unknownMethod = await rpc({ jsonrpc: "2.0", id: 4, method: "no/such/method" });
    assert.equal(unknownMethod.json.error.code, -32601);

    const invalidJson = await rpc(null, "application/json", "{not json");
    assert.equal(invalidJson.res.status, 400);
    assert.equal(invalidJson.json.error.code, -32700);

    const get = await fetch(`${base}/mcp`);
    assert.equal(get.status, 405);

    const options = await fetch(`${base}/mcp`, { method: "OPTIONS" });
    assert.equal(options.status, 204);
    assert.equal(options.headers.get("access-control-allow-origin"), "*");
  });

  await check("the REST API rejects bad input with 400", async () => {
    const badDate = await fetch(`${base}/api/shows`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "X", venue: "Y", eventDate: "2027-02-30" }),
    });
    assert.equal(badDate.status, 400);

    const badJson = await fetch(`${base}/api/shows`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    assert.equal(badJson.status, 400);
    assert.match((await badJson.json()).error, /valid JSON/);

    const badCue = await fetch(`${base}/api/shows/lotus-wedding/cues`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ time: "nope", title: "Bad" }),
    });
    assert.equal(badCue.status, 400);
  });

  await check("Reset demo restores the two starting cues", async () => {
    const res = await fetch(`${base}/api/demo/reset`, { method: "POST" });
    assert.equal(res.status, 200);
    const show = await res.json();
    assert.equal(show.slug, "lotus-wedding");
    assert.equal(show.title, "Meera & Arun");
    assert.equal(show.cues.length, 2);
    assert.deepEqual(
      show.cues.map((cue) => cue.title),
      ["Baraat arrives", "Ceremony"]
    );
    assert.ok(show.cues.every((cue) => cue.status === "upcoming"));
    assert.equal(readDb().shows.find((item) => item.slug === "lotus-wedding").cues.length, 2);
  });

  await check("other shows survive the demo reset", async () => {
    const res = await fetch(`${base}/api/shows/tech-fest-2027`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).title, "Tech Fest 2027 — Main Day");
  });

  await check("delete_show refuses the built-in demo and removes a test show", async () => {
    const refused = await callTool("delete_show", { show: "lotus-wedding" });
    assert.equal(refused.isError, true);
    assert.match(refused.text, /built-in demo show cannot be deleted/);

    const removedDuplicate = await callTool("delete_show", { show: "tech-fest-2027-2" });
    assert.equal(removedDuplicate.isError, false, removedDuplicate.text);
    assert.match(removedDuplicate.text, /Deleted tech-fest-2027-2/);
    assert.equal((await fetch(`${base}/api/shows/tech-fest-2027-2`)).status, 404);

    const removed = await callTool("delete_show", { show: "tech-fest-2027" });
    assert.equal(removed.isError, false, removed.text);
    assert.match(removed.text, /Deleted tech-fest-2027/);
    assert.equal((await fetch(`${base}/api/shows/tech-fest-2027`)).status, 404);

    const listed = await callTool("list_shows", {});
    assert.ok(!listed.text.includes("tech-fest-2027"), listed.text);
    assert.ok(listed.text.includes("lotus-wedding"), listed.text);
  });

  await check("REST DELETE removes a show and protects the demo", async () => {
    const madeShow = await fetch(`${base}/api/shows`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Party", venue: "Thiruvananthapuram", eventDate: "2026-12-31" }),
    });
    assert.equal(madeShow.status, 201);
    const party = await madeShow.json();
    assert.equal(party.slug, "party");
    assert.equal((await fetch(`${base}/api/shows/party`)).status, 200);

    const refuse = await fetch(`${base}/api/shows/lotus-wedding`, { method: "DELETE" });
    assert.equal(refuse.status, 400);
    assert.match((await refuse.json()).error, /built-in demo show cannot be deleted/);

    const deleted = await fetch(`${base}/api/shows/party`, { method: "DELETE" });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { deleted: "party" });
    assert.equal((await fetch(`${base}/api/shows/party`)).status, 404);

    const missing = await fetch(`${base}/api/shows/party`, { method: "DELETE" });
    assert.equal(missing.status, 404);
  });

  await check("homepage sidebar shows only the two reset cues", async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    const aside = html.match(/<aside class="mini-sheet">([\s\S]*?)<\/aside>/)?.[1] ?? "";
    assert.ok(aside.includes("Baraat arrives"), "sidebar should include Baraat arrives");
    assert.ok(!aside.includes("Dinner service"), "sidebar should not include Dinner service");
    assert.ok(!aside.includes("First dance"), "sidebar should not include First dance");
  });
} finally {
  stopServer();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
}
