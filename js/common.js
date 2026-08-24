'use strict';

// values used throughout the checker

const RESULT_PASSED = 'PASSED CHECK';
    const RESULT_REVIEW = 'NEEDS REVIEW';

    const PRIORITY_COMMISSION = 'HIGH PRIORITY - COMMISSION RISK';
    const PRIORITY_DETAILS = 'MEDIUM PRIORITY - DETAILS DO NOT MATCH';
    const PRIORITY_LOW = 'LOW PRIORITY - OTHER REVIEW';

    const MIN_REFERENCE_HIT_RATE = 0.70;
    const MIN_ARRIVAL_COVERAGE_RATE = 0.75;
    const MIN_ROWS_FOR_GUARD = 20;

    const BOOKING_STAY = new Set(['OK']);
    const BOOKING_NO_STAY = new Set(['CANCELLED', 'CANCELED', 'NO_SHOW', 'NO-SHOW']);

    const OPERA_STAY = new Set(['CKOT', 'CHECKED OUT', 'CHECKED-OUT']);
    const OPERA_CANCEL = new Set(['CXL', 'CANCELLED', 'CANCELED']);
    const OPERA_NOSHOW = new Set(['NOSH', 'NO SHOW', 'NO_SHOW', 'NO-SHOW']);

    const OPERA_KNOWN = new Set([
      ...OPERA_STAY,
      ...OPERA_CANCEL,
      ...OPERA_NOSHOW,
      'CI',
      'CHECKED IN',
      'RESERVED',
      'DUE IN',
      'DUE OUT'
    ]);

    const REQUIRED_BOOKING_COLUMNS = [
      'Reservation number',
      'Status',
      'Arrival',
      'Departure',
      'Guest name'
    ];

    const REQUIRED_OPERA_COLUMNS = [
      'EXTERNAL_REFERENCE',
      'SHORT_RESV_STATUS',
      'TRUNC_BEGIN',
      'TRUNC_END',
      'CONFIRMATION_NO'
    ];

// small bits used in a few places

function cleanText(value) {
      return String(value ?? '').replace(/\s+/g, ' ').trim();
    }

    function cleanStatus(value) {
      return cleanText(value).toUpperCase();
    }

    function readMoney(value) {
      const number = Number(String(value ?? '').trim());
      return Number.isFinite(number) ? number : 0;
    }

    function readRoomCount(value) {
      const number = Math.floor(Number(String(value ?? '').trim()));
      return Number.isFinite(number) && number > 0 ? number : 1;
    }

    function uniqueValues(values) {
      const seen = new Set();
      const result = [];

      for (const value of values) {
        const text = String(value ?? '').trim();

        if (text && !seen.has(text)) {
          seen.add(text);
          result.push(text);
        }
      }

      return result;
    }

    function parseDate(value) {
      const text = cleanText(value);
      if (!text) return null;

      let match;

      match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
      if (match) return `${match[1]}-${match[2]}-${match[3]}`;

      match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (match) return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;

      match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
      if (match) return `20${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;

      match = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
      if (match) return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;

      match = text.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/);
      if (match) {
        const months = {
          JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
          JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12'
        };

        const month = months[match[2].toUpperCase()];
        if (!month) return null;

        const year = match[3].length === 2 ? `20${match[3]}` : match[3];
        return `${year}-${month}-${match[1].padStart(2, '0')}`;
      }

      if (/^\d{8}$/.test(text)) {
        return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
      }

      return null;
    }

    function formatShortDate(date) {
      if (!date) return 'unknown';

      const parsed = new Date(date + 'T00:00:00');
      return parsed.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short'
      });
    }

    function formatCommission(rawBooking) {
      const amount = readMoney(rawBooking['Commission amount']);
      const currency = cleanText(rawBooking['Currency']).toUpperCase() || 'GBP';

      if (currency === 'GBP') return `£${amount.toFixed(2)}`;
      return `${currency} ${amount.toFixed(2)}`;
    }
