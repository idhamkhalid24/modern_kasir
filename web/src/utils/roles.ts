import type { AppScreen, UserRole } from "../types/pos";

export const ROLE_ALLOWED_SCREENS: Record<UserRole, AppScreen[]> = {
  owner: ["pos", "transactions", "inventory", "reports", "employees", "crm", "settings"],
  manager: ["pos", "transactions", "inventory", "reports", "employees", "crm", "settings"],
  cashier: ["pos", "transactions", "crm", "employees", "settings"],
  warehouse: ["inventory", "employees", "settings"],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  manager: "Manager",
  cashier: "Kasir",
  warehouse: "Gudang",
};

export function canAccessScreen(role: UserRole | undefined, screen: AppScreen): boolean {
  const effectiveRole: UserRole = role || "cashier";
  return ROLE_ALLOWED_SCREENS[effectiveRole].includes(screen);
}

export function getDefaultScreenForRole(role: UserRole | undefined): AppScreen {
  const effectiveRole: UserRole = role || "cashier";
  return ROLE_ALLOWED_SCREENS[effectiveRole][0];
}

export function isAdminRole(role: UserRole | undefined): boolean {
  return role === "owner" || role === "manager";
}

export interface RoleStatusBarAppearance {
  nativeColorHex: string;
  themeColor: string;
  lightIcons: boolean;
}

export const DEFAULT_THEME_COLOR = "#0f766e";
export const STAFF_STATUS_BAR_COLOR = "#FACC15";

export function getStatusBarAppearanceForRole(
  _role: UserRole | undefined,
): RoleStatusBarAppearance {
  return {
    nativeColorHex: STAFF_STATUS_BAR_COLOR,
    themeColor: STAFF_STATUS_BAR_COLOR,
    lightIcons: true,
  };
}

export const DEFAULT_ACTION_PIN = "123";

export function verifyActionPin(enteredPin: string, configuredPin?: string): boolean {
  const expected = (configuredPin || DEFAULT_ACTION_PIN).trim() || DEFAULT_ACTION_PIN;
  return enteredPin.trim() === expected;
}
