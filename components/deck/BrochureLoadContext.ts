"use client";

import { createContext } from "react";

// Context updates page contents without changing ReactPageFlip's child list.
// Changing that list on each turn makes the library rebuild its entire book.
export const BrochureLoadContext = createContext<{
  activeIndexes: ReadonlySet<number>;
  priorityIndexes: ReadonlySet<number>;
  onDecoded: (index: number) => void;
  onError: (index: number) => void;
} | null>(null);
