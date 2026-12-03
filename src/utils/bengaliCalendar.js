/**
 * Bengali Panjika (Bangabda) Calendar Mapper & Interest Engine
 * -------------------------------------------------------------------------
 * Maps Gregorian dates to Bengali Panjika dates and computes exact
 * monthly interest under traditional Bengali pawn-broking rules:
 *  1. Pledge month (1st to last day of Bengali month) = 1 full month interest.
 *  2. Subsequent months: 1st to 16th = Grace period (0 additional month).
 *  3. Subsequent months: 17th onward = +1 full month interest.
 *  4. Part-payment / principal reduction resets the billing checkpoint so
 *     future interest accrues solely on the remaining principal balance.
 */

export const BENGALI_MONTHS = [
  { index: 0, en: 'Boishakh', bn: 'বৈশাখ', days: 31 },
  { index: 1, en: 'Jyoishtho', bn: 'জ্যৈষ্ঠ', days: 31 },
  { index: 2, en: 'Asharh', bn: 'আষাঢ়', days: 31 },
  { index: 3, en: 'Shrabon', bn: 'শ্রাবণ', days: 31 },
  { index: 4, en: 'Bhadro', bn: 'ভাদ্র', days: 31 },
  { index: 5, en: 'Ashwin', bn: 'আশ্বিন', days: 30 },
  { index: 6, en: 'Kartik', bn: 'কার্তিক', days: 30 },
  { index: 7, en: 'Ogrohayon', bn: 'অগ্রহায়ণ', days: 30 },
  { index: 8, en: 'Poush', bn: 'পৌষ', days: 30 },
  { index: 9, en: 'Magh', bn: 'মাঘ', days: 30 },
  { index: 10, en: 'Falgun', bn: 'ফাল্গুন', days: 30 }, // 31 in Gregorian leap year
  { index: 11, en: 'Choitro', bn: 'চৈত্র', days: 30 },
];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(value) {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

function isGregorianLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Converts a JS Date (or ISO string) into a Bengali Panjika date object.
 * Uses UTC date components of the local/given date normalized to midnight.
 */
export function gregorianToBengali(inputDate = new Date()) {
  const d = new Date(inputDate);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date passed to gregorianToBengali: ${inputDate}`);
  }

  const gYear = d.getFullYear();
  const gMonth = d.getMonth(); // 0..11
  const gDay = d.getDate();

  // Pohela Boishakh is April 14
  const pohelaThisYear = new Date(gYear, 3, 14); // April 14
  const currentMidnight = new Date(gYear, gMonth, gDay);

  let bnYear;
  let startOfBnYear;
  let leapYearForFalgun;

  if (currentMidnight >= pohelaThisYear) {
    bnYear = gYear - 593;
    startOfBnYear = pohelaThisYear;
    leapYearForFalgun = isGregorianLeapYear(gYear + 1);
  } else {
    bnYear = gYear - 594;
    startOfBnYear = new Date(gYear - 1, 3, 14);
    leapYearForFalgun = isGregorianLeapYear(gYear);
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  let remainingDays = Math.round((currentMidnight - startOfBnYear) / msPerDay);

  let monthIndex = 0;
  for (let i = 0; i < BENGALI_MONTHS.length; i++) {
    let monthDays = BENGALI_MONTHS[i].days;
    if (i === 10 && leapYearForFalgun) {
      monthDays = 31; // Falgun has 31 days in leap year
    }
    if (remainingDays < monthDays) {
      monthIndex = i;
      break;
    }
    remainingDays -= monthDays;
  }

  const bnDay = remainingDays + 1;
  const monthMeta = BENGALI_MONTHS[monthIndex];
  const monthSerial = bnYear * 12 + monthIndex;

  return {
    year: bnYear,
    monthIndex,
    day: bnDay,
    monthSerial,
    monthNameEn: monthMeta.en,
    monthNameBn: monthMeta.bn,
    formattedEn: `${bnDay} ${monthMeta.en} ${bnYear}`,
    formattedBn: `${toBengaliDigits(bnDay)} ${monthMeta.bn} ${toBengaliDigits(bnYear)}`,
  };
}

/**
 * Calculates accrued interest under Bengali Panjika rules.
 *
 * @param {Object} params
 * @param {number} params.remainingPrincipal - Current unpaid principal (INR)
 * @param {number} params.monthlyInterestRate - Monthly interest rate in % (e.g. 2.5 means 2.5% per month)
 * @param {Date|string} params.pledgeDate - Original pledge date
 * @param {number|null} params.paidThroughMonthSerial - Bengali month serial already settled (null if never settled)
 * @param {Date|string} [params.asOfDate] - Evaluation date (defaults to now)
 * @returns {Object} Detailed breakdown of billable months, grace status, and interest amount
 */
export function calculateBengaliInterest({
  remainingPrincipal,
  monthlyInterestRate,
  pledgeDate,
  paidThroughMonthSerial = null,
  asOfDate = new Date(),
}) {
  const principal = Math.max(0, Number(remainingPrincipal) || 0);
  const rate = Math.max(0, Number(monthlyInterestRate) || 0);

  const pledgeBn = gregorianToBengali(pledgeDate);
  const evalBn = gregorianToBengali(asOfDate);

  const effectivePaidThrough =
    paidThroughMonthSerial !== null && paidThroughMonthSerial !== undefined
      ? Number(paidThroughMonthSerial)
      : pledgeBn.monthSerial - 1;

  let billableMonths = 0;
  let inGracePeriod = false;

  if (evalBn.monthSerial > effectivePaidThrough) {
    // Full elapsed months strictly before the current evaluation Bengali month
    const fullPriorMonths = Math.max(0, evalBn.monthSerial - 1 - effectivePaidThrough);

    // Current evaluation Bengali month:
    // - If it's the initial pledge month (never settled), 1st-to-last-day always counts as 1 month.
    // - Otherwise (subsequent month), 1st-16th is grace period (0), 17th+ adds 1 month.
    const isInitialPledgeMonth =
      evalBn.monthSerial === pledgeBn.monthSerial && effectivePaidThrough < pledgeBn.monthSerial;

    let currentMonthCharge = 0;
    if (isInitialPledgeMonth) {
      currentMonthCharge = 1;
    } else if (evalBn.day >= 17) {
      currentMonthCharge = 1;
    } else {
      inGracePeriod = true;
    }

    billableMonths = fullPriorMonths + currentMonthCharge;
  }

  const monthlyInterestAmount = (principal * rate) / 100;
  const accruedInterest = Math.round(billableMonths * monthlyInterestAmount * 100) / 100;

  return {
    pledgeBengaliDate: pledgeBn,
    evalBengaliDate: evalBn,
    paidThroughMonthSerial: effectivePaidThrough,
    billableMonths,
    inGracePeriod,
    graceRuleApplied: inGracePeriod
      ? `Grace period active (1st–16th of ${evalBn.monthNameEn}): current month not charged`
      : evalBn.day >= 17
        ? `17th+ rule active (${evalBn.day} ${evalBn.monthNameEn}): current month charged`
        : 'Initial pledge month charged in full',
    monthlyInterestAmount: Math.round(monthlyInterestAmount * 100) / 100,
    accruedInterest,
    totalPayable: Math.round((principal + accruedInterest) * 100) / 100,
  };
}

/**
 * Computes the new `paidThroughMonthSerial` after a customer settles accrued interest
 * at a given payment date.
 */
export function getNextPaidThroughSerial(pledgeDate, paymentDate = new Date()) {
  const pledgeBn = gregorianToBengali(pledgeDate);
  const payBn = gregorianToBengali(paymentDate);

  if (payBn.monthSerial === pledgeBn.monthSerial || payBn.day >= 17) {
    return payBn.monthSerial;
  }
  // Paid during 1st-16th grace period of a subsequent month:
  // that month was not charged yet, so it remains unpaid if they cross the 17th.
  return payBn.monthSerial - 1;
}
