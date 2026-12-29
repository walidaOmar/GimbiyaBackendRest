import assert from "node:assert/strict";
import {
  BUSINESS_CLASSIFICATION,
  businessSectorForStore,
  validateClassification,
} from "../config/businessClassification.js";
import { normalizeClassification } from "../policy/classificationParity.v1.js";

assert.equal(businessSectorForStore({ businessSector: "retail", businessType: "manufacturer" }), "retail");
assert.equal(businessSectorForStore({ businessType: "wholesaler" }), "wholesale");
assert.equal(businessSectorForStore({ businessType: "service_provider" }), null);
assert.equal(businessSectorForStore({ businessSector: "unknown", businessType: "retailer" }), "retail");

for (const [sector, categories] of Object.entries(BUSINESS_CLASSIFICATION)) {
  for (const { name, subcategories } of categories) {
    assert.ok(subcategories.length > 0, `${sector}/${name} needs subcategories`);
    for (const subcategory of subcategories) {
      assert.equal(validateClassification(sector, name, subcategory).valid, true);
    }
  }
}

assert.equal(validateClassification("retail", "Bulk Food & Ingredient Distribution", "Grains & Commodity Wholesalers").valid, false);

const frontendClassification = Object.entries(BUSINESS_CLASSIFICATION).map(([sector, categories]) => ({
  sector: sector.toUpperCase(),
  categories,
}));
assert.deepEqual(
  normalizeClassification(frontendClassification),
  normalizeClassification(BUSINESS_CLASSIFICATION)
);

console.log("product classification tests passed");