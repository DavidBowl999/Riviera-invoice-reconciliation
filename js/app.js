'use strict';

// build the comparison cards

function makeElement(tagName, className, text) {
      const element = document.createElement(tagName);

      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;

      return element;
    }

    function addField(container, label, value) {
      container.appendChild(makeElement('div', 'field-label', label));
      container.appendChild(makeElement('div', 'field-value', value || '-'));
    }

    function checkBadgeClass(value) {
      if (value === 'MATCH') return 'check-badge match';
      if (value === 'NO MATCH') return 'check-badge no-match';
      return 'check-badge not-used';
    }

    function addCheck(container, label, value) {
      const row = makeElement('div', 'check-row');
      row.appendChild(makeElement('span', 'check-label', label));
      row.appendChild(makeElement('span', checkBadgeClass(value), value));
      container.appendChild(row);
    }

    function makeOperaTable(comparison) {
      if (!comparison.family.length) {
        return makeElement(
          'div',
          'no-opera',
          'No OPERA record was found for this Booking.com reference or its RTCO companion reference.'
        );
      }

      const wrap = makeElement('div', 'opera-table-wrap');
      const table = document.createElement('table');
      const head = document.createElement('thead');
      const headRow = document.createElement('tr');

      const columns = [
        'External reference',
        'Guest',
        'Status',
        'Arrival',
        'Departure',
        'Room',
        'Confirmation'
      ];

      for (const heading of columns) {
        headRow.appendChild(makeElement('th', '', heading));
      }

      head.appendChild(headRow);
      table.appendChild(head);

      const body = document.createElement('tbody');

      for (const opera of comparison.family) {
        const row = document.createElement('tr');

        const referenceCell = makeElement('td', 'match-cell', opera.external_reference || '-');
        const guestCell = makeElement('td', 'neutral-cell', opera.guest_name || '-');
        const statusCell = makeElement(
          'td',
          statusCellClass(comparison.booking.booking_status, opera.opera_status),
          opera.opera_status || '-'
        );
        const arrivalCell = makeElement(
          'td',
          dateCellClass(comparison.booking.arrival, opera.arrival),
          opera.arrival || '-'
        );
        const departureCell = makeElement(
          'td',
          dateCellClass(comparison.booking.departure, opera.departure),
          opera.departure || '-'
        );
        const roomCell = makeElement('td', 'neutral-cell', opera.room_no || '-');
        const confirmationCell = makeElement('td', 'neutral-cell', opera.confirmation_no || '-');

        row.append(
          referenceCell,
          guestCell,
          statusCell,
          arrivalCell,
          departureCell,
          roomCell,
          confirmationCell
        );

        body.appendChild(row);
      }

      table.appendChild(body);
      wrap.appendChild(table);

      return wrap;
    }

    function makeComparisonCard(comparison) {
      const cardClass = comparison.result === RESULT_REVIEW
        ? 'comparison-card review'
        : 'comparison-card';

      const card = makeElement('article', cardClass);

      const header = makeElement('div', 'card-header');
      const title = `${comparison.booking.reservation_number} - ${comparison.booking.guest_name || 'Guest name unavailable'}`;
      header.appendChild(makeElement('div', 'card-title', title));

      const badgeClass = comparison.result === RESULT_PASSED
        ? 'result-badge pass'
        : 'result-badge review';

      header.appendChild(makeElement('span', badgeClass, comparison.result));
      card.appendChild(header);

      const scrollWrap = makeElement('div', 'opera-table-wrap');
      const grid = makeElement('div', 'comparison-grid');

      const bookingPanel = makeElement('section', 'panel');
      bookingPanel.appendChild(makeElement('div', 'panel-title', 'Booking.com'));

      const bookingFields = makeElement('div', 'field-grid');
      addField(bookingFields, 'Reference', comparison.booking.reservation_number);
      addField(bookingFields, 'Guest', comparison.booking.guest_name);
      addField(bookingFields, 'Status', comparison.booking.booking_status);
      addField(bookingFields, 'Arrival', comparison.booking.arrival);
      addField(bookingFields, 'Departure', comparison.booking.departure);
      addField(bookingFields, 'Rooms', String(readRoomCount(comparison.rawBooking['Rooms'])));
      addField(bookingFields, 'Commission', formatCommission(comparison.rawBooking));
      bookingPanel.appendChild(bookingFields);

      const checksPanel = makeElement('section', 'panel');
      checksPanel.appendChild(makeElement('div', 'panel-title', 'Comparison'));

      const checkList = makeElement('div', 'check-list');
      addCheck(checkList, 'Reference', comparison.checks.reference);
      addCheck(checkList, 'Status', comparison.checks.status);
      addCheck(checkList, 'Dates', comparison.checks.dates);
      addCheck(checkList, 'Room count', comparison.checks.rooms);
      checksPanel.appendChild(checkList);

      const operaPanel = makeElement('section', 'panel');
      operaPanel.appendChild(makeElement('div', 'panel-title', `OPERA - ${comparison.family.length} record(s)`));
      operaPanel.appendChild(makeOperaTable(comparison));

      grid.append(bookingPanel, checksPanel, operaPanel);
      scrollWrap.appendChild(grid);
      card.appendChild(scrollWrap);

      if (comparison.reason) {
        const reasonText = comparison.priority
          ? `${comparison.priority}: ${comparison.reason}`
          : comparison.reason;

        card.appendChild(makeElement('div', 'reason-box', reasonText));
      }

      return card;
    }

// page buttons and file selection

let bookingFile = null;
    let operaFile = null;
    let lastResult = null;
    let currentFilter = 'review';

    const bookingInput = document.getElementById('bookingFile');
    const operaInput = document.getElementById('operaFile');
    const runButton = document.getElementById('runButton');
    const statusLine = document.getElementById('statusLine');
    const errorBox = document.getElementById('errorBox');
    const comparisonList = document.getElementById('comparisonList');
    const filterButtons = [...document.querySelectorAll('.filter-button')];

    function updateReadyState() {
      runButton.disabled = !(bookingFile && operaFile);
    }

    function attachDropZone(zone, input, setFile, nameElement) {
      input.addEventListener('change', () => {
        if (!input.files[0]) return;

        setFile(input.files[0]);
        nameElement.textContent = input.files[0].name;
        updateReadyState();
      });

      zone.addEventListener('dragover', event => {
        event.preventDefault();
        zone.classList.add('dragging');
      });

      zone.addEventListener('dragleave', () => {
        zone.classList.remove('dragging');
      });

      zone.addEventListener('drop', event => {
        event.preventDefault();
        zone.classList.remove('dragging');

        if (!event.dataTransfer.files[0]) return;

        setFile(event.dataTransfer.files[0]);
        nameElement.textContent = event.dataTransfer.files[0].name;
        updateReadyState();
      });
    }

    attachDropZone(
      document.getElementById('bookingDrop'),
      bookingInput,
      file => bookingFile = file,
      document.getElementById('bookingName')
    );

    attachDropZone(
      document.getElementById('operaDrop'),
      operaInput,
      file => operaFile = file,
      document.getElementById('operaName')
    );

    function sortReviewComparisons(items) {
      const priorityOrder = {
        [PRIORITY_COMMISSION]: 0,
        [PRIORITY_DETAILS]: 1,
        [PRIORITY_LOW]: 2
      };

      return [...items].sort((first, second) => {
        const firstPriority = priorityOrder[first.priority] ?? 99;
        const secondPriority = priorityOrder[second.priority] ?? 99;

        if (firstPriority !== secondPriority) {
          return firstPriority - secondPriority;
        }

        const guestDifference = first.booking.guest_name.localeCompare(second.booking.guest_name);
        if (guestDifference !== 0) return guestDifference;

        return first.booking.reservation_number.localeCompare(second.booking.reservation_number);
      });
    }

    function renderComparisons() {
      comparisonList.innerHTML = '';

      if (!lastResult) {
        comparisonList.appendChild(
          makeElement('div', 'empty-state', 'Run a check to see the comparisons.')
        );
        return;
      }

      let visibleItems = lastResult.comparisons;

      if (currentFilter === 'review') {
        visibleItems = sortReviewComparisons(
          visibleItems.filter(item => item.result === RESULT_REVIEW)
        );
      } else if (currentFilter === 'passed') {
        visibleItems = visibleItems.filter(item => item.result === RESULT_PASSED);
      }

      if (!visibleItems.length) {
        comparisonList.appendChild(
          makeElement('div', 'empty-state', 'No bookings are in this view.')
        );
        return;
      }

      for (const comparison of visibleItems) {
        comparisonList.appendChild(makeComparisonCard(comparison));
      }
    }

    function setFilter(filter) {
      currentFilter = filter;

      for (const button of filterButtons) {
        button.classList.toggle('active', button.dataset.filter === filter);
      }

      renderComparisons();
    }

    for (const button of filterButtons) {
      button.addEventListener('click', () => {
        setFilter(button.dataset.filter);
      });
    }

    function setSummary(result) {
      document.getElementById('passedCount').textContent = result.passedCount;
      document.getElementById('reviewCount').textContent = result.reviewCount;
      document.getElementById('highCount').textContent = result.priorityCounts.high;
      document.getElementById('mediumCount').textContent = result.priorityCounts.medium;
      document.getElementById('lowCount').textContent = result.priorityCounts.low;
    }

    function clearSummary() {
      document.getElementById('passedCount').textContent = '-';
      document.getElementById('reviewCount').textContent = '-';
      document.getElementById('highCount').textContent = '-';
      document.getElementById('mediumCount').textContent = '-';
      document.getElementById('lowCount').textContent = '-';
    }

    function enableResultControls(enabled) {
      document.getElementById('downloadAll').disabled = !enabled;
      document.getElementById('downloadReview').disabled = !enabled;

      for (const button of filterButtons) {
        button.disabled = !enabled;
      }
    }

    runButton.addEventListener('click', async () => {
      errorBox.style.display = 'none';
      errorBox.textContent = '';
      runButton.disabled = true;
      enableResultControls(false);
      statusLine.textContent = 'Checking the invoice...';

      try {
        const [bookingText, operaText] = await Promise.all([
          bookingFile.text(),
          operaFile.text()
        ]);

        lastResult = runReconciliation(bookingText, operaText);

        setSummary(lastResult);
        enableResultControls(true);
        setFilter('review');

        const statusWarning = lastResult.statusWarnings.length
          ? ` ${lastResult.statusWarnings.length} OPERA row(s) used an unfamiliar or blank status and were kept for manual review.`
          : '';

        statusLine.textContent =
          `Done - ${lastResult.bookingCount} Booking.com rows checked. ` +
          `OPERA arrivals ${formatShortDate(lastResult.reportStart)}-${formatShortDate(lastResult.reportEnd)}. ` +
          `Reference hit rate ${Math.round(lastResult.referenceHitRate * 100)}%.` +
          statusWarning;
      } catch (error) {
        lastResult = null;
        clearSummary();
        enableResultControls(false);
        renderComparisons();

        statusLine.textContent = 'Check stopped - the input files need attention.';
        errorBox.textContent = error?.message || String(error);
        errorBox.style.display = 'block';
      } finally {
        updateReadyState();
      }
    });

    document.getElementById('downloadAll').addEventListener('click', () => {
      if (!lastResult) return;

      downloadText(
        'Riviera_Invoice_Reconciliation_All.csv',
        makeComparisonCSV(lastResult.comparisons)
      );
    });

    document.getElementById('downloadReview').addEventListener('click', () => {
      if (!lastResult) return;

      const reviewOnly = sortReviewComparisons(
        lastResult.comparisons.filter(item => item.result === RESULT_REVIEW)
      );

      downloadText(
        'Riviera_Invoice_Reconciliation_Review.csv',
        makeComparisonCSV(reviewOnly)
      );
    });

// a couple of quick checks in case this gets edited later

function runSafetyTests() {
      const booking = {
        booking_status: 'OK',
        arrival: '2026-07-01',
        departure: '2026-07-02'
      };

      const rawBooking = {
        'Commission amount': '20',
        'Currency': 'GBP',
        'Rooms': '1'
      };

      const cancelled = [{
        opera_status: 'CXL',
        arrival: '2026-07-01',
        departure: '2026-07-02',
        room_no: '1'
      }];

      const checkedOut = [{
        opera_status: 'CKOT',
        arrival: '2026-07-01',
        departure: '2026-07-02',
        room_no: '1'
      }];

      const mixed = [...checkedOut, ...cancelled];

      const tests = [
        classifyBooking(booking, rawBooking, cancelled, '2026-07-01', '2026-07-31')[0] === RESULT_REVIEW,
        classifyBooking(booking, rawBooking, mixed, '2026-07-01', '2026-07-31')[0] === RESULT_REVIEW,
        classifyBooking(booking, rawBooking, [], '2026-07-01', '2026-07-31')[0] === RESULT_REVIEW,
        classifyBooking(booking, rawBooking, checkedOut, '2026-07-01', '2026-07-31')[0] === RESULT_PASSED
      ];

      if (tests.some(test => !test)) {
        runButton.disabled = true;
        throw new Error('Internal safety test failed. Do not use this copy.');
      }
    }

    runSafetyTests();
