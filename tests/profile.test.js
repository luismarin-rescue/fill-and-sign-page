import test from "node:test";
import assert from "node:assert/strict";
import { profileError, profileErrors, cleanProfile, capitalize, cellDigits, showCell, cleanZip, initialsOf, oneLineAddress, autoFromProfile } from "../js/profile-rules.js";

const good = { first: "luis", middle: "d", last: "marin", email: " Luis@Example.COM ", cell: "713.555.1234",
  address1: "10333 Harwin Dr", address2: "", city: "houston", state: "tx", zip: "770361234" };

test("a complete profile passes and is cleaned", () => {
  assert.deepEqual(profileErrors(good), {});
  assert.deepEqual(cleanProfile(good), { first: "Luis", middle: "D", last: "Marin", email: "luis@example.com", cell: "7135551234",
    address1: "10333 Harwin Dr", address2: "", city: "Houston", state: "TX", zip: "77036-1234" });
});

test("names", () => {
  assert.equal(capitalize("mcDonald o'neil-smith"), "McDonald O'Neil-Smith");
  assert.equal(capitalize("josé maría"), "José María");
  assert.equal(profileError("first", ""), "err_required");
  assert.equal(profileError("last", "Sm1th"), "pe_name");
  assert.equal(profileError("last", "St. John"), null);
});

test("middle name: type it or check 'no middle name'", () => {
  assert.equal(profileError("middle", ""), "pe_middle");
  assert.equal(profileError("middle", "", { noMiddle: true }), null);
  assert.equal(cleanProfile({ ...good, middle: "X" }, { noMiddle: true }).middle, "");
});

test("email, cell, state, ZIP", () => {
  assert.equal(profileError("email", "luis@"), "err_email");
  assert.equal(cellDigits("+1 (713) 555-1234"), "7135551234");
  assert.equal(profileError("cell", "555-1234"), "err_phone");
  assert.equal(showCell("7135551234"), "(713) 555-1234");
  assert.equal(profileError("state", "Texas"), "pe_state");
  assert.equal(profileError("state", "tx"), null);
  assert.equal(cleanZip("77036 "), "77036");
  assert.equal(profileError("zip", "7703"), "pe_zip");
  assert.equal(profileError("zip", "77036-12"), "pe_zip");
  assert.equal(profileError("address1", ""), "err_required");
  assert.equal(profileError("address2", ""), null);
});

test("initials and address line", () => {
  assert.equal(initialsOf({ first: "Luis", middle: "D", last: "Marin" }), "LDM");
  assert.equal(initialsOf({ first: "Ana", middle: "", last: "Ruiz" }), "AR");
  assert.equal(oneLineAddress({ ...cleanProfile(good), address2: "Ste 4" }), "10333 Harwin Dr, Ste 4, Houston, TX 77036-1234");
});

test("auto boxes from the profile", () => {
  const boxes = ["name", "full_name", "phone", "address", "city", "state", "zip", "full_address", "text"].map((type, i) => ({ key: `B${i}`, type, assignee: "signer1" }));
  boxes.push({ key: "Other", type: "name", assignee: "signer2" });
  const v = autoFromProfile(boxes, "signer1", good);
  assert.deepEqual(v, { B0: "Luis Marin", B1: "Luis D Marin", B2: "7135551234", B3: "10333 Harwin Dr", B4: "Houston", B5: "TX", B6: "77036-1234",
    B7: "10333 Harwin Dr, Houston, TX 77036-1234" });
});
