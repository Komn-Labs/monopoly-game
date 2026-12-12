/** The nickname box of the home and invite pages: the name this browser used last, remembered as it is typed. */
import { useEffect, useState } from "react";
import { loadNickname, saveNickname } from "./rooms.js";

/** This browser's storage for the nickname; none (storage turned off) only means the name isn't remembered. */
const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function useNickname(): [string, (name: string) => void] {
  const [name, setName] = useState(() => loadNickname(storage()));
  useEffect(() => saveNickname(storage(), name), [name]);
  return [name, setName];
}
