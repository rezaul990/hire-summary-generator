// Email HTML for send-upload-email ("design C"). Inline styles only: email clients strip <style>.

export type Row = {
  Plaza?: string;
  Area?: string;
  Collectible_Acc_Qty?: number;
  Collected_Acc_Qty?: number;
  Collection_Qty_Percent?: string | number;
  Collectible_Amount?: number;
  Collected_Amount?: number;
  Collection_Amt_Percent?: string | number;
  Previous_Overdue?: number;
  Running_Overdue?: number;
  Overdue_Change?: number;
  Todays_Collected?: number | null;
  isSubtotal?: boolean;
};

export type AreaRow = {
  area?: string;
  plazas?: number;
  targetQty?: number;
  collectedQty?: number;
  todayCollected?: number;
  plazasNoData?: number;
};

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const toNum = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const num = (v: unknown) => {
  const n = toNum(v);
  return n === null ? "—" : Math.round(n).toLocaleString("en-IN");
};

const signed = (v: unknown) => {
  const n = toNum(v);
  if (n === null) return "—";
  return `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("en-IN")}`;
};

const pct = (v: unknown) => {
  const n = toNum(v);
  return n === null ? "—" : `${n.toFixed(2)}%`;
};

// ── Styles (inline — email clients strip <style>) ───────────────────────────
const RED = "#b91c1c";
const GREEN = "#15803d";
const BLUE = "#1d4ed8";
const TH = `background:#1f2937;color:#ffffff;padding:7px 8px;font-size:11px;font-weight:bold;text-align:right;white-space:nowrap;border:1px solid #1f2937`;
const TH_L = TH.replace("text-align:right", "text-align:left");
const TD = `padding:6px 8px;font-size:12px;text-align:right;white-space:nowrap;border:1px solid #e5e7eb`;
const TD_L = TD.replace("text-align:right", "text-align:left").replace("white-space:nowrap", "white-space:normal");

const cell = (content: string, style = "", left = false) =>
  `<td style="${left ? TD_L : TD};${style}">${content}</td>`;

function plazaTable(rows: Row[], bestPlaza: string, worstPlaza: string) {
  const head = ["Plaza", "Target", "Ach.", "Today's Coll.", "Qty %", "Amt %", "Prev O/D", "Curr O/D", "Inc/Dec"]
    .map((h, i) => `<th style="${i === 0 ? TH_L : TH}">${h}</th>`)
    .join("");

  const body = rows.map((r, i) => {
    const total = !!r.isSubtotal;
    const rowBg = total ? "background:#fef3c7;font-weight:bold" : i % 2 ? "background:#f9fafb" : "";
    const name = String(r.Plaza ?? "");
    const qtyStyle = total
      ? ""
      : name === bestPlaza
      ? `color:${GREEN};font-weight:bold`
      : name === worstPlaza
      ? `color:${RED};font-weight:bold`
      : "";
    const today = toNum(r.Todays_Collected);
    const todayStyle = today === null ? "color:#9ca3af" : `color:${BLUE};font-weight:bold`;
    const odChange = toNum(r.Overdue_Change) ?? 0;
    const odStyle = odChange > 0 ? `color:${RED}` : odChange < 0 ? `color:${GREEN}` : "";

    return `<tr style="${rowBg}">${[
      cell(esc(total ? "Area total" : name), "", true),
      cell(num(r.Collectible_Acc_Qty)),
      cell(num(r.Collected_Acc_Qty)),
      cell(signed(r.Todays_Collected), todayStyle),
      cell(pct(r.Collection_Qty_Percent), qtyStyle),
      cell(pct(r.Collection_Amt_Percent)),
      cell(num(r.Previous_Overdue)),
      cell(num(r.Running_Overdue)),
      cell(signed(r.Overdue_Change), odStyle),
    ].join("")}</tr>`;
  }).join("");

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;min-width:640px"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function divisionTable(areas: AreaRow[], myArea: string) {
  const head = ["#", "Area", "Plazas", "Target Qty", "Ach. Qty", "Qty %", "Today's Collected"]
    .map((h, i) => `<th style="${i === 1 ? TH_L : TH}">${h}</th>`)
    .join("");

  let tPlazas = 0, tTarget = 0, tAch = 0, tToday = 0, tNoData = 0;
  const body = areas.map((a, i) => {
    const plazas = toNum(a.plazas) ?? 0;
    const target = toNum(a.targetQty) ?? 0;
    const ach = toNum(a.collectedQty) ?? 0;
    const today = toNum(a.todayCollected) ?? 0;
    const noData = toNum(a.plazasNoData) ?? 0;
    tPlazas += plazas; tTarget += target; tAch += ach; tToday += today; tNoData += noData;

    const mine = a.area === myArea;
    const rowBg = mine ? "background:#fee2e2;font-weight:bold" : i % 2 ? "background:#f9fafb" : "";
    const allMissing = plazas > 0 && noData === plazas;
    return `<tr style="${rowBg}">${[
      cell(String(i + 1)),
      cell(`${esc(a.area)}${mine ? ` <span style="color:${RED};font-size:11px">(you)</span>` : ""}`, "", true),
      cell(num(plazas)),
      cell(num(target)),
      cell(num(ach)),
      cell(pct(target > 0 ? (ach / target) * 100 : 0)),
      cell(allMissing ? "—" : signed(today), allMissing ? "color:#9ca3af" : `color:${BLUE};font-weight:bold`),
    ].join("")}</tr>`;
  }).join("");

  const totalRow = `<tr style="background:#fef3c7;font-weight:bold">${[
    cell(""),
    cell("Division total", "", true),
    cell(num(tPlazas)),
    cell(num(tTarget)),
    cell(num(tAch)),
    cell(pct(tTarget > 0 ? (tAch / tTarget) * 100 : 0)),
    cell(signed(tToday), `color:${BLUE}`),
  ].join("")}</tr>`;

  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;min-width:520px"><thead><tr>${head}</tr></thead><tbody>${body}${totalRow}</tbody></table>`,
    missing: tNoData,
  };
}

// Short plaza name for chat messages: "Walton Plaza-Bhuapur, Tangail" -> "Bhuapur, Tangail"
const shortPlaza = (name: unknown) => String(name ?? "").replace(/^\s*Walton\s+Plaza\s*-\s*/i, "").trim();

// Chat-friendly summary that users copy from the email and paste into Viber.
export function buildShareText(opts: {
  area: string;
  division: string;
  date: string;
  rows: Row[];
  divisionAreas: AreaRow[];
}) {
  const { area, division, date, rows, divisionAreas } = opts;
  const lines: string[] = [];
  const total = rows.find((r) => r.isSubtotal);
  lines.push(`${area} — ${date}`);
  if (total) {
    lines.push(`Qty: ${num(total.Collected_Acc_Qty)}/${num(total.Collectible_Acc_Qty)} (${pct(total.Collection_Qty_Percent)})`);
    lines.push(`Amt: ${pct(total.Collection_Amt_Percent)}`);
    if (toNum(total.Todays_Collected) !== null) lines.push(`Today's collected: ${signed(total.Todays_Collected)}`);
  }
  lines.push("");
  lines.push("Plaza · Ach/Target · Qty% · Today");
  for (const r of rows) {
    if (r.isSubtotal) continue;
    lines.push(`• ${shortPlaza(r.Plaza)}: ${num(r.Collected_Acc_Qty)}/${num(r.Collectible_Acc_Qty)} · ${pct(r.Collection_Qty_Percent)} · ${signed(r.Todays_Collected)}`);
  }
  if (divisionAreas.length) {
    lines.push("");
    lines.push(`${division || "Division"} — today's collected`);
    divisionAreas.forEach((a, i) => {
      const plazas = toNum(a.plazas) ?? 0;
      const noData = toNum(a.plazasNoData) ?? 0;
      const today = plazas > 0 && noData === plazas ? "—" : signed(a.todayCollected);
      lines.push(`${i + 1}. ${a.area}: ${today}`);
    });
  }
  return lines.join("\n");
}

export function buildHtml(opts: {
  area: string;
  division: string;
  fileName: string;
  when: string;
  date: string;
  hasBaseline: boolean;
  rows: Row[];
  divisionAreas: AreaRow[];
  uploadedBy?: string;
  footer?: string;
}) {
  const { area, division, fileName, when, date, hasBaseline, rows, divisionAreas, uploadedBy, footer } = opts;

  // Best / needs-focus plaza by Qty %
  const plazas = rows.filter((r) => !r.isSubtotal && toNum(r.Collection_Qty_Percent) !== null);
  const sorted = [...plazas].sort((a, b) => (toNum(b.Collection_Qty_Percent)! - toNum(a.Collection_Qty_Percent)!));
  const best = sorted[0];
  const worst = sorted.length > 1 ? sorted[sorted.length - 1] : undefined;

  const callouts = best
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:12px 0 4px"><tr>
        <td style="background:#dcfce7;color:#14532d;border-radius:6px;padding:8px 10px;font-size:12px;width:50%">Best: <b>${esc(best.Plaza)}</b> ${pct(best.Collection_Qty_Percent)}</td>
        ${worst ? `<td style="background:#fee2e2;color:#7f1d1d;border-radius:6px;padding:8px 10px;font-size:12px;width:50%">Needs focus: <b>${esc(worst.Plaza)}</b> ${pct(worst.Collection_Qty_Percent)}</td>` : ""}
      </tr></table>`
    : "";

  const baselineNote = hasBaseline
    ? ""
    : `<p style="margin:8px 16px 0;padding:8px 10px;background:#fef3c7;color:#78350f;border-radius:6px;font-size:12px">No baseline saved for yesterday, so Today's Collected shows "—". Save a baseline in the app after today's upload to see it tomorrow.</p>`;

  const shareText = buildShareText({ area, division, date, rows, divisionAreas });
  const shareBox = `<div style="margin:12px 16px 4px;border:1px dashed #9ca3af;border-radius:8px;background:#f9fafb">
    <div style="padding:8px 12px 0;font-size:12px;font-weight:bold;color:#374151">Copy for Viber</div>
    <div style="padding:0 12px;font-size:11px;color:#6b7280">Press and hold the text below, select it, copy, then paste in Viber.</div>
    <div style="padding:8px 12px 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#111827;white-space:pre-wrap">${esc(shareText)}</div>
  </div>`;

  const div = divisionAreas.length ? divisionTable(divisionAreas, area) : null;
  const divisionSection = div
    ? `<div style="padding:18px 16px 0">
        <div style="font-size:14px;font-weight:bold;border-bottom:3px solid ${RED};padding-bottom:6px">${esc(division || "Your division")} · today's collected by area</div>
      </div>
      <div style="padding:10px 16px 0;overflow-x:auto">${div.html}</div>
      ${div.missing > 0 ? `<p style="margin:6px 16px 0;color:#6b7280;font-size:11px">${div.missing} plaza(s) had no baseline for yesterday and are left out of Today's Collected.</p>` : ""}`
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background:#f3f4f6">
<div style="max-width:760px;margin:0 auto;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#1f2328">
  <div style="padding:14px 16px;border-bottom:3px solid ${RED}">
    <span style="font-size:17px;font-weight:bold">${esc(area)}</span>
    <span style="color:#6b7280;font-size:13px"> · daily report · ${esc(date)}</span>
    <div style="color:#6b7280;font-size:11px;margin-top:3px">File: ${esc(fileName)} · uploaded ${esc(when)}${uploadedBy ? ` · by a ${esc(uploadedBy)} user` : ""}</div>
  </div>
  ${callouts}
  ${baselineNote}
  ${shareBox}
  <div style="padding:10px 16px 0;overflow-x:auto">${plazaTable(rows, String(best?.Plaza ?? ""), String(worst?.Plaza ?? ""))}</div>
  ${divisionSection}
  <p style="margin:18px 16px 0;padding-bottom:18px;color:#9ca3af;font-size:11px">${esc(footer ?? "You received this because you uploaded this file to Collection Summary.")}</p>
</div>
</body></html>`;
}

// Plain-text version sent alongside the HTML. Emails with only HTML (and
// lots of numbers) look more like spam to Gmail/Outlook filters.
export function buildText(opts: {
  area: string;
  division: string;
  fileName: string;
  when: string;
  date: string;
  hasBaseline: boolean;
  rows: Row[];
  divisionAreas: AreaRow[];
  uploadedBy?: string;
  footer?: string;
}) {
  const { area, division, fileName, when, date, hasBaseline, rows, divisionAreas, uploadedBy, footer } = opts;
  const lines: string[] = [];
  lines.push(`${area} daily report, ${date}`);
  lines.push(`File: ${fileName}, uploaded ${when}${uploadedBy ? ` by a ${uploadedBy} user` : ""}`);
  if (!hasBaseline) lines.push(`No baseline was saved for yesterday, so Today's Collected is not available.`);
  lines.push("");
  lines.push("Plazas (Target / Achieved / Today's Collected / Qty % / Amt %):");
  for (const r of rows) {
    const name = r.isSubtotal ? "AREA TOTAL" : String(r.Plaza ?? "");
    lines.push(`- ${name}: ${num(r.Collectible_Acc_Qty)} / ${num(r.Collected_Acc_Qty)} / ${signed(r.Todays_Collected)} / ${pct(r.Collection_Qty_Percent)} / ${pct(r.Collection_Amt_Percent)}`);
  }
  if (divisionAreas.length) {
    lines.push("");
    lines.push(`${division || "Your division"}, today's collected by area:`);
    divisionAreas.forEach((a, i) => {
      const plazas = toNum(a.plazas) ?? 0;
      const noData = toNum(a.plazasNoData) ?? 0;
      const today = plazas > 0 && noData === plazas ? "—" : signed(a.todayCollected);
      lines.push(`${i + 1}. ${a.area}: ${today}`);
    });
  }
  lines.push("");
  lines.push(footer ?? "You received this because you uploaded this file to Collection Summary.");
  return lines.join("\n");
}
