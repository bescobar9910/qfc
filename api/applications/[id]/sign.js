"use strict";

// POST /api/applications/[id]/sign — in-person signing (admin only).
//   body { signerName, title, signature: { method, data }, consent: true }
// Validates the signature server-side, marks the application signed,
// and marks the client file signed as well.

var respond = require("../../lib/respond");
var auth = require("../../lib/auth");
var store = require("../../lib/store");
var validate = require("../../lib/validate");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["POST"])) return;
  var gate = auth.requireAdmin(req);
  if (!gate.ok) {
    respond.sendError(res, gate.status, gate.error);
    return;
  }
  var id = respond.readQuery(req).id;
  if (!id) {
    respond.sendError(res, 400, "Application id is required.");
    return;
  }
  var app = await store.getApplication(id);
  if (!app) {
    respond.sendError(res, 404, "Application not found.");
    return;
  }
  var body = respond.readBody(req);
  if (body.__parseError) {
    respond.sendError(res, 400, "Request body must be valid JSON.");
    return;
  }
  if (body.consent !== true) {
    respond.sendError(res, 400, "Authorization consent is required to sign.");
    return;
  }
  var signerName = validate.cleanStr(body.signerName, 200);
  if (!signerName) {
    respond.sendError(res, 400, "Print full legal name is required.");
    return;
  }
  var sig = validate.validateSignature(body.signature, signerName);
  if (!sig.ok) {
    respond.sendError(res, 400, sig.error);
    return;
  }
  var now = new Date();
  app.status = "signed";
  app.signedAt = now.toISOString();
  app.signedName = signerName;
  app.signerTitle = validate.cleanStr(body.title, 100);
  app.sigType = sig.method;
  app.sigData = sig.data;
  await store.putApplication(app);

  var client = await store.getClient(app.clientId);
  if (client) {
    client.docs = client.docs || { statements: false, license: false, voided: false, signedApp: false };
    client.docs.signedApp = true;
    client.status = "Signed";
    await store.putClient(client);
  }
  respond.sendJson(res, 200, { application: app });
};
