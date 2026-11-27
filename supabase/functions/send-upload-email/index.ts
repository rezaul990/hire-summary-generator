// Supabase Edge Function: send-upload-email
//
// After every Excel upload this sends:
//   1. The uploader's own area report → the uploader only.
//      The address comes from the caller's login token, never the request body.
//   2. The Tangail Area report → every Tangail Area user in user_profiles,
//      on every upload by anyone. The uploader is skipped here (they already
//      got their own report), so nobody receives a duplicate.
//
// Layout ("design C") lives in ./template.ts.
//
// Required secret (set once):  supabase secrets set RESEND_API_KEY=re_xxx
// Optional secret:             supabase secrets set EMAIL_FROM="Collection Summary <reports@rezaulkarim.shop>"
//                              (defaults to reports@rezaulkarim.shop, a Resend-verified domain)
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { buildHtml, buildText, type AreaRow, type Row } from "./template.ts";

const TANGAIL_AREA = "Tangail Area";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_ROWS = 300;
const MAX_AREAS = 100;

type Report = { area: string; division: string; rows: Row[]; divisionAreas: AreaRow[] };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Accept only the fields we expect, with size limits.
function readReport(raw: unknown): Report | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rows = Array.isArray(r.rows) ? (r.rows as Row[]).slice(0, MAX_ROWS) : [];
  if (rows.length === 0) return null;
  return {
    area: String(r.area ?? "").slice(0, 100),
    division: String(r.division ?? "").slice(0, 100),
    rows,
    divisionAreas: Array.isArray(r.divisionAreas) ? (r.divisionAreas as AreaRow[]).slice(0, MAX_AREAS) : [],
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // 1. Identify the caller from their login token
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Not signed in" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data: { user }, error: userError } = await authClient.auth.getUser(token);
  if (userError || !user?.email) return json({ error: "Not signed in" }, 401);

  // 2. Read the payload
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const fileName = String(payload.fileName ?? "").slice(0, 200) || "Excel file";
  const hasBaseline = payload.hasBaseline !== false;
  const uploaderArea = String(payload.uploaderArea ?? "").slice(0, 100);
  const own = readReport(payload.own);
  const tangail = readReport(payload.tangail);
  if (tangail) tangail.area = TANGAIL_AREA; // the broadcast is always the Tangail report
  if (!own && !tangail) return json({ error: "No report data" }, 400);

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return json({ error: "RESEND_API_KEY is not set" }, 500);
  const from = Deno.env.get("EMAIL_FROM") ?? "Collection Summary <reports@rezaulkarim.shop>";

  const now = new Date();
  const when = now.toLocaleString("en-GB", { timeZone: "Asia/Dhaka" });
  const date = now.toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" });

  const emails: { from: string; to: string[]; subject: string; html: string; text: string }[] = [];

  // 3a. Uploader's own report
  if (own) {
    const o = {
      area: own.area || "Your area", division: own.division, fileName, when, date, hasBaseline,
      rows: own.rows, divisionAreas: own.divisionAreas,
      footer: "You received this because you uploaded this file to Collection Summary.",
    };
    emails.push({
      from,
      to: [user.email],
      subject: `${o.area} daily report — ${date}`,
      html: buildHtml(o),
      text: buildText(o),
    });
  }

  // 3b. Tangail report for every Tangail Area user except the uploader
  let tangailRecipients = 0;
  if (tangail) {
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: profiles, error: profileError } = await admin
      .from("user_profiles")
      .select("id, email")
      .eq("area_name", TANGAIL_AREA);
    if (profileError) console.error("Could not load Tangail users:", profileError.message);

    const uploaderEmail = user.email.toLowerCase();
    const recipients = [...new Set(
      (profiles ?? [])
        .filter((p) => p.id !== user.id && p.email && p.email.toLowerCase() !== uploaderEmail)
        .map((p) => String(p.email).toLowerCase()),
    )];

    if (recipients.length) {
      const t = {
        area: TANGAIL_AREA, division: tangail.division, fileName, when, date, hasBaseline,
        rows: tangail.rows, divisionAreas: tangail.divisionAreas,
        uploadedBy: uploaderArea || "Collection Summary",
        footer: "You received this because you are a Tangail Area user. Tangail Area users get this report every time anyone uploads a file.",
      };
      const html = buildHtml(t);
      const text = buildText(t);
      for (const to of recipients) {
        // One email per person, so recipients never see each other's address
        emails.push({ from, to: [to], subject: `Tangail Area daily report — ${date}`, html, text });
      }
      tangailRecipients = recipients.length;
    }
  }

  if (emails.length === 0) return json({ ok: true, sent: 0 });

  // 4. Send everything in one Resend batch call (max 100 per call)
  const res = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(emails.slice(0, 100)),
  });

  if (!res.ok) {
    const detail = await res.text();
    console.error("Resend error:", res.status, detail);
    return json({ error: "Email provider rejected the message", detail }, 502);
  }
  return json({ ok: true, ownSent: !!own, tangailRecipients });
});
