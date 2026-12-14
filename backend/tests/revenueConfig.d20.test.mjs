import assert from "node:assert/strict";
import { validateRevenueInput } from "../services/revenueConfig.service.js";
import { REVENUE_DEFAULTS } from "../utils/revenueCache.js";

const base = () => JSON.parse(JSON.stringify({ ...REVENUE_DEFAULTS, reason: "t" }));
const run = (mut) => { const i = base(); mut(i); return validateRevenueInput(i); };
const ok = (r) => r.errors.length === 0;

let r = validateRevenueInput(base());
assert.ok(ok(r), JSON.stringify(r));
r = run((i) => { i.splitReferred.platformReserve = 6; });
assert.ok(!ok(r), "referred split that adds up to 101 is rejected");
r = run((i) => { i.splitReferred = { affiliate: 50, platform: 20, merchant: 20, rider: 10 }; });
assert.ok(ok(r), "a four-key config saved before D20 still validates");
r = run((i) => { i.splitOrganic.stateWelfare = 5; });
assert.ok(!ok(r), "organic split that adds up to 105 is rejected");
console.log("revenue config tests passed");
