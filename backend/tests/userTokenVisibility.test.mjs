import assert from "node:assert/strict";
import { User } from "../models/user.model.js";

const hiddenTokenFields = ["resetPasswordToken", "verificationToken"];

function assertTokensExcluded(query) {
  query._applyPaths();
  const projection = query.projection();
  for (const field of hiddenTokenFields) {
    assert.equal(projection[field], 0, `${field} must be excluded from query results`);
  }
}

for (const query of [
  User.findById("000000000000000000000000").select("-password"),
  User.find({}).select("-password"),
  User.findByIdAndUpdate("000000000000000000000000", {}, { new: true }).select("-password"),
]) {
  assertTokensExcluded(query);
}

const verificationQuery = User.findOne({ verificationToken: "123456" }).select("+verificationToken");
verificationQuery._applyPaths();
assert.notEqual(verificationQuery.projection().verificationToken, 0);

assert.equal(User.schema.path("resetPasswordToken").options.select, false);
assert.equal(User.schema.path("verificationToken").options.select, false);
assert.equal(User.schema.path("authVersion").options.default, 0);
assert.equal(User.schema.path("authVersion").options.min, 0);

console.log("user token visibility tests passed");
