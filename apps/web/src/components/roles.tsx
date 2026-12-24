import type { InvitedRole, WorkspaceRole } from "@bugmata/contract/client";
import { Checkbox } from "@bugmata/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@bugmata/ui/field";
import { NativeSelect, NativeSelectOption } from "@bugmata/ui/native-select";
import { useId } from "react";

export const roleText: Record<WorkspaceRole, { name: string; may: string }> = {
  owner: {
    name: "Owner",
    may: "Can do everything, including changing or removing other owners and admins.",
  },
  admin: { name: "Admin", may: "Invites and removes members, and renames the workspace." },
  member: { name: "Member", may: "Reports bugs and fixes them." },
};

/** Such as "Admin, checks fixes". */
export const describeRole = ({ role, is_qa }: { role: WorkspaceRole; is_qa: boolean }) =>
  `${roleText[role].name}${is_qa ? ", checks fixes" : ""}`;

/** The two things that a workspace knows about a person. An admin can only give one role. */
export function RoleFields<Role extends WorkspaceRole | InvitedRole>({
  roles,
  value,
  onChange,
}: {
  roles: readonly Role[];
  value: { role: Role; is_qa: boolean };
  onChange: (value: { role: Role; is_qa: boolean }) => void;
}) {
  const id = useId();
  return (
    <>
      {roles.length > 1 && (
        <Field>
          <FieldLabel htmlFor={`${id}-role`}>Role</FieldLabel>
          <NativeSelect
            id={`${id}-role`}
            value={value.role}
            aria-describedby={`${id}-may`}
            onChange={(event) => onChange({ ...value, role: event.target.value as Role })}
          >
            {roles.map((role) => (
              <NativeSelectOption key={role} value={role}>
                {roleText[role].name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription id={`${id}-may`}>{roleText[value.role].may}</FieldDescription>
        </Field>
      )}
      <Field orientation="horizontal">
        <Checkbox
          id={`${id}-qa`}
          checked={value.is_qa}
          aria-describedby={`${id}-qa-help`}
          onCheckedChange={(checked) => onChange({ ...value, is_qa: checked })}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${id}-qa`}>Checks fixes (QA)</FieldLabel>
          <FieldDescription id={`${id}-qa-help`}>
            Decides if a bug is really fixed, and if a report gets closed.
          </FieldDescription>
        </FieldContent>
      </Field>
    </>
  );
}
