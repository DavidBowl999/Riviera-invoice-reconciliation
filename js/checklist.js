'use strict';

// Presentation only: use the existing review selection, checks and helpers.
function checklistDetails(comparison) {
  const { booking, rawBooking, family, checks } = comparison;
  const issues = [], bookingValues = [], operaValues = [];
  const dates = record => `${record.arrival || 'Unknown'} to ${record.departure || 'Unknown'}`;
  const statuses = uniqueValues(family.map(record => record.opera_status || 'Unknown')).join(', ');
  const add = (label, bookingValue, operaValue) => {
    issues.push(label);
    if (bookingValue) bookingValues.push(bookingValue);
    if (operaValue) operaValues.push(operaValue);
  };
  if (!family.length) {
    add('OPERA NOT FOUND', `${booking.booking_status || 'Unknown status'} · ${dates(booking)} · ${readRoomCount(rawBooking.Rooms)} room(s)`, 'No linked record');
  } else {
    if (checks.status === 'NO MATCH') add('STATUS CHECK', booking.booking_status || 'Unknown status', statuses);
    if (checks.dates === 'NO MATCH') add('DATE MISMATCH', dates(booking), uniqueValues(family.map(dates)).join('; '));
    if (checks.rooms === 'NO MATCH') add('ROOM COUNT CHECK', `${readRoomCount(rawBooking.Rooms)} room(s)`, `${countSameDateStayRooms(family, booking)} same-date checked-out room(s)`);
  }
  if (BOOKING_NO_STAY.has(cleanStatus(booking.booking_status)) && readMoney(rawBooking['Commission amount']) > 0.005) {
    add('CHARGE MUST BE CONFIRMED', booking.booking_status, family.length ? statuses : '');
  }
  // Keep original reasoning for cases not represented by the field badges.
  if (!issues.length || /cannot be safely checked|not recognised/.test(comparison.reason || '')) {
    add('MANUAL REVIEW', comparison.reason || 'See full comparison', '');
  }
  return { issues: uniqueValues(issues), bookingValues: uniqueValues(bookingValues), operaValues: uniqueValues(operaValues) };
}

function makeChecklistHTML(result, invoiceName, operaName) {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const lines = values => values.map(escape).join('<br>');
  const reviews = sortReviewComparisons(result.comparisons.filter(item => item.result === RESULT_REVIEW));
  const rows = reviews.map(comparison => {
    const details = checklistDetails(comparison);
    return `<tr><td><span class="tick"></span></td><td><strong>${escape(comparison.booking.reservation_number)}</strong><br>${escape(comparison.booking.guest_name || 'Guest unavailable')}</td><td class="money">${escape(formatCommission(comparison.rawBooking))}</td><td class="issues">${lines(details.issues)}</td><td>${lines(details.bookingValues)}</td><td>${lines(details.operaValues)}</td><td class="notes"></td></tr>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Riviera exception checklist</title><style>
  *{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#18242d;margin:28px}h1{font-size:25px;letter-spacing:-.5px;margin:0 0 7px}p{margin:5px 0;line-height:1.45}.eyebrow{text-transform:uppercase;letter-spacing:2px;font-size:10px;color:#52646d}.meta{color:#52646d;font-size:10px;overflow-wrap:anywhere}.summary{margin:15px 0;padding:10px 0;border-top:2px solid #263e48;border-bottom:1px solid #b9c4c9}.signoff{margin:15px 0}table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:14px}th{text-align:left;background:#edf1f3;font-size:10px;text-transform:uppercase;letter-spacing:.3px}th,td{padding:10px 7px;border-bottom:1px solid #bdc6cb;vertical-align:top;overflow-wrap:anywhere}td{line-height:1.5;height:65px}.issues{font-size:10px;font-weight:bold;line-height:1.65}.money{white-space:nowrap}.tick{display:block;width:17px;height:17px;border:1.5px solid #243d47;margin-top:2px}.notes{background:repeating-linear-gradient(to bottom,transparent 0,transparent 23px,#e4e8ea 24px,transparent 25px)}.help{font-size:10px;color:#52646d;margin-top:12px}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}@page{size:A4 landscape;margin:12mm}@media print{body{margin:0;font-size:10px}h1{font-size:21px}th,td{padding:8px 6px}.money{font-size:10px}.issues{font-size:9px}}
  </style></head><body><p class="eyebrow">Riviera Hotel · Invoice review</p><h1>Exception checklist</h1>
  <p class="meta">Invoice: ${escape(invoiceName || 'Booking.com CSV')}<br>OPERA: ${escape(operaName || 'OPERA export')}</p>
  <p class="summary"><strong>${reviews.length} to review</strong> · ${result.passedCount} passed by existing rules · ${result.bookingCount} invoice rows · OPERA arrivals ${escape(result.reportStart)} to ${escape(result.reportEnd)}</p>
  <p>Investigate each listed issue in OPERA, record any action, then tick. A tick means reviewed—not automatic approval of commission.</p>
  <p class="signoff">Checked by: __________________________ &nbsp; Date: ______________</p>
  ${reviews.length ? `<table><colgroup><col style="width:4%"><col style="width:17%"><col style="width:8%"><col style="width:17%"><col style="width:18%"><col style="width:21%"><col style="width:15%"></colgroup><thead><tr><th>Tick</th><th>Booking / guest</th><th>Commission</th><th>Check required</th><th>Booking.com</th><th>OPERA</th><th>Notes / action</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No bookings were marked Needs Review by the existing reconciliation rules.</p>'}
  <p class="help">This is a condensed copy of the existing Needs Review results, not an independent audit. Matched fields are omitted. Room counts mean same-date checked-out rooms proven by the current rules. Keep the full comparison CSV for underlying records and detailed reasoning. Print in landscape, or choose Save as PDF.</p>
  </body></html>`;
}

const checklistButton = makeElement('button', 'download-button', 'Download printable checklist');
checklistButton.id = 'downloadChecklist';
const checklistReviewButton = document.getElementById('downloadReview');
checklistReviewButton.parentNode.appendChild(checklistButton);
const syncChecklistButton = () => { checklistButton.disabled = checklistReviewButton.disabled; };
syncChecklistButton();
new MutationObserver(syncChecklistButton).observe(checklistReviewButton, { attributes: true, attributeFilter: ['disabled'] });
checklistButton.addEventListener('click', () => {
  if (!lastResult || checklistReviewButton.disabled) return;
  const html = makeChecklistHTML(lastResult, bookingFile?.name, operaFile?.name);
  const url = URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Riviera_Exception_Checklist.html';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
