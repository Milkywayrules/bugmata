import {
  ApiError,
  getAssetLink,
  getHistory,
  getMe,
  getReport,
  listInvitations,
  listMembers,
  listReceivedInvitations,
  listLogs,
  listNetwork,
  listReports,
  listSteps,
  listTokens,
  type Report,
  type ReportStatus,
} from "@bugmata/contract/client";
import { isId, MAX_PAGE } from "@bugmata/contract/rules";
import {
  infiniteQueryOptions,
  MutationCache,
  QueryCache,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

/** How long an answer about people and workspaces counts, in milliseconds. */
const SELDOM_CHANGES = 60_000;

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
  staleTime: SELDOM_CHANGES,
  // What a person may do can change while they are offline.
  refetchOnReconnect: true,
});

export const reportsQuery = (projectId: string, status?: ReportStatus) =>
  infiniteQueryOptions({
    queryKey: ["reports", projectId, status ?? "all"],
    queryFn: ({ pageParam, signal }) =>
      listReports(projectId, { cursor: pageParam, limit: 50, status }, { signal }),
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
        listReports(projectId, { limit: MAX_PAGE }, { signal }),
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

/**
 * Loads a report for its pages. The id comes from a link that anyone can write, and
 * the text around a real id could end up in an address or a copied command.
 */
export async function openReport(client: QueryClient, reportId: string): Promise<Report> {
  if (!isId(reportId)) throw notFound();
  try {
    return await client.fetchQuery(reportQuery(reportId));
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_found") throw notFound();
    throw error;
  }
}

/** The same report, with the lists of another capture in it. */
export const captureQuery = (reportId: string, captureId: string) =>
  queryOptions({
    queryKey: ["report", reportId, "capture", captureId],
    queryFn: ({ signal }) => getReport(reportId, { capture_id: captureId }, { signal }),
  });

export const membersQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["members", workspaceId],
    queryFn: ({ signal }) => listMembers(workspaceId, { signal }),
    staleTime: SELDOM_CHANGES,
  });

/** For owners and admins. The server refuses everyone else. */
export const invitationsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["invitations", workspaceId],
    queryFn: ({ signal }) => listInvitations(workspaceId, { signal }),
  });

/** What others sent to the address of this person. */
export const receivedQuery = queryOptions({
  queryKey: ["received"],
  queryFn: ({ signal }) => listReceivedInvitations({ signal }),
  staleTime: SELDOM_CHANGES,
});

/** The programs that this person let into a project. */
export const connectionsQuery = (projectId: string) =>
  queryOptions({
    queryKey: ["connections", projectId],
    queryFn: ({ signal }) => listTokens(projectId, { signal }),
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

const allSteps = (captureId: string, signal: AbortSignal) =>
  allOf((cursor) => listSteps(captureId, { cursor, limit: MAX_PAGE }, { signal }));

/** Every step alone, so that a problem with the requests or messages does not matter. */
export const stepsQuery = (captureId: string) =>
  queryOptions({
    queryKey: ["steps", captureId],
    queryFn: ({ signal }) => allSteps(captureId, signal),
    // A capture never changes.
    staleTime: Number.POSITIVE_INFINITY,
  });

/** Every step, request and message. A report holds only the first ones of each. */
export const entriesQuery = (captureId: string) =>
  queryOptions({
    queryKey: ["entries", captureId],
    queryFn: async ({ signal }) => {
      const [steps, network, logs] = await Promise.all([
        allSteps(captureId, signal),
        allOf((cursor) => listNetwork(captureId, { cursor, limit: MAX_PAGE }, { signal })),
        allOf((cursor) => listLogs(captureId, { cursor, limit: MAX_PAGE }, { signal })),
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
