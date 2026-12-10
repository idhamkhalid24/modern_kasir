import { describe, expect, it } from "vitest";
import {
  popScreenHistory,
  pushScreenHistory,
  resolveDrawerMenuNavigate,
} from "../hooks/useSwipeBack";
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

  it("replaces drawer overlay instead of firing back when choosing a new screen from drawer", () => {
    const plan = resolveDrawerMenuNavigate({
      historyStack: ["pos", "transactions"],
      nextScreen: "inventory",
      menuOpen: true,
      historyOverlayIsDrawer: true,
    });
    expect(plan.nextMenuOpen).toBe(false);
    expect(plan.nextStack).toEqual(["pos", "transactions", "inventory"]);
    expect(plan.historyAction).toBe("replace_drawer_with_screen");
  });

  it("pops drawer cleanly without changing stack when tapping active screen inside drawer", () => {
    const plan = resolveDrawerMenuNavigate({
      historyStack: ["pos", "transactions"],
      nextScreen: "transactions",
      menuOpen: true,
      historyOverlayIsDrawer: true,
    });
    expect(plan.nextMenuOpen).toBe(false);
    expect(plan.nextStack).toEqual(["pos", "transactions"]);
    expect(plan.historyAction).toBe("pop_drawer");
  });
});
