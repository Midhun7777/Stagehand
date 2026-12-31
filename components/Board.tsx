"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DEMO_SLUG } from "@/lib/demo";
import { formatShowDate, statusLabel } from "@/lib/format";
import { DEMO_PROMPT } from "@/lib/prompt";
import { STATUSES, type Cue, type Show, type Status } from "@/lib/types";
import { CopyButton } from "./CopyButton";

type Draft = {
  time: string;
  title: string;
  owner: string;
  notes: string;
  durationMin: string;
  status: Status;
};

const emptyDraft: Draft = {
  time: "",
  title: "",
  owner: "",
  notes: "",
  durationMin: "",
  status: "upcoming",
};

function draftFromCue(cue: Cue): Draft {
  return {
    time: cue.time,
    title: cue.title,
    owner: cue.owner,
    notes: cue.notes,
    durationMin: cue.durationMin == null ? "" : String(cue.durationMin),
    status: cue.status,
  };
}

function payload(draft: Draft) {
  return {
    time: draft.time,
    title: draft.title,
    owner: draft.owner,
    notes: draft.notes,
    durationMin: draft.durationMin === "" ? null : Number(draft.durationMin),
    status: draft.status,
  };
}

export function Board({ initial, mcpUrl }: { initial: Show; mcpUrl: string }) {
  const [show, setShow] = useState(initial);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [adding, setAdding] = useState<Draft>(emptyDraft);
  const [header, setHeader] = useState({
    title: initial.title,
    venue: initial.venue,
    eventDate: initial.eventDate,
  });
  const [editingHeader, setEditingHeader] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);
  const [promptOpen, setPromptOpen] = useState(false);
  const seen = useRef(new Map(initial.cues.map((cue) => [cue.id, cue.updatedAt])));
  const busy = useRef(false);
  const editingIdRef = useRef<string | null>(null);
  const editingHeaderRef = useRef(false);
  const bannerTimer = useRef<number | null>(null);
  const isDemo = initial.slug === DEMO_SLUG;

  function flash(message: string, arrived: string[] = []) {
    setBanner(message);
    setFresh(arrived);
    if (bannerTimer.current != null) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => {
      setFresh([]);
      setBanner("");
      bannerTimer.current = null;
    }, 4000);
  }

  useEffect(() => {
    editingIdRef.current = editingId;
  }, [editingId]);

  useEffect(() => {
    editingHeaderRef.current = editingHeader;
  }, [editingHeader]);

  useEffect(() => {
    return () => {
      if (bannerTimer.current != null) window.clearTimeout(bannerTimer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (busy.current || editingIdRef.current || editingHeaderRef.current) return;
      try {
        const response = await fetch(`/api/shows/${initial.slug}`, { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as Show;
        if (cancelled || busy.current || editingIdRef.current || editingHeaderRef.current) return;
        const arrived: string[] = [];
        let changed = false;
        for (const cue of next.cues) {
          const previous = seen.current.get(cue.id);
          if (!previous) arrived.push(cue.id);
          else if (previous !== cue.updatedAt) changed = true;
        }
        seen.current = new Map(next.cues.map((cue) => [cue.id, cue.updatedAt]));
        setShow(next);
        setHeader({ title: next.title, venue: next.venue, eventDate: next.eventDate });
        if (arrived.length || changed) {
          flash(
            arrived.length ? `${arrived.length} cue${arrived.length === 1 ? "" : "s"} just landed` : "A cue was updated",
            arrived
          );
        }
      } catch {
        // Network hiccup: the next poll tries again.
      }
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [initial.slug]);

  async function saveHeader() {
    setError("");
    busy.current = true;
    try {
      const response = await fetch(`/api/shows/${show.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(header),
      });
      const body = (await response.json()) as Show & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not save the show.");
        return;
      }
      setShow(body);
      setEditingHeader(false);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function saveCue(id: string) {
    setError("");
    busy.current = true;
    try {
      const response = await fetch(`/api/shows/${show.slug}/cues/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(draft)),
      });
      const body = (await response.json()) as Show & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not save that cue.");
        return;
      }
      seen.current = new Map(body.cues.map((cue) => [cue.id, cue.updatedAt]));
      setShow(body);
      setEditingId(null);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function removeCue(id: string) {
    if (!window.confirm("Remove this cue from the sheet?")) return;
    setError("");
    busy.current = true;
    try {
      const response = await fetch(`/api/shows/${show.slug}/cues/${id}`, { method: "DELETE" });
      const body = (await response.json()) as Show & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not remove that cue.");
        return;
      }
      seen.current = new Map(body.cues.map((cue) => [cue.id, cue.updatedAt]));
      setShow(body);
      setEditingId(null);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function addCue() {
    setError("");
    busy.current = true;
    try {
      const response = await fetch(`/api/shows/${show.slug}/cues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(adding)),
      });
      const body = (await response.json()) as Show & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not add that cue.");
        return;
      }
      seen.current = new Map(body.cues.map((cue) => [cue.id, cue.updatedAt]));
      setShow(body);
      setAdding(emptyDraft);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function resetDemo() {
    if (!window.confirm("Reset the demo sheet to its two starting cues? Any cues added since will be removed.")) return;
    setError("");
    busy.current = true;
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      const body = (await response.json()) as Show & { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not reset the demo.");
        return;
      }
      seen.current = new Map(body.cues.map((cue) => [cue.id, cue.updatedAt]));
      setShow(body);
      setHeader({ title: body.title, venue: body.venue, eventDate: body.eventDate });
      setEditingId(null);
      setEditingHeader(false);
      setAdding(emptyDraft);
      flash("Demo reset to the two starting cues");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function removeShow() {
    if (!window.confirm(`Delete "${show.title}" and all its cues? This cannot be undone.`)) return;
    setError("");
    busy.current = true;
    try {
      const response = await fetch(`/api/shows/${show.slug}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not delete the show.");
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      busy.current = false;
    }
  }

  const crewLink = typeof window === "undefined" ? `/s/${show.slug}` : `${window.location.origin}/s/${show.slug}`;

  return (
    <main className="wrap sheet-page">
      <header className="sheet-top">
        <Link href="/" className="mark">
          Stagehand
        </Link>
        <p className="eyebrow">Call sheet</p>
      </header>

      <div className="toolbar no-print">
        <button type="button" className="ghost-button" onClick={() => window.print()}>
          Print
        </button>
        <CopyButton value={crewLink} label="Copy crew link" />
        <button type="button" className="ghost-button" onClick={() => setPromptOpen((open) => !open)}>
          {promptOpen ? "Hide the Claude prompt" : "Prompt to paste into Claude"}
        </button>
        {isDemo ? (
          <button
            type="button"
            className="ghost-button"
            onClick={() => void resetDemo()}
            title="Put the demo back to its two starting cues"
          >
            Reset demo
          </button>
        ) : (
          <button
            type="button"
            className="ghost-button danger-text"
            onClick={() => void removeShow()}
            title="Delete this show and all its cues"
          >
            Delete show
          </button>
        )}
        <span className="fine">This page checks for new cues every 2 seconds.</span>
      </div>

      {promptOpen ? (
        <div className="url-row no-print">
          <pre>{DEMO_PROMPT}</pre>
          <CopyButton value={DEMO_PROMPT} label="Copy" />
        </div>
      ) : null}

      <article className="sheet">
        <div className="sheet-head">
          <div>
            {editingHeader ? (
              <div className="field">
                <label htmlFor="title">Event</label>
                <input id="title" value={header.title} onChange={(event) => setHeader({ ...header, title: event.target.value })} />
              </div>
            ) : (
              <h1>{show.title}</h1>
            )}
          </div>
          <div className="live-flag">{isDemo ? "Demo sheet" : "Live"}</div>
        </div>

        {editingHeader ? (
          <div className="editor-grid no-print">
            <div className="field" style={{ gridColumn: "1 / span 3" }}>
              <label htmlFor="venue">Venue</label>
              <input id="venue" value={header.venue} onChange={(event) => setHeader({ ...header, venue: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="date">Date</label>
              <input id="date" type="date" value={header.eventDate} onChange={(event) => setHeader({ ...header, eventDate: event.target.value })} />
            </div>
          </div>
        ) : (
          <dl className="facts">
            <dt>Venue</dt>
            <dd>{show.venue}</dd>
            <dt>Date</dt>
            <dd>{formatShowDate(show.eventDate)}</dd>
            <dt>Crew link</dt>
            <dd>{`/s/${show.slug}`}</dd>
            {isDemo ? (
              <>
                <dt>Note</dt>
                <dd>Sample sheet for the review. Not a real booking.</dd>
              </>
            ) : null}
          </dl>
        )}

        <div className="editor-actions no-print">
          {editingHeader ? (
            <>
              <button type="button" className="solid-button" onClick={saveHeader}>
                Save show
              </button>
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setHeader({ title: show.title, venue: show.venue, eventDate: show.eventDate });
                  setEditingHeader(false);
                }}
              >
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="ghost-button" onClick={() => setEditingHeader(true)}>
              Edit title, venue, date
            </button>
          )}
        </div>

        {banner ? <p className="banner no-print">{banner}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}

        <div className="cols">
          <span>Time</span>
          <span>Cue</span>
          <span>Owner</span>
          <span>Min</span>
          <span>Status</span>
          <span className="no-print">Edit</span>
        </div>

        {show.cues.length === 0 ? <p className="empty">No cues yet. Ask Claude, or add the first one below.</p> : null}

        {show.cues.map((cue) =>
          editingId === cue.id ? (
            <form
              key={cue.id}
              className="editor no-print"
              onSubmit={(event) => {
                event.preventDefault();
                void saveCue(cue.id);
              }}
            >
              <div className="editor-grid">
                <Field name="edit-time" label="Time" value={draft.time} onChange={(time) => setDraft({ ...draft, time })} />
                <Field name="edit-cue" label="Cue" value={draft.title} onChange={(title) => setDraft({ ...draft, title })} />
                <Field name="edit-owner" label="Owner" value={draft.owner} onChange={(owner) => setDraft({ ...draft, owner })} />
                <Field name="edit-min" label="Min" value={draft.durationMin} onChange={(durationMin) => setDraft({ ...draft, durationMin })} />
                <StatusField name="edit-status" status={draft.status} onChange={(status) => setDraft({ ...draft, status })} />
              </div>
              <div className="field">
                <label htmlFor={`notes-${cue.id}`}>Notes</label>
                <textarea id={`notes-${cue.id}`} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
              </div>
              <div className="editor-actions">
                <button type="submit" className="solid-button">
                  Save cue
                </button>
                <button type="button" className="ghost-button" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
                <button type="button" className="danger" onClick={() => void removeCue(cue.id)}>
                  Remove
                </button>
              </div>
            </form>
          ) : (
            <div className={`row${fresh.includes(cue.id) ? " fresh" : ""}${cue.status === "done" ? " done" : ""}`} key={cue.id}>
              <span className="time">{cue.time}</span>
              <span className="cue">
                <span className="cue-title">{cue.title}</span>
                {cue.notes ? <span className="note">{cue.notes}</span> : null}
              </span>
              <span className="owner">{cue.owner}</span>
              <span className="mins">{cue.durationMin ?? "—"}</span>
              <span className={`status status-${cue.status}`}>{statusLabel(cue.status)}</span>
              <button
                type="button"
                className="row-button no-print"
                onClick={() => {
                  setEditingId(cue.id);
                  setDraft(draftFromCue(cue));
                  setError("");
                }}
              >
                Edit
              </button>
            </div>
          )
        )}

        <form
          className="add-cue no-print"
          onSubmit={(event) => {
            event.preventDefault();
            void addCue();
          }}
        >
          <p className="eyebrow">Add a cue yourself</p>
          <div className="add-grid">
            <Field name="add-time" label="Time" value={adding.time} onChange={(time) => setAdding({ ...adding, time })} />
            <Field name="add-cue" label="Cue" value={adding.title} onChange={(title) => setAdding({ ...adding, title })} />
            <Field name="add-owner" label="Owner" value={adding.owner} onChange={(owner) => setAdding({ ...adding, owner })} />
            <Field name="add-min" label="Min" value={adding.durationMin} onChange={(durationMin) => setAdding({ ...adding, durationMin })} />
            <StatusField name="add-status" status={adding.status} onChange={(status) => setAdding({ ...adding, status })} />
          </div>
          <div className="field">
            <label htmlFor="add-notes">Notes</label>
            <textarea id="add-notes" value={adding.notes} onChange={(event) => setAdding({ ...adding, notes: event.target.value })} />
          </div>
          <button type="submit" className="solid-button">
            Add cue
          </button>
        </form>
      </article>

      <p className="fine no-print">
        Anyone with this link can edit. That is intentional on the review copy, so you can change what Claude
        created. MCP address: {mcpUrl}
      </p>
    </main>
  );
}

function Field({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function StatusField({ name, status, onChange }: { name: string; status: Status; onChange: (status: Status) => void }) {
  return (
    <div className="field">
      <label htmlFor={name}>Status</label>
      <select id={name} value={status} onChange={(event) => onChange(event.target.value as Status)}>
        {STATUSES.map((item) => (
          <option key={item} value={item}>
            {statusLabel(item)}
          </option>
        ))}
      </select>
    </div>
  );
}
