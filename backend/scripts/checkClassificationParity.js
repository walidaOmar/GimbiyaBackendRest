import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BUSINESS_CLASSIFICATION } from "../config/businessClassification.js";
import { normalizeClassification } from "../policy/classificationParity.v1.js";

const frontendPath = process.env.FRONTEND_CLASSIFICATION_MODULE;
if (!frontendPath) {
  throw new Error("Set FRONTEND_CLASSIFICATION_MODULE to the frontend classification module path.");
}

const frontendModule = await import(pathToFileURL(resolve(frontendPath)).href);
const frontendClassification = frontendModule.BUSINESS_CLASSIFICATION
  ?? frontendModule.default?.BUSINESS_CLASSIFICATION
  ?? frontendModule.default;
if (!frontendClassification || typeof frontendClassification !== "object") {
  throw new Error("Frontend module must export BUSINESS_CLASSIFICATION or a default classification.");
}

assert.deepEqual(
  normalizeClassification(frontendClassification),
  normalizeClassification(BUSINESS_CLASSIFICATION),
  "Frontend and backend business classifications differ"
);
console.log("frontend/backend business classifications match");