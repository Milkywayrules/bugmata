import { Link } from "@tanstack/react-router";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@usetarsee/ui/empty";

export const NotFound = () => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>
        <h1>There is nothing here</h1>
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
