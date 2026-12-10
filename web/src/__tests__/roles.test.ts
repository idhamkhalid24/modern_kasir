import { describe, expect, it } from "vitest";
import { canAccessScreen, getDefaultScreenForRole, isAdminRole } from "../utils/roles";

describe("Multi-Device Role Access Permissions", () => {
  it("grants owner and manager full administrative access", () => {
    expect(isAdminRole("owner")).toBe(true);
    expect(isAdminRole("manager")).toBe(true);
    expect(canAccessScreen("owner", "reports")).toBe(true);
    expect(canAccessScreen("manager", "employees")).toBe(true);
  });

  it("restricts cashier from reports and inventory admin screens", () => {
    expect(isAdminRole("cashier")).toBe(false);
    expect(getDefaultScreenForRole("cashier")).toBe("pos");
    expect(canAccessScreen("cashier", "pos")).toBe(true);
    expect(canAccessScreen("cashier", "transactions")).toBe(true);
    expect(canAccessScreen("cashier", "shifts")).toBe(true);
    expect(canAccessScreen("cashier", "reports")).toBe(false);
    expect(canAccessScreen("cashier", "inventory")).toBe(false);
  });

  it("focuses warehouse staff on inventory and attendance", () => {
    expect(isAdminRole("warehouse")).toBe(false);
    expect(getDefaultScreenForRole("warehouse")).toBe("inventory");
    expect(canAccessScreen("warehouse", "inventory")).toBe(true);
    expect(canAccessScreen("warehouse", "employees")).toBe(true);
    expect(canAccessScreen("warehouse", "pos")).toBe(false);
    expect(canAccessScreen("warehouse", "reports")).toBe(false);
  });
});
