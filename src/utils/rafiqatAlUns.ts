import {
  AttendanceRecord,
  Circle,
  InstitutionSettings,
  RafiqatAlUnsConfig,
  RafiqatCriterion,
  RafiqatPeriodRecord,
  RafiqatPhaseKey,
  RafiqatStudentRuleScore,
  Student,
  Track,
  deduplicateStudentsByName,
  isMishkatBatchArchivedStudent,
  isMishkatTrack,
  isSaqaaTrack,
  isStudentEffectivelyArchived
} from '../types';
import { resolveStudentTrackId } from '../services/trackScope';
import { getHijriParts, getTodayISO, resolveHijriToGregorianStrict } from './hijriDate';

const LOCAL_RAFIQAT_KEY = 'ghaym_rafiqat_al_uns_v1';

export const THURSDAY_POINT_CAP = 60;
export const WEEKDAY_POINT_CAP = 40;

export const getPhasePointCap = (phaseKey: RafiqatPhaseKey): number =>
  phaseKey === 'phase1_thursday' ? THURSDAY_POINT_CAP : WEEKDAY_POINT_CAP;

export const RAFIQAT_PHASES: Array<{
  key: RafiqatPhaseKey;
  shortLabel: string;
  label: string;
  phaseGroup: 1 | 2;
  pointCap: number;
}> = [
  {
    key: 'phase1_thursday',
    shortLabel: 'خميس الانطلاقة',
    label: 'خميس الانطلاقة',
    phaseGroup: 1,
    pointCap: THURSDAY_POINT_CAP
  },
  {
    key: 'phase2_week2',
    shortLabel: 'الأسبوع 2',
    label: 'المرحلة 2: الأسبوع الثاني',
    phaseGroup: 2,
    pointCap: WEEKDAY_POINT_CAP
  },
  {
    key: 'phase2_week3',
    shortLabel: 'الأسبوع 3',
    label: 'المرحلة 2: الأسبوع الثالث',
    phaseGroup: 2,
    pointCap: WEEKDAY_POINT_CAP
  },
  {
    key: 'phase2_week4',
    shortLabel: 'الأسبوع 4',
    label: 'المرحلة 2: الأسبوع الرابع',
    phaseGroup: 2,
    pointCap: WEEKDAY_POINT_CAP
  }
];

export const buildDefaultPhase1Criteria = (): RafiqatCriterion[] => {
  const now = new Date().toISOString();
  return [
    {
      id: 'r-p1-self-3',
      ruleKey: 'self_recitation_3',
      label: 'السرد الذاتي 3 مرات',
      maxPoints: 15,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p1-partner-2',
      ruleKey: 'partner_recitation_2',
      label: 'السرد مع الرفيقة مرتان',
      maxPoints: 10,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p1-prayer-1',
      ruleKey: 'prayer_recitation_1',
      label: 'السرد في الصلاة مرة',
      maxPoints: 5,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p1-early',
      ruleKey: 'early_achievement',
      label: 'الإنجاز المبكر للتحدي',
      maxPoints: 5,
      syncSource: 'attendance_early_prep',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p1-card-img',
      ruleKey: 'attach_card_image',
      label: 'إرفاق صورة رفيقتا الأُنس مع البطاقة',
      maxPoints: 5,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    }
  ];
};

/** Phase 2 exact 6 monthly criteria summing to 40 pts/student (Sunday–Wednesday cap = 40). */
export const buildDefaultPhase2Criteria = (): RafiqatCriterion[] => {
  const now = new Date().toISOString();
  return [
    {
      id: 'r-p2-early-prep',
      ruleKey: 'att_early_prep',
      label: 'التحضير المبكر',
      maxPoints: 5,
      syncSource: 'attendance_early_prep',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p2-attendance',
      ruleKey: 'att_present_only',
      label: 'الالتزام بالحضور وعدم الغياب',
      maxPoints: 5,
      syncSource: 'attendance_present_only',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p2-new-hifz',
      ruleKey: 'new_memorization',
      label: 'معايير الحفظ الجديد',
      maxPoints: 10,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p2-partner-followup',
      ruleKey: 'partner_recitation',
      label: 'السرد ومتابعة الرفيقة',
      maxPoints: 10,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p2-challenges',
      ruleKey: 'challenges_participation',
      label: 'المشاركة في التحديات والفعاليات',
      maxPoints: 5,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    },
    {
      id: 'r-p2-cooperation',
      ruleKey: 'cooperation_reminders',
      label: 'التعاون والتشجيع والتذكير بالمهام',
      maxPoints: 5,
      syncSource: 'none',
      isDefault: true,
      updatedAt: now
    }
  ];
};

const LEGACY_PHASE2_LABELS = new Set([
  'تحضير مبكر',
  'حاضر (بدون تحضير مبكر)',
  'السرد الذاتي للورد اليومي',
  'السرد مع الرفيقة والمراجعة الثنائية',
  'السرد في الصلاة',
  'إرفاق صورة / بطاقة الإنجاز'
]);

const isUntouchedLegacyPhase2 = (list: RafiqatCriterion[]): boolean => {
  if (!Array.isArray(list) || list.length !== 6) return false;
  return list.every(c => c.isDefault && LEGACY_PHASE2_LABELS.has(c.label));
};

export const buildRafiqatPeriodId = (monthKey: string, phaseKey: RafiqatPhaseKey): string =>
  `${monthKey}::${phaseKey}`;

export const buildRafiqatSyncKey = (
  trackId: string,
  periodId: string,
  studentId: string,
  ruleKey: string
): string => `${trackId}::${periodId}::${studentId}::${ruleKey}`;

export const ensureRafiqatAlUnsConfig = (
  existing?: RafiqatAlUnsConfig | null
): RafiqatAlUnsConfig => {
  const now = new Date().toISOString();
  const rawPhase2 =
    Array.isArray(existing?.phase2Criteria) && existing!.phase2Criteria.length > 0
      ? existing!.phase2Criteria
      : null;

  return {
    phase1Criteria:
      Array.isArray(existing?.phase1Criteria) && existing!.phase1Criteria.length > 0
        ? existing!.phase1Criteria
        : buildDefaultPhase1Criteria(),
    phase2Criteria:
      !rawPhase2 || isUntouchedLegacyPhase2(rawPhase2)
        ? buildDefaultPhase2Criteria()
        : rawPhase2,
    periods: existing?.periods && typeof existing.periods === 'object' ? { ...existing.periods } : {},
    updatedAt: existing?.updatedAt || now
  };
};

export const getEffectiveCriteriaForPeriod = (
  config: RafiqatAlUnsConfig,
  monthKey: string,
  phaseKey: RafiqatPhaseKey
): RafiqatCriterion[] => {
  const periodId = buildRafiqatPeriodId(monthKey, phaseKey);
  const existingPeriod = config.periods?.[periodId];
  if (existingPeriod?.finalized && Array.isArray(existingPeriod.criteriaSnapshot) && existingPeriod.criteriaSnapshot.length > 0) {
    return existingPeriod.criteriaSnapshot;
  }
  const template = phaseKey === 'phase1_thursday' ? config.phase1Criteria : config.phase2Criteria;
  return (template || []).filter(c => !c.archived);
};

export const getOrCreatePeriodRecord = (
  config: RafiqatAlUnsConfig,
  monthKey: string,
  phaseKey: RafiqatPhaseKey,
  defaultDate?: string
): RafiqatPeriodRecord => {
  const periodId = buildRafiqatPeriodId(monthKey, phaseKey);
  const existing = config.periods?.[periodId];
  if (existing) {
    return {
      ...existing,
      criteriaSnapshot: existing.finalized
        ? existing.criteriaSnapshot
        : getEffectiveCriteriaForPeriod(config, monthKey, phaseKey),
      studentScores: existing.studentScores || {},
      syncRegistry: existing.syncRegistry || {}
    };
  }
  const phaseMeta = RAFIQAT_PHASES.find(p => p.key === phaseKey) || RAFIQAT_PHASES[0];
  const fallbackDate = defaultDate || getTodayISO();
  return {
    periodId,
    monthKey,
    phaseKey,
    label: phaseMeta.label,
    startDate: fallbackDate,
    endDate: fallbackDate,
    finalized: false,
    criteriaSnapshot: getEffectiveCriteriaForPeriod(config, monthKey, phaseKey),
    studentScores: {},
    syncRegistry: {},
    updatedAt: new Date().toISOString()
  };
};

/** Computes max achievable points for a criterion list, capped by phase limit (60 Thursday / 40 Sun-Wed). */
export const computeMaxPointsForCriteria = (
  criteria: RafiqatCriterion[],
  phaseKey?: RafiqatPhaseKey
): number => {
  const active = criteria.filter(c => !c.archived);
  const rawTotal = active.reduce((sum, c) => sum + (Number(c.maxPoints) || 0), 0);
  const cap = phaseKey ? getPhasePointCap(phaseKey) : THURSDAY_POINT_CAP;
  return Math.round(Math.min(rawTotal, cap) * 100) / 100;
};

export const computeStudentPeriodTotal = (
  period: RafiqatPeriodRecord | undefined,
  criteria: RafiqatCriterion[],
  studentId: string,
  phaseKey?: RafiqatPhaseKey
): number => {
  if (!period) return 0;
  const studentMap = period.studentScores?.[studentId];
  if (!studentMap) return 0;
  const activeKeys = new Set(criteria.filter(c => !c.archived).map(c => c.ruleKey));
  let sum = 0;
  Object.entries(studentMap).forEach(([ruleKey, entry]) => {
    if (!activeKeys.has(ruleKey)) return;
    if (entry && entry.completed && Number(entry.points) > 0) {
      sum += Number(entry.points);
    } else if (entry && Number(entry.points) > 0 && entry.source === 'manual') {
      sum += Number(entry.points);
    }
  });
  const cap = getPhasePointCap(phaseKey || period.phaseKey);
  return Math.round(Math.min(sum, cap) * 100) / 100;
};

/** Strict Mishkat check using track object when available, plus legacy code/id safeguard. */
export const isStrictMishkatTrackId = (
  trackId: string | undefined,
  tracks: Track[]
): boolean => {
  if (!trackId) return false;
  const normalized = trackId.trim().toLowerCase();
  if (normalized === 'saqaa' || normalized.includes('saqaa')) return false;
  const obj = tracks.find(t => t.id === trackId);
  if (obj) {
    if (isSaqaaTrack(obj)) return false;
    return isMishkatTrack(obj);
  }
  return normalized === 'mishkat';
};

export const isActiveNonArchivedCircle = (
  circle: Circle | undefined,
  archivedBatchIds: Set<string>
): boolean => {
  if (!circle) return false;
  if (circle.isArchived || (circle as any).status === 'archived') return false;
  if (circle.batchId && archivedBatchIds.has(circle.batchId)) return false;
  return true;
};

const parseMonthKeyNumeric = (monthKey: string): number => {
  const m = /^(\d{4})-(\d{1,2})$/.exec((monthKey || '').trim());
  if (!m) return 144807;
  return (Number(m[1]) || 1448) * 100 + (Number(m[2]) || 1);
};

const isStudentEnrolledInMonth = (student: Student, selectedMonthKey: string): boolean => {
  const rawDate = (student.joinDate || '').trim();
  if (!rawDate) return true;
  // If formatted as Hijri YYYY-MM-DD (year 1350..1550)
  const hijriMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(rawDate);
  if (hijriMatch) {
    const yr = Number(hijriMatch[1]);
    const mo = Number(hijriMatch[2]);
    if (yr >= 1350 && yr <= 1550) {
      return yr * 100 + mo <= parseMonthKeyNumeric(selectedMonthKey);
    }
  }
  // Otherwise convert Gregorian/ISO via Umm al-Qura
  try {
    const parts = getHijriParts(rawDate);
    if (parts.year >= 1350 && parts.year <= 1550) {
      return parts.year * 100 + parts.month <= parseMonthKeyNumeric(selectedMonthKey);
    }
  } catch {
    return true;
  }
  return true;
};

export interface QuarantinedRafiqatEntry {
  studentId: string;
  studentName: string;
  trackName: string;
  circleName: string;
  reason: string;
}

export interface PartitionedRafiqatRoster {
  eligibleStudents: Student[];
  activeMishkatCircles: Circle[];
  quarantinedEntries: QuarantinedRafiqatEntry[];
}

/**
 * Strictly scopes Mishkat students & active circles for the selected month AND
 * non-destructively quarantines any cross-track (e.g., Saga) leaked score entries.
 */
export const partitionRafiqatRoster = (params: {
  mishkatTrackId: string;
  selectedMonthKey: string;
  allStudents: Student[];
  circles: Circle[];
  tracks: Track[];
  settings: InstitutionSettings;
  periodScores?: Record<string, Record<string, RafiqatStudentRuleScore>>;
}): PartitionedRafiqatRoster => {
  const {
    mishkatTrackId,
    selectedMonthKey,
    allStudents,
    circles,
    tracks,
    settings,
    periodScores = {}
  } = params;

  const archivedBatchIds = new Set(
    (settings?.mishkatBatches || [])
      .filter(b => b && b.status === 'archived')
      .map(b => b.id)
  );
  const trackById = new Map(tracks.map(t => [t.id, t]));
  const circleById = new Map(circles.map(c => [c.id, c]));

  const activeMishkatCircles = (circles || []).filter(c => {
    if (!isActiveNonArchivedCircle(c, archivedBatchIds)) return false;
    return isStrictMishkatTrackId(c.trackId, tracks) || c.trackId === mishkatTrackId;
  });
  const activeCircleIds = new Set(activeMishkatCircles.map(c => c.id));

  const eligibleRaw = (allStudents || []).filter(st => {
    if (!st) return false;
    const resolvedTid = resolveStudentTrackId(st, circles);
    const stTrack = resolvedTid ? trackById.get(resolvedTid) : undefined;
    // Explicitly reject any Saga student
    if (stTrack && isSaqaaTrack(stTrack)) return false;
    if (resolvedTid && !isStrictMishkatTrackId(resolvedTid, tracks) && resolvedTid !== mishkatTrackId) {
      return false;
    }
    // Strictly require active, non-archived circle
    if (!activeCircleIds.has(st.circleId)) return false;
    // Exclude archived students / archived Mishkat batches
    if (isMishkatBatchArchivedStudent(st, circles, tracks, settings?.mishkatBatches)) return false;
    if (isStudentEffectivelyArchived(st, circles, tracks)) return false;
    // Require enrollment on or before selected month
    if (!isStudentEnrolledInMonth(st, selectedMonthKey)) return false;
    return true;
  });

  const eligibleStudents = deduplicateStudentsByName(eligibleRaw);
  const eligibleIds = new Set(eligibleStudents.map(s => s.id));
  const studentById = new Map((allStudents || []).map(s => [s.id, s]));

  // Detect any cross-track or leaked entries stored in periodScores (never auto-delete student!)
  const quarantinedEntries: QuarantinedRafiqatEntry[] = [];
  Object.keys(periodScores).forEach(studentId => {
    if (eligibleIds.has(studentId)) return;
    const st = studentById.get(studentId);
    if (!st) return;
    const resolvedTid = resolveStudentTrackId(st, circles);
    const stTrack = resolvedTid ? trackById.get(resolvedTid) : undefined;
    const isCrossTrack =
      Boolean(stTrack && isSaqaaTrack(stTrack)) ||
      (Boolean(resolvedTid) && resolvedTid !== mishkatTrackId && !isStrictMishkatTrackId(resolvedTid, tracks));
    if (isCrossTrack) {
      quarantinedEntries.push({
        studentId: st.id,
        studentName: st.name,
        trackName: stTrack?.name || 'مسار آخر',
        circleName: circleById.get(st.circleId)?.name || 'حلقة غير محددة',
        reason: 'مخالفة مسار - مستبعدة من الحساب'
      });
    }
  });

  return { eligibleStudents, activeMishkatCircles, quarantinedEntries };
};

export interface RafiqatPairGroup {
  pairKey: string;
  studentA: Student;
  studentB: Student | null;
  circleName: string;
  isUnpaired: boolean;
}

/** Builds deduplicated reciprocal duo pairs from eligible Mishkat active students only. */
export const buildRafiqatPairs = (students: Student[], circles: Circle[]): RafiqatPairGroup[] => {
  const byId = new Map(students.map(s => [s.id, s]));
  const circleMap = new Map(circles.map(c => [c.id, c.name]));
  const visited = new Set<string>();
  const pairs: RafiqatPairGroup[] = [];

  students.forEach(st => {
    if (visited.has(st.id)) return;
    const partner = st.partnerStudentId ? byId.get(st.partnerStudentId) : undefined;
    if (partner && !visited.has(partner.id) && partner.id !== st.id) {
      visited.add(st.id);
      visited.add(partner.id);
      const sortedIds = [st.id, partner.id].sort();
      pairs.push({
        pairKey: `pair::${sortedIds[0]}::${sortedIds[1]}`,
        studentA: st,
        studentB: partner,
        circleName: circleMap.get(st.circleId) || circleMap.get(partner.circleId) || 'حلقة غير محددة',
        isUnpaired: false
      });
    } else {
      visited.add(st.id);
      pairs.push({
        pairKey: `solo::${st.id}`,
        studentA: st,
        studentB: null,
        circleName: circleMap.get(st.circleId) || 'حلقة غير محددة',
        isUnpaired: true
      });
    }
  });

  return pairs.sort((a, b) => Number(a.isUnpaired) - Number(b.isUnpaired));
};

export interface SyncAttendanceResult {
  nextPeriod: RafiqatPeriodRecord;
  hasChanges: boolean;
  syncedCount: number;
  skippedOverrideCount: number;
  earlyPrepMatched: number;
  presentOnlyMatched: number;
}

/**
 * Idempotently syncs Attendance (تحضير مبكر / حاضر بدون تحضير مبكر) into a challenge period,
 * keyed by `(trackId, challengePeriodId, studentId, ruleKey)`.
 * - Early prep awards BOTH `attendance_early_prep` AND `attendance_present_only` (additive in Phase 2 -> 5+5 = 10!).
 * - Present without early prep awards `attendance_present_only` ONLY (keeps `attendance_early_prep` at 0).
 * - Respects manualOverride flags completely and returns `hasChanges` to prevent render loops!
 */
export const syncAttendanceIntoRafiqatPeriod = (params: {
  trackId: string;
  period: RafiqatPeriodRecord;
  criteria: RafiqatCriterion[];
  students: Student[];
  attendanceRecords: AttendanceRecord[];
  startDate: string;
  endDate: string;
}): SyncAttendanceResult => {
  const { trackId, period, criteria, students, attendanceRecords, startDate, endDate } = params;
  const now = new Date().toISOString();

  const earlyCrit = criteria.find(c => !c.archived && c.syncSource === 'attendance_early_prep');
  const presentOnlyCrit = criteria.find(c => !c.archived && c.syncSource === 'attendance_present_only');

  const nextScores: Record<string, Record<string, RafiqatStudentRuleScore>> = {};
  Object.entries(period.studentScores || {}).forEach(([sid, ruleMap]) => {
    nextScores[sid] = { ...(ruleMap || {}) };
  });
  const nextRegistry = { ...(period.syncRegistry || {}) };

  const minD = startDate <= endDate ? startDate : endDate;
  const maxD = startDate <= endDate ? endDate : startDate;

  let hasChanges = false;
  let syncedCount = 0;
  let skippedOverrideCount = 0;
  let earlyPrepMatched = 0;
  let presentOnlyMatched = 0;

  const setIfDifferent = (
    studentId: string,
    crit: RafiqatCriterion,
    nextEntry: RafiqatStudentRuleScore,
    registryStatus: string
  ) => {
    if (!nextScores[studentId]) nextScores[studentId] = {};
    const stMap = nextScores[studentId];
    const existing = stMap[crit.ruleKey];
    if (existing?.manualOverride) {
      skippedOverrideCount++;
      return;
    }
    const key = buildRafiqatSyncKey(trackId, period.periodId, studentId, crit.ruleKey);
    const sameValue =
      existing &&
      existing.points === nextEntry.points &&
      existing.completed === nextEntry.completed &&
      existing.source === nextEntry.source &&
      existing.syncedAttendanceId === nextEntry.syncedAttendanceId;
    if (!sameValue) {
      stMap[crit.ruleKey] = nextEntry;
      nextRegistry[key] = {
        attendanceId: nextEntry.syncedAttendanceId || '',
        date: nextEntry.syncedDate || '',
        status: registryStatus,
        syncedAt: now
      };
      hasChanges = true;
      syncedCount++;
    }
  };

  students.forEach(student => {
    const recordsForStudent = (attendanceRecords || []).filter(
      a => a && a.studentId === student.id && a.date >= minD && a.date <= maxD && a.status === 'present'
    );
    if (recordsForStudent.length === 0) return;

    const earlyRec = recordsForStudent.find(r => Boolean(r.earlyPrepCardSent));
    const presentRec = earlyRec || recordsForStudent[0];

    if (earlyRec) {
      earlyPrepMatched++;
      if (earlyCrit) {
        setIfDifferent(
          student.id,
          earlyCrit,
          {
            ruleKey: earlyCrit.ruleKey,
            points: earlyCrit.maxPoints,
            completed: true,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: earlyRec.id,
            syncedDate: earlyRec.date,
            updatedAt: now
          },
          'early_prep'
        );
      }
      if (presentOnlyCrit) {
        setIfDifferent(
          student.id,
          presentOnlyCrit,
          {
            ruleKey: presentOnlyCrit.ruleKey,
            points: presentOnlyCrit.maxPoints,
            completed: true,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: earlyRec.id,
            syncedDate: earlyRec.date,
            updatedAt: now
          },
          'present_with_early_prep'
        );
      }
    } else if (presentRec) {
      presentOnlyMatched++;
      if (presentOnlyCrit) {
        setIfDifferent(
          student.id,
          presentOnlyCrit,
          {
            ruleKey: presentOnlyCrit.ruleKey,
            points: presentOnlyCrit.maxPoints,
            completed: true,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: presentRec.id,
            syncedDate: presentRec.date,
            updatedAt: now
          },
          'present_only'
        );
      }
      if (earlyCrit) {
        setIfDifferent(
          student.id,
          earlyCrit,
          {
            ruleKey: earlyCrit.ruleKey,
            points: 0,
            completed: false,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: presentRec.id,
            syncedDate: presentRec.date,
            updatedAt: now
          },
          'present_no_early_prep'
        );
      }
    }
  });

  return {
    nextPeriod: hasChanges
      ? {
          ...period,
          startDate,
          endDate,
          studentScores: nextScores,
          syncRegistry: nextRegistry,
          updatedAt: now
        }
      : period,
    hasChanges,
    syncedCount,
    skippedOverrideCount,
    earlyPrepMatched,
    presentOnlyMatched
  };
};

export const formatHijriDisplay = (isoDate?: string): string => {
  if (!isoDate) return '—';
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return isoDate;
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(dt);
  } catch {
    return isoDate;
  }
};

export const isoToHijriPartsSafe = (isoDate?: string): { year: number; month: number; day: number } => {
  try {
    const parts = getHijriParts(isoDate || getTodayISO());
    return { year: parts.year, month: parts.month, day: parts.day };
  } catch {
    return { year: 1448, month: 7, day: 1 };
  }
};

export const hijriPartsToIsoSafe = (year: number, month: number, day: number): string => {
  const formatIso = (dt: Date): string => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const clamped = Math.min(30, Math.max(1, day));
  try {
    return formatIso(resolveHijriToGregorianStrict(year, month, clamped));
  } catch {
    try {
      return formatIso(resolveHijriToGregorianStrict(year, month, Math.min(29, clamped)));
    } catch {
      try {
        return formatIso(resolveHijriToGregorianStrict(year, month, 1));
      } catch {
        return getTodayISO();
      }
    }
  }
};

export const stripRafiqatUndefinedDeep = <T,>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(item => stripRafiqatUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v === undefined) return;
      out[k] = stripRafiqatUndefinedDeep(v);
    });
    return out as T;
  }
  return value;
};

export const readLocalRafiqatConfig = (): RafiqatAlUnsConfig | undefined => {
  try {
    if (typeof window === 'undefined') return undefined;
    const raw = window.localStorage.getItem(LOCAL_RAFIQAT_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as RafiqatAlUnsConfig;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const writeLocalRafiqatConfig = (config: RafiqatAlUnsConfig | undefined | null): void => {
  try {
    if (typeof window === 'undefined' || !config) return;
    window.localStorage.setItem(LOCAL_RAFIQAT_KEY, JSON.stringify(stripRafiqatUndefinedDeep(config)));
  } catch {
    // ignore quota error
  }
};

export const mergeRafiqatConfig = (
  ...sources: Array<RafiqatAlUnsConfig | undefined | null>
): RafiqatAlUnsConfig | undefined => {
  const valid = sources.filter(
    (s): s is RafiqatAlUnsConfig => Boolean(s && typeof s === 'object')
  );
  if (valid.length === 0) return undefined;

  const parseTs = (iso?: string) => (iso ? Date.parse(iso) || 0 : 0);
  const sorted = [...valid].sort((a, b) => parseTs(a.updatedAt) - parseTs(b.updatedAt));
  const newest = sorted[sorted.length - 1];

  const mergedPeriods: Record<string, RafiqatPeriodRecord> = {};
  sorted.forEach(cfg => {
    Object.entries(cfg.periods || {}).forEach(([pid, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      const prev = mergedPeriods[pid];
      if (!prev || parseTs(rec.updatedAt) >= parseTs(prev.updatedAt)) {
        mergedPeriods[pid] = rec;
      }
    });
  });

  const chooseCriteria = (key: 'phase1Criteria' | 'phase2Criteria'): RafiqatCriterion[] => {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (Array.isArray(sorted[i][key]) && sorted[i][key].length > 0) {
        return sorted[i][key];
      }
    }
    return key === 'phase1Criteria' ? buildDefaultPhase1Criteria() : buildDefaultPhase2Criteria();
  };

  return {
    phase1Criteria: chooseCriteria('phase1Criteria'),
    phase2Criteria: chooseCriteria('phase2Criteria'),
    periods: mergedPeriods,
    updatedAt: newest.updatedAt || new Date().toISOString()
  };
};
