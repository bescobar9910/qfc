"use strict";

// GET  /api/applications — { applications: [...] } newest first (admin)
// POST /api/applications — create an application for a client (admin)
//   body { clientId, amount, product, purpose, timeInBusiness }
//   returns { application, clientLink: "/apply.html?app=<id>&t=<token>" }

var crypto = require("crypto");
var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");
var validate = require("../lib/validate");

var PRODUCTS = ["Merchant Cash Advance", "Revenue-Based Funding", "Business Line of Credit", "Equipment Financing"];

module.exports = async function (req, res) {
  var gate = auth.requireAdmin(req);
  if (!gate.ok) {
    respond.sendError(res, gate.status, gate.error);
    return;
  }
  if (req.method === "GET") {
    var apps = await store.listApplications();
    respond.sendJson(res, 200, { applications: apps });
    return;
  }
  if (req.method === "POST") {
    var body = respond.readBody(req);
    if (body.__parseError) {
      respond.sendError(res, 400, "Request body must be valid JSON.");
      return;
    }
    if (!validate.isNonEmptyString(body.clientId)) {
      respond.sendError(res, 400, "clientId is required.");
      return;
    }
    var client = await store.getClient(body.clientId);
    if (!client) {
      respond.sendError(res, 404, "Client not found.");
      return;
    }
    var amount = validate.cleanNum(body.amount);
    if (!amount || amount <= 0) {
      respond.sendError(res, 400, "A funding amount greater than zero is required.");
      return;
    }
    var seq = await store.nextApplicationNumber();
    var id = "QFC-" + seq;
    var now = new Date().toISOString();
    var publicToken = crypto.randomBytes(24).toString("hex");
    var application = {
      id: id,
      clientId: client.id,
      amount: amount,
      product: PRODUCTS.indexOf(body.product) !== -1 ? body.product : "Merchant Cash Advance",
      purpose: validate.cleanStr(body.purpose, 500),
      timeInBusiness: validate.cleanStr(body.timeInBusiness, 100),
      status: "awaiting_signature",
      publicToken: publicToken,
      // Prefill snapshot: what the admin already knows, shown to the
      // client when they open their link.
      prefill: {
        biz: client.biz,
        owner: client.owner,
        email: client.email || "",
        phone: client.phone || "",
        state: client.state || "",
        industry: client.industry || "",
        revenue: client.revenue,
        amount: amount
      },
      clientBiz: client.biz,
      clientOwner: client.owner,
      formData: null,
      signedAt: null,
      signedName: null,
      signerTitle: null,
      sigType: null,
      sigData: null,
      createdAt: now,
      updatedAt: now
    };
    await store.putApplication(application);
    respond.sendJson(res, 201, {
      application: application,
      clientLink: "/apply.html?app=" + encodeURIComponent(id) + "&t=" + publicToken
    });
    return;
  }
  respond.requireMethod(req, res, ["GET", "POST"]);
};
