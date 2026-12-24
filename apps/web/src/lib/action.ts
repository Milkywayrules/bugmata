import { type UseMutationOptions, useMutation } from "@tanstack/react-query";
import { useRef } from "react";

/**
 * A mutation that a person starts, and that runs once at a time. `isPending` comes a moment
 * after the click, so the second click of a double click would still see false.
 */
export function useAction<Answer, Input = void>(options: UseMutationOptions<Answer, Error, Input>) {
  const isRunning = useRef(false);
  const { mutateAsync, ...mutation } = useMutation(options);
  const mutate = async (input: Input) => {
    if (isRunning.current) return;
    isRunning.current = true;
    try {
      await mutateAsync(input);
    } catch {
      // The page shows `error`.
    } finally {
      isRunning.current = false;
    }
  };
  return { ...mutation, mutate: (input: Input) => void mutate(input) };
}
