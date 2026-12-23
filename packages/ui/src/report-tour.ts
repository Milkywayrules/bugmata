import type { TourStep } from "./components/tour.tsx";

/**
 * The tour of a report. Raise the version when the steps change enough to be
 * worth a second look. That puts a dot on Help and never opens the tour by itself.
 */
export const reportTour = {
  id: "report",
  version: 1,
  offer: {
    title: "New to reports?",
    text: "Four short steps show where everything is. You can find them again under Help.",
  },
  steps: [
    {
      target: "timeline",
      title: "Follow what happened",
      text: "Each mark is something that happened. Move along the line to see that moment.",
      side: "bottom",
    },
    {
      target: "events",
      title: "See what broke",
      text: "Clicks, requests and console messages share one clock, so you never line up times by hand.",
      side: "left",
    },
    {
      target: "fix",
      title: "Fix it, or hand it to AI",
      text: "Take the bug yourself, or give your AI one command. Both get the full report and hand it back the same way.",
      side: "left",
    },
    {
      target: "confirm",
      title: "QA has the last word",
      text: "Whoever fixed it, someone from QA compares before and after, and decides if it is fixed.",
      side: "top",
    },
  ],
} satisfies {
  id: string;
  version: number;
  offer: { title: string; text: string };
  steps: TourStep[];
};
