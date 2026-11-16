"use strict";

// GET  /api/clients — { clients: [...] } newest first (admin only)
// POST /api/clients — create a client file (admin only)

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
  if (req.method === "GET") {
    var clients = await store.listClients();
    respond.sendJson(res, 200, { clients: clients });
    return;
  }
  if (req.method === "POST") {
    var body = respond.readBody(req);
    if (body.__parseError) {
      respond.sendError(res, 400, "Request body must be valid JSON.");
      return;
    }
    var built = clientFields.buildClient(body);
    if (built.error) {
      respond.sendError(res, 400, built.error);
      return;
    }
    await store.putClient(built.client);
    respond.sendJson(res, 201, { client: built.client });
    return;
  }
  respond.requireMethod(req, res, ["GET", "POST"]);
};
