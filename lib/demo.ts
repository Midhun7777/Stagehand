import type { Cue, Show } from "./types";

export const DEMO_SLUG = "lotus-wedding";

type SeedCue = Pick<Cue, "id" | "time" | "title" | "owner" | "notes" | "durationMin" | "status">;

export const DEMO_CUES: SeedCue[] = [
  {
    id: "cue_baraat",
    time: "16:00",
    title: "Baraat arrives",
    owner: "Family",
    notes: "Band stays outside until the planner waves them in.",
    durationMin: 20,
    status: "upcoming",
  },
  {
    id: "cue_ceremony",
    time: "17:00",
    title: "Ceremony",
    owner: "Officiant",
    notes: "",
    durationMin: 40,
    status: "upcoming",
  },
];

export const DEMO_DETAILS: Pick<Show, "slug" | "title" | "venue" | "eventDate"> = {
  slug: DEMO_SLUG,
  title: "Meera & Arun",
  venue: "Lotus Convention Centre, Thiruvananthapuram",
  eventDate: "2027-01-10",
};
