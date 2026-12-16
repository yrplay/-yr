import {
  AtqiniAssignment,
  AttendanceRecord,
  Challenge,
  Circle,
  DailyRecord,
  MishkatBatchAtqiniSnapshot,
  MishkatBatchChallengeSnapshot,
  MishkatBatchExamSnapshot,
  MishkatBatchRecord,
  MonthlyExam,
  MonthlyPlan,
  Student,
  StudentAtqiniSubmission,
  StudentChallengeSubmission,
  StudentExamResult,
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

  const isCrossTrackText = (rawText?: string): boolean => {
    const cleaned = (rawText || '').trim();
    if (!cleaned) return false;
    if (options.isMishkatCircle) {
      return cleaned.includes('سقاء') || cleaned.includes('إتقان') || cleaned.includes('اتقان');
    }
    if (options.isSaqaaCircle) {
      return cleaned.includes('مشكاة') || cleaned.includes('إتقان') || cleaned.includes('اتقان');
    }
    return false;
  };

  const examsToArchive = collections.monthlyExams.filter(ex => {
    if (ex.isArchived) return false;
    if (ex.trackId && ex.trackId !== circle.trackId) return false;
    if (ex.circleId && ex.circleId !== circle.id) return false;
    if (isCrossTrackText(ex.title)) return false;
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
    if (isCrossTrackText(`${a.title || ''} ${a.tajweedRule || ''}`)) return false;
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
    if (isCrossTrackText(`${ch.title || ''} ${ch.description || ''}`)) return false;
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

export interface BuildBatchCycleSnapshotsInput {
  trackId: string;
  circleIds: string[];
  studentIds: string[];
  circles: Circle[];
  students: Student[];
  challenges: Challenge[];
  studentChallengeSubmissions: StudentChallengeSubmission[];
  atqiniAssignments: AtqiniAssignment[];
  studentAtqiniSubmissions: StudentAtqiniSubmission[];
  monthlyExams: MonthlyExam[];
  studentExamResults: StudentExamResult[];
  dailyRecords: DailyRecord[];
  attendanceRecords: AttendanceRecord[];
  targetChallengeIds?: string[];
  targetAtqiniIds?: string[];
  targetExamIds?: string[];
  targetDailyRecordIds?: string[];
  targetAttendanceRecordIds?: string[];
}

export interface BuildBatchCycleSnapshotsResult {
  challengeIds: string[];
  atqiniIds: string[];
  examIds: string[];
  challengesSnapshot: MishkatBatchChallengeSnapshot[];
  atqiniSnapshot: MishkatBatchAtqiniSnapshot[];
  examsSnapshot: MishkatBatchExamSnapshot[];
  archivedChallenges: MishkatBatchChallengeSnapshot[];
  archivedTajweed: MishkatBatchAtqiniSnapshot[];
  archivedExams: MishkatBatchExamSnapshot[];
  attendanceStatsSnapshot: {
    totalRecords: number;
    presentCount: number;
    excusedCount: number;
    unexcusedCount: number;
    lateCount: number;
    earlyPrepCount: number;
  };
  recitationStatsSnapshot: {
    totalRecords: number;
    completedCount: number;
    totalNewPages: number;
    totalRevisionPages: number;
    avgScore: number;
  };
}

export const isMishkatCycleItemScoped = (
  item: { trackId?: string; circleId?: string; title?: string },
  trackId: string,
  allowedCircleIds: Set<string>
): boolean => {
  if (item.trackId && item.trackId !== trackId) return false;
  if (item.circleId && allowedCircleIds.size > 0 && !allowedCircleIds.has(item.circleId)) {
    return false;
  }
  const titleText = (item.title || '').trim();
  if (titleText.includes('سقاء') || titleText.includes('إتقان') || titleText.includes('اتقان')) {
    return false;
  }
  return true;
};

export const buildBatchCycleSnapshots = (
  input: BuildBatchCycleSnapshotsInput
): BuildBatchCycleSnapshotsResult => {
  const allowedCircleIds = new Set(input.circleIds);
  const allowedStudentIds = new Set(input.studentIds);
  const circleMap = new Map(input.circles.map(c => [c.id, c]));
  const studentMap = new Map(input.students.map(s => [s.id, s]));

  const resolveStudentIdentity = (studentId: string) => {
    const st = studentMap.get(studentId);
    const c = st?.circleId ? circleMap.get(st.circleId) : undefined;
    return {
      studentName: st?.name || 'طالبة',
      circleName: c?.name || 'مشكاة الغيم'
    };
  };

  const targetChallengeSet = input.targetChallengeIds ? new Set(input.targetChallengeIds) : null;
  const matchedChallenges = input.challenges.filter(ch => {
    if (targetChallengeSet) return targetChallengeSet.has(ch.id);
    return isMishkatCycleItemScoped(ch, input.trackId, allowedCircleIds);
  });

  const challengesSnapshot: MishkatBatchChallengeSnapshot[] = matchedChallenges.map(ch => {
    const subs = input.studentChallengeSubmissions
      .filter(sub => {
        if (sub.challengeId !== ch.id) return false;
        if (allowedStudentIds.size > 0 && !allowedStudentIds.has(sub.studentId)) {
          const st = studentMap.get(sub.studentId);
          if (!st || (allowedCircleIds.size > 0 && !allowedCircleIds.has(st.circleId))) return false;
        }
        return true;
      })
      .map(sub => {
        const idInfo = resolveStudentIdentity(sub.studentId);
        return {
          studentId: sub.studentId,
          studentName: idInfo.studentName,
          circleName: idInfo.circleName,
          status: (sub.status || 'completed') as 'completed' | 'not_completed',
          totalPointsEarned: Number(sub.totalPointsEarned) || 0,
          earlyPrepPointsEarned: Number(sub.earlyPrepPointsEarned) || 0,
          earlyAchievementCompleted: Boolean(sub.earlyAchievementCompleted),
          weeklyStarAwarded: Boolean(sub.weeklyStarAwarded),
          ...(sub.partnerStudentName ? { partnerStudentName: sub.partnerStudentName } : {}),
          ...(sub.teacherNotes ? { teacherNotes: sub.teacherNotes } : {})
        };
      });

    return {
      challengeId: ch.id,
      title: ch.title || '',
      type: ch.type || 'thursday_challenge',
      description: ch.description || '',
      startDate: ch.startDate || '',
      endDate: ch.endDate || '',
      requiredSurahs: ch.requiredSurahs || '',
      repetitionRequirements: ch.repetitionRequirements || '',
      completionConditions: ch.completionConditions || '',
      dueDateDescription: ch.dueDateDescription || '',
      maxTotalPoints: Number(ch.maxTotalPoints) || 10,
      earlyPrepPoints: Number(ch.earlyPrepPoints) || 0,
      includesPeerReview: Boolean(ch.includesPeerReview),
      tasks: Array.isArray(ch.tasks)
        ? ch.tasks.map((t: any, idx: number) => ({
            id: String(t?.id || `task-${idx + 1}`),
            title: String(t?.title || t?.name || ''),
            description: String(t?.description || ''),
            targetCount: Number(t?.targetCount) || 1,
            points: Number(t?.points ?? t?.maxPoints) || 1
          }))
        : [],
      ...(ch.circleId ? { circleId: ch.circleId } : {}),
      submissions: subs
    };
  });

  const targetAtqiniSet = input.targetAtqiniIds ? new Set(input.targetAtqiniIds) : null;
  const matchedAtqini = input.atqiniAssignments.filter(a => {
    if (targetAtqiniSet) return targetAtqiniSet.has(a.id);
    return isMishkatCycleItemScoped(a, input.trackId, allowedCircleIds);
  });

  const atqiniSnapshot: MishkatBatchAtqiniSnapshot[] = matchedAtqini.map(a => {
    const subs = input.studentAtqiniSubmissions
      .filter(sub => {
        if (sub.assignmentId !== a.id) return false;
        if (allowedStudentIds.size > 0 && !allowedStudentIds.has(sub.studentId)) {
          const st = studentMap.get(sub.studentId);
          if (!st || (allowedCircleIds.size > 0 && !allowedCircleIds.has(st.circleId))) return false;
        }
        return true;
      })
      .map(sub => {
        const idInfo = resolveStudentIdentity(sub.studentId);
        return {
          studentId: sub.studentId,
          studentName: idInfo.studentName,
          circleName: idInfo.circleName,
          status: sub.status || 'completed',
          score: Number(sub.score) || 0,
          rating: sub.rating || '',
          isCompletedCorrectly: Boolean(sub.isCompletedCorrectly),
          extractedExamplesDone: Boolean(sub.extractedExamplesDone),
          appliedDuringRecitation: Boolean(sub.appliedDuringRecitation),
          ...(sub.teacherNotes ? { teacherNotes: sub.teacherNotes } : {})
        };
      });

    return {
      assignmentId: a.id,
      title: a.title || '',
      tajweedRule: a.tajweedRule || '',
      description: a.description || '',
      ...(a.sheikhVideoUrl ? { sheikhVideoUrl: a.sheikhVideoUrl } : {}),
      publishedDate: a.publishedDate || '',
      dueDate: a.dueDate || '',
      requiredInstructions: a.requiredInstructions || '',
      examplesRequirement: a.examplesRequirement || '',
      recitationRuleApplication: a.recitationRuleApplication || '',
      maxScore: Number(a.maxScore) || 10,
      ...(a.circleId ? { circleId: a.circleId } : {}),
      submissions: subs
    };
  });

  const targetExamSet = input.targetExamIds ? new Set(input.targetExamIds) : null;
  const matchedExams = input.monthlyExams.filter(ex => {
    if (targetExamSet) return targetExamSet.has(ex.id);
    return isMishkatCycleItemScoped(ex, input.trackId, allowedCircleIds);
  });

  const examsSnapshot: MishkatBatchExamSnapshot[] = matchedExams.map(ex => {
    const results = input.studentExamResults
      .filter(res => {
        if (res.examId !== ex.id) return false;
        if (allowedStudentIds.size > 0 && !allowedStudentIds.has(res.studentId)) {
          const st = studentMap.get(res.studentId);
          if (!st || (allowedCircleIds.size > 0 && !allowedCircleIds.has(st.circleId))) return false;
        }
        return true;
      })
      .map(res => {
        const idInfo = resolveStudentIdentity(res.studentId);
        return {
          studentId: res.studentId,
          studentName: idInfo.studentName,
          circleName: idInfo.circleName,
          status: res.status || 'examined',
          score: res.score !== undefined ? res.score : null,
          memorizationMistakes: Number(res.memorizationMistakes) || 0,
          tajweedErrors: Number(res.tajweedErrors) || 0,
          warningsCount: Number(res.warningsCount) || 0,
          ...(res.notes ? { notes: res.notes } : {}),
          ...(res.examinerName ? { examinerName: res.examinerName } : {})
        };
      });

    return {
      examId: ex.id,
      title: ex.title || '',
      examDateHijri: ex.examDateHijri || '',
      examDateGregorian: ex.examDateGregorian || '',
      requiredPortion: ex.requiredPortion || '',
      maxScore: Number(ex.maxScore) || 100,
      ...(ex.notes ? { notes: ex.notes } : {}),
      ...(ex.circleId ? { circleId: ex.circleId } : {}),
      ...(ex.monthlyPlanId ? { monthlyPlanId: ex.monthlyPlanId } : {}),
      results
    };
  });

  const targetAttSet = input.targetAttendanceRecordIds ? new Set(input.targetAttendanceRecordIds) : null;
  const matchedAtt = input.attendanceRecords.filter(a => {
    if (targetAttSet) return targetAttSet.has(a.id);
    return allowedCircleIds.has(a.circleId) || allowedStudentIds.has(a.studentId);
  });
  const attendanceStatsSnapshot = {
    totalRecords: matchedAtt.filter(a => a.status !== 'unrecorded').length,
    presentCount: matchedAtt.filter(a => a.status === 'present').length,
    excusedCount: matchedAtt.filter(a => a.status === 'absent_excused').length,
    unexcusedCount: matchedAtt.filter(a => a.status === 'absent_unexcused').length,
    lateCount: matchedAtt.filter(a => a.status === 'late').length,
    earlyPrepCount: matchedAtt.filter(a => a.earlyPrepCardSent).length
  };

  const targetDailySet = input.targetDailyRecordIds ? new Set(input.targetDailyRecordIds) : null;
  const matchedDaily = input.dailyRecords.filter(d => {
    if (targetDailySet) return targetDailySet.has(d.id);
    return allowedCircleIds.has(d.circleId) || allowedStudentIds.has(d.studentId);
  });
  const recordedDaily = matchedDaily.filter(d => d.status !== 'unrecorded');
  const scoredDaily = recordedDaily.filter(d => Number(d.recitationScore) > 0);
  const recitationStatsSnapshot = {
    totalRecords: recordedDaily.length,
    completedCount: recordedDaily.filter(d => d.status === 'completed' || d.newMemorizationCompleted).length,
    totalNewPages: Number(recordedDaily.reduce((s, r) => s + (Number(r.newMemorizationPages) || 0), 0).toFixed(1)),
    totalRevisionPages: Number(recordedDaily.reduce((s, r) => s + (Number(r.revisionPages) || 0), 0).toFixed(1)),
    avgScore: scoredDaily.length > 0
      ? Math.round(scoredDaily.reduce((s, r) => s + (Number(r.recitationScore) || 0), 0) / scoredDaily.length)
      : 0
  };

  return {
    challengeIds: matchedChallenges.map(c => c.id),
    atqiniIds: matchedAtqini.map(a => a.id),
    examIds: matchedExams.map(e => e.id),
    challengesSnapshot,
    atqiniSnapshot,
    examsSnapshot,
    archivedChallenges: challengesSnapshot,
    archivedTajweed: atqiniSnapshot,
    archivedExams: examsSnapshot,
    attendanceStatsSnapshot,
    recitationStatsSnapshot
  };
};

export const normalizeArabicTitleKey = (raw?: string): string => {
  return toWesternDigits(raw || '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

export const isJumadaBatch22Record = (
  batch: Pick<MishkatBatchRecord, 'id' | 'name' | 'cycleLabel'>
): boolean => {
  const combined = normalizeArabicTitleKey(`${batch.name || ''} ${batch.cycleLabel || ''}`);
  return (
    combined.includes('تبذل النفائس') ||
    combined.includes('وللقران تبذل النفائس') ||
    combined.includes('(22)') ||
    /\b22\b/.test(combined) ||
    combined.includes('جمادي الاخر') ||
    combined.includes('5 جمادي الاخر')
  );
};

const JUMADA_BATCH_22_CHALLENGE_KEYS = [
  'رفيقه القران',
  'نفيسه الانتباه',
  'نفائس القران',
  'تبذل النفائس'
];

const JUMADA_BATCH_22_TAJWEED_KEYS = [
  'حكم الاخفاء في الميم الساكنه',
  'الاخفاء في الميم الساكنه',
  'الادغام الشفوي',
  'الاظهار الشفوي'
];

const hasAnyNormalizedKey = (text: string, keys: string[]): boolean => {
  const norm = normalizeArabicTitleKey(text);
  return keys.some(k => norm.includes(k));
};

const extractCycleSpanDates = (
  cycleLabel?: string,
  startDateHijri?: string,
  endDateHijri?: string,
  fallbackYear?: number
): { startIso?: string; endIso?: string; startMonthIndex: number; endMonthIndex: number; yearNum: number } => {
  const yearMatch = toWesternDigits(`${cycleLabel || ''} ${startDateHijri || ''} ${endDateHijri || ''}`).match(/\b(1[345]\d{2})\b/);
  const yearNum = yearMatch ? Number(yearMatch[1]) : (fallbackYear || getHijriParts().year);

  let rawStart = (startDateHijri || '').trim();
  let rawEnd = (endDateHijri || '').trim();
  if ((!rawStart || !rawEnd) && cycleLabel) {
    const cleanedLabel = toWesternDigits(cycleLabel)
      .replace(/^من\s+/i, '')
      .trim();
    const parts = cleanedLabel.split(/\s+(?:إلى|الى|-)\s+/);
    if (parts.length >= 2) {
      if (!rawStart) rawStart = parts[0].trim();
      if (!rawEnd) rawEnd = parts[1].trim();
    }
  }

  const startIso = parseSimpleHijriTextToIso(rawStart, yearNum);
  const endIso = parseSimpleHijriTextToIso(rawEnd, yearNum);
  const startMonthIndex =
    resolveHijriMonthIndex(rawStart) ||
    resolveHijriMonthIndex(cycleLabel) ||
    (startIso ? getHijriParts(startIso).month : 0);
  const endMonthIndex =
    resolveHijriMonthIndex(rawEnd) ||
    (endIso ? getHijriParts(endIso).month : startMonthIndex);

  return { startIso, endIso, startMonthIndex, endMonthIndex, yearNum };
};

export const findCycleTargetsForBatchSync = (
  batch: MishkatBatchRecord,
  mishkatTrackId: string,
  collections: {
    circles: Circle[];
    students: Student[];
    monthlyPlans: MonthlyPlan[];
    challenges: Challenge[];
    studentChallengeSubmissions: StudentChallengeSubmission[];
    atqiniAssignments: AtqiniAssignment[];
    studentAtqiniSubmissions: StudentAtqiniSubmission[];
    monthlyExams: MonthlyExam[];
    studentExamResults: StudentExamResult[];
    dailyRecords: DailyRecord[];
    attendanceRecords: AttendanceRecord[];
  }
): {
  challengeIds: string[];
  atqiniIds: string[];
  examIds: string[];
  dailyRecordIds: string[];
  attendanceRecordIds: string[];
} => {
  const mishkatCircles = collections.circles.filter(c => c.trackId === mishkatTrackId);
  const mishkatCircleIds = new Set(mishkatCircles.map(c => c.id));
  const batchCircleIds = new Set((batch.circleIds || []).filter(cid => mishkatCircleIds.has(cid)));
  const batchStudentIds = new Set([
    ...(batch.studentIds || []),
    ...(batch.studentsSnapshot || []).map(s => s.studentId)
  ]);
  const archivedBatchStudentIds = new Set(
    collections.students
      .filter(s => batchStudentIds.has(s.id) && (s.status === 'archived' || Boolean(s.archived) || s.batchId === batch.id))
      .map(s => s.id)
  );
  const batchPlanIds = new Set(batch.planIds || []);
  const existingChallengeIds = new Set(batch.challengeIds || []);
  const existingAtqiniIds = new Set(batch.atqiniIds || []);
  const existingExamIds = new Set(batch.examIds || []);
  const isBatch22 = isJumadaBatch22Record(batch);

  const { startIso, endIso, startMonthIndex, endMonthIndex, yearNum } = extractCycleSpanDates(
    batch.cycleLabel,
    batch.startDateHijri,
    batch.endDateHijri,
    getHijriParts().year
  );
  const hasSpan = Boolean(startIso && endIso && endIso >= startIso);

  const isDateInCycle = (dateStr?: string): boolean => {
    if (!dateStr || !dateStr.trim()) return false;
    const iso = parseSimpleHijriTextToIso(dateStr, yearNum);
    if (hasSpan && startIso && endIso && iso) {
      return iso >= startIso && iso <= endIso;
    }
    if (startMonthIndex > 0) {
      return doesDateMatchHijriMonth(dateStr, startMonthIndex, yearNum);
    }
    return false;
  };

  const isDateAfterCycleEnd = (dateStr?: string): boolean => {
    if (!hasSpan || !endIso || !dateStr || !dateStr.trim()) return false;
    const iso = parseSimpleHijriTextToIso(dateStr, yearNum);
    return Boolean(iso && iso > endIso);
  };

  const isExplicitlyNextMonthText = (text?: string): boolean => {
    if (!text) return false;
    const norm = normalizeArabicTitleKey(text);
    if (isBatch22) {
      if ((norm.includes('رجب') || norm.includes('شعبان') || norm.includes('رمضان')) && !norm.includes('جمادي')) {
        return true;
      }
    } else if (endMonthIndex > 0 && startMonthIndex > 0 && endMonthIndex !== startMonthIndex) {
      const startMonthName = normalizeArabicTitleKey(CANONICAL_HIJRI_MONTHS[startMonthIndex - 1]);
      const endMonthName = normalizeArabicTitleKey(CANONICAL_HIJRI_MONTHS[endMonthIndex - 1]);
      if (norm.includes(endMonthName) && !norm.includes(startMonthName)) {
        return true;
      }
    }
    return false;
  };

  const doParticipantsMatchBatch = (participantIds: string[]): boolean => {
    if (participantIds.length === 0 || batchStudentIds.size === 0) return false;
    const inBatch = participantIds.filter(id => batchStudentIds.has(id)).length;
    const archivedInBatch = participantIds.filter(id => archivedBatchStudentIds.has(id)).length;
    if (archivedInBatch > 0 && archivedInBatch / participantIds.length >= 0.5) return true;
    return inBatch / participantIds.length >= 0.7;
  };

  const challengeIds = collections.challenges
    .filter(ch => {
      if (ch.circleId && !mishkatCircleIds.has(ch.circleId)) return false;
      if (!isMishkatCycleItemScoped(ch, mishkatTrackId, batchCircleIds)) return false;
      if (ch.batchId === batch.id || existingChallengeIds.has(ch.id)) return true;
      const combined = `${ch.title || ''} ${ch.description || ''} ${ch.dueDateDescription || ''} ${ch.archivedCycleLabel || ''}`;
      if (isBatch22 && hasAnyNormalizedKey(combined, JUMADA_BATCH_22_CHALLENGE_KEYS)) return true;
      if (ch.archivedCycleLabel && startMonthIndex > 0 && doesTextMatchHijriMonth(ch.archivedCycleLabel, startMonthIndex, yearNum)) {
        return true;
      }
      if (isExplicitlyNextMonthText(combined)) return false;
      if (isDateInCycle(ch.startDate) || isDateInCycle(ch.endDate)) return true;
      if (isBatch22 && doesTextMatchHijriMonth(combined, 6, yearNum)) return true;
      const subStudentIds = collections.studentChallengeSubmissions
        .filter(s => s.challengeId === ch.id)
        .map(s => s.studentId);
      if (!isDateAfterCycleEnd(ch.startDate) && doParticipantsMatchBatch(subStudentIds)) {
        return true;
      }
      return false;
    })
    .map(ch => ch.id);

  const atqiniIds = collections.atqiniAssignments
    .filter(a => {
      if (a.circleId && !mishkatCircleIds.has(a.circleId)) return false;
      if (!isMishkatCycleItemScoped(a, mishkatTrackId, batchCircleIds)) return false;
      if (a.batchId === batch.id || existingAtqiniIds.has(a.id)) return true;
      const combined = `${a.title || ''} ${a.tajweedRule || ''} ${a.description || ''} ${a.archivedCycleLabel || ''}`;
      if (isBatch22 && hasAnyNormalizedKey(combined, JUMADA_BATCH_22_TAJWEED_KEYS)) return true;
      if (a.archivedCycleLabel && startMonthIndex > 0 && doesTextMatchHijriMonth(a.archivedCycleLabel, startMonthIndex, yearNum)) {
        return true;
      }
      if (isExplicitlyNextMonthText(combined)) return false;
      if (isDateInCycle(a.publishedDate) || isDateInCycle(a.dueDate)) return true;
      if (isBatch22 && doesTextMatchHijriMonth(combined, 6, yearNum)) return true;
      const subStudentIds = collections.studentAtqiniSubmissions
        .filter(s => s.assignmentId === a.id)
        .map(s => s.studentId);
      if (!isDateAfterCycleEnd(a.publishedDate) && doParticipantsMatchBatch(subStudentIds)) {
        return true;
      }
      return false;
    })
    .map(a => a.id);

  const examIds = collections.monthlyExams
    .filter(ex => {
      if (ex.circleId && !mishkatCircleIds.has(ex.circleId)) return false;
      if (!isMishkatCycleItemScoped(ex, mishkatTrackId, batchCircleIds)) return false;
      if (ex.batchId === batch.id || existingExamIds.has(ex.id)) return true;
      if (ex.monthlyPlanId && batchPlanIds.has(ex.monthlyPlanId)) return true;
      const combined = `${ex.title || ''} ${ex.examDateHijri || ''} ${ex.notes || ''} ${ex.archivedCycleLabel || ''}`;
      if (ex.archivedCycleLabel && startMonthIndex > 0 && doesTextMatchHijriMonth(ex.archivedCycleLabel, startMonthIndex, yearNum)) {
        return true;
      }
      if (isBatch22 && (doesTextMatchHijriMonth(combined, 6, yearNum) || normalizeArabicTitleKey(combined).includes('تبذل النفائس'))) {
        return true;
      }
      if (isExplicitlyNextMonthText(combined)) return false;
      if (isDateInCycle(ex.examDateGregorian) || isDateInCycle(ex.examDateHijri)) return true;
      const resultStudentIds = collections.studentExamResults
        .filter(r => r.examId === ex.id)
        .map(r => r.studentId);
      if (!isDateAfterCycleEnd(ex.examDateGregorian || ex.examDateHijri) && doParticipantsMatchBatch(resultStudentIds)) {
        return true;
      }
      return false;
    })
    .map(ex => ex.id);

  const dailyRecordIds = collections.dailyRecords
    .filter(r => {
      if (!batchCircleIds.has(r.circleId) && !batchStudentIds.has(r.studentId)) return false;
      if (r.archivedCycleLabel && startMonthIndex > 0 && doesTextMatchHijriMonth(r.archivedCycleLabel, startMonthIndex, yearNum)) {
        return true;
      }
      return isDateInCycle(r.date);
    })
    .map(r => r.id);

  const attendanceRecordIds = collections.attendanceRecords
    .filter(a => {
      if (!batchCircleIds.has(a.circleId) && !batchStudentIds.has(a.studentId)) return false;
      if (a.archivedCycleLabel && startMonthIndex > 0 && doesTextMatchHijriMonth(a.archivedCycleLabel, startMonthIndex, yearNum)) {
        return true;
      }
      return isDateInCycle(a.date);
    })
    .map(a => a.id);

  return {
    challengeIds,
    atqiniIds,
    examIds,
    dailyRecordIds,
    attendanceRecordIds
  };
};


