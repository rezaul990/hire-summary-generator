import { supabase } from '../config/supabaseClient';
import { getYesterdayAllPlazaCollection } from './supabase';
import { calcTodayCollected } from './useTodaysCollected';

// Tangail Area users receive the Tangail report on EVERY upload, by anyone.
export const TANGAIL_AREA = 'Tangail Area';

const n = (v) => parseFloat(v) || 0;

/**
 * Build one area's report: its plaza rows (with Today's Collected), the area
 * subtotal, and Today's Collected for every area in the same division.
 *
 * Today's Collected uses the same rule as the All Areas report:
 * current cumulative collected qty minus yesterday's saved baseline.
 * Plazas without a baseline are left out of the totals and shown as "—".
 *
 * @returns {null | {area, division, rows, divisionAreas}}
 */
const buildAreaReport = (area, areaWiseSummary, plazaRows, yesterdayAll) => {
  const myPlazas = plazaRows.filter(r => r.Area === area);
  if (myPlazas.length === 0) return null;

  const todayFor = (r) => {
    const yQty = (yesterdayAll[r.Area] || {})[r.Plaza];
    return yQty === undefined ? null : calcTodayCollected(r.Collected_Acc_Qty, yQty);
  };

  // Section 1: the area's own plazas + subtotal
  const rows = myPlazas.map(r => ({ ...r, Todays_Collected: todayFor(r) }));
  const subtotal = areaWiseSummary.find(r => r.Area === `${area} - SUBTOTAL`);
  if (subtotal) {
    const known = rows.filter(r => r.Todays_Collected !== null);
    rows.push({
      ...subtotal,
      Todays_Collected: known.length ? known.reduce((s, r) => s + r.Todays_Collected, 0) : null,
    });
  }

  // Section 2: every area in the same division
  const division = myPlazas[0].Division || '';
  const areaMap = {};
  plazaRows
    .filter(r => r.Division === division)
    .forEach(r => {
      if (!areaMap[r.Area]) {
        areaMap[r.Area] = { area: r.Area, plazas: 0, targetQty: 0, collectedQty: 0, todayCollected: 0, plazasNoData: 0 };
      }
      const g = areaMap[r.Area];
      g.plazas += 1;
      g.targetQty += n(r.Collectible_Acc_Qty);
      g.collectedQty += n(r.Collected_Acc_Qty);
      const t = todayFor(r);
      if (t === null) g.plazasNoData += 1;
      else g.todayCollected += t;
    });
  const divisionAreas = Object.values(areaMap).sort((a, b) => b.todayCollected - a.todayCollected);

  return { area, division, rows, divisionAreas };
};

/**
 * After an upload, email:
 *   1. the uploader — their own area's report, and
 *   2. every Tangail Area user — the Tangail report (skipping the uploader
 *      if they are a Tangail user, so nobody gets it twice).
 *
 * Recipient addresses are decided by the `send-upload-email` Supabase Edge
 * Function on the server (from the login token and the user_profiles table).
 * This browser code never passes an email address.
 *
 * @param {Object} params
 * @param {string} params.area      - The uploader's area, e.g. "Chandpur Area"
 * @param {string} params.fileName  - Name of the uploaded Excel file
 * @param {Array}  params.areaWiseSummary - Full area-wise summary rows
 */
export const sendUploadEmail = async ({ area, fileName, areaWiseSummary }) => {
  const plazaRows = areaWiseSummary.filter(r => !r.isSubtotal && !r.isGrandTotal && r.Plaza);
  const yesterdayAll = await getYesterdayAllPlazaCollection();
  const hasBaseline = Object.keys(yesterdayAll).length > 0;

  const own = area ? buildAreaReport(area, areaWiseSummary, plazaRows, yesterdayAll) : null;
  const tangail = buildAreaReport(TANGAIL_AREA, areaWiseSummary, plazaRows, yesterdayAll);

  if (!own && !tangail) {
    return { ok: false, error: `No rows for ${area || 'your area'} or ${TANGAIL_AREA} in this file` };
  }

  const { data, error } = await supabase.functions.invoke('send-upload-email', {
    body: {
      fileName,
      hasBaseline,
      uploaderArea: area || '',
      own,      // the uploader's own report (null if their area isn't in the file)
      tangail,  // the Tangail report for Tangail Area users (null if not in the file)
    },
  });

  if (error) {
    console.error('Upload email failed:', error);
    return { ok: false, error: error.message };
  }
  return data;
};
