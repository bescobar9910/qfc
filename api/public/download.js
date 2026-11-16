"use strict";

// GET /api/public/download?app=QFC-1001&t=<token> — token-gated (no
// admin auth). Returns the signed application as a standalone printable
// HTML document. 404 for a bad application id, a bad token, or an
// application that is not signed yet (all three look the same).

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");
var render = require("../lib/render");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["GET"])) return;
  var query = respond.readQuery(req);
  var app = query.app ? await store.getApplication(query.app) : null;
  if (!app || !auth.tokenMatches(query.t, app.publicToken) || app.status !== "signed") {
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
