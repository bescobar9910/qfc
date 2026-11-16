"use strict";

// Shared validation: signature rules, HTML escaping, required-field and
// shape checks. Mirrors the rules in the static reference portal
// (qfc-admin-and-signing-portal.html), enforced here server-side so a
// client can never be trusted on its own word.

var DRAWN_SIG_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
var MAX_SIG_BYTES = 500 * 1024; // ~500KB of decoded PNG data
var FORBIDDEN_SIG_CHARS = /[<>&"']/;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Escape a value for safe insertion into HTML. Use for EVERY user-supplied
// value rendered into the printable signed copy.
function esc(value) {
  return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

// Trim a string and cap its length so no single field can bloat the store.
function cleanStr(v, max) {
  if (typeof v !== "string") return "";
  var s = v.trim();
  var limit = max || 500;
  return s.length > limit ? s.slice(0, limit) : s;
}

function cleanNum(v) {
  if (v === null || v === undefined || v === "") return null;
  var n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Validate a signature object { method: "draw" | "type", data: string }
// against the signer name.
//   draw: data must be a PNG data URL matching the strict pattern and
//         under ~500KB decoded.
//   type: data must match the signer name (case-insensitive, trimmed)
//         and contain none of < > & " '
// Returns { ok: true, method, data } or { ok: false, error }.
function validateSignature(signature, signerName) {
  if (!signature || typeof signature !== "object") {
    return { ok: false, error: "A signature is required." };
  }
  if (!isNonEmptyString(signerName)) {
    return { ok: false, error: "Print full legal name is required before signing." };
  }
  var name = signerName.trim();
  if (signature.method === "draw") {
    var data = signature.data;
    if (typeof data !== "string" || !DRAWN_SIG_RE.test(data)) {
      return { ok: false, error: "Drawn signature is not a valid PNG signature image." };
    }
    var b64 = data.slice("data:image/png;base64,".length);
    var decodedBytes = Math.floor((b64.length * 3) / 4);
    if (decodedBytes > MAX_SIG_BYTES) {
      return { ok: false, error: "Drawn signature is too large (limit ~500KB)." };
    }
    return { ok: true, method: "draw", data: data };
  }
  if (signature.method === "type") {
    var typed = signature.data;
    if (typeof typed !== "string" || typed.trim().toLowerCase() !== name.toLowerCase()) {
      return { ok: false, error: "Typed signature must match the printed legal name." };
    }
    if (FORBIDDEN_SIG_CHARS.test(typed)) {
      return { ok: false, error: "Typed signature contains characters that are not allowed." };
    }
    return { ok: true, method: "type", data: typed };
  }
  return { ok: false, error: "Unknown signature method." };
}

// Check a stored signature shape (used by backup import). Same rules as
// validateSignature, but the signer name comes from the stored record.
function isValidStoredSignature(app) {
  if (!app || !app.signed) return true; // unsigned records carry no signature
  if (!isNonEmptyString(app.signerName)) return false;
  var check = validateSignature(
    { method: app.sigType, data: app.sigData },
    app.signerName
  );
  return check.ok;
}

// Required-field check. Returns an array of missing field labels.
function missingFields(obj, fields) {
  var missing = [];
  fields.forEach(function (f) {
    if (!isNonEmptyString(obj[f.field])) missing.push(f.label);
  });
  return missing;
}

// Merchant-application form fields accepted on public submit. Anything
// outside this list is dropped, so stray keys can never land in the store.
var FORM_FIELDS = [
  "biz", "dba", "entity", "address", "city", "state", "zip", "bizPhone",
  "ein", "startDate", "industry", "website", "realEstate",
  "owner", "title", "ownership", "signerName",
  "ownerAddress", "ownerCity", "ownerState", "ownerZip",
  "phone", "email", "amount", "revenue", "purpose"
];

// Required on a client-submitted merchant application.
var PUBLIC_SUBMIT_REQUIRED = [
  { field: "biz", label: "Legal business name" },
  { field: "address", label: "Business street address" },
  { field: "city", label: "City" },
  { field: "zip", label: "ZIP" },
  { field: "owner", label: "Owner full name" },
  { field: "phone", label: "Mobile phone" },
  { field: "email", label: "Email" },
  { field: "amount", label: "Amount requested" }
];

// Clean and whitelist a submitted merchant-application form object.
// Returns { form, errors }.
function cleanForm(raw) {
  var errors = [];
  var form = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { form: form, errors: ["Application form is missing."] };
  }
  FORM_FIELDS.forEach(function (key) {
    if (key === "amount" || key === "revenue" || key === "ownership") {
      var n = cleanNum(raw[key]);
      if (n !== null) form[key] = n;
    } else if (key === "state" || key === "ownerState") {
      form[key] = cleanStr(raw[key], 2).toUpperCase();
    } else {
      var s = cleanStr(raw[key], key === "website" ? 200 : 500);
      if (s) form[key] = s;
    }
  });
  var missing = missingFields(
    {
      biz: form.biz, address: form.address, city: form.city, zip: form.zip,
      owner: form.owner, phone: form.phone, email: form.email,
      amount: form.amount === undefined || form.amount === null ? "" : String(form.amount)
    },
    PUBLIC_SUBMIT_REQUIRED
  );
  if (missing.length) errors.push("Missing required fields: " + missing.join(", ") + ".");
  if (form.email && !EMAIL_RE.test(form.email)) errors.push("Email address does not look valid.");
  if (form.amount !== undefined && !(form.amount > 0)) errors.push("Amount requested must be greater than zero.");
  return { form: form, errors: errors };
}

// Validate a backup file before import. Returns an array of error strings
// (empty means valid).
function validateBackup(data) {
  var errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["Backup must be a JSON object."];
  }
  if (data.version !== 1) errors.push("Backup version must be 1.");
  if (!Array.isArray(data.clients)) errors.push("Backup clients must be an array.");
  if (!Array.isArray(data.applications)) errors.push("Backup applications must be an array.");
  if (data.seq !== undefined && (!Number.isInteger(data.seq) || data.seq < 1001)) {
    errors.push("Backup seq must be an integer of 1001 or more.");
  }
  (Array.isArray(data.clients) ? data.clients : []).forEach(function (c, i) {
    if (!c || typeof c !== "object") { errors.push("Client #" + i + " is not an object."); return; }
    if (!isNonEmptyString(c.id)) errors.push("Client #" + i + " is missing an id.");
    if (!isNonEmptyString(c.biz)) errors.push("Client #" + i + " is missing a business name.");
    if (!isNonEmptyString(c.owner)) errors.push("Client #" + i + " is missing an owner name.");
    if (c.docs && typeof c.docs !== "object") errors.push("Client #" + i + " docs must be an object.");
  });
  (Array.isArray(data.applications) ? data.applications : []).forEach(function (a, i) {
    if (!a || typeof a !== "object") { errors.push("Application #" + i + " is not an object."); return; }
    if (!isNonEmptyString(a.id) || !/^QFC-\d+$/.test(a.id)) {
      errors.push("Application #" + i + " has a bad id (expected QFC-<number>).");
    }
    if (!isNonEmptyString(a.clientId)) errors.push("Application #" + i + " is missing a clientId.");
    if (a.status !== "awaiting_signature" && a.status !== "signed") {
      errors.push("Application #" + i + " has an unknown status.");
    }
    if (!isValidStoredSignature(a)) {
      errors.push("Application #" + i + " has an invalid stored signature.");
    }
  });
  return errors;
}

module.exports = {
  DRAWN_SIG_RE: DRAWN_SIG_RE,
  MAX_SIG_BYTES: MAX_SIG_BYTES,
  esc: esc,
  isNonEmptyString: isNonEmptyString,
  cleanStr: cleanStr,
  cleanNum: cleanNum,
  validateSignature: validateSignature,
  isValidStoredSignature: isValidStoredSignature,
  missingFields: missingFields,
  FORM_FIELDS: FORM_FIELDS,
  cleanForm: cleanForm,
  validateBackup: validateBackup
};
