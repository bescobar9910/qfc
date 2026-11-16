"use strict";

// GET   /api/clients/[id] — single client (admin only)
// PATCH /api/clients/[id] — update status, docs, notes, contact fields
//
// Vercel maps the [id] segment into req.query.id. The same handler also
// accepts ?id=... so the route keeps working if the file is ever moved
// to a plain query-style endpoint.

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");
var clientFields = require("../lib/clientFields");

module.exports = async function (req, res) {
  var gate = auth.requireAdmin(req);
  if (!gate.ok) {
    respond.sendError(res, gate.status, gate.error);
    return;
  }
  var query = respond.readQuery(req);
  var id = query.id;
  if (!id) {
    respond.sendError(res, 400, "Client id is required.");
    return;
  }
  var client = await store.getClient(id);
  if (!client) {
    respond.sendError(res, 404, "Client not found.");
    return;
  }
  if (req.method === "GET") {
    respond.sendJson(res, 200, { client: client });
    return;
  }
  if (req.method === "PATCH") {
    var body = respond.readBody(req);
    if (body.__parseError) {
      respond.sendError(res, 400, "Request body must be valid JSON.");
      return;
    }
    var patched = clientFields.applyClientPatch(client, body);
    await store.putClient(patched.client);
    respond.sendJson(res, 200, { client: patched.client });
    return;
  }
  respond.requireMethod(req, res, ["GET", "PATCH"]);
};
