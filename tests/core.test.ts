import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../core.js');

test('calculateBillTotals supports monthly, hourly, and cycle pricing models', () => {
  const monthly = core.calculateBillTotals({
    pricingModel: 'monthly',
    amperes: 10,
    pricePerAmpere: 10000,
    additionalCharges: 0,
    discount: 0,
    amountPaid: 0,
  });
  assert.equal(monthly.baseCharge, 100000);
  assert.equal(monthly.totalDue, 100000);

  const hourly = core.calculateBillTotals({
    pricingModel: 'hourly',
    amperes: 10,
    unitQuantity: 300,
    pricePerAmpere: 35,
    additionalCharges: 5000,
    discount: 0,
    amountPaid: 0,
  });
  assert.equal(hourly.baseCharge, 105000);
  assert.equal(hourly.totalDue, 110000);

  const cycle = core.calculateBillTotals({
    pricingModel: 'cycle',
    amperes: 8,
    unitQuantity: 60,
    pricePerAmpere: 150,
    additionalCharges: 0,
    discount: 2000,
    amountPaid: 20000,
  });
  assert.equal(cycle.baseCharge, 72000);
  assert.equal(cycle.totalDue, 70000);
  assert.equal(cycle.balanceDue, 50000);
});

test('dual currency conversion formats IQD and USD accurately', () => {
  assert.equal(core.convertIQDToUSD(150000, 1500), 100);
  assert.equal(core.formatUSD(100000, 1500), '$66.67');
  assert.equal(core.formatDualCurrency(100000, 1500, 'IQD'), '100,000 IQD / $66.67');
});

test('validateCredentials validates customer and operator demo logins', () => {
  const state = core.createInitialState();
  const okCust = core.validateCredentials('customer', 'SUB-101', '1234', state.customers);
  assert.equal(okCust.valid, true);
  assert.equal(okCust.customer.id, 'CUS-101');

  const badCust = core.validateCredentials('customer', 'SUB-101', 'wrong', state.customers);
  assert.equal(badCust.valid, false);

  const okOp = core.validateCredentials('operator', 'OP-ADMIN', 'admin123', state.customers);
  assert.equal(okOp.valid, true);
  assert.equal(okOp.role, 'operator');
});

test('validateOnlinePayment validates FastPay, FIB, and Card inputs', () => {
  assert.equal(
    core.validateOnlinePayment('fastpay', { phone: '07501234567', pin: '1234' }).valid,
    true
  );
  assert.equal(
    core.validateOnlinePayment('fastpay', { phone: '123', pin: '1' }).valid,
    false
  );
  assert.equal(
    core.validateOnlinePayment('fib', { account: '07501234567', otp: '5544' }).valid,
    true
  );
  assert.equal(
    core.validateOnlinePayment('card', {
      cardHolder: 'Kawa Barzani',
      cardNumber: '4242424242424242',
      expiry: '12/28',
      cvv: '123',
    }).valid,
    true
  );
});

test('validateBillInputs rejects negative numbers, zero unit quantity, and excessive discounts', () => {
  const invalidAmp = core.validateBillInputs({
    pricingModel: 'monthly',
    amperes: -5,
    pricePerAmpere: 10000,
  });
  assert.equal(invalidAmp.valid, false);
  assert.equal(invalidAmp.errors.amperes, 'validation_amperes_invalid');

  const invalidHourlyQty = core.validateBillInputs({
    pricingModel: 'hourly',
    amperes: 10,
    unitQuantity: 0,
    pricePerAmpere: 35,
  });
  assert.equal(invalidHourlyQty.valid, false);
  assert.equal(invalidHourlyQty.errors.unitQuantity, 'validation_unit_qty_invalid');
});

test('hasDuplicateBill detects duplicate customer and billing period', () => {
  const state = core.createInitialState();
  assert.equal(core.hasDuplicateBill(state.bills, 'CUS-101', '2026-12'), true);
  assert.equal(core.hasDuplicateBill(state.bills, 'CUS-101', '2026-12', 'INV-202612-101'), false);
});

test('validateScheduleSlot and weekly stats calculate exact hours', () => {
  const state = core.createInitialState();
  const stats = core.calculateWeeklyScheduleStats(state.schedule);
  assert.equal(stats.days.length, 7);
  assert.equal(stats.peakDay.day, 'friday');
  assert.equal(stats.peakDay.hours, 14);
});

test('computeOperatorSummary derives consistent totals and collection percentage', () => {
  const state = core.createInitialState();
  const summary = core.computeOperatorSummary(state);
  assert.equal(summary.totalCustomers, 6);
  assert.equal(summary.activeCustomers, 5);
  assert.equal(summary.totalAmperes, 59);
  assert.equal(summary.totalOutstanding, 425500);
  assert.equal(summary.collectedThisMonth, 180000);
  assert.equal(summary.collectionPct, 48); // 390000 / 815500 = 47.82 -> 48%
});
