import {
  AttendanceRecord,
  Challenge,
  ChallengeTask,
  Circle,
  InstitutionSettings,
  RafiqatAlUnsConfig,
  RafiqatCriterion,
  RafiqatHonorCardConfig,
  RafiqatPeriodRecord,
  RafiqatPhaseKey,
  RafiqatReplacementPair,
  RafiqatStudentRuleScore,
  Student,
  StudentChallengeSubmission,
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

export const DEFAULT_HONOR_CARD_CONFIG: RafiqatHonorCardConfig = {
  theme: 'classic_warm',
  fontFamily: 'thmanyah',
  scale: 1,
  headerTitle: 'لوحة تكريم رفيقتا الأُنس',
  footerQuote: 'بوركت همتكما وصحبتكما على موائد القرآن — ثبتكما الله وزادكما فضلاً ونوراً',
  showIndividualScores: true,
  showCombinedScore: true,
  showWeeklyPairScore: true,
  supervisorOverride: '',
  teacherOverride: '',
  academyName: '',
  metaTextOverride: '',
  periodTextOverride: '',
  studentALabel: 'الرفيقة الأولى',
  studentBLabel: 'الرفيقة الثانية',
  soloLabel: 'الطالبة المتميّزة',
  combinedScoreLabel: 'مجموع الثنائية:',
  soloScoreLabel: 'مجموع النقاط:',
  weeklyScoreLabel: 'المجموع الأسبوعي للثنائية:',
  teacherLabel: 'المعلمة',
  supervisorLabel: 'المشرفة',
  notesText: '',
  transforms: {},
  customTexts: [],
  hiddenElementKeys: [],
  pairNameOverrides: {}
};

/** Single canonical key for per-week / per-track Honor Card Studio overrides. */
export const buildHonorCardPeriodKey = (trackId: string, challengeWeekId: string): string =>
  `${(trackId || 'mishkat').trim()}::${(challengeWeekId || 'default').trim()}`;

/** Single canonical global preset key per track. */
export const buildHonorCardGlobalPresetKey = (trackId: string): string =>
  `${(trackId || 'mishkat').trim()}::global_default`;

export const buildRafiqatPeriodId = (monthKey: string, phaseKey: RafiqatPhaseKey): string =>
  `${monthKey}::${phaseKey}`;

export const buildThursdayPeriodId = (monthKey: string, thursdayIso: string): string =>
  `${monthKey}::phase1_thursday::${thursdayIso}`;

export const isThursdayPeriodId = (periodId: string): boolean =>
  periodId.includes('::phase1_thursday');

export const cloneCriteriaAsDraft = (source: RafiqatCriterion[]): RafiqatCriterion[] => {
  const now = new Date().toISOString();
  return (source || [])
    .filter(c => !c.archived)
    .map((c, idx) => ({
      ...c,
      id: `rc-d-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      archived: false,
      isDefault: false,
      updatedAt: now
    }));
};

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
    replacementPairs: Array.isArray(existing?.replacementPairs)
      ? existing!.replacementPairs.filter(
          rp => rp && rp.id && rp.studentAId && rp.studentBId && rp.studentAId !== rp.studentBId
        )
      : [],
    honorCardConfig: existing?.honorCardConfig
      ? {
          ...DEFAULT_HONOR_CARD_CONFIG,
          ...existing.honorCardConfig,
          colors: { ...(existing.honorCardConfig.colors || {}) },
          transforms: { ...(existing.honorCardConfig.transforms || {}) },
          customTexts: Array.isArray(existing.honorCardConfig.customTexts)
            ? existing.honorCardConfig.customTexts.map(ct => ({ ...ct }))
            : [],
          hiddenElementKeys: Array.isArray(existing.honorCardConfig.hiddenElementKeys)
            ? [...existing.honorCardConfig.hiddenElementKeys]
            : [],
          pairNameOverrides: existing.honorCardConfig.pairNameOverrides
            ? { ...existing.honorCardConfig.pairNameOverrides }
            : {}
        }
      : { ...DEFAULT_HONOR_CARD_CONFIG },
    honorCardConfigsByPeriod:
      existing?.honorCardConfigsByPeriod && typeof existing.honorCardConfigsByPeriod === 'object'
        ? { ...existing.honorCardConfigsByPeriod }
        : {},
    updatedAt: existing?.updatedAt || now
  };
};

/** Returns all saved Thursday period IDs for a given Hijri month (including legacy `${monthKey}::phase1_thursday`). */
export const listThursdayPeriodIds = (
  config: RafiqatAlUnsConfig,
  monthKey: string
): string[] => {
  const legacyId = buildRafiqatPeriodId(monthKey, 'phase1_thursday');
  const prefix = `${legacyId}::`;
  const found = Object.keys(config.periods || {}).filter(
    id => id === legacyId || id.startsWith(prefix)
  );
  if (found.length === 0) return [legacyId];
  return found.sort((a, b) => {
    const recA = config.periods?.[a];
    const recB = config.periods?.[b];
    const dA = recA?.thursdayDate || recA?.startDate || '';
    const dB = recB?.thursdayDate || recB?.startDate || '';
    return dA.localeCompare(dB) || a.localeCompare(b);
  });
};

/** Returns all saved Thursday period IDs across ALL months (for optional "نسخ بنود خميس سابق كمسودة"). */
export const listAllThursdayPeriods = (
  config: RafiqatAlUnsConfig
): RafiqatPeriodRecord[] => {
  return Object.values(config.periods || {})
    .filter(p => p && p.phaseKey === 'phase1_thursday' && Array.isArray(p.criteriaSnapshot) && p.criteriaSnapshot.length > 0)
    .sort((a, b) => {
      const dA = a.thursdayDate || a.startDate || '';
      const dB = b.thursdayDate || b.startDate || '';
      return dB.localeCompare(dA);
    });
};

export const getEffectiveCriteriaByPeriodId = (
  config: RafiqatAlUnsConfig,
  periodId: string,
  phaseKey: RafiqatPhaseKey
): RafiqatCriterion[] => {
  const existingPeriod = config.periods?.[periodId];
  // For finalized/locked periods OR independent Thursday sessions with their own saved snapshot,
  // ALWAYS return that period's own snapshot so editing one Thursday never mutates another.
  if (
    existingPeriod &&
    Array.isArray(existingPeriod.criteriaSnapshot) &&
    existingPeriod.criteriaSnapshot.length > 0 &&
    (existingPeriod.finalized || phaseKey === 'phase1_thursday')
  ) {
    return existingPeriod.criteriaSnapshot.filter(c => existingPeriod.finalized ? true : !c.archived);
  }
  const template = phaseKey === 'phase1_thursday' ? config.phase1Criteria : config.phase2Criteria;
  return (template || []).filter(c => !c.archived);
};

export const getEffectiveCriteriaForPeriod = (
  config: RafiqatAlUnsConfig,
  monthKey: string,
  phaseKey: RafiqatPhaseKey
): RafiqatCriterion[] => {
  const periodId = buildRafiqatPeriodId(monthKey, phaseKey);
  return getEffectiveCriteriaByPeriodId(config, periodId, phaseKey);
};

export const getOrCreatePeriodRecordById = (
  config: RafiqatAlUnsConfig,
  periodId: string,
  monthKey: string,
  phaseKey: RafiqatPhaseKey,
  defaultDate?: string
): RafiqatPeriodRecord => {
  const existing = config.periods?.[periodId];
  if (existing) {
    return {
      ...existing,
      criteriaSnapshot: getEffectiveCriteriaByPeriodId(config, periodId, phaseKey),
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
    title: phaseKey === 'phase1_thursday' ? 'خميس الانطلاقة' : phaseMeta.label,
    thursdayDate: phaseKey === 'phase1_thursday' ? fallbackDate : undefined,
    startDate: fallbackDate,
    endDate: fallbackDate,
    finalized: false,
    criteriaSnapshot: getEffectiveCriteriaByPeriodId(config, periodId, phaseKey),
    studentScores: {},
    syncRegistry: {},
    updatedAt: new Date().toISOString()
  };
};

export const getOrCreatePeriodRecord = (
  config: RafiqatAlUnsConfig,
  monthKey: string,
  phaseKey: RafiqatPhaseKey,
  defaultDate?: string
): RafiqatPeriodRecord => {
  const periodId = buildRafiqatPeriodId(monthKey, phaseKey);
  return getOrCreatePeriodRecordById(config, periodId, monthKey, phaseKey, defaultDate);
};

/** Creates a brand-new independent Thursday record with its own criteria snapshot (optionally copied as draft). */
export const createIndependentThursdayPeriod = (params: {
  monthKey: string;
  thursdayIso: string;
  title?: string;
  idea?: string;
  sourceCriteria?: RafiqatCriterion[];
}): RafiqatPeriodRecord => {
  const { monthKey, thursdayIso, title, idea, sourceCriteria } = params;
  const now = new Date().toISOString();
  const baseCriteria =
    sourceCriteria && sourceCriteria.length > 0
      ? cloneCriteriaAsDraft(sourceCriteria)
      : buildDefaultPhase1Criteria();
  return {
    periodId: buildThursdayPeriodId(monthKey, thursdayIso),
    monthKey,
    phaseKey: 'phase1_thursday',
    label: 'خميس الانطلاقة',
    title: (title || '').trim() || `تحدي الخميس — ${formatHijriDisplay(thursdayIso)}`,
    idea: (idea || '').trim() || '',
    thursdayDate: thursdayIso,
    startDate: thursdayIso,
    endDate: thursdayIso,
    finalized: false,
    criteriaSnapshot: baseCriteria,
    studentScores: {},
    syncRegistry: {},
    updatedAt: now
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
  if (circle.isArchived === true) return false;
  if ((circle as any).archived === true) return false;
  if ((circle as any).status === 'archived') return false;
  const rawArchivedAt = (circle as any).archivedAt;
  if (typeof rawArchivedAt === 'string' ? rawArchivedAt.trim().length > 0 : Boolean(rawArchivedAt)) {
    return false;
  }
  if (circle.cohortStatus === 'archived') return false;
  if (circle.batchId && archivedBatchIds.has(circle.batchId)) return false;
  return true;
};

const parseMonthKeyNumeric = (monthKey: string): number => {
  const m = /^(\d{4})-(\d{1,2})$/.exec((monthKey || '').trim());
  if (!m) return 144807;
  return (Number(m[1]) || 1448) * 100 + (Number(m[2]) || 1);
};

export const isStudentEnrolledInMonth = (student: Student, selectedMonthKey: string): boolean => {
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
    // Strictly require active status and no archivedAt flag (excludes archived, suspended, dropped, transferred, inactive)
    if (st.status !== 'active') return false;
    if (st.archived === true) return false;
    if (typeof st.archivedAt === 'string' ? st.archivedAt.trim().length > 0 : Boolean(st.archivedAt)) {
      return false;
    }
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
  /** True for any temporary/replacement pair or secondary multi-pair entry */
  isReplacement?: boolean;
  replacementId?: string;
  replacementLabel?: string;
  isPrimary?: boolean;
}

const makeUnorderedPairSignature = (aId: string, bId: string): string => {
  const [x, y] = [aId, bId].sort();
  return `${x}::${y}`;
};

/**
 * Builds full challenge pair entries generically for ALL eligible Mishkat students:
 * 1. Primary reciprocal pairs from `partnerStudentId` (`isPrimary: true`).
 * 2. Secondary/implicit replacement pairs if a student's `partnerStudentId` points to an already-paired student.
 * 3. Explicit temporary/replacement pairs configured in `replacementPairs` (where both students are eligible).
 * Solo students are only emitted as unpaired if they do NOT appear in any valid paired entry above.
 */
export const buildRafiqatPairs = (
  students: Student[],
  circles: Circle[],
  replacementPairs: RafiqatReplacementPair[] = []
): RafiqatPairGroup[] => {
  const byId = new Map(students.map(s => [s.id, s]));
  const circleMap = new Map(circles.map(c => [c.id, c.name]));
  const visited = new Set<string>();
  const pairedSignatures = new Set<string>();
  const pairedStudentIds = new Set<string>();
  const pairs: RafiqatPairGroup[] = [];

  // Pass 1: Primary reciprocal pairs
  students.forEach(st => {
    if (visited.has(st.id)) return;
    const partner = st.partnerStudentId ? byId.get(st.partnerStudentId) : undefined;
    if (partner && !visited.has(partner.id) && partner.id !== st.id) {
      visited.add(st.id);
      visited.add(partner.id);
      const sig = makeUnorderedPairSignature(st.id, partner.id);
      pairedSignatures.add(sig);
      pairedStudentIds.add(st.id);
      pairedStudentIds.add(partner.id);
      pairs.push({
        pairKey: `pair::${sig}`,
        studentA: st,
        studentB: partner,
        circleName: circleMap.get(st.circleId) || circleMap.get(partner.circleId) || 'حلقة غير محددة',
        isUnpaired: false,
        isReplacement: false,
        isPrimary: true
      });
    }
  });

  // Pass 2: Implicit secondary/replacement links (e.g., student C points to already-paired student B)
  students.forEach(st => {
    if (pairedStudentIds.has(st.id)) return;
    const partner = st.partnerStudentId ? byId.get(st.partnerStudentId) : undefined;
    if (partner && partner.id !== st.id) {
      const sig = makeUnorderedPairSignature(st.id, partner.id);
      if (!pairedSignatures.has(sig)) {
        pairedSignatures.add(sig);
        pairedStudentIds.add(st.id);
        pairedStudentIds.add(partner.id);
        pairs.push({
          pairKey: `pair_rep::${sig}`,
          studentA: st,
          studentB: partner,
          circleName: circleMap.get(st.circleId) || circleMap.get(partner.circleId) || 'حلقة غير محددة',
          isUnpaired: false,
          isReplacement: true,
          replacementLabel: 'ثنائية بديلة',
          isPrimary: false
        });
      }
    }
  });

  // Pass 3: Explicit temporary/replacement pairs configured by admin
  (replacementPairs || []).forEach(rp => {
    if (!rp || !rp.id || rp.studentAId === rp.studentBId) return;
    const stA = byId.get(rp.studentAId);
    const stB = byId.get(rp.studentBId);
    if (!stA || !stB) return; // Strictly exclude any cross-track, archived, or non-month student!
    const sig = makeUnorderedPairSignature(stA.id, stB.id);
    if (pairedSignatures.has(sig)) {
      // Allow explicit primary flag to upgrade existing pair metadata without duplicating identical unordered pair
      const existing = pairs.find(p => makeUnorderedPairSignature(p.studentA.id, p.studentB?.id || '') === sig);
      if (existing && rp.isPrimary) {
        existing.isPrimary = true;
      }
      return;
    }
    pairedSignatures.add(sig);
    pairedStudentIds.add(stA.id);
    pairedStudentIds.add(stB.id);
    pairs.push({
      pairKey: `rep::${rp.id}`,
      studentA: stA,
      studentB: stB,
      circleName: circleMap.get(stA.circleId) || circleMap.get(stB.circleId) || 'حلقة غير محددة',
      isUnpaired: false,
      isReplacement: true,
      replacementId: rp.id,
      replacementLabel: (rp.label || '').trim() || 'ثنائية بديلة مؤقتة',
      isPrimary: Boolean(rp.isPrimary)
    });
  });

  // Pass 4: Remaining genuinely solo students (not in any primary or replacement pair)
  students.forEach(st => {
    if (pairedStudentIds.has(st.id)) return;
    pairs.push({
      pairKey: `solo::${st.id}`,
      studentA: st,
      studentB: null,
      circleName: circleMap.get(st.circleId) || 'حلقة غير محددة',
      isUnpaired: true,
      isReplacement: false,
      isPrimary: true
    });
  });

  return pairs.sort((a, b) => Number(a.isUnpaired) - Number(b.isUnpaired));
};

export interface LeaderboardDuoCandidate {
  pairKey: string;
  studentA: Student;
  studentB: Student;
  circleName: string;
  totalA: number;
  totalB: number;
  combined: number;
  maxCombined: number;
  isReplacement?: boolean;
  replacementLabel?: string;
  isPrimary?: boolean;
}

/**
 * Deduplicates multi-paired students in the monthly pairs leaderboard so NO student
 * is ever double-counted. Selects the highest-scoring pair per student (breaking ties
 * in favor of `isPrimary === true`).
 */
export const deduplicateLeaderboardDuos = (
  duoRows: LeaderboardDuoCandidate[]
): LeaderboardDuoCandidate[] => {
  const sorted = [...duoRows].sort(
    (a, b) =>
      b.combined - a.combined ||
      Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
      a.pairKey.localeCompare(b.pairKey)
  );
  const claimedStudentIds = new Set<string>();
  const deduped: LeaderboardDuoCandidate[] = [];

  for (const row of sorted) {
    const aId = row.studentA.id;
    const bId = row.studentB.id;
    if (claimedStudentIds.has(aId) || claimedStudentIds.has(bId)) continue;
    claimedStudentIds.add(aId);
    claimedStudentIds.add(bId);
    deduped.push(row);
  }

  return deduped;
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

  // Merge Honor Card global config by its own updatedAt (fallback to parent config updatedAt)
  let mergedHonorCardConfig: RafiqatHonorCardConfig | undefined;
  let mergedHonorCardTs = -1;
  sorted.forEach(cfg => {
    if (!cfg.honorCardConfig || typeof cfg.honorCardConfig !== 'object') return;
    const ts = parseTs(cfg.honorCardConfig.updatedAt) || parseTs(cfg.updatedAt);
    if (!mergedHonorCardConfig || ts >= mergedHonorCardTs) {
      mergedHonorCardConfig = cfg.honorCardConfig;
      mergedHonorCardTs = ts;
    }
  });

  // Merge per-period Honor Card configs independently by canonical key timestamp
  const mergedHonorCardConfigsByPeriod: Record<string, RafiqatHonorCardConfig> = {};
  const mergedPeriodCardTs: Record<string, number> = {};
  sorted.forEach(cfg => {
    if (!cfg.honorCardConfigsByPeriod || typeof cfg.honorCardConfigsByPeriod !== 'object') return;
    Object.entries(cfg.honorCardConfigsByPeriod).forEach(([key, cardCfg]) => {
      if (!cardCfg || typeof cardCfg !== 'object') return;
      const ts = parseTs(cardCfg.updatedAt) || parseTs(cfg.updatedAt);
      if (!(key in mergedHonorCardConfigsByPeriod) || ts >= (mergedPeriodCardTs[key] ?? -1)) {
        mergedHonorCardConfigsByPeriod[key] = cardCfg;
        mergedPeriodCardTs[key] = ts;
      }
    });
  });

  // Preserve replacementPairs from the newest source that explicitly defines the array
  let mergedReplacementPairs = newest.replacementPairs;
  if (!Array.isArray(mergedReplacementPairs)) {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (Array.isArray(sorted[i].replacementPairs)) {
        mergedReplacementPairs = sorted[i].replacementPairs;
        break;
      }
    }
  }

  return {
    phase1Criteria: chooseCriteria('phase1Criteria'),
    phase2Criteria: chooseCriteria('phase2Criteria'),
    periods: mergedPeriods,
    ...(Array.isArray(mergedReplacementPairs) ? { replacementPairs: mergedReplacementPairs } : {}),
    ...(mergedHonorCardConfig ? { honorCardConfig: mergedHonorCardConfig } : {}),
    ...(Object.keys(mergedHonorCardConfigsByPeriod).length > 0
      ? { honorCardConfigsByPeriod: mergedHonorCardConfigsByPeriod }
      : {}),
    updatedAt: newest.updatedAt || new Date().toISOString()
  };
};

// =========================================================================
// Single Source of Truth: Canonical Challenge <-> Rafiqat Al-Uns Mappers
// =========================================================================

export const THURSDAY_STUDENT_POINT_CAP = 60;

export const inferTaskSyncSource = (
  task: Partial<ChallengeTask> & { label?: string }
): 'none' | 'attendance_early_prep' | 'attendance_present_only' => {
  if (
    task.syncSource === 'attendance_early_prep' ||
    task.syncSource === 'attendance_present_only' ||
    task.syncSource === 'none'
  ) {
    return task.syncSource;
  }
  const text = String(task.name || task.title || task.label || '');
  if (text.includes('تحضير مبكر') || text.includes('التحضير المبكر')) {
    return 'attendance_early_prep';
  }
  return 'none';
};

/** Maps canonical Challenge.tasks directly into RafiqatCriterion[] (1-to-1 by task.id). */
export const mapChallengeTasksToCriteria = (challenge?: Challenge | null): RafiqatCriterion[] => {
  if (!challenge || !Array.isArray(challenge.tasks)) return [];
  const updatedAt = challenge.updatedAt || challenge.createdAt || new Date().toISOString();
  return challenge.tasks
    .filter((t: any) => t && (t.id || t.name || t.title))
    .map((t: any, idx: number) => {
      const id = String(t.id || `task-${idx + 1}`);
      const label = String(t.name || t.title || `مهمة ${idx + 1}`);
      const maxPts = Math.max(0, Number(t.maxPoints ?? t.points ?? 0));
      return {
        id,
        ruleKey: id,
        label,
        maxPoints: maxPts,
        syncSource: inferTaskSyncSource(t),
        archived: false,
        isDefault: false,
        updatedAt
      };
    });
};

/** Maps RafiqatCriterion[] back into canonical ChallengeTask[] (preserving task IDs). */
export const mapCriteriaToChallengeTasks = (criteria: RafiqatCriterion[]): ChallengeTask[] => {
  return (criteria || [])
    .filter(c => c && !c.archived)
    .map(c => ({
      id: c.id || c.ruleKey,
      title: c.label,
      name: c.label,
      description: '',
      targetCount: 1,
      points: Math.max(0, Number(c.maxPoints) || 0),
      maxPoints: Math.max(0, Number(c.maxPoints) || 0),
      syncSource: c.syncSource || 'none'
    }));
};

export const getChallengeHijriMonthKey = (challenge?: Challenge | null): string => {
  const iso = challenge?.startDate || challenge?.endDate || getTodayISO();
  const parts = isoToHijriPartsSafe(iso);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
};

export const getChallengeEffectiveCap = (challenge?: Challenge | null): number => {
  if (!challenge) return THURSDAY_STUDENT_POINT_CAP;
  if (challenge.type === 'thursday_challenge' || !challenge.type) {
    return THURSDAY_STUDENT_POINT_CAP;
  }
  const tasksSum = (challenge.tasks || []).reduce(
    (s: number, t: any) => s + Math.max(0, Number(t?.maxPoints ?? t?.points ?? 0)),
    0
  );
  return Math.max(tasksSum, Number(challenge.maxTotalPoints || 0), THURSDAY_STUDENT_POINT_CAP);
};

/**
 * Derives per-student rule scores DIRECTLY from canonical StudentChallengeSubmission[]
 * for a given Challenge — single source of truth, zero duplicate state.
 */
export const deriveStudentScoresFromSubmissions = (params: {
  challenge: Challenge;
  criteria: RafiqatCriterion[];
  submissions: StudentChallengeSubmission[];
  eligibleStudentIds?: Set<string>;
}): Record<string, Record<string, RafiqatStudentRuleScore>> => {
  const { challenge, criteria, submissions, eligibleStudentIds } = params;
  const result: Record<string, Record<string, RafiqatStudentRuleScore>> = {};

  const subByStudent = new Map<string, StudentChallengeSubmission>();
  (submissions || []).forEach(sub => {
    if (!sub || sub.challengeId !== challenge.id) return;
    if (eligibleStudentIds && !eligibleStudentIds.has(sub.studentId)) return;
    const prev = subByStudent.get(sub.studentId);
    const prevTs = Date.parse(prev?.updatedAt || prev?.evaluatedAt || '') || 0;
    const nextTs = Date.parse(sub.updatedAt || sub.evaluatedAt || '') || 0;
    if (!prev || nextTs >= prevTs) {
      subByStudent.set(sub.studentId, sub);
    }
  });

  subByStudent.forEach((sub, studentId) => {
    const map: Record<string, RafiqatStudentRuleScore> = {};
    const isNotCompleted = sub.status === 'not_completed';
    const rawTasks = Array.isArray(sub.tasksCompleted) ? sub.tasksCompleted : [];
    const taskObjMap = new Map<string, any>();
    const legacyIdSet = new Set<string>();
    rawTasks.forEach((entry: any) => {
      if (typeof entry === 'string') {
        legacyIdSet.add(entry);
      } else if (entry && typeof entry === 'object' && entry.taskId) {
        taskObjMap.set(String(entry.taskId), entry);
      }
    });

    criteria.forEach(crit => {
      const found = taskObjMap.get(crit.id) || taskObjMap.get(crit.ruleKey);
      const isLegacyHit = legacyIdSet.has(crit.id) || legacyIdSet.has(crit.ruleKey);
      const label = crit.label || '';
      const isEarlyTask =
        crit.syncSource === 'attendance_early_prep' ||
        label.includes('المبكر') ||
        label.includes('التحضير');
      const isPeerTask =
        label.includes('الرفيقة') ||
        label.includes('الثنائية') ||
        label.includes('المراجعة');

      if (isNotCompleted) {
        map[crit.ruleKey] = {
          ruleKey: crit.ruleKey,
          points: 0,
          completed: false,
          source: found?.source === 'attendance_sync' ? 'attendance_sync' : 'manual',
          manualOverride: Boolean(found?.manualOverride),
          updatedAt: sub.updatedAt || sub.evaluatedAt || ''
        };
        return;
      }

      if (found) {
        const completed = Boolean(found.completed);
        const rawPts = Number(found.earnedPoints ?? (completed ? crit.maxPoints : 0));
        const clamped = completed ? Math.min(crit.maxPoints, Math.max(0, Number.isFinite(rawPts) ? rawPts : 0)) : 0;
        map[crit.ruleKey] = {
          ruleKey: crit.ruleKey,
          points: clamped,
          completed: completed && clamped > 0,
          source: found.source === 'attendance_sync' ? 'attendance_sync' : 'manual',
          manualOverride: Boolean(found.manualOverride),
          syncedAttendanceId: found.syncedAttendanceId,
          syncedDate: found.syncedDate,
          updatedAt: sub.updatedAt || sub.evaluatedAt || ''
        };
        return;
      }

      if (isLegacyHit) {
        map[crit.ruleKey] = {
          ruleKey: crit.ruleKey,
          points: crit.maxPoints,
          completed: crit.maxPoints > 0,
          source: 'manual',
          updatedAt: sub.updatedAt || sub.evaluatedAt || ''
        };
        return;
      }

      // Legacy fallback ONLY when this specific task entry wasn't recorded yet in tasksCompleted
      if (isEarlyTask && ((sub.earlyPrepPointsEarned ?? 0) > 0 || sub.earlyAchievementCompleted)) {
        const pts = Math.min(crit.maxPoints, Math.max(0, Number(sub.earlyPrepPointsEarned || crit.maxPoints)));
        map[crit.ruleKey] = {
          ruleKey: crit.ruleKey,
          points: pts,
          completed: pts > 0,
          source: 'manual',
          updatedAt: sub.updatedAt || sub.evaluatedAt || ''
        };
        return;
      }

      if (isPeerTask && sub.peerReviewEvaluation?.jointRevisionCompleted) {
        map[crit.ruleKey] = {
          ruleKey: crit.ruleKey,
          points: crit.maxPoints,
          completed: crit.maxPoints > 0,
          source: 'manual',
          updatedAt: sub.updatedAt || sub.evaluatedAt || ''
        };
        return;
      }

      map[crit.ruleKey] = {
        ruleKey: crit.ruleKey,
        points: 0,
        completed: false,
        source: 'manual',
        updatedAt: sub.updatedAt || sub.evaluatedAt || ''
      };
    });

    result[studentId] = map;
  });

  return result;
};

/**
 * Computes a student's earned total for a canonical Challenge (strictly capped at 60 for Thursday).
 */
export const computeCanonicalStudentTotal = (params: {
  challenge: Challenge;
  criteria: RafiqatCriterion[];
  studentScoreMap?: Record<string, RafiqatStudentRuleScore>;
  submission?: StudentChallengeSubmission;
  cap?: number;
}): number => {
  const { challenge, criteria, studentScoreMap, submission, cap = THURSDAY_STUDENT_POINT_CAP } = params;
  if (submission?.status === 'not_completed') return 0;
  if (criteria.length === 0) {
    const raw = Number(submission?.totalPointsEarned || 0);
    return Math.round(Math.min(cap, Math.max(0, raw)) * 100) / 100;
  }
  let sum = 0;
  criteria.forEach(c => {
    const entry = studentScoreMap?.[c.ruleKey];
    if (!entry) return;
    const pts = Math.min(c.maxPoints, Math.max(0, Number(entry.points) || 0));
    if (entry.completed && pts > 0) sum += pts;
  });
  return Math.round(Math.min(cap, sum) * 100) / 100;
};

/**
 * Pure in-memory attendance overlay onto canonical Thursday rule scores.
 * Shows live "تحضير مبكر" / "حاضر" synced credits without spamming Firestore writes!
 */
export const overlayAttendanceOntoChallengeScores = (params: {
  challenge: Challenge;
  criteria: RafiqatCriterion[];
  baseScores: Record<string, Record<string, RafiqatStudentRuleScore>>;
  students: Student[];
  attendanceRecords: AttendanceRecord[];
}): Record<string, Record<string, RafiqatStudentRuleScore>> => {
  const { challenge, criteria, baseScores, students, attendanceRecords } = params;
  const syncable = criteria.filter(c => c.syncSource && c.syncSource !== 'none');
  if (syncable.length === 0 || students.length === 0 || attendanceRecords.length === 0) {
    return baseScores;
  }
  const start = challenge.startDate || '';
  const end = challenge.endDate || start;
  const inRange = (d?: string) => {
    if (!d) return false;
    if (start && d < start) return false;
    if (end && d > end) return false;
    return true;
  };

  const attByStudent = new Map<string, AttendanceRecord[]>();
  attendanceRecords.forEach(rec => {
    if (!rec || !rec.studentId || !inRange(rec.date)) return;
    const list = attByStudent.get(rec.studentId) || [];
    list.push(rec);
    attByStudent.set(rec.studentId, list);
  });

  const merged: Record<string, Record<string, RafiqatStudentRuleScore>> = { ...baseScores };

  students.forEach(st => {
    const recs = attByStudent.get(st.id);
    if (!recs || recs.length === 0) return;
    const presentRecs = recs.filter(r => r.status === 'present');
    const earlyRec = presentRecs.find(r => Boolean(r.earlyPrepCardSent));
    const presentRec = earlyRec || presentRecs[0] || recs.find(r => r.status === 'late');
    const stMap = { ...(merged[st.id] || {}) };
    let touched = false;

    syncable.forEach(crit => {
      const existing = stMap[crit.ruleKey];
      if (existing?.manualOverride) return;
      if (crit.syncSource === 'attendance_early_prep' && earlyRec) {
        if (!existing?.completed || (existing?.points ?? 0) < crit.maxPoints) {
          stMap[crit.ruleKey] = {
            ruleKey: crit.ruleKey,
            points: crit.maxPoints,
            completed: true,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: earlyRec.id,
            syncedDate: earlyRec.date,
            updatedAt: earlyRec.recordedAt || ''
          };
          touched = true;
        }
      } else if (crit.syncSource === 'attendance_present_only' && presentRec) {
        if (!existing?.completed || (existing?.points ?? 0) < crit.maxPoints) {
          stMap[crit.ruleKey] = {
            ruleKey: crit.ruleKey,
            points: crit.maxPoints,
            completed: true,
            source: 'attendance_sync',
            manualOverride: false,
            syncedAttendanceId: presentRec.id,
            syncedDate: presentRec.date,
            updatedAt: presentRec.recordedAt || ''
          };
          touched = true;
        }
      }
    });

    if (touched) {
      merged[st.id] = stMap;
    }
  });

  return merged;
};

/**
 * Builds a canonical StudentChallengeSubmission payload from Rafiqat rule scores,
 * preserving full bi-directional parity with ChallengesView.
 */
export const buildCanonicalSubmissionFromScores = (params: {
  challenge: Challenge;
  criteria: RafiqatCriterion[];
  student: Student;
  studentScoreMap: Record<string, RafiqatStudentRuleScore>;
  existingSub?: StudentChallengeSubmission;
  trackId: string;
  hijriDate: string;
  hijriDateLabel: string;
}): Partial<StudentChallengeSubmission> => {
  const { challenge, criteria, student, studentScoreMap, existingSub, trackId, hijriDate, hijriDateLabel } = params;
  const cap = getChallengeEffectiveCap(challenge);

  let tasksSum = 0;
  let earlyPoints = 0;
  let peerDone = false;

  const tasksCompleted = criteria.map(crit => {
    const entry = studentScoreMap[crit.ruleKey];
    const pts = entry?.completed ? Math.min(crit.maxPoints, Math.max(0, Number(entry.points) || 0)) : 0;
    const completed = Boolean(entry?.completed && pts > 0);
    if (completed) tasksSum += pts;

    const label = crit.label || '';
    if (crit.syncSource === 'attendance_early_prep' || label.includes('المبكر') || label.includes('التحضير')) {
      if (completed) earlyPoints += pts;
    }
    if (label.includes('الرفيقة') || label.includes('الثنائية') || label.includes('المراجعة')) {
      if (completed) peerDone = true;
    }

    return {
      taskId: crit.id,
      completed,
      earnedPoints: completed ? pts : 0,
      ...(entry?.source ? { source: entry.source } : {}),
      ...(entry?.manualOverride !== undefined ? { manualOverride: entry.manualOverride } : {}),
      ...(entry?.syncedAttendanceId ? { syncedAttendanceId: entry.syncedAttendanceId } : {}),
      ...(entry?.syncedDate ? { syncedDate: entry.syncedDate } : {})
    };
  });

  const finalTotal = Number(Math.min(cap, tasksSum).toFixed(2));
  const anyCompleted = tasksCompleted.some(t => t.completed);

  return {
    ...(existingSub || {}),
    challengeId: challenge.id,
    studentId: student.id,
    trackId: student.trackId || trackId || challenge.trackId,
    status: anyCompleted ? 'completed' : 'not_completed',
    hijriDate: existingSub?.hijriDate || hijriDate,
    hijriDateLabel: existingSub?.hijriDateLabel || hijriDateLabel,
    partnerStudentId: student.partnerStudentId ?? existingSub?.partnerStudentId,
    partnerStudentName: student.partnerStudentName ?? existingSub?.partnerStudentName,
    tasksCompleted,
    earlyPrepPointsEarned: earlyPoints,
    earlyAchievementCompleted: earlyPoints > 0,
    peerReviewEvaluation: {
      ...(existingSub?.peerReviewEvaluation || {}),
      jointRevisionCompleted: peerDone,
      commitmentScore: existingSub?.peerReviewEvaluation?.commitmentScore ?? (peerDone ? 2 : 0),
      detectedErrorsScore: existingSub?.peerReviewEvaluation?.detectedErrorsScore ?? (peerDone ? 2 : 0),
      correctionScore: existingSub?.peerReviewEvaluation?.correctionScore ?? (peerDone ? 1 : 0),
      collaborationScore: existingSub?.peerReviewEvaluation?.collaborationScore ?? (peerDone ? 1 : 0),
      onTimeScore: existingSub?.peerReviewEvaluation?.onTimeScore ?? (peerDone ? 2 : 0),
      totalEarned: finalTotal,
      notes: existingSub?.peerReviewEvaluation?.notes || ''
    },
    totalPointsEarned: finalTotal
  };
};

export interface WeeklyPairBreakdown {
  thursdayA: number;
  thursdayB: number;
  sunWedA: number;
  sunWedB: number;
  thursdayPairTotal: number;
  thursdayPairMax: number;
  sunWedPairTotal: number;
  sunWedPairMax: number;
  weeklyTotalA: number;
  weeklyTotalB: number;
  weeklyPairTotal: number;
  weeklyPairMax: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Computes combined weekly pair score for the active Hijri week:
 * Thursday challenge (capped at 60/student -> 120/pair) + Sun–Wed week (capped at 40/student -> 80/pair)
 * = 100/student or 200/pair max.
 */
export const resolveWeeklyPairBreakdown = (params: {
  studentAId: string;
  studentBId?: string;
  getThursdayTotal: (studentId: string) => number;
  getSunWedTotal: (studentId: string) => number;
  thursdayCap?: number;
  sunWedCap?: number;
}): WeeklyPairBreakdown => {
  const {
    studentAId,
    studentBId,
    getThursdayTotal,
    getSunWedTotal,
    thursdayCap = THURSDAY_POINT_CAP,
    sunWedCap = WEEKDAY_POINT_CAP
  } = params;
  const hasB = Boolean(studentBId);
  const clamp = (val: number, cap: number) => round2(Math.min(cap, Math.max(0, Number(val) || 0)));

  const thursdayA = clamp(getThursdayTotal(studentAId), thursdayCap);
  const thursdayB = hasB ? clamp(getThursdayTotal(studentBId!), thursdayCap) : 0;
  const sunWedA = clamp(getSunWedTotal(studentAId), sunWedCap);
  const sunWedB = hasB ? clamp(getSunWedTotal(studentBId!), sunWedCap) : 0;

  const thursdayPairTotal = round2(thursdayA + thursdayB);
  const thursdayPairMax = hasB ? thursdayCap * 2 : thursdayCap;
  const sunWedPairTotal = round2(sunWedA + sunWedB);
  const sunWedPairMax = hasB ? sunWedCap * 2 : sunWedCap;
  const weeklyTotalA = round2(thursdayA + sunWedA);
  const weeklyTotalB = hasB ? round2(thursdayB + sunWedB) : 0;
  const weeklyPairTotal = round2(weeklyTotalA + weeklyTotalB);
  const weeklyPairMax = thursdayPairMax + sunWedPairMax;

  return {
    thursdayA,
    thursdayB,
    sunWedA,
    sunWedB,
    thursdayPairTotal,
    thursdayPairMax,
    sunWedPairTotal,
    sunWedPairMax,
    weeklyTotalA,
    weeklyTotalB,
    weeklyPairTotal,
    weeklyPairMax
  };
};

/**
 * Matches the corresponding Sun–Wed phase record (`phase2_week2/3/4`) in the selected Hijri month
 * for a given Thursday date. Falls back to the first populated Sun–Wed week, or `phase2_week2`.
 */
export const resolvePairedSunWedPhaseKey = (
  config: RafiqatAlUnsConfig,
  monthKey: string,
  thursdayDateIso?: string
): Exclude<RafiqatPhaseKey, 'phase1_thursday'> => {
  const weekKeys: Array<Exclude<RafiqatPhaseKey, 'phase1_thursday'>> = [
    'phase2_week2',
    'phase2_week3',
    'phase2_week4'
  ];

  if (thursdayDateIso) {
    // 1. Exact date range overlap
    const exactMatch = weekKeys.find(wk => {
      const rec = config.periods?.[buildRafiqatPeriodId(monthKey, wk)];
      if (!rec?.startDate) return false;
      const end = rec.endDate || rec.startDate;
      return thursdayDateIso >= rec.startDate && thursdayDateIso <= end;
    });
    if (exactMatch) return exactMatch;

    // 2. Nearest Sun–Wed window within ±7 days of the Thursday
    const targetMs = Date.parse(thursdayDateIso);
    if (!Number.isNaN(targetMs)) {
      let bestKey: Exclude<RafiqatPhaseKey, 'phase1_thursday'> | null = null;
      let bestDist = Infinity;
      weekKeys.forEach(wk => {
        const rec = config.periods?.[buildRafiqatPeriodId(monthKey, wk)];
        if (!rec?.startDate) return;
        const startMs = Date.parse(rec.startDate);
        const endMs = Date.parse(rec.endDate || rec.startDate);
        if (Number.isNaN(startMs)) return;
        const dist = Math.min(Math.abs(targetMs - startMs), Number.isNaN(endMs) ? Infinity : Math.abs(targetMs - endMs));
        if (dist <= 7 * 86400000 && dist < bestDist) {
          bestDist = dist;
          bestKey = wk;
        }
      });
      if (bestKey) return bestKey;
    }
  }

  // 3. First Sun–Wed week that has any recorded student scores
  const populated = weekKeys.find(wk => {
    const rec = config.periods?.[buildRafiqatPeriodId(monthKey, wk)];
    return Boolean(rec?.studentScores && Object.keys(rec.studentScores).length > 0);
  });
  return populated || 'phase2_week2';
};

