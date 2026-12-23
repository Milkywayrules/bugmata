import type { Preview } from "@storybook/react-vite";
import "../src/styles.css";

export default {
  tags: ["autodocs"],
  parameters: { layout: "centered", a11y: { test: "error" } },
  globalTypes: {
    theme: {
      description: "Theme",
      toolbar: { icon: "contrast", items: ["light", "dark"], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [
    (Story, { globals }) => {
      document.documentElement.classList.toggle("dark", globals.theme === "dark");
      return <Story />;
    },
  ],
} satisfies Preview;
