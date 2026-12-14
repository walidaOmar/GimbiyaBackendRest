import assert from "node:assert/strict";
import { listedPriceKobo, buildOrderBreakdown, entitlementsForGroup, MARKET_NODES } from "../policy/pricing.v1.js";
import { REVENUE_DEFAULTS } from "../utils/revenueCache.js";

const cfg = { ...REVENUE_DEFAULTS };
const legacy = { ...REVENUE_DEFAULTS, splitReferred: { affiliate: 50, platform: 20, merchant: 20, rider: 10 }, splitOrganic: { affiliate: 0, platform: 30, merchant: 60, rider: 10 } };
const line = (base, listed, q = 1, m = "m1") => ({ merchantId: m, quantity: q, baseUnitKobo: base, listedUnitKobo: listed });

assert.deepEqual(REVENUE_DEFAULTS.splitReferred, { affiliate: 40, platform: 30, merchant: 10, rider: 10, stateWelfare: 5, platformReserve: 5 });
assert.deepEqual(REVENUE_DEFAULTS.splitOrganic, { affiliate: 0, platform: 30, merchant: 60, rider: 10, stateWelfare: 0, platformReserve: 0 });

{
  const { groups } = buildOrderBreakdown({ config: cfg, productLines: [line(1000000, 1100000)], affiliateId: "aff" });
  const s = groups[0].split;
  assert.equal(groups[0].poolKobo, 100000);
  assert.deepEqual([s.affiliate, s.platform, s.merchant, s.rider, s.stateWelfare, s.platformReserve], [40000, 30000, 10000, 10000, 5000, 5000]);
}

{
  const { groups } = buildOrderBreakdown({ config: cfg, productLines: [line(1000000, 1100000)] });
  const s = groups[0].split;
  assert.deepEqual([s.affiliate, s.platform, s.merchant, s.rider, groups[0].stateWelfareKobo, groups[0].reserveKobo], [0, 30000, 60000, 10000, 0, 0]);
}

{
  const { groups } = buildOrderBreakdown({ config: legacy, productLines: [line(1000000, 1100000)], affiliateId: "aff" });
  assert.deepEqual([groups[0].split.affiliate, groups[0].split.platform, groups[0].split.merchant, groups[0].split.rider], [50000, 20000, 20000, 10000]);
  assert.equal(groups[0].stateWelfareKobo, 0);
  assert.equal(groups[0].reserveKobo, 0);
}

{
  const { groups } = buildOrderBreakdown({ config: cfg, productLines: [line(1000000, 1100000)], affiliateId: null });
  assert.equal(groups[0].stateWelfareKobo, 0);
}

let seed = 11;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let n = 0; n < 2000; n++) {
  const productLines = [...Array(1 + Math.floor(rnd() * 3))].flatMap((_, m) => [...Array(1 + Math.floor(rnd() * 3))].map(() => {
    const base = 1 + Math.floor(rnd() * 5e6);
    return line(base, listedPriceKobo(base, [2.5, 3, 4.5, 5, 5.5][Math.floor(rnd() * 5)]), 1 + Math.floor(rnd() * 9), "m" + m);
  }));
  const serviceLines = [...Array(Math.floor(rnd() * 3))].map((_, i) => ({ providerId: "s" + i, priceKobo: 1 + Math.floor(rnd() * 2e6) }));
  const aff = rnd() > 0.5 ? "aff" : null;
  const node = MARKET_NODES[Math.floor(rnd() * 3)];
  for (const config of [cfg, legacy]) {
    const { groups, totals } = buildOrderBreakdown({ config, productLines, serviceLines, affiliateId: aff });
    for (const g of groups) {
      const parts = g.split.affiliate + g.split.platform + g.split.merchant + g.split.rider + (g.split.stateWelfare || 0) + (g.split.platformReserve || 0);
      assert.equal(parts, g.poolKobo, "split parts add up to the pool");
      const rows = entitlementsForGroup(g, { affiliateId: aff, riderId: rnd() > 0.5 ? "r" : null, accountState: node });
      assert.equal(rows.reduce((s, r) => s + r.amountKobo, 0), g.customerKobo, "credits add up to what the customer paid");
      assert.ok(rows.every((r) => r.amountKobo > 0 && Number.isInteger(r.amountKobo)));
      const welfare = rows.filter((r) => r.kind === "STATE_WELFARE");
      assert.ok(welfare.every((r) => r.accountState === node && r.userId === null));
    }
    assert.equal(groups.reduce((s, g) => s + g.customerKobo, 0), totals.grossTotalKobo);
  }
}

{
  const { groups } = buildOrderBreakdown({ config: cfg, productLines: [line(1000000, 1100000)], affiliateId: "aff" });
  const rows = entitlementsForGroup(groups[0], { affiliateId: "aff", riderId: "r", accountState: "Global" });
  assert.ok(!rows.some((r) => r.kind === "STATE_WELFARE"));
  assert.equal(rows.find((r) => r.kind === "PLATFORM_RESERVE").amountKobo, 10000);
}

{
  const { groups } = buildOrderBreakdown({ config: cfg, productLines: [line(1000000, 1100000)], affiliateId: "aff" });
  const rows = entitlementsForGroup(groups[0], { affiliateId: "aff", riderId: "r", accountState: "Sardauna market" });
  assert.deepEqual(rows.filter((r) => r.kind === "STATE_WELFARE").map((r) => r.accountState), ["Sardauna market"]);
}
console.log("D20 pricing tests passed");
