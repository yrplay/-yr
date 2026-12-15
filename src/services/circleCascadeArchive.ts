import {
  AtqiniAssignment,
  AttendanceRecord,
  Challenge,
  Circle,
  DailyRecord,
  MonthlyExam,
  MonthlyPlan,
  Student,
  isAtqiniAssignmentArchived
} from '../types';
import { getHijriParts, tryResolveHijriToGregorian } from '../utils/hijriDate';
import {
  CANONICAL_HIJRI_MONTHS,
  HIJRI_MONTH_VARIANTS,
  formatHijriDateRangeLabel,
  toWesternDigits
} from './subscriptionMath';

export interface CascadeArchiveCircleOptions {
  hijriMonthName: string;
  hijriYear: string;
  cycleLabel?: string;
  startDateHijri?: string;
  endDateHijri?: string;
  targetPlanId?: string;
  cascadeAll?: boolean;
  batchArchive?: {
    createBatchRecord?: boolean;
    batchName?: string;
    startDateHijri?: string;
    endDateHijri?: string;
    cycleLabel?: string;
    themeIcon?: string;
    accentColor?: string;
  };
}

export interface CircleCascadePreviewResult {
  monthIndex: number;
  canonicalMonthName: string;
  yearNum: number;
  cycleLabel: string;
  studentsToArchive: Student[];
  plansToArchive: MonthlyPlan[];
  examsToArchive: MonthlyExam[];
  atqiniToArchive: AtqiniAssignment[];
  challengesToArchive: Challenge[];
  dailyRecordsToLock: DailyRecord[];
  attendanceRecordsToLock: AttendanceRecord[];
}

export const resolveHijriMonthIndex = (monthName?: string): number => {
  if (!monthName) return 0;
  const cleaned = toWesternDigits(monthName).trim().replace(/\s+/g, ' ');
  for (const entry of HIJRI_MONTH_VARIANTS) {
    if (entry.patterns.some(p => cleaned.includes(p))) {
      return entry.index;
    }
  }
  return 0;
};

export const resolveCanonicalHijriMonthName = (monthName?: string, fallbackMonthIndex?: number): string => {
  const idx = resolveHijriMonthIndex(monthName) || fallbackMonthIndex || getHijriParts().month;
  return CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, idx - 1))];
};

export const doesTextMatchHijriMonth = (
  text: string | undefined,
  targetMonthIndex: number,
  targetYear?: number
): boolean => {
  if (!text || !targetMonthIndex) return false;
  const cleaned = toWesternDigits(text).trim().replace(/\s+/g, ' ');
  if (!cleaned) return false;

  const matchedMonths = HIJRI_MONTH_VARIANTS
    .filter(entry => entry.patterns.some(p => cleaned.includes(p)))
    .map(entry => entry.index);

  if (!matchedMonths.includes(targetMonthIndex)) {
    return false;
  }

  // If the text explicitly specifies a Hijri year (e.g. 1447 / 1448), ensure it matches targetYear
  if (targetYear) {
    const yearMatch = cleaned.match(/\b(1[345]\d{2})\b/) || cleaned.match(/(1[345]\d{2})/);
    if (yearMatch) {
      const foundYear = Number(yearMatch[1]);
      if (foundYear && foundYear !== targetYear) {
        return false;
      }
    }
  }

  return true;
};

export const doesDateMatchHijriMonth = (
  dateStr: string | undefined,
  targetMonthIndex: number,
  targetYear?: number
): boolean => {
  if (!dateStr || !dateStr.trim() || !targetMonthIndex) return false;
  const normalized = toWesternDigits(dateStr).trim();

  // Direct Hijri YYYY-MM-DD strings (years 1300..1599)
  const hijriDirect = normalized.match(/^(1[345]\d{2})-(\d{1,2})-(\d{1,2})/);
  if (hijriDirect) {
    const y = Number(hijriDirect[1]);
    const m = Number(hijriDirect[2]);
    return m === targetMonthIndex && (!targetYear || y === targetYear);
  }

  // Standard Gregorian ISO date -> convert via Umm al-Qura
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(normalized)) {
    const parts = getHijriParts(normalized);
    return parts.month === targetMonthIndex && (!targetYear || parts.year === targetYear);
  }

  // Fallback Arabic text check
  return doesTextMatchHijriMonth(normalized, targetMonthIndex, targetYear);
};

const parseSimpleHijriTextToIso = (raw?: string, fallbackYear = 1448): string | undefined => {
  if (!raw || !raw.trim()) return undefined;
  const cleaned = toWesternDigits(raw).trim().replace(/\s+/g, ' ');
  const ymd = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (y >= 1356 && y <= 1500) {
      const r = tryResolveHijriToGregorian({ year: y, month: m, day: d }, { allowClampDay30: true });
      return r.ok && r.iso ? r.iso : undefined;
    }
    if (y >= 1900 && y <= 2200) {
      return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
    }
  }
  const monthIdx = resolveHijriMonthIndex(cleaned);
  if (!monthIdx) return undefined;
  const dayMatch = cleaned.match(/(?:^|\s)(\d{1,2})(?=\s|$)/);
  const day = dayMatch ? Math.min(30, Math.max(1, Number(dayMatch[1]))) : 1;
  const yearMatch = cleaned.match(/\b(1[345]\d{2})\b/) || cleaned.match(/(1[345]\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : fallbackYear;
  const res = tryResolveHijriToGregorian({ year, month: monthIdx, day }, { allowClampDay30: true });
  return res.ok && res.iso ? res.iso : undefined;
};

export const computeCircleCascadeTargets = (
  circle: Circle,
  options: {
    hijriMonthName: string;
    hijriYear: string;
    targetPlanId?: string;
    cycleLabel?: string;
    startDateHijri?: string;
    endDateHijri?: string;
    isMishkatCircle?: boolean;
    isSaqaaCircle?: boolean;
  },
  collections: {
    students: Student[];
    monthlyPlans: MonthlyPlan[];
    monthlyExams: MonthlyExam[];
    atqiniAssignments: AtqiniAssignment[];
    challenges: Challenge[];
    dailyRecords: DailyRecord[];
    attendanceRecords: AttendanceRecord[];
  }
): CircleCascadePreviewResult => {
  const monthIndex = resolveHijriMonthIndex(options.hijriMonthName) || getHijriParts().month;
  const canonicalMonthName = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, monthIndex - 1))];
  const yearNum =
    Number(toWesternDigits(options.hijriYear || '').replace(/[^\d]/g, '')) ||
    getHijriParts().year;
  const rangeCycleLabel = formatHijriDateRangeLabel(options.startDateHijri, options.endDateHijri);
  const cycleLabel = (options.cycleLabel || rangeCycleLabel || `${canonicalMonthName} ${yearNum}هـ`).trim();

  const startIso = parseSimpleHijriTextToIso(options.startDateHijri, yearNum);
  const endIso = parseSimpleHijriTextToIso(options.endDateHijri, yearNum);
  const hasStrictRange = Boolean(startIso && endIso && endIso >= startIso);

  const matchesDateOrRange = (dateStr?: string): boolean => {
    if (!dateStr || !dateStr.trim()) return false;
    if (hasStrictRange && startIso && endIso) {
      const iso = parseSimpleHijriTextToIso(dateStr, yearNum);
      if (iso) {
        return iso >= startIso && iso <= endIso;
      }
    }
    return doesDateMatchHijriMonth(dateStr, monthIndex, yearNum);
  };

  const allCircleStudents = collections.students.filter(s => s.circleId === circle.id);
  const allCircleStudentIds = new Set(allCircleStudents.map(s => s.id));
  const studentsToArchive = allCircleStudents.filter(
    s => s.status !== 'archived' && !s.archived
  );

  const plansToArchive = collections.monthlyPlans.filter(p => {
    if (p.status === 'archived' || Boolean(p.isArchived)) return false;
    const combinedPlanText = `${p.title || ''} ${p.hijriMonth || ''}`.trim();
    if (options.isMishkatCircle) {
      if (
        combinedPlanText.includes('سقاء') ||
        combinedPlanText.includes('إتقان') ||
        combinedPlanText.includes('اتقان')
      ) {
        return false;
      }
    } else if (options.isSaqaaCircle) {
      if (
        combinedPlanText.includes('مشكاة') ||
        combinedPlanText.includes('إتقان') ||
        combinedPlanText.includes('اتقان')
      ) {
        return false;
      }
    }
    if (options.targetPlanId && p.id === options.targetPlanId) return true;
    if (p.trackId && p.trackId !== circle.trackId) return false;
    if (p.circleId && p.circleId !== circle.id) return false;
    return (
      doesTextMatchHijriMonth(p.hijriMonth, monthIndex, yearNum) ||
      doesTextMatchHijriMonth(p.title, monthIndex, yearNum) ||
      matchesDateOrRange(p.startDateHijri) ||
      matchesDateOrRange(p.endDateHijri)
    );
  });
  const matchedPlanIds = new Set(plansToArchive.map(p => p.id));

  const examsToArchive = collections.monthlyExams.filter(ex => {
    if (ex.isArchived) return false;
    if (ex.trackId && ex.trackId !== circle.trackId) return false;
    if (ex.circleId && ex.circleId !== circle.id) return false;
    if (ex.monthlyPlanId && matchedPlanIds.has(ex.monthlyPlanId)) return true;
    return (
      doesTextMatchHijriMonth(ex.examDateHijri, monthIndex, yearNum) ||
      doesTextMatchHijriMonth(ex.title, monthIndex, yearNum) ||
      matchesDateOrRange(ex.examDateGregorian)
    );
  });

  const atqiniToArchive = collections.atqiniAssignments.filter(a => {
    if (isAtqiniAssignmentArchived(a)) return false;
    if (a.trackId && a.trackId !== circle.trackId) return false;
    if (a.circleId && a.circleId !== circle.id) return false;
    return (
      matchesDateOrRange(a.publishedDate) ||
      matchesDateOrRange(a.dueDate) ||
      doesTextMatchHijriMonth(a.title, monthIndex, yearNum) ||
      doesTextMatchHijriMonth(a.tajweedRule, monthIndex, yearNum)
    );
  });

  const challengesToArchive = collections.challenges.filter(ch => {
    if (ch.isArchived || ch.status === 'archived') return false;
    if (ch.trackId && ch.trackId !== circle.trackId) return false;
    if (ch.circleId && ch.circleId !== circle.id) return false;
    return (
      matchesDateOrRange(ch.startDate) ||
      matchesDateOrRange(ch.endDate) ||
      doesTextMatchHijriMonth(ch.title, monthIndex, yearNum) ||
      doesTextMatchHijriMonth(ch.dueDateDescription, monthIndex, yearNum)
    );
  });

  const dailyRecordsToLock = collections.dailyRecords.filter(r => {
    if (r.isArchived && r.isLocked) return false;
    if (r.circleId !== circle.id && !allCircleStudentIds.has(r.studentId)) return false;
    return matchesDateOrRange(r.date);
  });

  const attendanceRecordsToLock = collections.attendanceRecords.filter(a => {
    if (a.isArchived && a.isLocked) return false;
    if (a.circleId !== circle.id && !allCircleStudentIds.has(a.studentId)) return false;
    return matchesDateOrRange(a.date);
  });

  return {
    monthIndex,
    canonicalMonthName,
    yearNum,
    cycleLabel,
    studentsToArchive,
    plansToArchive,
    examsToArchive,
    atqiniToArchive,
    challengesToArchive,
    dailyRecordsToLock,
    attendanceRecordsToLock
  };
};
