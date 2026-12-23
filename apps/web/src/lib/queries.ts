import {
  ApiError,
  getAssetLink,
  getHistory,
  getMe,
  getReport,
  listLogs,
  listNetwork,
  listReports,
  listSteps,
  listTokens,
} from "@usetarsee/contract/client";
import {
  infiniteQueryOptions,
  MutationCache,
  QueryCache,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query";

let sessionEnded = () => {};
/** Says what to do when the server no longer knows who is asking. */
export const whenSessionEnds = (then: () => void) => {
  sessionEnded = then;
};
const onError = (error: Error) => {
  if (error instanceof ApiError && error.code === "not_signed_in") sessionEnded();
};

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Only a lost connection or a broken server gets better by asking again.
      retry: (count, error) =>
        count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
      // Offline, say so. The default waits in silence and sends a verdict much later.
      networkMode: "always",
    },
    mutations: { networkMode: "always" },
  },
});

/** The person who is signed in, or null. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async ({ signal }) => {
    try {
      return await getMe({ signal });
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_signed_in") return null;
      throw error;
    }
  },
  staleTime: 60_000,
});

export const reportsQuery = (projectId: string) =>
  infiniteQueryOptions({
    queryKey: ["reports", projectId],
    queryFn: ({ pageParam, signal }) =>
      listReports(projectId, { cursor: pageParam, limit: 50 }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });

export const reportQuery = (reportId: string) =>
  queryOptions({
    queryKey: ["report", reportId],
    queryFn: ({ signal }) => getReport(reportId, undefined, { signal }),
  });

/** Which of the first steps this person took in a project. */
export const firstStepsQuery = (projectId: string, personId: string) =>
  queryOptions({
    queryKey: ["first-steps", projectId, personId],
    queryFn: async ({ signal }) => {
      const [{ reports }, { tokens }] = await Promise.all([
        listReports(projectId, { limit: 100 }, { signal }),
        listTokens(projectId, { signal }),
      ]);
      const report = reports.some(({ reporter }) => reporter === personId);
      const isFor = (scope: "reports:create" | "reports:work") =>
        tokens.some(({ scopes }) => scopes.includes(scope));
      // Somebody who sent a report had the extension, also if they disconnected it since.
      return { report, extension: report || isFor("reports:create"), ai: isFor("reports:work") };
    },
    // People come back from adding the extension within seconds, and want to see the tick.
    staleTime: 0,
  });

export const historyQuery = (reportId: string) =>
  queryOptions({
    queryKey: ["report", reportId, "history"],
    queryFn: ({ signal }) => getHistory(reportId, { signal }),
  });

interface Part<T> {
  next_cursor: string | null;
  untrusted: { entries: T[] };
}

async function allOf<T>(load: (cursor: string | undefined) => Promise<Part<T>>): Promise<T[]> {
  const entries: T[] = [];
  let cursor: string | undefined;
  do {
    // Each answer says where the next one starts.
    // oxlint-disable-next-line no-await-in-loop
    const part = await load(cursor);
    entries.push(...part.untrusted.entries);
    cursor = part.next_cursor ?? undefined;
  } while (cursor);
  return entries;
}

/** Every step, request and message. A report holds only the first ones of each. */
export const entriesQuery = (captureId: string) =>
  queryOptions({
    queryKey: ["entries", captureId],
    queryFn: async ({ signal }) => {
      const [steps, network, logs] = await Promise.all([
        allOf((cursor) => listSteps(captureId, { cursor, limit: 100 }, { signal })),
        allOf((cursor) => listNetwork(captureId, { cursor, limit: 100 }, { signal })),
        allOf((cursor) => listLogs(captureId, { cursor, limit: 100 }, { signal })),
      ]);
      return { steps, network, logs };
    },
    // A capture never changes.
    staleTime: Number.POSITIVE_INFINITY,
  });

/**
 * A link works for five minutes. A new one restarts a video, so the page asks for
 * it only when the old one fails.
 */
export const assetLinkQuery = (assetId: string) =>
  queryOptions({
    queryKey: ["asset", assetId],
    queryFn: ({ signal }) => getAssetLink(assetId, { signal }),
    staleTime: 4 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
