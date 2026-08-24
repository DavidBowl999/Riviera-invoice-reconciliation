'use strict';

// make the download files

function csvEscape(value) {
      const text = String(value ?? '');

      if (/[",\r\n]/.test(text)) {
        return '"' + text.replace(/"/g, '""') + '"';
      }

      return text;
    }

    function makeCSV(headers, rows) {
      const lines = [headers];

      for (const row of rows) {
        lines.push(headers.map(header => row[header] ?? ''));
      }

      return '\uFEFF' + lines
        .map(row => row.map(csvEscape).join(','))
        .join('\r\n');
    }

    function makeComparisonCSV(comparisons) {
      const headers = [
        'Check Result',
        'Priority',
        'Booking.com Reservation',
        'Booking.com Guest',
        'Booking.com Status',
        'Booking.com Arrival',
        'Booking.com Departure',
        'Booking.com Rooms',
        'Booking.com Commission',
        'Reference Check',
        'Status Check',
        'Dates Check',
        'Rooms Check',
        'OPERA External Reference',
        'OPERA Guest',
        'OPERA Status',
        'OPERA Arrival',
        'OPERA Departure',
        'OPERA Room',
        'OPERA Confirmation',
        'Reason'
      ];

      const rows = [];

      for (const comparison of comparisons) {
        const operaRows = comparison.family.length ? comparison.family : [null];

        for (let rowIndex = 0; rowIndex < operaRows.length; rowIndex++) {
          const opera = operaRows[rowIndex];
          const firstRow = rowIndex === 0;

          rows.push({
            'Check Result': firstRow ? comparison.result : '',
            'Priority': firstRow ? comparison.priority : '',
            'Booking.com Reservation': firstRow ? comparison.booking.reservation_number : '',
            'Booking.com Guest': firstRow ? comparison.booking.guest_name : '',
            'Booking.com Status': firstRow ? comparison.booking.booking_status : '',
            'Booking.com Arrival': firstRow ? comparison.booking.arrival : '',
            'Booking.com Departure': firstRow ? comparison.booking.departure : '',
            'Booking.com Rooms': firstRow ? readRoomCount(comparison.rawBooking['Rooms']) : '',
            'Booking.com Commission': firstRow ? formatCommission(comparison.rawBooking) : '',
            'Reference Check': firstRow ? comparison.checks.reference : '',
            'Status Check': firstRow ? comparison.checks.status : '',
            'Dates Check': firstRow ? comparison.checks.dates : '',
            'Rooms Check': firstRow ? comparison.checks.rooms : '',
            'OPERA External Reference': opera ? opera.external_reference : '',
            'OPERA Guest': opera ? opera.guest_name : '',
            'OPERA Status': opera ? opera.opera_status : '',
            'OPERA Arrival': opera ? opera.arrival : '',
            'OPERA Departure': opera ? opera.departure : '',
            'OPERA Room': opera ? opera.room_no : '',
            'OPERA Confirmation': opera ? opera.confirmation_no : '',
            'Reason': firstRow ? comparison.reason : ''
          });
        }
      }

      return makeCSV(headers, rows);
    }

    function downloadText(filename, text) {
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
