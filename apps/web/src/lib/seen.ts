import { saveTour, type Tour } from "@usetarsee/contract/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { meQuery } from "./queries.ts";

/** What this person finished or put away, such as a tour, on any of their devices. */
export function useSeen({ id, version }: { id: string; version: number }) {
  const client = useQueryClient();
  const me = useQuery(meQuery).data;
  const seen = me?.tours.find((tour) => tour.id === id);
  return {
    isNew: me != null && !seen,
    hasChanged: seen !== undefined && seen.version < version,
    async remember(outcome: "completed" | "skipped", lastStep?: string) {
      // What a person completed once stays completed.
      if (seen?.outcome === "completed" && seen.version === version) return;
      const put = (tour: Tour) =>
        client.setQueryData(
          meQuery.queryKey,
          (now) => now && { ...now, tours: [...now.tours.filter((one) => one.id !== id), tour] },
        );
      const last_step = lastStep ?? null;
      put({ id, version, outcome, last_step, at: new Date().toISOString() });
      try {
        put(await saveTour(id, { version, outcome, ...(lastStep && { last_step: lastStep }) }));
      } catch {
        // Not worth a message. At worst, it comes back once on a later visit.
      }
    },
  };
}
