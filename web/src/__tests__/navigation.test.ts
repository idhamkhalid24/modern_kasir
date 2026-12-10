import { describe, expect, it } from "vitest";
import { popScreenHistory, pushScreenHistory } from "../hooks/useSwipeBack";
import type { AppScreen } from "../types/pos";

describe("Swipe Back Navigation Stack", () => {
  it("pushes distinct screens and avoids consecutive duplicates", () => {
    let stack: AppScreen[] = ["pos"];
    stack = pushScreenHistory(stack, "pos");
    expect(stack).toEqual(["pos"]);

    stack = pushScreenHistory(stack, "employees");
    stack = pushScreenHistory(stack, "settings");
    expect(stack).toEqual(["pos", "employees", "settings"]);
  });

  it("pops back to previous screen and stops cleanly at root", () => {
    const firstPop = popScreenHistory(["pos", "employees", "settings"]);
    expect(firstPop.targetScreen).toBe("employees");
    expect(firstPop.nextStack).toEqual(["pos", "employees"]);

    const secondPop = popScreenHistory(firstPop.nextStack);
    expect(secondPop.targetScreen).toBe("pos");
    expect(secondPop.nextStack).toEqual(["pos"]);

    const rootPop = popScreenHistory(secondPop.nextStack);
    expect(rootPop.targetScreen).toBeNull();
    expect(rootPop.nextStack).toEqual(["pos"]);
  });
});
