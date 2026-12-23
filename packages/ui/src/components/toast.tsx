import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { XIcon } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { Button, buttonVariants } from "./button.tsx";

/**
 * Shows a short message from anywhere, also outside React. Prefer an Undo button
 * here over asking "Are you sure?" first, when the action can be undone.
 */
export const toast = ToastPrimitive.createToastManager();

/** Put this once around the app. F6 moves the keyboard to the messages. */
export function Toaster({ children }: { children?: React.ReactNode }) {
  return (
    <ToastPrimitive.Provider toastManager={toast} timeout={8000}>
      {children}
      <ToastPrimitive.Portal>
        <ToastPrimitive.Viewport
          data-slot="toaster"
          className="fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:left-auto sm:w-96"
        >
          <ToastList />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  );
}

function ToastList() {
  return ToastPrimitive.useToastManager().toasts.map((item) => (
    <ToastPrimitive.Root
      key={item.id}
      toast={item}
      data-slot="toast"
      className={cn(
        "border-foreground bg-popover text-popover-foreground rounded-lg border-2 transition duration-200",
        "data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 data-limited:hidden",
      )}
    >
      <ToastPrimitive.Content className="flex items-center gap-2 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1 py-1 text-sm">
          <ToastPrimitive.Title className="font-bold" />
          <ToastPrimitive.Description className="text-muted-foreground" />
        </div>
        <ToastPrimitive.Action className={cn(buttonVariants({ variant: "outline", size: "sm" }))} />
        <ToastPrimitive.Close
          aria-label="Close message"
          render={<Button variant="ghost" size="icon-sm" />}
        >
          <XIcon aria-hidden />
        </ToastPrimitive.Close>
      </ToastPrimitive.Content>
    </ToastPrimitive.Root>
  ));
}
