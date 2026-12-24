import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useRef } from "react";
import { useTakeFocus } from "../lib/keep-focus.ts";
import { queryClient } from "../lib/queries.ts";

/** Shown in place of a page that could not load. */
export function Problem({ error }: ErrorComponentProps) {
  const router = useRouter();
  const again = useRef<HTMLButtonElement>(null);
  useTakeFocus(again);
  return (
    <Alert variant="destructive" className="mx-auto my-10 max-w-lg">
      <TriangleAlert aria-hidden />
      <AlertTitle>This page could not load</AlertTitle>
      <AlertDescription>
        <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
        <Button
          ref={again}
          variant="outline"
          onClick={async () => {
            await queryClient.resetQueries();
            await router.invalidate();
          }}
        >
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}
