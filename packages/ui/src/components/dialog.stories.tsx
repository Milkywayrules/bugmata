import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog.tsx";

const meta = { component: Dialog } satisfies Meta<typeof Dialog>;
export default meta;
type Story = StoryObj<typeof meta>;

const content = (
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Hand over the fix</DialogTitle>
      <DialogDescription>
        QA compares before and after, and decides if it's fixed.
      </DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button>Hand over</Button>
    </DialogFooter>
  </DialogContent>
);

export const Closed: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>Hand over</DialogTrigger>
      {content}
    </Dialog>
  ),
};
export const Open: Story = { render: () => <Dialog defaultOpen>{content}</Dialog> };
