const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export const formatWhen = (at: string) => format.format(new Date(at));

export const When = ({ at }: { at: string }) => (
  <time dateTime={at} className="text-muted-foreground text-sm">
    {formatWhen(at)}
  </time>
);
