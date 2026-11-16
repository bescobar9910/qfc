"use strict";

// Client-record helpers shared by the client endpoints.
//
// Document checklist rule (same as the reference portal): bank
// statements cover 3 months normally, 4 months when the client is in
// California (CA) or New York (NY).

var crypto = require("crypto");
var validate = require("./validate");

var STATUSES = ["New Lead", "Documents Pending", "In Review", "Application Sent", "Signed", "Funded"];

function statementsRequired(state) {
  var s = String(state || "").trim().toUpperCase();
  return (s === "CA" || s === "NY") ? 4 : 3;
}

function newClientId() {
  return "c_" + crypto.randomBytes(6).toString("hex");
}

// Build a client record from a create request body. Returns
// { client } or { error }.
function buildClient(body) {
  var biz = validate.cleanStr(body.biz, 200);
  var owner = validate.cleanStr(body.owner, 200);
  if (!biz) return { error: "Business name is required." };
  if (!owner) return { error: "Owner full name is required." };
  var now = new Date().toISOString();
  var state = validate.cleanStr(body.state, 2).toUpperCase();
  var client = {
    id: newClientId(),
    biz: biz,
    owner: owner,
    email: validate.cleanStr(body.email, 200),
    phone: validate.cleanStr(body.phone, 50),
    state: state,
    industry: validate.cleanStr(body.industry, 200),
    revenue: validate.cleanNum(body.revenue),
    amount: validate.cleanNum(body.amount),
    status: STATUSES.indexOf(body.status) !== -1 ? body.status : "New Lead",
    notes: validate.cleanStr(body.notes, 2000),
    docs: { statements: false, license: false, voided: false, signedApp: false },
    statementsRequired: statementsRequired(state),
    createdAt: now,
    updatedAt: now
  };
  return { client: client };
}

// Apply a PATCH body to an existing client. Only known fields are
// accepted; docs merges per-key and only accepts real booleans.
// Returns { client } or { error }.
function applyClientPatch(client, body) {
  if (typeof body.status === "string" && STATUSES.indexOf(body.status) !== -1) {
    client.status = body.status;
  }
  ["biz", "owner", "email", "phone", "industry", "notes"].forEach(function (key) {
    if (typeof body[key] === "string") {
      var v = validate.cleanStr(body[key], key === "notes" ? 2000 : 200);
      if (key === "biz" || key === "owner") {
        if (v) client[key] = v; // required fields can never be blanked
      } else {
        client[key] = v;
      }
    }
  });
  if (typeof body.state === "string") {
    client.state = validate.cleanStr(body.state, 2).toUpperCase();
    client.statementsRequired = statementsRequired(client.state);
  }
  ["revenue", "amount"].forEach(function (key) {
    if (body[key] !== undefined) client[key] = validate.cleanNum(body[key]);
  });
  if (body.docs && typeof body.docs === "object" && !Array.isArray(body.docs)) {
    ["statements", "license", "voided", "signedApp"].forEach(function (key) {
      if (typeof body.docs[key] === "boolean") client.docs[key] = body.docs[key];
    });
  }
  return { client: client };
}

module.exports = {
  STATUSES: STATUSES,
  statementsRequired: statementsRequired,
  buildClient: buildClient,
  applyClientPatch: applyClientPatch
};
