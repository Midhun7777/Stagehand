export const STATUSES = ["upcoming", "live", "hold", "done"] as const;

export type Status = (typeof STATUSES)[number];

export type Cue = {
  id: string;
  time: string;
  title: string;
  owner: string;
  notes: string;
  durationMin: number | null;
  status: Status;
  updatedAt: string;
};

export type Show = {
  slug: string;
  title: string;
  venue: string;
  eventDate: string;
  createdAt: string;
  cues: Cue[];
};

export type Db = {
  shows: Show[];
};

export type CueInput = {
  time: string;
  title: string;
  owner?: string;
  notes?: string;
  durationMin?: number | null;
  status?: Status;
};
