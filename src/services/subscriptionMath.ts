import { isSaqaaTrack, type StudentSubscription, type Track, type TrackAutoPricingConfig } from '../types';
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
    let hasUnpaidCycle = false;
    let hasPartialCycle = false;
    let hasOverdueCycle = false;

    studentSubscriptions.forEach(sub => {
      const isExempt = sub.status === 'exempt' || sub.paymentMethod === 'exempt';
      if (isExempt) return;

      hasNonExemptCycle = true;
      const required = sub.requiredAmount ?? studentDefaultFee;
      const paid = sub.paidAmount ?? 0;
      const isPaid = sub.status === 'paid' || (paid >= required && required > 0);
      const remaining = isPaid ? 0 : Math.max(0, required - paid);

      totalExpected += required;
      totalCollected += paid;
      totalRemaining += remaining;

      if (!isPaid) hasUnpaidCycle = true;
      if (sub.status === 'overdue') hasOverdueCycle = true;
      if (sub.status === 'partial' || (paid > 0 && paid < required)) {
        hasPartialCycle = true;
      }
    });

    if (!hasNonExemptCycle) {
      exemptCount++;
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
