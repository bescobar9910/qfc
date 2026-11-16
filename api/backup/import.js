"use strict";

// POST /api/backup/import — replace the store from a backup file (admin).
// The body is the backup JSON itself. It is fully validated first
// (structure, required fields, stored signature shapes); nothing is
// written when validation fails.

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");
var validate = require("../lib/validate");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["POST"])) return;
  var gate = auth.requireAdmin(req);
  if (!gate.ok) {
    respond.sendError(res, gate.status, gate.error);
    return;
  }
  var body = respond.readBody(req);
  if (body.__parseError) {
    respond.sendError(res, 400, "Request body must be valid JSON.");
    return;
  }
  var errors = validate.validateBackup(body);
  if (errors.length) {
    respond.sendError(res, 400, "Invalid backup: " + errors.join(" "));
    return;
  }
  var result = await store.replaceAll(body);
  respond.sendJson(res, 200, { ok: true, clients: result.clients, applications: result.applications });
};
