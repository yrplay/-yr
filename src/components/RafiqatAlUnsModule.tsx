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
  Unlink
} from 'lucide-react';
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
  Track
} from '../types';
import { CANONICAL_HIJRI_MONTHS } from '../services/subscriptionMath';
import { HIJRI_MONTHS, HIJRI_YEARS, getHijriMonthLength, getHijriParts, getTodayISO } from '../utils/hijriDate';
import {
  RAFIQAT_PHASES,
  buildRafiqatPeriodId,
  buildRafiqatPairs,
  computeMaxPointsForCriteria,
  computeStudentPeriodTotal,
  ensureRafiqatAlUnsConfig,
  formatHijriDisplay,
  getEffectiveCriteriaForPeriod,
  getOrCreatePeriodRecord,
  getPhasePointCap,
  hijriPartsToIsoSafe,
  isoToHijriPartsSafe,
  partitionRafiqatRoster,
  stripRafiqatUndefinedDeep,
  syncAttendanceIntoRafiqatPeriod
} from '../utils/rafiqatAlUns';

interface RafiqatAlUnsModuleProps {
  trackId: string;
  trackName: string;
  tracks: Track[];
  allStudents: Student[];
  circles: Circle[];
  attendanceRecords: AttendanceRecord[];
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
  attendanceRecords,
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

  const activePeriodId = useMemo(
    () => buildRafiqatPeriodId(selectedMonthKey, activePhaseKey),
    [selectedMonthKey, activePhaseKey]
  );

  const activePeriod = useMemo(
    () => getOrCreatePeriodRecord(draftConfig, selectedMonthKey, activePhaseKey, defaultDate || getTodayISO()),
    [draftConfig, selectedMonthKey, activePhaseKey, defaultDate]
  );

  const activeCriteria = useMemo(
    () => getEffectiveCriteriaForPeriod(draftConfig, selectedMonthKey, activePhaseKey),
    [draftConfig, selectedMonthKey, activePhaseKey]
  );

  const maxPointsPerStudent = useMemo(
    () => computeMaxPointsForCriteria(activeCriteria, activePhaseKey),
    [activeCriteria, activePhaseKey]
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

  const pairs = useMemo(
    () => buildRafiqatPairs(filteredStudents, activeMishkatCircles),
    [filteredStudents, activeMishkatCircles]
  );

  const allMonthPairs = useMemo(
    () => buildRafiqatPairs(eligibleStudents, activeMishkatCircles),
    [eligibleStudents, activeMishkatCircles]
  );

  // Scoped Mishkat attendance records ONLY (never cross-track!)
  const scopedAttendance = useMemo(() => {
    const eligibleIds = new Set(eligibleStudents.map(s => s.id));
    return (attendanceRecords || []).filter(
      a => a && eligibleIds.has(a.studentId)
    );
  }, [attendanceRecords, eligibleStudents]);

  // Automatic, silent, idempotent Attendance-to-Challenges sync in the background
  useEffect(() => {
    if (activePeriod.finalized) return;
    if (eligibleStudents.length === 0) return;

    const result = syncAttendanceIntoRafiqatPeriod({
      trackId,
      period: activePeriod,
      criteria: activeCriteria,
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
            criteriaSnapshot: activeCriteria,
            updatedAt: now
          }
        },
        updatedAt: now
      }));
    }
  }, [
    trackId,
    activePeriodId,
    activePeriod.startDate,
    activePeriod.endDate,
    activePeriod.finalized,
    eligibleStudents,
    scopedAttendance,
    activeCriteria
  ]);

  const mutateActivePeriod = (updater: (rec: RafiqatPeriodRecord) => RafiqatPeriodRecord) => {
    const now = new Date().toISOString();
    setDraftConfig(prev => {
      const current = getOrCreatePeriodRecord(prev, selectedMonthKey, activePhaseKey, defaultDate || getTodayISO());
      const nextRec = updater(current);
      return {
        ...prev,
        periods: {
          ...prev.periods,
          [activePeriodId]: {
            ...nextRec,
            criteriaSnapshot: nextRec.finalized
              ? nextRec.criteriaSnapshot
              : getEffectiveCriteriaForPeriod(prev, selectedMonthKey, activePhaseKey),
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

  const handleToggleRule = (studentId: string, criterion: RafiqatCriterion) => {
    if (activePeriod.finalized) return;
    const now = new Date().toISOString();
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
    if (activePeriod.finalized) return;
    const clamped = Math.min(criterion.maxPoints, Math.max(0, Number.isFinite(rawValue) ? rawValue : 0));
    const now = new Date().toISOString();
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
    if (activePeriod.finalized) return;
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

  const handleSaveCriterionEdit = (id: string) => {
    const cleanLabel = editingCriterionDraft.label.trim();
    if (!cleanLabel) return;
    const pts = Math.max(0, Number(editingCriterionDraft.maxPoints) || 0);
    const now = new Date().toISOString();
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
    setEditingCriterionId(null);
    setIsDirty(true);
  };

  const handleArchiveCriterion = (id: string) => {
    const now = new Date().toISOString();
    setDraftConfig(prev => ({
      ...prev,
      [templateField]: prev[templateField].map(c =>
        c.id === id ? { ...c, archived: true, updatedAt: now } : c
      ),
      updatedAt: now
    }));
    setIsDirty(true);
  };

  const handleAddCriterion = () => {
    const cleanLabel = newCriterionDraft.label.trim();
    if (!cleanLabel) return;
    const pts = Math.max(0, Number(newCriterionDraft.maxPoints) || 0);
    const now = new Date().toISOString();
    const ruleKey = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextItem: RafiqatCriterion = {
      id: `rc-${Date.now()}`,
      ruleKey,
      label: cleanLabel,
      maxPoints: pts,
      syncSource: newCriterionDraft.syncSource,
      archived: false,
      isDefault: false,
      updatedAt: now
    };
    setDraftConfig(prev => ({
      ...prev,
      [templateField]: [...prev[templateField], nextItem],
      updatedAt: now
    }));
    setNewCriterionDraft({ label: '', maxPoints: '5', syncSource: 'none' });
    setShowAddCriterionRow(false);
    setIsDirty(true);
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

  // Monthly Leaderboard strictly using eligible Mishkat students only!
  const monthlyLeaderboard = useMemo(() => {
    const phaseSnapshots = RAFIQAT_PHASES.map(phase => {
      const rec = draftConfig.periods?.[buildRafiqatPeriodId(selectedMonthKey, phase.key)];
      const crits = getEffectiveCriteriaForPeriod(draftConfig, selectedMonthKey, phase.key);
      return {
        phase,
        rec,
        crits,
        maxPts: computeMaxPointsForCriteria(crits, phase.key)
      };
    });

    const totalPossiblePerStudent = phaseSnapshots.reduce((s, p) => s + p.maxPts, 0);

    const individualRows = eligibleStudents
      .map(st => {
        const byPhase: Record<RafiqatPhaseKey, number> = {
          phase1_thursday: 0,
          phase2_week2: 0,
          phase2_week3: 0,
          phase2_week4: 0
        };
        let total = 0;
        phaseSnapshots.forEach(({ phase, rec, crits }) => {
          const pts = computeStudentPeriodTotal(rec, crits, st.id, phase.key);
          byPhase[phase.key] = pts;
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

    const duoRows = allMonthPairs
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
          maxCombined
        };
      })
      .sort((a, b) => b.combined - a.combined);

    return {
      individualRows,
      duoRows,
      topDuo: duoRows[0] || null,
      topIndividual: individualRows[0] || null,
      totalPossiblePerStudent
    };
  }, [draftConfig, selectedMonthKey, eligibleStudents, activeMishkatCircles, allMonthPairs]);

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
    const stScores = activePeriod.studentScores?.[student.id] || {};
    const total = computeStudentPeriodTotal(activePeriod, activeCriteria, student.id, activePhaseKey);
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
            <span className={`font-mono font-bold text-sm text-[#8E5364] ${privacyBlur}`}>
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
                  disabled={activePeriod.finalized}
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
                  {isOverridden && !activePeriod.finalized && (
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
                    disabled={activePeriod.finalized}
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
                    <div className={`mt-1 px-4 py-1 rounded-full bg-[#FDF6F2] border border-[#E5C3B3] font-mono font-bold text-sm text-[#9A5643] ${privacyBlur}`}>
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
                    <div className={`mt-1 px-4 py-1 rounded-full bg-[#FAF2F4] border border-[#E5C9D0] font-mono font-bold text-sm text-[#8E5364] ${privacyBlur}`}>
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
                        <span className={`font-mono font-bold text-[#8E5364] ${privacyBlur}`}>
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
                      <span className={`font-mono font-bold text-[#8E5364] ${privacyBlur}`}>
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
          {/* شريط التاريخ الهجري + سقف النقاط + أزرار تعديل البنود وتثبيت الأسبوع (بدون نصوص شرح أو زر مزامنة يدوي) */}
          <div className="bg-[#FAF7F5] p-4 rounded-3xl border border-[#E2D5CC] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <CompactHijriDateSelect
                label="من"
                valueIso={activePeriod.startDate}
                disabled={activePeriod.finalized}
                onChangeIso={iso => mutateActivePeriod(r => ({ ...r, startDate: iso }))}
              />
              <CompactHijriDateSelect
                label="إلى"
                valueIso={activePeriod.endDate}
                disabled={activePeriod.finalized}
                onChangeIso={iso => mutateActivePeriod(r => ({ ...r, endDate: iso }))}
              />
              <span className="px-3 py-1.5 rounded-xl bg-white border border-[#E2D5CC] font-bold text-[#8E5364] whitespace-nowrap">
                الحد الأقصى: <span className={`font-mono ${privacyBlur}`}>{activePhaseCap}</span>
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

          {/* لوحة تعديل البنود (بدون فقرات شرح مطولة) */}
          {showCriteriaEditor && (
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#E5C9D0] shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                <h4 className="font-bold text-sm text-[#722F37]">
                  {activePhaseMeta.phaseGroup === 1 ? 'بنود خميس الانطلاقة' : 'بنود المرحلة 2'}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddCriterionRow(true)}
                  className="h-8 px-3 rounded-xl bg-[#FBF3EE] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E5C9D0] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة بند</span>
                </button>
              </div>

              <div className="space-y-2">
                {draftConfig[templateField]
                  .filter(c => !c.archived)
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

            <span className="text-[11px] font-bold text-stone-500 px-2">
              {formatHijriDisplay(activePeriod.startDate)}
              {activePeriod.startDate !== activePeriod.endDate &&
                ` – ${formatHijriDisplay(activePeriod.endDate)}`}
            </span>
          </div>

          {/* بطاقات الثنائيات */}
          <div className="space-y-3.5">
            {pairs.map(pair => {
              const totalA = computeStudentPeriodTotal(activePeriod, activeCriteria, pair.studentA.id, activePhaseKey);
              const totalB = pair.studentB
                ? computeStudentPeriodTotal(activePeriod, activeCriteria, pair.studentB.id, activePhaseKey)
                : 0;
              const combined = Math.round((totalA + totalB) * 100) / 100;
              const maxCombined = pair.studentB ? maxPointsPerStudent * 2 : maxPointsPerStudent;

              return (
                <div
                  key={pair.pairKey}
                  className="bg-[#FAF7F5] p-3.5 sm:p-4 rounded-3xl border border-[#E2D5CC] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-white border border-[#E2D5CC] flex items-center justify-center text-[#8E5364]">
                        <UsersRound className="w-4 h-4" />
                      </span>
                      <div>
                        <span className="font-bold text-xs sm:text-sm text-stone-900 block">
                          {pair.isUnpaired ? 'طالبة منفردة' : 'ثنائية رفيقتا الأُنس'}
                        </span>
                        <span className="text-[11px] text-stone-500">{pair.circleName}</span>
                      </div>
                    </div>

                    <div className="px-3 py-1 rounded-xl bg-white border border-[#E5C9D0] text-xs font-bold text-[#8E5364]">
                      {pair.isUnpaired ? 'مجموع الطالبة: ' : 'مجموع الثنائية: '}
                      <span className={`font-mono ${privacyBlur}`}>
                        {combined} / {maxCombined}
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
    </div>
  );
};
