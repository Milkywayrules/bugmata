const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export const When = ({ at }: { at: string }) => (
  <time dateTime={at} className="text-muted-foreground text-sm">
    {format.format(new Date(at))}
  </time>
);
