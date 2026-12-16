import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  isAtqiniAssignmentArchived,
  isMishkatBatchArchivedStudent,
  Circle,
  isMishkatTrack,
  isSaqaaTrack,
  isStudentEffectivelyArchived,
  MishkatBatchAtqiniSnapshot,
  MishkatBatchChallengeSnapshot,
  MishkatBatchCircleSummary,
  MishkatBatchExamSnapshot,
  MishkatBatchRecord,
  MishkatBatchStudentCategory,
  MishkatBatchStudentSnapshot,
  MonthlyPlan,
  PaymentStatus,
  Student
} from '../types';
import {
  DEFAULT_MISHKAT_CYCLE_CONFIG,
  deduplicateSubscriptionsByCycle,
  formatHijriDateRangeLabel,
  formatMishkatCycleLabel,
  isExplicitCustomCycleSpan,
  normalizeHijriCycleLabel,
  parseHijriCycle,
  resolveMishkatCycleFee,
  toArabicDigits,
  toWesternDigits
} from '../services/subscriptionMath';
import {
  buildScopeFromCycleFilter,
  buildScopeFromDateRange,
  doesCycleLabelMatchScope,
  doesDateMatchScope,
  isArchivedStudentInMonthOrCycle,
  MonthOrCycleScope,
  StudentArchiveScopeCollections
} from '../services/monthScopedArchivedFilter';
import {
  buildBatchCycleSnapshots,
  doesTextMatchHijriMonth,
  isMishkatCycleItemScoped,
  resolveHijriMonthIndex
} from '../services/circleCascadeArchive';
import { getHijriParts, getTodayISO } from '../utils/hijriDate';
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  GraduationCap,
  Hash,
  IdCard,
  Layers,
  MapPin,
  MessageCircle,
  Phone,
  PieChart,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

interface BatchesViewProps {
  onSelectStudent?: (studentId: string, cycleLabel?: string) => void;
  onNavigateToSection?: (view: string) => void;
}

const BATCH_ICONS = ['⭐️', '🌙', '📖', '🌿', '💎', '✨', '🏆', '🌸'];
const BATCH_ACCENTS = [
  { label: 'بني غيث الدافئ', color: '#8E5364' },
  { label: 'تيراكوتا دافئ', color: '#9A5643' },
  { label: 'خشبي معتق', color: '#6D4C41' },
  { label: 'أخضر زمردي', color: '#3F6B58' },
  { label: 'أزرق حبري', color: '#3D5A73' },
  { label: 'أرجواني داكن', color: '#6E4968' }
];

const DonutChart: React.FC<{
  percent: number;
  label: string;
  sublabel: string;
  color: string;
  trackColor?: string;
  privacyBlurClass?: string;
}> = ({ percent, label, sublabel, color, trackColor = '#EFE7E0', privacyBlurClass = '' }) => {
  const safePercent = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const size = 112;
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePercent / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-xl font-black text-stone-900 tabular-nums ${privacyBlurClass}`}>{safePercent}%</span>
        </div>
      </div>
      <div className="mt-2.5 text-center">
        <p className="text-xs font-bold text-stone-800">{label}</p>
        <p className={`text-[11px] text-stone-500 mt-0.5 tabular-nums ${privacyBlurClass}`}>{sublabel}</p>
      </div>
    </div>
  );
};

export const BatchesView: React.FC<BatchesViewProps> = ({
  onSelectStudent,
  onNavigateToSection
}) => {
  const {
    tracks,
    circles,
    students,
    users,
    monthlyPlans,
    studentPlans,
    studentSubscriptions,
    attendanceRecords,
    dailyRecords,
    atqiniAssignments,
    studentAtqiniSubmissions,
    challenges,
    studentChallengeSubmissions,
    monthlyExams,
    studentExamResults,
    settings,
    selectedTrackId,
    allStudentScores,
    updateSettings,
    createStudent,
    saveStudentSubscription,
    createChallenge,
    createAtqiniAssignment,
    closeCurrentMishkatCycleAsBatch,
    syncArchivedBatchCycleData,
    cascadeRestoreCircle,
    showToast,
    isPrivacyMode
  } = useApp();
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const selectedTrackObj = useMemo(
    () =>
      selectedTrackId && selectedTrackId !== 'all'
        ? tracks.find(t => t.id === selectedTrackId) || null
        : null,
    [tracks, selectedTrackId]
  );
  const isSaqaaMode = useMemo(() => isSaqaaTrack(selectedTrackObj), [selectedTrackObj]);
  const trackDisplayLabel = isSaqaaMode ? 'سقاء الغيم' : 'مشكاة الغيم';

  const mishkatTrack = useMemo(() => {
    if (isSaqaaMode && selectedTrackObj) return selectedTrackObj;
    if (selectedTrackObj && isMishkatTrack(selectedTrackObj)) return selectedTrackObj;
    return tracks.find(t => isMishkatTrack(t)) || null;
  }, [tracks, selectedTrackObj, isSaqaaMode]);

  const mishkatTrackId = mishkatTrack?.id || 't-1';
  const currentHijri = useMemo(() => getHijriParts(), []);

  const cycleConfig = useMemo(
    () => ({
      ...DEFAULT_MISHKAT_CYCLE_CONFIG,
      ...(settings?.mishkatCycleConfig || {})
    }),
    [settings?.mishkatCycleConfig]
  );

  const activeCycleLabel = useMemo(() => {
    if (isSaqaaMode) {
      const firstCohort = mishkatTrack?.cohortSettings?.cohorts?.[0]?.name?.trim();
      return firstCohort || `${currentHijri.monthName} ${toArabicDigits(currentHijri.year)}هـ`;
    }
    return formatMishkatCycleLabel(cycleConfig);
  }, [isSaqaaMode, mishkatTrack?.cohortSettings?.cohorts, currentHijri.monthName, currentHijri.year, cycleConfig]);

  const mishkatCircles = useMemo(
    () => circles.filter(c => c.trackId === mishkatTrackId),
    [circles, mishkatTrackId]
  );

  const activeMishkatCircles = useMemo(
    () => mishkatCircles.filter(c => !c.isArchived),
    [mishkatCircles]
  );

  const mishkatCircleIds = useMemo(
    () => new Set(mishkatCircles.map(c => c.id)),
    [mishkatCircles]
  );

  const mishkatStudents = useMemo(
    () =>
      students.filter(s => {
        const assignedCircle = s.circleId ? circles.find(c => c.id === s.circleId) : undefined;
        if (assignedCircle) {
          return assignedCircle.trackId === mishkatTrackId;
        }
        return s.trackId === mishkatTrackId;
      }),
    [students, circles, mishkatTrackId]
  );

  const mishkatPlans = useMemo(
    () =>
      monthlyPlans.filter(
        p => p.trackId === mishkatTrackId || (p.circleId && mishkatCircleIds.has(p.circleId))
      ),
    [monthlyPlans, mishkatTrackId, mishkatCircleIds]
  );

  const deletedBatchKeys = useMemo(
    () =>
      new Set(
        isSaqaaMode
          ? Array.isArray(settings?.deletedSaqaaBatchKeys)
            ? settings!.deletedSaqaaBatchKeys
            : []
          : Array.isArray(settings?.deletedMishkatBatchKeys)
          ? settings!.deletedMishkatBatchKeys
          : []
      ),
    [isSaqaaMode, settings?.deletedSaqaaBatchKeys, settings?.deletedMishkatBatchKeys]
  );

  const savedBatches = useMemo(
    () =>
      (isSaqaaMode
        ? Array.isArray(settings?.saqaaBatches)
          ? settings!.saqaaBatches
          : []
        : Array.isArray(settings?.mishkatBatches)
        ? settings!.mishkatBatches
        : []
      ).filter(b => !deletedBatchKeys.has(b.id) && (!b.trackId || b.trackId === mishkatTrackId)),
    [isSaqaaMode, settings?.saqaaBatches, settings?.mishkatBatches, deletedBatchKeys, mishkatTrackId]
  );

  const archivedBatchIds = useMemo(
    () => new Set(savedBatches.filter(b => b.status === 'archived').map(b => b.id)),
    [savedBatches]
  );

  const scopeCollections = useMemo<StudentArchiveScopeCollections>(
    () => ({
      circles: mishkatCircles,
      tracks,
      monthlyPlans: mishkatPlans,
      studentPlans,
      studentSubscriptions,
      attendanceRecords,
      dailyRecords,
      studentAtqiniSubmissions,
      studentChallengeSubmissions,
      studentExamResults,
      monthlyExams,
      challenges,
      atqiniAssignments
    }),
    [
      mishkatCircles,
      tracks,
      mishkatPlans,
      studentPlans,
      studentSubscriptions,
      attendanceRecords,
      dailyRecords,
      studentAtqiniSubmissions,
      studentChallengeSubmissions,
      studentExamResults,
      monthlyExams,
      challenges,
      atqiniAssignments
    ]
  );

  const getWithdrawnCollectedAmount = (batch: MishkatBatchRecord): number => {
    if (typeof batch.financialSummary.withdrawnCollectedAmount === 'number') {
      return batch.financialSummary.withdrawnCollectedAmount;
    }
    return (batch.studentsSnapshot || [])
      .filter(s => s.batchCategory === 'withdrawn' || s.withdrawnMidCycle)
      .reduce((sum, s) => sum + (Number(s.paidAmount) || 0), 0);
  };

  const normalizeCircleName = (name?: string): string =>
    (name || '').trim().replace(/\s+/g, ' ');

  const isNajmatCircle = (circle: Circle): boolean =>
    normalizeCircleName(circle.name).includes('نجمات');

  const isRasekhatCircle = (circle: Circle): boolean =>
    normalizeCircleName(circle.name).includes('راسخات');

  const isJumadaAlAkhirahBatch = (batch: Pick<MishkatBatchRecord, 'name' | 'cycleLabel'>): boolean => {
    if (isSaqaaMode) return false;
    const combined = toWesternDigits(`${batch.name || ''} ${batch.cycleLabel || ''}`);
    return (
      combined.includes('جمادى الآخر') ||
      combined.includes('جمادي الآخر') ||
      combined.includes('جمادى الاخر') ||
      combined.includes('جمادي الاخر') ||
      combined.includes('جمادى الآخرة') ||
      combined.includes('جمادي الآخرة') ||
      combined.includes('تبذل النفائس') ||
      /\b22\b/.test(combined) ||
      combined.includes('(22)')
    );
  };

  const sortedMishkatCircles = useMemo(() => {
    return [...mishkatCircles].sort((a, b) => {
      const aArch = a.isArchived ? 1 : 0;
      const bArch = b.isArchived ? 1 : 0;
      if (aArch !== bArch) return aArch - bArch;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [mishkatCircles]);

  const resolveEffectiveBatchCircleIds = (
    batch: Pick<
      MishkatBatchRecord,
      'id' | 'name' | 'cycleLabel' | 'circleIds' | 'hasExplicitCircleSelection' | 'status'
    >
  ): string[] => {
    const validStored = Array.from(
      new Set((batch.circleIds || []).filter(cid => mishkatCircleIds.has(cid)))
    );

    if (batch.hasExplicitCircleSelection) {
      return validStored;
    }

    if (isJumadaAlAkhirahBatch(batch)) {
      const najmatCircles = mishkatCircles.filter(isNajmatCircle);
      if (najmatCircles.length > 0) {
        return najmatCircles.map(c => c.id);
      }
      const withoutRasekhat = validStored.filter(cid => {
        const c = mishkatCircles.find(cc => cc.id === cid);
        return c ? !isRasekhatCircle(c) : false;
      });
      if (withoutRasekhat.length > 0) {
        return withoutRasekhat;
      }
    }

    return validStored;
  };

  const getHijriMonthSerial = (rawInput?: string | null): number | null => {
    if (!rawInput || !String(rawInput).trim()) return null;
    const cleaned = toWesternDigits(String(rawInput)).trim();
    const ymd = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (ymd) {
      const y = Number(ymd[1]);
      const m = Number(ymd[2]);
      if (y >= 1356 && y <= 1500 && m >= 1 && m <= 12) {
        return y * 12 + m;
      }
      if (y >= 1900 && y <= 2200) {
        const p = getHijriParts(cleaned);
        return p.year * 12 + p.month;
      }
    }
    const parsedCycle = parseHijriCycle(cleaned, currentHijri.year);
    if (parsedCycle) {
      return parsedCycle.hijriYear * 12 + parsedCycle.monthIndex;
    }
    const monthIdx = resolveHijriMonthIndex(cleaned);
    if (monthIdx > 0) {
      const yearMatch = cleaned.match(/\b(1[345]\d{2})\b/) || cleaned.match(/(1[345]\d{2})/);
      const y = yearMatch ? Number(yearMatch[1]) : currentHijri.year;
      return y * 12 + monthIdx;
    }
    return null;
  };

  const resolveBatchScope = (
    cycleLabel?: string,
    batchNameFallback?: string,
    startDateHijri?: string,
    endDateHijri?: string
  ): MonthOrCycleScope | null => {
    if (startDateHijri || endDateHijri) {
      const explicitRange = buildScopeFromDateRange(
        startDateHijri,
        endDateHijri,
        cycleLabel,
        tracks,
        currentHijri.year
      );
      if (explicitRange && (explicitRange.startIso || explicitRange.monthIndex)) {
        return explicitRange;
      }
    }
    const primary = buildScopeFromCycleFilter(cycleLabel, tracks, currentHijri.year);
    if (primary && (primary.monthIndex || primary.startIso)) {
      return primary;
    }
    if (batchNameFallback) {
      const secondary = buildScopeFromCycleFilter(batchNameFallback, tracks, currentHijri.year);
      if (secondary && (secondary.monthIndex || secondary.startIso)) {
        return secondary;
      }
    }
    return primary;
  };

  const getScopeSerialBounds = (scope: MonthOrCycleScope | null): { startSerial: number | null; endSerial: number | null } => {
    if (!scope) return { startSerial: null, endSerial: null };
    const startSerial = scope.startIso
      ? getHijriMonthSerial(scope.startIso)
      : scope.monthIndex
      ? (scope.hijriYear || currentHijri.year) * 12 + scope.monthIndex
      : null;
    const endSerial = scope.endIso ? getHijriMonthSerial(scope.endIso) : startSerial;
    return { startSerial, endSerial };
  };

  const hasPriorHistoryBeforeScope = (st: Student, startSerial: number | null): boolean => {
    if (startSerial === null) return false;
    const joinSerial = getHijriMonthSerial(st.joinDate);
    if (joinSerial !== null && joinSerial < startSerial) return true;

    const hasEarlierSub = studentSubscriptions.some(sub => {
      if (sub.studentId !== st.id) return false;
      const cmSerial = getHijriMonthSerial(sub.cycleMonth);
      if (cmSerial !== null && cmSerial < startSerial) return true;
      const pdSerial = getHijriMonthSerial(sub.paymentDate);
      return pdSerial !== null && pdSerial < startSerial;
    });
    if (hasEarlierSub) return true;

    const hasEarlierAtt = attendanceRecords.some(att => {
      if (att.studentId !== st.id || att.status === 'unrecorded') return false;
      const s = getHijriMonthSerial(att.date);
      return s !== null && s < startSerial;
    });
    if (hasEarlierAtt) return true;

    const hasEarlierDaily = dailyRecords.some(dr => {
      if (dr.studentId !== st.id || dr.status === 'unrecorded') return false;
      const s = getHijriMonthSerial(dr.date);
      return s !== null && s < startSerial;
    });
    if (hasEarlierDaily) return true;

    const hasEarlierPlan = studentPlans.some(sp => {
      if (sp.studentId !== st.id) return false;
      const plan = mishkatPlans.find(p => p.id === sp.monthlyPlanId);
      if (!plan) return false;
      const pSerial = getHijriMonthSerial(plan.archivedCycleLabel || `${plan.hijriMonth || ''} ${plan.hijriYear || ''}`);
      return pSerial !== null && pSerial < startSerial;
    });
    if (hasEarlierPlan) return true;

    const hasEarlierExam = studentExamResults.some(res => {
      if (res.studentId !== st.id) return false;
      const s = getHijriMonthSerial(res.evaluatedAt);
      if (s !== null && s < startSerial) return true;
      const ex = monthlyExams.find(m => m.id === res.examId);
      if (!ex) return false;
      const exSerial = getHijriMonthSerial(ex.archivedCycleLabel || ex.examDateGregorian || ex.examDateHijri || ex.title);
      return exSerial !== null && exSerial < startSerial;
    });
    return hasEarlierExam;
  };

  const getSnapshotOriginAndWithdrawn = (
    snap: Pick<MishkatBatchStudentSnapshot, 'enrollmentOrigin' | 'batchCategory' | 'withdrawnMidCycle'>
  ): { origin: 'continuing' | 'new'; isWithdrawn: boolean } => {
    const origin: 'continuing' | 'new' =
      snap.enrollmentOrigin === 'new' || snap.batchCategory === 'new' ? 'new' : 'continuing';
    const isWithdrawn = Boolean(snap.withdrawnMidCycle || snap.batchCategory === 'withdrawn');
    return { origin, isWithdrawn };
  };

  const computeBatchRetentionCounts = (
    snapshots: MishkatBatchStudentSnapshot[] = [],
    fallbackBatch?: Pick<
      MishkatBatchRecord,
      | 'initialStudentCount'
      | 'continuingStudentCount'
      | 'newStudentCount'
      | 'withdrawnCount'
      | 'activeStudentCount'
      | 'continuingCompletedCount'
      | 'continuingWithdrawnCount'
      | 'newCompletedCount'
      | 'newWithdrawnCount'
      | 'completedCount'
    >
  ) => {
    if (snapshots.length === 0 && fallbackBatch) {
      const continuingTotal =
        fallbackBatch.continuingStudentCount ?? fallbackBatch.activeStudentCount ?? 0;
      const newTotal = fallbackBatch.newStudentCount ?? 0;
      const withdrawnTotal = fallbackBatch.withdrawnCount ?? 0;
      const continuingWithdrawn = fallbackBatch.continuingWithdrawnCount ?? 0;
      const newWithdrawn = fallbackBatch.newWithdrawnCount ?? 0;
      const completedTotal =
        fallbackBatch.completedCount ?? Math.max(0, (fallbackBatch.initialStudentCount || continuingTotal + newTotal) - withdrawnTotal);
      return {
        totalStarted: fallbackBatch.initialStudentCount || continuingTotal + newTotal,
        continuingTotal,
        continuingCompleted:
          fallbackBatch.continuingCompletedCount ?? Math.max(0, continuingTotal - continuingWithdrawn),
        continuingWithdrawn,
        newTotal,
        newCompleted: fallbackBatch.newCompletedCount ?? Math.max(0, newTotal - newWithdrawn),
        newWithdrawn,
        completedTotal,
        withdrawnTotal
      };
    }

    let continuingTotal = 0;
    let continuingCompleted = 0;
    let continuingWithdrawn = 0;
    let newTotal = 0;
    let newCompleted = 0;
    let newWithdrawn = 0;

    snapshots.forEach(s => {
      const { origin, isWithdrawn } = getSnapshotOriginAndWithdrawn(s);
      if (origin === 'new') {
        newTotal++;
        if (isWithdrawn) newWithdrawn++;
        else newCompleted++;
      } else {
        continuingTotal++;
        if (isWithdrawn) continuingWithdrawn++;
        else continuingCompleted++;
      }
    });

    return {
      totalStarted: snapshots.length,
      continuingTotal,
      continuingCompleted,
      continuingWithdrawn,
      newTotal,
      newCompleted,
      newWithdrawn,
      completedTotal: continuingCompleted + newCompleted,
      withdrawnTotal: continuingWithdrawn + newWithdrawn
    };
  };

  const resolveStudentBatchFlags = (
    st: Student,
    scope: MonthOrCycleScope | null,
    manualOrigins?: Record<string, 'continuing' | 'new'>,
    manualWithdrawn?: Record<string, boolean>,
    manualCategories?: Record<string, MishkatBatchStudentCategory>,
    existingSnapshot?: MishkatBatchStudentSnapshot
  ): {
    origin: 'continuing' | 'new';
    isWithdrawn: boolean;
    batchCategory: MishkatBatchStudentCategory;
  } => {
    const { startSerial, endSerial } = getScopeSerialBounds(scope);

    let origin: 'continuing' | 'new';
    const explicitOrigin = manualOrigins?.[st.id];
    const legacyCat = manualCategories?.[st.id];
    if (explicitOrigin === 'continuing' || explicitOrigin === 'new') {
      origin = explicitOrigin;
    } else if (legacyCat === 'continuing' || legacyCat === 'new') {
      origin = legacyCat;
    } else if (
      existingSnapshot?.enrollmentOrigin === 'continuing' ||
      existingSnapshot?.enrollmentOrigin === 'new'
    ) {
      origin = existingSnapshot.enrollmentOrigin;
    } else if (
      existingSnapshot?.batchCategory === 'continuing' ||
      existingSnapshot?.batchCategory === 'new'
    ) {
      origin = existingSnapshot.batchCategory;
    } else if (hasPriorHistoryBeforeScope(st, startSerial)) {
      origin = 'continuing';
    } else if (
      scope &&
      ((st.joinDate &&
        (doesDateMatchScope(st.joinDate, scope) ||
          (scope.monthIndex ? doesTextMatchHijriMonth(st.joinDate, scope.monthIndex, scope.hijriYear) : false))) ||
        (!st.joinDate && st.createdAt && doesDateMatchScope(st.createdAt, scope)))
    ) {
      origin = 'new';
    } else {
      origin = 'continuing';
    }

    let isWithdrawn: boolean;
    if (typeof manualWithdrawn?.[st.id] === 'boolean') {
      isWithdrawn = manualWithdrawn[st.id];
    } else if (legacyCat === 'withdrawn') {
      isWithdrawn = true;
    } else if (legacyCat === 'continuing' || legacyCat === 'new') {
      isWithdrawn = Boolean(existingSnapshot?.withdrawnMidCycle);
    } else if (typeof existingSnapshot?.withdrawnMidCycle === 'boolean') {
      isWithdrawn = existingSnapshot.withdrawnMidCycle;
    } else if (existingSnapshot?.batchCategory === 'withdrawn') {
      isWithdrawn = true;
    } else {
      const isEffectivelyArchivedNow = isStudentEffectivelyArchived(st, mishkatCircles, tracks);
      const archiveSerial = st.archivedAt ? getHijriMonthSerial(st.archivedAt) : null;
      const restoredSerial = st.restoredAt ? getHijriMonthSerial(st.restoredAt) : null;

      isWithdrawn = isEffectivelyArchivedNow;
      if (isWithdrawn && startSerial !== null && endSerial !== null && archiveSerial !== null && archiveSerial > endSerial) {
        const hasLaterActivity =
          attendanceRecords.some(a => a.studentId === st.id && a.status !== 'unrecorded' && (getHijriMonthSerial(a.date) ?? 0) > endSerial) ||
          dailyRecords.some(d => d.studentId === st.id && d.status !== 'unrecorded' && (getHijriMonthSerial(d.date) ?? 0) > endSerial);
        if (hasLaterActivity) {
          isWithdrawn = false;
        }
      } else if (!isEffectivelyArchivedNow && archiveSerial !== null && startSerial !== null && endSerial !== null) {
        if (archiveSerial >= startSerial && archiveSerial <= endSerial && restoredSerial !== null && restoredSerial > endSerial) {
          isWithdrawn = true;
        }
      }
    }

    return {
      origin,
      isWithdrawn,
      batchCategory: isWithdrawn ? 'withdrawn' : origin
    };
  };

  const isStudentMatchingBatchMonth = (
    st: Student,
    scope: MonthOrCycleScope | null,
    batchMeta?: Pick<
      MishkatBatchRecord,
      'id' | 'name' | 'cycleLabel' | 'circleIds' | 'studentIds' | 'studentsSnapshot' | 'status' | 'hasExplicitCircleSelection'
    >,
    allowedCircleIdSet?: Set<string>
  ): boolean => {
    // Strict per-batch circle scoping: never pull students from unselected circles
    if (allowedCircleIdSet) {
      if (!st.circleId || !allowedCircleIdSet.has(st.circleId)) {
        return false;
      }
    }

    const circle = mishkatCircles.find(c => c.id === st.circleId);

    // If this student is inside one of the batch's strictly assigned circles:
    if (allowedCircleIdSet && allowedCircleIdSet.has(st.circleId)) {
      const closedEarlierByBatch = Boolean(
        batchMeta && st.batchId && st.batchId !== batchMeta.id && archivedBatchIds.has(st.batchId)
      );
      if (!closedEarlierByBatch) {
        if (circle?.isArchived) {
          // Archived circles assigned to a batch (e.g. نجمات 1/2/3) keep 100% of their students
          return true;
        }
        if (!scope) return true;
        const { startSerial, endSerial } = getScopeSerialBounds(scope);
        const explicitJoinSerial = st.joinDate ? getHijriMonthSerial(st.joinDate) : null;
        const archiveSerial = st.archivedAt ? getHijriMonthSerial(st.archivedAt) : null;
        const reasonSerial = st.archivedReason ? getHijriMonthSerial(st.archivedReason) : null;
        const joinedBeforeOrDuring =
          explicitJoinSerial === null || endSerial === null || explicitJoinSerial <= endSerial;
        const notArchivedBefore =
          (archiveSerial === null || startSerial === null || archiveSerial >= startSerial) &&
          (reasonSerial === null || startSerial === null || reasonSerial >= startSerial);
        if (joinedBeforeOrDuring && notArchivedBefore) {
          return true;
        }
      }
    }

    if (batchMeta && !allowedCircleIdSet) {
      if (st.batchId && st.batchId === batchMeta.id) return true;
      if (batchMeta.studentIds?.includes(st.id)) return true;
      if (batchMeta.studentsSnapshot?.some(ss => ss.studentId === st.id)) return true;
      if (circle?.batchId && circle.batchId === batchMeta.id) return true;
    }

    if (!scope) return false;

    if (circle?.archivedCycleLabel && doesCycleLabelMatchScope(circle.archivedCycleLabel, scope, currentHijri.year)) {
      return true;
    }
    if (circle?.archivedCascadeMeta?.cycleLabel && doesCycleLabelMatchScope(circle.archivedCascadeMeta.cycleLabel, scope, currentHijri.year)) {
      if (!circle.archivedCascadeMeta.studentIds?.length || circle.archivedCascadeMeta.studentIds.includes(st.id)) {
        return true;
      }
    }

    if (isArchivedStudentInMonthOrCycle(st, scope, scopeCollections)) {
      return true;
    }

    const hasAtqiniViaAssignment = studentAtqiniSubmissions.some(sub => {
      if (sub.studentId !== st.id) return false;
      const assignment = atqiniAssignments.find(a => a.id === sub.assignmentId);
      if (!assignment) return false;
      if (assignment.archivedCycleLabel && doesCycleLabelMatchScope(assignment.archivedCycleLabel, scope, currentHijri.year)) {
        return true;
      }
      return doesDateMatchScope(assignment.dueDate, scope) || doesDateMatchScope(assignment.publishedDate, scope);
    });
    if (hasAtqiniViaAssignment) return true;

    if (st.archivedAt && doesDateMatchScope(st.archivedAt, scope)) return true;
    if (st.archivedReason && doesCycleLabelMatchScope(st.archivedReason, scope, currentHijri.year)) return true;
    if (st.joinDate && scope.monthIndex && doesTextMatchHijriMonth(st.joinDate, scope.monthIndex, scope.hijriYear)) return true;
    if (st.createdAt && doesDateMatchScope(st.createdAt, scope)) return true;

    return false;
  };

  // Compute plan completion % for a student
  const computeStudentPlanCompletion = (studentId: string): number => {
    const sp = studentPlans.find(p => p.studentId === studentId && p.status === 'active')
      || studentPlans.find(p => p.studentId === studentId);
    const summary = allStudentScores[studentId];
    const targetPages =
      (sp?.newMemorization?.targetPages || 0) +
      (sp?.minorRevision?.enabled !== false ? (sp?.minorRevision?.targetPages || 0) : 0) +
      (sp?.tamkeenRevision?.enabled !== false ? (sp?.tamkeenRevision?.targetPages || 0) : 0);
    const donePages =
      (summary?.newMemorizationPagesDone || 0) +
      (summary?.revisionPagesDone || 0);
    if (targetPages > 0) {
      return Math.min(100, Math.round((donePages / targetPages) * 100));
    }
    if (summary && !summary.hasUnrecordedLogs) {
      return Math.min(100, Math.round(summary.finalPercentage || 0));
    }
    return 0;
  };

  // Build snapshot helper for any given student & circle subset + cycle label
  const buildBatchMetrics = (
    targetStudents: Student[],
    targetCircles: Circle[],
    cycleLabelToMatch: string,
    options?: {
      batchNameFallback?: string;
      startDateHijri?: string;
      endDateHijri?: string;
      manualStudentCategories?: Record<string, MishkatBatchStudentCategory>;
      manualStudentOrigins?: Record<string, 'continuing' | 'new'>;
      manualStudentWithdrawn?: Record<string, boolean>;
      manualStudentPayments?: MishkatBatchRecord['manualStudentPayments'];
      existingSnapshotsById?: Map<string, MishkatBatchStudentSnapshot>;
      legacySnapshotOnlyRows?: MishkatBatchStudentSnapshot[];
      preserveSnapshotMetricsWhenLiveEmpty?: boolean;
      customDefaultFee?: number;
      financialOverrides?: MishkatBatchRecord['financialOverrides'];
    }
  ): {
    circlesSummary: MishkatBatchCircleSummary[];
    studentsSnapshot: MishkatBatchStudentSnapshot[];
    financialSummary: MishkatBatchRecord['financialSummary'];
    statsSummary: MishkatBatchRecord['statsSummary'];
    continuingCount: number;
    newCount: number;
    continuingCompletedCount: number;
    continuingWithdrawnCount: number;
    newCompletedCount: number;
    newWithdrawnCount: number;
    completedCount: number;
    withdrawnCount: number;
    activeCount: number;
  } => {
    const circleById = new Map(mishkatCircles.map(c => [c.id, c]));
    const usersById = new Map(users.map(u => [u.id, u]));
    const scope = resolveBatchScope(
      cycleLabelToMatch,
      options?.batchNameFallback,
      options?.startDateHijri,
      options?.endDateHijri
    );
    const knownCustomForCycle = isExplicitCustomCycleSpan(cycleLabelToMatch) ? [cycleLabelToMatch] : undefined;

    let totalExpected = 0;
    let totalCollected = 0;
    let totalRemaining = 0;
    let withdrawnCollectedAmount = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let exemptCount = 0;
    let continuingCount = 0;
    let newCount = 0;
    let continuingCompletedCount = 0;
    let continuingWithdrawnCount = 0;
    let newCompletedCount = 0;
    let newWithdrawnCount = 0;
    let completedCount = 0;
    let withdrawnCount = 0;
    let activeCount = 0;

    let scoreSum = 0;
    let scoreCount = 0;
    let attSum = 0;
    let attCount = 0;
    let planSum = 0;
    let planCount = 0;

    const findMatchingSubscription = (studentId: string) => {
      const studentSubs = studentSubscriptions.filter(sub => sub.studentId === studentId);
      const deduped = deduplicateSubscriptionsByCycle(
        studentSubs,
        cycleLabelToMatch,
        cycleLabelToMatch || 'all',
        currentHijri.year,
        knownCustomForCycle
      );
      if (deduped.length > 0) return deduped[0];
      if (scope) {
        const byScope = studentSubs.find(
          s =>
            (s.cycleMonth && doesCycleLabelMatchScope(s.cycleMonth, scope, currentHijri.year)) ||
            (s.paymentDate && doesDateMatchScope(s.paymentDate, scope))
        );
        if (byScope) return byScope;
      }
      return studentSubs.find(s => (s.cycleMonth || '').trim() === cycleLabelToMatch.trim());
    };

    const studentsSnapshot: MishkatBatchStudentSnapshot[] = targetStudents.map(st => {
      const existingSnap = options?.existingSnapshotsById?.get(st.id);
      const circle = circleById.get(st.circleId);
      const { origin, isWithdrawn, batchCategory: category } = resolveStudentBatchFlags(
        st,
        scope,
        options?.manualStudentOrigins,
        options?.manualStudentWithdrawn,
        options?.manualStudentCategories,
        existingSnap
      );
      if (origin === 'new') {
        newCount++;
        if (isWithdrawn) {
          newWithdrawnCount++;
          withdrawnCount++;
        } else {
          newCompletedCount++;
          completedCount++;
          activeCount++;
        }
      } else {
        continuingCount++;
        if (isWithdrawn) {
          continuingWithdrawnCount++;
          withdrawnCount++;
        } else {
          continuingCompletedCount++;
          completedCount++;
          activeCount++;
        }
      }

      const summary = allStudentScores[st.id];
      const liveHasScores = Boolean(summary && !summary.hasUnrecordedLogs);
      const liveHasAttendance = Boolean(
        summary && (summary.presentCount + summary.lateCount + summary.absentExcusedCount + summary.absentUnexcusedCount > 0)
      );
      const liveFinalPct = Math.round(summary?.finalPercentage || 0);
      const liveAttPct = Math.round(summary?.attendanceRate || 0);
      const livePlanPct = computeStudentPlanCompletion(st.id);

      const finalPct =
        options?.preserveSnapshotMetricsWhenLiveEmpty && !liveHasScores && existingSnap
          ? existingSnap.finalPercentage
          : liveFinalPct;
      const attPct =
        options?.preserveSnapshotMetricsWhenLiveEmpty && !liveHasAttendance && existingSnap
          ? existingSnap.attendanceRate
          : liveAttPct;
      const planPct =
        options?.preserveSnapshotMetricsWhenLiveEmpty && livePlanPct === 0 && existingSnap
          ? existingSnap.planCompletionPercent
          : livePlanPct;

      if ((liveHasScores || (options?.preserveSnapshotMetricsWhenLiveEmpty && finalPct > 0))) {
        scoreSum += finalPct;
        scoreCount++;
      }
      if ((liveHasAttendance || (options?.preserveSnapshotMetricsWhenLiveEmpty && attPct > 0))) {
        attSum += attPct;
        attCount++;
      }
      planSum += planPct;
      planCount++;

      const sub = findMatchingSubscription(st.id);
      const manualPay = options?.manualStudentPayments?.[st.id];
      const defaultFeeInfo = isSaqaaMode
        ? { amount: mishkatTrack?.subscriptionFee?.amount ?? 50 }
        : resolveMishkatCycleFee(st.joinDate || st.createdAt, cycleConfig, 50);
      const hasCustomFee = typeof options?.customDefaultFee === 'number' && options.customDefaultFee >= 0;
      const paymentStatus: PaymentStatus =
        manualPay?.paymentStatus ?? sub?.status ?? existingSnap?.paymentStatus ?? 'pending';
      const isCancelled = paymentStatus === 'cancelled_before_start';
      const isExempt = !isCancelled && (paymentStatus === 'exempt' || (!manualPay && sub?.paymentMethod === 'exempt'));
      const baseRequired = manualPay
        ? manualPay.requiredAmount
        : sub?.requiredAmount && sub.requiredAmount > 0
        ? sub.requiredAmount
        : hasCustomFee
        ? options!.customDefaultFee!
        : existingSnap?.requiredAmount ?? defaultFeeInfo.amount;
      const requiredAmount = isCancelled || isExempt ? 0 : baseRequired;
      const paidAmount =
        isCancelled || isExempt
          ? 0
          : manualPay
          ? manualPay.paidAmount
          : (sub?.paidAmount ?? existingSnap?.paidAmount ?? 0);

      if (isWithdrawn) {
        withdrawnCollectedAmount += paidAmount;
      }
      if (isCancelled) {
        // انسحبت قبل البدء (ملغاة): لا تدخل في المستحق المتوقع ولا في المتبقي ولا في المعفيات
      } else if (isExempt) {
        exemptCount++;
      } else {
        const isPaid = paymentStatus === 'paid' || (paidAmount >= requiredAmount && requiredAmount > 0);
        const remaining = isPaid ? 0 : Math.max(0, requiredAmount - paidAmount);
        totalExpected += requiredAmount;
        totalCollected += paidAmount;
        totalRemaining += remaining;
        if (isPaid) paidCount++;
        else {
          pendingCount++;
          if (paymentStatus === 'partial' || (paidAmount > 0 && paidAmount < requiredAmount)) {
            partialCount++;
          }
        }
      }

      return {
        studentId: st.id,
        name: st.name,
        code: st.code,
        circleId: st.circleId || existingSnap?.circleId || '',
        circleName: circle?.name || existingSnap?.circleName || 'غير محددة',
        status: st.status,
        withdrawnMidCycle: isWithdrawn,
        enrollmentOrigin: origin,
        batchCategory: category,
        finalPercentage: finalPct,
        attendanceRate: attPct,
        planCompletionPercent: planPct,
        requiredAmount,
        paidAmount,
        paymentStatus
      };
    });

    // Preserve any legacy snapshot rows whose student document no longer exists
    (options?.legacySnapshotOnlyRows || []).forEach(snap => {
      const explicitOrigin = options?.manualStudentOrigins?.[snap.studentId];
      const legacyCat = options?.manualStudentCategories?.[snap.studentId];
      const origin: 'continuing' | 'new' =
        explicitOrigin === 'continuing' || explicitOrigin === 'new'
          ? explicitOrigin
          : legacyCat === 'continuing' || legacyCat === 'new'
          ? legacyCat
          : snap.enrollmentOrigin === 'new' || snap.batchCategory === 'new'
          ? 'new'
          : 'continuing';
      const explicitWithdrawn = options?.manualStudentWithdrawn?.[snap.studentId];
      const isWithdrawn: boolean =
        typeof explicitWithdrawn === 'boolean'
          ? explicitWithdrawn
          : legacyCat === 'withdrawn'
          ? true
          : legacyCat === 'continuing' || legacyCat === 'new'
          ? Boolean(snap.withdrawnMidCycle)
          : Boolean(snap.withdrawnMidCycle || snap.batchCategory === 'withdrawn');
      const category: MishkatBatchStudentCategory = isWithdrawn ? 'withdrawn' : origin;
      const manualPay = options?.manualStudentPayments?.[snap.studentId];
      const paymentStatus: PaymentStatus = manualPay?.paymentStatus ?? snap.paymentStatus ?? 'pending';
      const isCancelled = paymentStatus === 'cancelled_before_start';
      const isExempt = !isCancelled && paymentStatus === 'exempt';
      const req = isCancelled || isExempt ? 0 : (manualPay ? manualPay.requiredAmount : Number(snap.requiredAmount) || 0);
      const paid = isCancelled || isExempt ? 0 : (manualPay ? manualPay.paidAmount : Number(snap.paidAmount) || 0);

      if (origin === 'new') {
        newCount++;
        if (isWithdrawn) {
          newWithdrawnCount++;
          withdrawnCount++;
          withdrawnCollectedAmount += paid;
        } else {
          newCompletedCount++;
          completedCount++;
          activeCount++;
        }
      } else {
        continuingCount++;
        if (isWithdrawn) {
          continuingWithdrawnCount++;
          withdrawnCount++;
          withdrawnCollectedAmount += paid;
        } else {
          continuingCompletedCount++;
          completedCount++;
          activeCount++;
        }
      }
      if (snap.finalPercentage > 0) {
        scoreSum += snap.finalPercentage;
        scoreCount++;
      }
      if (snap.attendanceRate > 0) {
        attSum += snap.attendanceRate;
        attCount++;
      }
      planSum += snap.planCompletionPercent || 0;
      planCount++;

      if (isCancelled) {
        // ملغاة قبل البدء
      } else if (isExempt) {
        exemptCount++;
      } else {
        const isPaid = paymentStatus === 'paid' || (paid >= req && req > 0);
        totalExpected += req;
        totalCollected += paid;
        totalRemaining += isPaid ? 0 : Math.max(0, req - paid);
        if (isPaid) paidCount++;
        else {
          pendingCount++;
          if (paymentStatus === 'partial' || (paid > 0 && paid < req)) partialCount++;
        }
      }
      studentsSnapshot.push({
        ...snap,
        requiredAmount: req,
        paidAmount: paid,
        paymentStatus,
        withdrawnMidCycle: isWithdrawn,
        enrollmentOrigin: origin,
        batchCategory: category
      });
    });

    const allCircleIds = new Set<string>(targetCircles.map(c => c.id));
    studentsSnapshot.forEach(s => {
      if (s.circleId) allCircleIds.add(s.circleId);
    });

    const circlesSummary: MishkatBatchCircleSummary[] = Array.from(allCircleIds)
      .map((cid): MishkatBatchCircleSummary | null => {
        const c = circleById.get(cid);
        const cStudents = studentsSnapshot.filter(s => s.circleId === cid);
        if (!c && cStudents.length === 0) return null;
        const teacherName = c ? (usersById.get(c.teacherId)?.name || c.teacherName || '') : '';
        const cScores = cStudents.filter(s => s.finalPercentage > 0);
        const cAtt = cStudents.filter(s => s.attendanceRate > 0);
        return {
          circleId: cid,
          circleName: c?.name || cStudents[0]?.circleName || `حلقة ${trackDisplayLabel}`,
          teacherName,
          studentCount: cStudents.length,
          withdrawnCount: cStudents.filter(s => s.batchCategory === 'withdrawn' || s.withdrawnMidCycle).length,
          avgScorePercent: cScores.length > 0
            ? Math.round(cScores.reduce((acc, s) => acc + s.finalPercentage, 0) / cScores.length)
            : 0,
          avgAttendanceRate: cAtt.length > 0
            ? Math.round(cAtt.reduce((acc, s) => acc + s.attendanceRate, 0) / cAtt.length)
            : 0
        };
      })
      .filter((x): x is MishkatBatchCircleSummary => x !== null);

    const finalExpected =
      typeof options?.financialOverrides?.totalExpected === 'number'
        ? options.financialOverrides.totalExpected
        : totalExpected;
    const finalCollected =
      typeof options?.financialOverrides?.totalCollected === 'number'
        ? options.financialOverrides.totalCollected
        : totalCollected;
    const finalRemaining =
      typeof options?.financialOverrides?.totalRemaining === 'number'
        ? options.financialOverrides.totalRemaining
        : typeof options?.financialOverrides?.totalExpected === 'number' ||
          typeof options?.financialOverrides?.totalCollected === 'number'
        ? Math.max(0, finalExpected - finalCollected)
        : totalRemaining;

    return {
      circlesSummary,
      studentsSnapshot,
      financialSummary: {
        totalExpected: finalExpected,
        totalCollected: finalCollected,
        totalRemaining: finalRemaining,
        withdrawnCollectedAmount,
        paidCount,
        partialCount,
        pendingCount,
        exemptCount
      },
      statsSummary: {
        successRatePercent: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
        attendanceRatePercent: attCount > 0 ? Math.round(attSum / attCount) : 0,
        planCompletionPercent: planCount > 0 ? Math.round(planSum / planCount) : 0
      },
      continuingCount,
      newCount,
      continuingCompletedCount,
      continuingWithdrawnCount,
      newCompletedCount,
      newWithdrawnCount,
      completedCount,
      withdrawnCount,
      activeCount
    };
  };

  // Reconcile ANY saved batch strictly within its assigned circles (never merge unselected prior-month circles)
  const reconcileBatchWithMonthRecords = (batch: MishkatBatchRecord): MishkatBatchRecord => {
    const scope = resolveBatchScope(batch.cycleLabel, batch.name, batch.startDateHijri, batch.endDateHijri);
    const excludedSet = new Set(batch.excludedStudentIds || []);
    const effectiveCircleIds = resolveEffectiveBatchCircleIds(batch);
    const enforceCircleScope = Boolean(batch.hasExplicitCircleSelection) || effectiveCircleIds.length > 0;
    const allowedCircleIdSet = new Set(effectiveCircleIds);

    const existingById = new Map<string, MishkatBatchStudentSnapshot>();
    (batch.studentsSnapshot || []).forEach(ss => {
      if (excludedSet.has(ss.studentId)) return;
      if (enforceCircleScope && !allowedCircleIdSet.has(ss.circleId)) return;
      existingById.set(ss.studentId, ss);
    });

    const effectiveBatchMeta = { ...batch, circleIds: effectiveCircleIds };
    const matchedStudents: Student[] = [];
    const matchedStudentIds = new Set<string>();
    mishkatStudents.forEach(st => {
      if (excludedSet.has(st.id)) return;
      if (enforceCircleScope && !allowedCircleIdSet.has(st.circleId)) return;
      if (
        isStudentMatchingBatchMonth(
          st,
          scope,
          effectiveBatchMeta,
          enforceCircleScope ? allowedCircleIdSet : undefined
        )
      ) {
        matchedStudents.push(st);
        matchedStudentIds.add(st.id);
      }
    });

    const legacySnapshotOnlyRows = (batch.studentsSnapshot || []).filter(
      ss =>
        !excludedSet.has(ss.studentId) &&
        !matchedStudentIds.has(ss.studentId) &&
        (!enforceCircleScope || allowedCircleIdSet.has(ss.circleId))
    );

    const targetCircles = enforceCircleScope
      ? mishkatCircles.filter(c => allowedCircleIdSet.has(c.id))
      : mishkatCircles;

    const effectiveDefaultFee =
      typeof batch.customDefaultFee === 'number'
        ? batch.customDefaultFee
        : isJumadaAlAkhirahBatch(batch)
        ? 40
        : undefined;

    const metrics = buildBatchMetrics(
      matchedStudents,
      targetCircles,
      batch.cycleLabel,
      {
        batchNameFallback: batch.name,
        startDateHijri: batch.startDateHijri,
        endDateHijri: batch.endDateHijri,
        manualStudentCategories: batch.manualStudentCategories,
        manualStudentOrigins: batch.manualStudentOrigins,
        manualStudentWithdrawn: batch.manualStudentWithdrawn,
        manualStudentPayments: batch.manualStudentPayments,
        existingSnapshotsById: existingById,
        legacySnapshotOnlyRows,
        preserveSnapshotMetricsWhenLiveEmpty: batch.status === 'archived',
        customDefaultFee: effectiveDefaultFee,
        financialOverrides: batch.financialOverrides
      }
    );

    return {
      ...batch,
      initialStudentCount: metrics.studentsSnapshot.length,
      activeStudentCount: metrics.activeCount,
      continuingStudentCount: metrics.continuingCount,
      newStudentCount: metrics.newCount,
      continuingCompletedCount: metrics.continuingCompletedCount,
      continuingWithdrawnCount: metrics.continuingWithdrawnCount,
      newCompletedCount: metrics.newCompletedCount,
      newWithdrawnCount: metrics.newWithdrawnCount,
      completedCount: metrics.completedCount,
      withdrawnCount: metrics.withdrawnCount,
      circleIds: effectiveCircleIds,
      studentIds: metrics.studentsSnapshot.map(s => s.studentId),
      circlesSummary: metrics.circlesSummary,
      studentsSnapshot: metrics.studentsSnapshot,
      financialSummary: metrics.financialSummary,
      statsSummary: metrics.statsSummary
    };
  };

  // Current live active cohort students (strictly active or explicitly assigned circles for the current cycle, retaining mid-month withdrawn students)
  const liveCurrentCohortStudents = useMemo(() => {
    const activeScope = resolveBatchScope(activeCycleLabel);
    const explicitActive = savedBatches.find(b => b.status === 'active');
    const explicitExcluded = new Set(explicitActive?.excludedStudentIds || []);
    const explicitManualIds = new Set(explicitActive?.studentIds || []);
    const hasExplicitCircles = Boolean(explicitActive?.hasExplicitCircleSelection);
    const explicitCircleSet = new Set(explicitActive?.circleIds || []);

    return mishkatStudents.filter(s => {
      if (explicitExcluded.has(s.id)) return false;
      if (hasExplicitCircles) {
        if (!s.circleId || !explicitCircleSet.has(s.circleId)) return false;
        const closedEarlier = Boolean(s.batchId && archivedBatchIds.has(s.batchId));
        return !closedEarlier;
      }
      if (explicitManualIds.has(s.id)) return true;
      if (s.batchId && archivedBatchIds.has(s.batchId)) return false;

      const circle = mishkatCircles.find(c => c.id === s.circleId);
      const circleExplicitlyAssignedToActiveCycle = Boolean(
        circle &&
        ((circle.archivedCycleLabel || '').trim() === activeCycleLabel.trim() ||
          (circle.cohortLabel || '').trim() === activeCycleLabel.trim())
      );
      if (circle?.isArchived && !circleExplicitlyAssignedToActiveCycle) {
        return false;
      }

      const isArchived = isStudentEffectivelyArchived(s, mishkatCircles, tracks);
      if (!isArchived) return true;
      if (s.archivedReason?.includes('أرشفة حلقة')) return false;
      if (activeScope && isStudentMatchingBatchMonth(s, activeScope)) return true;
      if (s.archivedAt) {
        const ageDays = (Date.now() - (Date.parse(s.archivedAt) || 0)) / (1000 * 60 * 60 * 24);
        if (ageDays > 35 && !s.batchId) return false;
      }
      return true;
    });
  }, [
    mishkatStudents,
    mishkatCircles,
    tracks,
    archivedBatchIds,
    activeCycleLabel,
    savedBatches,
    scopeCollections
  ]);

  const liveActiveBatch: MishkatBatchRecord = useMemo(() => {
    const explicitActive = savedBatches.find(b => b.status === 'active');
    const activeCirclesList = explicitActive?.hasExplicitCircleSelection
      ? mishkatCircles.filter(c => (explicitActive.circleIds || []).includes(c.id))
      : activeMishkatCircles.length > 0
      ? activeMishkatCircles
      : mishkatCircles;
    const existingById = new Map<string, MishkatBatchStudentSnapshot>();
    (explicitActive?.studentsSnapshot || []).forEach(ss => existingById.set(ss.studentId, ss));

    const metrics = buildBatchMetrics(liveCurrentCohortStudents, activeCirclesList, activeCycleLabel, {
      batchNameFallback: explicitActive?.name || cycleConfig.activeBatchName,
      startDateHijri: explicitActive?.startDateHijri,
      endDateHijri: explicitActive?.endDateHijri,
      manualStudentCategories: explicitActive?.manualStudentCategories,
      manualStudentOrigins: explicitActive?.manualStudentOrigins,
      manualStudentWithdrawn: explicitActive?.manualStudentWithdrawn,
      manualStudentPayments: explicitActive?.manualStudentPayments,
      existingSnapshotsById: existingById,
      customDefaultFee: explicitActive?.customDefaultFee,
      financialOverrides: explicitActive?.financialOverrides
    });
    return {
      id: explicitActive?.id || (isSaqaaMode ? `saqaa-active-batch-${mishkatTrackId}` : cycleConfig.activeBatchId || 'mishkat-active-batch'),
      trackId: mishkatTrackId,
      name:
        explicitActive?.name ||
        (isSaqaaMode
          ? `الدفعة النشطة الحالية — ${trackDisplayLabel}`
          : cycleConfig.activeBatchName || 'الدفعة النشطة الحالية — مشكاة الغيم ⭐️'),
      themeIcon: explicitActive?.themeIcon || (isSaqaaMode ? '🌿' : '⭐️'),
      accentColor: explicitActive?.accentColor || '#8E5364',
      cycleLabel: explicitActive?.cycleLabel || activeCycleLabel,
      startDateHijri: explicitActive?.startDateHijri,
      endDateHijri: explicitActive?.endDateHijri,
      status: 'active',
      hasExplicitCircleSelection: explicitActive?.hasExplicitCircleSelection,
      customDefaultFee: explicitActive?.customDefaultFee,
      financialOverrides: explicitActive?.financialOverrides,
      initialStudentCount: metrics.studentsSnapshot.length,
      activeStudentCount: metrics.activeCount,
      continuingStudentCount: metrics.continuingCount,
      newStudentCount: metrics.newCount,
      continuingCompletedCount: metrics.continuingCompletedCount,
      continuingWithdrawnCount: metrics.continuingWithdrawnCount,
      newCompletedCount: metrics.newCompletedCount,
      newWithdrawnCount: metrics.newWithdrawnCount,
      completedCount: metrics.completedCount,
      withdrawnCount: metrics.withdrawnCount,
      manualStudentCategories: explicitActive?.manualStudentCategories,
      manualStudentOrigins: explicitActive?.manualStudentOrigins,
      manualStudentWithdrawn: explicitActive?.manualStudentWithdrawn,
      manualStudentPayments: explicitActive?.manualStudentPayments,
      excludedStudentIds: explicitActive?.excludedStudentIds,
      circleIds: activeCirclesList.map(c => c.id),
      studentIds: liveCurrentCohortStudents.map(s => s.id),
      planIds: mishkatPlans.filter(p => p.status !== 'archived' && !p.isArchived).map(p => p.id),
      circlesSummary: metrics.circlesSummary,
      studentsSnapshot: metrics.studentsSnapshot,
      financialSummary: metrics.financialSummary,
      statsSummary: metrics.statsSummary,
      notes: explicitActive?.notes || '',
      createdAt: explicitActive?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }, [
    liveCurrentCohortStudents,
    activeMishkatCircles,
    mishkatCircles,
    activeCycleLabel,
    savedBatches,
    cycleConfig,
    mishkatPlans,
    allStudentScores,
    studentSubscriptions,
    studentPlans,
    scopeCollections
  ]);

  const reconciledSavedArchivedBatches = useMemo(
    () => savedBatches.filter(b => b.status === 'archived').map(reconcileBatchWithMonthRecords),
    [
      savedBatches,
      mishkatStudents,
      mishkatCircles,
      scopeCollections,
      allStudentScores,
      studentSubscriptions,
      studentPlans
    ]
  );

  // Auto-derive historical batches from archived circles, archived plans, archived students, and prior subscription cycles
  // that aren't already captured inside an explicit saved batch, so 100% of past history stays visible & organized!
  const autoDerivedHistoricalBatches = useMemo(() => {
    const savedCycleLabels = new Set(
      savedBatches.map(b => normalizeHijriCycleLabel(b.cycleLabel, currentHijri.year).trim())
    );
    const savedStudentSet = new Set<string>();
    reconciledSavedArchivedBatches.forEach(b => {
      b.studentIds?.forEach(id => savedStudentSet.add(id));
    });

    const buckets = new Map<
      string,
      {
        cycleLabel: string;
        circles: Map<string, Circle>;
        students: Map<string, Student>;
        plans: Map<string, MonthlyPlan>;
        sortTime: number;
      }
    >();

    const getOrCreateBucket = (rawLabel: string, fallbackTime: number) => {
      const normalized = normalizeHijriCycleLabel(rawLabel, currentHijri.year).trim() || rawLabel.trim() || 'دفعة سابقة';
      const deterministicId = `auto-batch-${normalized}`;
      if (
        savedCycleLabels.has(normalized) ||
        normalized === normalizeHijriCycleLabel(activeCycleLabel, currentHijri.year) ||
        deletedBatchKeys.has(normalized) ||
        deletedBatchKeys.has(rawLabel.trim()) ||
        deletedBatchKeys.has(deterministicId)
      ) {
        return null;
      }
      let entry = buckets.get(normalized);
      if (!entry) {
        entry = {
          cycleLabel: normalized,
          circles: new Map(),
          students: new Map(),
          plans: new Map(),
          sortTime: fallbackTime
        };
        buckets.set(normalized, entry);
      }
      return entry;
    };

    // 1. Archived circles
    mishkatCircles.filter(c => c.isArchived && !c.batchId).forEach(c => {
      const label = c.archivedCycleLabel || c.archivedCascadeMeta?.cycleLabel || 'حلقات ودفعات سابقة';
      const bucket = getOrCreateBucket(label, Date.parse(c.archivedAt || c.createdAt) || 0);
      if (bucket) {
        bucket.circles.set(c.id, c);
      }
    });

    // 2. Archived plans
    mishkatPlans.filter(p => (p.status === 'archived' || p.isArchived) && !p.batchId).forEach(p => {
      const label = p.archivedCycleLabel || `${p.hijriMonth || ''} ${p.hijriYear || ''}`.trim() || 'خطط سابقة';
      const bucket = getOrCreateBucket(label, Date.parse(p.archivedAt || p.createdAt) || 0);
      if (bucket) {
        bucket.plans.set(p.id, p);
      }
    });

    // 3. Historical archived students not in live current cohort and not in a saved archived batch
    const liveIds = new Set(liveCurrentCohortStudents.map(s => s.id));
    mishkatStudents.forEach(s => {
      if (liveIds.has(s.id) || savedStudentSet.has(s.id) || s.batchId) return;
      const circle = mishkatCircles.find(c => c.id === s.circleId);
      const label =
        circle?.archivedCycleLabel ||
        (s.archivedAt ? `${getHijriParts(s.archivedAt).monthName} ${getHijriParts(s.archivedAt).year}هـ` : 'سجل طالبات مؤرشفات سابقاً');
      const bucket = getOrCreateBucket(label, Date.parse(s.archivedAt || s.createdAt) || 0);
      if (bucket) {
        bucket.students.set(s.id, s);
        if (circle) bucket.circles.set(circle.id, circle);
      }
    });

    // 4. Historical subscription cycles (e.g. جمادى الآخرة 1448هـ)
    studentSubscriptions
      .filter(sub => sub.trackId === mishkatTrackId || mishkatStudents.some(st => st.id === sub.studentId))
      .forEach(sub => {
        const rawLabel = (sub.cycleMonth || '').trim();
        if (!rawLabel) return;
        const bucket = getOrCreateBucket(rawLabel, Date.parse(sub.updatedAt || '') || 0);
        if (bucket) {
          const st = mishkatStudents.find(s => s.id === sub.studentId);
          if (st) {
            bucket.students.set(st.id, st);
            const c = mishkatCircles.find(cc => cc.id === st.circleId);
            if (c) bucket.circles.set(c.id, c);
          }
        }
      });

    const derived: MishkatBatchRecord[] = [];
    for (const bucket of buckets.values()) {
      if (bucket.students.size === 0 && bucket.circles.size === 0 && bucket.plans.size === 0) continue;
      const deterministicId = `auto-batch-${bucket.cycleLabel}`;
      if (deletedBatchKeys.has(deterministicId) || deletedBatchKeys.has(bucket.cycleLabel)) continue;

      const isJumadaAkhirahBucket = isJumadaAlAkhirahBatch({
        name: bucket.cycleLabel,
        cycleLabel: bucket.cycleLabel
      });
      const najmatCircles = mishkatCircles.filter(isNajmatCircle);

      if (isJumadaAkhirahBucket && najmatCircles.length > 0) {
        bucket.circles.clear();
        najmatCircles.forEach(c => bucket.circles.set(c.id, c));
        const najmatCircleIds = new Set(najmatCircles.map(c => c.id));
        for (const [sid, st] of Array.from(bucket.students.entries())) {
          if (!najmatCircleIds.has(st.circleId)) {
            bucket.students.delete(sid);
          }
        }
        mishkatStudents.forEach(st => {
          if (najmatCircleIds.has(st.circleId)) {
            bucket.students.set(st.id, st);
          }
        });
      } else {
        const bucketScope = resolveBatchScope(bucket.cycleLabel);
        const scopedCircleIds =
          bucket.circles.size > 0 ? new Set(Array.from(bucket.circles.keys())) : undefined;
        if (bucketScope) {
          mishkatStudents.forEach(st => {
            if (scopedCircleIds && !scopedCircleIds.has(st.circleId)) return;
            if (isStudentMatchingBatchMonth(st, bucketScope, undefined, scopedCircleIds)) {
              bucket.students.set(st.id, st);
              const c = mishkatCircles.find(cc => cc.id === st.circleId);
              if (c) bucket.circles.set(c.id, c);
            }
          });
        }
      }

      const targetStudents = Array.from(bucket.students.values());
      const targetCircles = bucket.circles.size > 0 ? Array.from(bucket.circles.values()) : mishkatCircles;
      const metrics = buildBatchMetrics(targetStudents, targetCircles, bucket.cycleLabel, {
        customDefaultFee: isJumadaAkhirahBucket ? 40 : undefined
      });
      derived.push({
        id: deterministicId,
        name: `دفعة ${bucket.cycleLabel}`,
        themeIcon: '🌙',
        accentColor: '#6D4C41',
        cycleLabel: bucket.cycleLabel,
        status: 'archived',
        isAutoDerived: true,
        customDefaultFee: isJumadaAkhirahBucket ? 40 : undefined,
        initialStudentCount: metrics.studentsSnapshot.length,
        activeStudentCount: metrics.activeCount,
        continuingStudentCount: metrics.continuingCount,
        newStudentCount: metrics.newCount,
        continuingCompletedCount: metrics.continuingCompletedCount,
        continuingWithdrawnCount: metrics.continuingWithdrawnCount,
        newCompletedCount: metrics.newCompletedCount,
        newWithdrawnCount: metrics.newWithdrawnCount,
        completedCount: metrics.completedCount,
        withdrawnCount: metrics.withdrawnCount,
        circleIds: targetCircles.map(c => c.id),
        studentIds: targetStudents.map(s => s.id),
        planIds: Array.from(bucket.plans.keys()),
        circlesSummary: metrics.circlesSummary,
        studentsSnapshot: metrics.studentsSnapshot,
        financialSummary: metrics.financialSummary,
        statsSummary: metrics.statsSummary,
        notes: `تم استخلاص هذه الدفعة تلقائياً من السجلات التاريخية المؤرشفة في المنصة للحفاظ على أرشيف ${trackDisplayLabel} كاملاً.`,
        createdAt: new Date(bucket.sortTime || Date.now()).toISOString(),
        updatedAt: new Date(bucket.sortTime || Date.now()).toISOString()
      });
    }

    return derived.sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );
  }, [
    savedBatches,
    reconciledSavedArchivedBatches,
    deletedBatchKeys,
    mishkatCircles,
    mishkatPlans,
    mishkatStudents,
    liveCurrentCohortStudents,
    studentSubscriptions,
    activeCycleLabel,
    currentHijri.year,
    mishkatTrackId,
    allStudentScores,
    scopeCollections
  ]);

  const archivedBatches = useMemo(
    () => [
      ...reconciledSavedArchivedBatches,
      ...autoDerivedHistoricalBatches
    ],
    [reconciledSavedArchivedBatches, autoDerivedHistoricalBatches]
  );

  // UI state
  const [selectedBatchDetail, setSelectedBatchDetail] = useState<MishkatBatchRecord | null>(null);
  const [detailSectionTab, setDetailSectionTab] = useState<'overview' | 'challenges' | 'tajweed' | 'exams'>('overview');
  const [cloningItemKey, setCloningItemKey] = useState<string | null>(null);
  const [isSyncingBatch, setIsSyncingBatch] = useState(false);
  const [detailFilter, setDetailFilter] = useState<'all' | 'continuing' | 'new' | 'completed' | 'withdrawn'>('all');
  const [detailSearch, setDetailSearch] = useState('');
  const [studentToAddToBatch, setStudentToAddToBatch] = useState('');
  const [showCircleEditorInDetail, setShowCircleEditorInDetail] = useState(false);
  const [showFinancialEditorInDetail, setShowFinancialEditorInDetail] = useState(false);
  const [detailExpectedInput, setDetailExpectedInput] = useState('');
  const [detailCollectedInput, setDetailCollectedInput] = useState('');
  const [detailRemainingInput, setDetailRemainingInput] = useState('');
  const [openPaymentMenuStudentId, setOpenPaymentMenuStudentId] = useState<string | null>(null);
  const [editingPaymentAmount, setEditingPaymentAmount] = useState<{
    studentId: string;
    paid: string;
    required: string;
  } | null>(null);
  const [profileModalData, setProfileModalData] = useState<{
    batch: MishkatBatchRecord;
    snapshot: MishkatBatchStudentSnapshot;
  } | null>(null);
  const [rolloverTargetCircleId, setRolloverTargetCircleId] = useState('');
  const [isRollingOver, setIsRollingOver] = useState(false);

  // Close/Create Batch Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [editingBatchStatus, setEditingBatchStatus] = useState<'active' | 'archived'>('archived');
  const [batchName, setBatchName] = useState('');
  const [batchIcon, setBatchIcon] = useState('⭐️');
  const [customIconInput, setCustomIconInput] = useState('');
  const [batchAccent, setBatchAccent] = useState('#8E5364');
  const [batchCycleLabel, setBatchCycleLabel] = useState(activeCycleLabel);
  const [batchStartDateHijri, setBatchStartDateHijri] = useState('');
  const [batchEndDateHijri, setBatchEndDateHijri] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [selectedCircleIdsForBatch, setSelectedCircleIdsForBatch] = useState<string[]>([]);
  const [batchDefaultFeeInput, setBatchDefaultFeeInput] = useState('');
  const [batchOverrideExpectedInput, setBatchOverrideExpectedInput] = useState('');
  const [batchOverrideCollectedInput, setBatchOverrideCollectedInput] = useState('');
  const [batchOverrideRemainingInput, setBatchOverrideRemainingInput] = useState('');
  const [archiveWithdrawnOnClose, setArchiveWithdrawnOnClose] = useState(true);
  const [archivePlansOnClose, setArchivePlansOnClose] = useState(true);
  const [archiveCycleItemsOnClose, setArchiveCycleItemsOnClose] = useState(true);
  const [archiveCirclesOnClose, setArchiveCirclesOnClose] = useState(false);
  const [nextCycleLabelInput, setNextCycleLabelInput] = useState('');
  const [batchToDelete, setBatchToDelete] = useState<MishkatBatchRecord | null>(null);

  const parseOptionalNumericInput = (val: string): number | undefined => {
    const cleaned = toWesternDigits(val).trim();
    if (!cleaned) return undefined;
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : undefined;
  };

  const openBatchDetailModal = (batch: MishkatBatchRecord) => {
    setDetailSectionTab('overview');
    setDetailFilter('all');
    setDetailSearch('');
    setStudentToAddToBatch('');
    setShowCircleEditorInDetail(false);
    setShowFinancialEditorInDetail(false);
    setOpenPaymentMenuStudentId(null);
    setEditingPaymentAmount(null);
    setDetailExpectedInput(
      batch.financialOverrides?.totalExpected !== undefined
        ? String(batch.financialOverrides.totalExpected)
        : ''
    );
    setDetailCollectedInput(
      batch.financialOverrides?.totalCollected !== undefined
        ? String(batch.financialOverrides.totalCollected)
        : ''
    );
    setDetailRemainingInput(
      batch.financialOverrides?.totalRemaining !== undefined
        ? String(batch.financialOverrides.totalRemaining)
        : ''
    );
    setSelectedBatchDetail(batch);
  };

  const openCloseMonthModal = () => {
    setEditingBatchId(null);
    setEditingBatchStatus('archived');
    const nextNum = toArabicDigits(archivedBatches.length + 1);
    setBatchName(`دفعة (${nextNum}) - ${trackDisplayLabel}`);
    setBatchIcon(isSaqaaMode ? '🌿' : '⭐️');
    setCustomIconInput('');
    setBatchAccent('#8E5364');
    setBatchCycleLabel(activeCycleLabel);
    setBatchStartDateHijri('');
    setBatchEndDateHijri('');
    setBatchNotes('');
    setSelectedCircleIdsForBatch(
      (activeMishkatCircles.length > 0 ? activeMishkatCircles : mishkatCircles).map(c => c.id)
    );
    setBatchDefaultFeeInput('');
    setBatchOverrideExpectedInput('');
    setBatchOverrideCollectedInput('');
    setBatchOverrideRemainingInput('');
    setArchiveWithdrawnOnClose(true);
    setArchivePlansOnClose(true);
    setArchiveCycleItemsOnClose(true);
    setArchiveCirclesOnClose(false);
    setNextCycleLabelInput('');
    setIsCreateModalOpen(true);
  };

  const openEditBatchModal = (batch: MishkatBatchRecord) => {
    const resolvedIcon = batch.themeIcon || '⭐️';
    setEditingBatchId(batch.id);
    setEditingBatchStatus(batch.status);
    setBatchName(batch.name);
    setBatchIcon(resolvedIcon);
    setCustomIconInput(BATCH_ICONS.includes(resolvedIcon) ? '' : resolvedIcon);
    setBatchAccent(batch.accentColor || '#8E5364');
    setBatchCycleLabel(batch.cycleLabel);
    setBatchStartDateHijri(batch.startDateHijri || '');
    setBatchEndDateHijri(batch.endDateHijri || '');
    setBatchNotes(batch.notes || '');
    setSelectedCircleIdsForBatch(resolveEffectiveBatchCircleIds(batch));
    setBatchDefaultFeeInput(
      batch.customDefaultFee !== undefined
        ? String(batch.customDefaultFee)
        : isJumadaAlAkhirahBatch(batch)
        ? '40'
        : ''
    );
    setBatchOverrideExpectedInput(
      batch.financialOverrides?.totalExpected !== undefined
        ? String(batch.financialOverrides.totalExpected)
        : ''
    );
    setBatchOverrideCollectedInput(
      batch.financialOverrides?.totalCollected !== undefined
        ? String(batch.financialOverrides.totalCollected)
        : ''
    );
    setBatchOverrideRemainingInput(
      batch.financialOverrides?.totalRemaining !== undefined
        ? String(batch.financialOverrides.totalRemaining)
        : ''
    );
    setArchiveWithdrawnOnClose(false);
    setArchivePlansOnClose(false);
    setArchiveCycleItemsOnClose(false);
    setArchiveCirclesOnClose(false);
    setNextCycleLabelInput('');
    setIsCreateModalOpen(true);
  };

  const stripUndefinedFromBatch = (record: MishkatBatchRecord): MishkatBatchRecord => {
    const clean = { ...record };
    (Object.keys(clean) as (keyof MishkatBatchRecord)[]).forEach(key => {
      if (clean[key] === undefined) {
        delete clean[key];
      }
    });
    return clean;
  };

  const activeCycleItemsPreview = useMemo(() => {
    const circleSet = new Set(selectedCircleIdsForBatch);
    const challengeIds = challenges
      .filter(ch => !ch.archived && !ch.isArchived && ch.status !== 'archived' && isMishkatCycleItemScoped(ch, mishkatTrackId, circleSet))
      .map(ch => ch.id);
    const atqiniIds = atqiniAssignments
      .filter(a => !isAtqiniAssignmentArchived(a) && isMishkatCycleItemScoped(a, mishkatTrackId, circleSet))
      .map(a => a.id);
    const examIds = monthlyExams
      .filter(ex => !ex.archived && !ex.isArchived && isMishkatCycleItemScoped(ex, mishkatTrackId, circleSet))
      .map(ex => ex.id);
    return { challengeIds, atqiniIds, examIds };
  }, [challenges, atqiniAssignments, monthlyExams, mishkatTrackId, selectedCircleIdsForBatch]);

  const handleSaveBatchModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchName.trim()) {
      showToast('يرجى كتابة اسم الدفعة أولاً', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const resolvedIcon = (batchIcon || '⭐️').trim() || '⭐️';
    const trimmedStartHijri = batchStartDateHijri.trim();
    const trimmedEndHijri = batchEndDateHijri.trim();
    const computedCycleLabel =
      batchCycleLabel.trim() ||
      formatHijriDateRangeLabel(trimmedStartHijri, trimmedEndHijri) ||
      activeCycleLabel;
    const parsedDefaultFee = parseOptionalNumericInput(batchDefaultFeeInput);
    const expOverride = parseOptionalNumericInput(batchOverrideExpectedInput);
    const colOverride = parseOptionalNumericInput(batchOverrideCollectedInput);
    const remOverride = parseOptionalNumericInput(batchOverrideRemainingInput);
    const nextOverrides =
      expOverride !== undefined || colOverride !== undefined || remOverride !== undefined
        ? {
            ...(expOverride !== undefined ? { totalExpected: expOverride } : {}),
            ...(colOverride !== undefined ? { totalCollected: colOverride } : {}),
            ...(remOverride !== undefined ? { totalRemaining: remOverride } : {})
          }
        : undefined;

    if (editingBatchId) {
      const existingTarget = savedBatches.find(b => b.id === editingBatchId);
      const rawAllBatches = isSaqaaMode
        ? (Array.isArray(settings?.saqaaBatches) ? settings!.saqaaBatches : [])
        : (Array.isArray(settings?.mishkatBatches) ? settings!.mishkatBatches : []);
      const circleSet = new Set(selectedCircleIdsForBatch);

      if (editingBatchId === liveActiveBatch.id && !existingTarget) {
        const chosenCircles = mishkatCircles.filter(c => circleSet.has(c.id));
        const chosenStudents = mishkatStudents.filter(
          s => circleSet.has(s.circleId) && !(s.batchId && archivedBatchIds.has(s.batchId))
        );
        const metrics = buildBatchMetrics(
          chosenStudents,
          chosenCircles,
          computedCycleLabel || liveActiveBatch.cycleLabel,
          {
            batchNameFallback: batchName.trim(),
            startDateHijri: trimmedStartHijri || undefined,
            endDateHijri: trimmedEndHijri || undefined,
            manualStudentCategories: liveActiveBatch.manualStudentCategories,
            manualStudentOrigins: liveActiveBatch.manualStudentOrigins,
            manualStudentWithdrawn: liveActiveBatch.manualStudentWithdrawn,
            manualStudentPayments: liveActiveBatch.manualStudentPayments,
            customDefaultFee: parsedDefaultFee,
            financialOverrides: nextOverrides
          }
        );
        const nextActiveRecord: MishkatBatchRecord = stripUndefinedFromBatch({
          ...liveActiveBatch,
          trackId: mishkatTrackId,
          name: batchName.trim(),
          themeIcon: resolvedIcon,
          accentColor: batchAccent,
          cycleLabel: computedCycleLabel || liveActiveBatch.cycleLabel,
          startDateHijri: trimmedStartHijri || undefined,
          endDateHijri: trimmedEndHijri || undefined,
          notes: batchNotes.trim(),
          hasExplicitCircleSelection: true,
          customDefaultFee: parsedDefaultFee,
          financialOverrides: nextOverrides,
          circleIds: selectedCircleIdsForBatch,
          studentIds: metrics.studentsSnapshot.map(s => s.studentId),
          initialStudentCount: metrics.studentsSnapshot.length,
          activeStudentCount: metrics.activeCount,
          continuingStudentCount: metrics.continuingCount,
          newStudentCount: metrics.newCount,
          continuingCompletedCount: metrics.continuingCompletedCount,
          continuingWithdrawnCount: metrics.continuingWithdrawnCount,
          newCompletedCount: metrics.newCompletedCount,
          newWithdrawnCount: metrics.newWithdrawnCount,
          completedCount: metrics.completedCount,
          withdrawnCount: metrics.withdrawnCount,
          circlesSummary: metrics.circlesSummary,
          studentsSnapshot: metrics.studentsSnapshot,
          financialSummary: metrics.financialSummary,
          statsSummary: metrics.statsSummary,
          updatedAt: nowIso
        });
        setIsCreateModalOpen(false);
        if (selectedBatchDetail?.id === editingBatchId) {
          setSelectedBatchDetail(nextActiveRecord);
        }
        showToast('تم الحفظ ✅');
        void updateSettings(
          isSaqaaMode
            ? {
                saqaaBatches: [nextActiveRecord, ...rawAllBatches.filter(b => b.id !== nextActiveRecord.id)]
              }
            : {
                mishkatCycleConfig: {
                  ...cycleConfig,
                  activeBatchName: batchName.trim(),
                  cycleLabel: computedCycleLabel || cycleConfig.cycleLabel,
                  updatedAt: nowIso
                },
                mishkatBatches: [nextActiveRecord, ...rawAllBatches.filter(b => b.id !== nextActiveRecord.id)]
              },
          true
        );
        return;
      }

      const targetSource = existingTarget || archivedBatches.find(b => b.id === editingBatchId) || liveActiveBatch;
      const baseEdited: MishkatBatchRecord = stripUndefinedFromBatch({
        ...targetSource,
        id: existingTarget?.id || (targetSource.isAutoDerived ? `batch-${Date.now()}` : targetSource.id),
        name: batchName.trim(),
        themeIcon: resolvedIcon,
        accentColor: batchAccent,
        cycleLabel: computedCycleLabel || targetSource.cycleLabel,
        startDateHijri: trimmedStartHijri || undefined,
        endDateHijri: trimmedEndHijri || undefined,
        notes: batchNotes.trim(),
        hasExplicitCircleSelection: true,
        circleIds: selectedCircleIdsForBatch,
        customDefaultFee: parsedDefaultFee,
        financialOverrides: nextOverrides,
        isAutoDerived: false,
        updatedAt: nowIso
      });

      const updatedRecord = stripUndefinedFromBatch(
        baseEdited.status === 'active'
          ? (() => {
              const chosenCircles = mishkatCircles.filter(c => circleSet.has(c.id));
              const chosenStudents = mishkatStudents.filter(
                s => circleSet.has(s.circleId) && !(s.batchId && archivedBatchIds.has(s.batchId))
              );
              const metrics = buildBatchMetrics(chosenStudents, chosenCircles, baseEdited.cycleLabel, {
                batchNameFallback: baseEdited.name,
                startDateHijri: baseEdited.startDateHijri,
                endDateHijri: baseEdited.endDateHijri,
                manualStudentCategories: baseEdited.manualStudentCategories,
                manualStudentOrigins: baseEdited.manualStudentOrigins,
                manualStudentWithdrawn: baseEdited.manualStudentWithdrawn,
                manualStudentPayments: baseEdited.manualStudentPayments,
                customDefaultFee: parsedDefaultFee,
                financialOverrides: nextOverrides
              });
              return {
                ...baseEdited,
                initialStudentCount: metrics.studentsSnapshot.length,
                activeStudentCount: metrics.activeCount,
                continuingStudentCount: metrics.continuingCount,
                newStudentCount: metrics.newCount,
                continuingCompletedCount: metrics.continuingCompletedCount,
                continuingWithdrawnCount: metrics.continuingWithdrawnCount,
                newCompletedCount: metrics.newCompletedCount,
                newWithdrawnCount: metrics.newWithdrawnCount,
                completedCount: metrics.completedCount,
                withdrawnCount: metrics.withdrawnCount,
                studentIds: metrics.studentsSnapshot.map(s => s.studentId),
                circlesSummary: metrics.circlesSummary,
                studentsSnapshot: metrics.studentsSnapshot,
                financialSummary: metrics.financialSummary,
                statsSummary: metrics.statsSummary
              };
            })()
          : reconcileBatchWithMonthRecords(baseEdited)
      );

      // Close modal optimistically in 0ms and persist to Firestore in background
      setIsCreateModalOpen(false);
      if (selectedBatchDetail?.id === editingBatchId) {
        setSelectedBatchDetail(updatedRecord);
      }
      showToast('تم الحفظ ✅');

      const updatedBatchList = [
        updatedRecord,
        ...rawAllBatches.filter(b => b.id !== updatedRecord.id && b.id !== editingBatchId)
      ];
      void updateSettings(
        isSaqaaMode ? { saqaaBatches: updatedBatchList } : { mishkatBatches: updatedBatchList },
        true
      );
      return;
    }

    // Closing current month & archiving it as a snapshot Batch (strictly scoped to selected circles)
    const circleSet = new Set(selectedCircleIdsForBatch);
    const chosenCircles = mishkatCircles.filter(c => circleSet.has(c.id));
    const chosenStudents = liveCurrentCohortStudents.filter(s => circleSet.has(s.circleId));
    const metrics = buildBatchMetrics(
      chosenStudents,
      chosenCircles,
      computedCycleLabel,
      {
        batchNameFallback: batchName.trim(),
        startDateHijri: trimmedStartHijri || undefined,
        endDateHijri: trimmedEndHijri || undefined,
        customDefaultFee: parsedDefaultFee,
        financialOverrides: nextOverrides
      }
    );

    const activePlanIdsToArchive = archivePlansOnClose
      ? mishkatPlans
          .filter(p => p.status !== 'archived' && !p.isArchived)
          .filter(p => !p.circleId || circleSet.has(p.circleId))
          .map(p => p.id)
      : [];

    const activeChallengeIdsToArchive = archiveCycleItemsOnClose
      ? activeCycleItemsPreview.challengeIds
      : [];
    const activeAtqiniIdsToArchive = archiveCycleItemsOnClose
      ? activeCycleItemsPreview.atqiniIds
      : [];
    const activeExamIdsToArchive = archiveCycleItemsOnClose
      ? activeCycleItemsPreview.examIds
      : [];

    const chosenStudentIds = metrics.studentsSnapshot.map(s => s.studentId);
    const cycleSnapshots = buildBatchCycleSnapshots({
      trackId: mishkatTrackId,
      circleIds: chosenCircles.map(c => c.id),
      studentIds: chosenStudentIds,
      circles: mishkatCircles,
      students: mishkatStudents,
      challenges,
      studentChallengeSubmissions,
      atqiniAssignments,
      studentAtqiniSubmissions,
      monthlyExams,
      studentExamResults,
      dailyRecords,
      attendanceRecords,
      targetChallengeIds: activeChallengeIdsToArchive,
      targetAtqiniIds: activeAtqiniIdsToArchive,
      targetExamIds: activeExamIdsToArchive
    });

    const newBatch: MishkatBatchRecord = stripUndefinedFromBatch({
      id: `batch-${Date.now()}`,
      trackId: mishkatTrackId,
      name: batchName.trim(),
      themeIcon: resolvedIcon,
      accentColor: batchAccent,
      cycleLabel: computedCycleLabel,
      startDateHijri: trimmedStartHijri || undefined,
      endDateHijri: trimmedEndHijri || undefined,
      status: 'archived',
      hasExplicitCircleSelection: true,
      customDefaultFee: parsedDefaultFee,
      financialOverrides: nextOverrides,
      initialStudentCount: metrics.studentsSnapshot.length,
      activeStudentCount: metrics.activeCount,
      continuingStudentCount: metrics.continuingCount,
      newStudentCount: metrics.newCount,
      continuingCompletedCount: metrics.continuingCompletedCount,
      continuingWithdrawnCount: metrics.continuingWithdrawnCount,
      newCompletedCount: metrics.newCompletedCount,
      newWithdrawnCount: metrics.newWithdrawnCount,
      completedCount: metrics.completedCount,
      withdrawnCount: metrics.withdrawnCount,
      circleIds: chosenCircles.map(c => c.id),
      studentIds: chosenStudentIds,
      planIds: activePlanIdsToArchive,
      challengeIds: cycleSnapshots.challengeIds,
      atqiniIds: cycleSnapshots.atqiniIds,
      examIds: cycleSnapshots.examIds,
      circlesSummary: metrics.circlesSummary,
      studentsSnapshot: metrics.studentsSnapshot,
      challengesSnapshot: cycleSnapshots.challengesSnapshot,
      atqiniSnapshot: cycleSnapshots.atqiniSnapshot,
      examsSnapshot: cycleSnapshots.examsSnapshot,
      archivedChallenges: cycleSnapshots.archivedChallenges,
      archivedTajweed: cycleSnapshots.archivedTajweed,
      archivedExams: cycleSnapshots.archivedExams,
      attendanceStatsSnapshot: cycleSnapshots.attendanceStatsSnapshot,
      recitationStatsSnapshot: cycleSnapshots.recitationStatsSnapshot,
      financialSummary: metrics.financialSummary,
      statsSummary: metrics.statsSummary,
      notes: batchNotes.trim(),
      createdAt: nowIso,
      closedAt: nowIso,
      updatedAt: nowIso
    });

    const nextCycleCfg = nextCycleLabelInput.trim()
      ? {
          ...cycleConfig,
          cycleLabel: nextCycleLabelInput.trim(),
          activeBatchName: `الدفعة النشطة — ${nextCycleLabelInput.trim()}`,
          updatedAt: nowIso
        }
      : undefined;

    setIsCreateModalOpen(false);
    showToast('تم حفظ الدفعة وإغلاق الدورة الشاملة ✅');

    void closeCurrentMishkatCycleAsBatch(newBatch, {
      archiveWithdrawnStudents: archiveWithdrawnOnClose,
      archivePlanIds: activePlanIdsToArchive,
      archiveCircleIds: archiveCirclesOnClose ? selectedCircleIdsForBatch : [],
      archiveChallengeIds: activeChallengeIdsToArchive,
      archiveAtqiniIds: activeAtqiniIdsToArchive,
      archiveExamIds: activeExamIdsToArchive,
      lockCycleLogs: archiveCycleItemsOnClose,
      nextCycleConfig: nextCycleCfg
    });
  };

  const handleConfirmDeleteBatch = () => {
    if (!batchToDelete) return;
    const target = batchToDelete;
    const normalizedCycle = normalizeHijriCycleLabel(target.cycleLabel, currentHijri.year).trim();
    const existingKeys = isSaqaaMode
      ? (Array.isArray(settings?.deletedSaqaaBatchKeys) ? settings!.deletedSaqaaBatchKeys : [])
      : (Array.isArray(settings?.deletedMishkatBatchKeys) ? settings!.deletedMishkatBatchKeys : []);
    const nextDeletedKeys = Array.from(
      new Set([
        ...existingKeys,
        target.id,
        target.cycleLabel.trim(),
        ...(normalizedCycle ? [normalizedCycle] : [])
      ])
    );
    const rawAllBatches = isSaqaaMode
      ? (Array.isArray(settings?.saqaaBatches) ? settings!.saqaaBatches : [])
      : (Array.isArray(settings?.mishkatBatches) ? settings!.mishkatBatches : []);
    const nextBatches = rawAllBatches.filter(b => b.id !== target.id);

    // Optimistic 0ms UI removal
    setBatchToDelete(null);
    setIsCreateModalOpen(false);
    if (selectedBatchDetail?.id === target.id) {
      setSelectedBatchDetail(null);
    }
    showToast(`تم حذف «${target.name}» من سجل الدفعات ✅`);

    void updateSettings(
      isSaqaaMode
        ? {
            saqaaBatches: nextBatches,
            deletedSaqaaBatchKeys: nextDeletedKeys
          }
        : {
            mishkatBatches: nextBatches,
            deletedMishkatBatchKeys: nextDeletedKeys
          },
      true
    );
  };

  const handlePinDerivedBatch = (batch: MishkatBatchRecord) => {
    const nowIso = new Date().toISOString();
    const pinned: MishkatBatchRecord = stripUndefinedFromBatch({
      ...batch,
      trackId: mishkatTrackId,
      id: `batch-${Date.now()}`,
      isAutoDerived: false,
      updatedAt: nowIso
    });
    const rawAllBatches = isSaqaaMode
      ? (Array.isArray(settings?.saqaaBatches) ? settings!.saqaaBatches : [])
      : (Array.isArray(settings?.mishkatBatches) ? settings!.mishkatBatches : []);
    showToast(`تم تثبيت أرشيف «${batch.name}» في سجل الدفعات المعتمد ✅`);
    void updateSettings(
      isSaqaaMode ? { saqaaBatches: [pinned, ...rawAllBatches] } : { mishkatBatches: [pinned, ...rawAllBatches] },
      true
    );
  };

  const persistUpdatedBatchRecord = (updatedBatch: MishkatBatchRecord) => {
    const nowIso = new Date().toISOString();
    const rawAllBatches = isSaqaaMode
      ? (Array.isArray(settings?.saqaaBatches) ? settings!.saqaaBatches : [])
      : (Array.isArray(settings?.mishkatBatches) ? settings!.mishkatBatches : []);
    const normalizedId = updatedBatch.isAutoDerived ? `batch-${Date.now()}` : updatedBatch.id;
    const savedRecord: MishkatBatchRecord = stripUndefinedFromBatch({
      ...updatedBatch,
      trackId: mishkatTrackId,
      id: normalizedId,
      isAutoDerived: false,
      updatedAt: nowIso
    });

    setSelectedBatchDetail(savedRecord);
    const updatedList = [
      savedRecord,
      ...rawAllBatches.filter(b => b.id !== savedRecord.id && b.id !== updatedBatch.id)
    ];
    void updateSettings(
      isSaqaaMode ? { saqaaBatches: updatedList } : { mishkatBatches: updatedList },
      true
    );
  };

  const applyUpdatedSnapshotsAndPersist = (
    batch: MishkatBatchRecord,
    nextSnapshots: MishkatBatchStudentSnapshot[],
    extraPatch: Partial<MishkatBatchRecord>,
    toastMessage: string
  ) => {
    const counts = computeBatchRetentionCounts(nextSnapshots);
    const withdrawnCollectedAmount = nextSnapshots
      .filter(s => getSnapshotOriginAndWithdrawn(s).isWithdrawn)
      .reduce((sum, s) => sum + (Number(s.paidAmount) || 0), 0);

    const updatedBatch: MishkatBatchRecord = {
      ...batch,
      ...extraPatch,
      studentsSnapshot: nextSnapshots,
      initialStudentCount: counts.totalStarted,
      continuingStudentCount: counts.continuingTotal,
      newStudentCount: counts.newTotal,
      continuingCompletedCount: counts.continuingCompleted,
      continuingWithdrawnCount: counts.continuingWithdrawn,
      newCompletedCount: counts.newCompleted,
      newWithdrawnCount: counts.newWithdrawn,
      completedCount: counts.completedTotal,
      activeStudentCount: counts.completedTotal,
      withdrawnCount: counts.withdrawnTotal,
      financialSummary: {
        ...batch.financialSummary,
        withdrawnCollectedAmount
      }
    };

    persistUpdatedBatchRecord(updatedBatch);
    showToast(toastMessage);
  };

  const handleSetStudentOrigin = (
    batch: MishkatBatchRecord,
    studentId: string,
    nextOrigin: 'continuing' | 'new'
  ) => {
    const nextManualOrigins: Record<string, 'continuing' | 'new'> = {
      ...(batch.manualStudentOrigins || {}),
      [studentId]: nextOrigin
    };

    const nextSnapshots: MishkatBatchStudentSnapshot[] = (batch.studentsSnapshot || []).map(snap => {
      if (snap.studentId !== studentId) return snap;
      const { isWithdrawn } = getSnapshotOriginAndWithdrawn(snap);
      return {
        ...snap,
        enrollmentOrigin: nextOrigin,
        withdrawnMidCycle: isWithdrawn,
        batchCategory: isWithdrawn ? 'withdrawn' : nextOrigin
      };
    });

    const nextManualCategories: Record<string, MishkatBatchStudentCategory> = {
      ...(batch.manualStudentCategories || {})
    };
    const targetSnap = nextSnapshots.find(s => s.studentId === studentId);
    if (targetSnap) {
      nextManualCategories[studentId] = targetSnap.batchCategory || nextOrigin;
    }

    applyUpdatedSnapshotsAndPersist(
      batch,
      nextSnapshots,
      {
        manualStudentOrigins: nextManualOrigins,
        manualStudentCategories: nextManualCategories
      },
      `تم تحديث صفة التسجيل إلى «${nextOrigin === 'new' ? 'مستجدة' : 'مستمرة'}» ✅`
    );
  };

  const handleToggleStudentWithdrawn = (
    batch: MishkatBatchRecord,
    studentId: string,
    nextWithdrawn: boolean
  ) => {
    const nextManualWithdrawn: Record<string, boolean> = {
      ...(batch.manualStudentWithdrawn || {}),
      [studentId]: nextWithdrawn
    };
    const nextManualOrigins: Record<string, 'continuing' | 'new'> = {
      ...(batch.manualStudentOrigins || {})
    };

    const nextSnapshots: MishkatBatchStudentSnapshot[] = (batch.studentsSnapshot || []).map(snap => {
      if (snap.studentId !== studentId) return snap;
      const { origin } = getSnapshotOriginAndWithdrawn(snap);
      if (!nextManualOrigins[studentId]) {
        nextManualOrigins[studentId] = origin;
      }
      return {
        ...snap,
        enrollmentOrigin: origin,
        withdrawnMidCycle: nextWithdrawn,
        batchCategory: nextWithdrawn ? 'withdrawn' : origin
      };
    });

    const nextManualCategories: Record<string, MishkatBatchStudentCategory> = {
      ...(batch.manualStudentCategories || {})
    };
    const targetSnap = nextSnapshots.find(s => s.studentId === studentId);
    if (targetSnap) {
      nextManualCategories[studentId] = targetSnap.batchCategory || 'continuing';
    }

    applyUpdatedSnapshotsAndPersist(
      batch,
      nextSnapshots,
      {
        manualStudentOrigins: nextManualOrigins,
        manualStudentWithdrawn: nextManualWithdrawn,
        manualStudentCategories: nextManualCategories
      },
      nextWithdrawn
        ? 'تم تسجيل الطالبة كمنسحبة مع الإبقاء على أصل تسجيلها ✅'
        : 'تم إلغاء حالة الانسحاب وإعادتها ضمن المكملات ✅'
    );
  };

  const normalizeStudentNameKey = (name?: string): string =>
    (name || '').trim().replace(/\s+/g, ' ').toLowerCase();

  const buildWhatsAppUrl = (phone?: string): string | null => {
    const digits = toWesternDigits(phone || '').replace(/\D/g, '');
    if (!digits) return null;
    if (digits.startsWith('05') && digits.length === 10) {
      return `https://wa.me/966${digits.slice(1)}`;
    }
    if (digits.startsWith('5') && digits.length === 9) {
      return `https://wa.me/966${digits}`;
    }
    return `https://wa.me/${digits}`;
  };

  const isStudentAlreadyInActiveCohort = (name?: string): boolean => {
    const targetKey = normalizeStudentNameKey(name);
    if (!targetKey) return false;
    return mishkatStudents.some(
      s =>
        normalizeStudentNameKey(s.name) === targetKey &&
        !isMishkatBatchArchivedStudent(s, mishkatCircles, tracks, savedBatches)
    );
  };

  const openBatchStudentProfileModal = (
    batch: MishkatBatchRecord,
    snapshot: MishkatBatchStudentSnapshot
  ) => {
    const cleanTargetName = (snapshot.circleName || '').replace(/\(مؤرشفة\)/g, '').trim();
    const matchedActiveCircle =
      activeMishkatCircles.find(c => c.name.trim() === cleanTargetName) ||
      activeMishkatCircles.find(c => cleanTargetName && c.name.includes(cleanTargetName)) ||
      activeMishkatCircles[0];
    setRolloverTargetCircleId(matchedActiveCircle?.id || '');
    setProfileModalData({ batch, snapshot });
  };

  const handlePromoteStudentToActiveCohort = async (
    batch: MishkatBatchRecord,
    snapshot: MishkatBatchStudentSnapshot
  ) => {
    const liveStudent = mishkatStudents.find(s => s.id === snapshot.studentId);
    const fullName = (liveStudent?.name || snapshot.name || '').trim();
    if (!fullName) return;

    if (!rolloverTargetCircleId) {
      showToast('يرجى اختيار حلقة نشطة في الدفعة الجديدة أولاً', 'error');
      return;
    }

    if (isStudentAlreadyInActiveCohort(fullName)) {
      showToast(`الطالبة «${fullName}» موجودة بالفعل في الدفعة النشطة الحالية`, 'info');
      return;
    }

    const targetCircle = activeMishkatCircles.find(c => c.id === rolloverTargetCircleId);
    if (!targetCircle) {
      showToast('الحلقة المحددة غير نشطة أو غير متاحة', 'error');
      return;
    }

    setIsRollingOver(true);
    try {
      const nowIso = new Date().toISOString();
      const newStudentId = `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fallbackJoin = `${currentHijri.year}-${String(currentHijri.month).padStart(2, '0')}-${String(currentHijri.day).padStart(2, '0')}`;

      const activePartner = liveStudent?.partnerStudentId
        ? mishkatStudents.find(
            p =>
              p.id === liveStudent.partnerStudentId &&
              !isMishkatBatchArchivedStudent(p, mishkatCircles, tracks, savedBatches)
          )
        : undefined;

      const newStudentPayload: Partial<Student> = {
        id: newStudentId,
        code: liveStudent?.code || snapshot.code || `GH-${Math.floor(100 + Math.random() * 900)}`,
        name: fullName,
        phone: liveStudent?.phone || '',
        telegramUsername: liveStudent?.telegramUsername || '',
        email: liveStudent?.email || '',
        joinDate: liveStudent?.joinDate || fallbackJoin,
        status: 'active',
        archived: false,
        trackId: targetCircle.trackId || mishkatTrackId,
        circleId: targetCircle.id,
        batchId: liveActiveBatch.id,
        residence: liveStudent?.residence,
        age: liveStudent?.age,
        referralSource: liveStudent?.referralSource,
        dailyMemorizationTarget: liveStudent?.dailyMemorizationTarget,
        planApprovalStatus: liveStudent?.planApprovalStatus,
        partnerStudentId: activePartner?.id,
        partnerStudentName: activePartner?.name || liveStudent?.partnerStudentName,
        externalPartnerName: liveStudent?.externalPartnerName,
        externalPartnerContact: liveStudent?.externalPartnerContact,
        notes: liveStudent?.notes || '',
        createdAt: nowIso,
        updatedAt: nowIso
      };

      const cleanPayload = Object.fromEntries(
        Object.entries(newStudentPayload).filter(([, v]) => v !== undefined)
      ) as Partial<Student>;

      await createStudent(cleanPayload);

      // ضمان تصنيفها تلقائياً كـ «مستمرة» في الدفعة النشطة الجديدة دون التأثير على سجلها المؤرشف
      const rawAllBatches = isSaqaaMode
        ? (Array.isArray(settings?.saqaaBatches) ? settings!.saqaaBatches : [])
        : (Array.isArray(settings?.mishkatBatches) ? settings!.mishkatBatches : []);
      const existingActive = rawAllBatches.find(b => b.id === liveActiveBatch.id || b.status === 'active');
      const nextActiveBase: MishkatBatchRecord = existingActive || liveActiveBatch;
      const updatedActiveBatch: MishkatBatchRecord = stripUndefinedFromBatch({
        ...nextActiveBase,
        trackId: mishkatTrackId,
        manualStudentOrigins: {
          ...(nextActiveBase.manualStudentOrigins || {}),
          [newStudentId]: 'continuing'
        },
        manualStudentWithdrawn: {
          ...(nextActiveBase.manualStudentWithdrawn || {}),
          [newStudentId]: false
        },
        manualStudentCategories: {
          ...(nextActiveBase.manualStudentCategories || {}),
          [newStudentId]: 'continuing'
        },
        studentIds: Array.from(new Set([...(nextActiveBase.studentIds || []), newStudentId])),
        updatedAt: nowIso
      });

      const updatedActiveList = [
        updatedActiveBatch,
        ...rawAllBatches.filter(b => b.id !== updatedActiveBatch.id)
      ];
      void updateSettings(
        isSaqaaMode ? { saqaaBatches: updatedActiveList } : { mishkatBatches: updatedActiveList },
        true
      );

      setProfileModalData(null);
      showToast(`تم ترحيل «${fullName}» إلى حلقة «${targetCircle.name}» بصفة «مستمرة» ✅`);
    } catch {
      showToast('تعذر إتمام ترحيل الطالبة حالياً، يرجى المحاولة مجدداً', 'error');
    } finally {
      setIsRollingOver(false);
    }
  };

  const handleResyncBatchRoster = async (batch: MishkatBatchRecord) => {
    if (isSyncingBatch) return;
    setIsSyncingBatch(true);
    try {
      const effectiveCircleIds = resolveEffectiveBatchCircleIds(batch);
      const reconciled = reconcileBatchWithMonthRecords({
        ...batch,
        circleIds: effectiveCircleIds
      });

      if (reconciled.status === 'archived') {
        const synced = await syncArchivedBatchCycleData(reconciled.id, reconciled);
        const finalBatch = synced || reconciled;
        setSelectedBatchDetail(finalBatch);
        const chCount = (finalBatch.archivedChallenges || finalBatch.challengesSnapshot || []).length;
        const atqCount = (finalBatch.archivedTajweed || finalBatch.atqiniSnapshot || []).length;
        const exCount = (finalBatch.archivedExams || finalBatch.examsSnapshot || []).length;
        showToast(
          `تمت مزامنة بيانات الدورة والأرشيف (${finalBatch.initialStudentCount} طالبة • ${chCount} تحدي • ${atqCount} تجويد • ${exCount} اختبار) ✅`
        );
      } else {
        persistUpdatedBatchRecord(reconciled);
        showToast(`تمت مزامنة بيانات الدورة (${reconciled.initialStudentCount} طالبة) ✅`);
      }
    } finally {
      setIsSyncingBatch(false);
    }
  };

  const recomputeBatchFinancialSummaryFromSnapshots = (
    snapshots: MishkatBatchStudentSnapshot[]
  ): MishkatBatchRecord['financialSummary'] => {
    let totalExpected = 0;
    let totalCollected = 0;
    let totalRemaining = 0;
    let withdrawnCollectedAmount = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let exemptCount = 0;

    snapshots.forEach(s => {
      const isWithdrawnCat = s.batchCategory === 'withdrawn' || Boolean(s.withdrawnMidCycle);
      const isCancelled = s.paymentStatus === 'cancelled_before_start';
      const isExempt = !isCancelled && s.paymentStatus === 'exempt';
      const req = isCancelled || isExempt ? 0 : Math.max(0, Number(s.requiredAmount) || 0);
      const paid = isCancelled || isExempt ? 0 : Math.max(0, Number(s.paidAmount) || 0);

      if (isWithdrawnCat) {
        withdrawnCollectedAmount += paid;
      }
      if (isCancelled) {
        return;
      }
      if (isExempt) {
        exemptCount++;
        return;
      }
      const isPaid = s.paymentStatus === 'paid' || (paid >= req && req > 0);
      totalExpected += req;
      totalCollected += paid;
      totalRemaining += isPaid ? 0 : Math.max(0, req - paid);
      if (isPaid) {
        paidCount++;
      } else {
        pendingCount++;
        if (s.paymentStatus === 'partial' || (paid > 0 && paid < req)) {
          partialCount++;
        }
      }
    });

    return {
      totalExpected,
      totalCollected,
      totalRemaining,
      withdrawnCollectedAmount,
      paidCount,
      partialCount,
      pendingCount,
      exemptCount
    };
  };

  const handleUpdateBatchStudentPayment = (
    batch: MishkatBatchRecord,
    studentId: string,
    updates: {
      paymentStatus: PaymentStatus;
      requiredAmount?: number;
      paidAmount?: number;
    }
  ) => {
    const existingSnap = (batch.studentsSnapshot || []).find(s => s.studentId === studentId);
    const liveStudent = mishkatStudents.find(s => s.id === studentId);
    const defaultFeeInfo = isSaqaaMode
      ? { amount: mishkatTrack?.subscriptionFee?.amount ?? 50 }
      : resolveMishkatCycleFee(liveStudent?.joinDate || liveStudent?.createdAt, cycleConfig, 50);
    const fallbackFee =
      existingSnap && existingSnap.requiredAmount > 0
        ? existingSnap.requiredAmount
        : typeof batch.customDefaultFee === 'number'
        ? batch.customDefaultFee
        : isJumadaAlAkhirahBatch(batch)
        ? 40
        : defaultFeeInfo.amount;

    const nextStatus = updates.paymentStatus;
    let nextReq = updates.requiredAmount !== undefined ? Math.max(0, updates.requiredAmount) : fallbackFee;
    let nextPaid =
      updates.paidAmount !== undefined
        ? Math.max(0, updates.paidAmount)
        : existingSnap?.paidAmount ?? 0;

    if (nextStatus === 'cancelled_before_start' || nextStatus === 'exempt') {
      nextReq = 0;
      nextPaid = 0;
    } else if (nextStatus === 'paid' && updates.paidAmount === undefined) {
      nextPaid = nextReq;
    } else if (
      (nextStatus === 'pending' || nextStatus === 'withdrawn_unpaid') &&
      updates.paidAmount === undefined
    ) {
      nextPaid = 0;
    }

    const nextManualPayments = {
      ...(batch.manualStudentPayments || {}),
      [studentId]: {
        requiredAmount: nextReq,
        paidAmount: nextPaid,
        paymentStatus: nextStatus
      }
    };

    const nextSnapshots: MishkatBatchStudentSnapshot[] = (batch.studentsSnapshot || []).map(snap =>
      snap.studentId === studentId
        ? {
            ...snap,
            requiredAmount: nextReq,
            paidAmount: nextPaid,
            paymentStatus: nextStatus
          }
        : snap
    );

    const nextFinancialSummary = recomputeBatchFinancialSummaryFromSnapshots(nextSnapshots);
    const updatedBatch: MishkatBatchRecord = stripUndefinedFromBatch({
      ...batch,
      manualStudentPayments: nextManualPayments,
      studentsSnapshot: nextSnapshots,
      financialOverrides: undefined,
      financialSummary: nextFinancialSummary
    });

    setOpenPaymentMenuStudentId(null);
    setEditingPaymentAmount(null);
    persistUpdatedBatchRecord(updatedBatch);
    showToast('تم تحديث حالة ومبلغ الاشتراك في الدفعة ✅');

    // مزامنة سجل الاشتراك المرتبط في الخلفية ليبقى قسم الاشتراكات متطابقاً
    const matchingSub = studentSubscriptions.find(
      sub =>
        sub.studentId === studentId &&
        ((sub.cycleMonth || '').trim() === batch.cycleLabel.trim() ||
          (batch.status === 'active' && (sub.cycleMonth || '').trim() === activeCycleLabel.trim()))
    );
    if (matchingSub || batch.status === 'active') {
      void saveStudentSubscription({
        ...(matchingSub || {}),
        studentId,
        trackId: matchingSub?.trackId || liveStudent?.trackId || mishkatTrackId,
        cycleMonth: matchingSub?.cycleMonth || batch.cycleLabel || activeCycleLabel,
        requiredAmount: nextReq,
        paidAmount: nextPaid,
        status: nextStatus,
        paymentMethod:
          nextStatus === 'exempt'
            ? 'exempt'
            : matchingSub?.paymentMethod === 'exempt'
            ? 'bank_transfer'
            : (matchingSub?.paymentMethod || 'bank_transfer')
      });
    }
  };

  const handleToggleCircleInBatchDetail = (batch: MishkatBatchRecord, circleId: string) => {
    const currentEffective = resolveEffectiveBatchCircleIds(batch);
    const exists = currentEffective.includes(circleId);
    const nextCircleIds = exists
      ? currentEffective.filter(id => id !== circleId)
      : [...currentEffective, circleId];

    const updated =
      batch.status === 'active'
        ? (() => {
            const circleSet = new Set(nextCircleIds);
            const chosenCircles = mishkatCircles.filter(c => circleSet.has(c.id));
            const chosenStudents = mishkatStudents.filter(
              s => circleSet.has(s.circleId) && !(s.batchId && archivedBatchIds.has(s.batchId))
            );
            const metrics = buildBatchMetrics(chosenStudents, chosenCircles, batch.cycleLabel, {
              batchNameFallback: batch.name,
              startDateHijri: batch.startDateHijri,
              endDateHijri: batch.endDateHijri,
              manualStudentCategories: batch.manualStudentCategories,
              manualStudentOrigins: batch.manualStudentOrigins,
              manualStudentWithdrawn: batch.manualStudentWithdrawn,
              manualStudentPayments: batch.manualStudentPayments,
              customDefaultFee: batch.customDefaultFee,
              financialOverrides: batch.financialOverrides
            });
            return {
              ...batch,
              hasExplicitCircleSelection: true,
              circleIds: nextCircleIds,
              studentIds: metrics.studentsSnapshot.map(s => s.studentId),
              initialStudentCount: metrics.studentsSnapshot.length,
              activeStudentCount: metrics.activeCount,
              continuingStudentCount: metrics.continuingCount,
              newStudentCount: metrics.newCount,
              continuingCompletedCount: metrics.continuingCompletedCount,
              continuingWithdrawnCount: metrics.continuingWithdrawnCount,
              newCompletedCount: metrics.newCompletedCount,
              newWithdrawnCount: metrics.newWithdrawnCount,
              completedCount: metrics.completedCount,
              withdrawnCount: metrics.withdrawnCount,
              circlesSummary: metrics.circlesSummary,
              studentsSnapshot: metrics.studentsSnapshot,
              financialSummary: metrics.financialSummary,
              statsSummary: metrics.statsSummary
            };
          })()
        : reconcileBatchWithMonthRecords({
            ...batch,
            hasExplicitCircleSelection: true,
            circleIds: nextCircleIds
          });

    persistUpdatedBatchRecord(updated);
    showToast(exists ? 'تمت إزالة الحلقة من الدفعة وإعادة الاحتساب ✅' : 'تمت إضافة الحلقة للدفعة وإعادة الاحتساب ✅');
  };

  const handleSaveDetailFinancials = (batch: MishkatBatchRecord) => {
    const expOverride = parseOptionalNumericInput(detailExpectedInput);
    const colOverride = parseOptionalNumericInput(detailCollectedInput);
    const remOverride = parseOptionalNumericInput(detailRemainingInput);
    const nextOverrides =
      expOverride !== undefined || colOverride !== undefined || remOverride !== undefined
        ? {
            ...(expOverride !== undefined ? { totalExpected: expOverride } : {}),
            ...(colOverride !== undefined ? { totalCollected: colOverride } : {}),
            ...(remOverride !== undefined ? { totalRemaining: remOverride } : {})
          }
        : undefined;

    const updated =
      batch.status === 'active'
        ? (() => {
            const effectiveCircleIds = resolveEffectiveBatchCircleIds(batch);
            const circleSet = new Set(effectiveCircleIds);
            const chosenCircles = mishkatCircles.filter(c => circleSet.has(c.id));
            const chosenStudents = mishkatStudents.filter(
              s => circleSet.has(s.circleId) && !(s.batchId && archivedBatchIds.has(s.batchId))
            );
            const metrics = buildBatchMetrics(chosenStudents, chosenCircles, batch.cycleLabel, {
              batchNameFallback: batch.name,
              startDateHijri: batch.startDateHijri,
              endDateHijri: batch.endDateHijri,
              manualStudentCategories: batch.manualStudentCategories,
              manualStudentPayments: batch.manualStudentPayments,
              customDefaultFee: batch.customDefaultFee,
              financialOverrides: nextOverrides
            });
            return {
              ...batch,
              financialOverrides: nextOverrides,
              financialSummary: metrics.financialSummary
            };
          })()
        : reconcileBatchWithMonthRecords({
            ...batch,
            financialOverrides: nextOverrides
          });

    setShowFinancialEditorInDetail(false);
    persistUpdatedBatchRecord(updated);
    showToast('تم تحديث البيانات المالية للدفعة ✅');
  };

  const handleAddMissingStudentToBatch = (batch: MishkatBatchRecord, studentId: string) => {
    if (!studentId) return;
    const nextExcluded = (batch.excludedStudentIds || []).filter(id => id !== studentId);
    const nextStudentIds = Array.from(new Set([...(batch.studentIds || []), studentId]));
    const st = mishkatStudents.find(s => s.id === studentId);
    const effectiveCircles = resolveEffectiveBatchCircleIds(batch);
    const nextCircleIds =
      st?.circleId && !effectiveCircles.includes(st.circleId)
        ? [...effectiveCircles, st.circleId]
        : effectiveCircles;

    const reconciled = reconcileBatchWithMonthRecords({
      ...batch,
      hasExplicitCircleSelection: true,
      studentIds: nextStudentIds,
      circleIds: nextCircleIds,
      excludedStudentIds: nextExcluded
    });

    setStudentToAddToBatch('');
    persistUpdatedBatchRecord(reconciled);
    showToast(`تمت إضافة «${st?.name || 'الطالبة'}» إلى الدفعة ✅`);
  };

  const availableStudentsToAdd = useMemo(() => {
    if (!selectedBatchDetail) return [];
    const existingIds = new Set((selectedBatchDetail.studentsSnapshot || []).map(s => s.studentId));
    const allowedCircles = new Set(resolveEffectiveBatchCircleIds(selectedBatchDetail));
    return mishkatStudents.filter(
      s => !existingIds.has(s.id) && (allowedCircles.size === 0 || allowedCircles.has(s.circleId))
    );
  }, [selectedBatchDetail, mishkatStudents]);

  const filteredDetailStudents = useMemo(() => {
    if (!selectedBatchDetail?.studentsSnapshot) return [];
    const q = detailSearch.trim().toLowerCase();
    return selectedBatchDetail.studentsSnapshot.filter(st => {
      const { origin, isWithdrawn } = getSnapshotOriginAndWithdrawn(st);
      if (detailFilter === 'continuing' && origin !== 'continuing') return false;
      if (detailFilter === 'new' && origin !== 'new') return false;
      if (detailFilter === 'completed' && isWithdrawn) return false;
      if (detailFilter === 'withdrawn' && !isWithdrawn) return false;
      if (q && !st.name.toLowerCase().includes(q) && !(st.circleName || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [selectedBatchDetail, detailFilter, detailSearch]);

  const detailRetention = useMemo(
    () =>
      selectedBatchDetail
        ? computeBatchRetentionCounts(selectedBatchDetail.studentsSnapshot || [], selectedBatchDetail)
        : null,
    [selectedBatchDetail]
  );

  const resolvedBatchCycleArchive = useMemo(() => {
    if (!selectedBatchDetail) return null;
    const effectiveCircleIds = resolveEffectiveBatchCircleIds(selectedBatchDetail);
    const circleSet = new Set(effectiveCircleIds);
    const effectiveStudentIds = (selectedBatchDetail.studentsSnapshot || []).map(s => s.studentId);
    const scope = resolveBatchScope(
      selectedBatchDetail.cycleLabel,
      selectedBatchDetail.name,
      selectedBatchDetail.startDateHijri,
      selectedBatchDetail.endDateHijri
    );
    const isActiveBatchView = selectedBatchDetail.status === 'active';

    const matchedChallengeIds = challenges
      .filter(ch => {
        if (!isMishkatCycleItemScoped(ch, mishkatTrackId, circleSet)) return false;
        if (selectedBatchDetail.challengeIds?.includes(ch.id)) return true;
        if (ch.batchId && ch.batchId === selectedBatchDetail.id) return true;
        if (isActiveBatchView) return !ch.archived && !ch.isArchived && ch.status !== 'archived';
        if (ch.archivedCycleLabel && scope && doesCycleLabelMatchScope(ch.archivedCycleLabel, scope, currentHijri.year)) {
          return true;
        }
        if (scope && (doesDateMatchScope(ch.startDate, scope) || doesDateMatchScope(ch.endDate, scope))) {
          return true;
        }
        return false;
      })
      .map(ch => ch.id);

    const matchedAtqiniIds = atqiniAssignments
      .filter(a => {
        if (!isMishkatCycleItemScoped(a, mishkatTrackId, circleSet)) return false;
        if (selectedBatchDetail.atqiniIds?.includes(a.id)) return true;
        if (a.batchId && a.batchId === selectedBatchDetail.id) return true;
        if (isActiveBatchView) return !isAtqiniAssignmentArchived(a);
        if (a.archivedCycleLabel && scope && doesCycleLabelMatchScope(a.archivedCycleLabel, scope, currentHijri.year)) {
          return true;
        }
        if (scope && (doesDateMatchScope(a.publishedDate, scope) || doesDateMatchScope(a.dueDate, scope))) {
          return true;
        }
        return false;
      })
      .map(a => a.id);

    const matchedExamIds = monthlyExams
      .filter(ex => {
        if (!isMishkatCycleItemScoped(ex, mishkatTrackId, circleSet)) return false;
        if (selectedBatchDetail.examIds?.includes(ex.id)) return true;
        if (ex.batchId && ex.batchId === selectedBatchDetail.id) return true;
        if (isActiveBatchView) return !ex.archived && !ex.isArchived;
        if (ex.archivedCycleLabel && scope && doesCycleLabelMatchScope(ex.archivedCycleLabel, scope, currentHijri.year)) {
          return true;
        }
        if (
          scope &&
          (doesDateMatchScope(ex.examDateGregorian, scope) ||
            (scope.monthIndex ? doesTextMatchHijriMonth(ex.examDateHijri || ex.title, scope.monthIndex, scope.hijriYear) : false))
        ) {
          return true;
        }
        return false;
      })
      .map(ex => ex.id);

    const computedFallback = buildBatchCycleSnapshots({
      trackId: mishkatTrackId,
      circleIds: effectiveCircleIds,
      studentIds: effectiveStudentIds,
      circles: mishkatCircles,
      students: mishkatStudents,
      challenges,
      studentChallengeSubmissions,
      atqiniAssignments,
      studentAtqiniSubmissions,
      monthlyExams,
      studentExamResults,
      dailyRecords,
      attendanceRecords,
      targetChallengeIds: matchedChallengeIds,
      targetAtqiniIds: matchedAtqiniIds,
      targetExamIds: matchedExamIds
    });

    const savedChallenges =
      selectedBatchDetail.archivedChallenges && selectedBatchDetail.archivedChallenges.length > 0
        ? selectedBatchDetail.archivedChallenges
        : selectedBatchDetail.challengesSnapshot;
    const savedAtqini =
      selectedBatchDetail.archivedTajweed && selectedBatchDetail.archivedTajweed.length > 0
        ? selectedBatchDetail.archivedTajweed
        : selectedBatchDetail.atqiniSnapshot;
    const savedExams =
      selectedBatchDetail.archivedExams && selectedBatchDetail.archivedExams.length > 0
        ? selectedBatchDetail.archivedExams
        : selectedBatchDetail.examsSnapshot;

    const hasSavedChallenges = Boolean(savedChallenges && savedChallenges.length > 0);
    const hasSavedAtqini = Boolean(savedAtqini && savedAtqini.length > 0);
    const hasSavedExams = Boolean(savedExams && savedExams.length > 0);

    return {
      challengesSnapshot: hasSavedChallenges
        ? savedChallenges!
        : computedFallback.challengesSnapshot,
      atqiniSnapshot: hasSavedAtqini
        ? savedAtqini!
        : computedFallback.atqiniSnapshot,
      examsSnapshot: hasSavedExams
        ? savedExams!
        : computedFallback.examsSnapshot,
      attendanceStats: selectedBatchDetail.attendanceStatsSnapshot || computedFallback.attendanceStatsSnapshot,
      recitationStats: selectedBatchDetail.recitationStatsSnapshot || computedFallback.recitationStatsSnapshot
    };
  }, [
    selectedBatchDetail,
    mishkatTrackId,
    mishkatCircles,
    mishkatStudents,
    challenges,
    studentChallengeSubmissions,
    atqiniAssignments,
    studentAtqiniSubmissions,
    monthlyExams,
    studentExamResults,
    dailyRecords,
    attendanceRecords,
    currentHijri.year
  ]);

  const computeOffsetIsoDate = (daysToAdd: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + daysToAdd);
    return d.toISOString().split('T')[0];
  };

  const handleCloneChallengeToActive = async (snap: MishkatBatchChallengeSnapshot) => {
    if (cloningItemKey) return;
    setCloningItemKey(snap.challengeId);
    try {
      const todayIso = getTodayISO();
      const endIso = computeOffsetIsoDate(7);
      const validCircleId =
        snap.circleId && activeMishkatCircles.some(c => c.id === snap.circleId)
          ? snap.circleId
          : undefined;
      await createChallenge({
        trackId: mishkatTrackId,
        ...(validCircleId ? { circleId: validCircleId } : {}),
        title: snap.title,
        type: snap.type || 'thursday_challenge',
        description: snap.description || '',
        startDate: todayIso,
        endDate: endIso,
        requiredSurahs: snap.requiredSurahs || '',
        repetitionRequirements: snap.repetitionRequirements || '',
        completionConditions: snap.completionConditions || '',
        dueDateDescription: snap.dueDateDescription || '',
        maxTotalPoints: snap.maxTotalPoints || 10,
        earlyPrepPoints: snap.earlyPrepPoints || 2,
        includesPeerReview: Boolean(snap.includesPeerReview),
        tasks: (snap.tasks || []).map((t, idx) => ({
          ...t,
          id: `task-${Date.now()}-${idx}`
        })),
        status: 'active',
        isArchived: false
      });
      showToast(`تم استنساخ تحدي «${snap.title}» إلى الدورة الحالية النشطة بنجاح ✅`);
    } finally {
      setCloningItemKey(null);
    }
  };

  const handleCloneAtqiniToActive = async (snap: MishkatBatchAtqiniSnapshot) => {
    if (cloningItemKey) return;
    setCloningItemKey(snap.assignmentId);
    try {
      const todayIso = getTodayISO();
      const dueIso = computeOffsetIsoDate(7);
      const validCircleId =
        snap.circleId && activeMishkatCircles.some(c => c.id === snap.circleId)
          ? snap.circleId
          : undefined;
      await createAtqiniAssignment({
        trackId: mishkatTrackId,
        ...(validCircleId ? { circleId: validCircleId } : {}),
        title: snap.title,
        tajweedRule: snap.tajweedRule || '',
        description: snap.description || '',
        sheikhVideoUrl: snap.sheikhVideoUrl || '',
        publishedDate: todayIso,
        dueDate: dueIso,
        requiredInstructions: snap.requiredInstructions || '',
        examplesRequirement: snap.examplesRequirement || '',
        recitationRuleApplication: snap.recitationRuleApplication || '',
        maxScore: snap.maxScore || 10,
        status: 'active',
        archived: false,
        isArchived: false
      });
      showToast(`تم استنساخ واجب «${snap.title}» إلى واجبات التجويد الحالية بنجاح ✅`);
    } finally {
      setCloningItemKey(null);
    }
  };

  const liveActiveRetention = useMemo(
    () => computeBatchRetentionCounts(liveActiveBatch.studentsSnapshot || [], liveActiveBatch),
    [liveActiveBatch]
  );

  const paymentBadge = (status: PaymentStatus, interactive = false) => {
    const interactiveCls = interactive ? 'cursor-pointer hover:opacity-85 transition active:scale-95' : '';
    switch (status) {
      case 'paid':
        return <span className={`text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>مدفوع</span>;
      case 'partial':
        return <span className={`text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>جزئي</span>;
      case 'withdrawn_unpaid':
        return <span className={`text-[11px] font-bold text-[#9A5643] bg-[#FDF6F2] border border-[#E5C3B3] px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>منسحبة (غير مسددة)</span>;
      case 'cancelled_before_start':
        return <span className={`text-[11px] font-bold text-stone-500 bg-stone-100 border border-stone-200 px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>انسحبت قبل البدء (ملغاة)</span>;
      case 'exempt':
        return <span className={`text-[11px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>معفاة</span>;
      default:
        return <span className={`text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg whitespace-nowrap ${interactiveCls}`}>متبقي</span>;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300" dir="rtl">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-[#E8DFD8] p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#F6EFEA] border border-[#E5C3B3] flex items-center justify-center text-2xl shrink-0">
            ⭐️
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-stone-900 font-quran">
                الدفعات والأرشيف الشهري — {trackDisplayLabel}
              </h1>
              <span className="text-[11px] font-bold text-[#8E5364] bg-[#FBF4F6] border border-[#E7D4DA] px-2.5 py-0.5 rounded-lg">
                <span className={privacyBlur}>{archivedBatches.length + 1}</span> دفعات
              </span>
            </div>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              حفظ وإغلاق كل شهر هجري كدفعة مستقلة بكامل حلقاتها وعدد طالباتها وإحصائياتها المالية والإنجازية دون فقدان أي سجل تاريخي.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {onNavigateToSection && (
            <button
              type="button"
              onClick={() => onNavigateToSection('subscriptions')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FAF6F3] hover:bg-[#EFE7E0] text-stone-700 border border-[#E2D5CC] text-xs font-bold transition whitespace-nowrap cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-[#8E5364]" />
              <span>اشتراكات الشهر الحالي</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCloseMonthModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744050] text-white text-xs sm:text-sm font-bold shadow-xs transition whitespace-nowrap cursor-pointer active:scale-98"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>إغلاق الشهر وحفظه كدفعة</span>
          </button>
        </div>
      </div>

      {/* Live Active Batch Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-stone-800 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#8E5364]" />
            <span>الدفعة النشطة حالياً</span>
          </h2>
          <span className="text-xs text-stone-500 font-medium">{activeCycleLabel}</span>
        </div>

        <div
          onClick={() => openBatchDetailModal(liveActiveBatch)}
          className="group bg-white rounded-3xl border border-[#DFD2C8] hover:border-[#8E5364]/60 p-5 sm:p-6 shadow-xs hover:shadow-md transition cursor-pointer relative overflow-hidden"
        >
          <div
            className="absolute top-0 right-0 bottom-0 w-1.5"
            style={{ backgroundColor: liveActiveBatch.accentColor || '#8E5364' }}
          />
          <div className="flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#FCF7F4] border border-[#E8DFD8] flex items-center justify-center text-2xl shrink-0">
                  {liveActiveBatch.themeIcon || '⭐️'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className={`text-base sm:text-lg font-bold text-stone-900 ${privacyBlur}`}>
                      {liveActiveBatch.name}
                    </h3>
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                      دفعة نشطة
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 mt-1 flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#8E5364]" />
                      {liveActiveBatch.cycleLabel}
                    </span>
                    <span>·</span>
                    <span className={privacyBlur}>
                      {liveActiveBatch.circlesSummary?.map(c => c.circleName).join(' ، ') || `حلقات ${trackDisplayLabel}`}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 shrink-0">
                <div className="px-3.5 py-2.5 rounded-2xl bg-[#FAF7F4] border border-[#EAE1DA]">
                  <span className="text-[11px] text-stone-500 block">الحلقات</span>
                  <span className={`text-base font-black text-stone-900 tabular-nums ${privacyBlur}`}>
                    {liveActiveBatch.circleIds.length}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-[#FAF7F4] border border-[#EAE1DA]">
                  <span className="text-[11px] text-stone-500 block">المحصّل (شامل المنسحبات)</span>
                  <span className={`text-base font-black text-emerald-700 tabular-nums ${privacyBlur}`}>
                    {liveActiveBatch.financialSummary.totalCollected} ﷼
                  </span>
                  <span className="text-[10px] text-stone-500 block tabular-nums">
                    منها <span className={privacyBlur}>{getWithdrawnCollectedAmount(liveActiveBatch)} ﷼</span> من المنسحبات
                  </span>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-[#FAF7F4] border border-[#EAE1DA]">
                  <span className="text-[11px] text-stone-500 block">متوسط الإتقان</span>
                  <span className={`text-base font-black text-[#8E5364] tabular-nums ${privacyBlur}`}>
                    {liveActiveBatch.statsSummary.successRatePercent}%
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Distinct Headcount Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="px-3.5 py-2.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-stone-600">إجمالي طالبات الدفعة (البداية)</span>
                  <span className={`text-base font-black text-stone-900 tabular-nums shrink-0 ${privacyBlur}`}>
                    {liveActiveRetention.totalStarted}
                  </span>
                </div>
                <span className="text-[10px] text-stone-500 block mt-0.5 tabular-nums">
                  المستمرات: <span className={privacyBlur}>{liveActiveRetention.continuingTotal}</span> • المستجدات: <span className={privacyBlur}>{liveActiveRetention.newTotal}</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/50 border border-emerald-200/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-emerald-800">المستمرات (من دفعة سابقة)</span>
                  <span className={`text-base font-black text-emerald-800 tabular-nums shrink-0 ${privacyBlur}`}>
                    {liveActiveRetention.continuingTotal}
                  </span>
                </div>
                <span className="text-[10px] text-emerald-700/80 block mt-0.5 tabular-nums">
                  أكملت الدورة: <span className={privacyBlur}>{liveActiveRetention.continuingCompleted}</span> • سحبت: <span className={privacyBlur}>{liveActiveRetention.continuingWithdrawn}</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-2xl bg-[#FBF4F6] border border-[#E7D4DA]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#8E5364]">المستجدات (سجّلن جديداً)</span>
                  <span className={`text-base font-black text-[#8E5364] tabular-nums shrink-0 ${privacyBlur}`}>
                    {liveActiveRetention.newTotal}
                  </span>
                </div>
                <span className="text-[10px] text-[#8E5364]/80 block mt-0.5 tabular-nums">
                  أكملت الدورة: <span className={privacyBlur}>{liveActiveRetention.newCompleted}</span> • سحبت: <span className={privacyBlur}>{liveActiveRetention.newWithdrawn}</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-2xl bg-[#FDF6F2] border border-[#E5C3B3]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#9A5643]">أكملت / المنسحبات</span>
                  <span className={`text-xs font-black text-[#9A5643] tabular-nums shrink-0 ${privacyBlur}`}>
                    {liveActiveRetention.completedTotal} / {liveActiveRetention.withdrawnTotal}
                  </span>
                </div>
                <span className="text-[10px] text-[#9A5643]/85 block mt-0.5 tabular-nums">
                  سحب: <span className={privacyBlur}>{liveActiveRetention.newWithdrawn}</span> مستجدة و <span className={privacyBlur}>{liveActiveRetention.continuingWithdrawn}</span> مستمرة
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#F0EAE4] flex items-center justify-between gap-3">
            <span className="text-xs text-stone-500 flex items-center gap-1.5">
              <PieChart className="w-3.5 h-3.5 text-[#8E5364]" />
              اضغطي لعرض المخططات الدائرية وتفاصيل الحلقات وقائمة الطالبات الكاملة
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditBatchModal(liveActiveBatch);
                }}
                title="تعديل اسم وأيقونة الدفعة الحالية"
                aria-label="تعديل اسم وأيقونة الدفعة الحالية"
                className="p-2 rounded-xl bg-[#FAF6F3] hover:bg-[#EFE7E0] text-stone-600 border border-[#E2D5CC] transition cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FBF4F6] text-[#8E5364] text-xs font-bold border border-[#E7D4DA] whitespace-nowrap">
                <span>فتح الإحصائيات 📊</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Archived & Historical Batches Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-stone-800 flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#9A5643]" />
            <span>سجل الدفعات السابقة والمؤرشفة (<span className={privacyBlur}>{archivedBatches.length}</span>)</span>
          </h2>
        </div>

        {archivedBatches.length === 0 ? (
          <div className="bg-white rounded-3xl border border-dashed border-[#DFD2C8] p-10 text-center">
            <Award className="w-10 h-10 text-stone-300 mx-auto mb-2.5" />
            <p className="text-sm font-bold text-stone-700">لا توجد دفعات مغلقة أو مؤرشفة بعد</p>
            <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
              عند انتهاء الشهر الهجري اضغطي على «إغلاق الشهر وحفظه كدفعة» لحفظ نسخة دائمة من حلقات وطالبات وإيرادات الشهر هنا.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {archivedBatches.map(batch => {
              const collectionPct =
                batch.financialSummary.totalExpected > 0
                  ? Math.round((batch.financialSummary.totalCollected / batch.financialSummary.totalExpected) * 100)
                  : 0;
              const withdrawnCollected = getWithdrawnCollectedAmount(batch);
              return (
                <div
                  key={batch.id}
                  onClick={() => openBatchDetailModal(batch)}
                  className="bg-white rounded-3xl border border-[#E8DFD8] hover:border-[#8E5364]/60 p-5 shadow-xs hover:shadow-md transition cursor-pointer flex flex-col justify-between relative overflow-hidden"
                >
                  <div
                    className="absolute top-0 right-0 left-0 h-1"
                    style={{ backgroundColor: batch.accentColor || '#6D4C41' }}
                  />
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#FAF6F3] border border-[#E8DFD8] flex items-center justify-center text-xl shrink-0">
                          {batch.themeIcon || '🌙'}
                        </div>
                        <div className="min-w-0">
                          <h3 className={`text-sm font-bold text-stone-900 truncate ${privacyBlur}`}>{batch.name}</h3>
                          <p className="text-[11px] text-stone-500 mt-0.5 truncate">{batch.cycleLabel}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {batch.isAutoDerived && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePinDerivedBatch(batch);
                            }}
                            title="تثبيت الدفعة في السجل الدائم"
                            aria-label="تثبيت الدفعة في السجل الدائم"
                            className="p-1.5 rounded-lg bg-[#FAF6F3] hover:bg-[#EFE7E0] text-[#8E5364] border border-[#E8DFD8] transition cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditBatchModal(batch);
                          }}
                          title="تعديل بيانات الدفعة"
                          aria-label="تعديل بيانات الدفعة"
                          className="p-1.5 rounded-lg bg-[#FAF6F3] hover:bg-[#EFE7E0] text-stone-600 border border-[#E8DFD8] transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBatchToDelete(batch);
                          }}
                          title="حذف الدفعة"
                          aria-label="حذف الدفعة"
                          className="p-1.5 rounded-lg bg-[#FAF6F3] hover:bg-rose-50 text-stone-500 hover:text-rose-700 border border-[#E8DFD8] hover:border-rose-200 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* 4 Distinct Headcount Stat Cards */}
                    {(() => {
                      const cardRet = computeBatchRetentionCounts(batch.studentsSnapshot || [], batch);
                      return (
                        <div className="grid grid-cols-2 gap-1.5 mt-3.5">
                          <div className="px-2.5 py-1.5 rounded-xl bg-[#FCF9F6] border border-[#E8DFD8] flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-stone-600">إجمالي البداية</span>
                            <span className={`text-xs font-black text-stone-900 tabular-nums ${privacyBlur}`}>
                              {cardRet.totalStarted}
                            </span>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-emerald-800">المستمرات</span>
                            <span className={`text-xs font-black text-emerald-800 tabular-nums ${privacyBlur}`}>
                              {cardRet.continuingTotal}
                            </span>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-[#FBF4F6] border border-[#E7D4DA] flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-[#8E5364]">المستجدات</span>
                            <span className={`text-xs font-black text-[#8E5364] tabular-nums ${privacyBlur}`}>
                              {cardRet.newTotal}
                            </span>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-[#FDF6F2] border border-[#E5C3B3] flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-[#9A5643]">أكملت / منسحبة</span>
                            <span className={`text-xs font-black text-[#9A5643] tabular-nums ${privacyBlur}`}>
                              {cardRet.completedTotal} / {cardRet.withdrawnTotal}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-2 gap-2 mt-2.5">
                      <div className="p-2.5 rounded-xl bg-[#FCF9F6] border border-[#EFE7E0]">
                        <span className="text-[10px] text-stone-500 block">الحلقات</span>
                        <span className={`text-sm font-black text-stone-900 tabular-nums inline-block ${privacyBlur}`}>
                          {batch.circleIds.length} حلقات
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FCF9F6] border border-[#EFE7E0]">
                        <span className="text-[10px] text-stone-500 block">المحصّل (شامل المنسحبات)</span>
                        <span className={`text-sm font-black text-emerald-700 tabular-nums block ${privacyBlur}`}>
                          {batch.financialSummary.totalCollected} ﷼
                        </span>
                        <span className="text-[10px] text-stone-500 tabular-nums block">
                          منها <span className={privacyBlur}>{withdrawnCollected} ﷼</span> من المنسحبات
                        </span>
                      </div>
                    </div>

                    {/* Mini dual progress indicators */}
                    <div className="mt-3.5 space-y-2">
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-stone-500">نسبة النجاح والإتقان</span>
                          <span className={`font-bold text-stone-800 tabular-nums ${privacyBlur}`}>{batch.statsSummary.successRatePercent}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#EFE7E0] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, batch.statsSummary.successRatePercent)}%`,
                              backgroundColor: batch.accentColor || '#8E5364'
                            }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-stone-500">التحصيل المالي</span>
                          <span className={`font-bold text-emerald-700 tabular-nums ${privacyBlur}`}>{collectionPct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#EFE7E0] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${Math.min(100, collectionPct)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#F0EAE4] flex items-center justify-between text-[11px]">
                    <span className="text-stone-500">
                      {batch.withdrawnCount > 0 ? (
                        <>محفوظة مع <span className={privacyBlur}>{batch.withdrawnCount}</span> منسحبة</>
                      ) : (
                        'سجل مكتمل'
                      )}
                    </span>
                    <span className="font-bold text-[#8E5364]">التفاصيل والرسوم البيانية 📊</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Batch Detail & Circular Donut Charts Modal */}
      {selectedBatchDetail && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setSelectedBatchDetail(null)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFE7E0] bg-[#FCF9F6] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-white border border-[#E8DFD8] flex items-center justify-center text-2xl shrink-0">
                  {selectedBatchDetail.themeIcon || '⭐️'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className={`text-base sm:text-lg font-bold text-stone-900 truncate ${privacyBlur}`}>
                      {selectedBatchDetail.name}
                    </h2>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${
                        selectedBatchDetail.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-stone-100 text-stone-600 border-stone-200'
                      }`}
                    >
                      {selectedBatchDetail.status === 'active' ? 'دفعة نشطة' : 'دفعة مؤرشفة'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5">{selectedBatchDetail.cycleLabel}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSyncingBatch}
                  onClick={() => void handleResyncBatchRoster(selectedBatchDetail)}
                  title="مزامنة واسترجاع طالبات وتحديات وواجبات واختبارات الدورة"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#FAF6F3] text-[#8E5364] border border-[#E2D5CC] text-xs font-bold cursor-pointer transition disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingBatch ? 'animate-spin' : ''}`} />
                  <span>{isSyncingBatch ? 'جاري المزامنة...' : 'مزامنة بيانات الدورة والأرشيف'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBatchDetail(null)}
                  aria-label="إغلاق تفاصيل الدفعة"
                  className="p-2 rounded-xl bg-white hover:bg-stone-100 text-stone-500 border border-[#E8DFD8] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Tabs (Overview / Challenges / Tajweed / Exams) */}
            <div className="px-5 sm:px-6 py-2.5 border-b border-[#EFE7E0] bg-[#FAF6F3] flex items-center gap-2 overflow-x-auto shrink-0">
              {(
                [
                  {
                    id: 'overview',
                    label: 'الحلقات والطالبات',
                    icon: Layers,
                    count: selectedBatchDetail.initialStudentCount
                  },
                  {
                    id: 'challenges',
                    label: 'التحديات والمراجعة الثنائية',
                    icon: Trophy,
                    count: resolvedBatchCycleArchive?.challengesSnapshot.length ?? 0
                  },
                  {
                    id: 'tajweed',
                    label: 'واجبات التجويد',
                    icon: Award,
                    count: resolvedBatchCycleArchive?.atqiniSnapshot.length ?? 0
                  },
                  {
                    id: 'exams',
                    label: 'الاختبارات والدرجات',
                    icon: GraduationCap,
                    count: resolvedBatchCycleArchive?.examsSnapshot.length ?? 0
                  }
                ] as const
              ).map(tab => {
                const TabIcon = tab.icon;
                const isActive = detailSectionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailSectionTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                      isActive
                        ? 'bg-[#8E5364] text-white border-[#8E5364] shadow-xs'
                        : 'bg-white text-stone-600 border-[#E8DFD8] hover:bg-[#FCF9F6] hover:text-stone-900'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[#FAF6F3] text-stone-600 border border-[#E8DFD8]'
                      }`}
                    >
                      <span className={privacyBlur}>{tab.count}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {detailSectionTab === 'overview' && (
                <>
                  {/* Circular Donut Charts 📊 */}
                  <div>
                    <h3 className="text-xs font-bold text-stone-700 mb-3 flex items-center gap-1.5">
                      <PieChart className="w-4 h-4 text-[#8E5364]" />
                      <span>المؤشرات والإحصائيات الدائرية للدفعة 📊</span>
                    </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <DonutChart
                    percent={selectedBatchDetail.statsSummary.successRatePercent}
                    label="نسبة النجاح والتقييم العام"
                    sublabel={`إجمالي الطالبات: ${selectedBatchDetail.initialStudentCount}`}
                    color={selectedBatchDetail.accentColor || '#8E5364'}
                    privacyBlurClass={privacyBlur}
                  />
                  <DonutChart
                    percent={selectedBatchDetail.statsSummary.attendanceRatePercent}
                    label="نسبة الحضور والانضباط"
                    sublabel={`أكملت: ${detailRetention?.completedTotal ?? 0} · مستمرة: ${detailRetention?.continuingTotal ?? 0} · مستجدة: ${detailRetention?.newTotal ?? 0} · منسحبة: ${detailRetention?.withdrawnTotal ?? 0}`}
                    color="#9A5643"
                    privacyBlurClass={privacyBlur}
                  />
                  <DonutChart
                    percent={
                      selectedBatchDetail.financialSummary.totalExpected > 0
                        ? Math.round(
                            (selectedBatchDetail.financialSummary.totalCollected /
                              selectedBatchDetail.financialSummary.totalExpected) *
                              100
                          )
                        : selectedBatchDetail.statsSummary.planCompletionPercent
                    }
                    label="التحصيل المالي وإتمام الدورة"
                    sublabel={`${selectedBatchDetail.financialSummary.totalCollected} / ${selectedBatchDetail.financialSummary.totalExpected} ﷼`}
                    color="#3F6B58"
                    privacyBlurClass={privacyBlur}
                  />
                </div>
              </div>

              {/* 4 Detailed Retention & Cohort Summary Cards */}
              {detailRetention && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[11px] font-bold text-stone-600 block">
                      إجمالي طالبات الدفعة (البداية)
                    </span>
                    <span className={`text-lg font-black text-stone-900 tabular-nums mt-1 block ${privacyBlur}`}>
                      {detailRetention.totalStarted} طالبة
                    </span>
                    <span className="text-[10px] font-bold text-stone-500 mt-1 block tabular-nums">
                      المستمرات: <span className={privacyBlur}>{detailRetention.continuingTotal}</span> • المستجدات: <span className={privacyBlur}>{detailRetention.newTotal}</span>
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-200/80">
                    <span className="text-[11px] font-bold text-emerald-800 block">
                      المستمرات (من دفعة سابقة)
                    </span>
                    <span className={`text-lg font-black text-emerald-800 tabular-nums mt-1 block ${privacyBlur}`}>
                      {detailRetention.continuingTotal} طالبة
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700/85 mt-1 block tabular-nums">
                      أكملت الدورة: <span className={privacyBlur}>{detailRetention.continuingCompleted}</span> • سحبت: <span className={privacyBlur}>{detailRetention.continuingWithdrawn}</span>
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FBF4F6] border border-[#E7D4DA]">
                    <span className="text-[11px] font-bold text-[#8E5364] block">
                      المستجدات (سجّلن جديداً)
                    </span>
                    <span className={`text-lg font-black text-[#8E5364] tabular-nums mt-1 block ${privacyBlur}`}>
                      {detailRetention.newTotal} طالبة
                    </span>
                    <span className="text-[10px] font-bold text-[#8E5364]/85 mt-1 block tabular-nums">
                      أكملت الدورة: <span className={privacyBlur}>{detailRetention.newCompleted}</span> • سحبت: <span className={privacyBlur}>{detailRetention.newWithdrawn}</span>
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FDF6F2] border border-[#E5C3B3]">
                    <span className="text-[11px] font-bold text-[#9A5643] block">
                      المكملات طوال الدورة / المنسحبات
                    </span>
                    <div className="mt-1 space-y-0.5">
                      <span className="text-xs font-black text-emerald-800 tabular-nums block">
                        أكملت طوال الدورة: <span className={privacyBlur}>{detailRetention.completedTotal}</span> طالبة
                      </span>
                      <span className="text-xs font-black text-[#9A5643] tabular-nums block">
                        المنسحبات: <span className={privacyBlur}>{detailRetention.withdrawnTotal}</span> طالبة
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-[#9A5643]/85 mt-1 block tabular-nums">
                      منهن <span className={privacyBlur}>{detailRetention.newWithdrawn}</span> مستجدة و <span className={privacyBlur}>{detailRetention.continuingWithdrawn}</span> مستمرة
                    </span>
                  </div>
                </div>
              )}

              {/* Financial Summary Strip + Inline Editor */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-[#8E5364]" />
                    <span>الملخص المالي للدفعة</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (!showFinancialEditorInDetail) {
                        setDetailExpectedInput(
                          selectedBatchDetail.financialOverrides?.totalExpected !== undefined
                            ? String(selectedBatchDetail.financialOverrides.totalExpected)
                            : String(selectedBatchDetail.financialSummary.totalExpected)
                        );
                        setDetailCollectedInput(
                          selectedBatchDetail.financialOverrides?.totalCollected !== undefined
                            ? String(selectedBatchDetail.financialOverrides.totalCollected)
                            : String(selectedBatchDetail.financialSummary.totalCollected)
                        );
                        setDetailRemainingInput(
                          selectedBatchDetail.financialOverrides?.totalRemaining !== undefined
                            ? String(selectedBatchDetail.financialOverrides.totalRemaining)
                            : String(selectedBatchDetail.financialSummary.totalRemaining)
                        );
                      }
                      setShowFinancialEditorInDetail(prev => !prev);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FAF6F3] hover:bg-[#EFE7E0] text-[#8E5364] border border-[#E2D5CC] text-[11px] font-bold cursor-pointer transition"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{showFinancialEditorInDetail ? 'إغلاق التعديل المالي' : 'تعديل القيم المالية'}</span>
                  </button>
                </div>

                {showFinancialEditorInDetail && (
                  <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E2D5CC] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">المستحق المتوقع (﷼)</label>
                        <input
                          type="number"
                          min={0}
                          value={detailExpectedInput}
                          onChange={e => setDetailExpectedInput(e.target.value)}
                          placeholder="تلقائي"
                          className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">المبلغ المحصّل (﷼)</label>
                        <input
                          type="number"
                          min={0}
                          value={detailCollectedInput}
                          onChange={e => setDetailCollectedInput(e.target.value)}
                          placeholder="تلقائي"
                          className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">المبلغ المتبقي (﷼)</label>
                        <input
                          type="number"
                          min={0}
                          value={detailRemainingInput}
                          onChange={e => setDetailRemainingInput(e.target.value)}
                          placeholder="تلقائي"
                          className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailExpectedInput('');
                          setDetailCollectedInput('');
                          setDetailRemainingInput('');
                        }}
                        className="text-[11px] font-bold text-stone-500 hover:text-stone-800 underline cursor-pointer"
                      >
                        مسح التعديل والعودة للحساب التلقائي
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowFinancialEditorInDetail(false)}
                          className="px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-[11px] font-bold text-stone-600 cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveDetailFinancials(selectedBatchDetail)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#8E5364] hover:bg-[#744050] text-white text-[11px] font-bold cursor-pointer"
                        >
                          حفظ القيم المالية
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[11px] text-stone-500 block">المستحق المتوقع</span>
                    <span className={`text-base font-black text-stone-900 tabular-nums inline-block ${privacyBlur}`}>
                      {selectedBatchDetail.financialSummary.totalExpected} ﷼
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80">
                    <span className="text-[11px] text-emerald-700 block font-bold">
                      المبلغ المحصّل الإجمالي (شامل المنسحبات)
                    </span>
                    <span className={`text-base font-black text-emerald-800 tabular-nums block ${privacyBlur}`}>
                      {selectedBatchDetail.financialSummary.totalCollected} ﷼
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700/80 tabular-nums block mt-0.5">
                      منها <span className={privacyBlur}>{getWithdrawnCollectedAmount(selectedBatchDetail)} ﷼</span> من المنسحبات
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200/80">
                    <span className="text-[11px] text-rose-700 block">المبلغ المتبقي</span>
                    <span className={`text-base font-black text-rose-800 tabular-nums inline-block ${privacyBlur}`}>
                      {selectedBatchDetail.financialSummary.totalRemaining} ﷼
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-200/80">
                    <span className="text-[11px] text-sky-700 block">المعفيات / المنح</span>
                    <span className={`text-base font-black text-sky-900 tabular-nums inline-block ${privacyBlur}`}>
                      {selectedBatchDetail.financialSummary.exemptCount} طالبة
                    </span>
                  </div>
                </div>
              </div>

              {/* Circles Breakdown + Direct Add/Remove */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                  <h3 className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#8E5364]" />
                    <span>توزيع الحلقات المشمولة (<span className={privacyBlur}>{selectedBatchDetail.circlesSummary?.length ?? 0}</span>)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCircleEditorInDetail(prev => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FAF6F3] hover:bg-[#EFE7E0] text-[#8E5364] border border-[#E2D5CC] text-[11px] font-bold cursor-pointer transition"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showCircleEditorInDetail ? 'إخفاء قائمة الحلقات' : 'إضافة / إزالة الحلقات'}</span>
                  </button>
                </div>

                {showCircleEditorInDetail && (
                  <div className="mb-3 p-3 rounded-2xl bg-[#FCF9F6] border border-[#E2D5CC]">
                    <p className="text-[11px] text-stone-600 font-bold mb-2">
                      اختاري الحلقات التابعة لهذه الدفعة فقط (يتم تحديث الأعداد والإحصائيات فوراً):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {sortedMishkatCircles.map(c => {
                        const effectiveIds = resolveEffectiveBatchCircleIds(selectedBatchDetail);
                        const isIncluded = effectiveIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleToggleCircleInBatchDetail(selectedBatchDetail, c.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                              isIncluded
                                ? 'bg-[#8E5364] text-white border-[#8E5364]'
                                : 'bg-white text-stone-700 border-[#E2D5CC] hover:bg-[#FAF6F3]'
                            }`}
                          >
                            <span>{isIncluded ? '✓' : '+'}</span>
                            <span className={privacyBlur}>{c.name}</span>
                            {c.isArchived && (
                              <span className={`text-[10px] ${isIncluded ? 'text-white/80' : 'text-stone-400'}`}>
                                (مؤرشفة)
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedBatchDetail.circlesSummary && selectedBatchDetail.circlesSummary.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {selectedBatchDetail.circlesSummary.map(cs => {
                      const liveCircle = mishkatCircles.find(c => c.id === cs.circleId);
                      const isCircleArchived = Boolean(
                        liveCircle &&
                          (liveCircle.isArchived ||
                            (liveCircle.batchId && archivedBatchIds.has(liveCircle.batchId)))
                      );
                      return (
                        <div
                          key={cs.circleId}
                          className="p-3.5 rounded-2xl bg-white border border-[#E8DFD8] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className={`text-xs font-bold text-stone-900 truncate ${privacyBlur}`}>{cs.circleName}</p>
                              {isCircleArchived && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                  مؤرشفة
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-500 truncate mt-0.5">
                              {cs.teacherName ? <>المعلمة: <span className={privacyBlur}>{cs.teacherName}</span></> : `حلقة ${trackDisplayLabel}`}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="text-left tabular-nums">
                              <span className={`text-xs font-black text-[#8E5364] block ${privacyBlur}`}>
                                {cs.studentCount} طالبة
                              </span>
                              <span className="text-[10px] text-stone-400 block">
                                إتقان <span className={privacyBlur}>{cs.avgScorePercent}%</span>
                              </span>
                            </div>
                            {isCircleArchived && liveCircle && (
                              <button
                                type="button"
                                onClick={() => void cascadeRestoreCircle(liveCircle.id, { restoreLinked: true })}
                                title="استعادة الحلقة وطالباتها وخططها إلى القوائم النشطة"
                                aria-label={`استعادة ${cs.circleName}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EBF3EE] hover:bg-[#DCEDDF] text-[#2D5A43] border border-emerald-200 text-[10px] font-bold transition cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>استعادة</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleCircleInBatchDetail(selectedBatchDetail, cs.circleId)}
                              title="إزالة هذه الحلقة من الدفعة"
                              aria-label={`إزالة ${cs.circleName} من الدفعة`}
                              className="p-1 rounded-lg bg-[#FAF6F3] hover:bg-rose-50 text-stone-400 hover:text-rose-700 border border-[#E8DFD8] hover:border-rose-200 transition cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD2C8] text-center text-xs text-stone-500">
                    لا توجد حلقات مختارة لهذه الدفعة حالياً. اضغطي على «إضافة / إزالة الحلقات» لاختيار حلقات الدفعة.
                  </div>
                )}
              </div>

              {/* Batch Notes */}
              {selectedBatchDetail.notes && (
                <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8] text-xs text-stone-700">
                  <span className="font-bold text-stone-900 ml-1">ملاحظات الدفعة:</span>
                  {selectedBatchDetail.notes}
                </div>
              )}

              {/* Student Roster Table */}
              <div>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#8E5364]" />
                      <span>سجل طالبات الدفعة (<span className={privacyBlur}>{filteredDetailStudents.length}</span>)</span>
                    </h3>
                    {availableStudentsToAdd.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
                        <select
                          value={studentToAddToBatch}
                          onChange={e => {
                            const val = e.target.value;
                            if (val) handleAddMissingStudentToBatch(selectedBatchDetail, val);
                          }}
                          className="px-2.5 py-1 rounded-xl border border-dashed border-[#8E5364]/60 bg-[#FCF9F6] text-[11px] font-bold text-[#8E5364] focus:outline-none cursor-pointer"
                          aria-label="إضافة طالبة للدفعة"
                        >
                          <option value="">+ إضافة طالبة للدفعة ({availableStudentsToAdd.length})</option>
                          {availableStudentsToAdd.map(st => (
                            <option key={st.id} value={st.id}>
                              {st.name} {isStudentEffectivelyArchived(st, mishkatCircles, tracks) ? '(مؤرشفة)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={detailSearch}
                        onChange={e => setDetailSearch(e.target.value)}
                        placeholder="بحث بالاسم أو الحلقة..."
                        className="pr-8 pl-3 py-1.5 rounded-xl border border-[#E2D5CC] text-xs bg-white focus:outline-none focus:border-[#8E5364]"
                      />
                    </div>
                    <div className="flex items-center bg-[#FAF6F3] p-0.5 rounded-xl border border-[#E8DFD8] text-[11px] font-bold flex-wrap">
                      {(
                        [
                          { id: 'all', label: 'الكل' },
                          { id: 'continuing', label: 'المستمرات' },
                          { id: 'new', label: 'المستجدات' },
                          { id: 'completed', label: 'المكملات' },
                          { id: 'withdrawn', label: 'المنسحبات' }
                        ] as const
                      ).map(tab => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDetailFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                            detailFilter === tab.id
                              ? 'bg-white text-[#8E5364] shadow-2xs'
                              : 'text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border border-[#E8DFD8] rounded-2xl overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-[#FAF6F3] text-stone-600 border-b border-[#E8DFD8]">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">الطالبة</th>
                        <th className="py-2.5 px-3 font-bold">الحلقة</th>
                        <th className="py-2.5 px-3 font-bold">التصنيف (تعديل مباشر)</th>
                        <th className="py-2.5 px-3 font-bold">التقييم</th>
                        <th className="py-2.5 px-3 font-bold">الحضور</th>
                        <th className="py-2.5 px-3 font-bold">الخطة</th>
                        <th className="py-2.5 px-3 font-bold">الاشتراك</th>
                        <th className="py-2.5 px-3 font-bold text-center">ملف / بيانات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2ECE6]">
                      {filteredDetailStudents.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-stone-400">
                            لا توجد طالبات مطابقة للبحث في هذه الدفعة
                          </td>
                        </tr>
                      ) : (
                        filteredDetailStudents.map(st => {
                          const { origin, isWithdrawn } = getSnapshotOriginAndWithdrawn(st);
                          return (
                            <tr key={st.studentId} className="hover:bg-[#FCF9F6]">
                              <td className="py-2.5 px-3 font-bold text-stone-900">
                                <span className={privacyBlur}>{st.name}</span>
                              </td>
                              <td className="py-2.5 px-3 text-stone-600">
                                <span className={privacyBlur}>{st.circleName}</span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="inline-flex items-center gap-1.5 bg-[#FAF6F3] p-0.5 rounded-lg border border-[#E8DFD8]">
                                  <div className="inline-flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSetStudentOrigin(selectedBatchDetail, st.studentId, 'continuing')
                                      }
                                      aria-pressed={origin === 'continuing'}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                        origin === 'continuing'
                                          ? 'bg-emerald-600 text-white shadow-2xs'
                                          : 'text-stone-500 hover:text-stone-900 hover:bg-white'
                                      }`}
                                    >
                                      مستمرة
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSetStudentOrigin(selectedBatchDetail, st.studentId, 'new')
                                      }
                                      aria-pressed={origin === 'new'}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                        origin === 'new'
                                          ? 'bg-[#8E5364] text-white shadow-2xs'
                                          : 'text-stone-500 hover:text-stone-900 hover:bg-white'
                                      }`}
                                    >
                                      مستجدة
                                    </button>
                                  </div>
                                  <span className="w-px h-4 bg-[#DFD2C8]" aria-hidden="true" />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleStudentWithdrawn(
                                        selectedBatchDetail,
                                        st.studentId,
                                        !isWithdrawn
                                      )
                                    }
                                    aria-pressed={isWithdrawn}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                      isWithdrawn
                                        ? 'bg-[#9A5643] text-white shadow-2xs'
                                        : 'text-stone-500 hover:text-[#9A5643] hover:bg-white'
                                    }`}
                                  >
                                    منسحبة / مؤرشفة
                                  </button>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-stone-800 tabular-nums">
                                <span className={privacyBlur}>{st.finalPercentage}%</span>
                              </td>
                              <td className="py-2.5 px-3 text-stone-700 tabular-nums">
                                <span className={privacyBlur}>{st.attendanceRate}%</span>
                              </td>
                              <td className="py-2.5 px-3 text-stone-700 tabular-nums">
                                <span className={privacyBlur}>{st.planCompletionPercent}%</span>
                              </td>
                              <td className="py-2.5 px-3 relative">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenPaymentMenuStudentId(prev =>
                                        prev === st.studentId ? null : st.studentId
                                      )
                                    }
                                    title="انقري لاختيار حالة الاشتراك مباشرة"
                                    className="cursor-pointer"
                                  >
                                    {paymentBadge(st.paymentStatus, true)}
                                  </button>

                                  {editingPaymentAmount?.studentId === st.studentId ? (
                                    <div className="flex items-center gap-1 bg-[#FAF6F3] px-1.5 py-1 rounded-xl border border-[#8E5364]/40">
                                      <input
                                        type="number"
                                        min={0}
                                        autoFocus
                                        value={editingPaymentAmount.paid}
                                        onChange={e =>
                                          setEditingPaymentAmount({
                                            ...editingPaymentAmount,
                                            paid: e.target.value
                                          })
                                        }
                                        onKeyDown={e => {
                                          if (e.key === 'Enter') {
                                            const nextPaid = Math.max(0, Number(editingPaymentAmount.paid) || 0);
                                            const nextReq = Math.max(0, Number(editingPaymentAmount.required) || 0);
                                            const nextStatus: PaymentStatus =
                                              st.paymentStatus === 'cancelled_before_start' && nextReq === 0 && nextPaid === 0
                                                ? 'cancelled_before_start'
                                                : st.paymentStatus === 'exempt' && nextReq === 0 && nextPaid === 0
                                                ? 'exempt'
                                                : nextPaid >= nextReq && nextReq > 0
                                                ? 'paid'
                                                : nextPaid > 0
                                                ? 'partial'
                                                : st.paymentStatus === 'withdrawn_unpaid'
                                                ? 'withdrawn_unpaid'
                                                : 'pending';
                                            handleUpdateBatchStudentPayment(selectedBatchDetail, st.studentId, {
                                              paymentStatus: nextStatus,
                                              paidAmount: nextPaid,
                                              requiredAmount: nextReq
                                            });
                                          }
                                          if (e.key === 'Escape') setEditingPaymentAmount(null);
                                        }}
                                        placeholder="المسدد"
                                        title="المبلغ المسدد"
                                        className="w-12 px-1 py-0.5 rounded-lg border border-[#E2D5CC] bg-white text-[11px] font-bold tabular-nums text-center"
                                      />
                                      <span className="text-[11px] text-stone-400">/</span>
                                      <input
                                        type="number"
                                        min={0}
                                        value={editingPaymentAmount.required}
                                        onChange={e =>
                                          setEditingPaymentAmount({
                                            ...editingPaymentAmount,
                                            required: e.target.value
                                          })
                                        }
                                        onKeyDown={e => {
                                          if (e.key === 'Enter') {
                                            const nextPaid = Math.max(0, Number(editingPaymentAmount.paid) || 0);
                                            const nextReq = Math.max(0, Number(editingPaymentAmount.required) || 0);
                                            const nextStatus: PaymentStatus =
                                              st.paymentStatus === 'cancelled_before_start' && nextReq === 0 && nextPaid === 0
                                                ? 'cancelled_before_start'
                                                : st.paymentStatus === 'exempt' && nextReq === 0 && nextPaid === 0
                                                ? 'exempt'
                                                : nextPaid >= nextReq && nextReq > 0
                                                ? 'paid'
                                                : nextPaid > 0
                                                ? 'partial'
                                                : st.paymentStatus === 'withdrawn_unpaid'
                                                ? 'withdrawn_unpaid'
                                                : 'pending';
                                            handleUpdateBatchStudentPayment(selectedBatchDetail, st.studentId, {
                                              paymentStatus: nextStatus,
                                              paidAmount: nextPaid,
                                              requiredAmount: nextReq
                                            });
                                          }
                                          if (e.key === 'Escape') setEditingPaymentAmount(null);
                                        }}
                                        placeholder="المطلوب"
                                        title="المبلغ المطلوب"
                                        className="w-12 px-1 py-0.5 rounded-lg border border-[#E2D5CC] bg-white text-[11px] font-bold tabular-nums text-center"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextPaid = Math.max(0, Number(editingPaymentAmount.paid) || 0);
                                          const nextReq = Math.max(0, Number(editingPaymentAmount.required) || 0);
                                          const nextStatus: PaymentStatus =
                                            st.paymentStatus === 'cancelled_before_start' && nextReq === 0 && nextPaid === 0
                                              ? 'cancelled_before_start'
                                              : st.paymentStatus === 'exempt' && nextReq === 0 && nextPaid === 0
                                              ? 'exempt'
                                              : nextPaid >= nextReq && nextReq > 0
                                              ? 'paid'
                                              : nextPaid > 0
                                              ? 'partial'
                                              : st.paymentStatus === 'withdrawn_unpaid'
                                              ? 'withdrawn_unpaid'
                                              : 'pending';
                                          handleUpdateBatchStudentPayment(selectedBatchDetail, st.studentId, {
                                            paymentStatus: nextStatus,
                                            paidAmount: nextPaid,
                                            requiredAmount: nextReq
                                          });
                                        }}
                                        title="حفظ"
                                        className="p-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingPaymentAmount(null)}
                                        title="إلغاء"
                                        className="p-1 rounded-lg bg-white hover:bg-stone-100 text-stone-500 border border-[#E2D5CC] cursor-pointer"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingPaymentAmount({
                                          studentId: st.studentId,
                                          paid: String(st.paidAmount),
                                          required: String(st.requiredAmount)
                                        })
                                      }
                                      title="انقري لتعديل المبلغ المسدد / المطلوب"
                                      className="text-[11px] text-stone-600 hover:text-[#8E5364] hover:underline decoration-dashed underline-offset-4 tabular-nums cursor-pointer"
                                    >
                                      <span className={privacyBlur}>{st.paidAmount}/{st.requiredAmount} ﷼</span>
                                    </button>
                                  )}
                                </div>

                                {openPaymentMenuStudentId === st.studentId && (
                                  <div className="absolute left-3 top-10 z-30 w-48 bg-white rounded-2xl border border-[#E2D5CC] shadow-xl p-1.5 space-y-1">
                                    {(
                                      [
                                        { status: 'paid', label: 'مدفوع', badge: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
                                        { status: 'pending', label: 'متبقي', badge: 'bg-rose-50 text-rose-700 hover:bg-rose-100' },
                                        { status: 'withdrawn_unpaid', label: 'منسحبة (غير مسددة)', badge: 'bg-[#FDF6F2] text-[#9A5643] hover:bg-[#F7E9E1]' },
                                        { status: 'cancelled_before_start', label: 'انسحبت قبل البدء (ملغاة)', badge: 'bg-stone-100 text-stone-600 hover:bg-stone-200' },
                                        { status: 'exempt', label: 'معفاة', badge: 'bg-sky-50 text-sky-700 hover:bg-sky-100' }
                                      ] as const
                                    ).map(opt => (
                                      <button
                                        key={opt.status}
                                        type="button"
                                        onClick={() =>
                                          handleUpdateBatchStudentPayment(selectedBatchDetail, st.studentId, {
                                            paymentStatus: opt.status
                                          })
                                        }
                                        className={`w-full text-right px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-between ${opt.badge}`}
                                      >
                                        <span>{opt.label}</span>
                                        {st.paymentStatus === opt.status && <Check className="w-3 h-3 shrink-0" />}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="inline-flex items-center justify-center gap-1.5">
                                  {onSelectStudent && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedBatchDetail(null);
                                        onSelectStudent(st.studentId, selectedBatchDetail.cycleLabel);
                                      }}
                                      title="فتح ملف الإنجاز الشهري"
                                      aria-label="فتح ملف الإنجاز الشهري"
                                      className="p-1.5 rounded-lg bg-[#FAF6F3] hover:bg-[#EFE7E0] text-[#8E5364] border border-[#E8DFD8] cursor-pointer transition"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openBatchStudentProfileModal(selectedBatchDetail, st)}
                                    title="بيانات الطالبة"
                                    aria-label="بيانات الطالبة"
                                    className="p-1.5 rounded-lg bg-[#FAF6F3] hover:bg-[#EFE7E0] text-[#6D4C41] border border-[#E8DFD8] cursor-pointer transition"
                                  >
                                    <IdCard className="w-3.5 h-3.5" />
                                  </button>
                                  {selectedBatchDetail.status === 'archived' && !isWithdrawn && (
                                    isStudentAlreadyInActiveCohort(st.name) ? (
                                      <span
                                        title="مرّحلة ونشطة بالفعل في الدفعة الحالية"
                                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center justify-center"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => openBatchStudentProfileModal(selectedBatchDetail, st)}
                                        title="ترحيل للدفعة الجديدة"
                                        aria-label="ترحيل للدفعة الجديدة"
                                        className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 cursor-pointer transition"
                                      >
                                        <UserPlus className="w-3.5 h-3.5" />
                                      </button>
                                    )
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
                </>
              )}

              {/* Tab 2: Archived Challenges & Peer Review */}
              {detailSectionTab === 'challenges' && resolvedBatchCycleArchive && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-[#8E5364]" />
                        <span>التحديات والمراجعة الثنائية المؤرشفة ({resolvedBatchCycleArchive.challengesSnapshot.length})</span>
                      </h3>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        سجل تاريخي محفوظ للقراءة فقط، ويمكنك استنساخ أي تحدٍ للدورة الحالية بضغطة زر.
                      </p>
                    </div>
                  </div>

                  {resolvedBatchCycleArchive.challengesSnapshot.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD2C8] text-center space-y-2">
                      <Trophy className="w-8 h-8 text-stone-300 mx-auto" />
                      <p className="text-xs font-bold text-stone-600">
                        لا توجد تحديات مسجلة ضمن أرشيف هذه الدفعة.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {resolvedBatchCycleArchive.challengesSnapshot.map((ch: MishkatBatchChallengeSnapshot) => {
                        const completedSubs = ch.submissions.filter(s => s.status !== 'not_completed');
                        const starsCount = ch.submissions.filter(s => s.weeklyStarAwarded).length;
                        const earlyCount = ch.submissions.filter(s => s.earlyAchievementCompleted).length;
                        return (
                          <div
                            key={ch.challengeId}
                            className="rounded-2xl border border-[#E8DFD8] bg-[#FCF9F6] overflow-hidden"
                          >
                            <div className="p-4 border-b border-[#EFE7E0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-bold text-stone-900">{ch.title}</h4>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FBF4F6] text-[#8E5364] border border-[#E7D4DA]">
                                    {ch.maxTotalPoints} نقطة
                                  </span>
                                  {ch.includesPeerReview && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3]">
                                      مراجعة ثنائية
                                    </span>
                                  )}
                                </div>
                                {(ch.requiredSurahs || ch.description) && (
                                  <p className="text-xs text-stone-600">
                                    {ch.requiredSurahs ? `المطلوب: ${ch.requiredSurahs}` : ch.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-3 text-[11px] text-stone-500 flex-wrap pt-0.5 tabular-nums">
                                  <span>المنجزات: <span className={privacyBlur}>{completedSubs.length}</span> طالبة</span>
                                  <span>التبكير: <span className={privacyBlur}>{earlyCount}</span></span>
                                  <span>نجوم الأسبوع: <span className={privacyBlur}>{starsCount}</span></span>
                                  {ch.startDate && <span>من {ch.startDate}</span>}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={cloningItemKey === ch.challengeId}
                                onClick={() => void handleCloneChallengeToActive(ch)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744050] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>
                                  {cloningItemKey === ch.challengeId
                                    ? 'جارٍ الاستنساخ...'
                                    : 'استنساخ للدورة الحالية'}
                                </span>
                              </button>
                            </div>

                            {ch.submissions.length > 0 ? (
                              <div className="overflow-x-auto bg-white/70">
                                <table className="w-full text-right text-xs">
                                  <thead className="bg-[#FAF6F3] text-stone-600 border-b border-[#EFE7E0]">
                                    <tr>
                                      <th className="py-2 px-3 font-bold">الطالبة</th>
                                      <th className="py-2 px-3 font-bold">الحلقة</th>
                                      <th className="py-2 px-3 font-bold">الحالة</th>
                                      <th className="py-2 px-3 font-bold">النقاط</th>
                                      <th className="py-2 px-3 font-bold">التبكير والنجمة</th>
                                      <th className="py-2 px-3 font-bold">الرفيقة / ملاحظات</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#F2ECE6]">
                                    {ch.submissions.map(sub => (
                                      <tr key={`${ch.challengeId}-${sub.studentId}`} className="hover:bg-[#FCF9F6]">
                                        <td className="py-2 px-3 font-bold text-stone-900">
                                          <span className={privacyBlur}>{sub.studentName}</span>
                                        </td>
                                        <td className="py-2 px-3 text-stone-600">
                                          <span className={privacyBlur}>{sub.circleName}</span>
                                        </td>
                                        <td className="py-2 px-3">
                                          <span
                                            className={`inline-flex px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                              sub.status === 'not_completed'
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            }`}
                                          >
                                            {sub.status === 'not_completed' ? 'لم تنجز' : 'منجز'}
                                          </span>
                                        </td>
                                        <td className="py-2 px-3 font-bold text-[#8E5364] tabular-nums">
                                          <span className={privacyBlur}>{sub.totalPointsEarned} / {ch.maxTotalPoints}</span>
                                        </td>
                                        <td className="py-2 px-3">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            {sub.earlyAchievementCompleted && (
                                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                مبكّرة (+<span className={privacyBlur}>{sub.earlyPrepPointsEarned}</span>)
                                              </span>
                                            )}
                                            {sub.weeklyStarAwarded && (
                                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                                <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                                نجمة
                                              </span>
                                            )}
                                            {!sub.earlyAchievementCompleted && !sub.weeklyStarAwarded && (
                                              <span className="text-stone-400">—</span>
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-2 px-3 text-stone-600">
                                          {sub.partnerStudentName
                                            ? <>رفيقة: <span className={privacyBlur}>{sub.partnerStudentName}</span></>
                                            : sub.teacherNotes || '—'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="p-3 text-center text-[11px] text-stone-400">
                                لم تُرصد مشاركات طالبات لهذا التحدي.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Archived Tajweed (Atqini) Assignments */}
              {detailSectionTab === 'tajweed' && resolvedBatchCycleArchive && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                      <Award className="w-4 h-4 text-[#8E5364]" />
                      <span>واجبات التجويد المؤرشفة ({resolvedBatchCycleArchive.atqiniSnapshot.length})</span>
                    </h3>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      عرض كافة واجبات «أتقني» وتقييمات الطالبات في هذه الدفعة، مع إمكانية استنساخ أي واجب للدورة الجديدة.
                    </p>
                  </div>

                  {resolvedBatchCycleArchive.atqiniSnapshot.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD2C8] text-center space-y-2">
                      <Award className="w-8 h-8 text-stone-300 mx-auto" />
                      <p className="text-xs font-bold text-stone-600">
                        لا توجد واجبات تجويد مسجلة ضمن أرشيف هذه الدفعة.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {resolvedBatchCycleArchive.atqiniSnapshot.map((ass: MishkatBatchAtqiniSnapshot) => {
                        const completedCount = ass.submissions.filter(s => s.status === 'completed').length;
                        const avgScore = ass.submissions.length > 0
                          ? (ass.submissions.reduce((sum, s) => sum + (Number(s.score) || 0), 0) / ass.submissions.length).toFixed(1)
                          : '0';
                        return (
                          <div
                            key={ass.assignmentId}
                            className="rounded-2xl border border-[#E8DFD8] bg-[#FCF9F6] overflow-hidden"
                          >
                            <div className="p-4 border-b border-[#EFE7E0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-bold text-stone-900">{ass.title}</h4>
                                  {ass.tajweedRule && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FAF6F3] text-[#6D4C41] border border-[#E2D5CC]">
                                      {ass.tajweedRule}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FBF4F6] text-[#8E5364] border border-[#E7D4DA]">
                                    من {ass.maxScore} درجات
                                  </span>
                                </div>
                                {ass.description && (
                                  <p className="text-xs text-stone-600">{ass.description}</p>
                                )}
                                <div className="flex items-center gap-3 text-[11px] text-stone-500 flex-wrap pt-0.5 tabular-nums">
                                  <span>التسليمات المكتملة: <span className={privacyBlur}>{completedCount} / {ass.submissions.length}</span></span>
                                  <span>متوسط الدرجة: <span className={privacyBlur}>{avgScore}</span></span>
                                  {ass.dueDate && <span>تاريخ الاستحقاق: {ass.dueDate}</span>}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={cloningItemKey === ass.assignmentId}
                                onClick={() => void handleCloneAtqiniToActive(ass)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744050] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>
                                  {cloningItemKey === ass.assignmentId
                                    ? 'جارٍ الاستنساخ...'
                                    : 'استنساخ للدورة الحالية'}
                                </span>
                              </button>
                            </div>

                            {ass.submissions.length > 0 ? (
                              <div className="overflow-x-auto bg-white/70">
                                <table className="w-full text-right text-xs">
                                  <thead className="bg-[#FAF6F3] text-stone-600 border-b border-[#EFE7E0]">
                                    <tr>
                                      <th className="py-2 px-3 font-bold">الطالبة</th>
                                      <th className="py-2 px-3 font-bold">الحلقة</th>
                                      <th className="py-2 px-3 font-bold">الحالة</th>
                                      <th className="py-2 px-3 font-bold">الدرجة والتقدير</th>
                                      <th className="py-2 px-3 font-bold">استيفاء المعايير</th>
                                      <th className="py-2 px-3 font-bold">ملاحظات</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#F2ECE6]">
                                    {ass.submissions.map(sub => (
                                      <tr key={`${ass.assignmentId}-${sub.studentId}`} className="hover:bg-[#FCF9F6]">
                                        <td className="py-2 px-3 font-bold text-stone-900">
                                          <span className={privacyBlur}>{sub.studentName}</span>
                                        </td>
                                        <td className="py-2 px-3 text-stone-600">
                                          <span className={privacyBlur}>{sub.circleName}</span>
                                        </td>
                                        <td className="py-2 px-3">
                                          <span
                                            className={`inline-flex px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                              sub.status === 'completed'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}
                                          >
                                            {sub.status === 'completed' ? 'مكتمل' : sub.status === 'late' ? 'متأخر' : 'قيد المتابعة'}
                                          </span>
                                        </td>
                                        <td className="py-2 px-3 font-bold text-[#8E5364] tabular-nums">
                                          <span className={privacyBlur}>{sub.score} / {ass.maxScore} {sub.rating ? `(${sub.rating})` : ''}</span>
                                        </td>
                                        <td className="py-2 px-3 text-[11px] text-stone-600">
                                          {[
                                            sub.isCompletedCorrectly ? 'إتقان ✓' : null,
                                            sub.extractedExamplesDone ? 'أمثلة ✓' : null,
                                            sub.appliedDuringRecitation ? 'تطبيق ✓' : null
                                          ]
                                            .filter(Boolean)
                                            .join(' • ') || '—'}
                                        </td>
                                        <td className="py-2 px-3 text-stone-600">{sub.teacherNotes || '—'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="p-3 text-center text-[11px] text-stone-400">
                                لم تُرصد تسليمات طالبات لهذا الواجب.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Archived Exams & Cycle Grades */}
              {detailSectionTab === 'exams' && resolvedBatchCycleArchive && (
                <div className="space-y-5">
                  {/* Attendance & Recitation Cycle Archive Summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                      <span className="text-[11px] text-stone-500 block">سجلات الحضور المؤرشفة</span>
                      <span className={`text-base font-black text-stone-900 tabular-nums inline-block ${privacyBlur}`}>
                        {resolvedBatchCycleArchive.attendanceStats.totalRecords} سجل
                      </span>
                      <span className="text-[10px] text-emerald-700 font-bold block mt-0.5 tabular-nums">
                        حضور: <span className={privacyBlur}>{resolvedBatchCycleArchive.attendanceStats.presentCount}</span> • تبكير: <span className={privacyBlur}>{resolvedBatchCycleArchive.attendanceStats.earlyPrepCount}</span>
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                      <span className="text-[11px] text-stone-500 block">سجلات التسميع المقفلة</span>
                      <span className={`text-base font-black text-stone-900 tabular-nums inline-block ${privacyBlur}`}>
                        {resolvedBatchCycleArchive.recitationStats.totalRecords} سجل
                      </span>
                      <span className="text-[10px] text-[#8E5364] font-bold block mt-0.5 tabular-nums">
                        مكتمل: <span className={privacyBlur}>{resolvedBatchCycleArchive.recitationStats.completedCount}</span>
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                      <span className="text-[11px] text-stone-500 block">إجمالي أوجه الحفظ والمراجعة</span>
                      <span className={`text-base font-black text-stone-900 tabular-nums inline-block ${privacyBlur}`}>
                        {resolvedBatchCycleArchive.recitationStats.totalNewPages} + {resolvedBatchCycleArchive.recitationStats.totalRevisionPages} وجه
                      </span>
                      <span className="text-[10px] text-stone-500 block mt-0.5">
                        جديد + مراجعة للدورة
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FBF4F6] border border-[#E7D4DA]">
                      <span className="text-[11px] text-[#8E5364] font-bold block">متوسط درجة التسميع اليومي</span>
                      <span className={`text-base font-black text-[#8E5364] tabular-nums inline-block ${privacyBlur}`}>
                        {resolvedBatchCycleArchive.recitationStats.avgScore}%
                      </span>
                      <span className="text-[10px] text-stone-500 block mt-0.5">
                        محفوظ للقراءة فقط
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2 mb-3">
                      <GraduationCap className="w-4 h-4 text-[#8E5364]" />
                      <span>الاختبارات الشهرية ونتائج الطالبات (<span className={privacyBlur}>{resolvedBatchCycleArchive.examsSnapshot.length}</span>)</span>
                    </h3>

                    {resolvedBatchCycleArchive.examsSnapshot.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD2C8] text-center space-y-2">
                        <GraduationCap className="w-8 h-8 text-stone-300 mx-auto" />
                        <p className="text-xs font-bold text-stone-600">
                          لا توجد اختبارات شهرية مرتبطة بأرشيف هذه الدفعة.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {resolvedBatchCycleArchive.examsSnapshot.map((ex: MishkatBatchExamSnapshot) => {
                          const examined = ex.results.filter(r => r.status === 'examined' && r.score !== null);
                          const avgExamScore = examined.length > 0
                            ? (examined.reduce((s, r) => s + (Number(r.score) || 0), 0) / examined.length).toFixed(1)
                            : '—';
                          return (
                            <div
                              key={ex.examId}
                              className="rounded-2xl border border-[#E8DFD8] bg-[#FCF9F6] overflow-hidden"
                            >
                              <div className="p-4 border-b border-[#EFE7E0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-sm font-bold text-stone-900">{ex.title}</h4>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FBF4F6] text-[#8E5364] border border-[#E7D4DA]">
                                      العظمى: <span className={privacyBlur}>{ex.maxScore}</span>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 text-[11px] text-stone-500 flex-wrap mt-1">
                                    {ex.requiredPortion && <span>المقرر: {ex.requiredPortion}</span>}
                                    {ex.examDateHijri && <span>التاريخ: {ex.examDateHijri}</span>}
                                    <span className="font-bold text-[#8E5364] tabular-nums">
                                      المختبرات: <span className={privacyBlur}>{examined.length}</span> • المتوسط: <span className={privacyBlur}>{avgExamScore}</span>
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {ex.results.length > 0 ? (
                                <div className="overflow-x-auto bg-white/70">
                                  <table className="w-full text-right text-xs">
                                    <thead className="bg-[#FAF6F3] text-stone-600 border-b border-[#EFE7E0]">
                                      <tr>
                                        <th className="py-2 px-3 font-bold">الطالبة</th>
                                        <th className="py-2 px-3 font-bold">الحلقة</th>
                                        <th className="py-2 px-3 font-bold">الحالة</th>
                                        <th className="py-2 px-3 font-bold">الدرجة</th>
                                        <th className="py-2 px-3 font-bold">الأخطاء (حفظ / تجويد / تنبيه)</th>
                                        <th className="py-2 px-3 font-bold">المختبرة / ملاحظات</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#F2ECE6]">
                                      {ex.results.map(res => (
                                        <tr key={`${ex.examId}-${res.studentId}`} className="hover:bg-[#FCF9F6]">
                                          <td className="py-2 px-3 font-bold text-stone-900">
                                            <span className={privacyBlur}>{res.studentName}</span>
                                          </td>
                                          <td className="py-2 px-3 text-stone-600">
                                            <span className={privacyBlur}>{res.circleName}</span>
                                          </td>
                                          <td className="py-2 px-3">
                                            <span
                                              className={`inline-flex px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                                res.status === 'examined'
                                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                  : res.status === 'absent_unexcused'
                                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                                              }`}
                                            >
                                              {res.status === 'examined'
                                                ? 'مختبرة'
                                                : res.status === 'postponed'
                                                ? 'مؤجل'
                                                : res.status === 'exempt'
                                                ? 'معفاة'
                                                : 'غائبة'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 font-black text-[#8E5364] tabular-nums">
                                            <span className={privacyBlur}>
                                              {res.score !== null ? `${res.score} / ${ex.maxScore}` : '—'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 tabular-nums text-stone-600">
                                            <span className={privacyBlur}>
                                              {res.memorizationMistakes} / {res.tajweedErrors} / {res.warningsCount}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-stone-600">
                                            <span className={privacyBlur}>
                                              {[res.examinerName, res.notes].filter(Boolean).join(' — ') || '—'}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="p-3 text-center text-[11px] text-stone-400">
                                  لا توجد نتائج مرصودة لهذا الاختبار.
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Close Month / Edit Batch Modal */}
      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            <div className="px-6 py-4 border-b border-[#EFE7E0] bg-[#FCF9F6] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-[#8E5364]" />
                <h2 className="text-base font-bold text-stone-900">
                  {editingBatchId ? 'تعديل بيانات الدفعة' : 'إغلاق الشهر وحفظه كدفعة جديدة'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-xl bg-white hover:bg-stone-100 text-stone-500 border border-[#E8DFD8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBatchModal} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">اسم الدفعة</label>
                <input
                  type="text"
                  required
                  value={batchName}
                  onChange={e => setBatchName(e.target.value)}
                  placeholder={`مثال: دفعة (٢٢) - ${trackDisplayLabel}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] text-sm focus:outline-none focus:border-[#8E5364]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">أيقونة الدفعة</label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {BATCH_ICONS.map(icon => (
                      <button
                        key={icon}
                        type="button"
                        onClick={() => {
                          setBatchIcon(icon);
                          setCustomIconInput('');
                        }}
                        className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center transition cursor-pointer ${
                          batchIcon === icon
                            ? 'border-[#8E5364] bg-[#FBF4F6] ring-2 ring-[#8E5364]/20'
                            : 'border-[#E8DFD8] bg-white hover:bg-[#FAF6F3]'
                        }`}
                      >
                        {icon}
                      </button>
                    ))}
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        maxLength={8}
                        value={customIconInput}
                        onChange={e => {
                          const val = e.target.value;
                          setCustomIconInput(val);
                          if (val.trim()) setBatchIcon(val.trim());
                        }}
                        placeholder="+ رمز حر (👑)"
                        title="أيقونة أو رمز مخصص"
                        className={`w-24 h-9 px-2.5 rounded-xl border text-xs text-center focus:outline-none ${
                          !BATCH_ICONS.includes(batchIcon) && batchIcon
                            ? 'border-[#8E5364] bg-[#FBF4F6] font-bold ring-2 ring-[#8E5364]/20'
                            : 'border-dashed border-[#8E5364]/60 bg-white hover:bg-[#FAF6F3]'
                        }`}
                      />
                      {batchIcon && !BATCH_ICONS.includes(batchIcon) && (
                        <span
                          className="w-9 h-9 rounded-xl border border-[#8E5364] bg-[#FBF4F6] text-base flex items-center justify-center shrink-0"
                          title="الأيقونة المختارة"
                        >
                          {batchIcon}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">لون التمييز</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {BATCH_ACCENTS.map(acc => (
                      <button
                        key={acc.color}
                        type="button"
                        title={acc.label}
                        onClick={() => setBatchAccent(acc.color)}
                        className={`w-8 h-8 rounded-xl border-2 transition cursor-pointer ${
                          batchAccent.toLowerCase() === acc.color.toLowerCase() ? 'border-stone-900 scale-110' : 'border-white'
                        }`}
                        style={{ backgroundColor: acc.color }}
                      />
                    ))}
                    <label
                      title="اختيار لون حر مخصص"
                      className={`w-8 h-8 rounded-xl border-2 flex items-center justify-center cursor-pointer transition relative overflow-hidden ${
                        !BATCH_ACCENTS.some(a => a.color.toLowerCase() === batchAccent.toLowerCase())
                          ? 'border-stone-900 scale-110 text-white'
                          : 'border-dashed border-[#8E5364] bg-[#FAF6F3] text-[#8E5364] hover:bg-[#EFE7E0]'
                      }`}
                      style={
                        !BATCH_ACCENTS.some(a => a.color.toLowerCase() === batchAccent.toLowerCase())
                          ? { backgroundColor: batchAccent }
                          : undefined
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <input
                        type="color"
                        value={batchAccent}
                        onChange={e => setBatchAccent(e.target.value)}
                        className="sr-only"
                        aria-label="اختيار لون حر للدفعة"
                      />
                    </label>
                    <span
                      className="text-[11px] font-mono text-stone-600 bg-[#FAF6F3] px-2 py-1 rounded-lg border border-[#E8DFD8]"
                      dir="ltr"
                    >
                      {batchAccent.toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">تاريخ البداية الهجري</label>
                  <input
                    type="text"
                    value={batchStartDateHijri}
                    onChange={e => {
                      const val = e.target.value;
                      setBatchStartDateHijri(val);
                      const autoLabel = formatHijriDateRangeLabel(val, batchEndDateHijri);
                      if (autoLabel) setBatchCycleLabel(autoLabel);
                    }}
                    placeholder="مثال: ١٨ رجب ١٤٤٨هـ"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] text-xs focus:outline-none focus:border-[#8E5364]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">تاريخ النهاية الهجري</label>
                  <input
                    type="text"
                    value={batchEndDateHijri}
                    onChange={e => {
                      const val = e.target.value;
                      setBatchEndDateHijri(val);
                      const autoLabel = formatHijriDateRangeLabel(batchStartDateHijri, val);
                      if (autoLabel) setBatchCycleLabel(autoLabel);
                    }}
                    placeholder="مثال: ١٥ شعبان ١٤٤٨هـ"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] text-xs focus:outline-none focus:border-[#8E5364]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">فترة الشهر الهجري / الدورة</label>
                <input
                  type="text"
                  value={batchCycleLabel}
                  onChange={e => setBatchCycleLabel(e.target.value)}
                  placeholder="مثال: ١٨ رجب إلى ١٥ شعبان ١٤٤٨هـ"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] text-sm focus:outline-none focus:border-[#8E5364]"
                />
              </div>

              {/* Per-Batch Circle Selection (available in BOTH Create & Edit modals) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-stone-700">
                    الحلقات المشمولة في هذه الدفعة ({selectedCircleIdsForBatch.length})
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setSelectedCircleIdsForBatch(sortedMishkatCircles.map(c => c.id))}
                      className="text-[#8E5364] hover:underline cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <span className="text-stone-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCircleIdsForBatch([])}
                      className="text-stone-500 hover:underline cursor-pointer"
                    >
                      إلغاء الكل
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                  {sortedMishkatCircles.map(c => {
                    const checked = selectedCircleIdsForBatch.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center gap-2 text-xs cursor-pointer px-2 py-1 rounded-xl border transition ${
                          checked
                            ? 'bg-white border-[#8E5364]/40 text-stone-900 font-bold'
                            : 'border-transparent text-stone-600 hover:bg-white/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCircleIdsForBatch(prev =>
                              checked ? prev.filter(id => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className="rounded border-stone-300 text-[#8E5364]"
                        />
                        <span className="truncate">{c.name}</span>
                        {c.isArchived && (
                          <span className="text-[10px] text-stone-400 shrink-0">(مؤرشفة)</span>
                        )}
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-stone-500 mt-1">
                  تُحتسب أعداد الطالبات والإحصائيات والمالية حصرياً من الحلقات المحددة أعلاه دون دمج حلقات أشهر أخرى.
                </p>
              </div>

              {/* Optional Per-Batch Financial Settings */}
              <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-700">الإعدادات المالية للدفعة (اختياري)</span>
                  {(batchDefaultFeeInput || batchOverrideExpectedInput || batchOverrideCollectedInput || batchOverrideRemainingInput) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchDefaultFeeInput('');
                        setBatchOverrideExpectedInput('');
                        setBatchOverrideCollectedInput('');
                        setBatchOverrideRemainingInput('');
                      }}
                      className="text-[11px] font-bold text-stone-500 hover:text-stone-800 underline cursor-pointer"
                    >
                      إعادة للتلقائي
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 mb-1">رسوم الطالبة (﷼)</label>
                    <input
                      type="number"
                      min={0}
                      value={batchDefaultFeeInput}
                      onChange={e => setBatchDefaultFeeInput(e.target.value)}
                      placeholder="40"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 mb-1">المستحق المتوقع</label>
                    <input
                      type="number"
                      min={0}
                      value={batchOverrideExpectedInput}
                      onChange={e => setBatchOverrideExpectedInput(e.target.value)}
                      placeholder="تلقائي"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 mb-1">المحصّل (﷼)</label>
                    <input
                      type="number"
                      min={0}
                      value={batchOverrideCollectedInput}
                      onChange={e => setBatchOverrideCollectedInput(e.target.value)}
                      placeholder="تلقائي"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-stone-500 mb-1">المتبقي (﷼)</label>
                    <input
                      type="number"
                      min={0}
                      value={batchOverrideRemainingInput}
                      onChange={e => setBatchOverrideRemainingInput(e.target.value)}
                      placeholder="تلقائي"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                </div>
              </div>

              {!editingBatchId && (
                <>
                  <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8] space-y-2.5">
                    <label className="flex items-center gap-2 text-xs text-stone-800 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={archiveWithdrawnOnClose}
                        onChange={e => setArchiveWithdrawnOnClose(e.target.checked)}
                        className="rounded border-stone-300 text-[#8E5364]"
                      />
                      <span>نقل الطالبات المنسحبات والمؤرشفات حالياً إلى أرشيف هذه الدفعة</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-stone-800 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={archivePlansOnClose}
                        onChange={e => setArchivePlansOnClose(e.target.checked)}
                        className="rounded border-stone-300 text-[#8E5364]"
                      />
                      <span>أرشفة الخطط الشهرية الحالية وربطها بهذه الدفعة</span>
                    </label>
                    <label className="flex items-start gap-2 text-xs text-stone-800 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={archiveCycleItemsOnClose}
                        onChange={e => setArchiveCycleItemsOnClose(e.target.checked)}
                        className="rounded border-stone-300 text-[#8E5364] mt-0.5"
                      />
                      <span>
                        أرشفة وتصفية تحديات الدورة وواجبات التجويد والاختبارات وسجلات الحضور والتسميع في هذه الدفعة
                        <span className="block text-[10px] text-stone-500 mt-0.5 tabular-nums">
                          ({activeCycleItemsPreview.challengeIds.length} تحديات • {activeCycleItemsPreview.atqiniIds.length} واجبات تجويد • {activeCycleItemsPreview.examIds.length} اختبارات ستُحفظ في الدفعة وتبدأ الشاشات النشطة نظيفة للشهر الجديد)
                        </span>
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-stone-800 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={archiveCirclesOnClose}
                        onChange={e => setArchiveCirclesOnClose(e.target.checked)}
                        className="rounded border-stone-300 text-[#8E5364]"
                      />
                      <span>أرشفة الحلقات المحددة أيضاً (استخدميها عند استبدال الحلقات بحلقات جديدة)</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      مسمى دورة الشهر القادم (اختياري)
                    </label>
                    <input
                      type="text"
                      value={nextCycleLabelInput}
                      onChange={e => setNextCycleLabelInput(e.target.value)}
                      placeholder="اتركيه فارغاً للاحتفاظ بنفس الفترة، أو اكتبي مثلاً: من ١٥ شعبان إلى ١٥ رمضان ١٤٤٨هـ"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] text-xs focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">ملاحظات الدفعة</label>
                <textarea
                  rows={2}
                  value={batchNotes}
                  onChange={e => setBatchNotes(e.target.value)}
                  placeholder="أي تفاصيل أو توصيات توثق لهذه الدفعة..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E2D5CC] text-xs focus:outline-none focus:border-[#8E5364]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <div>
                  {editingBatchId && editingBatchStatus === 'archived' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = archivedBatches.find(b => b.id === editingBatchId);
                        if (target) setBatchToDelete(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الدفعة</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#E2D5CC] text-xs font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744050] text-white text-xs font-bold shadow-xs transition cursor-pointer active:scale-98"
                  >
                    {editingBatchId ? 'حفظ التعديلات' : 'اعتماد وإغلاق الدفعة'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Details Modal (بيانات الطالبة) & One-Click Rollover */}
      {profileModalData && (() => {
        const { batch, snapshot } = profileModalData;
        const liveStudent = mishkatStudents.find(s => s.id === snapshot.studentId);
        const liveCircle = mishkatCircles.find(c => c.id === (liveStudent?.circleId || snapshot.circleId));
        const { origin, isWithdrawn } = getSnapshotOriginAndWithdrawn(snapshot);
        const fullName = liveStudent?.name || snapshot.name;
        const studentCode = liveStudent?.code || snapshot.code || '—';
        const phone = liveStudent?.phone || '';
        const whatsappUrl = buildWhatsAppUrl(phone);
        const tgUser = (liveStudent?.telegramUsername || '').replace(/^@+/, '').trim();
        const partnerDisplay =
          liveStudent?.partnerStudentName ||
          liveStudent?.externalPartnerName ||
          (liveStudent?.partnerStudentId
            ? mishkatStudents.find(p => p.id === liveStudent.partnerStudentId)?.name
            : '') ||
          'غير محددة';
        const alreadyInActiveCohort = isStudentAlreadyInActiveCohort(fullName);

        return (
          <div
            className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setProfileModalData(null)}
          >
            <div
              className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-2xl overflow-hidden"
              onClick={e => e.stopPropagation()}
              dir="rtl"
            >
              <div className="px-6 py-4 border-b border-[#EFE7E0] bg-[#FCF9F6] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#F6EFEA] border border-[#E5C3B3] text-[#8E5364] flex items-center justify-center shrink-0">
                    <IdCard className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-stone-900 truncate">
                        بيانات الطالبة: {fullName}
                      </h3>
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-white border border-[#E2D5CC] text-stone-700">
                        {studentCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          origin === 'new'
                            ? 'bg-[#8E5364] text-white'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {origin === 'new' ? 'مستجدة' : 'مستمرة'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          isWithdrawn
                            ? 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {isWithdrawn ? 'منسحبة / مؤرشفة' : 'أكملت الدورة'}
                      </span>
                      <span className="text-[11px] text-stone-500">· {batch.name}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileModalData(null)}
                  aria-label="إغلاق بيانات الطالبة"
                  className="p-2 rounded-xl bg-white hover:bg-stone-100 text-stone-500 border border-[#E8DFD8] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <Hash className="w-3 h-3 text-[#8E5364]" />
                      كود الطالبة والاسم
                    </span>
                    <p className="font-bold text-stone-900">{fullName}</p>
                    <p className="text-[11px] font-mono text-stone-500 mt-0.5">{studentCode}</p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <Phone className="w-3 h-3 text-[#8E5364]" />
                      رقم الجوال / الواتساب وتيليجرام
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-stone-900 tabular-nums" dir="ltr">
                        {phone || 'غير مسجل'}
                      </span>
                      {whatsappUrl && (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold transition"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>واتساب</span>
                        </a>
                      )}
                    </div>
                    {tgUser && (
                      <a
                        href={`https://t.me/${tgUser}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-1 text-[11px] font-mono text-[#8E5364] hover:underline"
                        dir="ltr"
                      >
                        @{tgUser}
                      </a>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <Layers className="w-3 h-3 text-[#8E5364]" />
                      الحلقة وتاريخ الانضمام
                    </span>
                    <p className="font-bold text-stone-900">{liveCircle?.name || snapshot.circleName}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8E5364]" />
                      <span>الانضمام: {liveStudent?.joinDate || 'غير مسجل'}</span>
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <Users className="w-3 h-3 text-[#8E5364]" />
                      الرفيقة المعينة
                    </span>
                    <p className="font-bold text-stone-900">{partnerDisplay}</p>
                    {liveStudent?.externalPartnerContact && (
                      <p className="text-[11px] text-stone-500 mt-0.5" dir="ltr">
                        {liveStudent.externalPartnerContact}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <MapPin className="w-3 h-3 text-[#8E5364]" />
                      العمر / المستوى / السكن
                    </span>
                    <p className="font-bold text-stone-900">
                      العمر: {liveStudent?.age || '—'}
                      {liveStudent?.dailyMemorizationTarget
                        ? ` · ${liveStudent.dailyMemorizationTarget === 'full_page' ? 'صفحة كاملة يومياً' : 'نصف صفحة يومياً'}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      السكن: {liveStudent?.residence || 'غير محدد'}
                      {liveStudent?.referralSource ? ` · عرفتنا عبر: ${liveStudent.referralSource}` : ''}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                    <span className="text-[10px] font-bold text-stone-500 flex items-center gap-1 mb-1">
                      <FileText className="w-3 h-3 text-[#8E5364]" />
                      حالة القيد والانسحاب والملاحظات
                    </span>
                    <p className="font-bold text-stone-900">
                      {origin === 'new' ? 'مستجدة' : 'مستمرة'} — {isWithdrawn ? 'منسحبة / مؤرشفة' : 'أكملت الدورة'}
                    </p>
                    {liveStudent?.archivedReason && (
                      <p className="text-[11px] text-[#9A5643] mt-0.5">
                        السبب: {liveStudent.archivedReason}
                      </p>
                    )}
                    {liveStudent?.notes && (
                      <p className="text-[11px] text-stone-600 mt-0.5 leading-relaxed">
                        ملاحظات: {liveStudent.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* One-Click Rollover to Active Cohort */}
                <div className="p-4 rounded-2xl bg-[#FAF6F3] border border-[#E2D5CC] space-y-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                        <UserPlus className="w-4 h-4 text-[#8E5364]" />
                        <span>ترحيل للدفعة الجديدة ({liveActiveBatch.cycleLabel})</span>
                      </h4>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        يُبقي سجل الطالبة ودرجاتها محفوظة داخل هذه الدفعة، وينسخ ملفها للدفعة النشطة تلقائياً بصفة «مستمرة» وبسجل جديد نظيف.
                      </p>
                    </div>
                    {alreadyInActiveCohort && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold shrink-0">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>مرّحلة ونشطة حالياً</span>
                      </span>
                    )}
                  </div>

                  {!alreadyInActiveCohort && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <select
                        value={rolloverTargetCircleId}
                        onChange={e => setRolloverTargetCircleId(e.target.value)}
                        aria-label="اختيار الحلقة في الدفعة الجديدة"
                        className="flex-1 px-3 py-2 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold text-stone-800 focus:outline-none focus:border-[#8E5364]"
                      >
                        {activeMishkatCircles.length === 0 ? (
                          <option value="">لا توجد حلقات نشطة حالياً في الدفعة الجديدة</option>
                        ) : (
                          activeMishkatCircles.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.teacherName ? ` (${c.teacherName})` : ''}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={isRollingOver || activeMishkatCircles.length === 0 || !rolloverTargetCircleId}
                        onClick={() => handlePromoteStudentToActiveCohort(batch, snapshot)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744050] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{isRollingOver ? 'جاري الترحيل...' : 'ترحيل للدفعة الجديدة'}</span>
                      </button>
                    </div>
                  )}

                  {isWithdrawn && !alreadyInActiveCohort && (
                    <p className="text-[11px] text-[#9A5643] font-medium">
                      ملاحظة: الطالبة مصنفة كمنسحبة في هذه الدفعة؛ استخدمي الترحيل فقط إذا عادت للانتظام في الدورة الجديدة.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {onSelectStudent ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileModalData(null);
                        setSelectedBatchDetail(null);
                        onSelectStudent(snapshot.studentId, batch.cycleLabel);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FBF4F6] hover:bg-[#EFE2E7] text-[#8E5364] border border-[#E7D4DA] text-xs font-bold cursor-pointer transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح ملف الإنجاز الشهري</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setProfileModalData(null)}
                    className="px-4 py-2 rounded-xl border border-[#E2D5CC] text-xs font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Batch Confirmation Modal */}
      {batchToDelete && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBatchToDelete(null)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-md p-6 space-y-4"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-stone-900">تأكيد حذف الدفعة</h3>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                  هل أنتِ متأكدة من حذف <strong className="text-stone-900">«{batchToDelete.name}»</strong> من سجل الدفعات؟
                </p>
                <p className="text-[11px] text-stone-500 mt-1.5 bg-[#FCF9F6] border border-[#E8DFD8] rounded-xl p-2.5">
                  تُزال البطاقة من قائمة الدفعات فقط مع بقاء جميع سجلات الطالبات والمدفوعات التاريخية في النظام محفوظة 100%.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBatchToDelete(null)}
                className="px-4 py-2 rounded-xl border border-[#E2D5CC] text-xs font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteBatch}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>نعم، حذف الدفعة</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
