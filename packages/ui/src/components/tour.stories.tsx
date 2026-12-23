import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { Button } from "./button.tsx";
import { Tour, type TourResult } from "./tour.tsx";

const meta = { title: "Components/Tour" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({ target }: { target: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<TourResult>();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-col items-start gap-4 p-10">
      <p data-tour="here">This part is explained.</p>
      <Button ref={button} variant="outline" onClick={() => setOpen(true)}>
        Show me around
      </Button>
      <output>{result?.outcome}</output>
      <Tour
        steps={[{ target, title: "One part", text: "This is what it is for." }]}
        open={open}
        returnFocusTo={button}
        onEnd={(ended) => {
          setOpen(false);
          setResult(ended);
        }}
      />
    </div>
  );
}

export const OneStep: Story = { render: () => <Example target="here" /> };
/** Nothing to point at, so the tour ends at once and the offer can come back later. */
export const NothingToShow: Story = { render: () => <Example target="missing" /> };
