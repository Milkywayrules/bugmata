import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@usetarsee/ui/dropdown-menu";
import { emptyText } from "@usetarsee/ui/text";
import { ChevronDown, LogOut, Mail, Plug, UserRound, Users } from "lucide-react";
import { type Ref, useEffect, useRef, useState } from "react";
import { Problem } from "../components/problem.tsx";
import { signOut } from "../lib/auth.ts";
import { meQuery, receivedQuery } from "../lib/queries.ts";
import { closeTour, openTour, useTourMemory } from "../lib/tour.ts";
import { toast } from "@usetarsee/ui/toast";
import { useAction } from "../lib/action.ts";

/** Everything below this needs a person who is signed in. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.fetchQuery(meQuery);
    if (!me) throw redirect({ to: "/sign-in", search: { next: location.href } });
    return { me };
  },
  component: Shell,
  errorComponent: Problem,
});

function Shell() {
  const { me } = Route.useRouteContext();
  const router = useRouter();
  const help = useRef<HTMLButtonElement>(null);
  const [hasLeft, setHasLeft] = useState(false);
  const leave = useAction({
    mutationFn: signOut,
    // They lie over the page, and may name a person.
    onMutate: () => toast.close(),
    onSuccess: () => {
      setHasLeft(true);
      return router.navigate({ to: "/sign-in" });
    },
  });

  // Asks again when the person comes back to this tab. Somebody else may have
  // signed in on this computer, and their name must not stay hidden.
  const now = useQuery(meQuery).data;
  const changed = !hasLeft && now !== undefined && now?.person.id !== me.person.id;
  useEffect(() => {
    if (changed) location.reload();
  }, [changed]);
  // Somebody else can also change what this person may do. The pages read that from
  // the route, which would keep the old answer.
  useEffect(() => {
    if (now === undefined || now === me || changed) return;
    void router.invalidate();
  }, [now, me, changed, router]);
  const received = useQuery(receivedQuery).data?.invitations.length ?? 0;

  // A tour that is open must not wait on the next page. Its page is gone by then,
  // so the focus goes back to Help from here.
  useEffect(() => {
    let left = false;
    const stop = [
      router.subscribe("onBeforeNavigate", ({ pathChanged }) => {
        if (pathChanged) left = closeTour();
      }),
      router.subscribe("onRendered", () => {
        if (left && document.activeElement === document.body) help.current?.focus();
        left = false;
      }),
    ];
    return () => {
      for (const unsubscribe of stop) unsubscribe();
    };
  }, [router]);
  // The button that had the focus was hidden meanwhile. The message is above, so nothing scrolls.
  useEffect(() => {
    if (leave.isError) document.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
  }, [leave.isError]);
  // The page may hold a secret, and the next one can take long on a bad connection.
  if (hasLeft) return <output className="block p-4">You are signed out.</output>;
  return (
    <>
      {leave.isPending && <output className="block p-4">Signing out…</output>}
      {/* Only hidden, so that nothing is lost when signing out does not work. */}
      <div className="flex min-h-dvh flex-col" hidden={leave.isPending}>
        <a
          href="#main"
          className="bg-primary text-primary-foreground sr-only z-50 rounded-md p-3 focus:not-sr-only focus:absolute"
        >
          Skip to content
        </a>
        <header className="bg-sidebar text-sidebar-foreground flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-2">
          <Link to="/" className="font-heading text-lg font-semibold">
            usetarsee
          </Link>
          <nav
            aria-label="Projects"
            className="order-last flex basis-full flex-wrap gap-1 sm:order-none sm:flex-1 sm:basis-auto"
          >
            {me.workspaces.flatMap((workspace) =>
              workspace.projects.map((project) => (
                <Link
                  key={project.id}
                  to="/projects/$projectId"
                  params={{ projectId: project.id }}
                  className="aria-[current=page]:bg-background rounded-md px-3 py-1.5 text-sm aria-[current=page]:font-medium"
                >
                  {project.name}
                  {me.workspaces.length > 1 && (
                    <span className="text-muted-foreground">
                      {" "}
                      in <bdi>{workspace.name}</bdi>
                    </span>
                  )}
                </Link>
              )),
            )}
          </nav>
          {received > 0 && (
            <Link to="/invitations" className="text-link text-sm font-bold underline">
              {received === 1 ? "1 invitation" : `${received} invitations`}
            </Link>
          )}
          <div className="ml-auto sm:ml-0">
            <Help ref={help} />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" />}>
              <span className="max-w-48 truncate">{me.person.name || me.person.email}</span>
              <ChevronDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {me.workspaces.map((workspace) => (
                <DropdownMenuItem
                  key={workspace.id}
                  onClick={() =>
                    router.navigate({
                      to: "/team/$workspaceId",
                      params: { workspaceId: workspace.id },
                    })
                  }
                >
                  <Users aria-hidden />
                  <span className="min-w-0 truncate">
                    Team of <bdi>{workspace.name}</bdi>
                  </span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onClick={() => router.navigate({ to: "/invitations" })}>
                <Mail aria-hidden />
                Invitations
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.navigate({ to: "/connections" })}>
                <Plug aria-hidden />
                Connections
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.navigate({ to: "/settings" })}>
                <UserRound aria-hidden />
                Your name
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => leave.mutate()}>
                <LogOut aria-hidden />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        {leave.isError && (
          <Alert variant="destructive" className="mx-auto my-4 max-w-lg">
            <AlertTitle>You may still be signed in</AlertTitle>
            <AlertDescription>{leave.error.message}</AlertDescription>
          </Alert>
        )}
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </>
  );
}

function Help({ ref }: { ref: Ref<HTMLButtonElement> }) {
  const router = useRouter();
  const { hasChanged } = useTourMemory();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger ref={ref} data-help render={<Button variant="ghost" />}>
        Help
        {hasChanged && (
          <span className="bg-primary border-foreground size-2.5 rounded-full border">
            <span className="sr-only">(something is new)</span>
          </span>
        )}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          onClick={async () => {
            // A report that did not load has nothing to point at either.
            if (!document.querySelector("[data-tour]")) await router.navigate({ to: "/sample" });
            openTour();
          }}
        >
          Show me around
          {hasChanged && <span className="ml-auto font-bold">New</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.navigate({ to: "/sample" })}>
          {emptyText.noReports.action}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
