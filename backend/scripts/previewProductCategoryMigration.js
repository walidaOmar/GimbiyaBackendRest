import mongoose from "mongoose";
import { Product } from "../models/product.model.js";
import { Store } from "../models/store.model.js";
import { businessSectorForStore, validateClassification } from "../config/businessClassification.js";

const uri = process.env.MONGODB_URI_PRODUCTS_TEST;
if (!uri) throw new Error("Set MONGODB_URI_PRODUCTS_TEST to a local product test database URI");

const parsedUri = new URL(uri);
const database = decodeURIComponent(parsedUri.pathname.slice(1));
if (
  !["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol) ||
  !["localhost", "127.0.0.1", "::1"].includes(parsedUri.hostname) ||
  database !== "gimbiya_products_test"
) {
  throw new Error("MONGODB_URI_PRODUCTS_TEST must point to loopback/gimbiya_products_test");
}

try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const [products, stores] = await Promise.all([
    Product.find({}).select("category categorySlug subcategory store merchantId").lean(),
    Store.find({}).select("_id businessOwnerId businessSector businessType").lean(),
  ]);
  const storeById = new Map(stores.map((store) => [String(store._id), store]));
  const storeByOwner = new Map(stores.map((store) => [String(store.businessOwnerId), store]));
  const preview = new Map();

  for (const product of products) {
    const rawValue = product.category || product.categorySlug || "(missing)";
    const store = (product.store && storeById.get(String(product.store))) || storeByOwner.get(String(product.merchantId));
    const sector = store ? businessSectorForStore(store) : null;
    const existingSubcategory = product.subcategory;
    let proposed = null;
    let status = "UNMAPPED";

    if (sector && existingSubcategory && validateClassification(sector, rawValue, existingSubcategory).valid) {
      proposed = { category: rawValue, subcategory: existingSubcategory };
      status = "ALREADY_CANONICAL";
    }

    const key = JSON.stringify({ value: rawValue, sector, status, proposed });
    const row = preview.get(key) || { value: rawValue, sector, status, proposed, count: 0 };
    row.count += 1;
    preview.set(key, row);
  }

  const rows = [...preview.values()].sort((left, right) => left.value.localeCompare(right.value));
  console.log(JSON.stringify({
    mode: "PREVIEW_ONLY",
    database,
    productsScanned: products.length,
    proposedChanges: [],
    alreadyCanonical: rows.filter((row) => row.status === "ALREADY_CANONICAL"),
    unmappedValues: rows.filter((row) => row.status === "UNMAPPED"),
    writesPerformed: 0,
  }, null, 2));
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}