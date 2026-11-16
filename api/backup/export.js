"use strict";

// GET /api/backup/export — full store backup (admin only).
//   { version: 1, exportedAt, clients, applications, seq }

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
  var all = await store.getAll();
  respond.sendJson(res, 200, {
    version: 1,
    exportedAt: new Date().toISOString(),
    clients: all.clients,
    applications: all.applications,
    seq: all.seq
  });
};
