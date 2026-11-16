"use strict";

// GET /api/public/application?app=QFC-1001&t=<token> — NO admin auth;
// token-gated. Returns only the fields the client needs to see:
//   { application: { id, status, prefill, product, amount, purpose,
//                    timeInBusiness, clientBiz, clientOwner } }
// A bad application id and a bad token both return the same 404, so a
// caller can never tell which half was wrong, and no other record,
// token, or secret is ever returned.

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["GET"])) return;
  var query = respond.readQuery(req);
  var appId = query.app;
  var token = query.t;
  var app = appId ? await store.getApplication(appId) : null;
  if (!app || !auth.tokenMatches(token, app.publicToken)) {
    respond.sendError(res, 404, "Application not found.");
    return;
  }
  respond.sendJson(res, 200, {
    application: {
      id: app.id,
      status: app.status,
      prefill: app.prefill,
      product: app.product,
      amount: app.amount,
      purpose: app.purpose,
      timeInBusiness: app.timeInBusiness,
      clientBiz: app.clientBiz,
      clientOwner: app.clientOwner
    }
  });
};
