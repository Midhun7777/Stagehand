import { DEMO_SLUG } from "./demo";
import {
  StoreError,
  addCues,
  createShow,
  deleteCue,
  deleteShow,
  getShow,
  listShows,
  updateCue,
  updateShow,
} from "./store";
import type { Cue, CueInput, Status } from "./types";

type RpcId = string | number | null;

export type RpcMessage = {
  jsonrpc?: string;
  id?: RpcId;
  method?: string;
  params?: Record<string, unknown> | unknown;
};

type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const cueProps = {
  time: { type: "string", description: "Start time, 24-hour HH:MM (16:30) or 12-hour (4:30 PM)." },
  title: { type: "string", description: "What happens, in a few words." },
  owner: { type: "string", description: "Who is responsible. Example: Caterer, DJ, Planner." },
  notes: { type: "string", description: "A short note the crew should see. Optional." },
  duration_minutes: { type: "integer", description: "How long it runs, in minutes. Optional." },
  status: {
    type: "string",
    enum: ["upcoming", "live", "hold", "done"],
    description: "upcoming, live, hold, or done. Defaults to upcoming.",
  },
};

const TOOLS: ToolDef[] = [
  {
    name: "list_shows",
    description: "List every live call sheet on Stagehand, with the crew link for each show.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "create_show",
    description:
      "Open a new live call sheet. Use this when the person names a new event. Returns the crew link.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Event name, such as Meera & Arun." },
        venue: { type: "string", description: "Where it happens." },
        event_date: { type: "string", description: "Calendar date as YYYY-MM-DD." },
        slug: { type: "string", description: "Optional short link name. A slug is made from the title if omitted." },
      },
      required: ["title", "venue", "event_date"],
      additionalProperties: false,
    },
  },
  {
    name: "update_show",
    description: "Change the title, venue, or date of an existing show. Does not change cues.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug, for example lotus-wedding." },
        title: { type: "string" },
        venue: { type: "string" },
        event_date: { type: "string", description: "YYYY-MM-DD." },
      },
      required: ["show"],
      additionalProperties: false,
    },
  },
  {
    name: "delete_show",
    description:
      "Delete a whole show and all of its cues. Use only when the person clearly asks to remove a show. The built-in demo show cannot be deleted.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug, for example party." },
      },
      required: ["show"],
      additionalProperties: false,
    },
  },
  {
    name: "list_cues",
    description: "Read the cues on one show, in time order, including cue_id values needed for edits.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug, for example lotus-wedding." },
      },
      required: ["show"],
      additionalProperties: false,
    },
  },
  {
    name: "add_cue",
    description:
      "Add one cue to a live call sheet. The crew sees it on the Stagehand link immediately. Prefer add_cues when the person gives several cues.",
    inputSchema: {
      type: "object",
      properties: { show: { type: "string", description: "Show slug." }, ...cueProps },
      required: ["show", "time", "title"],
      additionalProperties: false,
    },
  },
  {
    name: "add_cues",
    description:
      "Add several cues to one show in a single call. Use this when the person describes a run of show.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug." },
        cues: {
          type: "array",
          maxItems: 30,
          items: {
            type: "object",
            properties: cueProps,
            required: ["time", "title"],
            additionalProperties: false,
          },
        },
      },
      required: ["show", "cues"],
      additionalProperties: false,
    },
  },
  {
    name: "update_cue",
    description:
      "Change a cue that is already on the sheet: time, title, owner, notes, duration, or status. Identify it by cue_id from list_cues, or by exact title if only one cue uses that title.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug." },
        cue_id: { type: "string", description: "Id from list_cues, such as cue_baraat." },
        match_title: { type: "string", description: "Exact current title, used only when cue_id is omitted." },
        ...cueProps,
      },
      required: ["show"],
      additionalProperties: false,
    },
  },
  {
    name: "delete_cue",
    description: "Remove one cue from a show.",
    inputSchema: {
      type: "object",
      properties: {
        show: { type: "string", description: "Show slug." },
        cue_id: { type: "string" },
      },
      required: ["show", "cue_id"],
      additionalProperties: false,
    },
  },
];

const INSTRUCTIONS = `Stagehand is a live call sheet for events. You write and update cues by calling tools. You do not invent a separate document: the crew link is the product.

The review show slug is lotus-wedding. Call list_shows if you are unsure which show the person means.
Use delete_show only when the person asks to remove a whole show. Never delete the built-in demo show.
When the person gives several cues, call add_cues once.
After any write, tell the person the crew link that the tool returned.
Times are local to the event. Do not convert time zones.`;

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

function crewLine(baseUrl: string, slug: string) {
  const root = baseUrl.replace(/\/$/, "");
  return `${root}/s/${slug}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function cueFromArgs(args: Record<string, unknown>): CueInput {
  return {
    time: String(args.time ?? ""),
    title: String(args.title ?? ""),
    owner: str(args.owner),
    notes: str(args.notes),
    durationMin: args.duration_minutes as number | null | undefined,
    status: str(args.status) as Status | undefined,
  };
}

function describeCue(cue: Cue): string {
  const minutes = cue.durationMin == null ? "" : `, ${cue.durationMin} min`;
  const notes = cue.notes ? ` — ${cue.notes}` : "";
  return `${cue.time}  ${cue.title}  [${cue.id}]  owner ${cue.owner}${minutes}  ${cue.status}${notes}`;
}

async function callTool(name: string, rawArgs: unknown, baseUrl: string) {
  const args = asRecord(rawArgs);
  try {
    switch (name) {
      case "list_shows": {
        const shows = listShows();
        if (shows.length === 0) return textResult("No shows yet. Create one with create_show.");
        const lines = shows.map((show) => {
          const tag = show.slug === DEMO_SLUG ? " [built-in demo]" : "";
          return `${show.slug}: ${show.title} at ${show.venue} on ${show.eventDate}${tag} (${show.cues.length} cues) ${crewLine(baseUrl, show.slug)}`;
        });
        return textResult(lines.join("\n"));
      }
      case "create_show": {
        const show = await createShow({
          title: String(args.title ?? ""),
          venue: String(args.venue ?? ""),
          eventDate: String(args.event_date ?? ""),
          slug: str(args.slug),
        });
        return textResult(
          `Created ${show.title}. Slug: ${show.slug}. Crew link: ${crewLine(baseUrl, show.slug)}`
        );
      }
      case "update_show": {
        const show = await updateShow(String(args.show ?? ""), {
          title: str(args.title),
          venue: str(args.venue),
          eventDate: str(args.event_date),
        });
        return textResult(
          `Updated ${show.slug}: ${show.title}, ${show.venue}, ${show.eventDate}. Crew link: ${crewLine(baseUrl, show.slug)}`
        );
      }
      case "delete_show": {
        const show = await deleteShow(String(args.show ?? ""));
        return textResult(`Deleted ${show.slug}: ${show.title} (${show.cues.length} cues).`);
      }
      case "list_cues": {
        const show = getShow(String(args.show ?? ""));
        const header = `${show.title} — ${show.venue} — ${show.eventDate}\nCrew link: ${crewLine(baseUrl, show.slug)}`;
        if (show.cues.length === 0) return textResult(`${header}\nNo cues yet.`);
        return textResult(`${header}\n${show.cues.map(describeCue).join("\n")}`);
      }
      case "add_cue": {
        const [cue] = await addCues(String(args.show ?? ""), [cueFromArgs(args)]);
        const show = getShow(String(args.show ?? ""));
        return textResult(
          `Added to ${show.slug}: ${describeCue(cue)}\nCrew link: ${crewLine(baseUrl, show.slug)}`
        );
      }
      case "add_cues": {
        const items = Array.isArray(args.cues) ? args.cues.map((item) => cueFromArgs(asRecord(item))) : [];
        const created = await addCues(String(args.show ?? ""), items);
        const show = getShow(String(args.show ?? ""));
        return textResult(
          `Added ${created.length} cues to ${show.slug}.\n${created.map(describeCue).join("\n")}\nCrew link: ${crewLine(baseUrl, show.slug)}`
        );
      }
      case "update_cue": {
        const cueId = str(args.cue_id);
        const matchTitle = str(args.match_title);
        let nextTitle = str(args.title);
        let lookup = matchTitle;
        if (!cueId && !lookup) {
          lookup = nextTitle;
          nextTitle = undefined;
        }
        const partial: Partial<CueInput> = {};
        if (args.time != null) partial.time = String(args.time);
        if (nextTitle != null) partial.title = nextTitle;
        if (args.owner != null) partial.owner = String(args.owner);
        if (args.notes != null) partial.notes = String(args.notes);
        if ("duration_minutes" in args) partial.durationMin = args.duration_minutes as number | null;
        if (args.status != null) partial.status = str(args.status) as Status;
        const cue = await updateCue(String(args.show ?? ""), { cueId, title: lookup }, partial);
        const show = getShow(String(args.show ?? ""));
        return textResult(`Updated ${describeCue(cue)}\nCrew link: ${crewLine(baseUrl, show.slug)}`);
      }
      case "delete_cue": {
        const cue = await deleteCue(String(args.show ?? ""), String(args.cue_id ?? ""));
        const show = getShow(String(args.show ?? ""));
        return textResult(`Removed ${cue.time} ${cue.title} (${cue.id}) from ${show.slug}.`);
      }
      default:
        return textResult(`Unknown tool: ${name}`, true);
    }
  } catch (error) {
    const message = error instanceof StoreError ? error.message : "Stagehand could not complete that.";
    return textResult(message, true);
  }
}

function ok(id: RpcId, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function fail(id: RpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function handleMessage(message: RpcMessage, baseUrl: string) {
  const id = message.id ?? null;
  const hasId = Object.prototype.hasOwnProperty.call(message, "id");
  if (!message.method) {
    return hasId ? fail(id, -32600, "Invalid Request") : null;
  }
  if (!hasId || message.method.startsWith("notifications/")) return null;

  switch (message.method) {
    case "initialize": {
      const params = asRecord(message.params);
      const requested = str(params.protocolVersion);
      const protocolVersion = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : "2025-03-26";
      return ok(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "Stagehand", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
    case "logging/setLevel":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "tools/call": {
      const params = asRecord(message.params);
      const name = str(params.name);
      if (!name) return fail(id, -32602, "Tool name is required");
      return ok(id, await callTool(name, params.arguments, baseUrl));
    }
    case "resources/list":
      return ok(id, { resources: [] });
    case "resources/templates/list":
      return ok(id, { resourceTemplates: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      return fail(id, -32601, `Method not found: ${message.method}`);
  }
}

export async function handleBatch(body: unknown, baseUrl: string) {
  const messages = Array.isArray(body) ? body : [body];
  if (messages.length === 0) return { empty: true as const, responses: [] };
  const responses = [];
  for (const message of messages) {
    if (!message || typeof message !== "object") {
      responses.push(fail(null, -32600, "Invalid Request"));
      continue;
    }
    const response = await handleMessage(message as RpcMessage, baseUrl);
    if (response) responses.push(response);
  }
  return { empty: responses.length === 0, responses, single: !Array.isArray(body) };
}
