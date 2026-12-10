import type { AppScreen, UserRole } from "../types/pos";

export const ROLE_ALLOWED_SCREENS: Record<UserRole, AppScreen[]> = {
  owner: ["pos", "transactions", "inventory", "shifts", "reports", "employees", "crm", "settings"],
  manager: ["pos", "transactions", "inventory", "shifts", "reports", "employees", "crm", "settings"],
  cashier: ["pos", "transactions", "shifts", "crm", "employees", "settings"],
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
