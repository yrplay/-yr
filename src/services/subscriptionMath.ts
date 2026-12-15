import {
  isSaqaaTrack,
  type MishkatCycleConfig,
  type StudentSubscription,
  type Track,
  type TrackAutoPricingConfig
} from '../types';
import { getHijriParts } from '../utils/hijriDate';

export const CANONICAL_HIJRI_MONTHS = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة'
] as const;

export const DEFAULT_TRACK_AUTO_PRICING: TrackAutoPricingConfig = {
  enabled: false,
  earlyRegistration: { startDay: 1, endDay: 9, price: 50 },
  generalRegistration: { startDay: 10, endDay: 13, price: 60 },
  customCycleSpan: ''
};

export interface ResolvedTrackFeeInfo {
  amount: number;
  tier: 'early' | 'general' | 'standard';
  label: string;
  statusBadge: string;
  hijriDay: number;
  isAutoPricingActive: boolean;
  customCycleSpan?: string;
}

export const toWesternDigits = (value: string): string =>
  value.replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 0x0660));

export const toArabicDigits = (value: number | string): string =>
  String(value).replace(/\d/g, d => String.fromCharCode(0x0660 + Number(d)));

export interface CohortCycleSpanParams {
  cohortName?: string;
  startDay: number;
  startMonth: number;
  startYear?: number;
  endDay: number;
  endMonth: number;
  endYear?: number;
}

export const formatCohortCycleSpan = ({
  cohortName,
  startDay,
  startMonth,
  startYear = 1448,
  endDay,
  endMonth,
  endYear
}: CohortCycleSpanParams): string => {
  const sDay = clampHijriDay(startDay || 1);
  const eDay = clampHijriDay(endDay || 15);
  const sMonthName = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, (startMonth || 1) - 1))];
  const eMonthName = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, (endMonth || 1) - 1))];
  const resolvedEndYear = endYear || startYear || 1448;
  const cleanedName = (cohortName || 'الدفعة الأولى').trim();
  return `${cleanedName}: من ${toArabicDigits(sDay)} ${sMonthName} إلى ${toArabicDigits(eDay)} ${eMonthName} ${toArabicDigits(resolvedEndYear)} هـ`;
};

const clampHijriDay = (day: number): number => Math.min(30, Math.max(1, Math.round(day) || 1));

export const DEFAULT_MISHKAT_CYCLE_CONFIG: MishkatCycleConfig = {
  cycleLabel: 'من ١٥ رجب إلى ١٥ شعبان ١٤٤٨هـ',
  activeBatchName: 'دفعة مشكاة الغيم الحالية',
  startDay: 15,
  startMonth: 7,
  startYear: 1448,
  endDay: 15,
  endMonth: 8,
  endYear: 1448,
  earlyPrice: 40,
  earlyStartDay: 1,
  earlyStartMonth: 7,
  earlyEndDay: 14,
  earlyEndMonth: 7,
  generalPrice: 50,
  generalStartDay: 15,
  generalStartMonth: 7,
  generalEndDay: 15,
  generalEndMonth: 8
};

export const formatMishkatCycleLabel = (cfg?: Partial<MishkatCycleConfig> | null): string => {
  if (!cfg) return DEFAULT_MISHKAT_CYCLE_CONFIG.cycleLabel;
  if (cfg.cycleLabel && cfg.cycleLabel.trim()) return cfg.cycleLabel.trim();
  const sDay = clampHijriDay(cfg.startDay ?? 15);
  const eDay = clampHijriDay(cfg.endDay ?? 15);
  const sMonth = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, (cfg.startMonth ?? 7) - 1))];
  const eMonth = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, (cfg.endMonth ?? 8) - 1))];
  const year = cfg.endYear || cfg.startYear || 1448;
  return `من ${toArabicDigits(sDay)} ${sMonth} إلى ${toArabicDigits(eDay)} ${eMonth} ${toArabicDigits(year)}هـ`;
};

export const formatHijriDateRangeLabel = (
  startDateHijri?: string | null,
  endDateHijri?: string | null
): string => {
  const s = (startDateHijri || '').trim();
  const e = (endDateHijri || '').trim();
  if (s && e) {
    const cleanS = s.replace(/\s*هـ\s*$/, '').trim();
    const yearMatch = toWesternDigits(e).match(/\b(1[345]\d{2})\b/);
    const startYearMatch = toWesternDigits(s).match(/\b(1[345]\d{2})\b/);
    const finalStart =
      yearMatch && startYearMatch && yearMatch[1] === startYearMatch[1]
        ? cleanS.replace(new RegExp(`\\s*${startYearMatch[1]}\\s*$`), '').trim()
        : cleanS;
    return `${finalStart} إلى ${e}`;
  }
  return s || e || '';
};

const extractHijriMonthAndDay = (input?: number | string | Date | null): { month: number; day: number; year: number } => {
  if (typeof input === 'number' && Number.isFinite(input)) {
    const today = getHijriParts();
    return { month: today.month, day: clampHijriDay(input), year: today.year };
  }
  if (typeof input === 'string') {
    const trimmed = toWesternDigits(input).trim();
    const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (year >= 1300 && year <= 1599) {
        return {
          year,
          month: Math.min(12, Math.max(1, month || 1)),
          day: clampHijriDay(day)
        };
      }
    }
    if (trimmed) {
      const parsed = getHijriParts(trimmed);
      return { year: parsed.year, month: parsed.month, day: clampHijriDay(parsed.day) };
    }
  }
  if (input instanceof Date) {
    const parsed = getHijriParts(input);
    return { year: parsed.year, month: parsed.month, day: clampHijriDay(parsed.day) };
  }
  const today = getHijriParts();
  return { year: today.year, month: today.month, day: clampHijriDay(today.day) };
};

const isMonthDayInRange = (
  month: number,
  day: number,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number
): boolean => {
  const val = month * 100 + clampHijriDay(day);
  const start = Math.min(12, Math.max(1, startMonth || 1)) * 100 + clampHijriDay(startDay || 1);
  const end = Math.min(12, Math.max(1, endMonth || 1)) * 100 + clampHijriDay(endDay || 1);
  if (start <= end) {
    return val >= start && val <= end;
  }
  // Wrap across Hijri year boundary (e.g. Dhu al-Hijjah -> Muharram)
  return val >= start || val <= end;
};

export const resolveMishkatCycleFee = (
  hijriDayOrDate?: number | string | Date | null,
  cycleConfig?: Partial<MishkatCycleConfig> | null,
  fallbackDefaultFee = 50
): ResolvedTrackFeeInfo => {
  const cfg = { ...DEFAULT_MISHKAT_CYCLE_CONFIG, ...(cycleConfig || {}) };
  const { month, day } = extractHijriMonthAndDay(hijriDayOrDate);
  const earlyPrice = Math.max(0, Number(cfg.earlyPrice ?? 40));
  const generalPrice = Math.max(0, Number(cfg.generalPrice ?? fallbackDefaultFee ?? 50));
  const customCycleSpan = formatMishkatCycleLabel(cfg);

  if (
    isMonthDayInRange(
      month,
      day,
      cfg.earlyStartMonth,
      cfg.earlyStartDay,
      cfg.earlyEndMonth,
      cfg.earlyEndDay
    )
  ) {
    return {
      amount: earlyPrice,
      tier: 'early',
      label: 'التسجيل المبكر',
      statusBadge: `التسجيل المبكر (${earlyPrice} ﷼)`,
      hijriDay: day,
      isAutoPricingActive: true,
      customCycleSpan
    };
  }

  if (
    isMonthDayInRange(
      month,
      day,
      cfg.generalStartMonth,
      cfg.generalStartDay,
      cfg.generalEndMonth,
      cfg.generalEndDay
    )
  ) {
    return {
      amount: generalPrice,
      tier: 'general',
      label: 'التسجيل العام',
      statusBadge: `التسجيل العام (${generalPrice} ﷼)`,
      hijriDay: day,
      isAutoPricingActive: true,
      customCycleSpan
    };
  }

  return {
    amount: generalPrice,
    tier: 'general',
    label: 'التسجيل العام',
    statusBadge: `التسجيل العام (${generalPrice} ﷼)`,
    hijriDay: day,
    isAutoPricingActive: true,
    customCycleSpan
  };
};

export const extractHijriDayFromInput = (input?: number | string | Date | null): number => {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return clampHijriDay(input);
  }
  if (typeof input === 'string') {
    const trimmed = toWesternDigits(input).trim();
    const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) {
      const year = Number(match[1]);
      const day = Number(match[3]);
      if (year >= 1300 && year <= 1599) {
        return clampHijriDay(day);
      }
    }
    if (trimmed) {
      return clampHijriDay(getHijriParts(trimmed).day);
    }
  }
  if (input instanceof Date) {
    return clampHijriDay(getHijriParts(input).day);
  }
  return clampHijriDay(getHijriParts().day);
};

const isDayInHijriRange = (day: number, rawStart: number, rawEnd: number): boolean => {
  const start = clampHijriDay(rawStart);
  const end = clampHijriDay(rawEnd);
  if (start <= end) {
    return day >= start && day <= end;
  }
  return day >= start || day <= end;
};

export const resolveTrackSubscriptionFee = (
  track: Pick<Track, 'name' | 'isCohortMode' | 'subscriptionFee'> | null | undefined,
  hijriDayOrDate?: number | string | Date | null,
  fallbackDefaultFee = 150
): ResolvedTrackFeeInfo => {
  const hijriDay = extractHijriDayFromInput(hijriDayOrDate);
  const subFee = track?.subscriptionFee;
  const baseAmount = Number(subFee?.amount ?? fallbackDefaultFee ?? 150);
  const cohortActive = isSaqaaTrack(track);
  const auto = subFee?.autoPricing;
  const customCycleSpan = cohortActive
    ? (subFee?.customCycleSpan || auto?.customCycleSpan || '').trim() || undefined
    : undefined;

  if (cohortActive && auto?.enabled) {
    const early = auto.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration;
    const general = auto.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration;
    const earlyPrice = Math.max(0, Number(early.price ?? 50));
    const generalPrice = Math.max(0, Number(general.price ?? 60));

    if (isDayInHijriRange(hijriDay, early.startDay ?? 1, early.endDay ?? 9)) {
      return {
        amount: earlyPrice,
        tier: 'early',
        label: 'تسجيل مبكر',
        statusBadge: `السعر النشط حالياً: تسجيل مبكر (${earlyPrice} ﷼)`,
        hijriDay,
        isAutoPricingActive: true,
        customCycleSpan
      };
    }

    if (isDayInHijriRange(hijriDay, general.startDay ?? 10, general.endDay ?? 13)) {
      return {
        amount: generalPrice,
        tier: 'general',
        label: 'تسجيل عام',
        statusBadge: `السعر النشط حالياً: تسجيل عام (${generalPrice} ﷼)`,
        hijriDay,
        isAutoPricingActive: true,
        customCycleSpan
      };
    }

    return {
      amount: baseAmount,
      tier: 'standard',
      label: 'السعر الأساسي',
      statusBadge: `السعر النشط حالياً: السعر الأساسي (${baseAmount} ﷼)`,
      hijriDay,
      isAutoPricingActive: true,
      customCycleSpan
    };
  }

  return {
    amount: baseAmount,
    tier: 'standard',
    label: 'السعر الأساسي',
    statusBadge: `السعر النشط حالياً: ${baseAmount} ﷼`,
    hijriDay,
    isAutoPricingActive: false,
    customCycleSpan
  };
};

export const HIJRI_MONTH_VARIANTS: Array<{ index: number; canonical: string; patterns: string[] }> = [
  { index: 1, canonical: 'محرم', patterns: ['المحرم', 'محرم'] },
  { index: 2, canonical: 'صفر', patterns: ['صفر'] },
  { index: 3, canonical: 'ربيع الأول', patterns: ['ربيع الأول', 'ربيع الاول'] },
  { index: 4, canonical: 'ربيع الآخر', patterns: ['ربيع الآخر', 'ربيع الاخر', 'ربيع الثاني', 'ربيع الثانى'] },
  { index: 5, canonical: 'جمادى الأولى', patterns: ['جمادى الأولى', 'جمادى الاولى', 'جماد الأولى', 'جماد الاولى', 'جماد الأول'] },
  {
    index: 6,
    canonical: 'جمادى الآخرة',
    patterns: ['جمادى الآخرة', 'جمادى الاخرة', 'جمادى الآخر', 'جمادى الاخر', 'جمادى الثانية', 'جمادى الثانيه', 'جماد الآخرة', 'جماد الآخر']
  },
  { index: 7, canonical: 'رجب', patterns: ['رجب'] },
  { index: 8, canonical: 'شعبان', patterns: ['شعبان'] },
  { index: 9, canonical: 'رمضان', patterns: ['رمضان'] },
  { index: 10, canonical: 'شوال', patterns: ['شوال'] },
  { index: 11, canonical: 'ذو القعدة', patterns: ['ذو القعدة', 'ذي القعدة', 'ذى القعدة', 'ذو القعده'] },
  { index: 12, canonical: 'ذو الحجة', patterns: ['ذو الحجة', 'ذي الحجة', 'ذى الحجة', 'ذو الحجه'] }
];

export interface ParsedHijriCycle {
  canonicalLabel: string;
  monthName: string;
  monthIndex: number;
  hijriYear: number;
  hasExplicitYear: boolean;
}

export const isExplicitCustomCycleSpan = (rawCycle: string | undefined | null): boolean => {
  if (!rawCycle || typeof rawCycle !== 'string') return false;
  const cleaned = rawCycle.trim();
  return (
    /^من\s+.+\s+إلى\s+/.test(cleaned) ||
    /(?:^من\s+|[\d٠-٩]+\s+).+\s+إلى\s+/.test(cleaned) ||
    cleaned.includes('منتصف الشهر') ||
    cleaned.startsWith('الدفعة ') ||
    /من\s+.+\s+إلى\s+/.test(cleaned)
  );
};

export const parseHijriCycle = (
  rawCycle: string | undefined | null,
  fallbackHijriYear = 1448
): ParsedHijriCycle | null => {
  if (!rawCycle || typeof rawCycle !== 'string') return null;
  const cleaned = toWesternDigits(rawCycle).trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (isExplicitCustomCycleSpan(cleaned)) return null;

  const matchedMonths: Array<{ index: number; canonical: string }> = [];
  for (const entry of HIJRI_MONTH_VARIANTS) {
    if (entry.patterns.some(p => cleaned.includes(p))) {
      matchedMonths.push({ index: entry.index, canonical: entry.canonical });
    }
  }

  // Reject compound multi-month legacy strings (e.g. "ربيع الآخر - جمادى الأولى 1446") or non-month strings
  if (matchedMonths.length !== 1) {
    return null;
  }

  const yearMatch = cleaned.match(/\b(14\d{2})\b/) || cleaned.match(/(14\d{2})/);
  const hasExplicitYear = Boolean(yearMatch);
  const hijriYear = yearMatch ? Number(yearMatch[1]) : fallbackHijriYear;
  const month = matchedMonths[0];
  const canonicalLabel = `${month.canonical} ${hijriYear}هـ`;

  return {
    canonicalLabel,
    monthName: month.canonical,
    monthIndex: month.index,
    hijriYear,
    hasExplicitYear
  };
};

export const normalizeHijriCycleLabel = (
  rawCycle: string | undefined | null,
  fallbackHijriYear = 1448
): string => {
  const parsed = parseHijriCycle(rawCycle, fallbackHijriYear);
  if (parsed) return parsed.canonicalLabel;
  return (rawCycle || '').trim();
};

const hasActiveSubscriptionData = (sub: StudentSubscription): boolean =>
  Boolean(
    (sub.paidAmount ?? 0) > 0 ||
      sub.status === 'paid' ||
      sub.status === 'partial' ||
      sub.status === 'exempt' ||
      sub.status === 'overdue' ||
      sub.status === 'withdrawn_unpaid' ||
      sub.status === 'cancelled_before_start' ||
      sub.receiptNumber?.trim() ||
      sub.notes?.trim()
  );

export const deduplicateSubscriptionsByCycle = (
  subscriptions: StudentSubscription[],
  currentCycle: string,
  cycleFilter: string,
  fallbackHijriYear = 1448,
  knownCustomCycles?: Iterable<string>
) => {
  if (!subscriptions || subscriptions.length === 0) return [];

  const customCycleSet = new Set<string>();
  if (knownCustomCycles) {
    for (const c of knownCustomCycles) {
      const trimmed = (c || '').trim();
      if (trimmed) customCycleSet.add(trimmed);
    }
  }

  const normalizedCurrentCycle = customCycleSet.has((currentCycle || '').trim())
    ? (currentCycle || '').trim()
    : normalizeHijriCycleLabel(currentCycle, fallbackHijriYear);
  const normalizedFilter =
    cycleFilter === 'all'
      ? 'all'
      : customCycleSet.has((cycleFilter || '').trim())
      ? (cycleFilter || '').trim()
      : normalizeHijriCycleLabel(cycleFilter, fallbackHijriYear);

  // The "all" view must retain the latest record for every canonical cycle, not only
  // the latest record across the student's entire subscription history.
  const byCycle = new Map<string, StudentSubscription>();
  subscriptions.forEach(subscription => {
    const rawCycle = (subscription.cycleMonth || '').trim();
    const isKnownCustom = Boolean(rawCycle && (customCycleSet.has(rawCycle) || isExplicitCustomCycleSpan(rawCycle)));
    const parsed = isKnownCustom ? null : parseHijriCycle(rawCycle, fallbackHijriYear);

    // Keep valid custom cycle identifiers (e.g. "من ١٥ رجب إلى ١٥ شعبان").
    // Only discard legacy strings that combine multiple Hijri months and cannot
    // be assigned unambiguously to one collection cycle.
    const matchedMonthCount = HIJRI_MONTH_VARIANTS.filter(entry =>
      entry.patterns.some(pattern => rawCycle.includes(pattern))
    ).length;
    if (rawCycle && !parsed && !isKnownCustom && matchedMonthCount > 1) return;

    const cycle = parsed ? parsed.canonicalLabel : (rawCycle || normalizedCurrentCycle);
    if (normalizedFilter !== 'all' && cycle !== normalizedFilter) return;

    const subscriptionTime = Date.parse(subscription.updatedAt || '') || 0;
    const existing = byCycle.get(cycle);
    if (!existing) {
      byCycle.set(cycle, subscription);
      return;
    }

    const subActive = hasActiveSubscriptionData(subscription);
    const existingActive = hasActiveSubscriptionData(existing);
    if (subActive && !existingActive) {
      byCycle.set(cycle, subscription);
      return;
    }
    if (!subActive && existingActive) {
      return;
    }

    const existingTime = Date.parse(existing.updatedAt || '') || 0;
    if (subscriptionTime >= existingTime) {
      byCycle.set(cycle, subscription);
    }
  });

  return [...byCycle.values()];
};

export const calculateSubscriptionStats = <TStudent extends { id: string }>(
  students: TStudent[],
  subscriptions: StudentSubscription[],
  currentCycle: string,
  cycleFilter: string,
  defaultFee: number,
  options?: {
    getStudentDefaultFee?: (student: TStudent) => number;
    knownCustomCycles?: Iterable<string>;
    fallbackHijriYear?: number;
  }
) => {
  let totalExpected = 0;
  let totalCollected = 0;
  let totalRemaining = 0;
  let paidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let exemptCount = 0;

  students.forEach(student => {
    const studentSubscriptions = deduplicateSubscriptionsByCycle(
      subscriptions.filter(subscription => subscription.studentId === student.id),
      currentCycle,
      cycleFilter,
      options?.fallbackHijriYear ?? 1448,
      options?.knownCustomCycles
    );

    const studentDefaultFee = options?.getStudentDefaultFee
      ? options.getStudentDefaultFee(student)
      : defaultFee;

    if (studentSubscriptions.length === 0) {
      totalExpected += studentDefaultFee;
      totalRemaining += studentDefaultFee;
      pendingCount++;
      return;
    }

    let hasNonExemptCycle = false;
    let hasBillableCycle = false;
    let hasUnpaidCycle = false;
    let hasPartialCycle = false;
    let hasOverdueCycle = false;
    let hasExemptCycle = false;

    studentSubscriptions.forEach(sub => {
      if (sub.status === 'cancelled_before_start') {
        return;
      }

      const isExempt = sub.status === 'exempt' || sub.paymentMethod === 'exempt';
      if (isExempt) {
        hasExemptCycle = true;
        return;
      }

      hasNonExemptCycle = true;
      hasBillableCycle = true;
      const required = sub.requiredAmount ?? studentDefaultFee;
      const paid = sub.paidAmount ?? 0;
      const isWithdrawnUnpaid = sub.status === 'withdrawn_unpaid';
      const isPaid = !isWithdrawnUnpaid && (sub.status === 'paid' || (paid >= required && required > 0));
      const remaining = isPaid ? 0 : Math.max(0, required - paid);

      totalExpected += required;
      totalCollected += paid;
      totalRemaining += remaining;

      if (!isPaid) hasUnpaidCycle = true;
      if (sub.status === 'overdue' || isWithdrawnUnpaid) hasOverdueCycle = true;
      if (!isWithdrawnUnpaid && (sub.status === 'partial' || (paid > 0 && paid < required))) {
        hasPartialCycle = true;
      }
    });

    if (!hasNonExemptCycle && !hasBillableCycle) {
      if (hasExemptCycle) exemptCount++;
      return;
    }

    if (hasUnpaidCycle) pendingCount++;
    else paidCount++;
    if (hasPartialCycle) partialCount++;
    if (hasOverdueCycle) overdueCount++;
  });

  const collectionRate = totalExpected > 0
    ? Math.min(100, Math.round((totalCollected / totalExpected) * 100))
    : 0;

  return {
    totalExpected,
    totalCollected,
    totalRemaining,
    collectionRate,
    paidCount,
    partialCount,
    pendingCount,
    overdueCount,
    exemptCount
  };
};
