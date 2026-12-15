// The sessions of the workshop series, in the order they take place.
// Add a session by adding an entry; the workshop page lists them as they are here.

export interface Session {
  /** The day of the session, as YYYY-MM-DD. */
  date: string;
  title: string;
  /** Who the session is for, as shown next to its title. */
  audience: string;
  /** Where people register. Left out until registration is open. */
  registrationUrl?: string;
  /** What a seat costs, as shown to visitors ("€29"). Left out while a session is free. */
  price?: string;
}

export const series = {
  name: "Code, Review, Release with AI: Who is in charge?",
  season: "Season 1",
  /** Every session starts at this time. */
  time: "17:00 CET",
  /** The page that lists all sessions and takes subscriptions. */
  calendarUrl: "https://luma.com/progwise",
};

export const sessions: Session[] = [
  {
    date: "2026-12-03",
    title: "WordPress or Git: where should a website live?",
    audience: "For web designers",
    registrationUrl: "https://luma.com/xatvmtjq",
  },
  {
    date: "2026-12-10",
    title: "Can you trust code an AI wrote?",
    audience: "For developers",
    registrationUrl: "https://luma.com/o7lgq5s7",
  },
  {
    date: "2026-12-17",
    title: "How do you tell an AI what you want?",
    audience: "For developers",
  },
];
