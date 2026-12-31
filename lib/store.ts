import fs from "fs";
import path from "path";
import crypto from "crypto";
import { DEMO_CUES, DEMO_DETAILS, DEMO_SLUG } from "./demo";
import { STATUSES, type Cue, type CueInput, type Db, type Show, type Status } from "./types";

export const MAX_SHOWS = 500;
export const MAX_CUES_PER_SHOW = 200;

export class StoreError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const dataDir = process.env.STAGEHAND_DATA_DIR || path.join(process.cwd(), "data");
const file = path.join(dataDir, "db.json");

let queue: Promise<unknown> = Promise.resolve();

function locked<T>(fn: () => T): Promise<T> {
  const run = queue.then(() => fn());
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function ensureFile() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(file)) {
    const empty: Db = { shows: [] };
    fs.writeFileSync(file, JSON.stringify(empty, null, 2));
  }
}

function read(): Db {
  ensureFile();
  const raw = fs.readFileSync(file, "utf8");
  let parsed: Db;
  try {
    parsed = JSON.parse(raw) as Db;
  } catch {
    throw new StoreError("The call sheet file is unreadable.", 500);
  }
  if (!parsed || !Array.isArray(parsed.shows)) {
    throw new StoreError("The call sheet file is unreadable.", 500);
  }
  return parsed;
}

function write(db: Db) {
  ensureFile();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}

export function normalizeTime(input: string): string | null {
  const value = input.trim().toLowerCase().replace(/\./g, "");
  const match24 = value.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (match24) return `${match24[1].padStart(2, "0")}:${match24[2]}`;

  const match12 = value.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/);
  if (!match12) return null;
  let hour = Number(match12[1]);
  const minute = match12[2] ?? "00";
  const suffix = match12[3];
  if (hour < 1 || hour > 12) return null;
  if (suffix === "am") hour = hour === 12 ? 0 : hour;
  else hour = hour === 12 ? 12 : hour + 12;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function cleanText(input: unknown, label: string, max: number, required = false): string {
  if (input == null) {
    if (required) throw new StoreError(`${label} is required.`);
    return "";
  }
  if (typeof input !== "string") throw new StoreError(`${label} must be text.`);
  const value = input.trim().replace(/\s+/g, " ");
  if (!value && required) throw new StoreError(`${label} is required.`);
  if (value.length > max) throw new StoreError(`${label} must be ${max} characters or fewer.`);
  return value;
}

function cleanNotes(input: unknown): string {
  if (input == null || input === "") return "";
  if (typeof input !== "string") throw new StoreError("Notes must be text.");
  const value = input.trim();
  if (value.length > 1000) throw new StoreError("Notes must be 1000 characters or fewer.");
  return value;
}

function cleanDate(input: unknown): string {
  const value = cleanText(input, "Date", 10, true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new StoreError("Date must be YYYY-MM-DD.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new StoreError("Date must be a real calendar day.");
  }
  return value;
}

function cleanStatus(input: unknown, fallback: Status = "upcoming"): Status {
  if (input == null || input === "") return fallback;
  if (typeof input !== "string") throw new StoreError("Status must be upcoming, live, hold, or done.");
  const value = input.trim().toLowerCase();
  if (!STATUSES.includes(value as Status)) {
    throw new StoreError("Status must be upcoming, live, hold, or done.");
  }
  return value as Status;
}

function cleanDuration(input: unknown): number | null {
  if (input == null || input === "") return null;
  const value = typeof input === "number" ? input : Number(input);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 720) {
    throw new StoreError("Duration must be a whole number of minutes from 1 to 720.");
  }
  return value;
}

function sortShow(show: Show): Show {
  return {
    ...show,
    cues: [...show.cues].sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title)),
  };
}

function requireShow(db: Db, slug: string): Show {
  const clean = slugify(slug);
  const show = db.shows.find((item) => item.slug === clean || item.slug === slug);
  if (!show) throw new StoreError(`No show named "${slug}". Use list_shows to see slugs.`, 404);
  return show;
}

export function listShows(): Show[] {
  return read()
    .shows.map(sortShow)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title));
}

export function getShow(slug: string): Show {
  return sortShow(requireShow(read(), slug));
}

export function createShow(input: { title: string; venue: string; eventDate: string; slug?: string }): Promise<Show> {
  return locked(() => {
    const db = read();
    if (db.shows.length >= MAX_SHOWS) {
      throw new StoreError(`This server is holding ${MAX_SHOWS} shows. Remove one before adding another.`);
    }
    const title = cleanText(input.title, "Title", 80, true);
    const venue = cleanText(input.venue, "Venue", 120, true);
    const eventDate = cleanDate(input.eventDate);
    let slug = slugify(input.slug?.trim() || title);
    if (!slug) throw new StoreError("Give the show a title that can become a link.");
    const base = slug;
    let n = 2;
    while (db.shows.some((show) => show.slug === slug)) {
      slug = `${base.slice(0, 44)}-${n}`;
      n += 1;
    }
    const show: Show = {
      slug,
      title,
      venue,
      eventDate,
      createdAt: new Date().toISOString(),
      cues: [],
    };
    db.shows.push(show);
    write(db);
    return show;
  });
}

export function resetDemoShow(): Promise<Show> {
  return locked(() => {
    const db = read();
    const now = new Date().toISOString();
    const index = db.shows.findIndex((show) => show.slug === DEMO_SLUG);
    if (index < 0 && db.shows.length >= MAX_SHOWS) {
      throw new StoreError(`This server is holding ${MAX_SHOWS} shows. Remove one before adding another.`);
    }
    const seed: Show = {
      ...DEMO_DETAILS,
      createdAt: index >= 0 ? db.shows[index].createdAt || now : now,
      cues: DEMO_CUES.map((cue) => ({ ...cue, updatedAt: now })),
    };
    if (index >= 0) db.shows[index] = seed;
    else db.shows.push(seed);
    write(db);
    return sortShow(seed);
  });
}

export function updateShow(
  slug: string,
  patch: { title?: string; venue?: string; eventDate?: string }
): Promise<Show> {
  return locked(() => {
    const db = read();
    const show = requireShow(db, slug);
    if (patch.title != null) show.title = cleanText(patch.title, "Title", 80, true);
    if (patch.venue != null) show.venue = cleanText(patch.venue, "Venue", 120, true);
    if (patch.eventDate != null) show.eventDate = cleanDate(patch.eventDate);
    write(db);
    return sortShow(show);
  });
}

export function deleteShow(slug: string): Promise<Show> {
  return locked(() => {
    const db = read();
    const show = requireShow(db, slug);
    if (show.slug === DEMO_SLUG) {
      throw new StoreError("The built-in demo show cannot be deleted. Reset the demo instead.");
    }
    db.shows = db.shows.filter((item) => item.slug !== show.slug);
    write(db);
    return sortShow(show);
  });
}

function buildCue(input: CueInput): Cue {
  const time = normalizeTime(String(input.time ?? ""));
  if (!time) throw new StoreError("Time must look like 16:30 or 4:30 PM.");
  const title = cleanText(input.title, "Cue title", 140, true);
  const owner = cleanText(input.owner ?? "", "Owner", 80) || "Unassigned";
  return {
    id: `cue_${crypto.randomBytes(4).toString("hex")}`,
    time,
    title,
    owner,
    notes: cleanNotes(input.notes),
    durationMin: cleanDuration(input.durationMin),
    status: cleanStatus(input.status),
    updatedAt: new Date().toISOString(),
  };
}

export function addCues(slug: string, inputs: CueInput[]): Promise<Cue[]> {
  return locked(() => {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new StoreError("Add at least one cue.");
    }
    if (inputs.length > 30) throw new StoreError("Add at most 30 cues at a time.");
    const db = read();
    const show = requireShow(db, slug);
    if (show.cues.length + inputs.length > MAX_CUES_PER_SHOW) {
      throw new StoreError(`A show can hold ${MAX_CUES_PER_SHOW} cues.`);
    }
    const created = inputs.map((input) => buildCue(input));
    show.cues.push(...created);
    write(db);
    return created;
  });
}

function findCue(show: Show, cueId?: string, title?: string): Cue {
  if (cueId) {
    const cue = show.cues.find((item) => item.id === cueId.trim());
    if (!cue) throw new StoreError(`No cue with id ${cueId}. Use list_cues.`, 404);
    return cue;
  }
  const wanted = title?.trim().toLowerCase();
  if (!wanted) throw new StoreError("Pass cue_id or the cue title.");
  const matches = show.cues.filter((item) => item.title.toLowerCase() === wanted);
  if (matches.length === 0) throw new StoreError(`No cue titled "${title}".`, 404);
  if (matches.length > 1) throw new StoreError(`More than one cue is titled "${title}". Pass cue_id.`);
  return matches[0];
}

export function updateCue(
  slug: string,
  identity: { cueId?: string; title?: string },
  patch: Partial<CueInput>
): Promise<Cue> {
  return locked(() => {
    const db = read();
    const show = requireShow(db, slug);
    const cue = findCue(show, identity.cueId, identity.title);
    if (patch.time != null) {
      const time = normalizeTime(String(patch.time));
      if (!time) throw new StoreError("Time must look like 16:30 or 4:30 PM.");
      cue.time = time;
    }
    if (patch.title != null) cue.title = cleanText(patch.title, "Cue title", 140, true);
    if (patch.owner != null) cue.owner = cleanText(patch.owner, "Owner", 80) || "Unassigned";
    if (patch.notes != null) cue.notes = cleanNotes(patch.notes);
    if (patch.durationMin !== undefined) cue.durationMin = cleanDuration(patch.durationMin);
    if (patch.status != null) cue.status = cleanStatus(patch.status, cue.status);
    cue.updatedAt = new Date().toISOString();
    write(db);
    return cue;
  });
}

export function deleteCue(slug: string, cueId: string): Promise<Cue> {
  return locked(() => {
    const db = read();
    const show = requireShow(db, slug);
    const index = show.cues.findIndex((item) => item.id === cueId);
    if (index < 0) throw new StoreError(`No cue with id ${cueId}.`, 404);
    const [removed] = show.cues.splice(index, 1);
    write(db);
    return removed;
  });
}
