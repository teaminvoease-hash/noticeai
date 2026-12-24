const { test } = require("node:test");
const assert = require("node:assert/strict");
// Isolated resolver test, without any database or live gateway.
const Module = require("node:module");
const path = require("node:path");
const filename = path.resolve(__dirname, "../server/src/services/pricing.js");
const original = Module._load;
let rows = [];
Module._load = function(request, parent, ...args) {
  if (request === "../models/adminPayment.model" && parent?.filename === filename)
    return {AdminPayment: {find(filter) {
      const found = rows.filter(row => row.paymentScope === filter.paymentScope &&
        (!filter.clientId || row.clientId === filter.clientId) && filter.status.$in.includes(row.status));
      return {sort() {return this;}, session() {return this;}, async lean() {return found;}};
    }}};
  return original.call(this, request, parent, ...args);
};
const {priceFor, validPrice, DEFAULT_NOTICE_FEE} = require(filename);
Module._load = original;
test("pricing fallback, valid global, client and matter override precedence", async () => {
  assert.equal(await priceFor("c1"), DEFAULT_NOTICE_FEE);
  rows = [
    {paymentScope:"global", status:"verified", totalAmount:0},
    {paymentScope:"global", status:"verified", totalAmount:1400},
    {paymentScope:"per_client", clientId:"c1", status:"pending", totalAmount:500},
    {paymentScope:"per_client", clientId:"c1", status:"active", totalAmount:700},
  ];
  assert.equal(await priceFor("c1"),700);
  assert.equal(await priceFor("c2"),1400);
  assert.equal(await priceFor("c1",{clientId:"c1",priceOverride:950}),950);
  assert.equal(await priceFor("c1",{clientId:"c2",priceOverride:950}),700);
  assert.equal(await priceFor("c1",{clientId:"c1",priceOverride:0}),700);
  assert.equal(await priceFor(),1400);
});
test("reject invalid and fractional paise prices", () => {
  for (const value of [0,-1,NaN,Infinity,"1200",1.001,1e15,null]) assert.equal(validPrice(value),false);
  for (const value of [0.01, 1200, 1350.55]) assert.equal(validPrice(value),true);
});
