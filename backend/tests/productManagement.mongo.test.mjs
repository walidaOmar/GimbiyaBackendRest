import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { User } from "../models/user.model.js";
import { Store } from "../models/store.model.js";
import { Product } from "../models/product.model.js";
import { Cart, CartItem } from "../models/cart.model.js";
import { Order } from "../models/order.model.js";
import {
  archiveProduct,
  getCatalog,
  getMerchantProductCategories,
  getProduct,
  publishListing,
  updateProduct,
} from "../controllers/product.controller.js";
import { addToCartV2, checkoutV2 } from "../controllers/cartV2.controller.js";
import { checkout } from "../controllers/order.controller.js";
import { getOrderByRefV2 } from "../controllers/orderV2.controller.js";
import { BUSINESS_CLASSIFICATION } from "../config/businessClassification.js";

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

const suffix = crypto.randomUUID();
const emailPrefix = `product-test-${suffix}`;
const ownerIds = [];
const buyerIds = [];
const orderRefs = [];

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const call = async (handler, req) => {
  const res = response();
  await handler(req, res);
  return res;
};

async function createOwner(label, businessType, businessSector) {
  const owner = await User.create({
    email: `${emailPrefix}-${label}@example.test`, password: "test-password",
    name: `Product Test ${label}`, role: "business_owner", isVerified: true,
  });
  ownerIds.push(owner._id);
  await Store.create({
    businessName: `Product Test Store ${label}`,
    businessEmail: `${emailPrefix}-${label}@store.example.test`,
    nin: "12345678901", cacNumber: `RC-${suffix}-${label}`, tinNumber: `TIN-${suffix}-${label}`,
    businessAddress: "Test address", homeAddress: "Test home address",
    businessOwnerId: owner._id, onboardedBy: owner._id,
    verificationStatus: "VERIFIED", primaryState: "Ado bayero mall",
    businessType, businessSector,
  });
  return owner;
}

let completed = false;
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const owner = await createOwner("owner", "retailer", "retail");
  const otherOwner = await createOwner("other", "wholesaler", "wholesale");
  const buyer = await User.create({
    email: `${emailPrefix}-buyer@example.test`, password: "test-password",
    name: "Product Test Buyer", role: "buyer", isVerified: true,
  });
  buyerIds.push(buyer._id);

  const options = await call(getMerchantProductCategories, { userId: String(owner._id) });
  assert.equal(options.statusCode, 200);
  assert.equal(options.body.sector, "retail");
  assert.deepEqual(options.body.categories, BUSINESS_CLASSIFICATION.retail);

  const category = BUSINESS_CLASSIFICATION.retail[0];
  const created = await call(publishListing, {
    userId: String(owner._id),
    body: {
      name: "Test pantry listing", descriptionText: "Before edit", initialStock: 7,
      basePriceKobo: 10000, category: category.name, subcategory: category.subcategories[0],
      imageUrls: ["https://example.test/one.jpg"], unit: "box", businessSector: "wholesale",
    },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.body.category, category.name);
  assert.equal(created.body.subcategory, category.subcategories[0]);
  const product = await Product.findById(created.body.productId);
  assert.ok(product);

  const invalidCategory = BUSINESS_CLASSIFICATION.wholesale[0];
  const invalidCreate = await call(publishListing, {
    userId: String(owner._id),
    body: {
      name: "Invalid sector listing", initialStock: 1, basePriceKobo: 10000,
      category: invalidCategory.name, subcategory: invalidCategory.subcategories[0],
      businessSector: "wholesale",
    },
  });
  assert.equal(invalidCreate.statusCode, 400);
  assert.equal(invalidCreate.body.message, "Invalid category or subcategory for your verified store's business sector.");

  const marketplace = await call(getCatalog, {
    query: { category: category.name, assignedState: "Ado bayero mall" },
  });
  assert.equal(marketplace.statusCode, 200);
  assert.ok(marketplace.body.products.some((item) => String(item._id) === String(product._id)));

  const read = await call(getProduct, { params: { id: String(product._id) }, userId: String(owner._id) });
  assert.equal(read.statusCode, 200);
  assert.equal(read.body.product.subcategory, category.subcategories[0]);

  const nextCategory = BUSINESS_CLASSIFICATION.retail[1];
  const beforeEdit = { priceKobo: product.priceKobo, stock: product.stock, merchantId: String(product.merchantId) };
  const edited = await call(updateProduct, {
    params: { id: String(product._id) }, userId: String(owner._id),
    body: {
      name: "Edited pantry listing", descriptionText: "After edit",
      imageUrls: ["https://example.test/two.jpg"], category: nextCategory.name,
      subcategory: nextCategory.subcategories[0], unit: "pack",
    },
  });
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.body.product.name, "Edited pantry listing");
  const afterEdit = await Product.findById(product._id).lean();
  assert.equal(afterEdit.priceKobo, beforeEdit.priceKobo);
  assert.equal(afterEdit.stock, beforeEdit.stock);
  assert.equal(String(afterEdit.merchantId), beforeEdit.merchantId);

  const crossMerchantEdit = await call(updateProduct, {
    params: { id: String(product._id) }, userId: String(otherOwner._id), body: { name: "Unauthorized change" },
  });
  assert.equal(crossMerchantEdit.statusCode, 404);
  const crossMerchantArchive = await call(archiveProduct, {
    params: { id: String(product._id) }, userId: String(otherOwner._id), body: {},
  });
  assert.equal(crossMerchantArchive.statusCode, 404);

  const addedToCart = await call(addToCartV2, {
    userId: String(buyer._id), body: { productId: String(product._id), quantity: 1 },
  });
  assert.equal(addedToCart.statusCode, 200);

  const orderRef = `PRODUCT-TEST-${suffix}`;
  orderRefs.push(orderRef);
  await Order.create({
    orderRef, buyerId: buyer._id, merchantId: owner._id,
    items: [{ productId: product._id, productName: "Edited pantry listing", quantity: 1, unitPriceKobo: product.priceKobo, subtotalKobo: product.priceKobo }],
    grossTotalKobo: product.priceKobo, platformFeeKobo: 0, merchantNetKobo: product.priceKobo,
    shippingAddress: "Test delivery address", assignedState: "Ado bayero mall", isMultiMerchant: true,
  });

  const archived = await call(archiveProduct, {
    params: { id: String(product._id) }, userId: String(owner._id), body: {},
  });
  assert.equal(archived.statusCode, 200);
  assert.equal(archived.body.isActive, false);
  assert.equal(await Product.countDocuments({ _id: product._id }), 1);

  const archivedCatalog = await call(getCatalog, { query: { category: nextCategory.name } });
  assert.equal(archivedCatalog.body.products.some((item) => String(item._id) === String(product._id)), false);
  const archivedRead = await call(getProduct, { params: { id: String(product._id) }, userId: String(owner._id) });
  assert.equal(archivedRead.statusCode, 404);

  const addArchived = await call(addToCartV2, {
    userId: String(buyer._id), body: { productId: String(product._id), quantity: 1 },
  });
  assert.equal(addArchived.statusCode, 404);
  assert.equal(addArchived.body.message, "Product not found or unavailable");

  const checkoutArchivedV2 = await call(checkoutV2, {
    userId: String(buyer._id), body: { shippingAddress: "Test delivery address" },
  });
  assert.equal(checkoutArchivedV2.statusCode, 409);
  assert.equal(checkoutArchivedV2.body.code, "CART_ISSUES");
  assert.match(checkoutArchivedV2.body.message, /No longer available/);

  const checkoutArchivedLegacy = await call(checkout, {
    userId: String(buyer._id),
    body: { cartItems: [{ productId: String(product._id), quantity: 1 }], shippingAddress: "Test delivery address" },
  });
  assert.equal(checkoutArchivedLegacy.statusCode, 400);
  assert.equal(checkoutArchivedLegacy.body.message, "One or more products are unavailable");

  const orderRead = await call(getOrderByRefV2, {
    params: { orderRef }, userId: String(buyer._id),
  });
  assert.equal(orderRead.statusCode, 200);
  assert.equal(orderRead.body.data.items[0].productName, "Edited pantry listing");
  completed = true;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await Promise.all([
      CartItem.deleteMany({ userId: { $in: buyerIds } }),
      Cart.deleteMany({ userId: { $in: buyerIds } }),
      Order.deleteMany({ orderRef: { $in: orderRefs } }),
      Product.deleteMany({ merchantId: { $in: ownerIds } }),
      Store.deleteMany({ businessOwnerId: { $in: ownerIds } }),
      User.deleteMany({ _id: { $in: [...ownerIds, ...buyerIds] } }),
    ]);
    await mongoose.disconnect();
  }
}

if (completed) console.log("product management MongoDB integration tests passed");