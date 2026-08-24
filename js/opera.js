'use strict';

// read the OPERA export

function parseOpera(text) {
      text = text.replace(/^\uFEFF/, '');

      const lines = text.split(/\n/);

      if (!lines.length || !lines[0].trim()) {
        throw new Error('The OPERA export is empty.');
      }

      const header = parseCSV(lines[0].replace(/\r$/, ''))[0].map(cleanText);

      for (const requiredColumn of REQUIRED_OPERA_COLUMNS) {
        if (!header.includes(requiredColumn)) {
          throw new Error(
            `This does not look like the required OPERA Delimited Data export. Missing field: ${requiredColumn}`
          );
        }
      }

      // stop if OPERA changes the report layout
      const expectedPositions = {
        EXTERNAL_REFERENCE: 12,
        DISP_ROOM_NO: 15,
        TRUNC_BEGIN: 19,
        TRUNC_END: 20,
        CONFIRMATION_NO: 21,
        ARRIVAL: 22
      };

      for (const [columnName, expectedPosition] of Object.entries(expectedPositions)) {
        if (header.indexOf(columnName) !== expectedPosition) {
          throw new Error(
            `The OPERA report layout is different from the expected format (${columnName}). The check has stopped rather than guess.`
          );
        }
      }

      const records = [];
      const reportDates = [];

      for (let lineNumber = 1; lineNumber < lines.length; lineNumber++) {
        const line = lines[lineNumber].replace(/\r$/, '');

        if (!/^\d{8},/.test(line)) continue;

        const row = parseCSV(line)[0];
        if (row.length <= 23) continue;

        const groupDate = parseDate(row[0]);
        if (groupDate) reportDates.push(groupDate);

        let statusIndex = -1;

        for (let column = 23; column < Math.min(row.length - 1, 60); column++) {
          const possibleStatus = cleanStatus(row[column]);
          const nextField = cleanStatus(row[column + 1]);

          if (OPERA_KNOWN.has(possibleStatus) && /^[A-Z0-9]{2,8}$/.test(nextField)) {
            statusIndex = column;
            break;
          }
        }

        if (statusIndex < 0) {
          throw new Error(
            `Could not read an OPERA reservation status on source line ${lineNumber + 1}. The check stopped rather than risk a bad result.`
          );
        }

        const guestNameParts = [];

        for (let column = statusIndex + 2; column < row.length && guestNameParts.length < 6; column++) {
          const value = cleanText(row[column]);

          if (/^\d{1,2}:\d{2}$/.test(value)) break;
          if (value) guestNameParts.push(value);
        }

        records.push({
          physical_line_number: lineNumber + 1,
          external_reference: cleanText(row[12]),
          room_no: cleanText(row[15]),
          arrival: parseDate(row[19]),
          departure: parseDate(row[20]),
          confirmation_no: cleanText(row[21]),
          opera_status: cleanStatus(row[statusIndex]),
          guest_name: guestNameParts.join(', ')
        });
      }

      if (!records.length) {
        throw new Error('No OPERA reservation records were parsed.');
      }

      if (!reportDates.length) {
        throw new Error('Could not determine the OPERA report date coverage.');
      }

      reportDates.sort();

      return {
        records,
        reportStart: reportDates[0],
        reportEnd: reportDates[reportDates.length - 1]
      };
    }
