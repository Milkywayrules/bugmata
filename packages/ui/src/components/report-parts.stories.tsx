import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { firstRunText } from "../text.ts";
import { Button } from "./button.tsx";
import { Checklist } from "./checklist.tsx";
import { NameCheck } from "./name-check.tsx";

const meta = { title: "Components/Report parts" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function NamesToCheck() {
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set<number>());
  const [revealed, setRevealed] = useState(false);
  return (
    <NameCheck
      className="w-96"
      hidden={hidden}
      onToggle={(at) => {
        const next = new Set(hidden);
        if (!next.delete(at)) next.add(at);
        setHidden(next);
      }}
      options={new Map([[3, revealed]])}
      onReveal={() => setRevealed(!revealed)}
      steps={[
        { t_ms: 1200, action: "click", role: "button", name: "Deliver to Rina Putri" },
        { t_ms: 2600, action: "scroll", role: "region", name: "Orders of Sari" },
        { t_ms: 4100, action: "click", role: "button", name: "Apply" },
        {
          t_ms: 5300,
          action: "select",
          role: "combobox",
          name: "Country",
          ...(revealed ? { chosen: "Peru" } : { value: "[masked]" }),
        },
      ]}
    />
  );
}

/** QA hides customer names here, before anything leaves the browser. */
export const Names: Story = { render: () => <NamesToCheck /> };

export const FirstRun: Story = {
  render: () => (
    <section className="w-[36rem] max-w-full">
      <h2 className="text-2xl font-bold">{firstRunText.title}</h2>
      <Checklist
        items={Object.entries(firstRunText.steps).map(([id, step], at) => ({
          ...step,
          id,
          done: at === 0,
          action:
            "action" in step ? (
              <Button variant={at === 1 ? "default" : "outline"}>{step.action}</Button>
            ) : undefined,
        }))}
      />
    </section>
  ),
};
