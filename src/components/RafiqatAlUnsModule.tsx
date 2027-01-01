import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  UsersRound,
  HeartHandshake,
  Save,
  Plus,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Award,
  Crown,
  SlidersHorizontal,
  RotateCcw,
  Check,
  X,
  Search,
  ShieldAlert,
  Sparkles,
  Unlink,
  Copy
} from 'lucide-react';
import {
  AttendanceRecord,
  Challenge,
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
  User
} from '../types';
import { CANONICAL_HIJRI_MONTHS } from '../services/subscriptionMath';
import { HIJRI_MONTHS, HIJRI_YEARS, getHijriMonthLength, getHijriParts, getTodayISO } from '../utils/hijriDate';
import {
  RAFIQAT_PHASES,
  THURSDAY_POINT_CAP,
  THURSDAY_STUDENT_POINT_CAP,
  WEEKDAY_POINT_CAP,
  buildCanonicalSubmissionFromScores,
  buildHonorCardGlobalPresetKey,
  buildHonorCardPeriodKey,
  buildRafiqatPeriodId,
  buildRafiqatPairs,
  cloneCriteriaAsDraft,
  computeCanonicalStudentTotal,
  computeMaxPointsForCriteria,
  computeStudentPeriodTotal,
  createIndependentThursdayPeriod,
  deduplicateLeaderboardDuos,
  deriveStudentScoresFromSubmissions,
  ensureRafiqatAlUnsConfig,
  formatHijriDisplay,
  getChallengeHijriMonthKey,
  getEffectiveCriteriaByPeriodId,
  getEffectiveCriteriaForPeriod,
  getOrCreatePeriodRecordById,
  getPhasePointCap,
  hijriPartsToIsoSafe,
  isoToHijriPartsSafe,
  listAllThursdayPeriods,
  listThursdayPeriodIds,
  mapChallengeTasksToCriteria,
  mapCriteriaToChallengeTasks,
  overlayAttendanceOntoChallengeScores,
  partitionRafiqatRoster,
  resolvePairedSunWedPhaseKey,
  resolveWeeklyPairBreakdown,
  stripRafiqatUndefinedDeep,
  syncAttendanceIntoRafiqatPeriod
} from '../utils/rafiqatAlUns';
import { RafiqatHonorCardStudioModal } from './RafiqatHonorCardStudioModal';

interface RafiqatAlUnsModuleProps {
  trackId: string;
  trackName: string;
  tracks: Track[];
  allStudents: Student[];
  circles: Circle[];
  staffUsers?: User[];
  attendanceRecords: AttendanceRecord[];
  challenges?: Challenge[];
  selectedChallengeId?: string;
  onSelectChallenge?: (id: string) => void;
  studentChallengeSubmissions?: StudentChallengeSubmission[];
  onCreateChallenge?: (challenge: Partial<Challenge>) => Promise<Challenge | undefined>;
  onUpdateChallenge?: (id: string, challenge: Partial<Challenge>) => Promise<void>;
  onSaveChallengeSubmission?: (sub: Partial<StudentChallengeSubmission>) => Promise<any>;
  settings: InstitutionSettings;
  defaultDate: string;
  isPrivacyMode: boolean;
  canEditRules: boolean;
  onUpdateSettings: (
    next: Partial<InstitutionSettings>,
    silent?: boolean
  ) => Promise<{ cloudSynced: boolean; queuedOffline: boolean; error?: string }>;
}

const buildMonthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

interface CompactHijriDateSelectProps {
  label: string;
  valueIso: string;
  disabled?: boolean;
  onChangeIso: (iso: string) => void;
}

const CompactHijriDateSelect: React.FC<CompactHijriDateSelectProps> = ({
  label,
  valueIso,
  disabled,
  onChangeIso
}) => {
  const parts = useMemo(() => isoToHijriPartsSafe(valueIso), [valueIso]);
  const maxDay = useMemo(() => {
    try {
      return getHijriMonthLength(parts.year, parts.month);
    } catch {
      return 30;
    }
  }, [parts.year, parts.month]);

  const handleChange = (nextY: number, nextM: number, nextD: number) => {
    const iso = hijriPartsToIsoSafe(nextY, nextM, nextD);
    onChangeIso(iso);
  };

  return (
    <div className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-[#E2D5CC]">
      <span className="text-[11px] font-bold text-stone-500 whitespace-nowrap">{label}:</span>
      <select
        value={Math.min(parts.day, maxDay)}
        disabled={disabled}
        onChange={e => handleChange(parts.year, parts.month, Number(e.target.value))}
        className="bg-transparent text-xs font-bold text-[#8E5364] outline-hidden cursor-pointer disabled:opacity-60"
        aria-label={`${label} - اليوم`}
      >
        {Array.from({ length: maxDay }, (_, i) => i + 1).map(d => (
          <option key={d} value={d} className="bg-white text-stone-800">
            {d}
          </option>
        ))}
      </select>
      <select
        value={parts.month}
        disabled={disabled}
        onChange={e => handleChange(parts.year, Number(e.target.value), parts.day)}
        className="bg-transparent text-xs font-bold text-[#8E5364] outline-hidden cursor-pointer disabled:opacity-60"
        aria-label={`${label} - الشهر`}
      >
        {HIJRI_MONTHS.map((mName, idx) => (
          <option key={mName} value={idx + 1} className="bg-white text-stone-800">
            {mName}
          </option>
        ))}
      </select>
      <select
        value={parts.year}
        disabled={disabled}
        onChange={e => handleChange(Number(e.target.value), parts.month, parts.day)}
        className="bg-transparent text-xs font-bold text-stone-600 outline-hidden cursor-pointer disabled:opacity-60"
        aria-label={`${label} - السنة`}
      >
        {(HIJRI_YEARS.includes(parts.year) ? HIJRI_YEARS : [...HIJRI_YEARS, parts.year].sort((a, b) => a - b)).map(y => (
          <option key={y} value={y} className="bg-white text-stone-800">
            {y}هـ
          </option>
        ))}
      </select>
    </div>
  );
};

export const RafiqatAlUnsModule: React.FC<RafiqatAlUnsModuleProps> = ({
  trackId,
  trackName,
  tracks,
  allStudents,
  circles,
  staffUsers = [],
  attendanceRecords,
  challenges = [],
  selectedChallengeId = '',
  onSelectChallenge,
  studentChallengeSubmissions = [],
  onCreateChallenge,
  onUpdateChallenge,
  onSaveChallengeSubmission,
  settings,
  defaultDate,
  isPrivacyMode,
  canEditRules,
  onUpdateSettings
}) => {
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';
  const todayHijri = useMemo(() => getHijriParts(), []);
  const activeYear = todayHijri.year >= 1448 ? todayHijri.year : 1448;
  const activeMonth = todayHijri.month >= 1 && todayHijri.month <= 12 ? todayHijri.month : 7;

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() =>
    buildMonthKey(activeYear, activeMonth)
  );
  const [activeView, setActiveView] = useState<RafiqatPhaseKey | 'leaderboard'>('phase1_thursday');
  const [selectedThursdayId, setSelectedThursdayId] = useState<string>('');
  const [showNewThursdayForm, setShowNewThursdayForm] = useState<boolean>(false);
  const [newThursdayIso, setNewThursdayIso] = useState<string>(() => defaultDate || getTodayISO());
  const [newThursdayTitle, setNewThursdayTitle] = useState<string>('');
  const [newThursdayIdea, setNewThursdayIdea] = useState<string>('');
  const [showCopyDraftPicker, setShowCopyDraftPicker] = useState<boolean>(false);

  const [studioOpen, setStudioOpen] = useState<boolean>(false);
  const [studioInitialPairKey, setStudioInitialPairKey] = useState<string | null>(null);

  const [showAddReplacementForm, setShowAddReplacementForm] = useState<boolean>(false);
  const [repStudentAId, setRepStudentAId] = useState<string>('');
  const [repStudentBId, setRepStudentBId] = useState<string>('');
  const [repLabel, setRepLabel] = useState<string>('');
  const [repIsPrimary, setRepIsPrimary] = useState<boolean>(false);

  const [circleFilter, setCircleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showCriteriaEditor, setShowCriteriaEditor] = useState<boolean>(false);
  const [editingCriterionId, setEditingCriterionId] = useState<string | null>(null);
  const [editingCriterionDraft, setEditingCriterionDraft] = useState<{
    label: string;
    maxPoints: string;
    syncSource: 'none' | 'attendance_early_prep' | 'attendance_present_only';
  }>({ label: '', maxPoints: '5', syncSource: 'none' });
  const [newCriterionDraft, setNewCriterionDraft] = useState<{
    label: string;
    maxPoints: string;
    syncSource: 'none' | 'attendance_early_prep' | 'attendance_present_only';
  }>({ label: '', maxPoints: '5', syncSource: 'none' });
  const [showAddCriterionRow, setShowAddCriterionRow] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const persistedConfig = useMemo(
    () => ensureRafiqatAlUnsConfig(settings?.rafiqatAlUns),
    [settings?.rafiqatAlUns]
  );

  const [draftConfig, setDraftConfig] = useState<RafiqatAlUnsConfig>(persistedConfig);

  useEffect(() => {
    if (!isDirty) {
      setDraftConfig(persistedConfig);
    }
  }, [persistedConfig, isDirty]);

  const activePhaseKey: RafiqatPhaseKey =
    activeView === 'leaderboard' ? 'phase1_thursday' : activeView;
  const activePhaseMeta =
    RAFIQAT_PHASES.find(p => p.key === activePhaseKey) || RAFIQAT_PHASES[0];
  const activePhaseCap = getPhasePointCap(activePhaseKey);

  // Independent Thursday sessions list for the selected Hijri month
  const monthThursdayIds = useMemo(
    () => listThursdayPeriodIds(draftConfig, selectedMonthKey),
    [draftConfig, selectedMonthKey]
  );

  const allSavedThursdays = useMemo(
    () => listAllThursdayPeriods(draftConfig),
    [draftConfig]
  );

  useEffect(() => {
    if (!monthThursdayIds.includes(selectedThursdayId)) {
      setSelectedThursdayId(monthThursdayIds[0] || buildRafiqatPeriodId(selectedMonthKey, 'phase1_thursday'));
    }
  }, [monthThursdayIds, selectedThursdayId, selectedMonthKey]);

  const activePeriodId = useMemo(() => {
    if (activePhaseKey === 'phase1_thursday') {
      return selectedThursdayId && monthThursdayIds.includes(selectedThursdayId)
        ? selectedThursdayId
        : monthThursdayIds[0] || buildRafiqatPeriodId(selectedMonthKey, 'phase1_thursday');
    }
    return buildRafiqatPeriodId(selectedMonthKey, activePhaseKey);
  }, [activePhaseKey, selectedThursdayId, monthThursdayIds, selectedMonthKey]);

  const activePeriod = useMemo(
    () => getOrCreatePeriodRecordById(draftConfig, activePeriodId, selectedMonthKey, activePhaseKey, defaultDate || getTodayISO()),
    [draftConfig, activePeriodId, selectedMonthKey, activePhaseKey, defaultDate]
  );

  // =====================================================================
  // Single Source of Truth: Canonical Active Thursday Challenges (Mishkat)
  // =====================================================================
  const activeTrackChallenges = useMemo(() => {
    return (challenges || []).filter(
      ch =>
        ch &&
        !ch.archived &&
        !ch.isArchived &&
        ch.status !== 'archived' &&
        (!ch.trackId || ch.trackId === trackId)
    );
  }, [challenges, trackId]);

  const monthThursdayChallenges = useMemo(() => {
    const inMonth = activeTrackChallenges.filter(
      ch => getChallengeHijriMonthKey(ch) === selectedMonthKey
    );
    return inMonth.length > 0 ? inMonth : activeTrackChallenges;
  }, [activeTrackChallenges, selectedMonthKey]);

  const activeCanonicalChallenge: Challenge | null = useMemo(() => {
    if (monthThursdayChallenges.length === 0) return null;
    return (
      monthThursdayChallenges.find(ch => ch.id === selectedChallengeId) ||
      monthThursdayChallenges.find(ch => ch.type === 'thursday_challenge') ||
      monthThursdayChallenges[0] ||
      null
    );
  }, [monthThursdayChallenges, selectedChallengeId]);

  const isCanonicalThursdayMode =
    activePhaseKey === 'phase1_thursday' && Boolean(activeCanonicalChallenge);

  const canonicalCriteria = useMemo(
    () => (activeCanonicalChallenge ? mapChallengeTasksToCriteria(activeCanonicalChallenge) : []),
    [activeCanonicalChallenge]
  );

  const periodCriteria = useMemo(
    () => getEffectiveCriteriaByPeriodId(draftConfig, activePeriodId, activePhaseKey),
    [draftConfig, activePeriodId, activePhaseKey]
  );

  const activeCriteria = isCanonicalThursdayMode ? canonicalCriteria : periodCriteria;

  const maxPointsPerStudent = useMemo(
    () => (isCanonicalThursdayMode ? THURSDAY_STUDENT_POINT_CAP : getPhasePointCap(activePhaseKey)),
    [isCanonicalThursdayMode, activePhaseKey]
  );

  // Local smooth text inputs for canonical Thursday title/idea (committed on blur / enter)
  const [canonicalMetaDraft, setCanonicalMetaDraft] = useState<{ title: string; idea: string }>({
    title: '',
    idea: ''
  });
  useEffect(() => {
    if (activeCanonicalChallenge) {
      setCanonicalMetaDraft({
        title: activeCanonicalChallenge.title || '',
        idea: activeCanonicalChallenge.description || ''
      });
    }
  }, [activeCanonicalChallenge?.id, activeCanonicalChallenge?.title, activeCanonicalChallenge?.description]);

  const studioPeriodKey = isCanonicalThursdayMode && activeCanonicalChallenge
    ? activeCanonicalChallenge.id
    : activeView === 'leaderboard'
      ? `${selectedMonthKey}::leaderboard`
      : activePeriodId;
  const canonicalStudioPeriodKey = useMemo(
    () => buildHonorCardPeriodKey(trackId, studioPeriodKey),
    [trackId, studioPeriodKey]
  );
  const canonicalStudioPresetKey = useMemo(
    () => buildHonorCardGlobalPresetKey(trackId),
    [trackId]
  );

  // Strict Mishkat, Active Circle & Monthly Enrollment Isolation + Cross-Track Quarantine
  const { eligibleStudents, activeMishkatCircles, quarantinedEntries } = useMemo(
    () =>
      partitionRafiqatRoster({
        mishkatTrackId: trackId,
        selectedMonthKey,
        allStudents,
        circles,
        tracks,
        settings,
        periodScores: activePeriod.studentScores
      }),
    [trackId, selectedMonthKey, allStudents, circles, tracks, settings, activePeriod.studentScores]
  );

  const eligibleStudentIds = useMemo(
    () => new Set(eligibleStudents.map(s => s.id)),
    [eligibleStudents]
  );

  const effectiveCircleFilter =
    circleFilter !== 'all' && activeMishkatCircles.some(c => c.id === circleFilter)
      ? circleFilter
      : 'all';

  const filteredStudents = useMemo(() => {
    return eligibleStudents.filter(st => {
      if (effectiveCircleFilter !== 'all' && st.circleId !== effectiveCircleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hitName = st.name.toLowerCase().includes(q);
        const hitCode = (st.code || '').toLowerCase().includes(q);
        const hitPartner = (st.partnerStudentName || '').toLowerCase().includes(q);
        if (!hitName && !hitCode && !hitPartner) return false;
      }
      return true;
    });
  }, [eligibleStudents, effectiveCircleFilter, searchQuery]);

  const allMonthPairs = useMemo(
    () => buildRafiqatPairs(eligibleStudents, activeMishkatCircles, draftConfig.replacementPairs || []),
    [eligibleStudents, activeMishkatCircles, draftConfig.replacementPairs]
  );

  const pairs = useMemo(() => {
    const filteredIds = new Set(filteredStudents.map(s => s.id));
    if (effectiveCircleFilter === 'all' && !searchQuery.trim()) {
      return allMonthPairs;
    }
    return allMonthPairs.filter(
      p => filteredIds.has(p.studentA.id) || (p.studentB && filteredIds.has(p.studentB.id))
    );
  }, [allMonthPairs, filteredStudents, effectiveCircleFilter, searchQuery]);

  // Scoped Mishkat attendance records ONLY (never cross-track!)
  const scopedAttendance = useMemo(() => {
    return (attendanceRecords || []).filter(
      a => a && eligibleStudentIds.has(a.studentId)
    );
  }, [attendanceRecords, eligibleStudentIds]);

  // Live canonical Thursday submission map keyed by studentId (ZERO dual storage!)
  const canonicalSubmissionByStudent = useMemo(() => {
    const map = new Map<string, StudentChallengeSubmission>();
    if (!activeCanonicalChallenge) return map;
    (studentChallengeSubmissions || []).forEach(sub => {
      if (!sub || sub.challengeId !== activeCanonicalChallenge.id) return;
      if (!eligibleStudentIds.has(sub.studentId)) return;
      const prev = map.get(sub.studentId);
      const prevTs = Date.parse(prev?.updatedAt || prev?.evaluatedAt || '') || 0;
      const nextTs = Date.parse(sub.updatedAt || sub.evaluatedAt || '') || 0;
      if (!prev || nextTs >= prevTs) {
        map.set(sub.studentId, sub);
      }
    });
    return map;
  }, [activeCanonicalChallenge, studentChallengeSubmissions, eligibleStudentIds]);

  // Live canonical Thursday scores derived DIRECTLY from StudentChallengeSubmission[] + in-memory attendance sync
  const canonicalThursdayScores = useMemo(() => {
    if (!activeCanonicalChallenge) return {} as Record<string, Record<string, RafiqatStudentRuleScore>>;
    const base = deriveStudentScoresFromSubmissions({
      challenge: activeCanonicalChallenge,
      criteria: canonicalCriteria,
      submissions: studentChallengeSubmissions,
      eligibleStudentIds
    });
    return overlayAttendanceOntoChallengeScores({
      challenge: activeCanonicalChallenge,
      criteria: canonicalCriteria,
      baseScores: base,
      students: eligibleStudents,
      attendanceRecords: scopedAttendance
    });
  }, [activeCanonicalChallenge, canonicalCriteria, studentChallengeSubmissions, eligibleStudentIds, eligibleStudents, scopedAttendance]);

  const activeStudentScores = isCanonicalThursdayMode
    ? canonicalThursdayScores
    : (activePeriod.studentScores || {});

  const getStudentTotalForActive = (studentId: string): number => {
    if (isCanonicalThursdayMode && activeCanonicalChallenge) {
      return computeCanonicalStudentTotal({
        challenge: activeCanonicalChallenge,
        criteria: canonicalCriteria,
        studentScoreMap: canonicalThursdayScores[studentId],
        submission: canonicalSubmissionByStudent.get(studentId),
        cap: THURSDAY_STUDENT_POINT_CAP
      });
    }
    return computeStudentPeriodTotal(activePeriod, activeCriteria, studentId, activePhaseKey);
  };

  // =====================================================================
  // Live Weekly Pair Totals (Active Hijri Week):
  // Thursday (cap 60/student -> 120/pair) + Sun–Wed (cap 40/student -> 80/pair)
  // = 100/student or 200/pair max. Always live-synced from canonical Thursday.
  // =====================================================================
  const weeklyPairedThursdayContext = useMemo(() => {
    if (isCanonicalThursdayMode && activeCanonicalChallenge) {
      return {
        mode: 'canonical' as const,
        challenge: activeCanonicalChallenge,
        criteria: canonicalCriteria,
        scores: canonicalThursdayScores,
        subMap: canonicalSubmissionByStudent,
        dateIso: activeCanonicalChallenge.startDate
      };
    }

    if (activePhaseKey !== 'phase1_thursday' && monthThursdayChallenges.length > 0) {
      const start = activePeriod.startDate || '';
      const end = activePeriod.endDate || start;
      let matched = monthThursdayChallenges.find(ch => {
        const d = ch.startDate || '';
        return Boolean(d && start && d >= start && d <= end);
      });
      if (!matched && start) {
        const targetMs = Date.parse(start);
        if (!Number.isNaN(targetMs)) {
          let bestDist = Infinity;
          monthThursdayChallenges.forEach(ch => {
            const dMs = Date.parse(ch.startDate || '');
            if (Number.isNaN(dMs)) return;
            const dist = Math.abs(dMs - targetMs);
            if (dist <= 7 * 86400000 && dist < bestDist) {
              bestDist = dist;
              matched = ch;
            }
          });
        }
      }
      const chosen =
        matched ||
        activeCanonicalChallenge ||
        monthThursdayChallenges.find(ch => ch.type === 'thursday_challenge') ||
        monthThursdayChallenges[0];
      if (chosen) {
        const crits = mapChallengeTasksToCriteria(chosen);
        const base = deriveStudentScoresFromSubmissions({
          challenge: chosen,
          criteria: crits,
          submissions: studentChallengeSubmissions,
          eligibleStudentIds
        });
        const scores = overlayAttendanceOntoChallengeScores({
          challenge: chosen,
          criteria: crits,
          baseScores: base,
          students: eligibleStudents,
          attendanceRecords: scopedAttendance
        });
        const subMap = new Map<string, StudentChallengeSubmission>();
        (studentChallengeSubmissions || []).forEach(sub => {
          if (sub && sub.challengeId === chosen.id && eligibleStudentIds.has(sub.studentId)) {
            subMap.set(sub.studentId, sub);
          }
        });
        return {
          mode: 'canonical' as const,
          challenge: chosen,
          criteria: crits,
          scores,
          subMap,
          dateIso: chosen.startDate
        };
      }
    }

    const legacyPid =
      activePhaseKey === 'phase1_thursday'
        ? activePeriodId
        : monthThursdayIds[0] || buildRafiqatPeriodId(selectedMonthKey, 'phase1_thursday');
    const legacyRec =
      activePhaseKey === 'phase1_thursday'
        ? activePeriod
        : draftConfig.periods?.[legacyPid];
    const legacyCrits = getEffectiveCriteriaByPeriodId(draftConfig, legacyPid, 'phase1_thursday');
    return {
      mode: 'legacy' as const,
      rec: legacyRec,
      criteria: legacyCrits,
      dateIso: legacyRec?.thursdayDate || legacyRec?.startDate
    };
  }, [
    isCanonicalThursdayMode,
    activeCanonicalChallenge,
    canonicalCriteria,
    canonicalThursdayScores,
    canonicalSubmissionByStudent,
    activePhaseKey,
    monthThursdayChallenges,
    activePeriod,
    activePeriodId,
    studentChallengeSubmissions,
    eligibleStudentIds,
    eligibleStudents,
    scopedAttendance,
    monthThursdayIds,
    selectedMonthKey,
    draftConfig
  ]);

  const weeklyPairedSunWedContext = useMemo(() => {
    const phaseKey: Exclude<RafiqatPhaseKey, 'phase1_thursday'> =
      activePhaseKey !== 'phase1_thursday'
        ? activePhaseKey
        : resolvePairedSunWedPhaseKey(
            draftConfig,
            selectedMonthKey,
            weeklyPairedThursdayContext.dateIso
          );
    const pid = buildRafiqatPeriodId(selectedMonthKey, phaseKey);
    const rec = activePhaseKey !== 'phase1_thursday' ? activePeriod : draftConfig.periods?.[pid];
    const crits = getEffectiveCriteriaForPeriod(draftConfig, selectedMonthKey, phaseKey);
    const phaseMeta = RAFIQAT_PHASES.find(p => p.key === phaseKey);
    return {
      phaseKey,
      label: phaseMeta?.shortLabel || 'الأحد–الأربعاء',
      rec,
      criteria: crits
    };
  }, [activePhaseKey, activePeriod, draftConfig, selectedMonthKey, weeklyPairedThursdayContext.dateIso]);

  const getStudentWeeklyThursday = (studentId: string): number => {
    if (weeklyPairedThursdayContext.mode === 'canonical') {
      return computeCanonicalStudentTotal({
        challenge: weeklyPairedThursdayContext.challenge,
        criteria: weeklyPairedThursdayContext.criteria,
        studentScoreMap: weeklyPairedThursdayContext.scores[studentId],
        submission: weeklyPairedThursdayContext.subMap.get(studentId),
        cap: THURSDAY_POINT_CAP
      });
    }
    return computeStudentPeriodTotal(
      weeklyPairedThursdayContext.rec,
      weeklyPairedThursdayContext.criteria,
      studentId,
      'phase1_thursday'
    );
  };

  const getStudentWeeklySunWed = (studentId: string): number =>
    computeStudentPeriodTotal(
      weeklyPairedSunWedContext.rec,
      weeklyPairedSunWedContext.criteria,
      studentId,
      weeklyPairedSunWedContext.phaseKey
    );

  const getWeeklyPairBreakdownFor = (pair: { studentA: Student; studentB?: Student | null }) =>
    resolveWeeklyPairBreakdown({
      studentAId: pair.studentA.id,
      studentBId: pair.studentB?.id,
      getThursdayTotal: getStudentWeeklyThursday,
      getSunWedTotal: getStudentWeeklySunWed,
      thursdayCap: THURSDAY_POINT_CAP,
      sunWedCap: WEEKDAY_POINT_CAP
    });

  // Automatic, silent, idempotent Attendance-to-Challenges sync for Weeks 2–4 (legacy period records)
  useEffect(() => {
    if (isCanonicalThursdayMode) return;
    if (activePeriod.finalized) return;
    if (eligibleStudents.length === 0) return;

    const result = syncAttendanceIntoRafiqatPeriod({
      trackId,
      period: activePeriod,
      criteria: periodCriteria,
      students: eligibleStudents,
      attendanceRecords: scopedAttendance,
      startDate: activePeriod.startDate,
      endDate: activePeriod.endDate
    });

    if (result.hasChanges) {
      const now = new Date().toISOString();
      setDraftConfig(prev => ({
        ...prev,
        periods: {
          ...prev.periods,
          [activePeriodId]: {
            ...result.nextPeriod,
            criteriaSnapshot: periodCriteria,
            updatedAt: now
          }
        },
        updatedAt: now
      }));
    }
  }, [
    isCanonicalThursdayMode,
    trackId,
    activePeriodId,
    activePeriod.startDate,
    activePeriod.endDate,
    activePeriod.finalized,
    eligibleStudents,
    scopedAttendance,
    periodCriteria
  ]);

  const mutateActivePeriod = (updater: (rec: RafiqatPeriodRecord) => RafiqatPeriodRecord) => {
    const now = new Date().toISOString();
    setDraftConfig(prev => {
      const current = getOrCreatePeriodRecordById(prev, activePeriodId, selectedMonthKey, activePhaseKey, defaultDate || getTodayISO());
      const nextRec = updater(current);
      return {
        ...prev,
        periods: {
          ...prev.periods,
          [activePeriodId]: {
            ...nextRec,
            criteriaSnapshot: nextRec.finalized
              ? nextRec.criteriaSnapshot
              : nextRec.criteriaSnapshot?.length > 0
                ? nextRec.criteriaSnapshot
                : getEffectiveCriteriaByPeriodId(prev, activePeriodId, activePhaseKey),
            updatedAt: now
          }
        },
        updatedAt: now
      };
    });
    setIsDirty(true);
    setFeedback(null);
  };

  /** Non-destructively detaches a quarantined cross-track entry from this challenge period ONLY. */
  const handleQuarantineDetach = (studentId: string) => {
    mutateActivePeriod(rec => {
      const nextScores = { ...(rec.studentScores || {}) };
      delete nextScores[studentId];
      const nextRegistry = { ...(rec.syncRegistry || {}) };
      Object.keys(nextRegistry).forEach(k => {
        if (k.includes(`::${studentId}::`)) {
          delete nextRegistry[k];
        }
      });
      return {
        ...rec,
        studentScores: nextScores,
        syncRegistry: nextRegistry
      };
    });
  };

  const persistCanonicalChallengeTasks = async (nextCriteria: RafiqatCriterion[]) => {
    if (!activeCanonicalChallenge || !onUpdateChallenge) return;
    const nextTasks = mapCriteriaToChallengeTasks(nextCriteria);
    const tasksSum = nextTasks.reduce((s, t) => s + Math.max(0, Number(t.maxPoints ?? t.points ?? 0)), 0);
    const earlyTask = nextTasks.find(
      t => t.syncSource === 'attendance_early_prep' || String(t.name || '').includes('المبكر')
    );
    await onUpdateChallenge(activeCanonicalChallenge.id, {
      tasks: nextTasks,
      maxTotalPoints: tasksSum > 0 ? Math.min(THURSDAY_STUDENT_POINT_CAP, tasksSum) : activeCanonicalChallenge.maxTotalPoints,
      ...(earlyTask ? { earlyPrepPoints: earlyTask.maxPoints ?? earlyTask.points } : {})
    });
  };

  const persistCanonicalStudentScores = async (
    studentId: string,
    nextStudentMap: Record<string, RafiqatStudentRuleScore>
  ) => {
    if (!activeCanonicalChallenge || !onSaveChallengeSubmission) return;
    const studentObj = eligibleStudents.find(s => s.id === studentId);
    if (!studentObj) return;
    const dateIso = activeCanonicalChallenge.startDate || defaultDate || getTodayISO();
    const payload = buildCanonicalSubmissionFromScores({
      challenge: activeCanonicalChallenge,
      criteria: canonicalCriteria,
      student: studentObj,
      studentScoreMap: nextStudentMap,
      existingSub: canonicalSubmissionByStudent.get(studentId),
      trackId,
      hijriDate: dateIso,
      hijriDateLabel: formatHijriDisplay(dateIso)
    });
    await onSaveChallengeSubmission(payload);
  };

  const handleToggleRule = (studentId: string, criterion: RafiqatCriterion) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;
    const now = new Date().toISOString();

    if (isCanonicalThursdayMode && activeCanonicalChallenge && onSaveChallengeSubmission) {
      const stMap = { ...(canonicalThursdayScores[studentId] || {}) };
      const existing = stMap[criterion.ruleKey];
      const nextCompleted = !(existing?.completed && (existing.points ?? 0) > 0);
      const isSyncedRule = criterion.syncSource && criterion.syncSource !== 'none';
      stMap[criterion.ruleKey] = {
        ruleKey: criterion.ruleKey,
        points: nextCompleted ? criterion.maxPoints : 0,
        completed: nextCompleted,
        source: existing?.source === 'attendance_sync' && !isSyncedRule ? existing.source : 'manual',
        manualOverride: Boolean(isSyncedRule),
        syncedAttendanceId: existing?.syncedAttendanceId,
        syncedDate: existing?.syncedDate,
        updatedAt: now
      };
      void persistCanonicalStudentScores(studentId, stMap);
      return;
    }

    mutateActivePeriod(rec => {
      const stMap = { ...(rec.studentScores[studentId] || {}) };
      const existing = stMap[criterion.ruleKey];
      const nextCompleted = !(existing?.completed && (existing.points ?? 0) > 0);
      const isSyncedRule = criterion.syncSource && criterion.syncSource !== 'none';

      stMap[criterion.ruleKey] = {
        ruleKey: criterion.ruleKey,
        points: nextCompleted ? criterion.maxPoints : 0,
        completed: nextCompleted,
        source: existing?.source === 'attendance_sync' && !isSyncedRule ? existing.source : 'manual',
        manualOverride: Boolean(isSyncedRule),
        syncedAttendanceId: existing?.syncedAttendanceId,
        syncedDate: existing?.syncedDate,
        updatedAt: now
      };

      return {
        ...rec,
        studentScores: {
          ...rec.studentScores,
          [studentId]: stMap
        }
      };
    });
  };

  const handleSetRulePoints = (studentId: string, criterion: RafiqatCriterion, rawValue: number) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;
    const clamped = Math.min(criterion.maxPoints, Math.max(0, Number.isFinite(rawValue) ? rawValue : 0));
    const now = new Date().toISOString();

    if (isCanonicalThursdayMode && activeCanonicalChallenge && onSaveChallengeSubmission) {
      const stMap = { ...(canonicalThursdayScores[studentId] || {}) };
      const existing = stMap[criterion.ruleKey];
      const isSyncedRule = criterion.syncSource && criterion.syncSource !== 'none';
      stMap[criterion.ruleKey] = {
        ruleKey: criterion.ruleKey,
        points: clamped,
        completed: clamped > 0,
        source: 'manual',
        manualOverride: Boolean(isSyncedRule),
        syncedAttendanceId: existing?.syncedAttendanceId,
        syncedDate: existing?.syncedDate,
        updatedAt: now
      };
      void persistCanonicalStudentScores(studentId, stMap);
      return;
    }

    mutateActivePeriod(rec => {
      const stMap = { ...(rec.studentScores[studentId] || {}) };
      const existing = stMap[criterion.ruleKey];
      const isSyncedRule = criterion.syncSource && criterion.syncSource !== 'none';
      stMap[criterion.ruleKey] = {
        ruleKey: criterion.ruleKey,
        points: clamped,
        completed: clamped > 0,
        source: 'manual',
        manualOverride: Boolean(isSyncedRule),
        syncedAttendanceId: existing?.syncedAttendanceId,
        syncedDate: existing?.syncedDate,
        updatedAt: now
      };
      return {
        ...rec,
        studentScores: {
          ...rec.studentScores,
          [studentId]: stMap
        }
      };
    });
  };

  const handleReleaseOverride = (studentId: string, criterion: RafiqatCriterion) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;

    if (isCanonicalThursdayMode && activeCanonicalChallenge && onSaveChallengeSubmission) {
      const stMap = { ...(canonicalThursdayScores[studentId] || {}) };
      if (stMap[criterion.ruleKey]) {
        stMap[criterion.ruleKey] = {
          ...stMap[criterion.ruleKey],
          manualOverride: false
        };
      }
      const studentObj = eligibleStudents.find(s => s.id === studentId);
      if (!studentObj) return;
      const reSynced = overlayAttendanceOntoChallengeScores({
        challenge: activeCanonicalChallenge,
        criteria: canonicalCriteria,
        baseScores: { [studentId]: stMap },
        students: [studentObj],
        attendanceRecords: scopedAttendance
      });
      void persistCanonicalStudentScores(studentId, reSynced[studentId] || stMap);
      return;
    }

    mutateActivePeriod(rec => {
      const stMap = { ...(rec.studentScores[studentId] || {}) };
      if (stMap[criterion.ruleKey]) {
        stMap[criterion.ruleKey] = {
          ...stMap[criterion.ruleKey],
          manualOverride: false
        };
      }
      const nextPeriod = {
        ...rec,
        studentScores: { ...rec.studentScores, [studentId]: stMap }
      };
      const studentObj = eligibleStudents.find(s => s.id === studentId);
      if (!studentObj) return nextPeriod;
      return syncAttendanceIntoRafiqatPeriod({
        trackId,
        period: nextPeriod,
        criteria: activeCriteria,
        students: [studentObj],
        attendanceRecords: scopedAttendance,
        startDate: rec.startDate,
        endDate: rec.endDate
      }).nextPeriod;
    });
  };

  const handleToggleFinalize = () => {
    mutateActivePeriod(rec => ({
      ...rec,
      finalized: !rec.finalized,
      finalizedAt: !rec.finalized ? new Date().toISOString() : undefined,
      criteriaSnapshot: !rec.finalized ? activeCriteria : rec.criteriaSnapshot
    }));
  };

  const templateField: 'phase1Criteria' | 'phase2Criteria' =
    activePhaseKey === 'phase1_thursday' ? 'phase1Criteria' : 'phase2Criteria';

  const isEditingThursdayIndependent = activePhaseKey === 'phase1_thursday';

  const handleSaveCriterionEdit = (id: string) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;
    const cleanLabel = editingCriterionDraft.label.trim();
    if (!cleanLabel) return;
    const pts = Math.max(0, Number(editingCriterionDraft.maxPoints) || 0);
    const now = new Date().toISOString();

    if (isCanonicalThursdayMode) {
      const nextCrits = canonicalCriteria.map(c =>
        c.id === id
          ? {
              ...c,
              label: cleanLabel,
              maxPoints: pts,
              syncSource: editingCriterionDraft.syncSource,
              updatedAt: now
            }
          : c
      );
      void persistCanonicalChallengeTasks(nextCrits);
      setEditingCriterionId(null);
      return;
    }

    if (isEditingThursdayIndependent) {
      mutateActivePeriod(rec => ({
        ...rec,
        criteriaSnapshot: (rec.criteriaSnapshot || activeCriteria).map(c =>
          c.id === id
            ? {
                ...c,
                label: cleanLabel,
                maxPoints: pts,
                syncSource: editingCriterionDraft.syncSource,
                updatedAt: now
              }
            : c
        )
      }));
    } else {
      setDraftConfig(prev => ({
        ...prev,
        [templateField]: prev[templateField].map(c =>
          c.id === id
            ? {
                ...c,
                label: cleanLabel,
                maxPoints: pts,
                syncSource: editingCriterionDraft.syncSource,
                updatedAt: now
              }
            : c
        ),
        updatedAt: now
      }));
      setIsDirty(true);
    }
    setEditingCriterionId(null);
  };

  const handleArchiveCriterion = (id: string) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;
    const now = new Date().toISOString();

    if (isCanonicalThursdayMode) {
      const nextCrits = canonicalCriteria.filter(c => c.id !== id);
      void persistCanonicalChallengeTasks(nextCrits);
      return;
    }

    if (isEditingThursdayIndependent) {
      mutateActivePeriod(rec => ({
        ...rec,
        criteriaSnapshot: (rec.criteriaSnapshot || activeCriteria).map(c =>
          c.id === id ? { ...c, archived: true, updatedAt: now } : c
        )
      }));
    } else {
      setDraftConfig(prev => ({
        ...prev,
        [templateField]: prev[templateField].map(c =>
          c.id === id ? { ...c, archived: true, updatedAt: now } : c
        ),
        updatedAt: now
      }));
      setIsDirty(true);
    }
  };

  const handleAddCriterion = () => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;
    const cleanLabel = newCriterionDraft.label.trim();
    if (!cleanLabel) return;
    const pts = Math.max(0, Number(newCriterionDraft.maxPoints) || 0);
    const now = new Date().toISOString();
    const ruleKey = `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const nextItem: RafiqatCriterion = {
      id: ruleKey,
      ruleKey,
      label: cleanLabel,
      maxPoints: pts,
      syncSource: newCriterionDraft.syncSource,
      archived: false,
      isDefault: false,
      updatedAt: now
    };

    if (isCanonicalThursdayMode) {
      void persistCanonicalChallengeTasks([...canonicalCriteria, nextItem]);
      setNewCriterionDraft({ label: '', maxPoints: '5', syncSource: 'none' });
      setShowAddCriterionRow(false);
      return;
    }

    if (isEditingThursdayIndependent) {
      mutateActivePeriod(rec => ({
        ...rec,
        criteriaSnapshot: [...(rec.criteriaSnapshot || activeCriteria), nextItem]
      }));
    } else {
      setDraftConfig(prev => ({
        ...prev,
        [templateField]: [...prev[templateField], nextItem],
        updatedAt: now
      }));
      setIsDirty(true);
    }
    setNewCriterionDraft({ label: '', maxPoints: '5', syncSource: 'none' });
    setShowAddCriterionRow(false);
  };

  const handleCreateIndependentThursday = async () => {
    const iso = newThursdayIso || getTodayISO();
    if (onCreateChallenge) {
      const defaultTasks = mapCriteriaToChallengeTasks(draftConfig.phase1Criteria);
      const tasksSum = defaultTasks.reduce((s, t) => s + Math.max(0, Number(t.maxPoints ?? t.points ?? 0)), 0);
      const created = await onCreateChallenge({
        trackId,
        title: newThursdayTitle.trim() || `تحدي الخميس ${formatHijriDisplay(iso)}`,
        type: 'thursday_challenge',
        description: newThursdayIdea.trim(),
        startDate: iso,
        endDate: iso,
        maxTotalPoints: tasksSum > 0 ? Math.min(THURSDAY_STUDENT_POINT_CAP, tasksSum) : THURSDAY_STUDENT_POINT_CAP,
        earlyPrepPoints: 5,
        includesPeerReview: true,
        tasks: defaultTasks
      });
      if (created?.id && onSelectChallenge) {
        onSelectChallenge(created.id);
      }
      setNewThursdayTitle('');
      setNewThursdayIdea('');
      setShowNewThursdayForm(false);
      return;
    }

    const newRec = createIndependentThursdayPeriod({
      monthKey: selectedMonthKey,
      thursdayIso: iso,
      title: newThursdayTitle,
      idea: newThursdayIdea
    });
    const now = new Date().toISOString();
    setDraftConfig(prev => ({
      ...prev,
      periods: {
        ...prev.periods,
        [newRec.periodId]: prev.periods?.[newRec.periodId] || newRec
      },
      updatedAt: now
    }));
    setSelectedThursdayId(newRec.periodId);
    setNewThursdayTitle('');
    setNewThursdayIdea('');
    setShowNewThursdayForm(false);
    setIsDirty(true);
  };

  const handleCopyPreviousThursdayDraft = (sourceId: string) => {
    if (!isCanonicalThursdayMode && activePeriod.finalized) return;

    if (isCanonicalThursdayMode && activeCanonicalChallenge) {
      const sourceCh = activeTrackChallenges.find(ch => ch.id === sourceId);
      const sourceCriteria = sourceCh
        ? mapChallengeTasksToCriteria(sourceCh)
        : (draftConfig.periods?.[sourceId]?.criteriaSnapshot || []);
      if (sourceCriteria.length === 0) return;
      const cloned = cloneCriteriaAsDraft(sourceCriteria);
      void persistCanonicalChallengeTasks(cloned);
      setShowCopyDraftPicker(false);
      setFeedback({
        type: 'success',
        message: 'تم نسخ بنود الخميس السابق إلى هذا التحدي فوراً ✓'
      });
      return;
    }

    const sourceRec = draftConfig.periods?.[sourceId];
    if (!sourceRec || !Array.isArray(sourceRec.criteriaSnapshot)) return;
    const cloned = cloneCriteriaAsDraft(sourceRec.criteriaSnapshot);
    mutateActivePeriod(rec => ({
      ...rec,
      criteriaSnapshot: cloned
    }));
    setShowCopyDraftPicker(false);
    setFeedback({
      type: 'success',
      message: 'تم نسخ بنود الخميس السابق كمسودة مستقلة قابلة للتعديل ✓'
    });
  };

  const handleAddReplacementPair = () => {
    if (!repStudentAId || !repStudentBId || repStudentAId === repStudentBId) return;
    const now = new Date().toISOString();
    const newPair: RafiqatReplacementPair = {
      id: `rp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      studentAId: repStudentAId,
      studentBId: repStudentBId,
      label: repLabel.trim() || 'ثنائية بديلة مؤقتة',
      isPrimary: repIsPrimary,
      createdAt: now
    };
    setDraftConfig(prev => ({
      ...prev,
      replacementPairs: [...(prev.replacementPairs || []), newPair],
      updatedAt: now
    }));
    setRepStudentAId('');
    setRepStudentBId('');
    setRepLabel('');
    setRepIsPrimary(false);
    setShowAddReplacementForm(false);
    setIsDirty(true);
    setFeedback({
      type: 'success',
      message: 'تمت إضافة الثنائية البديلة وتضمينها في التحدي وبطاقات التكريم ✓'
    });
  };

  const handleRemoveReplacementPair = (replacementId: string) => {
    const now = new Date().toISOString();
    setDraftConfig(prev => ({
      ...prev,
      replacementPairs: (prev.replacementPairs || []).filter(rp => rp.id !== replacementId),
      updatedAt: now
    }));
    setIsDirty(true);
  };

  const handleSaveHonorCardConfig = async (
    cfg: RafiqatHonorCardConfig,
    scope: 'global' | 'period',
    targetKey?: string
  ) => {
    const now = new Date().toISOString();
    const cleanedCfg: RafiqatHonorCardConfig = stripRafiqatUndefinedDeep({
      ...cfg,
      presetId: scope === 'global' ? (targetKey || canonicalStudioPresetKey) : cfg.presetId,
      updatedAt: now
    });
    const periodMapKey = targetKey || canonicalStudioPeriodKey;

    const mergedPeriodCards = {
      ...(persistedConfig.honorCardConfigsByPeriod || {}),
      ...(draftConfig.honorCardConfigsByPeriod || {}),
      ...(scope === 'period' ? { [periodMapKey]: cleanedCfg } : {})
    };

    const nextConfig: RafiqatAlUnsConfig = stripRafiqatUndefinedDeep({
      ...draftConfig,
      ...(scope === 'period'
        ? {
            honorCardConfigsByPeriod: mergedPeriodCards
          }
        : {
            honorCardConfig: cleanedCfg,
            ...(Object.keys(mergedPeriodCards).length > 0
              ? { honorCardConfigsByPeriod: mergedPeriodCards }
              : {})
          }),
      updatedAt: now
    });

    setDraftConfig(nextConfig);
    const res = await onUpdateSettings({ rafiqatAlUns: nextConfig }, true);
    if (res && !res.cloudSynced && !res.queuedOffline && res.error) {
      throw new Error(res.error);
    }
  };

  const handleSaveToCloud = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const cleaned = stripRafiqatUndefinedDeep({
        ...draftConfig,
        updatedAt: new Date().toISOString()
      });
      const res = await onUpdateSettings({ rafiqatAlUns: cleaned }, true);
      if (res?.cloudSynced) {
        setIsDirty(false);
        setFeedback({
          type: 'success',
          message: 'تم حفظ بيانات «رفيقتا الأُنس» بنجاح ✓'
        });
      } else if (res?.queuedOffline) {
        setIsDirty(false);
        setFeedback({
          type: 'success',
          message: 'تم الحفظ محلياً وسيتم التزامن سحابياً فور عودة الاتصال.'
        });
      } else {
        setFeedback({
          type: 'error',
          message: res?.error
            ? `تعذّر الحفظ في Firestore: ${res.error}`
            : 'تعذّر الحفظ السحابي. يُرجى المحاولة مجدداً.'
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message ? `خطأ أثناء الحفظ: ${err.message}` : 'حدث خطأ غير متوقع أثناء الحفظ.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Monthly Leaderboard strictly using eligible Mishkat students across live canonical Thursday challenges + Weeks 2–4!
  const monthlyLeaderboard = useMemo(() => {
    const useCanonicalThursdays = monthThursdayChallenges.length > 0;

    const canonicalThursdayEntries = useCanonicalThursdays
      ? monthThursdayChallenges.map(ch => {
          const crits = mapChallengeTasksToCriteria(ch);
          const base = deriveStudentScoresFromSubmissions({
            challenge: ch,
            criteria: crits,
            submissions: studentChallengeSubmissions,
            eligibleStudentIds
          });
          const scores = overlayAttendanceOntoChallengeScores({
            challenge: ch,
            criteria: crits,
            baseScores: base,
            students: eligibleStudents,
            attendanceRecords: scopedAttendance
          });
          const subMap = new Map<string, StudentChallengeSubmission>();
          (studentChallengeSubmissions || []).forEach(sub => {
            if (sub && sub.challengeId === ch.id && eligibleStudentIds.has(sub.studentId)) {
              subMap.set(sub.studentId, sub);
            }
          });
          return { challenge: ch, crits, scores, subMap, maxPts: THURSDAY_STUDENT_POINT_CAP };
        })
      : [];

    const legacyThursdaySnapshots = !useCanonicalThursdays
      ? monthThursdayIds.map(pid => {
          const rec = draftConfig.periods?.[pid];
          const crits = getEffectiveCriteriaByPeriodId(draftConfig, pid, 'phase1_thursday');
          return {
            phaseKey: 'phase1_thursday' as RafiqatPhaseKey,
            rec,
            crits,
            maxPts: getPhasePointCap('phase1_thursday')
          };
        })
      : [];

    const weekSnapshots = RAFIQAT_PHASES.filter(p => p.key !== 'phase1_thursday').map(phase => {
      const pid = buildRafiqatPeriodId(selectedMonthKey, phase.key);
      const rec = draftConfig.periods?.[pid];
      const crits = getEffectiveCriteriaForPeriod(draftConfig, selectedMonthKey, phase.key);
      return {
        phaseKey: phase.key,
        rec,
        crits,
        maxPts: getPhasePointCap(phase.key)
      };
    });

    const totalPossiblePerStudent =
      (useCanonicalThursdays
        ? canonicalThursdayEntries.reduce((s, e) => s + e.maxPts, 0)
        : legacyThursdaySnapshots.reduce((s, p) => s + p.maxPts, 0)) +
      weekSnapshots.reduce((s, p) => s + p.maxPts, 0);

    const individualRows = eligibleStudents
      .map(st => {
        const byPhase: Record<RafiqatPhaseKey, number> = {
          phase1_thursday: 0,
          phase2_week2: 0,
          phase2_week3: 0,
          phase2_week4: 0
        };
        let total = 0;

        if (useCanonicalThursdays) {
          canonicalThursdayEntries.forEach(({ challenge, crits, scores, subMap }) => {
            const pts = computeCanonicalStudentTotal({
              challenge,
              criteria: crits,
              studentScoreMap: scores[st.id],
              submission: subMap.get(st.id),
              cap: THURSDAY_STUDENT_POINT_CAP
            });
            byPhase.phase1_thursday += pts;
            total += pts;
          });
        } else {
          legacyThursdaySnapshots.forEach(({ rec, crits }) => {
            const pts = computeStudentPeriodTotal(rec, crits, st.id, 'phase1_thursday');
            byPhase.phase1_thursday += pts;
            total += pts;
          });
        }

        weekSnapshots.forEach(({ phaseKey, rec, crits }) => {
          const pts = computeStudentPeriodTotal(rec, crits, st.id, phaseKey);
          byPhase[phaseKey] += pts;
          total += pts;
        });

        return {
          student: st,
          circleName: activeMishkatCircles.find(c => c.id === st.circleId)?.name || 'غير محدد',
          byPhase,
          total: Math.round(total * 100) / 100,
          maxPossible: totalPossiblePerStudent
        };
      })
      .sort((a, b) => b.total - a.total);

    const scoreByStudent = new Map(individualRows.map(r => [r.student.id, r]));

    const rawDuoRows = allMonthPairs
      .filter(p => !p.isUnpaired && p.studentB)
      .map(p => {
        const a = scoreByStudent.get(p.studentA.id);
        const b = p.studentB ? scoreByStudent.get(p.studentB.id) : undefined;
        const totalA = a?.total ?? 0;
        const totalB = b?.total ?? 0;
        const combined = Math.round((totalA + totalB) * 100) / 100;
        const maxCombined = totalPossiblePerStudent * 2;
        return {
          pairKey: p.pairKey,
          studentA: p.studentA,
          studentB: p.studentB!,
          circleName: p.circleName,
          totalA,
          totalB,
          combined,
          maxCombined,
          isReplacement: p.isReplacement,
          replacementLabel: p.replacementLabel,
          isPrimary: p.isPrimary
        };
      });

    // Generic deduplication: never double-count any multi-paired student in monthly pairs leaderboard!
    const duoRows = deduplicateLeaderboardDuos(rawDuoRows);

    return {
      individualRows,
      duoRows,
      topDuo: duoRows[0] || null,
      topIndividual: individualRows[0] || null,
      totalPossiblePerStudent
    };
  }, [
    draftConfig,
    selectedMonthKey,
    monthThursdayIds,
    monthThursdayChallenges,
    studentChallengeSubmissions,
    eligibleStudentIds,
    eligibleStudents,
    scopedAttendance,
    activeMishkatCircles,
    allMonthPairs
  ]);

  const monthOptions = useMemo(
    () =>
      CANONICAL_HIJRI_MONTHS.map((name, idx) => ({
        key: buildMonthKey(activeYear, idx + 1),
        label: `${name} ${activeYear}هـ`
      })),
    [activeYear]
  );

  const selectedMonthLabel =
    monthOptions.find(m => m.key === selectedMonthKey)?.label || selectedMonthKey;

  const renderStudentScoreBox = (student: Student) => {
    const stScores = activeStudentScores[student.id] || {};
    const total = getStudentTotalForActive(student.id);
    const pct = maxPointsPerStudent > 0 ? Math.min(100, Math.round((total / maxPointsPerStudent) * 100)) : 0;

    return (
      <div
        key={student.id}
        className="p-3 rounded-2xl bg-white border border-[#EAE0D8] space-y-2.5 flex-1 min-w-[260px]"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
          <div className="min-w-0">
            <strong className={`block text-xs sm:text-sm font-bold text-stone-900 truncate privacy-student-name ${privacyBlur}`}>
              {student.name}
            </strong>
            <span className={`text-[10px] text-stone-400 font-mono privacy-phone ${privacyBlur}`}>
              {student.code || '—'}
            </span>
          </div>
          <div className="text-left shrink-0">
            <span
              dir="ltr"
              style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
              className={`inline-block font-mono font-bold text-sm text-[#8E5364] ${privacyBlur}`}
            >
              {total} <span className="text-[10px] text-stone-400">/ {maxPointsPerStudent}</span>
            </span>
            <span className={`block text-[10px] font-bold text-[#2D5A43] ${privacyBlur}`}>{pct}%</span>
          </div>
        </div>

        <div className="space-y-1.5">
          {activeCriteria.map(crit => {
            const entry: RafiqatStudentRuleScore | undefined = stScores[crit.ruleKey];
            const isChecked = Boolean(entry?.completed && (entry.points ?? 0) > 0);
            const currentPts = entry?.points ?? 0;
            const isSynced = entry?.source === 'attendance_sync' && !entry?.manualOverride;
            const isOverridden = Boolean(entry?.manualOverride && crit.syncSource && crit.syncSource !== 'none');

            return (
              <div
                key={crit.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] transition ${
                  isChecked
                    ? 'bg-[#EFF6F2] border-[#C6DFD2] text-[#2D5A43]'
                    : 'bg-[#FAF7F5] border-[#EAE0D8] text-stone-700'
                }`}
              >
                <button
                  type="button"
                  disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                  onClick={() => handleToggleRule(student.id, crit)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-right cursor-pointer disabled:cursor-not-allowed"
                >
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                      isChecked
                        ? 'bg-[#2D5A43] border-[#2D5A43] text-white'
                        : 'bg-white border-stone-300'
                    }`}
                  >
                    {isChecked && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate font-medium">{crit.label}</span>
                  {isSynced && (
                    <span className="px-1.5 py-0.5 rounded bg-white text-[#2D5A43] border border-[#C6DFD2] text-[9px] font-bold shrink-0">
                      تلقائي
                    </span>
                  )}
                  {isOverridden && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-bold shrink-0">
                      يدوي
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {isOverridden && (isCanonicalThursdayMode || !activePeriod.finalized) && (
                    <button
                      type="button"
                      onClick={() => handleReleaseOverride(student.id, crit)}
                      title="إلغاء التعديل اليدوي"
                      className="p-0.5 text-amber-700 hover:text-[#8E5364] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                  <input
                    type="number"
                    min={0}
                    max={crit.maxPoints}
                    step="any"
                    disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                    value={currentPts}
                    onChange={e => handleSetRulePoints(student.id, crit, Number(e.target.value))}
                    className={`w-12 px-1.5 py-0.5 rounded-md bg-white border border-stone-200 text-center font-mono font-bold text-[11px] text-stone-800 disabled:bg-stone-100 ${privacyBlur}`}
                    aria-label={crit.label}
                  />
                  <span className="text-[10px] text-stone-400 font-mono">/{crit.maxPoints}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {/* الترويسة والتحكم بالشهر والمراحل */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#E2D5CC] shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <HeartHandshake className="w-5 h-5 text-[#8E5364]" />
            <h3 className="text-base sm:text-lg font-bold font-quran text-stone-900">
              تحدي رفيقتا الأُنس — {trackName}
            </h3>
            <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#FBF3EE] text-[#8E5364] border border-[#E5C9D0]">
              {activeView === 'leaderboard' ? 'لوحة الصدارة الشهرية' : activePhaseMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-[#FAF7F5] px-3 py-2 rounded-2xl border border-[#E2D5CC] flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-[#8E5364]" />
              <select
                value={selectedMonthKey}
                onChange={e => setSelectedMonthKey(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#8E5364] outline-hidden cursor-pointer"
                aria-label="اختيار الشهر الهجري"
              >
                {monthOptions.map(m => (
                  <option key={m.key} value={m.key} className="bg-white text-stone-800">
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setStudioInitialPairKey(null);
                setStudioOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-[#FBF3EE] hover:bg-[#F3E2D8] text-[#8E5364] border border-[#E5C9D0] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              <span>بطاقات التكريم</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveToCloud()}
              className={`h-9 px-4 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 ${
                isDirty
                  ? 'bg-[#8E5364] hover:bg-[#744251] text-white ring-2 ring-[#8E5364]/25'
                  : 'bg-[#9A5643] hover:bg-[#824635] text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'جاري الحفظ...' : isDirty ? 'حفظ التحدي *' : 'حفظ التحدي'}</span>
            </button>
          </div>
        </div>

        {/* تبويبات المراحل: خميس الانطلاقة (بدون رقم 40) + الأسابيع 2–4 + لوحة الصدارة */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stone-100">
          {RAFIQAT_PHASES.map(phase => {
            const pRec = draftConfig.periods?.[buildRafiqatPeriodId(selectedMonthKey, phase.key)];
            const isSelected = activeView === phase.key;
            return (
              <button
                key={phase.key}
                type="button"
                onClick={() => setActiveView(phase.key)}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  isSelected
                    ? 'bg-[#8E5364] text-white border-[#8E5364] shadow-2xs'
                    : 'bg-[#FAF7F5] text-stone-700 border-[#E2D5CC] hover:border-[#8E5364]'
                }`}
              >
                {pRec?.finalized && <Lock className="w-3 h-3 opacity-80" />}
                <span>{phase.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveView('leaderboard')}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
              activeView === 'leaderboard'
                ? 'bg-[#9A5643] text-white border-[#9A5643] shadow-2xs'
                : 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3] hover:bg-[#F7E9E1]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>لوحة الصدارة الشهرية</span>
          </button>
        </div>

        {/* رسالة نجاح أو خطأ للحفظ فقط */}
        {feedback && (
          <div
            role="alert"
            className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#EFF6F2] text-[#2D5A43] border-[#C6DFD2]'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* عزل أي إدخال متسرب من مسار آخر بدون حذف الطالبة من سقاء الغيم */}
      {quarantinedEntries.length > 0 && activeView !== 'leaderboard' && (
        <div className="bg-rose-50/90 border border-rose-200 rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>سجلات معزولة من خارج مسار مشكاة الغيم ({quarantinedEntries.length})</span>
          </div>
          <div className="space-y-1.5">
            {quarantinedEntries.map(item => (
              <div
                key={item.studentId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-rose-200 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <strong className={`text-stone-900 privacy-student-name ${privacyBlur}`}>
                    {item.studentName}
                  </strong>
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
                    {item.reason}
                  </span>
                  <span className="text-[11px] text-stone-500">{item.trackName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuarantineDetach(item.studentId)}
                  className="px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Unlink className="w-3 h-3" />
                  <span>فصل / إزالة من التحدي</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* عرض لوحة الصدارة الشهرية — بتصميم لوحة شرف قسم الحضور */}
      {activeView === 'leaderboard' ? (
        <div className="space-y-5">
          {/* إطار لوحة الشرف الرئيسي بألوان دافئة متناسقة مع قسم الحضور */}
          <div className="rounded-[2rem] border-2 border-[#E2D0BE] bg-gradient-to-b from-[#FAF4EE] via-[#FCFAF8] to-[#F6EDE4] p-5 sm:p-7 shadow-sm space-y-6">
            {/* الترويسة الوسطية المزخرفة */}
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#8E5364] text-white shadow-xs">
                <Trophy className="w-4 h-4 text-[#F8E2D0]" />
                <span className="text-sm sm:text-base font-bold font-quran">
                  لوحة شرف رفيقتا الأُنس
                </span>
                <Sparkles className="w-4 h-4 text-[#F8E2D0]" />
              </div>

              <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-white border-2 border-[#E5D6C7] text-xs font-bold text-[#7A4B37] shadow-2xs">
                <span>{trackName}</span>
                <span className="text-[#9A5643]">•</span>
                <span>{selectedMonthLabel}</span>
              </div>
            </div>

            {/* بطاقتا التتويج (أفضل ثنائية + أفضل طالبة فردياً) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto">
              <div className="bg-white rounded-3xl border-2 border-[#E2C8B4] p-5 shadow-2xs flex flex-col items-center text-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#9A5643] text-white text-[11px] font-bold">
                  <Crown className="w-3.5 h-3.5 text-[#F8E2D0]" />
                  <span>أفضل ثنائية</span>
                </span>
                {monthlyLeaderboard.topDuo ? (
                  <>
                    <div className={`text-sm sm:text-base font-bold text-[#5C3A2E] privacy-student-name ${privacyBlur}`}>
                      {monthlyLeaderboard.topDuo.studentA.name}
                      <span className="mx-1.5 text-[#9A5643]">&amp;</span>
                      {monthlyLeaderboard.topDuo.studentB.name}
                    </div>
                    <span className="text-[11px] text-stone-500">{monthlyLeaderboard.topDuo.circleName}</span>
                    <div
                      dir="ltr"
                      style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                      className={`mt-1 px-4 py-1 rounded-full bg-[#FDF6F2] border border-[#E5C3B3] font-mono font-bold text-sm text-[#9A5643] ${privacyBlur}`}
                    >
                      {monthlyLeaderboard.topDuo.combined} / {monthlyLeaderboard.topDuo.maxCombined}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-stone-400">لا توجد ثنائيات مكتملة الربط بعد</p>
                )}
              </div>

              <div className="bg-white rounded-3xl border-2 border-[#E5C9D0] p-5 shadow-2xs flex flex-col items-center text-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#8E5364] text-white text-[11px] font-bold">
                  <Award className="w-3.5 h-3.5 text-[#F8E2D0]" />
                  <span>أفضل طالبة فردياً</span>
                </span>
                {monthlyLeaderboard.topIndividual ? (
                  <>
                    <div className={`text-sm sm:text-base font-bold text-[#5C3A2E] privacy-student-name ${privacyBlur}`}>
                      {monthlyLeaderboard.topIndividual.student.name}
                    </div>
                    <span className="text-[11px] text-stone-500">{monthlyLeaderboard.topIndividual.circleName}</span>
                    <div
                      dir="ltr"
                      style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                      className={`mt-1 px-4 py-1 rounded-full bg-[#FAF2F4] border border-[#E5C9D0] font-mono font-bold text-sm text-[#8E5364] ${privacyBlur}`}
                    >
                      {monthlyLeaderboard.topIndividual.total} / {monthlyLeaderboard.topIndividual.maxPossible}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-stone-400">لم تُرصد نقاط بعد</p>
                )}
              </div>
            </div>

            {/* شبكة بطاقات الثنائيات بأسلوب بطاقات لوحة شرف قسم الحضور */}
            <div className="space-y-3 pt-2 border-t border-[#E5D6C7]">
              <h4 className="text-center text-xs sm:text-sm font-bold text-[#7A4B37]">
                ترتيب ثنائيات رفيقتا الأُنس ({monthlyLeaderboard.duoRows.length})
              </h4>
              {monthlyLeaderboard.duoRows.length > 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {monthlyLeaderboard.duoRows.map((row, idx) => (
                    <div
                      key={row.pairKey}
                      className={`inline-flex flex-col items-center justify-center py-2.5 px-4 rounded-2xl border shadow-2xs transition ${
                        idx === 0
                          ? 'bg-[#FDF6F2] border-2 border-[#9A5643]'
                          : 'bg-white border-[#E5D6C7]'
                      }`}
                    >
                      <span className="text-[10px] font-bold text-[#9A5643] mb-0.5">#{idx + 1}</span>
                      <div className={`text-xs sm:text-sm font-bold text-[#5C3A2E] text-center whitespace-nowrap privacy-student-name ${privacyBlur}`}>
                        {row.studentA.name} + {row.studentB.name}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-stone-500">
                        <span>{row.circleName}</span>
                        <span>•</span>
                        <span
                          dir="ltr"
                          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          className={`inline-block font-mono font-bold text-[#8E5364] ${privacyBlur}`}
                        >
                          {row.combined} / {row.maxCombined}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-xs text-stone-400">لا توجد ثنائيات مربوطة حالياً في مشكاة الغيم.</p>
              )}
            </div>

            {/* شبكة بطاقات الإنجاز الفردي بأسلوب لوحة شرف قسم الحضور */}
            <div className="space-y-3 pt-2 border-t border-[#E5D6C7]">
              <h4 className="text-center text-xs sm:text-sm font-bold text-[#7A4B37]">
                متألقات الإنجاز الفردي ({monthlyLeaderboard.individualRows.length})
              </h4>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {monthlyLeaderboard.individualRows.map((row, idx) => (
                  <div
                    key={row.student.id}
                    className={`inline-flex flex-col items-center justify-center py-2 px-4 rounded-xl border shadow-2xs ${
                      idx === 0
                        ? 'bg-[#FAF2F4] border-2 border-[#8E5364]'
                        : 'bg-white border-[#E5D6C7]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold text-[#8E5364]">#{idx + 1}</span>
                      <span className={`text-xs sm:text-sm font-bold text-[#5C3A2E] whitespace-nowrap privacy-student-name ${privacyBlur}`}>
                        {row.student.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-stone-500">
                      <span>{row.circleName}</span>
                      <span>•</span>
                      <span
                        dir="ltr"
                        style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                        className={`inline-block font-mono font-bold text-[#8E5364] ${privacyBlur}`}
                      >
                        {row.total} / {row.maxPossible}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* عرض رصد المرحلة / الأسبوع */
        <div className="space-y-4">
          {/* شريط خميس مستقل: التنقل بين تواريخ الخميس + عنوان/فكرة مستقلة + إضافة خميس جديد + نسخ بنود خميس سابق كمسودة */}
          {activePhaseKey === 'phase1_thursday' && (
            <div className="bg-white p-3.5 rounded-3xl border border-[#E2D5CC] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {monthThursdayChallenges.length > 0
                    ? monthThursdayChallenges.map(ch => {
                        const isActive = activeCanonicalChallenge?.id === ch.id;
                        const label = ch.title || formatHijriDisplay(ch.startDate);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => onSelectChallenge?.(ch.id)}
                            className={`h-8 px-3 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                              isActive
                                ? 'bg-[#8E5364] text-white border-[#8E5364]'
                                : 'bg-[#FAF7F5] text-stone-700 border-[#E2D5CC] hover:border-[#8E5364]'
                            }`}
                          >
                            <span>{label}</span>
                          </button>
                        );
                      })
                    : monthThursdayIds.map((pid, idx) => {
                        const rec = draftConfig.periods?.[pid];
                        const isActive = pid === activePeriodId;
                        const dateLabel = rec?.thursdayDate || rec?.startDate
                          ? formatHijriDisplay(rec.thursdayDate || rec.startDate)
                          : `خميس ${idx + 1}`;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => setSelectedThursdayId(pid)}
                            className={`h-8 px-3 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                              isActive
                                ? 'bg-[#8E5364] text-white border-[#8E5364]'
                                : 'bg-[#FAF7F5] text-stone-700 border-[#E2D5CC] hover:border-[#8E5364]'
                            }`}
                          >
                            {rec?.finalized && <Lock className="w-3 h-3 opacity-80" />}
                            <span>{dateLabel}</span>
                          </button>
                        );
                      })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {canEditRules &&
                    (activeTrackChallenges.length > 1 || allSavedThursdays.length > 0) &&
                    (isCanonicalThursdayMode || !activePeriod.finalized) && (
                      <button
                        type="button"
                        onClick={() => setShowCopyDraftPicker(p => !p)}
                        className="h-8 px-3 rounded-xl bg-[#FDF6F2] hover:bg-[#F7E9E1] text-[#9A5643] border border-[#E5C3B3] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>نسخ بنود خميس سابق كمسودة</span>
                      </button>
                    )}

                  {canEditRules && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewThursdayIso(defaultDate || getTodayISO());
                        setShowNewThursdayForm(p => !p);
                      }}
                      className="h-8 px-3 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>خميس جديد</span>
                    </button>
                  )}
                </div>
              </div>

              {/* اختيار خميس سابق لنسخ بنوده كمسودة */}
              {showCopyDraftPicker && (isCanonicalThursdayMode || !activePeriod.finalized) && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-2xl bg-[#FDF6F2] border border-[#E5C3B3] text-xs">
                  {isCanonicalThursdayMode
                    ? activeTrackChallenges
                        .filter(ch => ch.id !== activeCanonicalChallenge?.id)
                        .slice(0, 8)
                        .map(ch => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleCopyPreviousThursdayDraft(ch.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#8E5364] hover:text-white border border-[#E5C3B3] text-[11px] font-bold text-[#7A4B37] cursor-pointer transition"
                          >
                            {ch.title || formatHijriDisplay(ch.startDate)}
                          </button>
                        ))
                    : allSavedThursdays
                        .filter(p => p.periodId !== activePeriodId)
                        .slice(0, 8)
                        .map(p => (
                          <button
                            key={p.periodId}
                            type="button"
                            onClick={() => handleCopyPreviousThursdayDraft(p.periodId)}
                            className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#8E5364] hover:text-white border border-[#E5C3B3] text-[11px] font-bold text-[#7A4B37] cursor-pointer transition"
                          >
                            {p.title || formatHijriDisplay(p.thursdayDate || p.startDate)}
                          </button>
                        ))}
                  {(isCanonicalThursdayMode
                    ? activeTrackChallenges.filter(ch => ch.id !== activeCanonicalChallenge?.id).length
                    : allSavedThursdays.filter(p => p.periodId !== activePeriodId).length) === 0 && (
                    <span className="text-[11px] text-stone-500">لا توجد خميسات سابقة محفوظة</span>
                  )}
                </div>
              )}

              {/* إضافة خميس جديد مستقل بتاريخ هجري وفكرة خاصة */}
              {showNewThursdayForm && (
                <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-[#FBF3EE] border border-[#E5C9D0] text-xs">
                  <CompactHijriDateSelect
                    label="التاريخ"
                    valueIso={newThursdayIso}
                    onChangeIso={setNewThursdayIso}
                  />
                  <input
                    type="text"
                    placeholder="عنوان وفكرة الخميس..."
                    value={newThursdayTitle}
                    onChange={e => setNewThursdayTitle(e.target.value)}
                    className="flex-1 min-w-[180px] h-9 px-3 rounded-xl bg-white border border-[#E2D5CC] text-xs font-bold outline-hidden focus:border-[#8E5364]"
                  />
                  <input
                    type="text"
                    placeholder="وصف مختصر (اختياري)..."
                    value={newThursdayIdea}
                    onChange={e => setNewThursdayIdea(e.target.value)}
                    className="flex-1 min-w-[180px] h-9 px-3 rounded-xl bg-white border border-[#E2D5CC] text-xs outline-hidden focus:border-[#8E5364]"
                  />
                  <button
                    type="button"
                    onClick={handleCreateIndependentThursday}
                    className="h-9 px-4 rounded-xl bg-[#8E5364] text-white text-xs font-bold cursor-pointer"
                  >
                    إنشاء
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewThursdayForm(false)}
                    className="h-9 px-3 rounded-xl bg-white text-stone-600 border border-stone-200 text-xs cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              {/* عنوان وفكرة الخميس النشط (مرتبطة مباشرة بتحدي الخميس الرئيسي) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                  placeholder="عنوان خميس الانطلاقة..."
                  value={isCanonicalThursdayMode ? canonicalMetaDraft.title : (activePeriod.title || '')}
                  onChange={e => {
                    if (isCanonicalThursdayMode) {
                      setCanonicalMetaDraft(prev => ({ ...prev, title: e.target.value }));
                    } else {
                      mutateActivePeriod(r => ({ ...r, title: e.target.value }));
                    }
                  }}
                  onBlur={() => {
                    if (isCanonicalThursdayMode && activeCanonicalChallenge && onUpdateChallenge) {
                      const nextTitle = canonicalMetaDraft.title.trim();
                      if (nextTitle && nextTitle !== activeCanonicalChallenge.title) {
                        void onUpdateChallenge(activeCanonicalChallenge.id, { title: nextTitle });
                      }
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] text-xs font-bold text-stone-800 disabled:opacity-60 outline-hidden focus:border-[#8E5364]"
                />
                <input
                  type="text"
                  disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                  placeholder="فكرة أو محور هذا الخميس (اختياري)..."
                  value={isCanonicalThursdayMode ? canonicalMetaDraft.idea : (activePeriod.idea || '')}
                  onChange={e => {
                    if (isCanonicalThursdayMode) {
                      setCanonicalMetaDraft(prev => ({ ...prev, idea: e.target.value }));
                    } else {
                      mutateActivePeriod(r => ({ ...r, idea: e.target.value }));
                    }
                  }}
                  onBlur={() => {
                    if (isCanonicalThursdayMode && activeCanonicalChallenge && onUpdateChallenge) {
                      if (canonicalMetaDraft.idea !== (activeCanonicalChallenge.description || '')) {
                        void onUpdateChallenge(activeCanonicalChallenge.id, { description: canonicalMetaDraft.idea });
                      }
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] text-xs text-stone-700 disabled:opacity-60 outline-hidden focus:border-[#8E5364]"
                />
              </div>
            </div>
          )}

          {/* شريط التاريخ الهجري + سقف النقاط + أزرار تعديل البنود وتثبيت الأسبوع (بدون نصوص شرح أو زر مزامنة يدوي) */}
          <div className="bg-[#FAF7F5] p-4 rounded-3xl border border-[#E2D5CC] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <CompactHijriDateSelect
                label="من"
                valueIso={isCanonicalThursdayMode && activeCanonicalChallenge ? activeCanonicalChallenge.startDate : activePeriod.startDate}
                disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                onChangeIso={iso => {
                  if (isCanonicalThursdayMode && activeCanonicalChallenge && onUpdateChallenge) {
                    void onUpdateChallenge(activeCanonicalChallenge.id, { startDate: iso });
                  } else {
                    mutateActivePeriod(r => ({ ...r, startDate: iso, thursdayDate: activePhaseKey === 'phase1_thursday' ? iso : r.thursdayDate }));
                  }
                }}
              />
              <CompactHijriDateSelect
                label="إلى"
                valueIso={isCanonicalThursdayMode && activeCanonicalChallenge ? activeCanonicalChallenge.endDate : activePeriod.endDate}
                disabled={!isCanonicalThursdayMode && activePeriod.finalized}
                onChangeIso={iso => {
                  if (isCanonicalThursdayMode && activeCanonicalChallenge && onUpdateChallenge) {
                    void onUpdateChallenge(activeCanonicalChallenge.id, { endDate: iso });
                  } else {
                    mutateActivePeriod(r => ({ ...r, endDate: iso }));
                  }
                }}
              />
              <span className="px-3 py-1.5 rounded-xl bg-white border border-[#E2D5CC] font-bold text-[#8E5364] whitespace-nowrap">
                الحد الأقصى: <span className={`font-mono ${privacyBlur}`}>{maxPointsPerStudent}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditRules && (
                <button
                  type="button"
                  onClick={() => setShowCriteriaEditor(prev => !prev)}
                  className={`h-9 px-3.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    showCriteriaEditor
                      ? 'bg-[#8E5364] text-white border-[#8E5364]'
                      : 'bg-white text-[#8E5364] border-[#E2D5CC] hover:bg-[#FBF3EE]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>تعديل البنود</span>
                </button>
              )}

              {canEditRules && (
                <button
                  type="button"
                  onClick={handleToggleFinalize}
                  className={`h-9 px-3.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    activePeriod.finalized
                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      : 'bg-white text-stone-700 border-[#E2D5CC] hover:bg-stone-100'
                  }`}
                >
                  {activePeriod.finalized ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>فتح التعديل</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>تثبيت الأسبوع</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* لوحة تعديل البنود (بدون فقرات شرح مطولة — تحمي الأسابيع المثبتة والخميسات الأخرى) */}
          {showCriteriaEditor && (
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#E5C9D0] shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                <h4 className="font-bold text-sm text-[#722F37]">
                  {isCanonicalThursdayMode && activeCanonicalChallenge
                    ? activeCanonicalChallenge.title
                    : activePhaseMeta.phaseGroup === 1
                      ? (activePeriod.title || 'بنود خميس الانطلاقة')
                      : 'بنود المرحلة 2'}
                </h4>
                {(isCanonicalThursdayMode || !activePeriod.finalized) && (
                  <button
                    type="button"
                    onClick={() => setShowAddCriterionRow(true)}
                    className="h-8 px-3 rounded-xl bg-[#FBF3EE] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E5C9D0] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة بند</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {(isEditingThursdayIndependent ? activeCriteria : draftConfig[templateField].filter(c => !c.archived))
                  .map(crit => {
                    const isEditing = editingCriterionId === crit.id;
                    return (
                      <div
                        key={crit.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#FAF7F5] border border-[#EAE0D8] text-xs"
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <input
                              type="text"
                              value={editingCriterionDraft.label}
                              onChange={e =>
                                setEditingCriterionDraft(d => ({ ...d, label: e.target.value }))
                              }
                              className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-[#8E5364] text-xs font-bold"
                            />
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={editingCriterionDraft.maxPoints}
                              onChange={e =>
                                setEditingCriterionDraft(d => ({ ...d, maxPoints: e.target.value }))
                              }
                              className="w-20 px-2 py-1.5 rounded-lg bg-white border border-stone-200 font-mono text-xs font-bold"
                            />
                            <select
                              value={editingCriterionDraft.syncSource}
                              onChange={e =>
                                setEditingCriterionDraft(d => ({
                                  ...d,
                                  syncSource: e.target.value as any
                                }))
                              }
                              className="px-2 py-1.5 rounded-lg bg-white border border-stone-200 text-[11px] font-bold"
                            >
                              <option value="none">تقييم يدوي</option>
                              <option value="attendance_early_prep">مزامنة: تحضير مبكر</option>
                              <option value="attendance_present_only">مزامنة: حاضر (بدون تحضير)</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleSaveCriterionEdit(crit.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#2D5A43] text-white font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCriterionId(null)}
                              className="px-2 py-1.5 rounded-lg bg-stone-200 text-stone-600 cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-stone-800">{crit.label}</span>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-[#E2D5CC] font-mono text-[11px] font-bold text-[#8E5364]">
                                {crit.maxPoints} نقطة
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCriterionId(crit.id);
                                  setEditingCriterionDraft({
                                    label: crit.label,
                                    maxPoints: String(crit.maxPoints),
                                    syncSource: crit.syncSource || 'none'
                                  });
                                }}
                                title="تعديل البند"
                                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-[#8E5364] hover:bg-[#FBF3EE] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleArchiveCriterion(crit.id)}
                                title="حذف / أرشفة البند"
                                className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                {showAddCriterionRow && (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-2xl bg-[#FBF3EE] border border-[#E5C9D0]">
                    <input
                      type="text"
                      placeholder="اسم البند الجديد..."
                      value={newCriterionDraft.label}
                      onChange={e => setNewCriterionDraft(d => ({ ...d, label: e.target.value }))}
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-[#8E5364] text-xs font-bold"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={newCriterionDraft.maxPoints}
                      onChange={e => setNewCriterionDraft(d => ({ ...d, maxPoints: e.target.value }))}
                      className="w-20 px-2 py-1.5 rounded-lg bg-white border border-stone-200 font-mono text-xs font-bold"
                    />
                    <select
                      value={newCriterionDraft.syncSource}
                      onChange={e =>
                        setNewCriterionDraft(d => ({ ...d, syncSource: e.target.value as any }))
                      }
                      className="px-2 py-1.5 rounded-lg bg-white border border-stone-200 text-[11px] font-bold"
                    >
                      <option value="none">تقييم يدوي</option>
                      <option value="attendance_early_prep">مزامنة: تحضير مبكر</option>
                      <option value="attendance_present_only">مزامنة: حاضر (بدون تحضير)</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCriterion}
                      className="px-3 py-1.5 rounded-lg bg-[#8E5364] text-white text-xs font-bold cursor-pointer"
                    >
                      إضافة
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddCriterionRow(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-white text-stone-600 border border-stone-200 text-xs cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* بحث وفلترة الحلقات النشطة لمشكاة الغيم فقط */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الطالبة أو الرفيقة أو الكود..."
                className="w-full h-9 pr-9 pl-3 rounded-xl bg-white border border-[#E2D5CC] text-xs outline-hidden focus:border-[#8E5364]"
              />
            </div>

            <select
              value={effectiveCircleFilter}
              onChange={e => setCircleFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-white border border-[#E2D5CC] text-xs font-bold text-stone-700 cursor-pointer"
              aria-label="تصفية حسب الحلقة النشطة"
            >
              <option value="all">جميع حلقات مشكاة النشطة ({eligibleStudents.length})</option>
              {activeMishkatCircles.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {canEditRules && (
              <button
                type="button"
                onClick={() => setShowAddReplacementForm(p => !p)}
                className="h-9 px-3 rounded-xl bg-[#FDF6F2] hover:bg-[#F7E9E1] text-[#9A5643] border border-[#E5C3B3] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>رفيقة بديلة</span>
              </button>
            )}

            <span className="text-[11px] font-bold text-stone-500 px-2">
              {formatHijriDisplay(activePeriod.startDate)}
              {activePeriod.startDate !== activePeriod.endDate &&
                ` – ${formatHijriDisplay(activePeriod.endDate)}`}
            </span>
          </div>

          {/* إضافة ثنائية بديلة مؤقتة لأي طالبتين نشطتين في مشكاة الغيم */}
          {showAddReplacementForm && canEditRules && (
            <div className="bg-[#FDF6F2] p-3.5 rounded-2xl border border-[#E5C3B3] flex flex-wrap items-center gap-2 text-xs">
              <select
                value={repStudentAId}
                onChange={e => setRepStudentAId(e.target.value)}
                className={`h-9 px-2.5 rounded-xl bg-white border border-[#E2D5CC] font-bold text-stone-700 min-w-[160px] flex-1 ${privacyBlur}`}
                aria-label="الرفيقة الأولى"
              >
                <option value="">اختاري الطالبة الأولى...</option>
                {eligibleStudents.map(st => (
                  <option key={st.id} value={st.id}>
                    {isPrivacyMode ? `طالبة (${st.code || '—'})` : st.name}
                  </option>
                ))}
              </select>

              <select
                value={repStudentBId}
                onChange={e => setRepStudentBId(e.target.value)}
                className={`h-9 px-2.5 rounded-xl bg-white border border-[#E2D5CC] font-bold text-stone-700 min-w-[160px] flex-1 ${privacyBlur}`}
                aria-label="الرفيقة البديلة"
              >
                <option value="">اختاري الرفيقة البديلة...</option>
                {eligibleStudents
                  .filter(st => st.id !== repStudentAId)
                  .map(st => (
                    <option key={st.id} value={st.id}>
                      {isPrivacyMode ? `طالبة (${st.code || '—'})` : st.name}
                    </option>
                  ))}
              </select>

              <input
                type="text"
                placeholder="مسمى الثنائية (اختياري)..."
                value={repLabel}
                onChange={e => setRepLabel(e.target.value)}
                className="h-9 px-3 rounded-xl bg-white border border-[#E2D5CC] text-xs min-w-[150px] outline-hidden focus:border-[#8E5364]"
              />

              <label className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-white border border-[#E2D5CC] font-bold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={repIsPrimary}
                  onChange={e => setRepIsPrimary(e.target.checked)}
                  className="accent-[#8E5364] cursor-pointer"
                />
                <span>أساسية</span>
              </label>

              <button
                type="button"
                disabled={!repStudentAId || !repStudentBId || repStudentAId === repStudentBId}
                onClick={handleAddReplacementPair}
                className="h-9 px-4 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                إضافة
              </button>

              <button
                type="button"
                onClick={() => setShowAddReplacementForm(false)}
                className="h-9 px-3 rounded-xl bg-white border border-stone-200 text-stone-600 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          )}

          {/* بطاقات الثنائيات */}
          <div className="space-y-3.5">
            {pairs.map(pair => {
              const totalA = getStudentTotalForActive(pair.studentA.id);
              const totalB = pair.studentB ? getStudentTotalForActive(pair.studentB.id) : 0;
              const combined = Math.round((totalA + totalB) * 100) / 100;
              const maxCombined = pair.studentB ? maxPointsPerStudent * 2 : maxPointsPerStudent;
              const weekly = getWeeklyPairBreakdownFor(pair);

              return (
                <div
                  key={pair.pairKey}
                  className={`p-3.5 sm:p-4 rounded-3xl border space-y-3 ${
                    pair.isReplacement
                      ? 'bg-[#FDF6F2] border-[#E5C3B3]'
                      : 'bg-[#FAF7F5] border-[#E2D5CC]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-white border border-[#E2D5CC] flex items-center justify-center text-[#8E5364]">
                        <UsersRound className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-xs sm:text-sm text-stone-900">
                            {pair.isUnpaired ? 'طالبة منفردة' : 'ثنائية رفيقتا الأُنس'}
                          </span>
                          {pair.isReplacement && (
                            <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5C3B3] text-[#9A5643] text-[10px] font-bold">
                              {pair.replacementLabel || 'ثنائية بديلة'}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-stone-500">{pair.circleName}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEditRules && pair.replacementId && (
                        <button
                          type="button"
                          onClick={() => handleRemoveReplacementPair(pair.replacementId!)}
                          title="إزالة الثنائية البديلة فقط (بدون حذف أي طالبة)"
                          className="w-8 h-8 rounded-xl bg-white hover:bg-rose-50 text-stone-500 hover:text-rose-600 border border-[#E2D5CC] inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setStudioInitialPairKey(pair.pairKey);
                          setStudioOpen(true);
                        }}
                        className="h-8 px-3 rounded-xl bg-white hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E5C9D0] text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>بطاقة تكريم</span>
                      </button>

                      <div className="px-3 py-1 rounded-xl bg-white border border-[#E5C9D0] text-xs font-bold text-[#8E5364]">
                        {activePhaseKey === 'phase1_thursday'
                          ? pair.isUnpaired
                            ? 'نقاط الخميس: '
                            : 'مجموع الخميس: '
                          : pair.isUnpaired
                            ? 'مجموع الطالبة: '
                            : 'مجموع الثنائية: '}
                        <span
                          dir="ltr"
                          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          className={`inline-block font-mono ${privacyBlur}`}
                        >
                          {combined} / {maxCombined}
                        </span>
                      </div>

                      <div className="px-3 py-1 rounded-xl bg-[#EFF6F2] border border-[#C6DFD2] text-xs font-bold text-[#2D5A43]">
                        {pair.isUnpaired ? 'المجموع الأسبوعي: ' : 'المجموع الأسبوعي للثنائية: '}
                        <span
                          dir="ltr"
                          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          className={`inline-block font-mono font-extrabold ${privacyBlur}`}
                        >
                          {weekly.weeklyPairTotal} / {weekly.weeklyPairMax}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* تفصيل المجموع الأسبوعي للثنائية: الخميس (60/طالبة) + الأحد–الأربعاء (40/طالبة) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-white/80 border border-[#EAE0D8] text-[11px] text-stone-600">
                    <span className="font-bold text-[#2D5A43]">تفصيل الأسبوع الهجري النشط</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span>
                        الخميس:{' '}
                        <span
                          dir="ltr"
                          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          className={`inline-block font-mono font-bold text-[#8E5364] ${privacyBlur}`}
                        >
                          {weekly.thursdayPairTotal} / {weekly.thursdayPairMax}
                        </span>
                      </span>
                      <span className="text-stone-300">|</span>
                      <span>
                        الأحد–الأربعاء ({weeklyPairedSunWedContext.label}):{' '}
                        <span
                          dir="ltr"
                          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          className={`inline-block font-mono font-bold text-[#9A5643] ${privacyBlur}`}
                        >
                          {weekly.sunWedPairTotal} / {weekly.sunWedPairMax}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col lg:flex-row gap-3">
                    {renderStudentScoreBox(pair.studentA)}
                    {pair.studentB && renderStudentScoreBox(pair.studentB)}
                  </div>
                </div>
              );
            })}

            {pairs.length === 0 && (
              <div className="p-8 text-center rounded-3xl bg-white border border-[#E2D5CC] text-stone-500 text-xs">
                لا توجد طالبات نشطات مسجلات في مسار مشكاة الغيم للشهر المحدد.
              </div>
            )}
          </div>
        </div>
      )}

      {/* استوديو بطاقات التكريم لكل ثنائية */}
      <RafiqatHonorCardStudioModal
        isOpen={studioOpen}
        onClose={() => setStudioOpen(false)}
        initialPairKey={studioInitialPairKey}
        pairs={activeView === 'leaderboard' ? allMonthPairs : pairs}
        circles={activeMishkatCircles}
        staffUsers={staffUsers}
        trackName={trackName}
        periodId={studioPeriodKey}
        periodLabel={
          activeView === 'leaderboard'
            ? `حصاد ${selectedMonthLabel}`
            : isCanonicalThursdayMode && activeCanonicalChallenge
              ? activeCanonicalChallenge.title || activePhaseMeta.label
              : activePeriod.title || activePhaseMeta.label
        }
        hijriDateLabel={
          activeView === 'leaderboard'
            ? selectedMonthLabel
            : formatHijriDisplay(
                isCanonicalThursdayMode && activeCanonicalChallenge
                  ? activeCanonicalChallenge.startDate
                  : activePeriod.startDate
              )
        }
        hijriMonthLabel={selectedMonthLabel}
        getPairScores={pair => {
          const weekly = getWeeklyPairBreakdownFor(pair);
          if (activeView === 'leaderboard') {
            const rowA = monthlyLeaderboard.individualRows.find(r => r.student.id === pair.studentA.id);
            const rowB = pair.studentB
              ? monthlyLeaderboard.individualRows.find(r => r.student.id === pair.studentB!.id)
              : undefined;
            const totalA = rowA?.total ?? 0;
            const totalB = rowB?.total ?? 0;
            const maxEach = monthlyLeaderboard.totalPossiblePerStudent;
            return {
              totalA,
              totalB,
              combined: Math.round((totalA + totalB) * 100) / 100,
              maxCombined: pair.studentB ? maxEach * 2 : maxEach,
              maxEach,
              weeklyTotal: weekly.weeklyPairTotal,
              weeklyMax: weekly.weeklyPairMax,
              thursdayTotal: weekly.thursdayPairTotal,
              thursdayMax: weekly.thursdayPairMax,
              sunWedTotal: weekly.sunWedPairTotal,
              sunWedMax: weekly.sunWedPairMax
            };
          }
          const totalA = getStudentTotalForActive(pair.studentA.id);
          const totalB = pair.studentB ? getStudentTotalForActive(pair.studentB.id) : 0;
          return {
            totalA,
            totalB,
            combined: Math.round((totalA + totalB) * 100) / 100,
            maxCombined: pair.studentB ? maxPointsPerStudent * 2 : maxPointsPerStudent,
            maxEach: maxPointsPerStudent,
            weeklyTotal: weekly.weeklyPairTotal,
            weeklyMax: weekly.weeklyPairMax,
            thursdayTotal: weekly.thursdayPairTotal,
            thursdayMax: weekly.thursdayPairMax,
            sunWedTotal: weekly.sunWedPairTotal,
            sunWedMax: weekly.sunWedPairMax
          };
        }}
        settings={settings}
        trackId={trackId}
        canonicalPeriodKey={canonicalStudioPeriodKey}
        presetId={canonicalStudioPresetKey}
        savedConfig={draftConfig.honorCardConfig || persistedConfig.honorCardConfig}
        savedPeriodConfig={
          draftConfig.honorCardConfigsByPeriod?.[canonicalStudioPeriodKey] ||
          draftConfig.honorCardConfigsByPeriod?.[studioPeriodKey] ||
          draftConfig.honorCardConfigsByPeriod?.[buildHonorCardPeriodKey(trackId, activePeriodId)] ||
          draftConfig.honorCardConfigsByPeriod?.[activePeriodId] ||
          persistedConfig.honorCardConfigsByPeriod?.[canonicalStudioPeriodKey] ||
          persistedConfig.honorCardConfigsByPeriod?.[studioPeriodKey] ||
          persistedConfig.honorCardConfigsByPeriod?.[activePeriodId]
        }
        onSaveConfig={handleSaveHonorCardConfig}
        isPrivacyMode={isPrivacyMode}
      />
    </div>
  );
};
