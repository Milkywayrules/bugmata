import { Link } from "@tanstack/react-router";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@usetarsee/ui/empty";
import { useRef } from "react";
import { useTakeFocus } from "../lib/keep-focus.ts";

export function NotFound() {
  const heading = useRef<HTMLHeadingElement>(null);
  useTakeFocus(heading);
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>
          <h1 ref={heading} tabIndex={-1} className="outline-none">
            There is nothing here
          </h1>
        </EmptyTitle>
        <EmptyDescription>The link may be wrong, or the page is gone.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/" className="text-link underline">
          Go to your reports
        </Link>
      </EmptyContent>
    </Empty>
  );
}
