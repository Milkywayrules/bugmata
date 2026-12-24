import type { Workspace } from "@usetarsee/contract/client";
import { Field, FieldDescription, FieldLabel } from "@usetarsee/ui/field";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@usetarsee/ui/native-select";
import { type Ref, useId } from "react";

/** The person may lose a project while it is chosen. Then nothing is, unless only one is left. */
export function stillChosen(projects: readonly { id: string }[], projectId: string): string {
  if (projects.length === 1) return projects[0]!.id;
  return projects.some(({ id }) => id === projectId) ? projectId : "";
}

/** Other people name their projects as they like, so each one stands under its workspace. */
export function ProjectPicker({
  workspaces,
  value,
  onChange,
  ref,
}: {
  workspaces: readonly Workspace[];
  value: string;
  onChange: (projectId: string) => void;
  ref?: Ref<HTMLSelectElement>;
}) {
  const id = useId();
  const [first, ...others] = workspaces.flatMap((workspace) =>
    workspace.projects.map((project) => ({ ...project, workspace: workspace.name })),
  );
  if (!first) return null;
  if (others.length === 0) {
    return (
      <p className="wrap-anywhere">
        Project: <strong>{first.name}</strong> in <bdi>{first.workspace}</bdi>
      </p>
    );
  }
  const names = [first, ...others].map(({ name }) => name);
  const isTwin = (name: string) => names.indexOf(name) !== names.lastIndexOf(name);
  const chosen = [first, ...others].find((project) => project.id === value);
  return (
    <Field>
      <FieldLabel htmlFor={id}>Project</FieldLabel>
      <NativeSelect
        ref={ref}
        id={id}
        className="w-full"
        required
        aria-describedby={chosen && `${id}-workspace`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {!value && <NativeSelectOption value="">Choose a project</NativeSelectOption>}
        {workspaces.map((workspace) => (
          <NativeSelectOptGroup key={workspace.id} label={workspace.name}>
            {workspace.projects.map((project) => (
              <NativeSelectOption key={project.id} value={project.id}>
                {isTwin(project.name) ? `${project.name} (${workspace.name})` : project.name}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>
      {/* A closed list shows no groups, and two workspaces may have a project of the same name. */}
      {chosen && (
        <FieldDescription id={`${id}-workspace`} className="wrap-anywhere">
          In the workspace <bdi>{chosen.workspace}</bdi>
        </FieldDescription>
      )}
    </Field>
  );
}
