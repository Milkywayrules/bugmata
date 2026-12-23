import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { queryClient } from "../lib/queries.ts";

/** Shown in place of a page that could not load. */
export function Problem({ error, reset }: ErrorComponentProps) {
  return (
    <Alert variant="destructive" className="mx-auto my-10 max-w-lg">
      <TriangleAlert aria-hidden />
      <AlertTitle>This page could not load</AlertTitle>
      <AlertDescription>
        <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
        <Button
          variant="outline"
          onClick={async () => {
            await queryClient.resetQueries();
            reset();
          }}
        >
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}
