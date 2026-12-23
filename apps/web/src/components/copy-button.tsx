import { Button } from "@usetarsee/ui/button";
import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

/** Copies a text and says whether it worked. */
export function CopyButton({ text, children }: { text: string; children: ReactNode }) {
  const [result, setResult] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 3000);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <Button
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setResult("copied");
        } catch {
          setResult("failed");
        }
      }}
    >
      {result === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">
        {result === "copied" ? "Copied" : result === "failed" ? "Copying did not work" : children}
      </span>
    </Button>
  );
}
