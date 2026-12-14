(function () {
  'use strict';

  var Core = window.MwalidaCore;
  var I18n = window.MwalidaI18n;

  if (!Core || !I18n) {
    console.error('MwalidaCore or MwalidaI18n failed to load.');
    return;
  }

  var state = loadState();
  var activePriceRec = Core.getCurrentPriceRecord(state.pricingHistory);

  var ui = {
    customerSection: 'dashboard',
    operatorSection: 'overview',
    sidebarCollapsed: false,
    mobileMenuOpen: false,
    loginStep: 1,
    loginSelectedRole: 'customer',
    loginUsername: '',
    loginPassword: '',
    loginError: null,
    openAccordion: 'specs',
    customerSearch: '',
    customerStatusFilter: 'all',
    billSearch: '',
    billPeriodFilter: 'all',
    billStatusFilter: 'all',
    selectedPricingModel: activePriceRec.pricingModel || 'monthly',
    billPricingModel: activePriceRec.pricingModel || 'monthly',
    billPreview: null,
    paySelectedBillId: null,
    payMethod: 'fastpay',
    lastReceipt: null,
    modal: null,
    formErrors: {},
    toasts: []
  };

  // Optional URL params for automated checks (?autostart=1&role=customer|operator)
  (function applyQueryParams() {
    try {
      var params = new URLSearchParams(window.location.search);
      var roleParam = params.get('role');
      var autostart = params.get('autostart');
      if (roleParam === 'customer' || roleParam === 'operator') {
        state.role = roleParam;
        saveState();
      } else if (autostart === '1' && state.role === 'login') {
        state.role = 'customer';
        saveState();
      }
    } catch (err) {
      // Ignore environments without URLSearchParams
    }
  })();

  function loadState() {
    try {
      var raw = window.localStorage.getItem(Core.STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.version === 2 && Array.isArray(parsed.customers)) {
          if (!parsed.timer) parsed.timer = { running: false, elapsedSeconds: 9300 };
          if (!parsed.exchangeRate) parsed.exchangeRate = Core.DEFAULT_EXCHANGE_RATE;
          if (!parsed.preferences) parsed.preferences = { lang: 'en', theme: 'light', uiMode: 'advanced' };
          if (!parsed.preferences.uiMode) parsed.preferences.uiMode = 'advanced';
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Could not read localStorage, falling back to demo data.', err);
    }
    return Core.createInitialState();
  }

  function saveState() {
    try {
      window.localStorage.setItem(Core.STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist to localStorage.', err);
    }
  }

  function t(key, params) {
    return I18n.translate(state.preferences.lang, key, params);
  }

  function isSimpleMode() {
    return state.preferences.uiMode === 'simple';
  }

  function formatCurrency(amount) {
    return Core.formatIQD(amount, t('currency_iqd'));
  }

  function formatDual(amount) {
    return Core.formatDualCurrency(amount, state.exchangeRate, t('currency_iqd'));
  }

  function formatDualHtml(amount) {
    var num = Math.round(Number(amount) || 0).toLocaleString('en-US');
    var usd = Core.formatUSD(amount, state.exchangeRate);
    return (
      '<span class="mono">' +
      num +
      '</span> ' +
      escapeHtml(t('currency_iqd')) +
      ' <span class="dual-inline-usd">/ ' +
      escapeHtml(usd) +
      '</span>'
    );
  }

  function formatDualStackedHtml(amount) {
    var num = Math.round(Number(amount) || 0).toLocaleString('en-US');
    var usd = Core.formatUSD(amount, state.exchangeRate);
    return (
      '<span class="mono">' +
      num +
      '</span> ' +
      escapeHtml(t('currency_iqd')) +
      '<span class="dual-val-sub mono">' +
      escapeHtml(usd) +
      '</span>'
    );
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '—';
    return isoStr.replace('T', ' · ').slice(0, 18);
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function resolveErrText(errVal) {
    if (!errVal) return '';
    if (typeof errVal === 'string') return t(errVal);
    return t(errVal.key, errVal.params);
  }

  function formatFormula(totals) {
    var model = totals.pricingModel || 'monthly';
    var key =
      model === 'hourly'
        ? 'formula_hourly_explained'
        : model === 'cycle'
        ? 'formula_cycle_explained'
        : 'formula_monthly_explained';
    return t(key, {
      amp: totals.amperes,
      qty: totals.unitQuantity || 1,
      rate: formatDual(totals.pricePerAmpere),
      add: formatDual(totals.additionalCharges),
      disc: formatDual(totals.discount),
      total: formatDual(totals.totalDue)
    });
  }

  function applyDocumentPreferences() {
    var langMeta = I18n.LANGUAGES[state.preferences.lang] || I18n.LANGUAGES.en;
    document.documentElement.lang = langMeta.code;
    document.documentElement.dir = langMeta.dir;
    if (state.preferences.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }

  function showToast(message, tone) {
    var id = 'toast-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6);
    ui.toasts.push({ id: id, message: message, tone: tone || 'ok' });
    renderToasts();
    window.setTimeout(function () {
      ui.toasts = ui.toasts.filter(function (item) {
        return item.id !== id;
      });
      renderToasts();
    }, 3800);
  }

  function icon(name, size) {
    var s = size || 18;
    var paths = {
      bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
      moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
      menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
      panelLeft: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
      check: '<path d="M20 6L9 17l-5-5"/>',
      checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>',
      alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
      powerOff: '<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>',
      calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
      creditCard: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
      bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
      user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
      megaphone: '<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
      edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
      printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
      home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      play: '<polygon points="6 4 20 12 6 20 6 4"/>',
      pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
      chevronDown: '<polyline points="6 9 12 15 18 9"/>',
      arrowUpRight: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'
    };
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (paths[name] || paths.bolt) +
      '</svg>'
    );
  }

  function statusBadgeHtml(status) {
    var map = {
      running: { cls: 'ok', ic: 'checkCircle', key: 'status_running' },
      stopped: { cls: 'danger', ic: 'powerOff', key: 'status_stopped' },
      maintenance: { cls: 'warn', ic: 'wrench', key: 'status_maintenance' },
      overload: { cls: 'danger', ic: 'alert', key: 'status_overload' },
      paid: { cls: 'ok', ic: 'checkCircle', key: 'bill_paid' },
      unpaid: { cls: 'warn', ic: 'alert', key: 'bill_unpaid' },
      overdue: { cls: 'danger', ic: 'alert', key: 'bill_overdue' },
      active: { cls: 'ok', ic: 'checkCircle', key: 'acc_active' },
      suspended: { cls: 'neutral', ic: 'powerOff', key: 'acc_suspended' }
    };
    var cfg = map[status] || { cls: 'neutral', ic: 'alert', key: status };
    return '<span class="status-badge ' + cfg.cls + '">' + icon(cfg.ic, 14) + '<span>' + escapeHtml(t(cfg.key)) + '</span></span>';
  }

  function getActiveCustomer() {
    var found = state.customers.find(function (c) {
      return c.id === state.activeCustomerId;
    });
    return found || state.customers[0] || null;
  }

  function getUnreadCount() {
    return state.notifications.filter(function (n) {
      return !n.read;
    }).length;
  }

  function getTodayKey() {
    return 'monday';
  }

  // ---------- LIVE TIMER HELPERS ----------
  function formatTimerParts(sec) {
    var total = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return {
      hhmm: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'),
      secs: ':' + String(s).padStart(2, '0'),
      progress: ((total % 14400) / 14400) // 4-hour cycle arc
    };
  }

  function tickTimerDom() {
    if (!state.timer || !state.timer.running) return;
    state.timer.elapsedSeconds += 1;
    if (state.timer.elapsedSeconds % 5 === 0) {
      saveState();
    }
    var parts = formatTimerParts(state.timer.elapsedSeconds);
    var clockEl = document.getElementById('bento-timer-clock');
    var secsEl = document.getElementById('bento-timer-secs');
    var arcEl = document.getElementById('bento-timer-arc');
    if (clockEl) clockEl.textContent = parts.hhmm;
    if (secsEl) secsEl.textContent = parts.secs;
    if (arcEl) {
      var circ = 364.42;
      arcEl.setAttribute('stroke-dashoffset', String((circ * (1 - parts.progress)).toFixed(2)));
    }
  }

  window.setInterval(tickTimerDom, 1000);

  // ---------- PURE SVG DATA VISUALIZATIONS ----------
  function renderWeeklyHoursBarChartSvg() {
    var stats = Core.calculateWeeklyScheduleStats(state.schedule);
    var maxH = Math.max(14, stats.peakDay ? stats.peakDay.hours : 14);
    var svgW = 308;
    var chartBottom = 108;
    var barMaxH = 74;

    var bars = stats.days
      .map(function (d, idx) {
        var x = 16 + idx * 42;
        var h = Math.max(10, Math.round((d.hours / maxH) * barMaxH));
        var y = chartBottom - h;
        var isPeak = stats.peakDay && d.day === stats.peakDay.day && d.hours > 0;
        var fill = isPeak ? '#F5C451' : 'currentColor';
        var opacity = isPeak ? '1' : d.hours > 0 ? '0.82' : '0.2';
        var peakBadge = isPeak
          ? '<rect x="' +
            (x - 12) +
            '" y="' +
            Math.max(2, y - 24) +
            '" width="36" height="18" rx="9" fill="#F5C451"></rect>' +
            '<text x="' +
            (x + 6) +
            '" y="' +
            Math.max(14, y - 12) +
            '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#18181B">' +
            d.hours.toFixed(1) +
            'h</text>'
          : '';
        return (
          '<g>' +
          peakBadge +
          '<rect x="' +
          x +
          '" y="' +
          y +
          '" width="12" height="' +
          h +
          '" rx="6" fill="' +
          fill +
          '" opacity="' +
          opacity +
          '"></rect>' +
          '<circle cx="' +
          (x + 6) +
          '" cy="' +
          (chartBottom + 7) +
          '" r="2" fill="' +
          (isPeak ? '#F5C451' : 'currentColor') +
          '" opacity="0.45"></circle>' +
          '<text x="' +
          (x + 6) +
          '" y="132" text-anchor="middle" font-size="11" font-weight="600" fill="currentColor" opacity="0.65">' +
          escapeHtml(t('day_short_' + d.day)) +
          '</text>' +
          '</g>'
        );
      })
      .join('');

    return {
      totalHours: stats.totalHours,
      svg:
        '<svg class="bento-svg-chart" viewBox="0 0 ' +
        svgW +
        ' 142" role="img" aria-label="' +
        escapeHtml(t('bento_weekly_hours_title')) +
        '">' +
        '<line x1="8" y1="' +
        (chartBottom + 7) +
        '" x2="' +
        (svgW - 8) +
        '" y2="' +
        (chartBottom + 7) +
        '" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="3 3"/>' +
        bars +
        '</svg>'
    };
  }

  function renderTimerRingWidget() {
    var parts = formatTimerParts(state.timer.elapsedSeconds);
    var circ = 364.42; // 2 * PI * 58
    var offset = (circ * (1 - parts.progress)).toFixed(2);
    var running = Boolean(state.timer.running);

    return (
      '<section class="bento-card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h2 class="card-title">' +
      escapeHtml(t('bento_timer_title')) +
      '</h2>' +
      '<div style="font-size:12px;color:var(--text-muted);">' +
      escapeHtml(t('bento_timer_sub')) +
      '</div>' +
      '</div>' +
      '<button type="button" class="card-circle-btn" data-action="navigate" data-section="' +
      (state.role === 'customer' ? 'schedule' : 'status') +
      '" aria-label="' +
      escapeHtml(t('view_full_schedule')) +
      '">' +
      icon('arrowUpRight', 15) +
      '</button>' +
      '</div>' +
      '<div class="bento-timer-wrap">' +
      '<div class="bento-timer-ring-box">' +
      '<svg width="158" height="158" viewBox="0 0 158 158" aria-hidden="true">' +
      '<circle cx="79" cy="79" r="58" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="10" stroke-dasharray="3 5"/>' +
      '<circle id="bento-timer-arc" cx="79" cy="79" r="58" fill="none" stroke="#F5C451" stroke-width="10" stroke-linecap="round" stroke-dasharray="' +
      circ +
      '" stroke-dashoffset="' +
      offset +
      '" transform="rotate(-90 79 79)"/>' +
      '</svg>' +
      '<div class="bento-timer-center">' +
      '<div id="bento-timer-clock" class="bento-timer-clock mono">' +
      parts.hhmm +
      '</div>' +
      '<div id="bento-timer-secs" class="mono" style="font-size:12px;color:var(--text-muted);">' +
      parts.secs +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="bento-timer-controls">' +
      '<div class="btn-group">' +
      '<button type="button" class="card-circle-btn" data-action="timer-toggle" aria-label="' +
      escapeHtml(t(running ? 'bento_timer_pause' : 'bento_timer_play')) +
      '" title="' +
      escapeHtml(t(running ? 'bento_timer_pause' : 'bento_timer_play')) +
      '">' +
      icon(running ? 'pause' : 'play', 14) +
      '</button>' +
      '<button type="button" class="card-circle-btn" data-action="timer-reset" aria-label="' +
      escapeHtml(t('bento_timer_reset')) +
      '" title="' +
      escapeHtml(t('bento_timer_reset')) +
      '">' +
      icon('refresh', 14) +
      '</button>' +
      '</div>' +
      '<span class="status-badge ' +
      (running ? 'ok' : 'neutral') +
      '">' +
      icon('bolt', 13) +
      '<span>' +
      escapeHtml(t('status_' + state.generator.status)) +
      '</span></span>' +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderCollectionDonutCard(summary) {
    var total = Math.max(1, summary.paidAmount + summary.unpaidAmount + summary.overdueAmount);
    var paidPct = Math.round((summary.paidAmount / total) * 100);
    var unpaidPct = Math.round((summary.unpaidAmount / total) * 100);
    var overduePct = Math.max(0, 100 - paidPct - unpaidPct);

    var circ = 263.89; // 2 * PI * 42
    var paidLen = (circ * paidPct) / 100;
    var unpaidLen = (circ * unpaidPct) / 100;
    var overdueLen = (circ * overduePct) / 100;

    return (
      '<section class="bento-card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h2 class="card-title">' +
      escapeHtml(t('bento_collection_title')) +
      '</h2>' +
      '<div style="font-size:12px;color:var(--text-muted);">' +
      escapeHtml(t('bento_collection_sub')) +
      '</div>' +
      '</div>' +
      '<span class="mono" style="font-weight:700;font-size:18px;">' +
      summary.collectionPct +
      '%</span>' +
      '</div>' +
      '<div class="donut-layout">' +
      '<div style="position:relative;width:112px;height:112px;flex-shrink:0;">' +
      '<svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">' +
      '<circle cx="56" cy="56" r="42" fill="none" stroke="currentColor" stroke-opacity="0.1" stroke-width="14"/>' +
      '<circle cx="56" cy="56" r="42" fill="none" stroke="#10B981" stroke-width="14" stroke-dasharray="' +
      paidLen.toFixed(1) +
      ' ' +
      circ +
      '" transform="rotate(-90 56 56)"/>' +
      '<circle cx="56" cy="56" r="42" fill="none" stroke="#F5C451" stroke-width="14" stroke-dasharray="' +
      unpaidLen.toFixed(1) +
      ' ' +
      circ +
      '" stroke-dashoffset="-' +
      paidLen.toFixed(1) +
      '" transform="rotate(-90 56 56)"/>' +
      '<circle cx="56" cy="56" r="42" fill="none" stroke="#EF4444" stroke-width="14" stroke-dasharray="' +
      overdueLen.toFixed(1) +
      ' ' +
      circ +
      '" stroke-dashoffset="-' +
      (paidLen + unpaidLen).toFixed(1) +
      '" transform="rotate(-90 56 56)"/>' +
      '</svg>' +
      '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:700;" class="mono">' +
      summary.collectionPct +
      '%</div>' +
      '</div>' +
      '<div class="stack" style="gap:8px;flex:1;min-width:150px;">' +
      '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>● ' +
      escapeHtml(t('bill_paid')) +
      '</span><strong class="mono">' +
      summary.paidBillsCount +
      ' (' +
      paidPct +
      '%)</strong></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span style="color:var(--status-warn);">● ' +
      escapeHtml(t('bill_unpaid')) +
      '</span><strong class="mono">' +
      summary.unpaidBillsCount +
      ' (' +
      unpaidPct +
      '%)</strong></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span style="color:var(--status-danger);">● ' +
      escapeHtml(t('bill_overdue')) +
      '</span><strong class="mono">' +
      summary.overdueBillsCount +
      ' (' +
      overduePct +
      '%)</strong></div>' +
      '<div class="stacked-bar" aria-hidden="true">' +
      '<div class="stacked-seg-paid" style="width:' +
      paidPct +
      '%"></div>' +
      '<div class="stacked-seg-unpaid" style="width:' +
      unpaidPct +
      '%"></div>' +
      '<div class="stacked-seg-overdue" style="width:' +
      overduePct +
      '%"></div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  // ---------- TOP BAR & NAVIGATION ----------
  function renderTopBar() {
    var isDark = state.preferences.theme === 'dark';
    var simple = isSimpleMode();
    var langOpts = Object.keys(I18n.LANGUAGES)
      .map(function (code) {
        var meta = I18n.LANGUAGES[code];
        return (
          '<option value="' +
          code +
          '"' +
          (state.preferences.lang === code ? ' selected' : '') +
          '>' +
          escapeHtml(meta.label) +
          '</option>'
        );
      })
      .join('');

    var modeToggle =
      state.role !== 'login'
        ? '<div class="mode-pill-group" role="group" aria-label="' +
          escapeHtml(t('ui_mode_label')) +
          '">' +
          '<button type="button" class="mode-pill-btn' +
          (simple ? ' active' : '') +
          '" data-action="set-ui-mode" data-mode="simple">' +
          escapeHtml(t('mode_simple')) +
          '</button>' +
          '<button type="button" class="mode-pill-btn' +
          (!simple ? ' active' : '') +
          '" data-action="set-ui-mode" data-mode="advanced">' +
          escapeHtml(t('mode_advanced')) +
          '</button>' +
          '</div>'
        : '';

    var roleSwitchBtn =
      state.role !== 'login'
        ? '<button type="button" class="btn btn-sm" data-action="go-login-screen" aria-label="' +
          escapeHtml(t('switch_role')) +
          '" title="' +
          escapeHtml(t('switch_role')) +
          '">' +
          icon('lock', 14) +
          '<span class="switch-role-label">' +
          escapeHtml(t('switch_role')) +
          '</span></button>'
        : '';

    var mobileMenuBtn =
      state.role !== 'login'
        ? '<button type="button" class="icon-btn mobile-menu-btn" data-action="toggle-mobile-menu" aria-label="' +
          escapeHtml(t(ui.mobileMenuOpen ? 'close_menu' : 'open_menu')) +
          '" aria-expanded="' +
          (ui.mobileMenuOpen ? 'true' : 'false') +
          '">' +
          icon(ui.mobileMenuOpen ? 'x' : 'menu', 18) +
          '</button>'
        : '';

    return (
      '<header class="topbar no-print">' +
      '<div class="topbar-brand-group">' +
      mobileMenuBtn +
      '<button type="button" class="brand-mark" data-action="go-login-screen">' +
      '<span class="brand-icon">' +
      icon('bolt', 16) +
      '</span>' +
      '<span class="brand-text-hide-xs">' +
      escapeHtml(t('app_name')) +
      '</span>' +
      '</button>' +
      '</div>' +
      '<div class="topbar-controls">' +
      modeToggle +
      roleSwitchBtn +
      '<label for="lang-select" class="sr-only">' +
      escapeHtml(t('language_label')) +
      '</label>' +
      '<select id="lang-select" class="select-compact" data-action="change-language" aria-label="' +
      escapeHtml(t('language_label')) +
      '">' +
      langOpts +
      '</select>' +
      '<button type="button" class="icon-btn" data-action="toggle-theme" aria-label="' +
      escapeHtml(t(isDark ? 'theme_toggle_light' : 'theme_toggle_dark')) +
      '" title="' +
      escapeHtml(t(isDark ? 'theme_toggle_light' : 'theme_toggle_dark')) +
      '">' +
      icon(isDark ? 'sun' : 'moon', 17) +
      '</button>' +
      '</div>' +
      '</header>'
    );
  }

  // ---------- 2-STEP ROLE-BASED LOGIN PORTAL ----------
  function renderLoginPortal() {
    var step = ui.loginStep || 1;
    var step1Html =
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('login_step1_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('login_step1_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '<div class="role-cards">' +
      '<section class="role-card">' +
      '<div class="stack">' +
      '<div class="role-card-icon">' +
      icon('home', 24) +
      '</div>' +
      '<h2 class="card-title" style="font-size:21px;">' +
      escapeHtml(t('role_customer_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('role_customer_desc')) +
      '</p>' +
      '</div>' +
      '<button type="button" class="btn btn-primary" data-action="select-login-role" data-role="customer">' +
      escapeHtml(t('role_customer_cta')) +
      '</button>' +
      '</section>' +
      '<section class="role-card">' +
      '<div class="stack">' +
      '<div class="role-card-icon">' +
      icon('settings', 24) +
      '</div>' +
      '<h2 class="card-title" style="font-size:21px;">' +
      escapeHtml(t('role_operator_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('role_operator_desc')) +
      '</p>' +
      '</div>' +
      '<button type="button" class="btn btn-primary" data-action="select-login-role" data-role="operator">' +
      escapeHtml(t('role_operator_cta')) +
      '</button>' +
      '</section>' +
      '</div>';

    var roleLabel =
      ui.loginSelectedRole === 'operator' ? t('role_operator_title') : t('role_customer_title');
    var demoHint =
      ui.loginSelectedRole === 'operator'
        ? t('login_demo_hint_operator')
        : t('login_demo_hint_customer');

    var step2Html =
      '<section class="login-step2-card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h1 class="card-title" style="font-size:22px;">' +
      escapeHtml(t('login_step2_title', { role: roleLabel })) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('login_step2_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '<form id="form-login-step2" class="stack">' +
      (ui.loginError
        ? '<div class="alert-error-box" role="alert">' + escapeHtml(t(ui.loginError)) + '</div>'
        : '') +
      '<div class="field">' +
      '<label for="login-username">' +
      escapeHtml(t('login_username_label')) +
      '</label>' +
      '<input id="login-username" name="username" type="text" class="input mono" value="' +
      escapeHtml(ui.loginUsername) +
      '" placeholder="' +
      (ui.loginSelectedRole === 'operator' ? 'OP-ADMIN' : 'SUB-101') +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="login-password">' +
      escapeHtml(t('login_password_label')) +
      '</label>' +
      '<input id="login-password" name="password" type="password" class="input mono" value="' +
      escapeHtml(ui.loginPassword) +
      '" placeholder="••••" required />' +
      '</div>' +
      '<div class="login-hint-box mono">' +
      escapeHtml(demoHint) +
      '</div>' +
      '<div class="btn-group">' +
      '<button type="submit" class="btn btn-primary">' +
      icon('lock', 15) +
      '<span>' +
      escapeHtml(t('login_signin_btn')) +
      '</span></button>' +
      '<button type="button" class="btn btn-gold" data-action="login-autofill">' +
      escapeHtml(t('login_autofill_btn')) +
      '</button>' +
      '<button type="button" class="btn" data-action="login-back-step1">' +
      escapeHtml(t('login_back_btn')) +
      '</button>' +
      '</div>' +
      '</form>' +
      '</section>';

    return (
      '<main class="login-shell">' +
      '<div class="demo-banner">' +
      '<span>' +
      escapeHtml(t('demo_access_badge')) +
      '</span>' +
      '<span>' +
      escapeHtml(t('app_tagline')) +
      '</span>' +
      '</div>' +
      (step === 1 ? step1Html : step2Html) +
      '<p style="margin-top:22px;font-size:13px;color:var(--text-muted);text-align:center;">' +
      escapeHtml(t('role_shared_note')) +
      ' · ' +
      escapeHtml(t('demo_data_notice')) +
      '</p>' +
      '</main>'
    );
  }

  function renderSidebar() {
    var isCustomer = state.role === 'customer';
    var unread = getUnreadCount();
    var navItems = isCustomer
      ? [
          { id: 'dashboard', icon: 'home', label: t('nav_cust_dashboard') },
          { id: 'schedule', icon: 'calendar', label: t('nav_cust_schedule') },
          { id: 'bills', icon: 'receipt', label: t('nav_cust_bills') },
          { id: 'pay', icon: 'creditCard', label: t('nav_cust_pay') },
          { id: 'notifications', icon: 'bell', label: t('nav_cust_notifications'), badge: unread },
          { id: 'subscription', icon: 'user', label: t('nav_cust_subscription') }
        ]
      : [
          { id: 'overview', icon: 'activity', label: t('nav_op_overview') },
          { id: 'customers', icon: 'users', label: t('nav_op_customers') },
          { id: 'status', icon: 'bolt', label: t('nav_op_status') },
          { id: 'schedule', icon: 'calendar', label: t('nav_op_schedule') },
          { id: 'billing', icon: 'receipt', label: t('nav_op_billing') },
          { id: 'incidents', icon: 'alert', label: t('nav_op_incidents') },
          { id: 'announcements', icon: 'megaphone', label: t('nav_op_announcements') },
          { id: 'settings', icon: 'settings', label: t('nav_op_settings') }
        ];

    var currentSection = isCustomer ? ui.customerSection : ui.operatorSection;

    var navHtml = navItems
      .map(function (item) {
        var active = item.id === currentSection ? ' active' : '';
        var badgeHtml =
          item.badge && item.badge > 0 ? '<span class="nav-count">' + item.badge + '</span>' : '';
        return (
          '<button type="button" class="nav-item' +
          active +
          '" data-action="navigate" data-section="' +
          item.id +
          '" aria-current="' +
          (active ? 'page' : 'false') +
          '">' +
          '<span class="nav-item-main">' +
          icon(item.icon, 18) +
          '<span class="nav-label">' +
          escapeHtml(item.label) +
          '</span>' +
          '</span>' +
          badgeHtml +
          '</button>'
        );
      })
      .join('');

    var roleTitle = isCustomer ? t('role_customer_title') : t('role_operator_title');
    var cust = getActiveCustomer();
    var roleSub = isCustomer && cust ? cust.name + ' · ' + cust.id : state.generator.name;

    return (
      '<div class="sidebar-backdrop' +
      (ui.mobileMenuOpen ? ' open' : '') +
      '" data-action="close-mobile-menu"></div>' +
      '<aside class="sidebar no-print' +
      (ui.sidebarCollapsed ? ' collapsed' : '') +
      (ui.mobileMenuOpen ? ' mobile-open' : '') +
      '" aria-label="Main Navigation">' +
      '<div class="sidebar-top">' +
      '<div class="sidebar-role-box">' +
      '<div class="sidebar-role-meta">' +
      '<div class="sidebar-role-title">' +
      escapeHtml(roleTitle) +
      '</div>' +
      '<div class="sidebar-role-sub">' +
      escapeHtml(roleSub) +
      '</div>' +
      '</div>' +
      '<button type="button" class="icon-btn desktop-collapse-btn" style="min-width:32px;height:32px;padding:0;" data-action="toggle-sidebar" aria-label="' +
      escapeHtml(t('collapse_sidebar')) +
      '">' +
      icon('panelLeft', 16) +
      '</button>' +
      '</div>' +
      '<nav class="nav-list">' +
      navHtml +
      '</nav>' +
      '</div>' +
      '<div class="sidebar-footer">' +
      '<p class="sidebar-footer-text">' +
      escapeHtml(t('app_tagline')) +
      '</p>' +
      '</div>' +
      '</aside>'
    );
  }

  // ---------- CUSTOMER VIEWS ----------
  function renderCustomerSwitcherHeader() {
    var opts = state.customers
      .map(function (c) {
        return (
          '<option value="' +
          escapeHtml(c.id) +
          '"' +
          (c.id === state.activeCustomerId ? ' selected' : '') +
          '>' +
          escapeHtml(c.name + ' (' + c.id + ')') +
          '</option>'
        );
      })
      .join('');
    return (
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '<label for="demo-household-select" style="font-size:12.5px;color:var(--text-muted);white-space:nowrap;">' +
      escapeHtml(t('demo_household_label')) +
      '</label>' +
      '<select id="demo-household-select" class="select-compact" data-action="switch-customer">' +
      opts +
      '</select>' +
      '</div>'
    );
  }

  function renderCustomerDashboard() {
    var gen = state.generator;
    var cust = getActiveCustomer();
    var todayKey = getTodayKey();
    var todaySlots = state.schedule.filter(function (s) {
      return s.day === todayKey;
    });
    var todayHours = Core.calculateDayTotalHours(state.schedule, todayKey);
    var priceRec = Core.getCurrentPriceRecord(state.pricingHistory);
    var currentRate = priceRec.pricePerAmpere;
    var weeklyStats = Core.calculateWeeklyScheduleStats(state.schedule);
    var loadPct = Math.min(100, Math.round((gen.currentLoadAmperes / Math.max(1, gen.maxAmperes)) * 100));
    var supplyPct = Math.min(100, Math.round((weeklyStats.totalHours / 168) * 100));
    var summary = Core.computeOperatorSummary(state);

    var custBills = state.bills
      .filter(function (b) {
        return cust && b.customerId === cust.id;
      })
      .sort(function (a, b) {
        return b.period.localeCompare(a.period);
      });
    var latestBill = custBills[0] || null;
    var latestTotals = latestBill ? Core.calculateBillTotals(latestBill) : null;
    var outstandingTotal = custBills.reduce(function (sum, b) {
      return sum + Core.calculateBillTotals(b).balanceDue;
    }, 0);

    var bannerTone =
      gen.status === 'overload' || gen.status === 'stopped'
        ? 'danger'
        : gen.status === 'maintenance'
        ? 'warn'
        : '';

    var todaySlotsHtml = todaySlots.length
      ? todaySlots
          .map(function (s) {
            return (
              '<div class="slot-row' +
              (s.type === 'outage' ? ' outage' : '') +
              '">' +
              '<div>' +
              '<div class="mono" style="font-weight:600;">' +
              escapeHtml(s.startTime + ' – ' + s.endTime) +
              '</div>' +
              '<div style="font-size:12.5px;color:var(--text-muted);">' +
              escapeHtml(s.note || t(s.type === 'outage' ? 'slot_outage' : 'slot_supply')) +
              '</div>' +
              '</div>' +
              '<span class="mono" style="font-size:12.5px;color:var(--text-secondary);">' +
              Core.calculateSlotHours(s.startTime, s.endTime).toFixed(1) +
              ' ' +
              escapeHtml(t('hours_short')) +
              '</span>' +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_slots_day')) + '</div>';

    var annHtml = state.announcements
      .slice(0, 3)
      .map(function (ann) {
        return (
          '<div class="list-row">' +
          '<div class="stack" style="gap:4px;">' +
          '<div style="font-weight:600;">' +
          escapeHtml(ann.title) +
          '</div>' +
          '<div style="font-size:13.5px;color:var(--text-secondary);">' +
          escapeHtml(ann.body) +
          '</div>' +
          '<div class="meta-line">' +
          '<span>' +
          escapeHtml(t('cat_' + ann.category)) +
          '</span>' +
          '<span aria-hidden="true">·</span>' +
          '<span class="mono">' +
          escapeHtml(formatDateTime(ann.publishedAt)) +
          '</span>' +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    var greetingHeader =
      '<div class="bento-hero-bar">' +
      '<div style="flex:1;min-width:260px;">' +
      '<h1 class="bento-greeting-title">' +
      escapeHtml(t('welcome_greeting', { name: cust ? cust.name : t('role_customer_title') })) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('cust_dashboard_sub')) +
      '</p>' +
      (!isSimpleMode()
        ? '<div class="bento-progress-strip">' +
          '<div class="strip-item"><span class="strip-label">' +
          escapeHtml(t('bento_supply_pct')) +
          '</span><span class="strip-pill dark mono">' +
          supplyPct +
          '%</span></div>' +
          '<div class="strip-item"><span class="strip-label">' +
          escapeHtml(t('bento_load_pct')) +
          '</span><span class="strip-pill gold mono">' +
          loadPct +
          '%</span></div>' +
          '<div class="strip-item wide"><span class="strip-label">' +
          escapeHtml(t('bento_collected_pct')) +
          '</span><span class="strip-pill striped mono">' +
          summary.collectionPct +
          '%</span></div>' +
          '<div class="strip-item"><span class="strip-label">' +
          escapeHtml(t('bento_active_pct')) +
          '</span><span class="strip-pill outline mono">' +
          summary.activeCustomers +
          '/' +
          summary.totalCustomers +
          '</span></div>' +
          '</div>'
        : '') +
      '</div>' +
      '<div class="stack" style="align-items:flex-end;gap:12px;">' +
      renderCustomerSwitcherHeader() +
      '<div class="hero-stat-row">' +
      '<div class="hero-stat"><span class="hero-stat-icon">' +
      icon('bolt', 14) +
      '</span><div><div class="hero-stat-val mono" dir="ltr">' +
      (cust ? cust.amperes : 0) +
      'A</div><div class="hero-stat-label">' +
      escapeHtml(t('subscribed_amperes')) +
      '</div></div></div>' +
      '<div class="hero-stat"><span class="hero-stat-icon">' +
      icon('calendar', 14) +
      '</span><div><div class="hero-stat-val mono" dir="ltr">' +
      todayHours.toFixed(1) +
      'h</div><div class="hero-stat-label">' +
      escapeHtml(t('today_scheduled_hours')) +
      '</div></div></div>' +
      '</div>' +
      '</div>' +
      '</div>';

    var statusBanner =
      '<section class="status-hero-banner ' +
      bannerTone +
      '" aria-label="' +
      escapeHtml(t('kpi_gen_status')) +
      '">' +
      '<div class="stack" style="gap:8px;">' +
      '<div class="meta-line">' +
      statusBadgeHtml(gen.status) +
      '<span aria-hidden="true">·</span>' +
      '<span>' +
      escapeHtml(gen.name) +
      '</span>' +
      '</div>' +
      '<div style="font-size:16px;font-weight:700;color:var(--text-primary);">' +
      escapeHtml(gen.reason || t('status_' + gen.status)) +
      '</div>' +
      '<div class="meta-line">' +
      '<span>' +
      escapeHtml(t('last_updated')) +
      ': <strong class="mono">' +
      escapeHtml(formatDateTime(gen.lastUpdatedAt)) +
      '</strong></span>' +
      '<span aria-hidden="true">·</span>' +
      '<span>' +
      escapeHtml(t('current_period_label')) +
      ': <strong class="mono">' +
      escapeHtml(gen.activePeriodLabel) +
      '</strong></span>' +
      '</div>' +
      '</div>' +
      '<div class="btn-group">' +
      (outstandingTotal > 0
        ? '<button type="button" class="btn btn-emerald" data-action="navigate" data-section="pay">' +
          icon('creditCard', 16) +
          '<span>' +
          escapeHtml(t('pay_now_btn')) +
          '</span></button>'
        : '') +
      '<button type="button" class="btn" data-action="navigate" data-section="bills">' +
      icon('receipt', 15) +
      '<span>' +
      escapeHtml(t('view_my_bills')) +
      '</span></button>' +
      '</div>' +
      '</section>';

    // SIMPLE MODE STREAMLINED VIEW
    if (isSimpleMode()) {
      return (
        greetingHeader +
        '<div class="simple-tip-banner">' +
        icon('checkCircle', 18) +
        '<span>' +
        escapeHtml(t('simple_mode_tip')) +
        '</span>' +
        '</div>' +
        statusBanner +
        '<div class="grid-asymmetric">' +
        '<section class="card">' +
        '<div class="card-header">' +
        '<h2 class="card-title">' +
        escapeHtml(t('subscription_summary_title')) +
        '</h2>' +
        (latestBill ? statusBadgeHtml(latestBill.status) : '') +
        '</div>' +
        (cust
          ? '<div class="kv-list">' +
            '<div class="kv-item"><div class="kv-label">' +
            escapeHtml(t('subscribed_amperes')) +
            ' <span class="info-tip" title="' +
            escapeHtml(t('tooltip_amperes')) +
            '">?</span></div><div class="kv-val mono">' +
            cust.amperes +
            ' ' +
            escapeHtml(t('amperes_short')) +
            '</div></div>' +
            '<div class="kv-item"><div class="kv-label">' +
            escapeHtml(t('current_rate')) +
            ' <span class="info-tip" title="' +
            escapeHtml(t('tooltip_rate')) +
            '">?</span></div><div class="kv-val">' +
            formatDualStackedHtml(currentRate) +
            '</div></div>' +
            '<div class="kv-item"><div class="kv-label">' +
            escapeHtml(t('current_bill_due')) +
            '</div><div class="kv-val">' +
            formatDualStackedHtml(outstandingTotal) +
            '</div></div>' +
            '</div>' +
            '<div class="btn-group" style="margin-top:16px;">' +
            (outstandingTotal > 0
              ? '<button type="button" class="btn btn-emerald" data-action="navigate" data-section="pay">' +
                escapeHtml(t('pay_now_btn')) +
                '</button>'
              : '') +
            '<button type="button" class="btn btn-primary" data-action="navigate" data-section="bills">' +
            escapeHtml(t('view_my_bills')) +
            '</button>' +
            '</div>'
          : '') +
        '</section>' +
        '<section class="card">' +
        '<div class="card-header"><h2 class="card-title">' +
        escapeHtml(t('today_schedule_title')) +
        '</h2><button type="button" class="btn btn-sm" data-action="navigate" data-section="schedule">' +
        escapeHtml(t('view_full_schedule')) +
        '</button></div>' +
        '<div class="stack" style="gap:10px;">' +
        todaySlotsHtml +
        '</div>' +
        '</section>' +
        '</div>' +
        '<section class="card"><div class="card-header"><h2 class="card-title">' +
        escapeHtml(t('latest_announcements_title')) +
        '</h2></div>' +
        annHtml +
        '</section>'
      );
    }

    // ADVANCED MODE CREXTIO BENTO GRID
    var barChart = renderWeeklyHoursBarChartSvg();
    var unread = getUnreadCount();
    var checklistItems = [
      {
        ic: 'bolt',
        title: t('kpi_gen_status') + ': ' + t('status_' + gen.status),
        sub: gen.activePeriodLabel,
        done: gen.status === 'running'
      },
      {
        ic: 'receipt',
        title: latestBill ? latestBill.id + ' (' + t('bill_' + latestBill.status) + ')' : t('bills_title'),
        sub: latestTotals ? formatDual(latestTotals.balanceDue) : formatDual(0),
        done: outstandingTotal === 0
      },
      {
        ic: 'calendar',
        title: t('today_schedule_title'),
        sub: todayHours.toFixed(1) + ' ' + t('hours_short'),
        done: todayHours > 0
      },
      {
        ic: 'bell',
        title: t('nav_cust_notifications'),
        sub: unread + ' ' + t('unread_label'),
        done: unread === 0
      }
    ];
    var doneCount = checklistItems.filter(function (i) {
      return i.done;
    }).length;

    var profileCard =
      '<section class="profile-bento-card">' +
      '<div class="profile-avatar-stage">' +
      '<div class="profile-avatar-circle" aria-label="Profile Avatar Placeholder">' +
      '<svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">' +
      '<circle cx="12" cy="8" r="4"/>' +
      '<path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>' +
      '</svg>' +
      '</div>' +
      '</div>' +
      '<div class="profile-bento-footer">' +
      '<div>' +
      '<div style="font-size:18px;font-weight:700;">' +
      escapeHtml(cust ? cust.name : '—') +
      '</div>' +
      '<div style="font-size:12.5px;color:var(--text-secondary);" class="mono">' +
      escapeHtml(cust ? cust.id + ' · ' + cust.amperes + ' A' : '') +
      '</div>' +
      '</div>' +
      '<span class="profile-balance-pill mono">' +
      escapeHtml(formatDual(outstandingTotal)) +
      '</span>' +
      '</div>' +
      '</section>';

    var weeklyHoursCard =
      '<section class="bento-card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h2 class="card-title">' +
      escapeHtml(t('bento_weekly_hours_title')) +
      '</h2>' +
      '<div style="font-size:12px;color:var(--text-muted);">' +
      escapeHtml(t('bento_weekly_hours_sub')) +
      '</div>' +
      '</div>' +
      '<button type="button" class="card-circle-btn" data-action="navigate" data-section="schedule" aria-label="' +
      escapeHtml(t('view_full_schedule')) +
      '">' +
      icon('arrowUpRight', 15) +
      '</button>' +
      '</div>' +
      '<div class="bento-bar-chart-wrap">' +
      '<div class="bento-bar-header-num">' +
      '<span class="bento-big-num mono" dir="ltr">' +
      barChart.totalHours.toFixed(1) +
      ' h</span>' +
      '</div>' +
      barChart.svg +
      '</div>' +
      '</section>';

    var darkTasksCard =
      '<section class="bento-card-dark">' +
      '<div class="card-header">' +
      '<h2 class="card-title">' +
      escapeHtml(t('bento_tasks_title')) +
      '</h2>' +
      '<span class="mono" style="font-size:20px;font-weight:700;color:#F5C451;">' +
      doneCount +
      '/' +
      checklistItems.length +
      '</span>' +
      '</div>' +
      '<div class="task-list">' +
      checklistItems
        .map(function (it) {
          return (
            '<div class="task-row">' +
            '<div class="task-row-main">' +
            '<span class="task-icon-dot">' +
            icon(it.ic, 14) +
            '</span>' +
            '<div style="min-width:0;">' +
            '<div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
            escapeHtml(it.title) +
            '</div>' +
            '<div class="text-muted-on-dark mono" style="font-size:11.5px;">' +
            escapeHtml(it.sub) +
            '</div>' +
            '</div>' +
            '</div>' +
            '<span class="task-check-dot' +
            (it.done ? ' done' : '') +
            '">' +
            icon('check', 12) +
            '</span>' +
            '</div>'
          );
        })
        .join('') +
      '</div>' +
      '</section>';

    var accItems = [
      {
        id: 'specs',
        title: t('bento_accordion_specs'),
        body:
          escapeHtml(gen.name) +
          ' · ' +
          escapeHtml(gen.location) +
          ' · ' +
          '<strong class="mono">' +
          gen.capacityKva +
          ' kVA / ' +
          gen.maxAmperes +
          ' A</strong> (' +
          escapeHtml(t('load_reading')) +
          ': <strong class="mono">' +
          gen.currentLoadAmperes +
          ' A</strong>)'
      },
      {
        id: 'rates',
        title: t('bento_accordion_rates'),
        body:
          escapeHtml(t('model_' + (priceRec.pricingModel || 'monthly'))) +
          ' · <strong>' +
          formatDualHtml(currentRate) +
          '</strong> · <span class="mono">1 USD = ' +
          state.exchangeRate.toLocaleString('en-US') +
          ' ' +
          escapeHtml(t('currency_iqd')) +
          '</span>'
      },
      {
        id: 'help',
        title: t('bento_accordion_help'),
        body: latestTotals
          ? '<span class="mono">' + escapeHtml(formatFormula(latestTotals)) + '</span>'
          : escapeHtml(t('bills_sub'))
      }
    ];

    var accordionCard =
      '<section class="bento-card">' +
      '<div class="accordion-list">' +
      accItems
        .map(function (acc) {
          var isOpen = ui.openAccordion === acc.id;
          return (
            '<div class="accordion-item' +
            (isOpen ? ' open' : '') +
            '">' +
            '<button type="button" class="accordion-trigger" data-action="toggle-accordion" data-acc="' +
            acc.id +
            '" aria-expanded="' +
            (isOpen ? 'true' : 'false') +
            '">' +
            '<span>' +
            escapeHtml(acc.title) +
            '</span>' +
            '<span class="accordion-chevron">' +
            icon('chevronDown', 16) +
            '</span>' +
            '</button>' +
            (isOpen ? '<div class="accordion-panel">' + acc.body + '</div>' : '') +
            '</div>'
          );
        })
        .join('') +
      '</div>' +
      '</section>';

    return (
      greetingHeader +
      '<div class="bento-grid-4">' +
      profileCard +
      weeklyHoursCard +
      renderTimerRingWidget() +
      darkTasksCard +
      '</div>' +
      '<div class="bento-grid-bottom">' +
      accordionCard +
      '<section class="bento-card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h2 class="card-title">' +
      escapeHtml(t('today_schedule_title')) +
      ' · ' +
      escapeHtml(t('day_' + todayKey)) +
      '</h2>' +
      '<div style="font-size:12.5px;color:var(--text-muted);">' +
      escapeHtml(gen.name) +
      '</div>' +
      '</div>' +
      '<div class="btn-group">' +
      statusBadgeHtml(gen.status) +
      '<button type="button" class="btn btn-sm" data-action="navigate" data-section="schedule">' +
      escapeHtml(t('view_full_schedule')) +
      '</button>' +
      '</div>' +
      '</div>' +
      '<div class="stack" style="gap:10px;margin-bottom:16px;">' +
      todaySlotsHtml +
      '</div>' +
      '<div class="btn-group">' +
      (outstandingTotal > 0
        ? '<button type="button" class="btn btn-emerald btn-sm" data-action="navigate" data-section="pay">' +
          icon('creditCard', 14) +
          '<span>' +
          escapeHtml(t('pay_now_btn')) +
          '</span></button>'
        : '') +
      '<button type="button" class="btn btn-primary btn-sm" data-action="navigate" data-section="bills">' +
      escapeHtml(t('view_my_bills')) +
      '</button>' +
      '</div>' +
      '</section>' +
      '</div>' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('latest_announcements_title')) +
      '</h2></div>' +
      annHtml +
      '</section>'
    );
  }

  function renderScheduleGrid(allowDelete) {
    return (
      '<div class="schedule-days">' +
      Core.DAYS_OF_WEEK.map(function (day) {
        var slots = state.schedule
          .filter(function (s) {
            return s.day === day;
          })
          .sort(function (a, b) {
            return a.startTime.localeCompare(b.startTime);
          });
        var totalHours = Core.calculateDayTotalHours(state.schedule, day);
        var slotsHtml = slots.length
          ? slots
              .map(function (s) {
                var delBtn = allowDelete
                  ? '<button type="button" class="btn btn-sm btn-danger" data-action="confirm-delete-slot" data-id="' +
                    escapeHtml(s.id) +
                    '" aria-label="' +
                    escapeHtml(t('delete_label') + ' ' + s.startTime + '-' + s.endTime) +
                    '">' +
                    icon('trash', 14) +
                    '</button>'
                  : '';
                return (
                  '<div class="slot-row' +
                  (s.type === 'outage' ? ' outage' : '') +
                  '">' +
                  '<div>' +
                  '<div class="mono" style="font-weight:600;">' +
                  escapeHtml(s.startTime + ' – ' + s.endTime) +
                  '</div>' +
                  '<div style="font-size:12px;color:var(--text-secondary);">' +
                  escapeHtml(s.note || t(s.type === 'outage' ? 'slot_outage' : 'slot_supply')) +
                  '</div>' +
                  '</div>' +
                  delBtn +
                  '</div>'
                );
              })
              .join('')
          : '<div class="empty-state" style="padding:16px;">' + escapeHtml(t('no_slots_day')) + '</div>';

        return (
          '<article class="day-card">' +
          '<div class="day-card-header">' +
          '<h3 class="card-title">' +
          escapeHtml(t('day_' + day)) +
          '</h3>' +
          '<span class="mono" style="font-size:12.5px;color:var(--text-muted);">' +
          escapeHtml(t('total_day_hours')) +
          ': ' +
          totalHours.toFixed(1) +
          ' ' +
          escapeHtml(t('hours_short')) +
          '</span>' +
          '</div>' +
          '<div class="stack" style="gap:8px;">' +
          slotsHtml +
          '</div>' +
          '</article>'
        );
      }).join('') +
      '</div>'
    );
  }

  function renderCustomerSchedule() {
    var outages = state.schedule.filter(function (s) {
      return s.type === 'outage';
    });
    var outageHtml = outages.length
      ? outages
          .map(function (o) {
            return (
              '<div class="list-row">' +
              '<div>' +
              '<div style="font-weight:600;">' +
              escapeHtml(t('day_' + o.day)) +
              ' · <span class="mono">' +
              escapeHtml(o.startTime + ' – ' + o.endTime) +
              '</span></div>' +
              '<div style="font-size:13px;color:var(--text-secondary);">' +
              escapeHtml(o.note) +
              '</div>' +
              '</div>' +
              '<span class="status-badge warn">' +
              icon('wrench', 14) +
              '<span>' +
              escapeHtml(t('slot_outage')) +
              '</span></span>' +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_planned_interruptions')) + '</div>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('schedule_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('schedule_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      renderScheduleGrid(false) +
      '<section class="card" style="margin-top:20px;">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('planned_interruptions_title')) +
      '</h2></div>' +
      outageHtml +
      '</section>'
    );
  }

  function renderCustomerBills() {
    var cust = getActiveCustomer();
    var bills = state.bills
      .filter(function (b) {
        return cust && b.customerId === cust.id;
      })
      .sort(function (a, b) {
        return b.period.localeCompare(a.period);
      });

    var billsHtml = bills.length
      ? bills
          .map(function (bill) {
            var totals = Core.calculateBillTotals(bill);
            var formulaText = formatFormula(totals);
            return (
              '<article class="card">' +
              '<div class="card-header">' +
              '<div>' +
              '<h2 class="card-title mono">' +
              escapeHtml(bill.id) +
              ' · ' +
              escapeHtml(bill.period) +
              '</h2>' +
              '<div class="meta-line" style="margin-top:4px;">' +
              '<span>' +
              escapeHtml(t('pricing_model_label')) +
              ': <strong>' +
              escapeHtml(t('model_' + totals.pricingModel)) +
              '</strong></span>' +
              '<span aria-hidden="true">·</span>' +
              '<span>' +
              escapeHtml(t('issue_date')) +
              ': <strong class="mono">' +
              escapeHtml(bill.issueDate) +
              '</strong></span>' +
              '<span aria-hidden="true">·</span>' +
              '<span>' +
              escapeHtml(t('due_date')) +
              ': <strong class="mono">' +
              escapeHtml(bill.dueDate) +
              '</strong></span>' +
              '</div>' +
              '</div>' +
              '<div class="btn-group">' +
              statusBadgeHtml(bill.status) +
              (totals.balanceDue > 0
                ? '<button type="button" class="btn btn-sm btn-emerald" data-action="go-pay-bill" data-id="' +
                  escapeHtml(bill.id) +
                  '">' +
                  icon('creditCard', 14) +
                  '<span>' +
                  escapeHtml(t('pay_now_btn')) +
                  '</span></button>'
                : '') +
              '<button type="button" class="btn btn-sm" data-action="open-invoice" data-id="' +
              escapeHtml(bill.id) +
              '">' +
              icon('printer', 14) +
              '<span>' +
              escapeHtml(t('print_invoice')) +
              '</span></button>' +
              '</div>' +
              '</div>' +
              '<div class="kv-list">' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('base_charge')) +
              '</div><div class="kv-val">' +
              formatDualStackedHtml(totals.baseCharge) +
              '</div></div>' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('additional_charges')) +
              '</div><div class="kv-val">' +
              formatDualStackedHtml(totals.additionalCharges) +
              '</div></div>' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('discounts')) +
              '</div><div class="kv-val">− ' +
              formatDualStackedHtml(totals.discount) +
              '</div></div>' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('total_due')) +
              '</div><div class="kv-val">' +
              formatDualStackedHtml(totals.totalDue) +
              '</div></div>' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('amount_paid')) +
              '</div><div class="kv-val">' +
              formatDualStackedHtml(totals.amountPaid) +
              '</div></div>' +
              '<div class="kv-item"><div class="kv-label">' +
              escapeHtml(t('balance_due')) +
              '</div><div class="kv-val">' +
              formatDualStackedHtml(totals.balanceDue) +
              '</div></div>' +
              '</div>' +
              '<div class="formula-pill-box">' +
              '<strong>' +
              escapeHtml(t('calculation_formula')) +
              ':</strong> ' +
              '<span class="mono">' +
              escapeHtml(formulaText) +
              '</span>' +
              (bill.additionalNote ? ' · ' + escapeHtml(bill.additionalNote) : '') +
              (bill.discountNote ? ' · ' + escapeHtml(bill.discountNote) : '') +
              (bill.transactionId ? ' · <span class="mono">' + escapeHtml(bill.transactionId) + '</span>' : '') +
              '</div>' +
              '</article>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_bills_found')) + '</div>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('bills_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('bills_sub')) +
      '</p>' +
      '</div>' +
      renderCustomerSwitcherHeader() +
      '</div>' +
      '<div class="stack">' +
      billsHtml +
      '</div>'
    );
  }

  // ---------- ONLINE PAYMENT GATEWAY (KURDISTAN) ----------
  function renderCustomerOnlinePayment() {
    var cust = getActiveCustomer();
    var payableBills = state.bills.filter(function (b) {
      return cust && b.customerId === cust.id && Core.calculateBillTotals(b).balanceDue > 0;
    });

    if (
      payableBills.length > 0 &&
      !payableBills.some(function (b) {
        return b.id === ui.paySelectedBillId;
      })
    ) {
      ui.paySelectedBillId = payableBills[0].id;
    }

    var selectedBill =
      payableBills.find(function (b) {
        return b.id === ui.paySelectedBillId;
      }) || payableBills[0] || null;

    var receiptHtml = '';
    if (ui.lastReceipt) {
      var r = ui.lastReceipt;
      receiptHtml =
        '<section class="card" style="border-color:var(--status-ok-border);background:var(--status-ok-bg);margin-bottom:20px;">' +
        '<div class="card-header">' +
        '<div>' +
        '<h2 class="card-title">' +
        escapeHtml(t('pay_receipt_title')) +
        '</h2>' +
        '<div class="mono" style="font-size:13px;color:var(--status-ok);">' +
        escapeHtml(t('pay_txn_id')) +
        ': <strong>' +
        escapeHtml(r.transactionId) +
        '</strong></div>' +
        '</div>' +
        '<button type="button" class="btn btn-sm" data-action="open-invoice" data-id="' +
        escapeHtml(r.billId) +
        '">' +
        icon('printer', 14) +
        '<span>' +
        escapeHtml(t('print_invoice')) +
        '</span></button>' +
        '</div>' +
        '<div class="kv-list">' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('bill_id')) +
        '</div><div class="kv-val mono">' +
        escapeHtml(r.billId) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('customer_name')) +
        '</div><div class="kv-val">' +
        escapeHtml(r.customerName) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('pay_method_label')) +
        '</div><div class="kv-val">' +
        escapeHtml(t('method_' + r.method)) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('amount_paid')) +
        '</div><div class="kv-val">' +
        formatDualStackedHtml(r.amountIQD) +
        '</div></div>' +
        '</div>' +
        '</section>';
    }

    var methodFieldsHtml = '';
    if (ui.payMethod === 'fastpay') {
      methodFieldsHtml =
        '<div class="form-grid">' +
        '<div class="field">' +
        '<label for="fp-phone">' +
        escapeHtml(t('pay_wallet_phone')) +
        '</label>' +
        '<input id="fp-phone" name="phone" type="text" class="input mono' +
        (ui.formErrors.phone ? ' input-error' : '') +
        '" value="' +
        escapeHtml(cust ? cust.phone : '07501234567') +
        '" required />' +
        (ui.formErrors.phone ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.phone)) + '</span>' : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="fp-pin">' +
        escapeHtml(t('pay_wallet_pin')) +
        '</label>' +
        '<input id="fp-pin" name="pin" type="password" class="input mono' +
        (ui.formErrors.pin ? ' input-error' : '') +
        '" placeholder="1234" value="1234" required />' +
        (ui.formErrors.pin ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.pin)) + '</span>' : '') +
        '</div>' +
        '</div>';
    } else if (ui.payMethod === 'fib') {
      methodFieldsHtml =
        '<div class="form-grid">' +
        '<div class="field">' +
        '<label for="fib-account">' +
        escapeHtml(t('pay_fib_account')) +
        '</label>' +
        '<input id="fib-account" name="account" type="text" class="input mono' +
        (ui.formErrors.account ? ' input-error' : '') +
        '" value="FIB-75010122" required />' +
        (ui.formErrors.account ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.account)) + '</span>' : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="fib-otp">' +
        escapeHtml(t('pay_fib_otp')) +
        '</label>' +
        '<input id="fib-otp" name="otp" type="text" class="input mono' +
        (ui.formErrors.otp ? ' input-error' : '') +
        '" placeholder="482910" value="482910" required />' +
        (ui.formErrors.otp ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.otp)) + '</span>' : '') +
        '</div>' +
        '</div>';
    } else {
      methodFieldsHtml =
        '<div class="form-grid">' +
        '<div class="field full">' +
        '<label for="card-holder">' +
        escapeHtml(t('pay_card_holder')) +
        '</label>' +
        '<input id="card-holder" name="cardHolder" type="text" class="input' +
        (ui.formErrors.cardHolder ? ' input-error' : '') +
        '" value="' +
        escapeHtml(cust ? cust.name : 'Kawa Barzani') +
        '" required />' +
        (ui.formErrors.cardHolder ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.cardHolder)) + '</span>' : '') +
        '</div>' +
        '<div class="field full">' +
        '<label for="card-num">' +
        escapeHtml(t('pay_card_number')) +
        '</label>' +
        '<input id="card-num" name="cardNumber" type="text" class="input mono' +
        (ui.formErrors.cardNumber ? ' input-error' : '') +
        '" value="4532 8810 0042 1901" required />' +
        (ui.formErrors.cardNumber ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.cardNumber)) + '</span>' : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="card-exp">' +
        escapeHtml(t('pay_card_expiry')) +
        '</label>' +
        '<input id="card-exp" name="expiry" type="text" class="input mono' +
        (ui.formErrors.expiry ? ' input-error' : '') +
        '" value="12/28" required />' +
        (ui.formErrors.expiry ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.expiry)) + '</span>' : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="card-cvv">' +
        escapeHtml(t('pay_card_cvv')) +
        '</label>' +
        '<input id="card-cvv" name="cvv" type="password" class="input mono' +
        (ui.formErrors.cvv ? ' input-error' : '') +
        '" value="123" required />' +
        (ui.formErrors.cvv ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.cvv)) + '</span>' : '') +
        '</div>' +
        '</div>';
    }

    var formHtml = selectedBill
      ? '<section class="card">' +
        '<form id="form-online-payment" class="stack">' +
        '<div class="status-badge warn" style="width:fit-content;">' +
        icon('lock', 14) +
        '<span>' +
        escapeHtml(t('pay_gateway_badge')) +
        '</span></div>' +
        '<div class="field">' +
        '<label for="pay-bill-select">' +
        escapeHtml(t('pay_select_bill')) +
        '</label>' +
        '<select id="pay-bill-select" name="billId" class="select" data-action="select-pay-bill">' +
        payableBills
          .map(function (b) {
            var tot = Core.calculateBillTotals(b);
            return (
              '<option value="' +
              escapeHtml(b.id) +
              '"' +
              (b.id === selectedBill.id ? ' selected' : '') +
              '>' +
              escapeHtml(b.id + ' (' + b.period + ') — ' + formatDual(tot.balanceDue)) +
              '</option>'
            );
          })
          .join('') +
        '</select>' +
        '</div>' +
        '<div class="kv-item">' +
        '<div class="kv-label">' +
        escapeHtml(t('balance_due')) +
        '</div>' +
        '<div class="kv-val" style="font-size:20px;">' +
        formatDualHtml(Core.calculateBillTotals(selectedBill).balanceDue) +
        '</div>' +
        '</div>' +
        '<div class="field">' +
        '<label>' +
        escapeHtml(t('pay_select_method')) +
        '</label>' +
        '<div class="payment-methods-grid">' +
        ['fastpay', 'fib', 'card']
          .map(function (m) {
            var badgeTxt = m === 'fastpay' ? 'FastPay' : m === 'fib' ? 'FIB' : 'VISA / MC';
            return (
              '<button type="button" class="payment-method-card' +
              (ui.payMethod === m ? ' active' : '') +
              '" data-action="select-pay-method" data-method="' +
              m +
              '">' +
              '<span class="payment-logo-pill ' +
              m +
              '">' +
              badgeTxt +
              '</span>' +
              '<strong style="font-size:13.5px;">' +
              escapeHtml(t('method_' + m)) +
              '</strong>' +
              '</button>'
            );
          })
          .join('') +
        '</div>' +
        '</div>' +
        methodFieldsHtml +
        '<div>' +
        '<button type="submit" class="btn btn-emerald">' +
        icon('checkCircle', 16) +
        '<span>' +
        escapeHtml(t('pay_submit_btn')) +
        '</span></button>' +
        '</div>' +
        '</form>' +
        '</section>'
      : '<section class="card"><div class="empty-state">' + escapeHtml(t('pay_all_clear')) + '</div></section>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('pay_online_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('pay_online_sub')) +
      '</p>' +
      '</div>' +
      renderCustomerSwitcherHeader() +
      '</div>' +
      receiptHtml +
      formHtml
    );
  }

  function renderCustomerNotifications() {
    var unread = getUnreadCount();
    var listHtml = state.notifications.length
      ? state.notifications
          .map(function (n) {
            return (
              '<div class="list-row">' +
              '<div class="stack" style="gap:4px;">' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="status-badge ' +
              (n.read ? 'neutral' : 'warn') +
              '">' +
              icon(n.read ? 'check' : 'bell', 13) +
              '<span>' +
              escapeHtml(t(n.read ? 'read_label' : 'unread_label')) +
              '</span></span>' +
              '<strong style="font-size:15px;">' +
              escapeHtml(n.title) +
              '</strong>' +
              '</div>' +
              '<div style="font-size:13.5px;color:var(--text-secondary);">' +
              escapeHtml(n.body) +
              '</div>' +
              '<div class="meta-line">' +
              '<span>' +
              escapeHtml(t('cat_' + n.category)) +
              '</span>' +
              '<span aria-hidden="true">·</span>' +
              '<span class="mono">' +
              escapeHtml(formatDateTime(n.createdAt)) +
              '</span>' +
              '</div>' +
              '</div>' +
              (!n.read
                ? '<button type="button" class="btn btn-sm" data-action="mark-notification-read" data-id="' +
                  escapeHtml(n.id) +
                  '">' +
                  icon('check', 14) +
                  '<span>' +
                  escapeHtml(t('mark_read')) +
                  '</span></button>'
                : '') +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_notifications')) + '</div>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('notifications_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('notifications_sub')) +
      '</p>' +
      '</div>' +
      (unread > 0
        ? '<button type="button" class="btn btn-primary btn-sm" data-action="mark-all-notifications-read">' +
          icon('check', 14) +
          '<span>' +
          escapeHtml(t('mark_all_read')) +
          '</span></button>'
        : '') +
      '</div>' +
      '<section class="card">' +
      listHtml +
      '</section>'
    );
  }

  function renderCustomerSubscription() {
    var cust = getActiveCustomer();
    var priceRec = Core.getCurrentPriceRecord(state.pricingHistory);
    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('subscription_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('subscription_sub')) +
      '</p>' +
      '</div>' +
      renderCustomerSwitcherHeader() +
      '</div>' +
      (cust
        ? '<section class="card">' +
          '<div class="card-header">' +
          '<h2 class="card-title">' +
          escapeHtml(cust.name) +
          '</h2>' +
          statusBadgeHtml(cust.status) +
          '</div>' +
          '<div class="kv-list">' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('customer_id')) +
          '</div><div class="kv-val mono">' +
          escapeHtml(cust.id) +
          '</div></div>' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('neighborhood')) +
          '</div><div class="kv-val">' +
          escapeHtml(cust.neighborhood) +
          '</div></div>' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('phone_number')) +
          '</div><div class="kv-val mono">' +
          escapeHtml(cust.phone) +
          '</div></div>' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('subscribed_amperes')) +
          ' <span class="info-tip" title="' +
          escapeHtml(t('tooltip_amperes')) +
          '">?</span></div><div class="kv-val mono">' +
          cust.amperes +
          ' ' +
          escapeHtml(t('amperes_short')) +
          '</div></div>' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('current_rate')) +
          ' <span class="info-tip" title="' +
          escapeHtml(t('tooltip_rate')) +
          '">?</span></div><div class="kv-val">' +
          formatDualStackedHtml(priceRec.pricePerAmpere) +
          '</div></div>' +
          '<div class="kv-item"><div class="kv-label">' +
          escapeHtml(t('joined_date')) +
          '</div><div class="kv-val mono">' +
          escapeHtml(cust.joinedDate) +
          '</div></div>' +
          '</div>' +
          '<p style="margin:16px 0 0;font-size:13px;color:var(--text-muted);">' +
          escapeHtml(t('demo_profile_note')) +
          '</p>' +
          '</section>'
        : '')
    );
  }

  // ---------- OPERATOR VIEWS ----------
  function renderOperatorOverview() {
    var summary = Core.computeOperatorSummary(state);
    var gen = state.generator;
    var recentIncidents = state.incidents.slice(0, 4);
    var barChart = renderWeeklyHoursBarChartSvg();
    var loadPct = Math.min(100, Math.round((gen.currentLoadAmperes / Math.max(1, gen.maxAmperes)) * 100));

    var incHtml = recentIncidents.length
      ? recentIncidents
          .map(function (inc) {
            var dur = Core.calculateIncidentDurationMinutes(inc.startedAt, inc.endedAt);
            var durLabel = dur === null ? t('ongoing_label') : dur + ' ' + t('minutes_short');
            return (
              '<div class="list-row">' +
              '<div class="stack" style="gap:4px;">' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="status-badge ' +
              (inc.type === 'overload' || inc.type === 'outage' ? 'danger' : 'warn') +
              '">' +
              icon(inc.type === 'maintenance' ? 'wrench' : 'alert', 13) +
              '<span>' +
              escapeHtml(t('inc_' + inc.type)) +
              '</span></span>' +
              '<span style="font-size:12.5px;color:var(--text-muted);">' +
              escapeHtml(inc.source === 'manual' ? t('source_manual') : t('source_simulated')) +
              '</span>' +
              '</div>' +
              '<div style="font-size:13.5px;">' +
              escapeHtml(inc.reason) +
              '</div>' +
              '<div class="meta-line">' +
              '<span class="mono">' +
              escapeHtml(formatDateTime(inc.startedAt)) +
              '</span>' +
              '<span aria-hidden="true">·</span>' +
              '<span>' +
              escapeHtml(t('duration_label')) +
              ': <strong class="mono">' +
              escapeHtml(durLabel) +
              '</strong></span>' +
              '</div>' +
              '</div>' +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_incidents_yet')) + '</div>';

    var heroBar =
      '<div class="bento-hero-bar">' +
      '<div style="flex:1;min-width:260px;">' +
      '<h1 class="bento-greeting-title">' +
      escapeHtml(t('welcome_greeting', { name: t('role_operator_title') })) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_overview_sub')) +
      '</p>' +
      (!isSimpleMode()
        ? '<div class="bento-progress-strip">' +
          '<div class="strip-item"><span class="strip-label">' +
          escapeHtml(t('bento_collected_pct')) +
          '</span><span class="strip-pill dark mono">' +
          summary.collectionPct +
          '%</span></div>' +
          '<div class="strip-item"><span class="strip-label">' +
          escapeHtml(t('bento_load_pct')) +
          '</span><span class="strip-pill gold mono">' +
          loadPct +
          '%</span></div>' +
          '<div class="strip-item wide"><span class="strip-label">' +
          escapeHtml(t('bento_active_pct')) +
          '</span><span class="strip-pill striped mono">' +
          summary.activeCustomers +
          '/' +
          summary.totalCustomers +
          '</span></div>' +
          '</div>'
        : '') +
      '</div>' +
      '<div class="hero-stat-row">' +
      '<div class="hero-stat"><span class="hero-stat-icon">' +
      icon('users', 14) +
      '</span><div><div class="hero-stat-val mono">' +
      summary.totalCustomers +
      '</div><div class="hero-stat-label">' +
      escapeHtml(t('kpi_total_customers')) +
      '</div></div></div>' +
      '<div class="hero-stat"><span class="hero-stat-icon">' +
      icon('bolt', 14) +
      '</span><div><div class="hero-stat-val mono" dir="ltr">' +
      summary.totalAmperes +
      'A</div><div class="hero-stat-label">' +
      escapeHtml(t('kpi_total_amperes')) +
      '</div></div></div>' +
      '<div class="btn-group">' +
      '<button type="button" class="btn btn-sm" data-action="navigate" data-section="status">' +
      icon('bolt', 14) +
      '<span>' +
      escapeHtml(t('nav_op_status')) +
      '</span></button>' +
      '<button type="button" class="btn btn-primary btn-sm" data-action="navigate" data-section="billing">' +
      icon('receipt', 14) +
      '<span>' +
      escapeHtml(t('nav_op_billing')) +
      '</span></button>' +
      '</div>' +
      '</div>' +
      '</div>';

    var kpiGrid =
      '<div class="kpi-grid">' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('kpi_gen_status')) +
      '</div><div>' +
      statusBadgeHtml(gen.status) +
      '</div><div class="kpi-meta mono">' +
      escapeHtml(gen.activePeriodLabel + ' · ' + gen.currentLoadAmperes + '/' + gen.maxAmperes + ' A') +
      '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('kpi_outstanding_bills')) +
      '</div><div class="kpi-value">' +
      formatDualStackedHtml(summary.totalOutstanding) +
      '</div><div class="kpi-meta">' +
      escapeHtml(t('total_billed_kpi')) +
      ': ' +
      formatDualHtml(summary.totalBilled) +
      '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('kpi_collected_month', { period: state.currentBillingPeriod })) +
      '</div><div class="kpi-value">' +
      formatDualStackedHtml(summary.collectedThisMonth) +
      '</div><div class="kpi-meta">' +
      escapeHtml(t('total_collected_kpi')) +
      ': ' +
      formatDualHtml(summary.totalCollected) +
      '</div></div>' +
      '</div>';

    var analyticsGrid = !isSimpleMode()
      ? '<div class="grid-2">' +
        '<section class="bento-card">' +
        '<div class="card-header">' +
        '<div><h2 class="card-title">' +
        escapeHtml(t('bento_weekly_hours_title')) +
        '</h2><div style="font-size:12px;color:var(--text-muted);">' +
        escapeHtml(t('bento_weekly_hours_sub')) +
        '</div></div>' +
        '<span class="mono" dir="ltr" style="font-weight:700;font-size:18px;">' +
        barChart.totalHours.toFixed(1) +
        ' h</span>' +
        '</div>' +
        barChart.svg +
        '</section>' +
        renderCollectionDonutCard(summary) +
        '</div>'
      : '';

    return (
      heroBar +
      kpiGrid +
      analyticsGrid +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('recent_incidents_title')) +
      '</h2>' +
      '<button type="button" class="btn btn-sm" data-action="navigate" data-section="incidents">' +
      escapeHtml(t('nav_op_incidents')) +
      '</button>' +
      '</div>' +
      incHtml +
      '</section>'
    );
  }

  function renderOperatorCustomers() {
    var currentRate = Core.getCurrentPricePerAmpere(state.pricingHistory);
    var filtered = Core.filterCustomers(state.customers, ui.customerSearch, ui.customerStatusFilter);

    var rowsHtml = filtered.length
      ? filtered
          .map(function (c) {
            return (
              '<tr>' +
              '<td class="mono">' +
              escapeHtml(c.id) +
              '</td>' +
              '<td><strong>' +
              escapeHtml(c.name) +
              '</strong></td>' +
              '<td>' +
              escapeHtml(c.neighborhood) +
              '</td>' +
              '<td class="mono">' +
              escapeHtml(c.phone) +
              '</td>' +
              '<td class="num-col"><span class="mono">' +
              c.amperes +
              '</span> ' +
              escapeHtml(t('amperes_short')) +
              '</td>' +
              '<td class="num-col">' +
              formatDualHtml(currentRate) +
              '</td>' +
              '<td>' +
              statusBadgeHtml(c.status) +
              '</td>' +
              '<td><div class="btn-group">' +
              '<button type="button" class="btn btn-sm" data-action="open-edit-customer" data-id="' +
              escapeHtml(c.id) +
              '">' +
              icon('edit', 13) +
              '<span>' +
              escapeHtml(t('edit_btn')) +
              '</span></button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-action="confirm-delete-customer" data-id="' +
              escapeHtml(c.id) +
              '" aria-label="' +
              escapeHtml(t('delete_label') + ' ' + c.name) +
              '">' +
              icon('trash', 13) +
              '</button>' +
              '</div></td>' +
              '</tr>'
            );
          })
          .join('')
      : '<tr><td colspan="8"><div class="empty-state" style="border:none;">' +
        escapeHtml(t('no_customers_match')) +
        '</div></td></tr>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_customers_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_customers_sub')) +
      '</p>' +
      '</div>' +
      '<button type="button" class="btn btn-primary" data-action="open-add-customer">' +
      icon('plus', 16) +
      '<span>' +
      escapeHtml(t('add_customer_btn')) +
      '</span></button>' +
      '</div>' +
      '<section class="card">' +
      '<div class="table-toolbar">' +
      '<input type="search" class="input search-input" id="customer-search-input" value="' +
      escapeHtml(ui.customerSearch) +
      '" placeholder="' +
      escapeHtml(t('search_customers_ph')) +
      '" aria-label="' +
      escapeHtml(t('search_customers_ph')) +
      '" />' +
      '<div class="segmented" role="group" aria-label="Filter status">' +
      ['all', 'active', 'suspended']
        .map(function (st) {
          var lbl = st === 'all' ? t('filter_all') : t('acc_' + st);
          return (
            '<button type="button" class="seg-btn' +
            (ui.customerStatusFilter === st ? ' active' : '') +
            '" data-action="filter-customers-status" data-status="' +
            st +
            '">' +
            escapeHtml(lbl) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table>' +
      '<thead><tr>' +
      '<th>' +
      escapeHtml(t('customer_id')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('customer_name')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('neighborhood')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('phone_number')) +
      '</th>' +
      '<th class="num-col">' +
      escapeHtml(t('subscribed_amperes')) +
      '</th>' +
      '<th class="num-col">' +
      escapeHtml(t('current_rate')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('account_status')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('actions_col')) +
      '</th>' +
      '</tr></thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>'
    );
  }

  function renderOperatorStatus() {
    var gen = state.generator;
    var statusOpts = Core.GENERATOR_STATUSES.map(function (st) {
      return (
        '<option value="' +
        st +
        '"' +
        (gen.status === st ? ' selected' : '') +
        '>' +
        escapeHtml(t('status_' + st)) +
        '</option>'
      );
    }).join('');

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_status_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_status_sub')) +
      '</p>' +
      '</div>' +
      statusBadgeHtml(gen.status) +
      '</div>' +
      '<div class="grid-2">' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('change_status_card')) +
      '</h2></div>' +
      '<form id="form-generator-status" class="stack">' +
      '<div class="field">' +
      '<label for="gen-status-select">' +
      escapeHtml(t('select_status')) +
      '</label>' +
      '<select id="gen-status-select" name="status" class="select">' +
      statusOpts +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="gen-load-input">' +
      escapeHtml(t('simulated_load_label')) +
      '</label>' +
      '<input id="gen-load-input" name="load" type="number" min="0" max="1000" class="input mono" value="' +
      gen.currentLoadAmperes +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="gen-reason-input">' +
      escapeHtml(t('status_reason_label')) +
      '</label>' +
      '<textarea id="gen-reason-input" name="reason" class="textarea" placeholder="' +
      escapeHtml(t('status_reason_placeholder')) +
      '" required>' +
      escapeHtml(gen.reason) +
      '</textarea>' +
      '</div>' +
      '<label class="checkbox-row">' +
      '<input type="checkbox" name="publishAnn" checked />' +
      '<span>' +
      escapeHtml(t('publish_status_announcement')) +
      '</span>' +
      '</label>' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('update_status_btn')) +
      '</button>' +
      '</form>' +
      '</section>' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('record_incident_card')) +
      '</h2></div>' +
      '<form id="form-log-incident" class="form-grid">' +
      '<div class="field full">' +
      '<label for="inc-type-select">' +
      escapeHtml(t('incident_type')) +
      '</label>' +
      '<select id="inc-type-select" name="type" class="select">' +
      '<option value="overload">' +
      escapeHtml(t('inc_overload')) +
      '</option>' +
      '<option value="outage">' +
      escapeHtml(t('inc_outage')) +
      '</option>' +
      '<option value="maintenance">' +
      escapeHtml(t('inc_maintenance')) +
      '</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="inc-start-input">' +
      escapeHtml(t('incident_start')) +
      '</label>' +
      '<input id="inc-start-input" name="startedAt" type="datetime-local" class="input mono" value="2026-12-14T17:00" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="inc-end-input">' +
      escapeHtml(t('incident_end')) +
      '</label>' +
      '<input id="inc-end-input" name="endedAt" type="datetime-local" class="input mono" />' +
      '</div>' +
      '<div class="field full">' +
      '<label for="inc-reason-input">' +
      escapeHtml(t('incident_reason')) +
      '</label>' +
      '<input id="inc-reason-input" name="reason" type="text" class="input" required />' +
      '</div>' +
      '<div class="field full">' +
      '<label for="inc-resolution-input">' +
      escapeHtml(t('incident_resolution')) +
      '</label>' +
      '<input id="inc-resolution-input" name="resolution" type="text" class="input" />' +
      '</div>' +
      '<div class="field full">' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('log_incident_btn')) +
      '</button>' +
      '</div>' +
      '</form>' +
      '</section>' +
      '</div>'
    );
  }

  function renderOperatorSchedule() {
    var dayOpts = Core.DAYS_OF_WEEK.map(function (d) {
      return '<option value="' + d + '">' + escapeHtml(t('day_' + d)) + '</option>';
    }).join('');

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_schedule_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_schedule_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '<div class="grid-2">' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('add_slot_title')) +
      '</h2></div>' +
      '<form id="form-add-slot" class="form-grid">' +
      '<div class="field">' +
      '<label for="slot-day">' +
      escapeHtml(t('day_label')) +
      '</label>' +
      '<select id="slot-day" name="day" class="select">' +
      dayOpts +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="slot-type">' +
      escapeHtml(t('slot_type_label')) +
      '</label>' +
      '<select id="slot-type" name="type" class="select">' +
      '<option value="supply">' +
      escapeHtml(t('slot_supply')) +
      '</option>' +
      '<option value="outage">' +
      escapeHtml(t('slot_outage')) +
      '</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="slot-start">' +
      escapeHtml(t('start_time_label')) +
      '</label>' +
      '<input id="slot-start" name="startTime" type="time" class="input mono" value="07:00" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="slot-end">' +
      escapeHtml(t('end_time_label')) +
      '</label>' +
      '<input id="slot-end" name="endTime" type="time" class="input mono" value="12:00" required />' +
      (ui.formErrors.slotEnd
        ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.slotEnd)) + '</span>'
        : '') +
      '</div>' +
      '<div class="field full">' +
      '<label for="slot-note">' +
      escapeHtml(t('slot_note_label')) +
      '</label>' +
      '<input id="slot-note" name="note" type="text" class="input" />' +
      '</div>' +
      '<div class="field full">' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('add_slot_btn')) +
      '</button>' +
      '</div>' +
      '</form>' +
      '</section>' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('publish_schedule_btn')) +
      '</h2></div>' +
      '<form id="form-publish-schedule" class="stack">' +
      '<div class="field">' +
      '<label for="sched-msg">' +
      escapeHtml(t('publish_schedule_msg')) +
      '</label>' +
      '<textarea id="sched-msg" name="message" class="textarea" required>Weekly operating hours updated. Please review Friday maintenance window.</textarea>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('publish_schedule_btn')) +
      '</button>' +
      '</form>' +
      '</section>' +
      '</div>' +
      renderScheduleGrid(true)
    );
  }

  function renderOperatorBilling() {
    var summary = Core.computeOperatorSummary(state);
    var currentPriceRec = Core.getCurrentPriceRecord(state.pricingHistory);
    var currentRate = currentPriceRec.pricePerAmpere;
    var activeModel = currentPriceRec.pricingModel || 'monthly';
    var sortedPrices = state.pricingHistory.slice().sort(function (a, b) {
      return b.effectiveDate.localeCompare(a.effectiveDate);
    });

    var priceRows = sortedPrices
      .map(function (p, idx) {
        var isCurrent = idx === 0;
        var modelKey = 'model_' + (p.pricingModel || 'monthly');
        return (
          '<tr>' +
          '<td class="mono">' +
          escapeHtml(p.effectiveDate) +
          '</td>' +
          '<td>' +
          escapeHtml(t(modelKey)) +
          '</td>' +
          '<td class="num-col">' +
          formatDualHtml(p.pricePerAmpere) +
          '</td>' +
          '<td>' +
          escapeHtml(p.note || '—') +
          '</td>' +
          '<td><span class="status-badge ' +
          (isCurrent ? 'ok' : 'neutral') +
          '">' +
          icon(isCurrent ? 'checkCircle' : 'calendar', 13) +
          '<span>' +
          escapeHtml(t(isCurrent ? 'current_tag' : 'historical_tag')) +
          '</span></span></td>' +
          '</tr>'
        );
      })
      .join('');

    var customerOpts = state.customers
      .map(function (c) {
        return (
          '<option value="' +
          escapeHtml(c.id) +
          '">' +
          escapeHtml(c.name + ' (' + c.id + ' · ' + c.amperes + ' ' + t('amperes_short') + ')') +
          '</option>'
        );
      })
      .join('');

    var previewHtml = '';
    if (ui.billPreview) {
      var p = ui.billPreview;
      previewHtml =
        '<div class="invoice-box" style="margin-top:16px;">' +
        '<div style="font-weight:700;margin-bottom:10px;">' +
        escapeHtml(t('bill_preview_title')) +
        ' — ' +
        escapeHtml(p.customerName) +
        ' (' +
        escapeHtml(p.period) +
        ')</div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('base_charge')) +
        ' (' +
        p.totals.amperes +
        ' ' +
        escapeHtml(t('amperes_short')) +
        (p.totals.pricingModel !== 'monthly' ? ' × ' + p.totals.unitQuantity : '') +
        ' × ' +
        escapeHtml(formatDual(p.totals.pricePerAmpere)) +
        ')</span><span>' +
        formatDualHtml(p.totals.baseCharge) +
        '</span></div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('additional_charges')) +
        '</span><span>+ ' +
        formatDualHtml(p.totals.additionalCharges) +
        '</span></div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('discounts')) +
        '</span><span>− ' +
        formatDualHtml(p.totals.discount) +
        '</span></div>' +
        '<div class="invoice-calc-row total"><span>' +
        escapeHtml(t('total_due')) +
        '</span><span>' +
        formatDualHtml(p.totals.totalDue) +
        '</span></div>' +
        '<div style="margin-top:8px;font-size:12px;color:var(--text-muted);" class="mono">' +
        escapeHtml(formatFormula(p.totals)) +
        '</div>' +
        '</div>';
    }

    var periods = Array.from(
      new Set(
        state.bills.map(function (b) {
          return b.period;
        })
      )
    ).sort(function (a, b) {
      return b.localeCompare(a);
    });

    var filteredBills = Core.filterBills(
      state.bills,
      state.customers,
      ui.billSearch,
      ui.billPeriodFilter,
      ui.billStatusFilter
    ).sort(function (a, b) {
      return b.period.localeCompare(a.period) || a.customerId.localeCompare(b.customerId);
    });

    var custMap = {};
    state.customers.forEach(function (c) {
      custMap[c.id] = c;
    });

    var billRows = filteredBills.length
      ? filteredBills
          .map(function (b) {
            var totals = Core.calculateBillTotals(b);
            var cust = custMap[b.customerId];
            return (
              '<tr>' +
              '<td class="mono">' +
              escapeHtml(b.id) +
              '</td>' +
              '<td><strong>' +
              escapeHtml(cust ? cust.name : b.customerId) +
              '</strong><div class="mono" style="font-size:12px;color:var(--text-muted);">' +
              escapeHtml(b.customerId) +
              '</div></td>' +
              '<td class="mono">' +
              escapeHtml(b.period) +
              '</td>' +
              '<td class="num-col"><span class="mono">' +
              totals.amperes +
              '</span> ' +
              escapeHtml(t('amperes_short')) +
              (totals.pricingModel !== 'monthly' ? ' × <span class="mono">' + totals.unitQuantity + '</span>' : '') +
              ' × ' +
              formatDualHtml(totals.pricePerAmpere) +
              '</td>' +
              '<td class="num-col">' +
              formatDualStackedHtml(totals.totalDue) +
              '</td>' +
              '<td class="num-col">' +
              formatDualStackedHtml(totals.balanceDue) +
              '</td>' +
              '<td>' +
              statusBadgeHtml(b.status) +
              '</td>' +
              '<td><div class="btn-group">' +
              (totals.balanceDue > 0
                ? '<button type="button" class="btn btn-sm btn-primary" data-action="open-payment" data-id="' +
                  escapeHtml(b.id) +
                  '">' +
                  escapeHtml(t('record_payment_btn')) +
                  '</button>'
                : '') +
              '<button type="button" class="btn btn-sm" data-action="open-invoice" data-id="' +
              escapeHtml(b.id) +
              '" aria-label="' +
              escapeHtml(t('print_invoice') + ' ' + b.id) +
              '">' +
              icon('printer', 13) +
              '</button>' +
              '</div></td>' +
              '</tr>'
            );
          })
          .join('')
      : '<tr><td colspan="8"><div class="empty-state" style="border:none;">' +
        escapeHtml(t('no_bills_found')) +
        '</div></td></tr>';

    var showUnits = (ui.billPricingModel || activeModel) !== 'monthly';
    var defaultUnits = (ui.billPricingModel || activeModel) === 'hourly' ? 180 : 30;

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_billing_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_billing_sub')) +
      '</p>' +
      '</div>' +
      '<div class="status-badge ok">' +
      icon('receipt', 14) +
      '<span>' +
      escapeHtml(t('current_rate')) +
      ': <strong>' +
      formatDualHtml(currentRate) +
      '</strong></span>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid">' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('total_billed_kpi')) +
      '</div><div class="kpi-value">' +
      formatDualStackedHtml(summary.totalBilled) +
      '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('total_collected_kpi')) +
      '</div><div class="kpi-value">' +
      formatDualStackedHtml(summary.totalCollected) +
      '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">' +
      escapeHtml(t('total_outstanding_kpi')) +
      '</div><div class="kpi-value">' +
      formatDualStackedHtml(summary.totalOutstanding) +
      '</div></div>' +
      '</div>' +
      '<div class="grid-2">' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('price_management_title')) +
      '</h2></div>' +
      '<form id="form-set-price" class="form-grid">' +
      '<div class="field full">' +
      '<label for="price-model">' +
      escapeHtml(t('pricing_model_label')) +
      '</label>' +
      '<select id="price-model" name="pricingModel" class="select">' +
      Core.PRICING_MODELS.map(function (pm) {
        return (
          '<option value="' +
          pm +
          '"' +
          (activeModel === pm ? ' selected' : '') +
          '>' +
          escapeHtml(t('model_' + pm)) +
          '</option>'
        );
      }).join('') +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="price-amount">' +
      escapeHtml(t('new_price_label')) +
      '</label>' +
      '<input id="price-amount" name="pricePerAmpere" type="number" min="1" step="50" class="input mono" value="' +
      currentRate +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="price-date">' +
      escapeHtml(t('effective_date_label')) +
      '</label>' +
      '<input id="price-date" name="effectiveDate" type="date" class="input mono" value="2026-12-15" required />' +
      '</div>' +
      '<div class="field full">' +
      '<label for="price-note">' +
      escapeHtml(t('price_note_label')) +
      '</label>' +
      '<input id="price-note" name="note" type="text" class="input" placeholder="e.g., Winter tariff adjustment" />' +
      '</div>' +
      '<div class="field full">' +
      '<label class="checkbox-row">' +
      '<input type="checkbox" name="publishAnn" checked />' +
      '<span>' +
      escapeHtml(t('publish_price_ann_label')) +
      '</span>' +
      '</label>' +
      '</div>' +
      '<div class="field full">' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('save_price_btn')) +
      '</button>' +
      '</div>' +
      '</form>' +
      '<h3 style="margin:20px 0 10px;font-size:14px;">' +
      escapeHtml(t('price_history_title')) +
      '</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>' +
      escapeHtml(t('effective_date_label')) +
      '</th><th>' +
      escapeHtml(t('pricing_model_label')) +
      '</th><th class="num-col">' +
      escapeHtml(t('new_price_label')) +
      '</th><th>' +
      escapeHtml(t('price_note_label')) +
      '</th><th>' +
      escapeHtml(t('account_status')) +
      '</th></tr></thead><tbody>' +
      priceRows +
      '</tbody></table></div>' +
      '</section>' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('generate_bills_title')) +
      '</h2>' +
      '<button type="button" class="btn btn-sm" data-action="batch-generate-bills">' +
      escapeHtml(t('batch_generate_btn')) +
      '</button>' +
      '</div>' +
      '<form id="form-generate-bill" class="form-grid">' +
      '<div class="field full">' +
      '<label for="bill-customer">' +
      escapeHtml(t('select_customer_label')) +
      '</label>' +
      '<select id="bill-customer" name="customerId" class="select">' +
      customerOpts +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-model">' +
      escapeHtml(t('pricing_model_label')) +
      '</label>' +
      '<select id="bill-model" name="pricingModel" class="select" data-action="change-bill-model">' +
      Core.PRICING_MODELS.map(function (pm) {
        return (
          '<option value="' +
          pm +
          '"' +
          ((ui.billPricingModel || activeModel) === pm ? ' selected' : '') +
          '>' +
          escapeHtml(t('model_' + pm)) +
          '</option>'
        );
      }).join('') +
      '</select>' +
      '</div>' +
      (showUnits
        ? '<div class="field">' +
          '<label for="bill-unit-qty">' +
          escapeHtml(t(ui.billPricingModel === 'hourly' ? 'unit_hours_label' : 'unit_cycles_label')) +
          '</label>' +
          '<input id="bill-unit-qty" name="unitQuantity" type="number" min="1" step="1" class="input mono" value="' +
          defaultUnits +
          '" required />' +
          '</div>'
        : '<input type="hidden" name="unitQuantity" value="1" />') +
      '<div class="field">' +
      '<label for="bill-period">' +
      escapeHtml(t('period_label')) +
      '</label>' +
      '<input id="bill-period" name="period" type="month" class="input mono" value="' +
      escapeHtml(state.currentBillingPeriod) +
      '" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-due">' +
      escapeHtml(t('due_date_label')) +
      '</label>' +
      '<input id="bill-due" name="dueDate" type="date" class="input mono" value="2026-12-25" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-add">' +
      escapeHtml(t('additional_charges_label')) +
      '</label>' +
      '<input id="bill-add" name="additionalCharges" type="number" min="0" step="500" class="input mono" value="0" />' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-disc">' +
      escapeHtml(t('discount_label')) +
      '</label>' +
      '<input id="bill-disc" name="discount" type="number" min="0" step="500" class="input mono" value="0" />' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-add-note">' +
      escapeHtml(t('additional_note_label')) +
      '</label>' +
      '<input id="bill-add-note" name="additionalNote" type="text" class="input" />' +
      '</div>' +
      '<div class="field">' +
      '<label for="bill-disc-note">' +
      escapeHtml(t('discount_note_label')) +
      '</label>' +
      '<input id="bill-disc-note" name="discountNote" type="text" class="input" />' +
      '</div>' +
      '<div class="field full">' +
      '<label class="checkbox-row">' +
      '<input type="checkbox" name="allowReplace" />' +
      '<span>' +
      escapeHtml(t('allow_replace_duplicate')) +
      '</span>' +
      '</label>' +
      (ui.formErrors.billForm
        ? '<span class="error-text">' + escapeHtml(resolveErrText(ui.formErrors.billForm)) + '</span>'
        : '') +
      '</div>' +
      '<div class="field full btn-group">' +
      '<button type="button" class="btn" data-action="preview-bill">' +
      escapeHtml(t('preview_bill_btn')) +
      '</button>' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('issue_bill_btn')) +
      '</button>' +
      '</div>' +
      '</form>' +
      previewHtml +
      '</section>' +
      '</div>' +
      '<section class="card">' +
      '<div class="table-toolbar">' +
      '<input type="search" class="input search-input" id="bill-search-input" value="' +
      escapeHtml(ui.billSearch) +
      '" placeholder="' +
      escapeHtml(t('search_bills_ph')) +
      '" aria-label="' +
      escapeHtml(t('search_bills_ph')) +
      '" />' +
      '<div class="btn-group">' +
      '<select id="bill-period-filter" class="select-compact" data-action="filter-bills-period" aria-label="' +
      escapeHtml(t('period_label')) +
      '">' +
      '<option value="all">' +
      escapeHtml(t('all_periods')) +
      '</option>' +
      periods
        .map(function (pr) {
          return (
            '<option value="' +
            escapeHtml(pr) +
            '"' +
            (ui.billPeriodFilter === pr ? ' selected' : '') +
            '>' +
            escapeHtml(pr) +
            '</option>'
          );
        })
        .join('') +
      '</select>' +
      '<div class="segmented" role="group">' +
      ['all', 'paid', 'unpaid', 'overdue']
        .map(function (st) {
          var lbl = st === 'all' ? t('filter_all') : t('bill_' + st);
          return (
            '<button type="button" class="seg-btn' +
            (ui.billStatusFilter === st ? ' active' : '') +
            '" data-action="filter-bills-status" data-status="' +
            st +
            '">' +
            escapeHtml(lbl) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="table-wrap"><table>' +
      '<thead><tr>' +
      '<th>' +
      escapeHtml(t('bill_id')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('customer_name')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('billing_period')) +
      '</th>' +
      '<th class="num-col">' +
      escapeHtml(t('calculation_formula')) +
      '</th>' +
      '<th class="num-col">' +
      escapeHtml(t('total_due')) +
      '</th>' +
      '<th class="num-col">' +
      escapeHtml(t('balance_due')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('account_status')) +
      '</th>' +
      '<th>' +
      escapeHtml(t('actions_col')) +
      '</th>' +
      '</tr></thead>' +
      '<tbody>' +
      billRows +
      '</tbody>' +
      '</table></div>' +
      '</section>'
    );
  }

  function renderOperatorIncidents() {
    var rows = state.incidents.length
      ? state.incidents
          .map(function (inc) {
            var dur = Core.calculateIncidentDurationMinutes(inc.startedAt, inc.endedAt);
            var durStr = dur === null ? t('ongoing_label') : dur + ' ' + t('minutes_short');
            var isOngoing = !inc.endedAt;
            return (
              '<div class="list-row">' +
              '<div class="stack" style="gap:6px;">' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="status-badge ' +
              (inc.type === 'overload' || inc.type === 'outage' ? 'danger' : 'warn') +
              '">' +
              icon(inc.type === 'maintenance' ? 'wrench' : 'alert', 13) +
              '<span>' +
              escapeHtml(t('inc_' + inc.type)) +
              '</span></span>' +
              '<span class="status-badge neutral">' +
              escapeHtml(inc.source === 'manual' ? t('source_manual') : t('source_simulated')) +
              '</span>' +
              '<span class="status-badge ' +
              (isOngoing ? 'danger' : 'ok') +
              '">' +
              escapeHtml(isOngoing ? t('ongoing_label') : t('status_resolved')) +
              '</span>' +
              '</div>' +
              '<div style="font-weight:600;">' +
              escapeHtml(inc.reason) +
              '</div>' +
              (inc.resolution
                ? '<div style="font-size:13.5px;color:var(--text-secondary);">' +
                  escapeHtml(inc.resolution) +
                  '</div>'
                : '') +
              '<div class="meta-line">' +
              '<span class="mono">' +
              escapeHtml(formatDateTime(inc.startedAt)) +
              ' → ' +
              escapeHtml(inc.endedAt ? formatDateTime(inc.endedAt) : t('ongoing_label')) +
              '</span>' +
              '<span aria-hidden="true">·</span>' +
              '<span>' +
              escapeHtml(t('duration_label')) +
              ': <strong class="mono">' +
              escapeHtml(durStr) +
              '</strong></span>' +
              '</div>' +
              '</div>' +
              (isOngoing
                ? '<button type="button" class="btn btn-sm btn-primary" data-action="resolve-incident" data-id="' +
                  escapeHtml(inc.id) +
                  '">' +
                  icon('check', 14) +
                  '<span>' +
                  escapeHtml(t('resolve_incident_btn')) +
                  '</span></button>'
                : '') +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">' + escapeHtml(t('no_incidents_yet')) + '</div>';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_incidents_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_incidents_sub')) +
      '</p>' +
      '</div>' +
      '<button type="button" class="btn btn-primary btn-sm" data-action="navigate" data-section="status">' +
      icon('plus', 14) +
      '<span>' +
      escapeHtml(t('log_incident_btn')) +
      '</span></button>' +
      '</div>' +
      '<section class="card">' +
      rows +
      '</section>'
    );
  }

  function renderOperatorAnnouncements() {
    var listHtml = state.announcements
      .map(function (a) {
        return (
          '<div class="list-row">' +
          '<div class="stack" style="gap:4px;">' +
          '<div style="font-weight:600;">' +
          escapeHtml(a.title) +
          '</div>' +
          '<div style="font-size:13.5px;color:var(--text-secondary);">' +
          escapeHtml(a.body) +
          '</div>' +
          '<div class="meta-line">' +
          '<span>' +
          escapeHtml(t('cat_' + a.category)) +
          '</span>' +
          '<span aria-hidden="true">·</span>' +
          '<span class="mono">' +
          escapeHtml(formatDateTime(a.publishedAt)) +
          '</span>' +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_announcements_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_announcements_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '<div class="grid-asymmetric">' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('latest_announcements_title')) +
      '</h2></div>' +
      listHtml +
      '</section>' +
      '<section class="card">' +
      '<div class="card-header"><h2 class="card-title">' +
      escapeHtml(t('new_announcement_title')) +
      '</h2></div>' +
      '<form id="form-announcement" class="stack">' +
      '<div class="field">' +
      '<label for="ann-cat">' +
      escapeHtml(t('ann_category_label')) +
      '</label>' +
      '<select id="ann-cat" name="category" class="select">' +
      '<option value="status">' +
      escapeHtml(t('cat_status')) +
      '</option>' +
      '<option value="schedule">' +
      escapeHtml(t('cat_schedule')) +
      '</option>' +
      '<option value="price">' +
      escapeHtml(t('cat_price')) +
      '</option>' +
      '<option value="bill">' +
      escapeHtml(t('cat_bill')) +
      '</option>' +
      '</select>' +
      '</div>' +
      '<div class="field">' +
      '<label for="ann-title">' +
      escapeHtml(t('ann_title_label')) +
      '</label>' +
      '<input id="ann-title" name="title" type="text" class="input" required />' +
      '</div>' +
      '<div class="field">' +
      '<label for="ann-body">' +
      escapeHtml(t('ann_body_label')) +
      '</label>' +
      '<textarea id="ann-body" name="body" class="textarea" required></textarea>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary">' +
      escapeHtml(t('publish_ann_btn')) +
      '</button>' +
      '</form>' +
      '</section>' +
      '</div>'
    );
  }

  function renderOperatorSettings() {
    var exportCard = !isSimpleMode()
      ? '<section class="card stack">' +
        '<h2 class="card-title">' +
        escapeHtml(t('export_data_title')) +
        '</h2>' +
        '<p style="margin:0;color:var(--text-secondary);">' +
        escapeHtml(t('export_data_desc')) +
        '</p>' +
        '<div class="btn-group">' +
        '<button type="button" class="btn" data-action="export-csv">' +
        icon('download', 15) +
        '<span>' +
        escapeHtml(t('export_csv_btn')) +
        '</span></button>' +
        '<button type="button" class="btn" data-action="export-json">' +
        icon('download', 15) +
        '<span>' +
        escapeHtml(t('export_json_btn')) +
        '</span></button>' +
        '</div>' +
        '</section>'
      : '';

    return (
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title">' +
      escapeHtml(t('op_settings_title')) +
      '</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(t('op_settings_sub')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '<div class="grid-2">' +
      '<section class="card stack">' +
      '<h2 class="card-title">' +
      escapeHtml(t('exchange_rate_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('exchange_rate_desc')) +
      '</p>' +
      '<form id="form-exchange-rate" class="stack">' +
      '<div class="field">' +
      '<label for="exchange-rate-input">' +
      escapeHtml(t('exchange_rate_label')) +
      '</label>' +
      '<input id="exchange-rate-input" name="exchangeRate" type="number" min="100" step="10" class="input mono" value="' +
      state.exchangeRate +
      '" required />' +
      '</div>' +
      '<div><button type="submit" class="btn btn-primary">' +
      escapeHtml(t('save_exchange_rate_btn')) +
      '</button></div>' +
      '</form>' +
      '</section>' +
      exportCard +
      '<section class="card stack">' +
      '<h2 class="card-title">' +
      escapeHtml(t('restore_demo_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('restore_demo_desc')) +
      '</p>' +
      '<div><button type="button" class="btn btn-danger" data-action="confirm-reset-demo">' +
      icon('refresh', 16) +
      '<span>' +
      escapeHtml(t('restore_demo_btn')) +
      '</span></button></div>' +
      '</section>' +
      '<section class="card stack">' +
      '<h2 class="card-title">' +
      escapeHtml(t('download_zip_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('download_zip_desc')) +
      '</p>' +
      '<div><a href="mwalida-hub.zip" download="mwalida-hub.zip" class="btn btn-gold" style="text-decoration:none;">' +
      icon('download', 16) +
      '<span>' +
      escapeHtml(t('download_zip_btn')) +
      '</span></a></div>' +
      '</section>' +
      '<section class="card stack" style="grid-column:1 / -1;">' +
      '<h2 class="card-title">' +
      escapeHtml(t('persistence_info_title')) +
      '</h2>' +
      '<p style="margin:0;color:var(--text-secondary);">' +
      escapeHtml(t('persistence_info_body')) +
      '</p>' +
      '</section>' +
      '</div>'
    );
  }

  // ---------- MODALS ----------
  function renderModal() {
    if (!ui.modal) return '';
    var m = ui.modal;
    var body = '';

    if (m.type === 'customerForm') {
      var c = m.data || { id: '', name: '', neighborhood: '', phone: '', amperes: 10, status: 'active' };
      var isEdit = Boolean(c.id);
      body =
        '<div class="modal-header"><h2 class="modal-title">' +
        escapeHtml(t(isEdit ? 'edit_customer_title' : 'add_customer_title')) +
        '</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">' +
        icon('x', 16) +
        '</button></div>' +
        '<form id="form-customer-modal" class="form-grid" data-edit-id="' +
        escapeHtml(c.id || '') +
        '">' +
        '<div class="field full">' +
        '<label for="cust-name">' +
        escapeHtml(t('customer_name')) +
        '</label>' +
        '<input id="cust-name" name="name" type="text" class="input' +
        (ui.formErrors.name ? ' input-error' : '') +
        '" value="' +
        escapeHtml(c.name) +
        '" required />' +
        (ui.formErrors.name ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.name)) + '</span>' : '') +
        '</div>' +
        '<div class="field full">' +
        '<label for="cust-neighborhood">' +
        escapeHtml(t('neighborhood')) +
        '</label>' +
        '<input id="cust-neighborhood" name="neighborhood" type="text" class="input' +
        (ui.formErrors.neighborhood ? ' input-error' : '') +
        '" value="' +
        escapeHtml(c.neighborhood) +
        '" required />' +
        (ui.formErrors.neighborhood
          ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.neighborhood)) + '</span>'
          : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="cust-phone">' +
        escapeHtml(t('phone_number')) +
        '</label>' +
        '<input id="cust-phone" name="phone" type="text" class="input mono' +
        (ui.formErrors.phone ? ' input-error' : '') +
        '" value="' +
        escapeHtml(c.phone || '+964 750 000 0') +
        '" required />' +
        (ui.formErrors.phone ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.phone)) + '</span>' : '') +
        '</div>' +
        '<div class="field">' +
        '<label for="cust-amperes">' +
        escapeHtml(t('subscribed_amperes')) +
        '</label>' +
        '<input id="cust-amperes" name="amperes" type="number" class="input mono' +
        (ui.formErrors.amperes ? ' input-error' : '') +
        '" value="' +
        escapeHtml(c.amperes) +
        '" required />' +
        (ui.formErrors.amperes
          ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.amperes)) + '</span>'
          : '') +
        '</div>' +
        '<div class="field full">' +
        '<label for="cust-status">' +
        escapeHtml(t('account_status')) +
        '</label>' +
        '<select id="cust-status" name="status" class="select">' +
        '<option value="active"' +
        (c.status === 'active' ? ' selected' : '') +
        '>' +
        escapeHtml(t('acc_active')) +
        '</option>' +
        '<option value="suspended"' +
        (c.status === 'suspended' ? ' selected' : '') +
        '>' +
        escapeHtml(t('acc_suspended')) +
        '</option>' +
        '</select>' +
        '</div>' +
        '<div class="modal-footer full" style="grid-column:1/-1;">' +
        '<button type="button" class="btn" data-action="close-modal">' +
        escapeHtml(t('cancel_btn')) +
        '</button>' +
        '<button type="submit" class="btn btn-primary">' +
        escapeHtml(t('save_customer_btn')) +
        '</button>' +
        '</div>' +
        '</form>';
    } else if (m.type === 'payment') {
      var bill = state.bills.find(function (b) {
        return b.id === m.data.billId;
      });
      if (!bill) return '';
      var totals = Core.calculateBillTotals(bill);
      body =
        '<div class="modal-header"><h2 class="modal-title">' +
        escapeHtml(t('record_payment_title')) +
        '</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">' +
        icon('x', 16) +
        '</button></div>' +
        '<p style="margin-top:0;color:var(--text-secondary);">' +
        '<span class="mono">' +
        escapeHtml(bill.id) +
        '</span> · ' +
        escapeHtml(t('balance_due')) +
        ': <strong>' +
        formatDualHtml(totals.balanceDue) +
        '</strong></p>' +
        '<form id="form-payment-modal" data-bill-id="' +
        escapeHtml(bill.id) +
        '" class="stack">' +
        '<div class="field">' +
        '<label for="pay-amount">' +
        escapeHtml(t('payment_amount_label')) +
        '</label>' +
        '<input id="pay-amount" name="payment" type="number" min="1" max="' +
        totals.balanceDue +
        '" class="input mono" value="' +
        totals.balanceDue +
        '" required />' +
        (ui.formErrors.payment
          ? '<span class="error-text">' + escapeHtml(t(ui.formErrors.payment)) + '</span>'
          : '') +
        '</div>' +
        '<div class="modal-footer">' +
        '<button type="button" class="btn" data-action="close-modal">' +
        escapeHtml(t('cancel_btn')) +
        '</button>' +
        '<button type="submit" class="btn btn-primary">' +
        escapeHtml(t('save_payment_btn')) +
        '</button>' +
        '</div>' +
        '</form>';
    } else if (m.type === 'invoice') {
      var inv = state.bills.find(function (b) {
        return b.id === m.data.billId;
      });
      if (!inv) return '';
      var invTotals = Core.calculateBillTotals(inv);
      var cust = state.customers.find(function (c) {
        return c.id === inv.customerId;
      }) || { name: inv.customerId, id: inv.customerId, neighborhood: '—', phone: '—' };

      body =
        '<div class="modal-header no-print"><h2 class="modal-title">' +
        escapeHtml(t('print_invoice')) +
        '</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">' +
        icon('x', 16) +
        '</button></div>' +
        '<div class="invoice-box">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px;">' +
        '<div>' +
        '<div style="font-size:18px;font-weight:700;">' +
        escapeHtml(t('app_name')) +
        '</div>' +
        '<div style="font-size:13px;color:var(--text-muted);">' +
        escapeHtml(t('invoice_header_title')) +
        '</div>' +
        '</div>' +
        statusBadgeHtml(inv.status) +
        '</div>' +
        '<div class="kv-list" style="margin-bottom:16px;">' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('invoice_generator_label')) +
        '</div><div class="kv-val" style="font-size:13.5px;">' +
        escapeHtml(state.generator.name) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('invoice_customer_label')) +
        '</div><div class="kv-val" style="font-size:13.5px;">' +
        escapeHtml(cust.name + ' · ' + cust.id) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('bill_id')) +
        ' / ' +
        escapeHtml(t('billing_period')) +
        '</div><div class="kv-val mono" style="font-size:13.5px;">' +
        escapeHtml(inv.id + ' · ' + inv.period) +
        '</div></div>' +
        '<div class="kv-item" style="background:var(--bg-surface);"><div class="kv-label">' +
        escapeHtml(t('pricing_model_label')) +
        '</div><div class="kv-val" style="font-size:13px;">' +
        escapeHtml(t('model_' + invTotals.pricingModel)) +
        '</div></div>' +
        '</div>' +
        '<div style="font-weight:700;margin-bottom:8px;">' +
        escapeHtml(t('invoice_calculation_title')) +
        '</div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('base_charge')) +
        ' (' +
        invTotals.amperes +
        ' ' +
        escapeHtml(t('amperes_short')) +
        (invTotals.pricingModel !== 'monthly' ? ' × ' + invTotals.unitQuantity : '') +
        ' × ' +
        escapeHtml(formatDual(invTotals.pricePerAmpere)) +
        ')</span><span>' +
        formatDualHtml(invTotals.baseCharge) +
        '</span></div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('additional_charges')) +
        (inv.additionalNote ? ' (' + escapeHtml(inv.additionalNote) + ')' : '') +
        '</span><span>+ ' +
        formatDualHtml(invTotals.additionalCharges) +
        '</span></div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('discounts')) +
        (inv.discountNote ? ' (' + escapeHtml(inv.discountNote) + ')' : '') +
        '</span><span>− ' +
        formatDualHtml(invTotals.discount) +
        '</span></div>' +
        '<div class="invoice-calc-row"><span>' +
        escapeHtml(t('amount_paid')) +
        '</span><span>' +
        formatDualHtml(invTotals.amountPaid) +
        '</span></div>' +
        '<div class="invoice-calc-row total"><span>' +
        escapeHtml(t('balance_due')) +
        '</span><span>' +
        formatDualHtml(invTotals.balanceDue) +
        '</span></div>' +
        (inv.transactionId
          ? '<p class="mono" style="margin:10px 0 0;font-size:12px;">' +
            escapeHtml(t('pay_txn_id')) +
            ': ' +
            escapeHtml(inv.transactionId) +
            ' (' +
            escapeHtml(t('method_' + (inv.paymentMethod || 'cash'))) +
            ')</p>'
          : '') +
        '<p style="margin:14px 0 0;font-size:12px;color:var(--text-muted);">' +
        escapeHtml(t('invoice_footer_note')) +
        '</p>' +
        '</div>' +
        '<div class="modal-footer no-print">' +
        '<button type="button" class="btn" data-action="close-modal">' +
        escapeHtml(t('cancel_btn')) +
        '</button>' +
        '<button type="button" class="btn btn-primary" data-action="trigger-print">' +
        icon('printer', 15) +
        '<span>' +
        escapeHtml(t('print_invoice')) +
        '</span></button>' +
        '</div>';
    } else if (m.type === 'confirm') {
      body =
        '<div class="modal-header"><h2 class="modal-title">' +
        escapeHtml(t('confirm_title')) +
        '</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">' +
        icon('x', 16) +
        '</button></div>' +
        '<p style="margin:0;color:var(--text-secondary);">' +
        escapeHtml(m.data.message) +
        '</p>' +
        '<div class="modal-footer">' +
        '<button type="button" class="btn" data-action="close-modal">' +
        escapeHtml(t('cancel_btn')) +
        '</button>' +
        '<button type="button" class="btn btn-danger" data-action="execute-confirm">' +
        escapeHtml(t('confirm_btn')) +
        '</button>' +
        '</div>';
    }

    return (
      '<div class="modal-backdrop" role="dialog" aria-modal="true">' +
      '<div class="modal-panel">' +
      body +
      '</div>' +
      '</div>'
    );
  }

  function renderToasts() {
    var el = document.getElementById('toast-container');
    if (!el) return;
    el.innerHTML = ui.toasts
      .map(function (toast) {
        return (
          '<div class="toast ' +
          toast.tone +
          '" role="status">' +
          icon(toast.tone === 'danger' ? 'alert' : 'checkCircle', 16) +
          '<span>' +
          escapeHtml(toast.message) +
          '</span>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderMainContent() {
    var content = '';
    if (state.role === 'customer') {
      if (ui.customerSection === 'dashboard') content = renderCustomerDashboard();
      else if (ui.customerSection === 'schedule') content = renderCustomerSchedule();
      else if (ui.customerSection === 'bills') content = renderCustomerBills();
      else if (ui.customerSection === 'pay') content = renderCustomerOnlinePayment();
      else if (ui.customerSection === 'notifications') content = renderCustomerNotifications();
      else if (ui.customerSection === 'subscription') content = renderCustomerSubscription();
    } else {
      if (ui.operatorSection === 'overview') content = renderOperatorOverview();
      else if (ui.operatorSection === 'customers') content = renderOperatorCustomers();
      else if (ui.operatorSection === 'status') content = renderOperatorStatus();
      else if (ui.operatorSection === 'schedule') content = renderOperatorSchedule();
      else if (ui.operatorSection === 'billing') content = renderOperatorBilling();
      else if (ui.operatorSection === 'incidents') content = renderOperatorIncidents();
      else if (ui.operatorSection === 'announcements') content = renderOperatorAnnouncements();
      else if (ui.operatorSection === 'settings') content = renderOperatorSettings();
    }

    return (
      '<main class="main-content">' +
      '<div class="demo-banner no-print">' +
      '<span>' +
      escapeHtml(t('demo_access_badge')) +
      '</span>' +
      '<span>' +
      escapeHtml(t('demo_data_notice')) +
      '</span>' +
      '</div>' +
      content +
      '</main>'
    );
  }

  function render() {
    applyDocumentPreferences();
    var root = document.getElementById('app');
    if (!root) return;

    var bodyHtml =
      state.role === 'login'
        ? renderLoginPortal()
        : '<div class="workspace">' + renderSidebar() + renderMainContent() + '</div>';

    root.innerHTML =
      renderTopBar() +
      bodyHtml +
      renderModal() +
      '<div id="toast-container" class="toast-container no-print" aria-live="polite"></div>';

    renderToasts();
  }

  // ---------- DOWNLOAD HELPERS ----------
  function downloadTextFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  // ---------- EVENT DELEGATION & HANDLERS ----------
  function handleAction(action, target) {
    if (action === 'go-login-screen') {
      state.role = 'login';
      ui.loginStep = 1;
      ui.loginError = null;
      ui.mobileMenuOpen = false;
      saveState();
      render();
    } else if (action === 'select-login-role') {
      ui.loginSelectedRole = target.getAttribute('data-role') === 'operator' ? 'operator' : 'customer';
      ui.loginStep = 2;
      ui.loginUsername = '';
      ui.loginPassword = '';
      ui.loginError = null;
      render();
    } else if (action === 'login-back-step1') {
      ui.loginStep = 1;
      ui.loginError = null;
      render();
    } else if (action === 'login-autofill') {
      if (ui.loginSelectedRole === 'operator') {
        ui.loginUsername = 'OP-ADMIN';
        ui.loginPassword = 'admin123';
      } else {
        ui.loginUsername = 'SUB-101';
        ui.loginPassword = '1234';
      }
      ui.loginError = null;
      render();
    } else if (action === 'set-ui-mode') {
      var mode = target.getAttribute('data-mode') === 'simple' ? 'simple' : 'advanced';
      state.preferences.uiMode = mode;
      saveState();
      render();
    } else if (action === 'timer-toggle') {
      state.timer.running = !state.timer.running;
      saveState();
      render();
    } else if (action === 'timer-reset') {
      state.timer.running = false;
      state.timer.elapsedSeconds = 0;
      saveState();
      render();
    } else if (action === 'toggle-accordion') {
      var accId = target.getAttribute('data-acc');
      ui.openAccordion = ui.openAccordion === accId ? null : accId;
      render();
    } else if (action === 'navigate') {
      var sec = target.getAttribute('data-section');
      if (state.role === 'customer') ui.customerSection = sec;
      else ui.operatorSection = sec;
      ui.mobileMenuOpen = false;
      ui.formErrors = {};
      ui.lastReceipt = null;
      render();
    } else if (action === 'go-pay-bill') {
      ui.paySelectedBillId = target.getAttribute('data-id');
      ui.customerSection = 'pay';
      ui.lastReceipt = null;
      ui.formErrors = {};
      render();
    } else if (action === 'select-pay-method') {
      ui.payMethod = target.getAttribute('data-method') || 'fastpay';
      ui.formErrors = {};
      render();
    } else if (action === 'toggle-theme') {
      state.preferences.theme = state.preferences.theme === 'dark' ? 'light' : 'dark';
      saveState();
      render();
    } else if (action === 'toggle-sidebar') {
      ui.sidebarCollapsed = !ui.sidebarCollapsed;
      render();
    } else if (action === 'toggle-mobile-menu') {
      ui.mobileMenuOpen = !ui.mobileMenuOpen;
      render();
    } else if (action === 'close-mobile-menu') {
      ui.mobileMenuOpen = false;
      render();
    } else if (action === 'mark-notification-read') {
      var nid = target.getAttribute('data-id');
      state.notifications.forEach(function (n) {
        if (n.id === nid) n.read = true;
      });
      saveState();
      render();
    } else if (action === 'mark-all-notifications-read') {
      state.notifications.forEach(function (n) {
        n.read = true;
      });
      saveState();
      render();
      showToast(t('toast_notifications_read'));
    } else if (action === 'filter-customers-status') {
      ui.customerStatusFilter = target.getAttribute('data-status') || 'all';
      render();
    } else if (action === 'filter-bills-status') {
      ui.billStatusFilter = target.getAttribute('data-status') || 'all';
      render();
    } else if (action === 'open-add-customer') {
      ui.formErrors = {};
      ui.modal = { type: 'customerForm', data: null };
      render();
    } else if (action === 'open-edit-customer') {
      var cid = target.getAttribute('data-id');
      var cust = state.customers.find(function (c) {
        return c.id === cid;
      });
      if (cust) {
        ui.formErrors = {};
        ui.modal = { type: 'customerForm', data: Object.assign({}, cust) };
        render();
      }
    } else if (action === 'confirm-delete-customer') {
      var delId = target.getAttribute('data-id');
      var delCust = state.customers.find(function (c) {
        return c.id === delId;
      });
      if (delCust) {
        ui.modal = {
          type: 'confirm',
          data: {
            kind: 'deleteCustomer',
            id: delId,
            message: t('confirm_delete_customer', { name: delCust.name, id: delCust.id })
          }
        };
        render();
      }
    } else if (action === 'confirm-delete-slot') {
      var sid = target.getAttribute('data-id');
      var slot = state.schedule.find(function (s) {
        return s.id === sid;
      });
      if (slot) {
        ui.modal = {
          type: 'confirm',
          data: {
            kind: 'deleteSlot',
            id: sid,
            message: t('confirm_delete_slot', {
              day: t('day_' + slot.day),
              start: slot.startTime,
              end: slot.endTime
            })
          }
        };
        render();
      }
    } else if (action === 'confirm-reset-demo') {
      ui.modal = {
        type: 'confirm',
        data: {
          kind: 'resetDemo',
          message: t('confirm_reset_demo')
        }
      };
      render();
    } else if (action === 'execute-confirm') {
      var confirmData = ui.modal && ui.modal.data;
      if (!confirmData) return;
      if (confirmData.kind === 'deleteCustomer') {
        state.customers = state.customers.filter(function (c) {
          return c.id !== confirmData.id;
        });
        if (state.activeCustomerId === confirmData.id && state.customers.length > 0) {
          state.activeCustomerId = state.customers[0].id;
        }
        saveState();
        ui.modal = null;
        render();
        showToast(t('toast_customer_deleted'));
      } else if (confirmData.kind === 'deleteSlot') {
        state.schedule = state.schedule.filter(function (s) {
          return s.id !== confirmData.id;
        });
        saveState();
        ui.modal = null;
        render();
        showToast(t('toast_slot_deleted'));
      } else if (confirmData.kind === 'resetDemo') {
        var keepPrefs = Object.assign({}, state.preferences);
        var keepRole = state.role;
        state = Core.createInitialState();
        state.preferences = keepPrefs;
        state.role = keepRole;
        ui.modal = null;
        ui.billPreview = null;
        ui.lastReceipt = null;
        ui.formErrors = {};
        saveState();
        render();
        showToast(t('toast_demo_restored'));
      }
    } else if (action === 'open-payment') {
      ui.formErrors = {};
      ui.modal = { type: 'payment', data: { billId: target.getAttribute('data-id') } };
      render();
    } else if (action === 'open-invoice') {
      ui.modal = { type: 'invoice', data: { billId: target.getAttribute('data-id') } };
      render();
    } else if (action === 'trigger-print') {
      window.print();
    } else if (action === 'close-modal') {
      ui.modal = null;
      ui.formErrors = {};
      render();
    } else if (action === 'preview-bill') {
      handleBillPreview();
    } else if (action === 'batch-generate-bills') {
      handleBatchGenerateBills();
    } else if (action === 'export-csv') {
      downloadTextFile('mwalida-bills-' + state.currentBillingPeriod + '.csv', Core.generateBillsCsv(state), 'text/csv;charset=utf-8;');
    } else if (action === 'export-json') {
      downloadTextFile('mwalida-hub-state.json', JSON.stringify(state, null, 2), 'application/json');
    } else if (action === 'resolve-incident') {
      var incId = target.getAttribute('data-id');
      var nowIso = new Date().toISOString().slice(0, 16);
      state.incidents.forEach(function (inc) {
        if (inc.id === incId && !inc.endedAt) {
          inc.endedAt = nowIso;
          inc.status = 'resolved';
          if (!inc.resolution) inc.resolution = 'Resolved by operator';
        }
      });
      saveState();
      render();
      showToast(t('toast_incident_resolved'));
    }
  }

  function handleBillPreview() {
    var form = document.getElementById('form-generate-bill');
    if (!form) return;
    var fd = new FormData(form);
    var custId = String(fd.get('customerId'));
    var period = String(fd.get('period'));
    var pricingModel = String(fd.get('pricingModel') || 'monthly');
    var unitQuantity = fd.get('unitQuantity');
    var cust = state.customers.find(function (c) {
      return c.id === custId;
    });
    if (!cust) return;
    var rate = Core.getCurrentPricePerAmpere(state.pricingHistory);
    var input = {
      pricingModel: pricingModel,
      unitQuantity: unitQuantity,
      amperes: cust.amperes,
      pricePerAmpere: rate,
      additionalCharges: fd.get('additionalCharges'),
      discount: fd.get('discount'),
      amountPaid: 0
    };
    var check = Core.validateBillInputs(input);
    if (!check.valid) {
      var firstKey = Object.keys(check.errors)[0];
      ui.formErrors = { billForm: check.errors[firstKey] };
      render();
      return;
    }
    ui.formErrors = {};
    ui.billPreview = {
      customerName: cust.name,
      period: period,
      totals: Core.calculateBillTotals(input)
    };
    render();
  }

  function handleBatchGenerateBills() {
    var form = document.getElementById('form-generate-bill');
    var fd = form ? new FormData(form) : null;
    var period = fd ? String(fd.get('period')) : state.currentBillingPeriod;
    var dueDate = fd ? String(fd.get('dueDate')) : '2026-12-25';
    var priceRec = Core.getCurrentPriceRecord(state.pricingHistory);
    var pricingModel = fd ? String(fd.get('pricingModel') || priceRec.pricingModel || 'monthly') : priceRec.pricingModel || 'monthly';
    var unitQty = pricingModel === 'monthly' ? 1 : Number((fd && fd.get('unitQuantity')) || 1);
    var rate = priceRec.pricePerAmpere;
    var created = 0;
    var skipped = 0;

    state.customers.forEach(function (cust) {
      if (cust.status !== 'active') return;
      if (Core.hasDuplicateBill(state.bills, cust.id, period)) {
        skipped += 1;
        return;
      }
      var numSuffix = cust.id.replace('CUS-', '');
      var billId = 'INV-' + period.replace('-', '') + '-' + numSuffix;
      state.bills.unshift({
        id: billId,
        customerId: cust.id,
        period: period,
        pricingModel: pricingModel,
        unitQuantity: unitQty,
        amperes: cust.amperes,
        pricePerAmpere: rate,
        additionalCharges: 0,
        additionalNote: '',
        discount: 0,
        discountNote: '',
        amountPaid: 0,
        issueDate: state.referenceDate,
        dueDate: dueDate,
        status: 'unpaid',
        paidDate: null,
        paymentMethod: null,
        transactionId: null
      });
      created += 1;
    });

    if (created > 0) {
      state.notifications.unshift({
        id: 'NTF-' + Date.now(),
        category: 'bill',
        title: 'Bills Issued (' + period + ')',
        body: 'Bills for ' + period + ' at ' + formatDual(rate) + '/A are now available.',
        createdAt: new Date().toISOString().slice(0, 16),
        read: false
      });
    }

    saveState();
    render();
    showToast(t('toast_batch_issued', { count: created, period: period, skipped: skipped }));
  }

  document.addEventListener('click', function (e) {
    var actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    var action = actionEl.getAttribute('data-action');
    if (
      action === 'change-language' ||
      action === 'switch-customer' ||
      action === 'filter-bills-period' ||
      action === 'select-pay-bill' ||
      action === 'change-bill-model'
    ) {
      return;
    }
    handleAction(action, actionEl);
  });

  document.addEventListener('change', function (e) {
    var target = e.target;
    var action = target.getAttribute('data-action');
    if (action === 'change-language') {
      state.preferences.lang = target.value;
      saveState();
      render();
    } else if (action === 'switch-customer') {
      state.activeCustomerId = target.value;
      ui.lastReceipt = null;
      saveState();
      render();
    } else if (action === 'filter-bills-period') {
      ui.billPeriodFilter = target.value;
      render();
    } else if (action === 'select-pay-bill') {
      ui.paySelectedBillId = target.value;
      render();
    } else if (action === 'change-bill-model') {
      ui.billPricingModel = target.value;
      ui.billPreview = null;
      render();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'customer-search-input') {
      var pos = e.target.selectionStart;
      ui.customerSearch = e.target.value;
      render();
      var el = document.getElementById('customer-search-input');
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    } else if (e.target.id === 'bill-search-input') {
      var pos2 = e.target.selectionStart;
      ui.billSearch = e.target.value;
      render();
      var el2 = document.getElementById('bill-search-input');
      if (el2) {
        el2.focus();
        el2.setSelectionRange(pos2, pos2);
      }
    } else if (e.target.id === 'login-username') {
      ui.loginUsername = e.target.value;
    } else if (e.target.id === 'login-password') {
      ui.loginPassword = e.target.value;
    }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.target;
    var fd = new FormData(form);
    var nowIso = new Date().toISOString().slice(0, 16);

    if (form.id === 'form-login-step2') {
      var username = String(fd.get('username') || '');
      var password = String(fd.get('password') || '');
      ui.loginUsername = username;
      ui.loginPassword = password;
      var auth = Core.validateCredentials(ui.loginSelectedRole, username, password, state.customers);
      if (!auth.valid) {
        ui.loginError = auth.errorKey;
        render();
        return;
      }
      ui.loginError = null;
      state.role = auth.role;
      if (auth.customer) {
        state.activeCustomerId = auth.customer.id;
      }
      saveState();
      render();
    } else if (form.id === 'form-online-payment') {
      var payBillId = String(fd.get('billId') || '');
      var payTarget = state.bills.find(function (b) {
        return b.id === payBillId;
      });
      if (!payTarget) return;
      var payload = {
        phone: String(fd.get('phone') || ''),
        pin: String(fd.get('pin') || ''),
        account: String(fd.get('account') || ''),
        otp: String(fd.get('otp') || ''),
        cardHolder: String(fd.get('cardHolder') || ''),
        cardNumber: String(fd.get('cardNumber') || ''),
        expiry: String(fd.get('expiry') || ''),
        cvv: String(fd.get('cvv') || '')
      };
      var payCheck = Core.validateOnlinePayment(ui.payMethod, payload);
      if (!payCheck.valid) {
        ui.formErrors = payCheck.errors;
        render();
        return;
      }
      var totalsBefore = Core.calculateBillTotals(payTarget);
      var prefix = ui.payMethod === 'fastpay' ? 'FP' : ui.payMethod === 'fib' ? 'FIB' : 'CRD';
      var txnId = 'TXN-' + prefix + '-' + String(Date.now()).slice(-6);
      payTarget.amountPaid = totalsBefore.totalDue;
      payTarget.status = 'paid';
      payTarget.paidDate = state.referenceDate;
      payTarget.paymentMethod = ui.payMethod;
      payTarget.transactionId = txnId;

      var payCust = state.customers.find(function (c) {
        return c.id === payTarget.customerId;
      });

      ui.lastReceipt = {
        billId: payTarget.id,
        customerName: payCust ? payCust.name : payTarget.customerId,
        amountIQD: totalsBefore.balanceDue,
        method: ui.payMethod,
        transactionId: txnId,
        paidDate: state.referenceDate
      };

      state.notifications.unshift({
        id: 'NTF-' + Date.now(),
        category: 'bill',
        title: 'Online Payment Confirmed (' + txnId + ')',
        body: 'Bill ' + payTarget.id + ' paid via ' + t('method_' + ui.payMethod) + ': ' + formatDual(totalsBefore.balanceDue),
        createdAt: nowIso,
        read: false
      });

      ui.formErrors = {};
      saveState();
      render();
      showToast(t('toast_online_payment_success', { txn: txnId, id: payTarget.id }));
    } else if (form.id === 'form-exchange-rate') {
      var newRate = Number(fd.get('exchangeRate'));
      if (!Number.isFinite(newRate) || newRate <= 0) {
        showToast(t('validation_price_invalid'), 'danger');
        return;
      }
      state.exchangeRate = Math.round(newRate);
      saveState();
      render();
      showToast(t('toast_exchange_updated', { rate: state.exchangeRate.toLocaleString('en-US') }));
    } else if (form.id === 'form-generator-status') {
      var newStatus = String(fd.get('status'));
      var reason = String(fd.get('reason') || '').trim();
      var load = Math.max(0, Number(fd.get('load') || 0));
      var publishAnn = fd.get('publishAnn') === 'on';

      state.generator.status = newStatus;
      state.generator.reason = reason || t('status_' + newStatus);
      state.generator.currentLoadAmperes = load;
      state.generator.lastUpdatedAt = nowIso;

      state.incidents.unshift({
        id: 'SIM-' + Date.now(),
        type: newStatus === 'overload' ? 'overload' : newStatus === 'maintenance' ? 'maintenance' : 'outage',
        source: 'simulated',
        startedAt: nowIso,
        endedAt: newStatus === 'running' ? nowIso : null,
        reason: '[' + t('status_' + newStatus) + '] ' + state.generator.reason,
        resolution: newStatus === 'running' ? 'Service running normally' : '',
        status: newStatus === 'running' ? 'resolved' : 'ongoing'
      });

      if (publishAnn) {
        var title = t('status_' + newStatus) + ' — ' + state.generator.name;
        state.announcements.unshift({
          id: 'ANN-' + Date.now(),
          category: 'status',
          title: title,
          body: state.generator.reason,
          publishedAt: nowIso
        });
        state.notifications.unshift({
          id: 'NTF-' + Date.now(),
          category: 'status',
          title: title,
          body: state.generator.reason,
          createdAt: nowIso,
          read: false
        });
      }

      saveState();
      render();
      showToast(t('toast_status_updated', { status: t('status_' + newStatus) }));
    } else if (form.id === 'form-log-incident') {
      var incType = String(fd.get('type'));
      var startedAt = String(fd.get('startedAt'));
      var endedAtRaw = String(fd.get('endedAt') || '').trim();
      var incReason = String(fd.get('reason') || '').trim();
      var incRes = String(fd.get('resolution') || '').trim();

      state.incidents.unshift({
        id: 'INC-' + Date.now(),
        type: incType,
        source: 'manual',
        startedAt: startedAt,
        endedAt: endedAtRaw || null,
        reason: incReason,
        resolution: incRes,
        status: endedAtRaw ? 'resolved' : 'ongoing'
      });

      saveState();
      render();
      showToast(t('toast_incident_logged'));
    } else if (form.id === 'form-add-slot') {
      var slot = {
        id: 'SCH-' + Date.now(),
        day: String(fd.get('day')),
        type: String(fd.get('type')),
        startTime: String(fd.get('startTime')),
        endTime: String(fd.get('endTime')),
        note: String(fd.get('note') || '').trim()
      };
      var slotCheck = Core.validateScheduleSlot(slot);
      if (!slotCheck.valid) {
        ui.formErrors = { slotEnd: slotCheck.errors.endTime || slotCheck.errors.startTime || 'validation_time_invalid' };
        render();
        return;
      }
      ui.formErrors = {};
      state.schedule.push(slot);
      saveState();
      render();
      showToast(t('toast_slot_added'));
    } else if (form.id === 'form-publish-schedule') {
      var msg = String(fd.get('message') || '').trim();
      if (!msg) return;
      state.announcements.unshift({
        id: 'ANN-' + Date.now(),
        category: 'schedule',
        title: t('schedule_title'),
        body: msg,
        publishedAt: nowIso
      });
      state.notifications.unshift({
        id: 'NTF-' + Date.now(),
        category: 'schedule',
        title: t('cat_schedule'),
        body: msg,
        createdAt: nowIso,
        read: false
      });
      saveState();
      render();
      showToast(t('toast_schedule_published'));
    } else if (form.id === 'form-customer-modal') {
      var editId = form.getAttribute('data-edit-id');
      var payload = {
        name: String(fd.get('name') || ''),
        neighborhood: String(fd.get('neighborhood') || ''),
        phone: String(fd.get('phone') || ''),
        amperes: Number(fd.get('amperes')),
        status: String(fd.get('status') || 'active')
      };
      var check = Core.validateCustomerInput(payload);
      if (!check.valid) {
        ui.formErrors = check.errors;
        ui.modal = {
          type: 'customerForm',
          data: Object.assign({ id: editId || '' }, payload)
        };
        render();
        return;
      }
      ui.formErrors = {};
      if (editId) {
        state.customers.forEach(function (c) {
          if (c.id === editId) {
            c.name = payload.name.trim();
            c.neighborhood = payload.neighborhood.trim();
            c.phone = payload.phone.trim();
            c.amperes = payload.amperes;
            c.status = payload.status;
          }
        });
        ui.modal = null;
        saveState();
        render();
        showToast(t('toast_customer_updated', { name: payload.name.trim() }));
      } else {
        var nextNum = 101 + state.customers.length + Math.floor(Math.random() * 10);
        while (
          state.customers.some(function (c) {
            return c.id === 'CUS-' + nextNum;
          })
        ) {
          nextNum += 1;
        }
        state.customers.push({
          id: 'CUS-' + nextNum,
          name: payload.name.trim(),
          neighborhood: payload.neighborhood.trim(),
          phone: payload.phone.trim(),
          amperes: payload.amperes,
          status: payload.status,
          joinedDate: state.referenceDate
        });
        ui.modal = null;
        saveState();
        render();
        showToast(t('toast_customer_added', { name: payload.name.trim() }));
      }
    } else if (form.id === 'form-set-price') {
      var pModel = String(fd.get('pricingModel') || 'monthly');
      var priceVal = Number(fd.get('pricePerAmpere'));
      var effDate = String(fd.get('effectiveDate'));
      var pNote = String(fd.get('note') || '').trim();
      var pubPrice = fd.get('publishAnn') === 'on';
      if (!Number.isFinite(priceVal) || priceVal <= 0) {
        showToast(t('validation_price_invalid'), 'danger');
        return;
      }
      state.pricingHistory.unshift({
        id: 'PRC-' + Date.now(),
        pricingModel: pModel,
        pricePerAmpere: Math.round(priceVal),
        effectiveDate: effDate,
        note: pNote || t('model_' + pModel)
      });
      ui.billPricingModel = pModel;
      if (pubPrice) {
        var pTitle = t('cat_price') + ': ' + formatDual(priceVal) + '/' + t('amperes_short');
        var pBody = t('model_' + pModel) + ' · Effective ' + effDate + '. ' + (pNote || '');
        state.announcements.unshift({
          id: 'ANN-' + Date.now(),
          category: 'price',
          title: pTitle,
          body: pBody,
          publishedAt: nowIso
        });
        state.notifications.unshift({
          id: 'NTF-' + Date.now(),
          category: 'price',
          title: pTitle,
          body: pBody,
          createdAt: nowIso,
          read: false
        });
      }
      saveState();
      render();
      showToast(t('toast_price_updated', { price: formatDual(priceVal) }));
    } else if (form.id === 'form-generate-bill') {
      var custId = String(fd.get('customerId'));
      var period = String(fd.get('period'));
      var dueDate = String(fd.get('dueDate'));
      var pricingModel = String(fd.get('pricingModel') || 'monthly');
      var unitQty = pricingModel === 'monthly' ? 1 : Number(fd.get('unitQuantity') || 0);
      var allowReplace = fd.get('allowReplace') === 'on';
      var cust = state.customers.find(function (c) {
        return c.id === custId;
      });
      if (!cust) return;

      if (!allowReplace && Core.hasDuplicateBill(state.bills, custId, period)) {
        ui.formErrors = { billForm: { key: 'validation_duplicate_bill', params: { period: period } } };
        render();
        return;
      }

      var rate = Core.getCurrentPricePerAmpere(state.pricingHistory);
      var billInput = {
        pricingModel: pricingModel,
        unitQuantity: unitQty,
        amperes: cust.amperes,
        pricePerAmpere: rate,
        additionalCharges: fd.get('additionalCharges'),
        discount: fd.get('discount'),
        amountPaid: 0
      };
      var validBill = Core.validateBillInputs(billInput);
      if (!validBill.valid) {
        var errKey = Object.keys(validBill.errors)[0];
        ui.formErrors = { billForm: { key: validBill.errors[errKey] } };
        render();
        return;
      }

      if (allowReplace) {
        state.bills = state.bills.filter(function (b) {
          return !(b.customerId === custId && b.period === period);
        });
      }

      var newBillId = 'INV-' + period.replace('-', '') + '-' + cust.id.replace('CUS-', '');
      state.bills.unshift({
        id: newBillId,
        customerId: cust.id,
        period: period,
        pricingModel: pricingModel,
        unitQuantity: unitQty,
        amperes: cust.amperes,
        pricePerAmpere: rate,
        additionalCharges: Number(fd.get('additionalCharges') || 0),
        additionalNote: String(fd.get('additionalNote') || '').trim(),
        discount: Number(fd.get('discount') || 0),
        discountNote: String(fd.get('discountNote') || '').trim(),
        amountPaid: 0,
        issueDate: state.referenceDate,
        dueDate: dueDate,
        status: 'unpaid',
        paidDate: null,
        paymentMethod: null,
        transactionId: null
      });

      var totals = Core.calculateBillTotals(state.bills[0]);
      state.notifications.unshift({
        id: 'NTF-' + Date.now(),
        category: 'bill',
        title: 'New Bill Issued: ' + newBillId + ' (' + formatDual(totals.totalDue) + ')',
        body: 'Billing period ' + period + ', due ' + dueDate + '.',
        createdAt: nowIso,
        read: false
      });

      ui.formErrors = {};
      ui.billPreview = null;
      saveState();
      render();
      showToast(t('toast_bill_issued', { id: newBillId }));
    } else if (form.id === 'form-payment-modal') {
      var billId = form.getAttribute('data-bill-id');
      var payAmount = Number(fd.get('payment'));
      var targetBill = state.bills.find(function (b) {
        return b.id === billId;
      });
      if (!targetBill) return;
      var curTotals = Core.calculateBillTotals(targetBill);
      if (!Number.isFinite(payAmount) || payAmount <= 0 || payAmount > curTotals.balanceDue) {
        ui.formErrors = { payment: 'validation_payment_exceeds_total' };
        render();
        return;
      }
      targetBill.amountPaid = curTotals.amountPaid + Math.round(payAmount);
      targetBill.status = Core.resolveBillStatus(targetBill, state.referenceDate);
      if (targetBill.status === 'paid') {
        targetBill.paidDate = state.referenceDate;
        targetBill.paymentMethod = targetBill.paymentMethod || 'cash';
        targetBill.transactionId = targetBill.transactionId || 'TXN-CSH-' + String(Date.now()).slice(-6);
      }
      ui.modal = null;
      ui.formErrors = {};
      saveState();
      render();
      showToast(t('toast_payment_recorded', { id: targetBill.id }));
    } else if (form.id === 'form-announcement') {
      var cat = String(fd.get('category'));
      var titleVal = String(fd.get('title') || '').trim();
      var bodyVal = String(fd.get('body') || '').trim();
      if (!titleVal || !bodyVal) return;

      state.announcements.unshift({
        id: 'ANN-' + Date.now(),
        category: cat,
        title: titleVal,
        body: bodyVal,
        publishedAt: nowIso
      });
      state.notifications.unshift({
        id: 'NTF-' + Date.now(),
        category: cat,
        title: titleVal,
        body: bodyVal,
        createdAt: nowIso,
        read: false
      });
      saveState();
      render();
      showToast(t('toast_announcement_published'));
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ui.modal) {
      ui.modal = null;
      ui.formErrors = {};
      render();
    }
  });

  render();
})();
