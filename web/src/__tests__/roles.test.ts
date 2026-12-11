import { describe, expect, it } from "vitest";
import {
  canAccessScreen,
  DEFAULT_ACTION_PIN,
  DEFAULT_THEME_COLOR,
  getDefaultScreenForRole,
  getStatusBarAppearanceForRole,
  isAdminRole,
  STAFF_STATUS_BAR_COLOR,
  verifyActionPin,
} from "../utils/roles";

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

  it("verifies action PIN against default 123 or custom configured admin PIN", () => {
    expect(DEFAULT_ACTION_PIN).toBe("123");
    expect(verifyActionPin("123")).toBe(true);
    expect(verifyActionPin(" 123 ", "")).toBe(true);
    expect(verifyActionPin("999")).toBe(false);
    expect(verifyActionPin("4567", "4567")).toBe(true);
    expect(verifyActionPin("123", "4567")).toBe(false);
  });

  it("applies yellow status bar only for cashier and warehouse staff", () => {
    expect(getStatusBarAppearanceForRole(undefined)).toEqual({
      nativeColorHex: "",
      themeColor: DEFAULT_THEME_COLOR,
      lightIcons: false,
    });
    expect(getStatusBarAppearanceForRole("owner")).toEqual({
      nativeColorHex: "",
      themeColor: DEFAULT_THEME_COLOR,
      lightIcons: false,
    });
    expect(getStatusBarAppearanceForRole("manager")).toEqual({
      nativeColorHex: "",
      themeColor: DEFAULT_THEME_COLOR,
      lightIcons: false,
    });
    expect(getStatusBarAppearanceForRole("cashier")).toEqual({
      nativeColorHex: STAFF_STATUS_BAR_COLOR,
      themeColor: STAFF_STATUS_BAR_COLOR,
      lightIcons: true,
    });
    expect(getStatusBarAppearanceForRole("warehouse")).toEqual({
      nativeColorHex: STAFF_STATUS_BAR_COLOR,
      themeColor: STAFF_STATUS_BAR_COLOR,
      lightIcons: true,
    });
  });
});
