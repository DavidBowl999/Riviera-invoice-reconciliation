'use strict';

// read the Booking.com invoice

// basic CSV reader, including quoted cells
    function parseCSV(text) {
      text = text.replace(/^\uFEFF/, '');

      const rows = [];
      let row = [];
      let field = '';
      let quoted = false;

      for (let i = 0; i < text.length; i++) {
        const character = text[i];

        if (quoted) {
          if (character === '"') {
            if (text[i + 1] === '"') {
              field += '"';
              i++;
            } else {
              quoted = false;
            }
          } else {
            field += character;
          }
        } else {
          if (character === '"') {
            quoted = true;
          } else if (character === ',') {
            row.push(field);
            field = '';
          } else if (character === '\n') {
            row.push(field.replace(/\r$/, ''));
            rows.push(row);
            row = [];
            field = '';
          } else {
            field += character;
          }
        }
      }

      if (field.length || row.length) {
        row.push(field.replace(/\r$/, ''));
        rows.push(row);
      }

      return rows;
    }

    function bookingRowsToObjects(rows) {
      if (!rows.length) {
        throw new Error('The Booking.com CSV is empty.');
      }

      // The reservation statements overview uses different labels from the invoice.
      // Preserve the canonical names consumed by the rest of the reconciler.
      const bookingHeaderAliases = new Map([
        ['booking number', 'Reservation number'],
        ['check-in', 'Arrival'],
        ['check-out', 'Departure']
      ]);
      const headers = rows[0].map(value => {
        const header = cleanText(value);
        return bookingHeaderAliases.get(header.toLowerCase()) ?? header;
      });

      for (const requiredColumn of REQUIRED_BOOKING_COLUMNS) {
        if (headers.indexOf(requiredColumn) !== headers.lastIndexOf(requiredColumn)) {
          throw new Error(`The Booking.com CSV contains ambiguous columns for: ${requiredColumn}`);
        }
      }

      for (const requiredColumn of REQUIRED_BOOKING_COLUMNS) {
        if (!headers.includes(requiredColumn)) {
          throw new Error(
            `This does not look like the Booking.com invoice. Missing column: ${requiredColumn}`
          );
        }
      }

      const bookings = [];

      for (let rowNumber = 1; rowNumber < rows.length; rowNumber++) {
        const sourceRow = rows[rowNumber];
        const booking = {};

        headers.forEach((header, columnNumber) => {
          booking[header] = sourceRow[columnNumber] ?? '';
        });

        if (cleanText(booking['Reservation number'])) {
          bookings.push(booking);
        }
      }

      if (!bookings.length) {
        throw new Error('No Booking.com reservation rows were found.');
      }

      return {
        headers,
        rows: bookings
      };
    }

    function normaliseBooking(rawBooking) {
      return {
        reservation_number: cleanText(rawBooking['Reservation number']),
        guest_name: cleanText(rawBooking['Guest name']),
        booking_status: cleanStatus(rawBooking['Status']),
        arrival: parseDate(rawBooking['Arrival']),
        departure: parseDate(rawBooking['Departure'])
      };
    }
