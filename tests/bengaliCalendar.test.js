import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gregorianToBengali,
  calculateBengaliInterest,
  getNextPaidThroughSerial,
} from '../src/utils/bengaliCalendar.js';

test('Pohela Boishakh maps to 1 Boishakh', () => {
  const bn = gregorianToBengali(new Date(2026, 3, 14)); // April 14, 2026
  assert.equal(bn.year, 1433);
  assert.equal(bn.monthIndex, 0);
  assert.equal(bn.day, 1);
  assert.equal(bn.monthNameEn, 'Boishakh');
});

test('Pledge month charges 1 full month regardless of day', () => {
  const pledgeDate = new Date(2026, 3, 23); // 10 Boishakh 1433
  const evalDate = new Date(2026, 4, 10);   // 27 Boishakh 1433
  const res = calculateBengaliInterest({
    remainingPrincipal: 50000,
    monthlyInterestRate: 2,
    pledgeDate,
    asOfDate: evalDate,
  });
  assert.equal(res.billableMonths, 1);
  assert.equal(res.accruedInterest, 1000);
});

test('Subsequent month 1st-16th grace period and 17th+ rule', () => {
  const pledgeDate = new Date(2026, 3, 23); // 10 Boishakh 1433
  // 5 Jyoishtho 1433 = May 19, 2026 (within grace period 1-16)
  const graceEval = calculateBengaliInterest({
    remainingPrincipal: 50000,
    monthlyInterestRate: 2,
    pledgeDate,
    asOfDate: new Date(2026, 4, 19),
  });
  assert.equal(graceEval.evalBengaliDate.day, 5);
  assert.equal(graceEval.inGracePeriod, true);
  assert.equal(graceEval.billableMonths, 1);
  assert.equal(graceEval.accruedInterest, 1000);

  // 17 Jyoishtho 1433 = May 31, 2026 (17th onward -> +1 month)
  const postGraceEval = calculateBengaliInterest({
    remainingPrincipal: 50000,
    monthlyInterestRate: 2,
    pledgeDate,
    asOfDate: new Date(2026, 4, 31),
  });
  assert.equal(postGraceEval.evalBengaliDate.day, 17);
  assert.equal(postGraceEval.inGracePeriod, false);
  assert.equal(postGraceEval.billableMonths, 2);
  assert.equal(postGraceEval.accruedInterest, 2000);
});

test('Part-payment resets billing cycle onto remaining principal', () => {
  const pledgeDate = new Date(2026, 3, 23); // 10 Boishakh 1433
  // Customer pays 2 months interest + 20,000 principal on 10 Asharh 1433 (June 24, 2026)
  const payDate = new Date(2026, 5, 24); // 10 Asharh 1433 (day=10 <= 16)
  const prePay = calculateBengaliInterest({
    remainingPrincipal: 50000,
    monthlyInterestRate: 2,
    pledgeDate,
    asOfDate: payDate,
  });
  assert.equal(prePay.billableMonths, 2); // Boishakh + Jyoishtho (Asharh in grace)
  assert.equal(prePay.accruedInterest, 2000);

  const nextPaidThrough = getNextPaidThroughSerial(pledgeDate, payDate);
  // Check on 12 Asharh 1433 (June 26, 2026): still 0 months on new principal 30,000
  const postPayGrace = calculateBengaliInterest({
    remainingPrincipal: 30000,
    monthlyInterestRate: 2,
    pledgeDate,
    paidThroughMonthSerial: nextPaidThrough,
    asOfDate: new Date(2026, 5, 26),
  });
  assert.equal(postPayGrace.billableMonths, 0);
  assert.equal(postPayGrace.accruedInterest, 0);

  // Check on 17 Asharh 1433 (July 1, 2026): 1 month on remaining 30,000 = 600
  const postPayAfter17 = calculateBengaliInterest({
    remainingPrincipal: 30000,
    monthlyInterestRate: 2,
    pledgeDate,
    paidThroughMonthSerial: nextPaidThrough,
    asOfDate: new Date(2026, 6, 1),
  });
  assert.equal(postPayAfter17.billableMonths, 1);
  assert.equal(postPayAfter17.accruedInterest, 600);
});
