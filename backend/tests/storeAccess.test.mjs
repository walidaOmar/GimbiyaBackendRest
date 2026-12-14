import assert from "node:assert/strict";
import { canViewFullStore, publicStoreView, canListStaff, staffStateFilter, PUBLIC_STORE_FIELDS } from "../policy/storeAccess.v1.js";

const store = {
  _id: "s1", businessName: "Alhaji Stores", businessSector: "Retail", businessAddress: "Ado Bayero Mall, Kano", primaryState: "Ado bayero mall",
  verificationStatus: "VERIFIED", createdAt: "2026-01-01", nin: "12345678901", cacNumber: "RC1", tinNumber: "T1", homeAddress: "private", accountDetails: { accountNumber: "0123456789" },
  businessEmail: "a@b.c", businessPhone: "080", businessOwnerId: { _id: "owner1", email: "o@x.y", phone: "081" },
};
const user = (role, extra = {}) => ({ _id: "u-" + role, role, ...extra });

assert.ok(canViewFullStore(user("business_owner", { _id: "owner1" }), store));
assert.ok(canViewFullStore(user("business_owner", { _id: "owner1" }), { ...store, businessOwnerId: "owner1" }));
for (const role of ["super_admin", "ceo", "auditor"]) assert.ok(canViewFullStore(user(role), store), role);
assert.ok(canViewFullStore(user("developer_coordinator", { assignedState: "Ado bayero mall" }), store));

for (const u of [user("buyer"), user("affiliate"), user("business_owner", { _id: "other" }), user("delivery"), user("manager"), user("support"),
  user("developer_coordinator", { assignedState: "Sardauna market" }), user("developer_coordinator"), null]) assert.equal(canViewFullStore(u, store), false);

const pub = publicStoreView(store);
assert.deepEqual(Object.keys(pub).sort(), [...PUBLIC_STORE_FIELDS].sort());
for (const secret of ["nin", "cacNumber", "tinNumber", "homeAddress", "accountDetails", "businessEmail", "businessPhone", "businessOwnerId"]) assert.ok(!(secret in pub), secret);

for (const role of ["super_admin", "ceo", "developer_coordinator"]) assert.ok(canListStaff(user(role)));
for (const role of ["buyer", "affiliate", "business_owner", "delivery", "stock_manager", "manager", "auditor", "support"]) assert.equal(canListStaff(user(role)), false, role);
assert.equal(staffStateFilter(user("developer_coordinator", { assignedState: "Sardauna market" }), "Ado bayero mall"), "Sardauna market");
assert.equal(staffStateFilter(user("developer_coordinator"), "Ado bayero mall"), "__none__");
assert.equal(staffStateFilter(user("super_admin"), "Ado bayero mall"), "Ado bayero mall");
assert.equal(staffStateFilter(user("ceo"), undefined), null);
console.log("store access tests passed");
