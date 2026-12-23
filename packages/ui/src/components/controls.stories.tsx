import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button.tsx";
import { Checkbox } from "./checkbox.tsx";
import { Kbd } from "./kbd.tsx";
import { Label } from "./label.tsx";
import { NativeSelect, NativeSelectOption } from "./native-select.tsx";
import { Switch } from "./switch.tsx";
import { toast, Toaster } from "./toast.tsx";
import { actionText, captureText, doneText, shortcuts, shortcutSettingText } from "../text.ts";

const meta = { title: "Components/Controls" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Checkboxes: Story = {
  render: () => (
    <div className="grid gap-4">
      <Label>
        <Checkbox defaultChecked /> {captureText.video}
      </Label>
      <Label>
        <Checkbox /> {captureText.voice}
      </Label>
    </div>
  ),
};

export const Setting: Story = {
  render: () => (
    <Label className="w-96 justify-between gap-6 leading-normal">
      <span>
        {shortcutSettingText.title}
        <span className="text-muted-foreground block font-normal">{shortcutSettingText.text}</span>
      </span>
      <Switch defaultChecked />
    </Label>
  ),
};

export const Choice: Story = {
  render: () => (
    <NativeSelect aria-label="Status" defaultValue="open">
      <NativeSelectOption value="open">Open</NativeSelectOption>
      <NativeSelectOption value="closed">Closed</NativeSelectOption>
    </NativeSelect>
  ),
};

export const Shortcuts: Story = {
  render: () => (
    <div className="grid gap-6 sm:grid-cols-3">
      {shortcuts.map((group) => (
        <section key={group.title}>
          <h2 className="mb-2 text-lg font-bold">{group.title}</h2>
          <dl className="grid gap-2 text-sm">
            {group.items.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-6">
                <dt>{item.label}</dt>
                <dd className="flex items-center gap-1">
                  {item.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                  {item.after && (
                    <>
                      then <Kbd>{item.after}</Kbd>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  ),
};

export const Message: Story = {
  render: () => (
    <Toaster>
      <Button
        variant="outline"
        onClick={() =>
          toast.add({
            title: doneText.assign,
            actionProps: { children: "Undo", onClick: () => toast.close() },
          })
        }
      >
        {actionText.assign}
      </Button>
    </Toaster>
  ),
};
