import {
  ApiError,
  getAssetLink,
  getHistory,
  getMe,
  getReport,
  listReports,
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

export const historyQuery = (reportId: string) =>
  queryOptions({
    queryKey: ["report", reportId, "history"],
    queryFn: ({ signal }) => getHistory(reportId, { signal }),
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
