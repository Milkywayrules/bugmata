import type { Workspace } from "@usetarsee/contract/client";
import { Field, FieldLabel } from "@usetarsee/ui/field";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@usetarsee/ui/native-select";
import { type Ref, useId } from "react";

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
  return (
    <Field>
      <FieldLabel htmlFor={id}>Project</FieldLabel>
      <NativeSelect
        ref={ref}
        id={id}
        className="w-full"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {!value && <NativeSelectOption value="">Choose a project</NativeSelectOption>}
        {workspaces.map((workspace) => (
          <NativeSelectOptGroup key={workspace.id} label={workspace.name}>
            {workspace.projects.map((project) => (
              <NativeSelectOption key={project.id} value={project.id}>
                {project.name}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>
    </Field>
  );
}
