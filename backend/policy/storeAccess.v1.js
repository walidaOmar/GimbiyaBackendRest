export const HQ_ROLES = ["super_admin", "ceo", "auditor"];
export const STAFF_DIRECTORY_ROLES = ["super_admin", "ceo", "developer_coordinator"];

export const PUBLIC_STORE_FIELDS = [
  "_id", "businessName", "businessSector", "businessAddress", "primaryState", "verificationStatus", "createdAt",
];

const idOf = (value) => String(value?._id ?? value ?? "");

export function canViewFullStore(user, store) {
  if (!user || !store) return false;
  if (HQ_ROLES.includes(user.role)) return true;
  const ownerId = idOf(store.businessOwnerId);
  if (ownerId && ownerId === idOf(user._id)) return true;
  return user.role === "developer_coordinator" && Boolean(user.assignedState) && user.assignedState === store.primaryState;
}

export function publicStoreView(store) {
  const out = {};
  for (const key of PUBLIC_STORE_FIELDS) if (store?.[key] !== undefined) out[key] = store[key];
  return out;
}

export const canListStaff = (user) => Boolean(user) && STAFF_DIRECTORY_ROLES.includes(user.role);

export function staffStateFilter(user, requestedState) {
  if (user?.role === "developer_coordinator") return user.assignedState || "__none__";
  return requestedState || null;
}
