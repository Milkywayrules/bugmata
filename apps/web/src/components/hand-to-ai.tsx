import { Button } from "@usetarsee/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@usetarsee/ui/dialog";
import { fixText } from "@usetarsee/ui/text";
import { Terminal } from "lucide-react";
import { CopyButton } from "./copy-button.tsx";

/** The report starts to be "with" someone when their AI accepts it, not here. */
export function HandToAi({ reportId }: { reportId: string }) {
  const command = `usetarsee report show ${reportId}`;
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ai" />}>
        <Terminal aria-hidden />
        {fixText.ai}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{fixText.aiTitle}</DialogTitle>
          <DialogDescription>
            It needs the usetarsee command line tool. Your AI reads the report, takes it and hands
            its fix back here for QA to check.
          </DialogDescription>
        </DialogHeader>
        <div className="bg-ai-subtle text-ai-subtle-foreground flex flex-wrap items-center gap-3 rounded-lg p-3">
          <code className="min-w-0 flex-1 font-mono wrap-anywhere">{command}</code>
          <CopyButton text={command}>Copy</CopyButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
