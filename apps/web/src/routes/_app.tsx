import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useMatches,
  useRouter,
} from "@tanstack/react-router";
import { Button } from "@usetarsee/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@usetarsee/ui/dropdown-menu";
import { emptyText } from "@usetarsee/ui/text";
import { ChevronDown, LogOut } from "lucide-react";
import { useEffect } from "react";
import { Problem } from "../components/problem.tsx";
import { signOut } from "../lib/auth.ts";
import { meQuery } from "../lib/queries.ts";
import { closeTour, openTour } from "../lib/tour.ts";

/** Everything below this needs a person who is signed in. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: "/sign-in", search: { next: location.href } });
    return { me };
  },
  component: Shell,
  errorComponent: Problem,
});

function Shell() {
  const { me } = Route.useRouteContext();
  const router = useRouter();
  // A tour that is open must not wait on the next page.
  useEffect(
    () => router.subscribe("onBeforeNavigate", ({ pathChanged }) => pathChanged && closeTour()),
    [router],
  );
  return (
    <div className="flex min-h-dvh flex-col">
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
        <nav aria-label="Projects" className="flex flex-1 flex-wrap gap-1">
          {me.workspaces.flatMap((workspace) =>
            workspace.projects.map((project) => (
              <Link
                key={project.id}
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                className="aria-[current=page]:bg-background rounded-md px-3 py-1.5 text-sm aria-[current=page]:font-medium"
              >
                {project.name}
              </Link>
            )),
          )}
        </nav>
        <Help />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" />}>
            {me.person.name || me.person.email}
            <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={async () => {
                await signOut();
                await router.navigate({ to: "/sign-in" });
              }}
            >
              <LogOut aria-hidden />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  );
}

function Help() {
  const router = useRouter();
  const onReport = useMatches({
    select: (matches) =>
      matches.some(
        ({ routeId }) => routeId === "/_app/reports/$reportId" || routeId === "/_app/sample",
      ),
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-help render={<Button variant="ghost" />}>
        Help
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          onClick={async () => {
            if (!onReport) await router.navigate({ to: "/sample" });
            openTour();
          }}
        >
          Show me around
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.navigate({ to: "/sample" })}>
          {emptyText.noReports.action}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
