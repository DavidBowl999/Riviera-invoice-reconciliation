'use strict';

// link the Booking.com reference to its OPERA rows

function buildOperaReferenceIndex(records) {
      const index = new Map();

      for (const record of records) {
        if (!record.external_reference) continue;

        if (!index.has(record.external_reference)) {
          index.set(record.external_reference, []);
        }

        index.get(record.external_reference).push(record);
      }

      return index;
    }

    function getReferenceFamily(reference, index) {
      reference = cleanText(reference);

      let records = [...(index.get(reference) || [])];

      // RTCO rows belong to the same Booking.com booking
      if (/^\d{10}$/.test(reference)) {
        records.push(...(index.get(reference + 'RTCO') || []));
      }

      const seenLines = new Set();
      const result = [];

      for (const record of records) {
        const key = String(record.physical_line_number);

        if (!seenLines.has(key)) {
          seenLines.add(key);
          result.push(record);
        }
      }

      return result;
    }

    function getStayRecords(records) {
      return records.filter(record => OPERA_STAY.has(cleanStatus(record.opera_status)));
    }

    function getNonStayRecords(records) {
      return records.filter(record => {
        const status = cleanStatus(record.opera_status);
        return OPERA_CANCEL.has(status) || OPERA_NOSHOW.has(status);
      });
    }

    function countSameDateStayRooms(records, booking) {
      const uniqueRooms = new Set();

      for (const record of getStayRecords(records)) {
        if (record.arrival !== booking.arrival || record.departure !== booking.departure) {
          continue;
        }

        if (record.room_no) {
          uniqueRooms.add('room:' + record.room_no);
        } else if (record.confirmation_no) {
          uniqueRooms.add('confirmation:' + record.confirmation_no);
        } else {
          uniqueRooms.add('line:' + record.physical_line_number);
        }
      }

      return uniqueRooms.size;
    }

// decide whether the booking passes

function classifyBooking(booking, rawBooking, family, reportStart, reportEnd) {
      const status = cleanStatus(booking.booking_status);
      const commission = readMoney(rawBooking['Commission amount']);
      const roomCount = readRoomCount(rawBooking['Rooms']);

      const arrivalIsCovered = Boolean(
        booking.arrival &&
        reportStart <= booking.arrival &&
        booking.arrival <= reportEnd
      );

      const stays = getStayRecords(family);
      const nonStays = getNonStayRecords(family);
      const hasMixedOutcome = stays.length > 0 && nonStays.length > 0;
      const matchingRoomCount = countSameDateStayRooms(family, booking);

      if (BOOKING_STAY.has(status)) {
        if (!arrivalIsCovered) {
          return [
            RESULT_REVIEW,
            PRIORITY_DETAILS,
            `The OPERA report covers ${formatShortDate(reportStart)}-${formatShortDate(reportEnd)}, but this Booking.com arrival is ${formatShortDate(booking.arrival)}. This booking cannot be safely checked with the supplied OPERA file.`
          ];
        }

        if (!family.length) {
          return [
            RESULT_REVIEW,
            PRIORITY_COMMISSION,
            `Booking.com is charging ${formatCommission(rawBooking)} commission, but no OPERA record was found under this Booking.com reference or its RTCO companion reference.`
          ];
        }

        if (hasMixedOutcome) {
          return [
            RESULT_REVIEW,
            PRIORITY_COMMISSION,
            'OPERA contains both checked-out and cancelled/no-show records for this Booking.com reference family. Confirm which room(s) actually stayed before accepting the commission.'
          ];
        }

        if (nonStays.length && !stays.length) {
          const statuses = uniqueValues(nonStays.map(record => record.opera_status)).join(', ');

          return [
            RESULT_REVIEW,
            PRIORITY_COMMISSION,
            `Booking.com is charging ${formatCommission(rawBooking)} commission, but OPERA shows only ${statuses || 'cancelled/no-show'} for this reference. Check whether the hotel actually received payment before paying commission.`
          ];
        }

        if (stays.length) {
          if (matchingRoomCount >= roomCount) {
            return [RESULT_PASSED, '', ''];
          }

          if (matchingRoomCount === 0) {
            return [
              RESULT_REVIEW,
              PRIORITY_COMMISSION,
              'OPERA shows a checked-out stay under this reference, but not for the same arrival/departure dates as the Booking.com invoice. The reservation may have been altered manually; confirm the final stay/payment.'
            ];
          }

          return [
            RESULT_REVIEW,
            PRIORITY_COMMISSION,
            `Booking.com lists ${roomCount} room(s), but only ${matchingRoomCount} same-date checked-out room(s) were proven in OPERA for this reference family. Check for a partial cancellation or room split before accepting the full commission liability.`
          ];
        }

        return [
          RESULT_REVIEW,
          PRIORITY_COMMISSION,
          'Booking.com is charging commission, but the OPERA record does not prove a completed checked-out stay. Confirm payment/stay manually.'
        ];
      }

      if (BOOKING_NO_STAY.has(status)) {
        if (commission > 0.005) {
          if (stays.length && matchingRoomCount > 0 && !hasMixedOutcome) {
            return [
              RESULT_REVIEW,
              PRIORITY_DETAILS,
              `Booking.com says ${status}, but OPERA shows a checked-out stay. Booking.com is charging ${formatCommission(rawBooking)} commission; confirm the Booking.com status is correct.`
            ];
          }

          return [
            RESULT_REVIEW,
            PRIORITY_COMMISSION,
            `Booking.com says ${status} but is still charging ${formatCommission(rawBooking)} commission. Confirm that the hotel actually collected a cancellation/no-show charge before accepting this commission liability.`
          ];
        }

        if (stays.length && arrivalIsCovered) {
          return [
            RESULT_REVIEW,
            PRIORITY_DETAILS,
            `Booking.com says ${status} with no commission, but OPERA shows a checked-out stay under this reference. Check the reservation history/status.`
          ];
        }

        return [RESULT_PASSED, '', ''];
      }

      return [
        RESULT_REVIEW,
        PRIORITY_LOW,
        `Booking.com status ${status || 'blank'} is not recognised. Review it manually.`
      ];
    }

// make sure the two files make sense together

function validateFilePair(bookings, operaIndex, reportStart, reportEnd) {
      const okBookings = bookings.filter(booking => {
        return BOOKING_STAY.has(cleanStatus(booking.booking_status)) && booking.arrival;
      });

      const relevantBookings = okBookings.filter(booking => {
        return reportStart <= booking.arrival && booking.arrival <= reportEnd;
      });

      if (!relevantBookings.length) {
        throw new Error(
          `These files do not appear to cover the same stay period. The OPERA export covers arrivals ${reportStart} to ${reportEnd}, but no Booking.com OK reservations fall inside that range.`
        );
      }

      if (okBookings.length >= MIN_ROWS_FOR_GUARD) {
        const coverageRate = relevantBookings.length / okBookings.length;

        if (coverageRate < MIN_ARRIVAL_COVERAGE_RATE) {
          throw new Error(
            `The selected OPERA file does not cover enough of this Booking.com invoice to be trusted. It covers only ${relevantBookings.length} of ${okBookings.length} Booking.com OK arrivals (${Math.round(coverageRate * 100)}%). Please select the correct OPERA date range.`
          );
        }
      }

      const referenceHits = relevantBookings.filter(booking => {
        return getReferenceFamily(booking.reservation_number, operaIndex).length > 0;
      }).length;

      const hitRate = referenceHits / relevantBookings.length;

      if (relevantBookings.length >= MIN_ROWS_FOR_GUARD && hitRate < MIN_REFERENCE_HIT_RATE) {
        throw new Error(
          `The selected OPERA file does not look like the matching reconciliation report. Only ${referenceHits} of ${relevantBookings.length} in-range Booking.com stays (${Math.round(hitRate * 100)}%) have matching OPERA references.`
        );
      }

      return hitRate;
    }

// simple match labels for the screen

function buildComparisonChecks(booking, rawBooking, family) {
      const bookingStatus = cleanStatus(booking.booking_status);
      const stays = getStayRecords(family);
      const nonStays = getNonStayRecords(family);
      const roomCount = readRoomCount(rawBooking['Rooms']);
      const sameDateRooms = countSameDateStayRooms(family, booking);

      const commission = readMoney(rawBooking['Commission amount']);

      const checks = {
        reference: family.length ? 'MATCH' : 'NO MATCH',
        status: 'N/A',
        dates: 'N/A',
        rooms: 'N/A'
      };

      // no commission means a cancelled/no-show can pass without an OPERA row
      if (BOOKING_NO_STAY.has(bookingStatus) && commission <= 0.005 && !family.length) {
        checks.reference = 'N/A';
      }

      if (BOOKING_STAY.has(bookingStatus)) {
        checks.status = stays.length > 0 && nonStays.length === 0 ? 'MATCH' : 'NO MATCH';

        if (stays.length) {
          checks.dates = sameDateRooms > 0 ? 'MATCH' : 'NO MATCH';
          checks.rooms = sameDateRooms >= roomCount ? 'MATCH' : 'NO MATCH';
        }
      } else if (BOOKING_NO_STAY.has(bookingStatus)) {
        if (stays.length) {
          checks.status = 'NO MATCH';
        } else if (nonStays.length) {
          checks.status = 'MATCH';
        }
      }

      return checks;
    }

    function statusCellClass(bookingStatus, operaStatus) {
      bookingStatus = cleanStatus(bookingStatus);
      operaStatus = cleanStatus(operaStatus);

      if (BOOKING_STAY.has(bookingStatus)) {
        if (OPERA_STAY.has(operaStatus)) return 'match-cell';
        if (OPERA_CANCEL.has(operaStatus) || OPERA_NOSHOW.has(operaStatus)) return 'mismatch-cell';
        return 'neutral-cell';
      }

      if (BOOKING_NO_STAY.has(bookingStatus)) {
        if (OPERA_STAY.has(operaStatus)) return 'mismatch-cell';
        if (OPERA_CANCEL.has(operaStatus) || OPERA_NOSHOW.has(operaStatus)) return 'match-cell';
        return 'neutral-cell';
      }

      return 'neutral-cell';
    }

    function dateCellClass(bookingDate, operaDate) {
      if (!bookingDate || !operaDate) return 'neutral-cell';
      return bookingDate === operaDate ? 'match-cell' : 'mismatch-cell';
    }

// run the check for every Booking.com row

function runReconciliation(bookingText, operaText) {
      const parsedBooking = bookingRowsToObjects(parseCSV(bookingText));
      const rawBookings = parsedBooking.rows;
      const bookings = rawBookings.map(normaliseBooking);

      const parsedOpera = parseOpera(operaText);
      const operaIndex = buildOperaReferenceIndex(parsedOpera.records);

      const referenceHitRate = validateFilePair(
        bookings,
        operaIndex,
        parsedOpera.reportStart,
        parsedOpera.reportEnd
      );

      const comparisons = [];
      let passedCount = 0;

      for (let index = 0; index < bookings.length; index++) {
        const booking = bookings[index];
        const rawBooking = rawBookings[index];
        const family = getReferenceFamily(booking.reservation_number, operaIndex);

        const [result, priority, reason] = classifyBooking(
          booking,
          rawBooking,
          family,
          parsedOpera.reportStart,
          parsedOpera.reportEnd
        );

        if (result === RESULT_PASSED) {
          passedCount++;
        }

        comparisons.push({
          booking,
          rawBooking,
          family,
          result,
          priority,
          reason,
          checks: buildComparisonChecks(booking, rawBooking, family)
        });
      }

      const reviewItems = comparisons.filter(item => item.result === RESULT_REVIEW);

      const priorityCounts = {
        high: reviewItems.filter(item => item.priority === PRIORITY_COMMISSION).length,
        medium: reviewItems.filter(item => item.priority === PRIORITY_DETAILS).length,
        low: reviewItems.filter(item => item.priority === PRIORITY_LOW).length
      };

      return {
        comparisons,
        passedCount,
        reviewCount: reviewItems.length,
        priorityCounts,
        bookingCount: bookings.length,
        operaCount: parsedOpera.records.length,
        reportStart: parsedOpera.reportStart,
        reportEnd: parsedOpera.reportEnd,
        referenceHitRate,
        statusWarnings: parsedOpera.statusWarnings
      };
    }
