import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/")({
  beforeLoad: ({ context }) => {
    const project = context.me.workspaces.flatMap((workspace) => workspace.projects)[0];
    if (project) {
      throw redirect({ to: "/projects/$projectId", params: { projectId: project.id } });
    }
  },
  component: () => <h1 className="text-2xl font-semibold">You don't have a project yet</h1>,
});
