import { describe, expect, it } from "vitest";
import { SEAT_KEPT_MS, seatStorage } from "./seatStorage.js";

const plain = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

describe("the app's seat storage", () => {
  it("has the seat when the app opens again, until it is too old", () => {
    const phone = plain();
    seatStorage(phone, () => 1000).setItem("seat", "Ann's");
    expect(seatStorage(phone, () => 1000 + SEAT_KEPT_MS).getItem("seat")).toBe("Ann's");
    expect(seatStorage(phone, () => 1001 + SEAT_KEPT_MS).getItem("seat")).toBeNull();
    expect(phone.items.size).toBe(0);
  });

  it("counts from the last move, not from when the seat was taken", () => {
    const phone = plain();
    seatStorage(phone, () => 0).setItem("seat", "first");
    seatStorage(phone, () => SEAT_KEPT_MS).setItem("seat", "later");
    expect(seatStorage(phone, () => SEAT_KEPT_MS * 2).getItem("seat")).toBe("later");
  });

  it("forgets a seat that was left", () => {
    const phone = plain();
    const storage = seatStorage(phone);
    storage.setItem("seat", "Ann's");
    storage.removeItem("seat");
    expect(storage.getItem("seat")).toBeNull();
    expect(phone.items.size).toBe(0);
  });
});
