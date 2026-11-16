"use strict";

// Builds the standalone printable signed-application HTML document
// served by both download endpoints (admin + token-gated public).
// Every user-supplied value is HTML-escaped before it is inserted.
// The signature is shown as the drawn PNG image (escaped data URL) or
// as the typed name in a script style.

var validate = require("./validate");
var esc = validate.esc;

var AUTH_TEXT_1 = "By signing below, the business owner authorizes Quick Funds Capital LLC and its funding partners to obtain and review business and personal credit information, bank statements, and other records needed to evaluate this application, and to contact the business about funding options.";
var AUTH_TEXT_2 = "The owner confirms that the information provided is true and complete, that the business is operating and in good standing, and that any funding obtained will be used for business purposes only. Signing electronically carries the same effect as a handwritten signature for this application.";
var AUTH_TEXT_3 = "This application is a request for funding evaluation. Final amounts, rates, and terms are set in the funding agreement provided after approval.";

function fmtMoney(n) {
  if (n === null || n === undefined || n === "" || isNaN(Number(n))) return "—";
  return "$" + Number(n).toLocaleString("en-US");
}

function row(label, value) {
  if (value === null || value === undefined || value === "") return "";
  return "<tr><th>" + esc(label) + "</th><td>" + esc(value) + "</td></tr>";
}

function buildSignedHtml(app, client) {
  var c = client || {};
  var fd = app.formData || {};
  var address = [fd.address, fd.city, fd.state, fd.zip].filter(Boolean).join(", ");
  var ownerAddress = [fd.ownerAddress, fd.ownerCity, fd.ownerState, fd.ownerZip].filter(Boolean).join(", ");

  var sigVisual = "";
  if (app.sigType === "draw" && app.sigData) {
    sigVisual = '<img src="' + esc(app.sigData) + '" alt="Signature" style="max-height:64px;max-width:100%">';
  } else {
    sigVisual = '<span style="font-family:\'Brush Script MT\',\'Segoe Script\',cursive;font-size:38px;color:#173a5e;line-height:1">' + esc(app.signerName || "") + "</span>";
  }
  var sigCaption = "Signed electronically by " + (app.signerName || "") +
    (app.signerTitle ? ", " + app.signerTitle : "") +
    (app.signedAt ? " · " + app.signedAt : "");

  var rows = "";
  rows += row("Business name", c.biz || fd.biz);
  rows += row("DBA / trade name", fd.dba);
  rows += row("Business type", fd.entity);
  rows += row("Business address", address);
  rows += row("Business phone", fd.bizPhone || c.phone);
  rows += row("Federal Tax ID / EIN", fd.ein);
  rows += row("Date business started", fd.startDate);
  rows += row("Industry", fd.industry || c.industry);
  rows += row("Business website", fd.website);
  rows += row("Owns real estate", fd.realEstate);
  rows += row("Owner", c.owner || fd.owner);
  rows += row("Owner title", fd.title || app.signerTitle);
  rows += row("Ownership", fd.ownership ? fd.ownership + "%" : "");
  rows += row("Owner home address", ownerAddress);
  rows += row("Contact", [c.email || fd.email, c.phone || fd.phone].filter(Boolean).join(" · "));
  rows += row("Product", app.product);
  rows += "<tr><th>Amount requested</th><td><strong>" + esc(fmtMoney(app.amount)) + "</strong></td></tr>";
  rows += row("Use of funds", app.purpose || fd.purpose);
  rows += row("Time in business", app.timeInBusiness || app.timeInBiz);
  rows += row("Monthly revenue", fmtMoney(c.revenue !== undefined && c.revenue !== null ? c.revenue : fd.revenue));
  rows += row("Date prepared", app.createdAt || app.created);
  rows += row("Application number", app.id);

  return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<title>Signed Application " + esc(app.id) + " — Quick Funds Capital</title>" +
    "<style>body{margin:0;background:#fff;color:#1c2b3a;font-family:system-ui,-apple-system,sans-serif;font-size:14.5px;line-height:1.5}" +
    ".doc{max-width:760px;margin:0 auto;padding:34px 36px}" +
    ".lh{border-bottom:3px solid #0b2a44;padding-bottom:14px;margin-bottom:18px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}" +
    ".co{font-weight:800;font-size:20px;color:#0b2a44}.co small{display:block;font-weight:600;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5b6d7d}" +
    ".contact{text-align:right;font-size:13px;color:#5b6d7d}" +
    "h4{margin:18px 0 6px;font-size:15px;color:#0b2a44}h4:first-of-type{margin-top:0}" +
    "table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #d7dee4;padding:8px 10px;text-align:left;vertical-align:top}th{background:#f0f3f5;width:38%;font-weight:600}" +
    "p{margin:0 0 9px}.sigline{margin-top:26px;border-top:1px solid #d7dee4;padding-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:20px}" +
    ".sigbox{min-height:64px;display:flex;align-items:flex-end}.sigcap{border-top:1.5px solid #1c2b3a;font-size:12px;color:#5b6d7d;padding-top:5px;margin-top:4px}" +
    "@media print{body{font-size:12.5px}.doc{padding:0}}" +
    "</style></head><body><div class=\"doc\">" +
    "<div class=\"lh\"><div class=\"co\">QUICK FUNDS CAPITAL<small>Merchant Cash Advance · Business Funding</small></div>" +
    "<div class=\"contact\">customerservice@quickfundscapital.com<br>754-280-2842<br>Application #" + esc(app.id) + "</div></div>" +
    "<h4>Funding Application &amp; Authorization</h4>" +
    "<table>" + rows + "</table>" +
    "<h4>Authorization &amp; agreement</h4>" +
    "<p>" + AUTH_TEXT_1 + "</p>" +
    "<p>" + AUTH_TEXT_2 + "</p>" +
    "<p>" + AUTH_TEXT_3 + "</p>" +
    "<div class=\"sigline\"><div><div class=\"sigbox\">" + sigVisual + "</div>" +
    "<div class=\"sigcap\">" + esc(sigCaption) + "</div></div>" +
    "<div><div class=\"sigbox\" style=\"align-items:center;font-size:13px;color:#5b6d7d\">Quick Funds Capital LLC<br>Received &amp; on file</div>" +
    "<div class=\"sigcap\">For office use — signed copy</div></div></div>" +
    "</div></body></html>";
}

module.exports = { buildSignedHtml: buildSignedHtml, fmtMoney: fmtMoney };
