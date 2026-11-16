"use strict";

// GET /api/applications/[id] — single application (admin only).
// Vercel maps the [id] segment into req.query.id; ?id=... also works.

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["GET"])) return;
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
  respond.sendJson(res, 200, { application: app });
};
