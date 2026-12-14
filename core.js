(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MwalidaCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'mwalida_hub_state_v2';

  var GENERATOR_STATUSES = ['running', 'stopped', 'maintenance', 'overload'];
  var BILL_STATUSES = ['paid', 'unpaid', 'overdue'];
  var PRICING_MODELS = ['monthly', 'hourly', 'cycle'];
  var DEFAULT_EXCHANGE_RATE = 1500;
  var DAYS_OF_WEEK = [
    'saturday',
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday'
  ];

  function toNumber(val, fallback) {
    if (fallback === undefined) fallback = 0;
    var num = Number(val);
    return Number.isFinite(num) ? num : fallback;
  }

  function convertIQDToUSD(iqdAmount, exchangeRate) {
    var rate = toNumber(exchangeRate, DEFAULT_EXCHANGE_RATE);
    if (rate <= 0) rate = DEFAULT_EXCHANGE_RATE;
    return toNumber(iqdAmount, 0) / rate;
  }

  function formatIQD(amount, currencyLabel) {
    var num = Math.round(toNumber(amount, 0));
    var formatted = num.toLocaleString('en-US');
    return formatted + ' ' + (currencyLabel || 'IQD');
  }

  function formatUSD(iqdAmount, exchangeRate) {
    var usd = convertIQDToUSD(iqdAmount, exchangeRate);
    return '$' + usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDualCurrency(iqdAmount, exchangeRate, currencyLabel) {
    return formatIQD(iqdAmount, currencyLabel) + ' / ' + formatUSD(iqdAmount, exchangeRate);
  }

  function validateCustomerInput(input) {
    var errors = {};
    var name = (input.name || '').trim();
    var neighborhood = (input.neighborhood || '').trim();
    var phone = (input.phone || '').trim();
    var amperes = Number(input.amperes);

    if (!name || name.length < 2) {
      errors.name = 'validation_name_required';
    }
    if (!neighborhood || neighborhood.length < 2) {
      errors.neighborhood = 'validation_neighborhood_required';
    }
    if (!phone || phone.length < 7) {
      errors.phone = 'validation_phone_required';
    }
    if (!Number.isFinite(amperes) || amperes <= 0 || amperes > 200) {
      errors.amperes = 'validation_amperes_invalid';
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors
    };
  }

  function validateBillInputs(input) {
    var errors = {};
    var pricingModel = PRICING_MODELS.indexOf(input.pricingModel) !== -1 ? input.pricingModel : 'monthly';
    var amperes = Number(input.amperes);
    var pricePerAmpere = Number(input.pricePerAmpere);
    var unitQuantity =
      pricingModel === 'monthly'
        ? 1
        : input.unitQuantity === '' || input.unitQuantity === undefined
        ? 0
        : Number(input.unitQuantity);
    var additionalCharges =
      input.additionalCharges === '' || input.additionalCharges === undefined
        ? 0
        : Number(input.additionalCharges);
    var discount =
      input.discount === '' || input.discount === undefined ? 0 : Number(input.discount);
    var amountPaid =
      input.amountPaid === '' || input.amountPaid === undefined ? 0 : Number(input.amountPaid);

    if (!Number.isFinite(amperes) || amperes <= 0) {
      errors.amperes = 'validation_amperes_invalid';
    }
    if (!Number.isFinite(pricePerAmpere) || pricePerAmpere <= 0) {
      errors.pricePerAmpere = 'validation_price_invalid';
    }
    if (!Number.isFinite(unitQuantity) || unitQuantity <= 0) {
      errors.unitQuantity = 'validation_unit_qty_invalid';
    }
    if (!Number.isFinite(additionalCharges) || additionalCharges < 0) {
      errors.additionalCharges = 'validation_non_negative';
    }
    if (!Number.isFinite(discount) || discount < 0) {
      errors.discount = 'validation_non_negative';
    }
    if (!Number.isFinite(amountPaid) || amountPaid < 0) {
      errors.amountPaid = 'validation_non_negative';
    }

    if (Object.keys(errors).length === 0) {
      var baseCharge = Math.round(amperes * unitQuantity * pricePerAmpere);
      var maxDiscount = baseCharge + Math.round(additionalCharges);
      if (discount > maxDiscount) {
        errors.discount = 'validation_discount_exceeds_total';
      }
      var totalDue = maxDiscount - Math.round(discount);
      if (amountPaid > totalDue) {
        errors.amountPaid = 'validation_payment_exceeds_total';
      }
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors
    };
  }

  function calculateBillTotals(params) {
    var pricingModel =
      PRICING_MODELS.indexOf(params.pricingModel) !== -1 ? params.pricingModel : 'monthly';
    var amperes = Math.max(0, toNumber(params.amperes, 0));
    var pricePerAmpere = Math.max(0, toNumber(params.pricePerAmpere, 0));
    var unitQuantity =
      pricingModel === 'monthly'
        ? 1
        : Math.max(0, toNumber(params.unitQuantity, 1));
    var additionalCharges = Math.max(0, toNumber(params.additionalCharges, 0));
    var discount = Math.max(0, toNumber(params.discount, 0));
    var amountPaid = Math.max(0, toNumber(params.amountPaid, 0));

    var baseCharge = Math.round(amperes * unitQuantity * pricePerAmpere);
    var grossTotal = baseCharge + Math.round(additionalCharges);
    var appliedDiscount = Math.min(grossTotal, Math.round(discount));
    var totalDue = Math.max(0, grossTotal - appliedDiscount);
    var paid = Math.min(totalDue, Math.round(amountPaid));
    var balanceDue = Math.max(0, totalDue - paid);

    return {
      pricingModel: pricingModel,
      amperes: amperes,
      unitQuantity: unitQuantity,
      pricePerAmpere: Math.round(pricePerAmpere),
      baseCharge: baseCharge,
      additionalCharges: Math.round(additionalCharges),
      discount: appliedDiscount,
      totalDue: totalDue,
      amountPaid: paid,
      balanceDue: balanceDue
    };
  }

  function resolveBillStatus(bill, referenceDateISO) {
    var totals = calculateBillTotals(bill);
    if (totals.balanceDue <= 0) {
      return 'paid';
    }
    var ref = referenceDateISO || '2026-12-14';
    if (bill.dueDate && bill.dueDate < ref) {
      return 'overdue';
    }
    return 'unpaid';
  }

  function hasDuplicateBill(bills, customerId, period, ignoreBillId) {
    return bills.some(function (b) {
      if (ignoreBillId && b.id === ignoreBillId) return false;
      return b.customerId === customerId && b.period === period;
    });
  }

  function parseTimeToMinutes(timeStr) {
    if (typeof timeStr !== 'string') return NaN;
    var match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr.trim());
    if (!match) {
      if (timeStr.trim() === '24:00') return 1440;
      return NaN;
    }
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }

  function validateScheduleSlot(slot) {
    var errors = {};
    if (DAYS_OF_WEEK.indexOf(slot.day) === -1) {
      errors.day = 'validation_day_invalid';
    }
    var startMin = parseTimeToMinutes(slot.startTime);
    var endMin = parseTimeToMinutes(slot.endTime);

    if (Number.isNaN(startMin)) {
      errors.startTime = 'validation_time_invalid';
    }
    if (Number.isNaN(endMin)) {
      errors.endTime = 'validation_time_invalid';
    }
    if (!Number.isNaN(startMin) && !Number.isNaN(endMin) && endMin <= startMin) {
      errors.endTime = 'validation_end_after_start';
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors
    };
  }

  function calculateSlotHours(startTime, endTime) {
    var startMin = parseTimeToMinutes(startTime);
    var endMin = parseTimeToMinutes(endTime);
    if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin <= startMin) {
      return 0;
    }
    return (endMin - startMin) / 60;
  }

  function calculateDayTotalHours(slots, day) {
    return slots
      .filter(function (s) {
        return s.day === day && s.type !== 'outage';
      })
      .reduce(function (sum, s) {
        return sum + calculateSlotHours(s.startTime, s.endTime);
      }, 0);
  }

  function calculateDayCycleCount(slots, day) {
    return slots.filter(function (s) {
      return s.day === day && s.type !== 'outage';
    }).length;
  }

  function calculateWeeklyScheduleStats(slots) {
    var days = DAYS_OF_WEEK.map(function (day) {
      return {
        day: day,
        hours: calculateDayTotalHours(slots, day),
        cycles: calculateDayCycleCount(slots, day)
      };
    });
    var totalHours = days.reduce(function (acc, d) {
      return acc + d.hours;
    }, 0);
    var peakDay = days.reduce(function (best, cur) {
      return cur.hours > best.hours ? cur : best;
    }, days[0]);
    return {
      days: days,
      totalHours: totalHours,
      peakDay: peakDay
    };
  }

  function calculateIncidentDurationMinutes(startedAt, endedAt) {
    if (!startedAt || !endedAt) return null;
    var startMs = Date.parse(startedAt);
    var endMs = Date.parse(endedAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      return null;
    }
    return Math.round((endMs - startMs) / 60000);
  }

  function getCurrentPriceRecord(pricingHistory) {
    if (!Array.isArray(pricingHistory) || pricingHistory.length === 0) {
      return { pricePerAmpere: 10000, pricingModel: 'monthly', effectiveDate: '2026-12-01' };
    }
    var sorted = pricingHistory.slice().sort(function (a, b) {
      return b.effectiveDate.localeCompare(a.effectiveDate);
    });
    return sorted[0];
  }

  function getCurrentPricePerAmpere(pricingHistory) {
    return getCurrentPriceRecord(pricingHistory).pricePerAmpere;
  }

  function computeOperatorSummary(state) {
    var customers = state.customers || [];
    var bills = state.bills || [];
    var incidents = state.incidents || [];

    var activeCustomers = customers.filter(function (c) {
      return c.status === 'active';
    });
    var totalAmperes = activeCustomers.reduce(function (sum, c) {
      return sum + toNumber(c.amperes, 0);
    }, 0);

    var totalBilled = 0;
    var totalCollected = 0;
    var totalOutstanding = 0;
    var collectedThisMonth = 0;
    var paidBillsCount = 0;
    var unpaidBillsCount = 0;
    var overdueBillsCount = 0;
    var paidAmount = 0;
    var unpaidAmount = 0;
    var overdueAmount = 0;
    var currentPeriod = state.currentBillingPeriod || '2026-12';

    bills.forEach(function (bill) {
      var totals = calculateBillTotals(bill);
      totalBilled += totals.totalDue;
      totalCollected += totals.amountPaid;
      totalOutstanding += totals.balanceDue;
      if (bill.period === currentPeriod) {
        collectedThisMonth += totals.amountPaid;
      }
      if (bill.status === 'paid') {
        paidBillsCount += 1;
        paidAmount += totals.totalDue;
      } else if (bill.status === 'overdue') {
        overdueBillsCount += 1;
        overdueAmount += totals.balanceDue;
        paidAmount += totals.amountPaid;
      } else {
        unpaidBillsCount += 1;
        unpaidAmount += totals.balanceDue;
        paidAmount += totals.amountPaid;
      }
    });

    var ongoingIncidents = incidents.filter(function (inc) {
      return !inc.endedAt;
    }).length;

    var collectionPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

    return {
      totalCustomers: customers.length,
      activeCustomers: activeCustomers.length,
      totalAmperes: totalAmperes,
      totalBilled: totalBilled,
      totalCollected: totalCollected,
      totalOutstanding: totalOutstanding,
      collectedThisMonth: collectedThisMonth,
      ongoingIncidents: ongoingIncidents,
      paidBillsCount: paidBillsCount,
      unpaidBillsCount: unpaidBillsCount,
      overdueBillsCount: overdueBillsCount,
      paidAmount: paidAmount,
      unpaidAmount: unpaidAmount,
      overdueAmount: overdueAmount,
      collectionPct: collectionPct,
      generatorStatus: state.generator ? state.generator.status : 'running'
    };
  }

  function validateCredentials(role, username, password, customers) {
    var user = (username || '').trim().toUpperCase();
    var pass = (password || '').trim();
    if (!user || !pass) {
      return { valid: false, errorKey: 'login_error_empty' };
    }
    if (role === 'operator') {
      if (user === 'OP-ADMIN' && pass === 'admin123') {
        return { valid: true, role: 'operator', customer: null };
      }
      return { valid: false, errorKey: 'login_error_invalid' };
    }
    // Household customer accepts SUB-101 or CUS-101
    var normalizedId = user.indexOf('SUB-') === 0 ? 'CUS-' + user.slice(4) : user;
    var cust = (customers || []).find(function (c) {
      return c.id.toUpperCase() === normalizedId;
    });
    if (cust && pass === '1234') {
      return { valid: true, role: 'customer', customer: cust };
    }
    return { valid: false, errorKey: 'login_error_invalid' };
  }

  function validateOnlinePayment(method, payload) {
    var errors = {};
    if (method === 'fastpay') {
      var fpPhone = (payload.phone || '').replace(/\s+/g, '');
      var fpPin = (payload.pin || '').trim();
      if (!fpPhone || fpPhone.length < 10) {
        errors.phone = 'validation_wallet_phone';
      }
      if (!fpPin || fpPin.length < 4) {
        errors.pin = 'validation_wallet_pin';
      }
    } else if (method === 'fib') {
      var fibAcc = (payload.account || '').replace(/\s+/g, '');
      var fibCode = (payload.otp || '').trim();
      if (!fibAcc || fibAcc.length < 8) {
        errors.account = 'validation_fib_account';
      }
      if (!fibCode || fibCode.length < 4) {
        errors.otp = 'validation_fib_otp';
      }
    } else if (method === 'card') {
      var holder = (payload.cardHolder || '').trim();
      var num = (payload.cardNumber || '').replace(/\D/g, '');
      var exp = (payload.expiry || '').trim();
      var cvv = (payload.cvv || '').trim();
      if (!holder || holder.length < 2) {
        errors.cardHolder = 'validation_card_holder';
      }
      if (num.length < 12 || num.length > 19) {
        errors.cardNumber = 'validation_card_number';
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp)) {
        errors.expiry = 'validation_card_expiry';
      }
      if (!/^\d{3,4}$/.test(cvv)) {
        errors.cvv = 'validation_card_cvv';
      }
    } else {
      errors.method = 'validation_required_field';
    }
    return {
      valid: Object.keys(errors).length === 0,
      errors: errors
    };
  }

  function filterCustomers(customers, query, statusFilter) {
    var q = (query || '').trim().toLowerCase();
    return customers.filter(function (c) {
      if (statusFilter && statusFilter !== 'all' && c.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (c.id || '').toLowerCase().indexOf(q) !== -1 ||
        (c.name || '').toLowerCase().indexOf(q) !== -1 ||
        (c.neighborhood || '').toLowerCase().indexOf(q) !== -1 ||
        (c.phone || '').toLowerCase().indexOf(q) !== -1
      );
    });
  }

  function filterBills(bills, customers, query, periodFilter, statusFilter) {
    var q = (query || '').trim().toLowerCase();
    var customerMap = {};
    customers.forEach(function (c) {
      customerMap[c.id] = c;
    });

    return bills.filter(function (b) {
      if (periodFilter && periodFilter !== 'all' && b.period !== periodFilter) {
        return false;
      }
      if (statusFilter && statusFilter !== 'all' && b.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      var cust = customerMap[b.customerId] || {};
      return (
        (b.id || '').toLowerCase().indexOf(q) !== -1 ||
        (b.customerId || '').toLowerCase().indexOf(q) !== -1 ||
        (cust.name || '').toLowerCase().indexOf(q) !== -1 ||
        (b.period || '').toLowerCase().indexOf(q) !== -1
      );
    });
  }

  function generateBillsCsv(state) {
    var custMap = {};
    (state.customers || []).forEach(function (c) {
      custMap[c.id] = c;
    });
    var rate = toNumber(state.exchangeRate, DEFAULT_EXCHANGE_RATE);
    var header = [
      'Bill ID',
      'Customer ID',
      'Customer Name',
      'Period',
      'Pricing Model',
      'Amperes',
      'Unit Qty',
      'Unit Rate IQD',
      'Total Due IQD',
      'Total Due USD',
      'Amount Paid IQD',
      'Balance Due IQD',
      'Status',
      'Issue Date',
      'Due Date',
      'Payment Method',
      'Transaction ID'
    ];
    var rows = (state.bills || []).map(function (b) {
      var totals = calculateBillTotals(b);
      var cust = custMap[b.customerId] || {};
      return [
        b.id,
        b.customerId,
        '"' + String(cust.name || '').replace(/"/g, '""') + '"',
        b.period,
        totals.pricingModel,
        totals.amperes,
        totals.unitQuantity,
        totals.pricePerAmpere,
        totals.totalDue,
        convertIQDToUSD(totals.totalDue, rate).toFixed(2),
        totals.amountPaid,
        totals.balanceDue,
        b.status,
        b.issueDate,
        b.dueDate,
        b.paymentMethod || '',
        b.transactionId || ''
      ].join(',');
    });
    return [header.join(',')].concat(rows).join('\n');
  }

  function createInitialState() {
    return {
      version: 2,
      role: 'login', // 'login' | 'customer' | 'operator'
      activeCustomerId: 'CUS-101',
      currentBillingPeriod: '2026-12',
      referenceDate: '2026-12-14',
      exchangeRate: DEFAULT_EXCHANGE_RATE,
      preferences: {
        lang: 'en',
        theme: 'light',
        uiMode: 'advanced' // 'simple' | 'advanced'
      },
      timer: {
        running: false,
        elapsedSeconds: 9300 // 02:35 display
      },
      generator: {
        name: 'Mwalida Al-Noor · Sector B (Demo)',
        location: 'Shoresh & Ankawa Feeder, Erbil',
        capacityKva: 450,
        maxAmperes: 650,
        currentLoadAmperes: 412,
        status: 'running',
        reason: 'Normal scheduled evening supply',
        lastUpdatedAt: '2026-12-14T16:30:00',
        activePeriodLabel: '15:00 – 23:30'
      },
      pricingHistory: [
        {
          id: 'PRC-2026-12',
          pricingModel: 'monthly',
          pricePerAmpere: 10000,
          effectiveDate: '2026-12-01',
          note: 'Winter fuel subsidy adjustment (Monthly Fixed Rate)'
        },
        {
          id: 'PRC-2026-11',
          pricingModel: 'monthly',
          pricePerAmpere: 10500,
          effectiveDate: '2026-11-01',
          note: 'Autumn standard diesel rate'
        },
        {
          id: 'PRC-2026-10',
          pricingModel: 'monthly',
          pricePerAmpere: 11000,
          effectiveDate: '2026-10-01',
          note: 'Peak late-summer demand tariff'
        }
      ],
      customers: [
        {
          id: 'CUS-101',
          name: 'Kawa Barzani',
          neighborhood: 'Shoresh St, Block 4',
          phone: '+964 750 000 0101',
          amperes: 10,
          status: 'active',
          joinedDate: '2024-03-15'
        },
        {
          id: 'CUS-102',
          name: 'Vian Soran',
          neighborhood: 'Ankawa South, Lane 12',
          phone: '+964 750 000 0102',
          amperes: 15,
          status: 'active',
          joinedDate: '2024-05-02'
        },
        {
          id: 'CUS-103',
          name: 'Hemin Jalal',
          neighborhood: 'Empire Ave, Gate 2',
          phone: '+964 750 000 0103',
          amperes: 8,
          status: 'active',
          joinedDate: '2024-06-18'
        },
        {
          id: 'CUS-104',
          name: 'Sazan Ahmed',
          neighborhood: 'Naz City, Row 7',
          phone: '+964 750 000 0104',
          amperes: 20,
          status: 'active',
          joinedDate: '2024-08-10'
        },
        {
          id: 'CUS-105',
          name: 'Roshna Othman',
          neighborhood: 'Shoresh St, Block 9',
          phone: '+964 750 000 0105',
          amperes: 6,
          status: 'active',
          joinedDate: '2025-01-20'
        },
        {
          id: 'CUS-106',
          name: 'Diyar Rasul',
          neighborhood: 'Gulan Parkside, Apt 3B',
          phone: '+964 750 000 0106',
          amperes: 12,
          status: 'suspended',
          joinedDate: '2024-11-05'
        }
      ],
      bills: [
        {
          id: 'INV-202612-101',
          customerId: 'CUS-101',
          period: '2026-12',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 10,
          pricePerAmpere: 10000,
          additionalCharges: 0,
          additionalNote: '',
          discount: 0,
          discountNote: '',
          amountPaid: 0,
          issueDate: '2026-12-02',
          dueDate: '2026-12-20',
          status: 'unpaid',
          paidDate: null,
          paymentMethod: null,
          transactionId: null
        },
        {
          id: 'INV-202611-101',
          customerId: 'CUS-101',
          period: '2026-11',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 10,
          pricePerAmpere: 10500,
          additionalCharges: 0,
          additionalNote: '',
          discount: 0,
          discountNote: '',
          amountPaid: 105000,
          issueDate: '2026-11-02',
          dueDate: '2026-11-15',
          status: 'paid',
          paidDate: '2026-11-10',
          paymentMethod: 'fastpay',
          transactionId: 'TXN-FP-904112'
        },
        {
          id: 'INV-202610-101',
          customerId: 'CUS-101',
          period: '2026-10',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 10,
          pricePerAmpere: 11000,
          additionalCharges: 0,
          additionalNote: '',
          discount: 5000,
          discountNote: 'Scheduled maintenance credit',
          amountPaid: 105000,
          issueDate: '2026-10-02',
          dueDate: '2026-10-15',
          status: 'paid',
          paidDate: '2026-10-12',
          paymentMethod: 'cash',
          transactionId: 'TXN-CSH-881203'
        },
        {
          id: 'INV-202611-102',
          customerId: 'CUS-102',
          period: '2026-11',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 15,
          pricePerAmpere: 10500,
          additionalCharges: 5000,
          additionalNote: 'Breaker fuse replacement',
          discount: 0,
          discountNote: '',
          amountPaid: 0,
          issueDate: '2026-11-02',
          dueDate: '2026-11-15',
          status: 'overdue',
          paidDate: null,
          paymentMethod: null,
          transactionId: null
        },
        {
          id: 'INV-202612-103',
          customerId: 'CUS-103',
          period: '2026-12',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 8,
          pricePerAmpere: 10000,
          additionalCharges: 0,
          additionalNote: '',
          discount: 0,
          discountNote: '',
          amountPaid: 80000,
          issueDate: '2026-12-02',
          dueDate: '2026-12-20',
          status: 'paid',
          paidDate: '2026-12-06',
          paymentMethod: 'fib',
          transactionId: 'TXN-FIB-331940'
        },
        {
          id: 'INV-202612-104',
          customerId: 'CUS-104',
          period: '2026-12',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 20,
          pricePerAmpere: 10000,
          additionalCharges: 0,
          additionalNote: '',
          discount: 0,
          discountNote: '',
          amountPaid: 100000,
          issueDate: '2026-12-02',
          dueDate: '2026-12-20',
          status: 'unpaid',
          paidDate: null,
          paymentMethod: null,
          transactionId: null
        },
        {
          id: 'INV-202611-105',
          customerId: 'CUS-105',
          period: '2026-11',
          pricingModel: 'monthly',
          unitQuantity: 1,
          amperes: 6,
          pricePerAmpere: 10500,
          additionalCharges: 0,
          additionalNote: '',
          discount: 0,
          discountNote: '',
          amountPaid: 0,
          issueDate: '2026-11-02',
          dueDate: '2026-11-15',
          status: 'overdue',
          paidDate: null,
          paymentMethod: null,
          transactionId: null
        }
      ],
      schedule: [
        { id: 'SCH-1', day: 'saturday', startTime: '07:00', endTime: '12:00', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-2', day: 'saturday', startTime: '15:00', endTime: '23:30', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-3', day: 'sunday', startTime: '07:00', endTime: '12:00', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-4', day: 'sunday', startTime: '15:00', endTime: '23:30', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-5', day: 'monday', startTime: '07:00', endTime: '12:00', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-6', day: 'monday', startTime: '15:00', endTime: '23:30', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-7', day: 'tuesday', startTime: '07:00', endTime: '11:30', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-8', day: 'tuesday', startTime: '15:00', endTime: '23:00', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-9', day: 'wednesday', startTime: '07:00', endTime: '12:00', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-10', day: 'wednesday', startTime: '15:00', endTime: '23:30', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-11', day: 'thursday', startTime: '07:00', endTime: '12:00', type: 'supply', note: 'Morning cycle' },
        { id: 'SCH-12', day: 'thursday', startTime: '15:00', endTime: '23:30', type: 'supply', note: 'Evening peak supply' },
        { id: 'SCH-13', day: 'friday', startTime: '08:00', endTime: '13:00', type: 'supply', note: 'Friday morning cycle' },
        { id: 'SCH-14', day: 'friday', startTime: '13:00', endTime: '15:00', type: 'outage', note: 'Planned oil & filter maintenance' },
        { id: 'SCH-15', day: 'friday', startTime: '15:00', endTime: '24:00', type: 'supply', note: 'Friday evening supply' }
      ],
      incidents: [
        {
          id: 'INC-2026-02',
          type: 'overload',
          source: 'manual',
          startedAt: '2026-12-11T19:15:00',
          endedAt: '2026-12-11T19:50:00',
          reason: 'Evening electric heater spike exceeded 650A feeder limit on Shoresh line.',
          resolution: 'Load balanced across Feeder B and main thermal breaker reset.',
          status: 'resolved'
        },
        {
          id: 'INC-2026-01',
          type: 'maintenance',
          source: 'manual',
          startedAt: '2026-12-06T13:05:00',
          endedAt: '2026-12-06T14:25:00',
          reason: 'Scheduled 250-hour diesel filter and coolant inspection.',
          resolution: 'Filters replaced and generator returned to normal duty.',
          status: 'resolved'
        }
      ],
      announcements: [
        {
          id: 'ANN-3',
          category: 'price',
          title: 'December 2026 Ampere Tariff Updated to 10,000 IQD',
          body: 'Effective 2026-12-01, the monthly rate per ampere is 10,000 IQD ($6.67). Previously issued November bills remain at 10,500 IQD/A.',
          publishedAt: '2026-12-01T09:00:00'
        },
        {
          id: 'ANN-2',
          category: 'schedule',
          title: 'Planned Friday Maintenance Window (13:00 – 15:00)',
          body: 'Routine oil and filter service runs every Friday between 13:00 and 15:00. Evening supply resumes promptly at 15:00.',
          publishedAt: '2026-12-10T11:30:00'
        },
        {
          id: 'ANN-1',
          category: 'status',
          title: 'Winter Peak Load Advisory (18:00 – 22:00)',
          body: 'Please avoid running high-wattage resistive heaters simultaneously during evening peak hours to prevent feeder overload trips.',
          publishedAt: '2026-12-12T17:15:00'
        }
      ],
      notifications: [
        {
          id: 'NTF-4',
          category: 'bill',
          title: 'December 2026 Bill Issued (100,000 IQD / $66.67)',
          body: 'Bill INV-202612-101 for 10 A × 10,000 IQD is due on 2026-12-20.',
          createdAt: '2026-12-02T10:00:00',
          read: false
        },
        {
          id: 'NTF-3',
          category: 'price',
          title: 'Tariff Change Effective 2026-12-01',
          body: 'Monthly price per ampere changed from 10,500 IQD to 10,000 IQD.',
          createdAt: '2026-12-01T09:05:00',
          read: false
        },
        {
          id: 'NTF-2',
          category: 'status',
          title: 'Service Restored After Evening Overload',
          body: 'Feeder B overload incident on 2026-12-11 was resolved at 19:50 after 35 minutes.',
          createdAt: '2026-12-11T19:52:00',
          read: true
        },
        {
          id: 'NTF-1',
          category: 'schedule',
          title: 'Planned Friday Maintenance (13:00 – 15:00)',
          body: 'Weekly scheduled maintenance window added for Friday afternoons.',
          createdAt: '2026-12-10T11:35:00',
          read: true
        }
      ]
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    GENERATOR_STATUSES: GENERATOR_STATUSES,
    BILL_STATUSES: BILL_STATUSES,
    PRICING_MODELS: PRICING_MODELS,
    DEFAULT_EXCHANGE_RATE: DEFAULT_EXCHANGE_RATE,
    DAYS_OF_WEEK: DAYS_OF_WEEK,
    convertIQDToUSD: convertIQDToUSD,
    formatIQD: formatIQD,
    formatUSD: formatUSD,
    formatDualCurrency: formatDualCurrency,
    validateCustomerInput: validateCustomerInput,
    validateBillInputs: validateBillInputs,
    calculateBillTotals: calculateBillTotals,
    resolveBillStatus: resolveBillStatus,
    hasDuplicateBill: hasDuplicateBill,
    parseTimeToMinutes: parseTimeToMinutes,
    validateScheduleSlot: validateScheduleSlot,
    calculateSlotHours: calculateSlotHours,
    calculateDayTotalHours: calculateDayTotalHours,
    calculateDayCycleCount: calculateDayCycleCount,
    calculateWeeklyScheduleStats: calculateWeeklyScheduleStats,
    calculateIncidentDurationMinutes: calculateIncidentDurationMinutes,
    getCurrentPriceRecord: getCurrentPriceRecord,
    getCurrentPricePerAmpere: getCurrentPricePerAmpere,
    computeOperatorSummary: computeOperatorSummary,
    validateCredentials: validateCredentials,
    validateOnlinePayment: validateOnlinePayment,
    filterCustomers: filterCustomers,
    filterBills: filterBills,
    generateBillsCsv: generateBillsCsv,
    createInitialState: createInitialState
  };
});
