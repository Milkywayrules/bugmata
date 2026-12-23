import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bot, Trash2 } from "lucide-react";
import { Button } from "./button.tsx";

const meta = { component: Button, args: { children: "Send report" } } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One yellow button on a screen: the main action. */
export const Main: Story = {};
export const Outline: Story = { args: { variant: "outline" } };
export const Secondary: Story = { args: { variant: "secondary" } };
export const Ghost: Story = { args: { variant: "ghost" } };
export const Link: Story = { args: { variant: "link" } };
export const Destructive: Story = {
  args: {
    variant: "destructive",
    children: (
      <>
        <Trash2 /> Delete report
      </>
    ),
  },
};
/** Indigo is only for handing something to AI. */
export const ForAi: Story = {
  args: {
    variant: "ai",
    children: (
      <>
        <Bot /> Hand to AI
      </>
    ),
  },
};
export const Disabled: Story = { args: { disabled: true } };
