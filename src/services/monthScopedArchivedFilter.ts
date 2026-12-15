import {
  AtqiniAssignment,
  AttendanceRecord,
  Challenge,
  Circle,
  DailyRecord,
  MonthlyExam,
  MonthlyPlan,
  Student,
  StudentAtqiniSubmission,
  StudentChallengeSubmission,
  StudentExamResult,
  StudentMonthlyPlan,
  StudentSubscription,
  Track,
  isSaqaaTrack
} from '../types';
import {
  getHijriParts,
  tryResolveHijriToGregorian
} from '../utils/hijriDate';
import {
  doesDateMatchHijriMonth,
  doesTextMatchHijriMonth,
  resolveHijriMonthIndex
} from './circleCascadeArchive';
import {
  CANONICAL_HIJRI_MONTHS,
  HIJRI_MONTH_VARIANTS,
  formatCohortCycleSpan,
  isExplicitCustomCycleSpan,
  normalizeHijriCycleLabel,
  parseHijriCycle,
  toWesternDigits
} from './subscriptionMath';

export interface MonthOrCycleScope {
  monthIndex?: number;
  hijriYear?: number;
  monthKey?: string;
  cycleLabel?: string;
  cohortId?: string;
  startIso?: string;
  endIso?: string;
  monthlyPlanId?: string;
  atqiniAssignmentId?: string;
  extraMonths?: Array<{ monthIndex: number; hijriYear?: number }>;
}

export interface StudentArchiveScopeCollections {
  circles: Circle[];
  tracks: Track[];
  monthlyPlans: MonthlyPlan[];
  studentPlans: StudentMonthlyPlan[];
  studentSubscriptions: StudentSubscription[];
  attendanceRecords: AttendanceRecord[];
  dailyRecords: DailyRecord[];
  studentAtqiniSubmissions: StudentAtqiniSubmission[];
  studentChallengeSubmissions: StudentChallengeSubmission[];
  studentExamResults: StudentExamResult[];
  monthlyExams: MonthlyExam[];
  challenges: Challenge[];
  atqiniAssignments?: AtqiniAssignment[];
}

const normalizeDateIso = (raw?: string): string => {
  if (!raw) return '';
  const trimmed = toWesternDigits(String(raw)).trim();
  if (!trimmed) return '';
  const ymd = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!ymd) return '';
  return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
};

const toGregorianIsoIfValid = (raw?: string): string | null => {
  const ymd = normalizeDateIso(raw);
  if (!ymd) return null;
  const [yStr, mStr, dStr] = ymd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y >= 1356 && y <= 1500) {
    const res = tryResolveHijriToGregorian({ year: y, month: m, day: d }, { allowClampDay30: true });
    return res.ok ? res.iso : null;
  }
  if (y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
    return ymd;
  }
  return null;
};

const extractArabicDayMonthFromText = (
  text: string,
  fallbackYear: number
): { year: number; month: number; day: number } | null => {
  const cleaned = toWesternDigits(text).trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const monthIdx = resolveHijriMonthIndex(cleaned);
  if (!monthIdx) return null;
  const dayMatch = cleaned.match(/(?:^|\s)(\d{1,2})(?=\s|$)/);
  const day = dayMatch ? Math.min(30, Math.max(1, Number(dayMatch[1]))) : 1;
  const yearMatch = cleaned.match(/\b(1[345]\d{2})\b/) || cleaned.match(/(1[345]\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : fallbackYear;
  return { year, month: monthIdx, day };
};

export const parseCustomSpanDateRange = (
  cycleLabel: string | undefined,
  fallbackYear = 1448
): { startIso: string; endIso: string } | null => {
  if (!cycleLabel) return null;
  const cleaned = toWesternDigits(cycleLabel)
    .trim()
    .replace(/^[^:]+:\s*/, '')
    .replace(/\s+/g, ' ');
  const spanMatch = cleaned.match(/(?:من\s+)?(.+?)\s+إلى\s+(.+?)(?:\s*هـ)?$/);
  if (!spanMatch) return null;

  const yearMatch = cleaned.match(/\b(1[345]\d{2})\b/) || cleaned.match(/(1[345]\d{2})/);
  const resolvedYear = yearMatch ? Number(yearMatch[1]) : fallbackYear;

  const startParts = extractArabicDayMonthFromText(spanMatch[1], resolvedYear);
  const endParts = extractArabicDayMonthFromText(spanMatch[2], startParts?.year || resolvedYear);
  if (!startParts || !endParts) return null;

  const startYear =
    !spanMatch[1].match(/1[345]\d{2}/) && endParts.month < startParts.month
      ? endParts.year - 1
      : startParts.year;

  const startRes = tryResolveHijriToGregorian(
    { year: startYear, month: startParts.month, day: startParts.day },
    { allowClampDay30: true }
  );
  const endRes = tryResolveHijriToGregorian(
    { year: endParts.year, month: endParts.month, day: endParts.day },
    { allowClampDay30: true }
  );
  if (!startRes.ok || !endRes.ok || !startRes.iso || !endRes.iso) return null;
  return { startIso: startRes.iso, endIso: endRes.iso };
};

export const resolveHijriTextToGregorianIso = (
  rawDate: string | undefined,
  fallbackYear = 1448
): string | undefined => {
  if (!rawDate || !rawDate.trim()) return undefined;
  const direct = toGregorianIsoIfValid(rawDate);
  if (direct) return direct;
  const parts = extractArabicDayMonthFromText(rawDate, fallbackYear);
  if (!parts) return undefined;
  const res = tryResolveHijriToGregorian(parts, { allowClampDay30: true });
  return res.ok && res.iso ? res.iso : undefined;
};

export const buildScopeFromDateRange = (
  startDateHijri?: string,
  endDateHijri?: string,
  cycleLabel?: string,
  tracks: Track[] = [],
  fallbackYear = 1448
): MonthOrCycleScope | null => {
  const startIso = resolveHijriTextToGregorianIso(startDateHijri, fallbackYear);
  const endIso = resolveHijriTextToGregorianIso(endDateHijri, fallbackYear);
  if (startIso && endIso && endIso >= startIso) {
    const startParts = getHijriParts(startIso);
    return {
      cycleLabel: (cycleLabel || '').trim() || undefined,
      monthIndex: startParts.month,
      hijriYear: startParts.year,
      startIso,
      endIso
    };
  }
  return buildScopeFromCycleFilter(cycleLabel, tracks, fallbackYear);
};

export const buildScopeFromHijriDate = (isoDate?: string): MonthOrCycleScope => {
  const parts = getHijriParts(isoDate);
  const canonicalMonth = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, parts.month - 1))];
  return {
    monthIndex: parts.month,
    hijriYear: parts.year,
    monthKey: parts.monthKey,
    cycleLabel: `${canonicalMonth} ${parts.year}هـ`
  };
};

export const buildScopeFromCycleFilter = (
  cycleFilter: string | undefined | null,
  tracks: Track[] = [],
  fallbackHijriYear = 1448
): MonthOrCycleScope | null => {
  const trimmed = (cycleFilter || '').trim();
  if (!trimmed || trimmed === 'all') return null;

  for (const t of tracks) {
    const cohorts = t.cohortSettings?.cohorts || [];
    for (const ch of cohorts) {
      const chSpan = (
        ch.customCycleSpan ||
        formatCohortCycleSpan({
          cohortName: ch.name,
          startDay: ch.startDay,
          startMonth: ch.startMonth,
          startYear: ch.startYear || fallbackHijriYear,
          endDay: ch.endDay,
          endMonth: ch.endMonth,
          endYear: ch.endYear || ch.startYear || fallbackHijriYear
        })
      ).trim();
      if (chSpan === trimmed || ch.id === trimmed || ch.name.trim() === trimmed) {
        const sYear = ch.startYear || fallbackHijriYear;
        const eYear = ch.endYear || sYear;
        const startRes = tryResolveHijriToGregorian(
          { year: sYear, month: ch.startMonth || 1, day: ch.startDay || 1 },
          { allowClampDay30: true }
        );
        const endRes = tryResolveHijriToGregorian(
          { year: eYear, month: ch.endMonth || ch.startMonth || 1, day: ch.endDay || 29 },
          { allowClampDay30: true }
        );
        return {
          cycleLabel: chSpan,
          cohortId: ch.id,
          monthIndex: ch.startMonth,
          hijriYear: sYear,
          startIso: startRes.iso || undefined,
          endIso: endRes.iso || undefined
        };
      }
    }
  }

  if (isExplicitCustomCycleSpan(trimmed)) {
    const parsedRange = parseCustomSpanDateRange(trimmed, fallbackHijriYear);
    const firstMonthIdx = resolveHijriMonthIndex(trimmed) || undefined;
    const yearMatch = toWesternDigits(trimmed).match(/\b(1[345]\d{2})\b/);
    return {
      cycleLabel: trimmed,
      monthIndex: firstMonthIdx,
      hijriYear: yearMatch ? Number(yearMatch[1]) : fallbackHijriYear,
      startIso: parsedRange?.startIso,
      endIso: parsedRange?.endIso
    };
  }

  const parsed = parseHijriCycle(trimmed, fallbackHijriYear);
  if (parsed) {
    return {
      monthIndex: parsed.monthIndex,
      hijriYear: parsed.hijriYear,
      monthKey: `${parsed.hijriYear}-${String(parsed.monthIndex).padStart(2, '0')}`,
      cycleLabel: parsed.canonicalLabel
    };
  }

  const fallbackMonthIdx = resolveHijriMonthIndex(trimmed);
  const yearMatch = toWesternDigits(trimmed).match(/\b(1[345]\d{2})\b/);
  const resolvedYear = yearMatch ? Number(yearMatch[1]) : fallbackHijriYear;
  if (fallbackMonthIdx > 0) {
    const canonicalMonth = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, fallbackMonthIdx - 1))];
    return {
      monthIndex: fallbackMonthIdx,
      hijriYear: resolvedYear,
      monthKey: `${resolvedYear}-${String(fallbackMonthIdx).padStart(2, '0')}`,
      cycleLabel: `${canonicalMonth} ${resolvedYear}هـ`
    };
  }

  return { cycleLabel: trimmed };
};

export const buildScopeFromMonthlyPlan = (
  plan: MonthlyPlan,
  tracks: Track[] = [],
  fallbackHijriYear = 1448
): MonthOrCycleScope => {
  if (plan.archivedCycleLabel) {
    const base = buildScopeFromCycleFilter(plan.archivedCycleLabel, tracks, fallbackHijriYear);
    if (base) {
      return { ...base, monthlyPlanId: plan.id };
    }
  }

  const yearMatch = toWesternDigits(plan.hijriYear || plan.title || '').match(/\b(1[345]\d{2})\b/);
  const planYear = yearMatch ? Number(yearMatch[1]) : fallbackHijriYear;
  const combinedMonthText = toWesternDigits(`${plan.hijriMonth || ''} ${plan.title || ''}`);
  const matchedMonths = HIJRI_MONTH_VARIANTS.filter(entry =>
    entry.patterns.some(p => combinedMonthText.includes(p))
  ).map(e => e.index);

  const startIso = toGregorianIsoIfValid(plan.startDateHijri) || undefined;
  const endIso = toGregorianIsoIfValid(plan.endDateHijri) || undefined;

  if (matchedMonths.length >= 1) {
    const primaryMonth = matchedMonths[0];
    const canonicalMonth = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, primaryMonth - 1))];
    return {
      monthIndex: primaryMonth,
      hijriYear: planYear,
      monthKey: `${planYear}-${String(primaryMonth).padStart(2, '0')}`,
      cycleLabel: `${canonicalMonth} ${planYear}هـ`,
      monthlyPlanId: plan.id,
      startIso: startIso && endIso && endIso >= startIso ? startIso : undefined,
      endIso: startIso && endIso && endIso >= startIso ? endIso : undefined,
      extraMonths: matchedMonths.slice(1).map(idx => ({ monthIndex: idx, hijriYear: planYear }))
    };
  }

  const fallbackParts = getHijriParts(plan.startDateHijri || plan.createdAt);
  const canonicalFallback = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, fallbackParts.month - 1))];
  return {
    monthIndex: fallbackParts.month,
    hijriYear: fallbackParts.year,
    monthKey: fallbackParts.monthKey,
    cycleLabel: `${canonicalFallback} ${fallbackParts.year}هـ`,
    monthlyPlanId: plan.id,
    startIso: startIso && endIso && endIso >= startIso ? startIso : undefined,
    endIso: startIso && endIso && endIso >= startIso ? endIso : undefined
  };
};

export const buildScopeFromAtqiniAssignment = (
  assignment: AtqiniAssignment,
  tracks: Track[] = [],
  fallbackDate?: string
): MonthOrCycleScope => {
  if (assignment.archivedCycleLabel) {
    const parsed = buildScopeFromCycleFilter(assignment.archivedCycleLabel, tracks, getHijriParts().year);
    if (parsed) {
      return { ...parsed, atqiniAssignmentId: assignment.id };
    }
  }
  const anchor = assignment.dueDate || assignment.publishedDate || fallbackDate;
  return {
    ...buildScopeFromHijriDate(anchor),
    atqiniAssignmentId: assignment.id
  };
};

export const doesDateMatchScope = (dateStr: string | undefined, scope: MonthOrCycleScope): boolean => {
  if (!dateStr || !String(dateStr).trim()) return false;
  const iso = toGregorianIsoIfValid(dateStr);
  if (scope.startIso && scope.endIso && iso) {
    return iso >= scope.startIso && iso <= scope.endIso;
  }

  const normalizedYmd = normalizeDateIso(dateStr) || String(dateStr).trim();
  if (scope.monthIndex && doesDateMatchHijriMonth(normalizedYmd, scope.monthIndex, scope.hijriYear)) {
    return true;
  }
  if (scope.extraMonths && scope.extraMonths.length > 0) {
    for (const extra of scope.extraMonths) {
      if (doesDateMatchHijriMonth(normalizedYmd, extra.monthIndex, extra.hijriYear ?? scope.hijriYear)) {
        return true;
      }
    }
  }
  return false;
};

export const doesCycleLabelMatchScope = (
  rawLabel: string | undefined,
  scope: MonthOrCycleScope,
  fallbackYear = 1448
): boolean => {
  if (!rawLabel || !rawLabel.trim()) return false;
  const trimmed = rawLabel.trim();
  if (scope.cycleLabel && trimmed === scope.cycleLabel.trim()) return true;

  if (scope.cycleLabel && isExplicitCustomCycleSpan(trimmed)) {
    return trimmed === scope.cycleLabel.trim();
  }

  const parsed = parseHijriCycle(trimmed, scope.hijriYear || fallbackYear);
  if (parsed) {
    if (scope.monthIndex && parsed.monthIndex === scope.monthIndex) {
      return !scope.hijriYear || parsed.hijriYear === scope.hijriYear;
    }
    if (scope.extraMonths?.some(em => em.monthIndex === parsed.monthIndex && (!em.hijriYear || parsed.hijriYear === em.hijriYear))) {
      return true;
    }
    return false;
  }

  if (scope.monthIndex && doesTextMatchHijriMonth(trimmed, scope.monthIndex, scope.hijriYear)) {
    // Reject compound multi-month strings when checking a specific single Hijri month
    const matchedCount = HIJRI_MONTH_VARIANTS.filter(e =>
      e.patterns.some(p => toWesternDigits(trimmed).includes(p))
    ).length;
    if (matchedCount === 1) return true;
  }

  return false;
};

const doesLabelConflictWithScope = (
  rawLabel: string | undefined,
  scope: MonthOrCycleScope,
  fallbackYear = 1448
): boolean => {
  if (!rawLabel || !rawLabel.trim()) return false;
  const trimmed = rawLabel.trim();
  // Does it explicitly reference a Hijri month/cycle that does NOT match scope?
  const parsed = parseHijriCycle(trimmed, fallbackYear);
  if (parsed) {
    return !doesCycleLabelMatchScope(trimmed, scope, fallbackYear);
  }
  if (isExplicitCustomCycleSpan(trimmed)) {
    return !doesCycleLabelMatchScope(trimmed, scope, fallbackYear);
  }
  const hasMonthMention = HIJRI_MONTH_VARIANTS.some(e =>
    e.patterns.some(p => toWesternDigits(trimmed).includes(p))
  );
  if (hasMonthMention) {
    return !doesCycleLabelMatchScope(trimmed, scope, fallbackYear);
  }
  return false;
};

export const isArchivedStudentInMonthOrCycle = (
  student: Student,
  scope: MonthOrCycleScope | null | undefined,
  collections: StudentArchiveScopeCollections
): boolean => {
  if (!scope) return true;

  const fallbackYear = scope.hijriYear || getHijriParts().year;
  const circle = collections.circles.find(c => c.id === student.circleId);
  const circleConflict = doesLabelConflictWithScope(circle?.archivedCycleLabel, scope, fallbackYear);
  const reasonConflict = doesLabelConflictWithScope(student.archivedReason, scope, fallbackYear);

  // 1. Payment / subscription record within the selected month/cycle
  const hasSubscriptionInScope = (collections.studentSubscriptions || []).some(sub => {
    if (sub.studentId !== student.id) return false;
    if (sub.cycleMonth && doesCycleLabelMatchScope(sub.cycleMonth, scope, fallbackYear)) {
      return true;
    }
    if (sub.paymentDate && doesDateMatchScope(sub.paymentDate, scope)) {
      return true;
    }
    return false;
  });
  if (hasSubscriptionInScope) return true;

  // 2. Attendance log within the selected month/cycle
  const hasAttendanceInScope = (collections.attendanceRecords || []).some(att => {
    if (att.studentId !== student.id) return false;
    const hasActivity = att.status !== 'unrecorded' || Boolean(att.earlyPrepCardSent) || Boolean(att.achievementCardSent);
    if (!hasActivity) return false;
    if (att.archivedCycleLabel && doesLabelConflictWithScope(att.archivedCycleLabel, scope, fallbackYear)) {
      return false;
    }
    return doesDateMatchScope(att.date, scope);
  });
  if (hasAttendanceInScope) return true;

  // 3. Grading entries (daily recitation, Atqini Tajweed, Thursday challenges, monthly exams) within scope
  const hasDailyRecitationInScope = (collections.dailyRecords || []).some(dr => {
    if (dr.studentId !== student.id) return false;
    const hasActivity =
      dr.status !== 'unrecorded' ||
      (dr.newMemorizationPages || 0) > 0 ||
      (dr.revisionPages || 0) > 0 ||
      (dr.recitationScore || 0) > 0;
    if (!hasActivity) return false;
    if (dr.archivedCycleLabel && doesLabelConflictWithScope(dr.archivedCycleLabel, scope, fallbackYear)) {
      return false;
    }
    return doesDateMatchScope(dr.date, scope);
  });
  if (hasDailyRecitationInScope) return true;

  const hasAtqiniInScope = (collections.studentAtqiniSubmissions || []).some(sub => {
    if (sub.studentId !== student.id) return false;
    const hasActivity =
      sub.status === 'completed' ||
      Boolean(sub.isCompletedCorrectly) ||
      Boolean(sub.extractedExamplesDone) ||
      Boolean(sub.appliedDuringRecitation) ||
      (typeof sub.score === 'number' && sub.score > 0);
    if (!hasActivity) return false;
    if (scope.atqiniAssignmentId && sub.assignmentId === scope.atqiniAssignmentId) {
      return true;
    }
    return doesDateMatchScope(sub.hijriDate || sub.submittedAt, scope);
  });
  if (hasAtqiniInScope) return true;

  const hasChallengeInScope = (collections.studentChallengeSubmissions || []).some(sub => {
    if (sub.studentId !== student.id) return false;
    const ch = (collections.challenges || []).find(c => c.id === sub.challengeId);
    if (ch?.archivedCycleLabel && doesCycleLabelMatchScope(ch.archivedCycleLabel, scope, fallbackYear)) {
      return true;
    }
    return (
      doesDateMatchScope(sub.evaluatedAt, scope) ||
      doesDateMatchScope(ch?.endDate, scope) ||
      doesDateMatchScope(ch?.startDate, scope)
    );
  });
  if (hasChallengeInScope) return true;

  const hasExamInScope = (collections.studentExamResults || []).some(res => {
    if (res.studentId !== student.id) return false;
    const hasEntry =
      res.status === 'examined' ||
      res.status === 'absent_unexcused' ||
      (typeof res.score === 'number' && Number.isFinite(res.score));
    if (!hasEntry) return false;
    const ex = (collections.monthlyExams || []).find(m => m.id === res.examId);
    if (ex) {
      if (ex.archivedCycleLabel) {
        return doesCycleLabelMatchScope(ex.archivedCycleLabel, scope, fallbackYear);
      }
      if (scope.monthlyPlanId && ex.monthlyPlanId === scope.monthlyPlanId) {
        return true;
      }
      if (ex.monthlyPlanId) {
        const linkedPlan = (collections.monthlyPlans || []).find(p => p.id === ex.monthlyPlanId);
        if (linkedPlan && doesPlanMatchScope(linkedPlan, scope, fallbackYear)) {
          return true;
        }
      }
      if (
        doesDateMatchScope(ex.examDateGregorian, scope) ||
        doesDateMatchScope(ex.examDateHijri, scope) ||
        (scope.monthIndex && doesTextMatchHijriMonth(`${ex.title || ''} ${ex.examDateHijri || ''}`, scope.monthIndex, scope.hijriYear))
      ) {
        return true;
      }
    }
    return doesDateMatchScope(res.evaluatedAt, scope);
  });
  if (hasExamInScope) return true;

  // 4. Active enrollment within the selected month/cycle
  if (circle?.archivedCycleLabel && doesCycleLabelMatchScope(circle.archivedCycleLabel, scope, fallbackYear)) {
    return true;
  }

  if (scope.cohortId && circle && !circleConflict && !reasonConflict) {
    if (circle.cohortId === scope.cohortId || (scope.cycleLabel && circle.cohortLabel === scope.cycleLabel)) {
      return true;
    }
  }

  if (!circleConflict && !reasonConflict) {
    const hasPlanEnrollmentInScope = (collections.studentPlans || []).some(sp => {
      if (sp.studentId !== student.id) return false;
      if (scope.monthlyPlanId && sp.monthlyPlanId === scope.monthlyPlanId) return true;
      const plan = (collections.monthlyPlans || []).find(p => p.id === sp.monthlyPlanId);
      if (!plan) return false;
      return doesPlanMatchScope(plan, scope, fallbackYear);
    });
    if (hasPlanEnrollmentInScope) return true;

    if (student.joinDate && doesDateMatchScope(student.joinDate, scope)) {
      return true;
    }
  }

  return false;
};

export const doesPlanMatchScope = (
  plan: MonthlyPlan,
  scope: MonthOrCycleScope,
  fallbackYear = 1448
): boolean => {
  if (scope.monthlyPlanId && plan.id === scope.monthlyPlanId) return true;
  if (plan.archivedCycleLabel) {
    return doesCycleLabelMatchScope(plan.archivedCycleLabel, scope, fallbackYear);
  }
  const yearMatch = toWesternDigits(plan.hijriYear || plan.title || '').match(/\b(1[345]\d{2})\b/);
  const planYear = yearMatch ? Number(yearMatch[1]) : undefined;
  if (scope.hijriYear && planYear && planYear !== scope.hijriYear) {
    return false;
  }
  if (scope.monthIndex) {
    if (
      doesTextMatchHijriMonth(plan.hijriMonth, scope.monthIndex, scope.hijriYear) ||
      doesTextMatchHijriMonth(plan.title, scope.monthIndex, scope.hijriYear) ||
      doesDateMatchHijriMonth(plan.startDateHijri, scope.monthIndex, scope.hijriYear) ||
      doesDateMatchHijriMonth(plan.endDateHijri, scope.monthIndex, scope.hijriYear)
    ) {
      return true;
    }
  }
  return false;
};

export const resolveActiveCycleLabel = (
  tracks: Track[],
  selectedTrackId: string | null | undefined,
  currentHijriMonthSetting?: string
): string => {
  const parts = getHijriParts();
  const activeYear = parts.year >= 1448 ? parts.year : 1448;
  const activeMonth = parts.month >= 1 && parts.month <= 12 ? parts.month : 6;
  const defaultCycle = `${CANONICAL_HIJRI_MONTHS[activeMonth - 1]} ${activeYear}هـ`;

  const selectedTrack =
    selectedTrackId && selectedTrackId !== 'all'
      ? tracks.find(t => t.id === selectedTrackId)
      : null;

  if (selectedTrack && isSaqaaTrack(selectedTrack)) {
    const cohorts = selectedTrack.cohortSettings?.cohorts || [];
    const activeCohort = cohorts.find(c => c.status === 'active') || cohorts[0];
    if (activeCohort) {
      return (
        activeCohort.customCycleSpan ||
        formatCohortCycleSpan({
          cohortName: activeCohort.name,
          startDay: activeCohort.startDay,
          startMonth: activeCohort.startMonth,
          startYear: activeCohort.startYear || activeYear,
          endDay: activeCohort.endDay,
          endMonth: activeCohort.endMonth,
          endYear: activeCohort.endYear || activeCohort.startYear || activeYear
        })
      );
    }
    if (selectedTrack.subscriptionFee?.customCycleSpan?.trim()) {
      return selectedTrack.subscriptionFee.customCycleSpan.trim();
    }
  }

  const rawSetting = (currentHijriMonthSetting || '').trim();
  if (rawSetting) {
    const parsed = parseHijriCycle(rawSetting, activeYear);
    if (parsed && parsed.hijriYear === activeYear) {
      return parsed.canonicalLabel;
    }
  }
  return defaultCycle;
};

export const collectHistoricalHijriCycles = (
  students: Student[],
  collections: StudentArchiveScopeCollections,
  selectedTrackId?: string | null
): string[] => {
  const activeParts = getHijriParts();
  const activeYear = activeParts.year >= 1448 ? activeParts.year : 1448;
  const cycleMap = new Map<string, { sortOrder: number; label: string }>();

  const registerStandardCycle = (monthIdx: number, year: number) => {
    if (monthIdx < 1 || monthIdx > 12 || year < 1440 || year > 1500) return;
    const label = `${CANONICAL_HIJRI_MONTHS[monthIdx - 1]} ${year}هـ`;
    const sortOrder = year * 100 + monthIdx;
    if (!cycleMap.has(label)) {
      cycleMap.set(label, { sortOrder, label });
    }
  };

  const registerFromDate = (dateStr?: string) => {
    if (!dateStr) return;
    const iso = normalizeDateIso(dateStr);
    if (!iso) return;
    const y = Number(iso.slice(0, 4));
    if (y >= 1356 && y <= 1500) {
      registerStandardCycle(Number(iso.slice(5, 7)), y);
    } else if (y >= 2020 && y <= 2100) {
      const p = getHijriParts(iso);
      registerStandardCycle(p.month, p.year);
    }
  };

  const scopedTracks =
    selectedTrackId && selectedTrackId !== 'all'
      ? collections.tracks.filter(t => t.id === selectedTrackId)
      : collections.tracks;

  scopedTracks.forEach(t => {
    if (isSaqaaTrack(t)) {
      (t.cohortSettings?.cohorts || []).forEach((ch, idx) => {
        const span =
          ch.customCycleSpan ||
          formatCohortCycleSpan({
            cohortName: ch.name,
            startDay: ch.startDay,
            startMonth: ch.startMonth,
            startYear: ch.startYear || activeYear,
            endDay: ch.endDay,
            endMonth: ch.endMonth,
            endYear: ch.endYear || ch.startYear || activeYear
          });
        const order = (ch.startYear || activeYear) * 1000 + (ch.startMonth || 1) * 10 + idx;
        if (span && !cycleMap.has(span)) {
          cycleMap.set(span, { sortOrder: order, label: span });
        }
      });
    }
  });

  collections.circles.forEach(c => {
    if (selectedTrackId && selectedTrackId !== 'all' && c.trackId !== selectedTrackId) return;
    if (c.archivedCycleLabel) {
      const parsed = parseHijriCycle(c.archivedCycleLabel, activeYear);
      if (parsed) {
        registerStandardCycle(parsed.monthIndex, parsed.hijriYear);
      } else if (!cycleMap.has(c.archivedCycleLabel)) {
        cycleMap.set(c.archivedCycleLabel, { sortOrder: activeYear * 100, label: c.archivedCycleLabel });
      }
    }
  });

  const scopedStudentIds = new Set(students.map(s => s.id));

  collections.attendanceRecords.forEach(a => {
    if (scopedStudentIds.has(a.studentId) && a.status !== 'unrecorded') {
      registerFromDate(a.date);
    }
  });
  collections.dailyRecords.forEach(d => {
    if (scopedStudentIds.has(d.studentId) && d.status !== 'unrecorded') {
      registerFromDate(d.date);
    }
  });
  collections.studentSubscriptions.forEach(sub => {
    if (!scopedStudentIds.has(sub.studentId)) return;
    if (sub.cycleMonth) {
      const parsed = parseHijriCycle(sub.cycleMonth, activeYear);
      if (parsed) {
        registerStandardCycle(parsed.monthIndex, parsed.hijriYear);
      } else if (isExplicitCustomCycleSpan(sub.cycleMonth) && !cycleMap.has(sub.cycleMonth)) {
        cycleMap.set(sub.cycleMonth, { sortOrder: activeYear * 100, label: sub.cycleMonth });
      }
    }
    if (sub.paymentDate) registerFromDate(sub.paymentDate);
  });

  return Array.from(cycleMap.values())
    .sort((a, b) => b.sortOrder - a.sortOrder)
    .map(entry => entry.label);
};

export const findBestCycleOrPlanScopeForStudent = (
  student: Student,
  collections: StudentArchiveScopeCollections
): { type: 'plan'; id: string } | { type: 'cycle'; label: string } | null => {
  const activeParts = getHijriParts();
  const activeYear = activeParts.year >= 1448 ? activeParts.year : 1448;

  // 1. Check archived/active monthlyPlans where student has a plan or exam
  const studentPlanIds = new Set(
    collections.studentPlans.filter(sp => sp.studentId === student.id).map(sp => sp.monthlyPlanId)
  );
  const matchingPlan = collections.monthlyPlans.find(p => studentPlanIds.has(p.id));
  if (matchingPlan) {
    return { type: 'plan', id: matchingPlan.id };
  }

  // 2. Check circle archivedCycleLabel
  const circle = collections.circles.find(c => c.id === student.circleId);
  if (circle?.archivedCycleLabel) {
    const normalized = normalizeHijriCycleLabel(circle.archivedCycleLabel, activeYear);
    return { type: 'cycle', label: normalized || circle.archivedCycleLabel };
  }

  // 3. Check latest attendance/daily/subscription date
  const dates: string[] = [];
  collections.attendanceRecords.forEach(a => {
    if (a.studentId === student.id && a.status !== 'unrecorded' && a.date) dates.push(a.date);
  });
  collections.dailyRecords.forEach(d => {
    if (d.studentId === student.id && d.status !== 'unrecorded' && d.date) dates.push(d.date);
  });
  if (dates.length > 0) {
    dates.sort().reverse();
    const p = getHijriParts(dates[0]);
    const canonical = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, p.month - 1))];
    return { type: 'cycle', label: `${canonical} ${p.year}هـ` };
  }

  const sub = collections.studentSubscriptions.find(s => s.studentId === student.id && s.cycleMonth);
  if (sub?.cycleMonth) {
    const parsed = parseHijriCycle(sub.cycleMonth, activeYear);
    return { type: 'cycle', label: parsed ? parsed.canonicalLabel : sub.cycleMonth };
  }

  if (student.archivedAt) {
    const p = getHijriParts(student.archivedAt);
    const canonical = CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, p.month - 1))];
    return { type: 'cycle', label: `${canonical} ${p.year}هـ` };
  }

  return null;
};
