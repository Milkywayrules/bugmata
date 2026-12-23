import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Joins class names. Of two that set the same thing, the last one wins. */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
