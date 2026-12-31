export function formatShowDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function statusLabel(status: string): string {
  if (status === "upcoming") return "Upcoming";
  if (status === "live") return "Live";
  if (status === "hold") return "Hold";
  if (status === "done") return "Done";
  return status;
}
