"use strict";

// GET /api/applications/[id]/download — printable signed copy (admin only).
// Returns the signed application as a standalone printable HTML document.
// 404 when the application does not exist or is not signed yet.

var respond = require("../../lib/respond");
var auth = require("../../lib/auth");
var store = require("../../lib/store");
var render = require("../../lib/render");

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
  if (!app || app.status !== "signed") {
    respond.sendError(res, 404, "Signed application not found.");
    return;
  }
  var client = await store.getClient(app.clientId);
  var html = render.buildSignedHtml(app, client);
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Disposition", 'attachment; filename="' + app.id + '-signed-application.html"');
  res.end(html);
};
