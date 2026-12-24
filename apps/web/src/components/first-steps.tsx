import { useQuery } from "@tanstack/react-query";
import { Button, buttonVariants } from "@usetarsee/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@usetarsee/ui/card";
import { Checklist } from "@usetarsee/ui/checklist";
import { cn } from "@usetarsee/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@usetarsee/ui/dialog";
import { firstRunText } from "@usetarsee/ui/text";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { linksFor } from "../lib/links.ts";
import { firstStepsQuery } from "../lib/queries.ts";
import { useSeen } from "../lib/seen.ts";
import { CopyButton } from "./copy-button.tsx";

const { steps, command } = firstRunText;
const links = linksFor(import.meta.env, navigator.userAgent);

/** What a new person does first. It goes away for good when it is done or hidden. */
export function FirstSteps({ projectId, personId }: { projectId: string; personId: string }) {
  const { isNew, remember } = useSeen({ id: "first-steps", version: 1 });
  // Stays until the person leaves the page, so that they see the last tick.
  const [shown, setShown] = useState(isNew);
  const { data: done } = useQuery({
    ...firstStepsQuery(projectId, personId),
    enabled: shown,
  });
  const isDone = done?.report === true;
  const rememberDone = useEffectEvent(() => remember("completed"));
  useEffect(() => {
    if (isDone) void rememberDone();
  }, [isDone]);

  // An answer that fails later keeps the last one on screen.
  if (!shown || !done) return null;
  const { extension, report, ai } = steps;
  return (
    <section aria-labelledby="first-steps" className="mb-6">
      <Card>
        <CardHeader>
          <CardTitle level={2} id="first-steps">
            {isDone ? firstRunText.doneTitle : firstRunText.title}
          </CardTitle>
          <CardAction>
            <Button
              variant="ghost"
              onClick={() => {
                setShown(false);
                if (!isDone) void remember("skipped");
                // The button is gone after this.
                document.getElementById("main")?.focus();
              }}
            >
              {firstRunText.hide}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Checklist
            items={[
              { id: "account", title: steps.account.title, done: true },
              {
                id: "extension",
                title: extension.title,
                text: links.store ? extension.text : extension.noStore,
                done: done.extension,
                action: (
                  <NewTab to={links.store ?? links.extensionGuide} isMain={!done.extension}>
                    {links.store ? extension.action : extension.guide}
                  </NewTab>
                ),
              },
              {
                id: "report",
                title: report.title,
                text: links.practice ? `${report.text} ${report.practice}` : report.text,
                done: isDone,
                action: links.practice && (
                  <NewTab to={links.practice} isMain={done.extension && !isDone}>
                    {report.action}
                  </NewTab>
                ),
              },
              {
                id: "ai",
                title: ai.title,
                text: ai.text,
                done: done.ai,
                optional: true,
                action: <CommandForAi />,
              },
            ]}
          />
        </CardContent>
      </Card>
    </section>
  );
}

const NewTab = ({
  to,
  isMain = false,
  children,
}: {
  to: string;
  isMain?: boolean;
  children: ReactNode;
}) => (
  <a
    href={to}
    target="_blank"
    rel="noreferrer"
    className={cn(buttonVariants({ variant: isMain ? "default" : "outline" }))}
  >
    {children}
    <span className="sr-only">(opens a new tab)</span>
  </a>
);

function CommandForAi() {
  const text = `usetarsee sign-in --server ${location.origin}`;
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>{steps.ai.action}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{command.title}</DialogTitle>
          <DialogDescription>{command.text}</DialogDescription>
        </DialogHeader>
        <div className="bg-ai-subtle text-ai-subtle-foreground flex flex-wrap items-center gap-3 rounded-lg p-3">
          <code className="min-w-0 flex-1 font-mono wrap-anywhere">{text}</code>
          <CopyButton text={text}>{command.copy}</CopyButton>
        </div>
        <NewTab to={links.cliGuide}>{command.guide}</NewTab>
      </DialogContent>
    </Dialog>
  );
}
