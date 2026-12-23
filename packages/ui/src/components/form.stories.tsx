import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button.tsx";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "./field.tsx";
import { Input } from "./input.tsx";
import { Textarea } from "./textarea.tsx";

const meta = { title: "Components/Form" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Fields: Story = {
  render: () => (
    <form className="w-80">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="title">Title</FieldLabel>
          <Input id="title" placeholder="Total is wrong" />
        </Field>
        <Field>
          <FieldLabel htmlFor="expected">What did you expect?</FieldLabel>
          <Textarea id="expected" aria-describedby="expected-help" />
          <FieldDescription id="expected-help">One line is enough.</FieldDescription>
        </Field>
        <Field data-invalid>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" defaultValue="qa@" aria-invalid aria-describedby="email-error" />
          <FieldError id="email-error">This email address is not complete.</FieldError>
        </Field>
        <Button type="submit">Continue</Button>
      </FieldGroup>
    </form>
  ),
};
