"use client";

import { useState } from "react";

export function NewShowForm() {
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="new-show"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError("");
        const response = await fetch("/api/shows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, venue, eventDate }),
        });
        const body = (await response.json()) as { slug?: string; error?: string };
        setPending(false);
        if (!response.ok || !body.slug) {
          setError(body.error || "Could not open that show.");
          return;
        }
        window.location.href = `/s/${body.slug}`;
      }}
    >
      <div className="field">
        <label htmlFor="show-title">Event</label>
        <input id="show-title" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={80} />
      </div>
      <div className="field">
        <label htmlFor="show-venue">Venue</label>
        <input id="show-venue" value={venue} onChange={(event) => setVenue(event.target.value)} required maxLength={120} />
      </div>
      <div className="field">
        <label htmlFor="show-date">Date</label>
        <input id="show-date" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} required />
      </div>
      <button type="submit" className="solid-button" disabled={pending}>
        {pending ? "Opening…" : "Open a show"}
      </button>
      {error ? <p className="form-error">{error}</p> : null}
    </form>
  );
}
