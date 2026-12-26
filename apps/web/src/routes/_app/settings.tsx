import { MAX_NAME } from "@bugmata/contract/rules";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Button } from "@bugmata/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@bugmata/ui/field";
import { Input } from "@bugmata/ui/input";
import { toast } from "@bugmata/ui/toast";
import { useState } from "react";
import { saveName } from "../../lib/auth.ts";
import { useAction } from "../../lib/action.ts";

export const Route = createFileRoute("/_app/settings")({
  head: () => ({ meta: [{ title: "Your name · bugmata" }] }),
  component: Settings,
});

function Settings() {
  const { me } = Route.useRouteContext();
  const router = useRouter();
  const [name, setName] = useState(me.person.name);
  const save = useAction({
    mutationFn: () => saveName(name),
    onSuccess: async () => {
      await router.invalidate();
      toast.add({ title: "Name saved" });
    },
  });
  return (
    <form
      className="mx-auto max-w-lg space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending) save.mutate();
      }}
    >
      <h1 className="text-3xl font-bold">Your name</h1>
      <Field>
        <FieldLabel htmlFor="name">Name</FieldLabel>
        <Input
          id="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_NAME}
          required
          autoComplete="name"
          aria-describedby="name-help"
        />
        <FieldDescription id="name-help">
          Your team sees it on reports, and people you invite see it too. Owners, admins and people
          you invite also see your email address, {me.person.email}.
        </FieldDescription>
        {save.isError && <FieldError>{save.error.message}</FieldError>}
      </Field>
      <Button type="submit" disabled={save.isPending} focusableWhenDisabled>
        Save
      </Button>
    </form>
  );
}
