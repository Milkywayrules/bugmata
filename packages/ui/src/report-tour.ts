import type { TourStep } from "./components/tour.tsx";

/**
 * The tour of a report. Raise the version when the steps change enough to be
 * worth a second look. That puts a dot on Help and never opens the tour by itself.
 */
export const reportTour = {
  id: "report",
  version: 1,
  offer: {
    title: "First time here?",
    text: "Want a quick look around? It's four short steps, and it's always under Help.",
  },
  steps: [
    {
      target: "timeline",
      title: "Go to any moment",
      text: "Every mark is something that happened. Move along the line to see it.",
      side: "bottom",
    },
    {
      target: "events",
      title: "See what broke",
      text: "Clicks, requests and console messages are all in one list, in order. No more matching up timestamps.",
      side: "left",
    },
    {
      target: "fix",
      title: "Fix it, or hand it to AI",
      text: "Take the bug yourself, or give your AI one command. Both get the full report, and both hand the fix to QA.",
      side: "left",
    },
    {
      target: "confirm",
      title: "QA makes the call",
      text: "No matter who fixed it, someone from QA compares before and after and decides if it's really fixed.",
      side: "top",
    },
  ],
} satisfies {
  id: string;
  version: number;
  offer: { title: string; text: string };
  steps: TourStep[];
};
