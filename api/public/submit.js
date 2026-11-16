"use strict";

// POST /api/public/submit — the client finishing their application.
//   body { app, t, form: {...merchant application fields...},
//          signerName, signature: { method, data }, consent: true }
// Token-gated (no admin auth). The portal save is the primary path:
// the completed form + signature are stored on the application and the
// client file is marked signed. A best-effort email backup goes to the
// QFC inbox via FormSubmit, but a failed email never fails the
// submission — it is only logged server-side.
//
// NOTE: the FormSubmit one-time Activate Form click may not be done yet.
// That is expected; the portal save is what the admin relies on.

var respond = require("../lib/respond");
var auth = require("../lib/auth");
var store = require("../lib/store");
var validate = require("../lib/validate");

var FORMSUBMIT_URL = "https://formsubmit.co/ajax/customerservice@quickfundscapital.com";

async function emailBackup(app, client, form, signerName) {
  try {
    var address = [form.address, form.city, form.state, form.zip].filter(Boolean).join(", ");
    var res = await fetch(FORMSUBMIT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        _subject: "Signed QFC Application " + app.id + " — " + (form.biz || client.biz || ""),
        _template: "table",
        "Application": app.id,
        "Business": form.biz || client.biz || "",
        "Owner": form.owner || client.owner || "",
        "Email": form.email || client.email || "",
        "Phone": form.phone || client.phone || "",
        "Amount requested": app.amount,
        "Product": app.product,
        "Use of funds": form.purpose || app.purpose || "",
        "Business address": address || "",
        "EIN": form.ein || "",
        "Signed by": signerName,
        "Signed at": app.signedAt,
        "Note": "Client signed through their application link. The signed copy is saved in the QFC portal."
      })
    });
    if (!res.ok) console.error("[qfc] FormSubmit backup email failed for " + app.id + ": HTTP " + res.status);
  } catch (e) {
    console.error("[qfc] FormSubmit backup email failed for " + app.id + ": " + (e && e.message ? e.message : e));
  }
}

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["POST"])) return;
  var body = respond.readBody(req);
  if (body.__parseError) {
    respond.sendError(res, 400, "Request body must be valid JSON.");
    return;
  }
  var app = body.app ? await store.getApplication(body.app) : null;
  if (!app || !auth.tokenMatches(body.t, app.publicToken)) {
    respond.sendError(res, 404, "Application not found.");
    return;
  }
  if (body.consent !== true) {
    respond.sendError(res, 400, "Authorization consent is required to sign.");
    return;
  }
  var cleaned = validate.cleanForm(body.form);
  if (cleaned.errors.length) {
    respond.sendError(res, 400, cleaned.errors.join(" "));
    return;
  }
  var form = cleaned.form;
  var signerName = validate.cleanStr(body.signerName, 200) || validate.cleanStr(form.signerName, 200) || form.owner;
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
  app.signerTitle = validate.cleanStr(form.title, 100);
  app.sigType = sig.method;
  app.sigData = sig.data;
  app.formData = form;
  if (form.amount) app.amount = form.amount;
  if (form.purpose) app.purpose = form.purpose;
  await store.putApplication(app);

  var client = await store.getClient(app.clientId);
  if (client) {
    if (form.biz) client.biz = form.biz;
    if (form.owner) client.owner = form.owner;
    if (form.email) client.email = form.email;
    if (form.phone) client.phone = form.phone;
    if (form.state) {
      client.state = form.state;
      client.statementsRequired = (form.state === "CA" || form.state === "NY") ? 4 : 3;
    }
    if (form.industry) client.industry = form.industry;
    if (form.revenue) client.revenue = form.revenue;
    if (form.amount) client.amount = form.amount;
    client.docs = client.docs || { statements: false, license: false, voided: false, signedApp: false };
    client.docs.signedApp = true;
    client.status = "Signed";
    await store.putClient(client);
  }

  // Best-effort email backup — never blocks or fails the submission.
  await emailBackup(app, client || {}, form, signerName);

  respond.sendJson(res, 200, { ok: true, signedAt: app.signedAt });
};
