import React, { useState, useMemo } from 'react';
import { 
  DollarSign, Users, CreditCard, FileText, FileCheck, CheckCircle2, 
  AlertCircle, Search, ArrowRight, ShieldAlert, Check, Edit3, Settings, Calendar, Filter, RotateCcw, Layers, Archive, X, Wallet
} from 'lucide-react';
import { FinanceBudgetSection } from '../components/FinanceBudgetSection';
import { useApp } from '../context/AppContext';
import {
  hasFullAccess,
  StudentSubscription,
  PaymentStatus,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  deduplicateStudentsByName,
  isSaqaaTrack,
  isMishkatTrack,
  MishkatCycleConfig
} from '../types';
import {
  CANONICAL_HIJRI_MONTHS,
  DEFAULT_MISHKAT_CYCLE_CONFIG,
  calculateSubscriptionStats,
  deduplicateSubscriptionsByCycle,
  formatCohortCycleSpan,
  formatMishkatCycleLabel,
  isExplicitCustomCycleSpan,
  normalizeHijriCycleLabel,
  parseHijriCycle,
  resolveMishkatCycleFee,
  resolveTrackSubscriptionFee,
  toArabicDigits
} from '../services/subscriptionMath';
import { getHijriParts } from '../utils/hijriDate';
import { RenderEntityIcon } from '../components/CircleIconLibrary';
import {
  buildScopeFromCycleFilter,
  isArchivedStudentInMonthOrCycle
} from '../services/monthScopedArchivedFilter';
import {
  normalizeActiveTrackId,
  resolveStudentTrackId,
  studentBelongsToTrack
} from '../services/trackScope';

const LEGACY_SEED_SUBSCRIPTION_IDS = new Set(['sub-1', 'sub-2', 'sub-3', 'sub-4', 'sub-5', 'sub-6']);

interface SubscriptionsFinancialsViewProps {
  onNavigateToStudent?: (studentId: string) => void;
  onNavigateToBatches?: () => void;
}

export const SubscriptionsFinancialsView: React.FC<SubscriptionsFinancialsViewProps> = ({
  onNavigateToStudent,
  onNavigateToBatches
}) => {
  const { 
    students, circles, tracks, currentUser,
    monthlyPlans, studentPlans, attendanceRecords, dailyRecords,
    studentAtqiniSubmissions, studentChallengeSubmissions, studentExamResults,
    monthlyExams, challenges,
    studentSubscriptions, saveStudentSubscription, settings, updateSettings,
    selectedTrackId, setSelectedTrackId, isPrivacyMode
  } = useApp();
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const currentHijriParts = useMemo(() => getHijriParts(), []);
  const activeHijriYear = currentHijriParts.year >= 1448 ? currentHijriParts.year : 1448;
  const activeHijriMonthIndex =
    currentHijriParts.month >= 1 && currentHijriParts.month <= 12 ? currentHijriParts.month : 6;
  const todayHijriDay = currentHijriParts.day;
  const defaultActiveCycle = `${CANONICAL_HIJRI_MONTHS[activeHijriMonthIndex - 1]} ${activeHijriYear}هـ`;

  // تحديد المسار النشط إن وجد عزل
  const activeTrack = useMemo(() => {
    if (!selectedTrackId || selectedTrackId === 'all') return null;
    return tracks.find(t => t.id === selectedTrackId) || null;
  }, [tracks, selectedTrackId]);

  const isSaqaaActive = isSaqaaTrack(activeTrack);
  const isMishkatActive = isMishkatTrack(activeTrack);

  const mishkatCycleCfg = useMemo<MishkatCycleConfig>(
    () => ({
      ...DEFAULT_MISHKAT_CYCLE_CONFIG,
      ...(settings?.mishkatCycleConfig || {})
    }),
    [settings?.mishkatCycleConfig]
  );

  const mishkatCycleLabel = useMemo(
    () => formatMishkatCycleLabel(mishkatCycleCfg),
    [mishkatCycleCfg]
  );

  const knownCustomCycles = useMemo(() => {
    if (isMishkatActive) {
      return [mishkatCycleLabel];
    }
    if (!activeTrack || !isSaqaaActive) {
      return [];
    }
    const list: string[] = [];
    const seen = new Set<string>();
    const pushCycle = (raw?: string | null) => {
      const cleaned = (raw || '').trim();
      if (!cleaned || seen.has(cleaned)) return;
      seen.add(cleaned);
      list.push(cleaned);
    };

    const cs = activeTrack.cohortSettings;
    if (cs?.cohorts && cs.cohorts.length > 0) {
      const sortedCohorts = [...cs.cohorts].sort((a, b) => {
        const order = { active: 0, previous: 1, archived: 2 };
        return (order[a.status] ?? 3) - (order[b.status] ?? 3);
      });
      sortedCohorts.forEach(c => {
        pushCycle(
          c.customCycleSpan ||
            formatCohortCycleSpan({
              cohortName: c.name,
              startDay: c.startDay,
              startMonth: c.startMonth,
              startYear: c.startYear || activeHijriYear,
              endDay: c.endDay,
              endMonth: c.endMonth,
              endYear: c.endYear || c.startYear || activeHijriYear
            })
        );
      });
    }

    pushCycle(activeTrack.subscriptionFee?.customCycleSpan);
    pushCycle(activeTrack.subscriptionFee?.autoPricing?.customCycleSpan);

    if (cs?.startDay && cs?.startMonth && cs?.endDay && cs?.endMonth) {
      pushCycle(
        formatCohortCycleSpan({
          cohortName: cs.cohortName || 'الدفعة الأولى',
          startDay: cs.startDay,
          startMonth: cs.startMonth,
          startYear: cs.startYear || activeHijriYear,
          endDay: cs.endDay,
          endMonth: cs.endMonth,
          endYear: cs.endYear || cs.startYear || activeHijriYear
        })
      );
    }

    (studentSubscriptions || []).forEach(sub => {
      if (!sub?.cycleMonth || (sub.id && LEGACY_SEED_SUBSCRIPTION_IDS.has(sub.id))) return;
      if (sub.trackId === activeTrack.id && !parseHijriCycle(sub.cycleMonth, activeHijriYear)) {
        pushCycle(sub.cycleMonth);
      }
    });

    return list;
  }, [activeTrack, isSaqaaActive, studentSubscriptions, activeHijriYear]);

  const currentCycle = useMemo(() => {
    if (isMishkatActive) {
      return mishkatCycleLabel;
    }
    const rawSetting = (settings?.currentHijriMonth || '').trim();
    if (rawSetting && (knownCustomCycles.includes(rawSetting) || isExplicitCustomCycleSpan(rawSetting))) {
      return rawSetting;
    }
    const parsed = parseHijriCycle(rawSetting, activeHijriYear);
    if (parsed && parsed.hijriYear === activeHijriYear) {
      return parsed.canonicalLabel;
    }
    return defaultActiveCycle;
  }, [isMishkatActive, mishkatCycleLabel, settings?.currentHijriMonth, activeHijriYear, defaultActiveCycle, knownCustomCycles]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [moduleTab, setModuleTab] = useState<'subscriptions' | 'budget'>('subscriptions');
  const [subscriptionTab, setSubscriptionTab] = useState<'active' | 'archived'>('active');
  const [selectedSub, setSelectedSub] = useState<Partial<StudentSubscription> | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [editingStatusStudentId, setEditingStatusStudentId] = useState<string | null>(null);
  const [editingAmountRow, setEditingAmountRow] = useState<{
    studentId: string;
    required: string;
    paid: string;
  } | null>(null);

  // حالة نافذة تعديل الرسوم العامة ودورة التحصيل
  const [showFeeSettingsModal, setShowFeeSettingsModal] = useState(false);
  const [editingDefaultFee, setEditingDefaultFee] = useState<number>(settings?.defaultSubscriptionFee ?? 150);
  const [editingCycle, setEditingCycle] = useState<string>(currentCycle);
  const [editingCurrency, setEditingCurrency] = useState<string>(settings?.currency || 'ر.س');
  const [editingMishkatCfg, setEditingMishkatCfg] = useState<MishkatCycleConfig>(mishkatCycleCfg);
  const [applyToExisting, setApplyToExisting] = useState(false);
  const [isSavingFeeSettings, setIsSavingFeeSettings] = useState(false);

  const isLeader = hasFullAccess(currentUser);

  const defaultFee = settings?.defaultSubscriptionFee ?? 150;
  const currency = settings?.currency || 'ر.س';

  // فلتر دورة التحصيل بحسب الأشهر (يبدأ افتراضياً بالشهر الهجري الحالي النشط أو دورة مشكاة الحالية)
  const [selectedCycleFilter, setSelectedCycleFilter] = useState<string>(() =>
    isMishkatActive ? mishkatCycleLabel : currentCycle
  );

  // قائمة دورات الأشهر المتاحة للاختيار مرتبة ترتيباً هجرياً صارماً من محرم (1) إلى ذو الحجة (12) + الدورات المخصصة لمنتصف الشهر
  const availableCycles = useMemo(() => {
    const cycleMap = new Map<string, { hijriYear: number; monthIndex: number; label: string }>();

    // 1. إضافة جميع أشهر السنة الهجرية النشطة (1448هـ) من محرم (1) إلى ذو الحجة (12)
    CANONICAL_HIJRI_MONTHS.forEach((monthName, idx) => {
      const monthIndex = idx + 1;
      const key = `${activeHijriYear}-${String(monthIndex).padStart(2, '0')}`;
      cycleMap.set(key, {
        hijriYear: activeHijriYear,
        monthIndex,
        label: `${monthName} ${activeHijriYear}هـ`
      });
    });

    // 2. إضافة أي شهر من سنوات سابقة فقط إذا كان يملك سجلات سداد حقيقية محفوظة لطالبات فعليات في المسار النشط
    const activeScopeId = normalizeActiveTrackId(selectedTrackId);
    const validStudentIds = new Set(
      (students || [])
        .filter(st => studentBelongsToTrack(st, circles, activeScopeId))
        .map(st => st.id)
    );
    (studentSubscriptions || []).forEach(sub => {
      if (!sub || !sub.cycleMonth) return;
      if (sub.id && LEGACY_SEED_SUBSCRIPTION_IDS.has(sub.id)) return;
      if (!validStudentIds.has(sub.studentId)) return;

      const hasRealSavedPayment =
        (sub.paidAmount ?? 0) > 0 ||
        sub.status === 'paid' ||
        sub.status === 'partial' ||
        sub.status === 'exempt' ||
        sub.status === 'overdue' ||
        Boolean(sub.receiptNumber?.trim());
      if (!hasRealSavedPayment) return;

      const parsed = parseHijriCycle(sub.cycleMonth, activeHijriYear);
      if (!parsed || !parsed.hasExplicitYear) return;

      const key = `${parsed.hijriYear}-${String(parsed.monthIndex).padStart(2, '0')}`;
      if (!cycleMap.has(key)) {
        cycleMap.set(key, {
          hijriYear: parsed.hijriYear,
          monthIndex: parsed.monthIndex,
          label: parsed.canonicalLabel
        });
      }
    });

    // 3. التأكد من وجود الدورة الحالية المعتمدة
    const parsedCurrent = parseHijriCycle(currentCycle, activeHijriYear);
    if (parsedCurrent) {
      const key = `${parsedCurrent.hijriYear}-${String(parsedCurrent.monthIndex).padStart(2, '0')}`;
      if (!cycleMap.has(key)) {
        cycleMap.set(key, {
          hijriYear: parsedCurrent.hijriYear,
          monthIndex: parsedCurrent.monthIndex,
          label: parsedCurrent.canonicalLabel
        });
      }
    }

    const baseMonths = Array.from(cycleMap.values())
      .sort((a, b) => a.hijriYear - b.hijriYear || a.monthIndex - b.monthIndex)
      .map(entry => entry.label);

    // 4. إضافة الدورات المخصصة لمنتصف الشهر المعرّفة في المسارات أو السجلات المحفوظة
    const seenLabels = new Set(baseMonths);
    const customList: string[] = [];
    knownCustomCycles.forEach(label => {
      if (!seenLabels.has(label)) {
        seenLabels.add(label);
        customList.push(label);
      }
    });
    if (currentCycle && !seenLabels.has(currentCycle)) {
      customList.push(currentCycle);
    }

    return [...baseMonths, ...customList];
  }, [activeHijriYear, currentCycle, studentSubscriptions, students, circles, selectedTrackId, knownCustomCycles]);

  const getStudentSubscriptions = (studentId: string, cycleFilter = selectedCycleFilter) =>
    deduplicateSubscriptionsByCycle(
      (studentSubscriptions || []).filter(subscription => subscription.studentId === studentId),
      currentCycle,
      cycleFilter,
      activeHijriYear,
      knownCustomCycles
    );

  const prevTrackIdRef = React.useRef<string | null | undefined>(selectedTrackId);

  React.useEffect(() => {
    if (isMishkatActive) {
      if (selectedCycleFilter !== mishkatCycleLabel) {
        setSelectedCycleFilter(mishkatCycleLabel);
      }
      prevTrackIdRef.current = selectedTrackId;
      return;
    }
    if (prevTrackIdRef.current !== selectedTrackId) {
      prevTrackIdRef.current = selectedTrackId;
      if (isSaqaaActive && knownCustomCycles.length > 0) {
        setSelectedCycleFilter(knownCustomCycles[0]);
        return;
      }
      if (!isSaqaaActive && isExplicitCustomCycleSpan(selectedCycleFilter)) {
        setSelectedCycleFilter(defaultActiveCycle);
        return;
      }
    }
    if (isSaqaaActive && knownCustomCycles.length > 0 && selectedCycleFilter === defaultActiveCycle && !knownCustomCycles.includes(defaultActiveCycle)) {
      setSelectedCycleFilter(knownCustomCycles[0]);
    } else if (selectedCycleFilter !== 'all' && !availableCycles.includes(selectedCycleFilter)) {
      setSelectedCycleFilter(defaultActiveCycle);
    }
  }, [selectedTrackId, isMishkatActive, mishkatCycleLabel, isSaqaaActive, knownCustomCycles, selectedCycleFilter, availableCycles, defaultActiveCycle]);

  // قفل أمني: حصر قسم الاشتراكات والمالية على الإدارة العليا أو من يملك صلاحية إدارة المالية
  const canAccessFinances = isLeader || !!currentUser?.permissions?.canManageFinances;
  if (!canAccessFinances) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center" dir="rtl">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center text-3xl shadow-xs mb-4">
          <ShieldAlert className="w-8 h-8 text-rose-600" />
        </div>
        <h2 className="text-xl font-bold font-quran text-stone-900 mb-2">
          قسم الاشتراكات والمالية خاص بالإدارة العليا
        </h2>
        <p className="text-xs sm:text-sm text-stone-500 max-w-md mb-6 leading-relaxed">
          عذراً، هذا القسم يشتمل على الرسوم والاشتراكات وسندات التحصيل والمبالغ المالية، وتقتصر صلاحية الاطلاع عليه وإدارته على الإدارة العليا أو المفوّضين بصلاحية المالية فقط.
        </p>
        <p className="text-xs text-stone-500">سجّلي الخروج ثم ادخلي باستخدام حساب إداري مخوّل للوصول إلى هذا القسم.</p>
      </div>
    );
  }

  // رسم الاشتراك المعتمد للمسار النشط أو العام (مع التسعير التلقائي الحي بحسب اليوم الهجري)
  const resolvedActiveTrackFee = useMemo(() => {
    if (isMishkatActive) {
      return resolveMishkatCycleFee(todayHijriDay, mishkatCycleCfg, defaultFee);
    }
    return activeTrack ? resolveTrackSubscriptionFee(activeTrack, todayHijriDay, defaultFee) : null;
  }, [isMishkatActive, mishkatCycleCfg, activeTrack, todayHijriDay, defaultFee]);
  const effectiveFee = resolvedActiveTrackFee?.amount ?? defaultFee;

  // الطالبات الخاضعات للعرض المالي (معزولة بالمسار عند تحديده، أو كافة الطالبات)
  const scopedStudents = useMemo(() => {
    const list = students || [];
    const activeId = normalizeActiveTrackId(selectedTrackId);
    if (activeId) {
      return list.filter(s => studentBelongsToTrack(s, circles, activeId));
    }
    return list;
  }, [students, circles, selectedTrackId]);

  const mishkatArchivedBatchIds = useMemo(() => {
    return new Set(
      (settings?.mishkatBatches || [])
        .filter(b => b.status === 'archived')
        .map(b => b.id)
    );
  }, [settings?.mishkatBatches]);

  const mishkatArchivedBatchStudentIds = useMemo(() => {
    const ids = new Set<string>();
    (settings?.mishkatBatches || [])
      .filter(b => b.status === 'archived')
      .forEach(b => (b.studentIds || []).forEach(id => ids.add(id)));
    return ids;
  }, [settings?.mishkatBatches]);

  const selectedCycleArchiveScope = useMemo(
    () => buildScopeFromCycleFilter(selectedCycleFilter, tracks, activeHijriYear),
    [selectedCycleFilter, tracks, activeHijriYear]
  );

  // التحقق في مسار مشكاة الغيم من أن الطالبة تنتمي إلى حلقة نشطة للدورة الحالية أم لدفعة/حلقة تاريخية مغلقة
  const isHistoricalClosedMishkatStudent = (s: any): boolean => {
    if (!isMishkatActive) return false;
    if (s.batchId && mishkatArchivedBatchIds.has(s.batchId)) return true;

    const circle = circles.find(c => c.id === s.circleId);
    if (!circle || circle.isArchived) {
      return true;
    }
    if (circle.batchId && mishkatArchivedBatchIds.has(circle.batchId)) {
      return true;
    }
    if (s.archivedReason?.includes('أرشفة حلقة')) {
      return true;
    }

    const isArchivedSt = isStudentEffectivelyArchived(s, circles, tracks);
    if (!isArchivedSt) return false;
    if (mishkatArchivedBatchStudentIds.has(s.id)) return true;

    const hasCurrentCycleSub = (studentSubscriptions || []).some(
      sub => sub.studentId === s.id && (sub.cycleMonth || '').trim() === mishkatCycleLabel
    );
    if (hasCurrentCycleSub) return false;

    if (s.archivedAt) {
      const archivedMs = Date.parse(s.archivedAt);
      const restoredMs = s.restoredAt ? Date.parse(s.restoredAt) : 0;
      if (Number.isFinite(archivedMs) && archivedMs > restoredMs) {
        return Date.now() - archivedMs > 35 * 86400000;
      }
    }

    const collections = {
      circles,
      tracks,
      monthlyPlans,
      studentPlans,
      studentSubscriptions: studentSubscriptions || [],
      attendanceRecords,
      dailyRecords,
      studentAtqiniSubmissions,
      studentChallengeSubmissions,
      studentExamResults,
      monthlyExams,
      challenges
    };
    if (selectedCycleArchiveScope && isArchivedStudentInMonthOrCycle(s, selectedCycleArchiveScope, collections)) {
      return false;
    }
    return true;
  };

  // الطالبات النشطات فقط (في مشكاة الغيم: إبقاء طالبات الحلقات النشطة للدورة الحالية فقط ومنسحبات نفس الدورة النشطة مع استبعاد الحلقات والدفعات المغلقة تماماً)
  const activeScopedStudents = useMemo(() => {
    if (isMishkatActive) {
      const currentCohort = scopedStudents.filter(s => !isHistoricalClosedMishkatStudent(s));
      return deduplicateStudentsByName(currentCohort);
    }
    const activeOnly = scopedStudents.filter(s => !isStudentEffectivelyArchived(s, circles, tracks));
    return deduplicateStudentsByName(activeOnly);
  }, [
    scopedStudents,
    circles,
    tracks,
    isMishkatActive,
    mishkatArchivedBatchIds,
    mishkatArchivedBatchStudentIds,
    mishkatCycleLabel,
    selectedCycleArchiveScope,
    studentSubscriptions,
    monthlyPlans,
    studentPlans,
    attendanceRecords,
    dailyRecords,
    studentAtqiniSubmissions,
    studentChallengeSubmissions,
    studentExamResults,
    monthlyExams,
    challenges
  ]);

  // الطالبات المؤرشفات أو المنتميات لحلقات مؤرشفة ضمن الشهر الهجري / الدورة المحددة فقط
  const archivedScopedStudents = useMemo(() => {
    const archivedOnly = scopedStudents.filter(s => isStudentEffectivelyArchived(s, circles, tracks));
    if (isMishkatActive) {
      return deduplicateStudentsByName(archivedOnly.filter(s => !isHistoricalClosedMishkatStudent(s)));
    }
    if (!selectedCycleArchiveScope) {
      return archivedOnly;
    }
    const collections = {
      circles,
      tracks,
      monthlyPlans,
      studentPlans,
      studentSubscriptions: studentSubscriptions || [],
      attendanceRecords,
      dailyRecords,
      studentAtqiniSubmissions,
      studentChallengeSubmissions,
      studentExamResults,
      monthlyExams,
      challenges
    };
    return deduplicateStudentsByName(
      archivedOnly.filter(s => isArchivedStudentInMonthOrCycle(s, selectedCycleArchiveScope, collections))
    );
  }, [
    scopedStudents,
    circles,
    tracks,
    isMishkatActive,
    mishkatArchivedBatchIds,
    mishkatArchivedBatchStudentIds,
    mishkatCycleLabel,
    selectedCycleArchiveScope,
    monthlyPlans,
    studentPlans,
    studentSubscriptions,
    attendanceRecords,
    dailyRecords,
    studentAtqiniSubmissions,
    studentChallengeSubmissions,
    studentExamResults,
    monthlyExams,
    challenges
  ]);

  // القائمة المعروضة في الجدول بحسب التبويب المحدد
  const allStudents = useMemo(() => {
    return subscriptionTab === 'archived' ? archivedScopedStudents : activeScopedStudents;
  }, [subscriptionTab, activeScopedStudents, archivedScopedStudents]);

  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return allStudents;
    return allStudents.filter(s => 
      s.name.includes(searchQuery) || (s.code && s.code.includes(searchQuery))
    );
  }, [allStudents, searchQuery]);

  const resolveStudentDefaultFee = (st: { id: string; trackId?: string; circleId?: string; joinDate?: string; createdAt?: string }) => {
    const circle = circles.find(c => c.id === st.circleId);
    const stTrack = tracks.find(t => t.id === (st.trackId || circle?.trackId));
    if (isMishkatActive || isMishkatTrack(stTrack)) {
      return resolveMishkatCycleFee(st.joinDate || st.createdAt, mishkatCycleCfg, defaultFee).amount;
    }
    return resolveTrackSubscriptionFee(stTrack, todayHijriDay, effectiveFee).amount;
  };

  // الإحصاءات المالية المباشرة للطالبات النشطات دائماً في العدادات الأساسية (أو للتبويب المعروض)
  const activeStats = useMemo(
    () =>
      calculateSubscriptionStats(activeScopedStudents, studentSubscriptions || [], currentCycle, selectedCycleFilter, effectiveFee, {
        getStudentDefaultFee: resolveStudentDefaultFee,
        knownCustomCycles,
        fallbackHijriYear: activeHijriYear
      }),
    [activeScopedStudents, studentSubscriptions, effectiveFee, selectedCycleFilter, currentCycle, tracks, circles, todayHijriDay, knownCustomCycles, activeHijriYear, isMishkatActive, mishkatCycleCfg, defaultFee]
  );

  const displayedTabStats = useMemo(
    () =>
      calculateSubscriptionStats(allStudents, studentSubscriptions || [], currentCycle, selectedCycleFilter, effectiveFee, {
        getStudentDefaultFee: resolveStudentDefaultFee,
        knownCustomCycles,
        fallbackHijriYear: activeHijriYear
      }),
    [allStudents, studentSubscriptions, effectiveFee, selectedCycleFilter, currentCycle, tracks, circles, todayHijriDay, knownCustomCycles, activeHijriYear, isMishkatActive, mishkatCycleCfg, defaultFee]
  );

  // العدادات العلوية تعرض إحصاءات الاشتراكات النشطة افتراضياً (وعند فتح تبويب المؤرشفة تعرض إحصاءات المؤرشفة)
  const stats = subscriptionTab === 'archived' ? displayedTabStats : activeStats;

  // سجلات الحسابات المالية المستقلة لكل مسار نشط (تقتصر على الطالبات النشطات فقط دون المؤرشفات)
  const trackLedgers = useMemo(() => {
    const visibleLedgerTracks = activeTrack ? [activeTrack] : tracks.filter(t => !t.isArchived);
    return visibleLedgerTracks.map(t => {
      const rawTrackStudents = (students || []).filter(s => {
        if (
          isMishkatTrack(t)
            ? isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches)
            : isStudentEffectivelyArchived(s, circles, tracks)
        ) {
          return false;
        }
        return resolveStudentTrackId(s, circles) === t.id;
      });
      const trackStudents = deduplicateStudentsByName(rawTrackStudents);
      const feeInfo = resolveTrackSubscriptionFee(t, todayHijriDay, defaultFee);
      const fee = feeInfo.amount;
      const trackStats = calculateSubscriptionStats(
        trackStudents,
        studentSubscriptions || [],
        currentCycle,
        selectedCycleFilter,
        fee,
        { knownCustomCycles, fallbackHijriYear: activeHijriYear }
      );
      return {
        track: t,
        studentsCount: trackStudents.length,
        fee,
        feeInfo,
        stats: trackStats
      };
    });
  }, [tracks, activeTrack, settings?.mishkatBatches, students, circles, studentSubscriptions, currentCycle, selectedCycleFilter, defaultFee, todayHijriDay, knownCustomCycles, activeHijriYear]);

  const normalizeSelectedOrCustomCycle = (raw: string | undefined | null): string => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return currentCycle;
    if (knownCustomCycles.includes(trimmed) || isExplicitCustomCycleSpan(trimmed)) return trimmed;
    return normalizeHijriCycleLabel(trimmed, activeHijriYear) || currentCycle;
  };

  const handleOpenPayment = (studentId: string) => {
    const student = students.find(s => s.id === studentId);
    const assignedTrackId = resolveStudentTrackId(student, circles) || activeTrack?.id || tracks[0]?.id || 't-1';
    const targetTrack = tracks.find(t => t.id === assignedTrackId);
    const studentFee = isMishkatActive
      ? resolveMishkatCycleFee(student?.joinDate || student?.createdAt, mishkatCycleCfg, defaultFee).amount
      : resolveTrackSubscriptionFee(targetTrack, todayHijriDay, effectiveFee).amount;

    // جلب سجل الاشتراك المعروض حالياً للطالبة لضمان التطابق الكامل مع الجدول
    const existing = getStudentSubscriptions(studentId, selectedCycleFilter)[0];
    const writeCycle =
      selectedCycleFilter === 'all'
        ? (existing?.cycleMonth ? normalizeSelectedOrCustomCycle(existing.cycleMonth) : currentCycle)
        : normalizeSelectedOrCustomCycle(selectedCycleFilter);

    if (existing) {
      const isCancelled = existing.status === 'cancelled_before_start';
      const isWithdrawnUnpaid = existing.status === 'withdrawn_unpaid';
      const req = isCancelled ? 0 : (existing.requiredAmount ?? studentFee);
      const paid = isCancelled ? 0 : (existing.paidAmount ?? 0);
      const resolvedStatus: PaymentStatus = isCancelled
        ? 'cancelled_before_start'
        : existing.status === 'exempt' || existing.paymentMethod === 'exempt'
        ? 'exempt'
        : isWithdrawnUnpaid
        ? 'withdrawn_unpaid'
        : existing.status === 'overdue'
        ? 'overdue'
        : existing.status === 'paid' || (paid >= req && req > 0)
        ? 'paid'
        : existing.status === 'partial' || (paid > 0 && paid < req)
        ? 'partial'
        : 'pending';

      setSelectedSub({
        ...existing,
        studentId,
        trackId: existing.trackId || assignedTrackId,
        cycleMonth: normalizeSelectedOrCustomCycle(existing.cycleMonth || writeCycle),
        requiredAmount: req,
        paidAmount: resolvedStatus === 'exempt' || resolvedStatus === 'cancelled_before_start' ? 0 : paid,
        status: resolvedStatus,
        paymentMethod: resolvedStatus === 'exempt' ? 'exempt' : (existing.paymentMethod || 'bank_transfer'),
        receiptNumber: existing.receiptNumber || '',
        notes: existing.notes || ''
      });
    } else {
      setSelectedSub({
        studentId,
        trackId: assignedTrackId,
        cycleMonth: writeCycle,
        requiredAmount: studentFee,
        paidAmount: 0,
        status: 'pending',
        paymentMethod: 'bank_transfer',
        receiptNumber: '',
        notes: ''
      });
    }
    setShowPaymentModal(true);
  };

  const handleSavePayment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedSub || !selectedSub.studentId) return;
    const normalizedSubCycle = normalizeSelectedOrCustomCycle(
      selectedSub.cycleMonth || (selectedCycleFilter === 'all' ? currentCycle : selectedCycleFilter)
    );
    await saveStudentSubscription({
      ...selectedSub,
      cycleMonth: normalizedSubCycle
    });
    setShowPaymentModal(false);
    setSelectedSub(null);
  };

  const handleQuickInlineSubscriptionSave = async (
    studentId: string,
    updates: {
      status?: PaymentStatus;
      requiredAmount?: number;
      paidAmount?: number;
    }
  ) => {
    const student = students.find(s => s.id === studentId);
    const assignedTrackId = resolveStudentTrackId(student, circles) || activeTrack?.id || tracks[0]?.id || 't-1';
    const targetTrack = tracks.find(t => t.id === assignedTrackId);
    const studentFee = isMishkatActive || isMishkatTrack(targetTrack)
      ? resolveMishkatCycleFee(student?.joinDate || student?.createdAt, mishkatCycleCfg, defaultFee).amount
      : resolveTrackSubscriptionFee(targetTrack, todayHijriDay, effectiveFee).amount;
    const existing = getStudentSubscriptions(studentId, selectedCycleFilter)[0];
    const writeCycle =
      selectedCycleFilter === 'all'
        ? (existing?.cycleMonth ? normalizeSelectedOrCustomCycle(existing.cycleMonth) : currentCycle)
        : normalizeSelectedOrCustomCycle(selectedCycleFilter);

    const nextStatus = updates.status ?? existing?.status ?? 'pending';
    let nextRequired = updates.requiredAmount ?? (existing?.requiredAmount && existing.requiredAmount > 0 ? existing.requiredAmount : studentFee);
    let nextPaid = updates.paidAmount ?? existing?.paidAmount ?? 0;

    if (nextStatus === 'cancelled_before_start') {
      nextRequired = 0;
      nextPaid = 0;
    } else if (nextStatus === 'exempt') {
      nextRequired = 0;
      nextPaid = 0;
    } else if (nextStatus === 'paid' && updates.status === 'paid' && updates.paidAmount === undefined) {
      nextPaid = nextRequired;
    } else if ((nextStatus === 'pending' || nextStatus === 'withdrawn_unpaid') && updates.status && updates.paidAmount === undefined) {
      nextPaid = 0;
    }

    setEditingStatusStudentId(null);
    setEditingAmountRow(null);

    await saveStudentSubscription({
      ...(existing || {}),
      studentId,
      trackId: existing?.trackId || assignedTrackId,
      cycleMonth: normalizeSelectedOrCustomCycle(existing?.cycleMonth || writeCycle),
      requiredAmount: nextRequired,
      paidAmount: nextPaid,
      status: nextStatus,
      paymentMethod:
        nextStatus === 'exempt'
          ? 'exempt'
          : existing?.paymentMethod === 'exempt'
          ? 'bank_transfer'
          : (existing?.paymentMethod || 'bank_transfer')
    });
  };

  // توليد مستحقات الدورة الحالية للطالبات غير المرصودات فقط مع الحفاظ على أي مستحقات مسجلة مسبقاً دون تغيير
  const handleGenerateMissingCycleDues = async () => {
    setIsSavingFeeSettings(true);
    try {
      const targetCycle = isMishkatActive
        ? formatMishkatCycleLabel(editingMishkatCfg)
        : normalizeSelectedOrCustomCycle(
            editingCycle || (selectedCycleFilter === 'all' ? currentCycle : selectedCycleFilter)
          );
      for (const st of activeScopedStudents) {
        const existing = getStudentSubscriptions(st.id, targetCycle)[0];
        if (existing) continue;
        const circle = circles.find(c => c.id === st.circleId);
        const stTrack = tracks.find(t => t.id === (st.trackId || circle?.trackId));
        const feeInfo = isMishkatActive
          ? resolveMishkatCycleFee(st.joinDate || st.createdAt, editingMishkatCfg, defaultFee)
          : resolveTrackSubscriptionFee(stTrack, todayHijriDay, Number(editingDefaultFee) || defaultFee);
        await saveStudentSubscription({
          studentId: st.id,
          trackId: stTrack?.id || st.trackId || 'general',
          cycleMonth: targetCycle,
          requiredAmount: feeInfo.amount,
          paidAmount: 0,
          status: 'pending',
          notes: feeInfo.isAutoPricingActive ? `تسعير تلقائي (${feeInfo.label})` : ''
        });
      }
      setSelectedCycleFilter(targetCycle);
      setShowFeeSettingsModal(false);
    } catch (err) {
      console.error('Error generating cycle dues:', err);
    } finally {
      setIsSavingFeeSettings(false);
    }
  };

  // حفظ وتحديث الرسوم العامة ودورة التحصيل (أو إعدادات دورة مشكاة الغيم والتسعير المبكر/العام)
  const handleSaveFeeSettings = async () => {
    setIsSavingFeeSettings(true);
    try {
      if (isMishkatActive) {
        const nextCfg: MishkatCycleConfig = {
          ...editingMishkatCfg,
          cycleLabel: (editingMishkatCfg.cycleLabel || '').trim() || formatMishkatCycleLabel(editingMishkatCfg)
        };
        const nextLabel = formatMishkatCycleLabel(nextCfg);
        await updateSettings({
          mishkatCycleConfig: nextCfg,
          currency: editingCurrency,
          defaultSubscriptionFee: Number(nextCfg.generalPrice) || 50
        });
        setSelectedCycleFilter(nextLabel);

        if (applyToExisting && activeScopedStudents.length > 0) {
          for (const st of activeScopedStudents) {
            const existing = getStudentSubscriptions(st.id, nextLabel)[0];
            const feeInfo = resolveMishkatCycleFee(st.joinDate || st.createdAt, nextCfg, nextCfg.generalPrice);
            if (existing) {
              const hasRecordedDues =
                existing.status === 'exempt' ||
                existing.status === 'paid' ||
                existing.status === 'partial' ||
                existing.status === 'overdue' ||
                (existing.paidAmount ?? 0) > 0 ||
                Boolean(existing.receiptNumber?.trim());
              if (!hasRecordedDues) {
                await saveStudentSubscription({
                  ...existing,
                  requiredAmount: feeInfo.amount,
                  status: 'pending',
                  notes: `${feeInfo.label} (${feeInfo.amount} ${editingCurrency})`
                });
              }
            } else {
              await saveStudentSubscription({
                studentId: st.id,
                trackId: activeTrack?.id || st.trackId || 't-1',
                cycleMonth: nextLabel,
                requiredAmount: feeInfo.amount,
                paidAmount: 0,
                status: 'pending',
                notes: `${feeInfo.label} (${feeInfo.amount} ${editingCurrency})`
              });
            }
          }
        }

        setShowFeeSettingsModal(false);
        return;
      }

      const normalizedCycle = normalizeSelectedOrCustomCycle(editingCycle) || defaultActiveCycle;
      await updateSettings({
        defaultSubscriptionFee: Number(editingDefaultFee) || 150,
        currentHijriMonth: normalizedCycle,
        currency: editingCurrency
      });
      setSelectedCycleFilter(normalizedCycle);

      // إذا طلبت الإدارة تطبيق الرسم الجديد على الطالبات النشطات فقط (حفاظاً على السجلات التاريخية والمستحقات المسجلة مسبقاً)
      if (applyToExisting && activeScopedStudents.length > 0) {
        for (const st of activeScopedStudents) {
          const existing = getStudentSubscriptions(st.id, normalizedCycle)[0];
          const circle = circles.find(c => c.id === st.circleId);
          const stTrack = tracks.find(t => t.id === (st.trackId || circle?.trackId));
          const fallbackNewFee = Number(editingDefaultFee) || 150;
          const resolvedFeeInfo = resolveTrackSubscriptionFee(stTrack, todayHijriDay, fallbackNewFee);
          const newFee = stTrack?.subscriptionFee?.autoPricing?.enabled ? resolvedFeeInfo.amount : fallbackNewFee;

          if (existing) {
            const hasRecordedDues =
              existing.status === 'exempt' ||
              existing.status === 'paid' ||
              existing.status === 'partial' ||
              existing.status === 'overdue' ||
              (existing.paidAmount ?? 0) > 0 ||
              Boolean(existing.receiptNumber?.trim());
            if (!hasRecordedDues) {
              await saveStudentSubscription({
                ...existing,
                requiredAmount: newFee,
                status: 'pending'
              });
            }
          } else {
            await saveStudentSubscription({
              studentId: st.id,
              trackId: stTrack?.id || st.trackId || 'general',
              cycleMonth: normalizedCycle,
              requiredAmount: newFee,
              paidAmount: 0,
              status: 'pending',
              notes: resolvedFeeInfo.isAutoPricingActive ? `تسعير تلقائي (${resolvedFeeInfo.label})` : ''
            });
          }
        }
      }

      setShowFeeSettingsModal(false);
    } catch (err) {
      console.error('Error saving fee settings:', err);
    } finally {
      setIsSavingFeeSettings(false);
    }
  };

  return (
    <div className="space-y-6 text-right pb-12" dir="rtl">
      {/* رأس الصفحة مع شارة المسار أو الملخص المجمّع */}
      <div className="bg-white dark:bg-stone-900 p-6 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {activeTrack ? (
              <RenderEntityIcon icon={activeTrack.icon} className="text-2xl" sproutClassName="w-6 h-6 text-theme-primary" />
            ) : (
              <CreditCard className="w-6 h-6 text-theme-primary shrink-0" />
            )}
            <h1 className="text-xl font-bold text-stone-800 dark:text-stone-100 font-quran">
              {isMishkatActive
                ? 'الاشتراكات — مشكاة الغيم (الشهر الحالي فقط)'
                : activeTrack
                ? `سجل اشتراكات ${activeTrack.name}`
                : 'الاشتراكات والمالية العامة (كافة المسارات)'}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {isMishkatActive
                ? `إدارة اشتراكات الدورة الحالية (${mishkatCycleLabel}) مع تثبيت قوام الدفعة واحتساب التسجيل المبكر والعام تلقائياً`
                : activeTrack 
                ? <>إدارة وتحصيل اشتراكات الطالبات المسجلات حصراً في {activeTrack.name} (الرسم المقرر: <span className={privacyBlur}>{effectiveFee} {currency}</span>)</>
                : 'سجل تحصيل ومتابعة رسوم واشتراكات طالبات المقرأة مباشرة مع إصدار وتوثيق سندات السداد لكافة المسارات'
              }
            </p>
            {resolvedActiveTrackFee?.isAutoPricingActive && !isMishkatActive && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[11px] font-bold">
                {resolvedActiveTrackFee.statusBadge}
              </span>
            )}
            {isMishkatActive && (
              <>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[11px] font-bold border ${
                    resolvedActiveTrackFee?.tier === 'early'
                      ? 'bg-theme-primary text-white border-theme-primary'
                      : 'bg-[#FAF6F2] text-stone-700 border-[#E2D5CC]'
                  }`}
                >
                  التسجيل المبكر: <span className={privacyBlur}>{mishkatCycleCfg.earlyPrice} {currency}</span> ({toArabicDigits(mishkatCycleCfg.earlyStartDay)} {CANONICAL_HIJRI_MONTHS[(mishkatCycleCfg.earlyStartMonth || 7) - 1]} – {toArabicDigits(mishkatCycleCfg.earlyEndDay)} {CANONICAL_HIJRI_MONTHS[(mishkatCycleCfg.earlyEndMonth || 7) - 1]})
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[11px] font-bold border ${
                    resolvedActiveTrackFee?.tier === 'general'
                      ? 'bg-theme-primary text-white border-theme-primary'
                      : 'bg-[#FAF6F2] text-stone-700 border-[#E2D5CC]'
                  }`}
                >
                  التسجيل العام: <span className={privacyBlur}>{mishkatCycleCfg.generalPrice} {currency}</span> ({toArabicDigits(mishkatCycleCfg.generalStartDay)} {CANONICAL_HIJRI_MONTHS[(mishkatCycleCfg.generalStartMonth || 7) - 1]} – {toArabicDigits(mishkatCycleCfg.generalEndDay)} {CANONICAL_HIJRI_MONTHS[(mishkatCycleCfg.generalEndMonth || 8) - 1]})
                </span>
              </>
            )}
            {isSaqaaActive && activeTrack?.subscriptionFee?.autoPricing?.enabled && (
              <>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[11px] font-bold border ${
                    resolvedActiveTrackFee?.tier === 'early'
                      ? 'bg-theme-primary text-white border-theme-primary'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  التسجيل المبكر: <span className={privacyBlur}>{activeTrack.subscriptionFee.autoPricing.earlyRegistration.price} {currency}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[11px] font-bold border ${
                    resolvedActiveTrackFee?.tier === 'general'
                      ? 'bg-theme-primary text-white border-theme-primary'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  التسجيل العام: <span className={privacyBlur}>{activeTrack.subscriptionFee.autoPricing.generalRegistration.price} {currency}</span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* القسم الأيمن في الترويسة: أزرار الإجراءات الأيقونية جنباً إلى جنب وفلتر دورة التحصيل */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 flex-nowrap shrink-0">
            {activeTrack && !isMishkatActive && (
              <button
                type="button"
                onClick={() => setSelectedTrackId(null)}
                className="w-9 h-9 p-2.5 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-xl transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="كافة المسارات"
                aria-label="كافة المسارات"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingDefaultFee(effectiveFee);
                setEditingCycle(currentCycle);
                setEditingCurrency(currency);
                setEditingMishkatCfg(mishkatCycleCfg);
                setShowFeeSettingsModal(true);
              }}
              className="w-9 h-9 p-2.5 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-xl transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 shrink-0"
              title={isMishkatActive ? 'تعديل تواريخ الدورة والتسعير المبكر والعام' : 'تعديل الرسوم والدورة'}
              aria-label={isMishkatActive ? 'تعديل تواريخ الدورة والتسعير المبكر والعام' : 'تعديل الرسوم والدورة'}
            >
              <Edit3 className="w-4 h-4 shrink-0" />
            </button>

            {isMishkatActive && onNavigateToBatches && (
              <button
                type="button"
                onClick={onNavigateToBatches}
                className="h-9 px-3 bg-[#FAF6F2] hover:bg-[#F2ECE6] text-theme-primary border border-[#E2D5CC] rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="استعراض الأرشيف المالي والشهور المغلقة في الدفعات"
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span>الدفعات السابقة</span>
              </button>
            )}
          </div>

          {isMishkatActive ? (
            <div className="bg-[#FAF7F5] dark:bg-stone-800 px-3.5 py-2 rounded-2xl border border-[#E2D5CC] dark:border-stone-700 flex items-center gap-2 shadow-2xs">
              <Calendar className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
              <span className="text-xs text-stone-500 dark:text-stone-400 font-bold whitespace-nowrap">
                الدورة النشطة:
              </span>
              <span className="text-xs font-bold text-[#8E5364] dark:text-[#E8BDC8] whitespace-nowrap">
                {mishkatCycleLabel}
              </span>
            </div>
          ) : (
            <div className="bg-[#FAF7F5] dark:bg-stone-800 px-3.5 py-2 rounded-2xl border border-[#E2D5CC] dark:border-stone-700 flex items-center gap-2 shadow-2xs">
              <Calendar className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
              <span className="text-xs text-stone-500 dark:text-stone-400 font-bold whitespace-nowrap">
                دورة التحصيل:
              </span>
              <select
                value={selectedCycleFilter}
                onChange={e => setSelectedCycleFilter(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#8E5364] dark:text-[#E8BDC8] outline-hidden cursor-pointer pr-1"
                title="فلترة كشف التحصيل بحسب دورة الشهر"
              >
                <option value="all" className="bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100">
                  جميع الأشهر والدورات
                </option>
                {availableCycles.map(c => (
                  <option key={c} value={c} className="bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100">
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* شريط التبديل بين كشف الاشتراكات ووحدة الإدارة المالية والميزانية */}
      <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
        <button
          type="button"
          onClick={() => setModuleTab('subscriptions')}
          className={`h-9 px-4 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            moduleTab === 'subscriptions'
              ? 'bg-[#8E5364] text-white shadow-xs'
              : 'text-stone-600 dark:text-stone-300 hover:bg-[#FAF7F5] hover:text-[#8E5364]'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span>كشف اشتراكات الطالبات</span>
        </button>
        <button
          type="button"
          onClick={() => setModuleTab('budget')}
          className={`h-9 px-4 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            moduleTab === 'budget'
              ? 'bg-[#8E5364] text-white shadow-xs'
              : 'text-stone-600 dark:text-stone-300 hover:bg-[#FAF7F5] hover:text-[#8E5364]'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span>الإدارة المالية والميزانية</span>
        </button>
      </div>

      {moduleTab === 'budget' ? (
        <FinanceBudgetSection
          activeTrack={activeTrack}
          tracks={tracks}
          circles={circles}
          students={students}
          studentSubscriptions={studentSubscriptions || []}
          settings={settings}
          defaultFee={defaultFee}
          currency={currency}
          activeHijriYear={activeHijriYear}
          activeHijriMonthIndex={activeHijriMonthIndex}
          todayHijriDay={todayHijriDay}
          currentCycle={currentCycle}
          selectedCycleFilter={selectedCycleFilter}
          knownCustomCycles={knownCustomCycles}
          isPrivacyMode={isPrivacyMode}
          onSelectTrack={setSelectedTrackId}
          onUpdateSettings={updateSettings}
        />
      ) : (
        <>
      {/* بطاقات المؤشرات المالية العلوية (تتحدث لحظياً عند حفظ أي تعديل) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* بطاقة 1: إجمالي الطالبات */}
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <Users className="w-3.5 h-3.5 text-[#8E5364]" />
            {activeTrack ? `طالبات ${activeTrack.name}` : 'إجمالي الطالبات'}
          </span>
          <p className={`text-xl font-bold text-stone-800 dark:text-stone-100 mt-1 inline-block ${privacyBlur}`}>
            {allStudents.length} <span className="text-xs font-normal text-stone-500">طالبة</span>
          </p>
        </div>

        {/* بطاقة 2: المبلغ المتوقع */}
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <DollarSign className="w-3.5 h-3.5 text-amber-600" />
            {activeTrack ? 'المبلغ المتوقع للمسار' : 'إجمالي المبلغ المتوقع'}
          </span>
          <p className={`text-xl font-bold text-stone-800 dark:text-stone-100 mt-1 inline-block ${privacyBlur}`}>
            {stats.totalExpected} <span className="text-xs font-normal text-stone-500">{currency}</span>
          </p>
        </div>

        {/* بطاقة 3: إجمالي المحصل */}
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>إجمالي المحصل</span>
          </span>
          <p className={`text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 inline-block ${privacyBlur}`}>
            {stats.totalCollected} <span className="text-xs font-normal text-stone-500">{currency}</span>
          </p>
        </div>

        {/* بطاقة 4: المبالغ المتبقية */}
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>المبالغ المتبقية</span>
          </span>
          <p className={`text-xl font-bold text-rose-700 dark:text-rose-400 mt-1 inline-block ${privacyBlur}`}>
            {stats.totalRemaining} <span className="text-xs font-normal text-stone-500">{currency}</span>
          </p>
        </div>

        {/* بطاقة 5: عدد المعفيات / المنح الدراسية */}
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs col-span-2 sm:col-span-1">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <Check className="w-3.5 h-3.5 text-purple-600" />
            <span>عدد المعفيات</span>
          </span>
          <p className={`text-xl font-bold text-purple-700 dark:text-purple-400 mt-1 inline-block ${privacyBlur}`}>
            {stats.exemptCount} <span className="text-xs font-normal text-stone-500">طالبة</span>
          </p>
        </div>
      </div>

      {/* التقرير الإداري التنفيذي: تفصيل السجلات المالية لكل مسار مستقل عند اختيار كافة المسارات */}
      {!activeTrack && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-stone-800 dark:text-stone-100 flex items-center gap-2">
              <span className="text-base">📊</span>
              <span>الملخص التنفيذي للمسارات (سجلات مالية مستقلة)</span>
            </h3>
            <span className="text-xs text-stone-500">
              إجمالي {trackLedgers.length} مسارات معتمدة
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {trackLedgers.map(({ track: t, studentsCount, fee, feeInfo, stats: tStats }) => {
              const collectionRate = tStats.totalExpected > 0
                ? Math.min(100, Math.round((tStats.totalCollected / tStats.totalExpected) * 100))
                : 0;

              return (
                <div
                  key={t.id}
                  className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs hover:shadow-sm transition flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#8E5364]/10 text-xl flex items-center justify-center border border-[#8E5364]/20 shrink-0">
                        <RenderEntityIcon icon={t.icon} className="text-xl" sproutClassName="w-5 h-5 text-[#96503E]" />
                      </div>
                      <div>
                        <h4 className="font-bold text-xs sm:text-sm text-stone-900 dark:text-stone-100">
                          {t.name}
                        </h4>
                        <span className="text-[11px] text-stone-500 block">
                          الرسم: <strong className={`text-stone-800 dark:text-stone-200 ${privacyBlur}`}>{fee} {currency}</strong> ({t.subscriptionFee?.period === 'term' ? 'فصلياً' : 'شهرياً'})
                        </span>
                        {feeInfo.isAutoPricingActive && (
                          <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-lg bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[10px] font-bold">
                            {feeInfo.statusBadge}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      <span className={privacyBlur}>{studentsCount} طالبة</span>
                    </span>
                  </div>

                  {/* شريط الإنجاز ونسبة التحصيل */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-stone-500 font-bold">نسبة التحصيل:</span>
                      <span className={`font-mono font-bold text-emerald-600 ${privacyBlur}`}>{collectionRate}%</span>
                    </div>
                    <div className="w-full bg-stone-100 dark:bg-stone-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-600 h-full rounded-full transition-all duration-300"
                        style={{ width: `${collectionRate}%` }}
                      />
                    </div>
                  </div>

                  {/* إحصائيات الأرقام */}
                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-stone-100 dark:border-stone-800 text-center text-[10px]">
                    <div className="p-1.5 bg-stone-50 dark:bg-stone-800/60 rounded-xl">
                      <span className="text-stone-400 block text-[9px]">المحصل</span>
                      <span className={`font-bold font-mono text-emerald-600 inline-block ${privacyBlur}`}>{tStats.totalCollected}</span>
                    </div>
                    <div className="p-1.5 bg-stone-50 dark:bg-stone-800/60 rounded-xl">
                      <span className="text-stone-400 block text-[9px]">المتوقع</span>
                      <span className={`font-bold font-mono text-stone-700 dark:text-stone-300 inline-block ${privacyBlur}`}>{tStats.totalExpected}</span>
                    </div>
                    <div className="p-1.5 bg-stone-50 dark:bg-stone-800/60 rounded-xl">
                      <span className="text-stone-400 block text-[9px]">المتبقي</span>
                      <span className={`font-bold font-mono text-rose-600 inline-block ${privacyBlur}`}>{tStats.totalRemaining}</span>
                    </div>
                  </div>

                  {/* زر التبديل إلى سجل هذا المسار المنعزل */}
                  <button
                    type="button"
                    onClick={() => setSelectedTrackId(t.id)}
                    className="w-full py-2 bg-[#8E5364]/10 hover:bg-[#8E5364] text-[#722F37] hover:text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer mt-1 active:scale-95"
                  >
                    <span>عزل وعرض سجل {t.name}</span>
                    <ArrowRight className="w-3.5 h-3.5 rotate-180" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* جدول كشف حسابات الطالبات */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 overflow-hidden shadow-xs space-y-3">
        <div className="p-5 border-b border-stone-100 dark:border-stone-800 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-stone-800 dark:text-stone-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#8E5364]" />
                <span>
                  {subscriptionTab === 'archived' ? 'سجل الاشتراكات المؤرشفة' : 'كشف سداد الطالبات النشطات'}{' '}
                  {activeTrack ? `(خاص بـ ${activeTrack.name})` : '(كافة المسارات)'} (<span className={privacyBlur}>{allStudents.length} طالبة</span>)
                </span>
              </h3>
              <span className="text-xs text-stone-500 mt-0.5 block">
                مدفوع بالكامل: <span className={privacyBlur}>{displayedTabStats.paidCount}</span> • مدفوع جزئياً: <span className={privacyBlur}>{displayedTabStats.partialCount ?? 0}</span> • غير مدفوع / متأخر: <span className={privacyBlur}>{(displayedTabStats.pendingCount || 0) - (displayedTabStats.partialCount || 0)}</span> • المعفيات: <span className={privacyBlur}>{displayedTabStats.exemptCount}</span>
              </span>
            </div>

            {/* شريط الأدوات الموحد: أيقونة البحث + تبويبات الاشتراكات النشطة والمؤرشفة في صف أفقي واحد */}
            <div className="flex items-center gap-2 flex-nowrap self-start sm:self-auto">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsSearchExpanded(prev => !prev)}
                  title="بحث باسم الطالبة أو الكود"
                  aria-label="بحث باسم الطالبة أو الكود"
                  className={`w-10 h-10 rounded-xl border transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 shrink-0 ${
                    isSearchExpanded || searchQuery
                      ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary'
                      : 'bg-white hover:bg-stone-50 text-theme-primary border-stone-200'
                  }`}
                >
                  <Search className="w-4 h-4 shrink-0" />
                </button>

                {(isSearchExpanded || searchQuery) && (
                  <div className="relative w-48 sm:w-56 animate-in fade-in duration-150">
                    <input
                      type="text"
                      autoFocus
                      placeholder="بحث باسم الطالبة أو الكود..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full h-10 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl pr-3 pl-8 text-xs text-stone-800 dark:text-stone-100 outline-hidden focus:ring-2 focus:ring-theme-primary focus:border-theme-primary"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setIsSearchExpanded(false);
                        }}
                        title="مسح البحث"
                        aria-label="مسح البحث"
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-theme-primary cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white border border-stone-200 shrink-0 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setSubscriptionTab('active')}
                  title="الاشتراكات النشطة"
                  aria-label="الاشتراكات النشطة"
                  className={`h-9 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                    subscriptionTab === 'active'
                      ? 'bg-theme-primary text-white shadow-2xs'
                      : 'bg-white text-stone-600 hover:bg-stone-50 hover:text-theme-primary'
                  }`}
                >
                  <CheckCircle2 className={`w-4 h-4 shrink-0 ${subscriptionTab === 'active' ? 'text-white' : 'text-theme-primary'}`} />
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                    subscriptionTab === 'active'
                      ? 'bg-white/20 text-white'
                      : 'bg-stone-100 text-stone-600'
                  }`}>
                    <span className={privacyBlur}>{activeScopedStudents.length}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubscriptionTab('archived')}
                  title="الاشتراكات المؤرشفة"
                  aria-label="الاشتراكات المؤرشفة"
                  className={`h-9 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                    subscriptionTab === 'archived'
                      ? 'bg-theme-primary text-white shadow-2xs'
                      : 'bg-white text-stone-600 hover:bg-stone-50 hover:text-theme-primary'
                  }`}
                >
                  <Archive className={`w-4 h-4 shrink-0 ${subscriptionTab === 'archived' ? 'text-white' : 'text-theme-primary'}`} />
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                    subscriptionTab === 'archived'
                      ? 'bg-white/20 text-white'
                      : 'bg-stone-100 text-stone-600'
                  }`}>
                    <span className={privacyBlur}>{archivedScopedStudents.length}</span>
                  </span>
                </button>
              </div>
            </div>
          </div>

          {subscriptionTab === 'archived' && (
            <div className="pt-1">
              <span className="text-[11px] text-theme-primary bg-stone-50 border border-stone-200 px-3 py-1 rounded-xl font-medium inline-block">
                سجل مالي محفوظ للطالبات المؤرشفات ضمن الدورة المحددة ({selectedCycleFilter === 'all' ? 'جميع الدورات' : selectedCycleFilter}) دون تداخل مع أشهر الأرشيف السابقة
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#FAF7F5] dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold">
              <tr>
                <th className="p-3.5">#</th>
                <th className="p-3.5">الطالبة</th>
                {!activeTrack && <th className="p-3.5">المسار القرآني</th>}
                <th className="p-3.5">الحلقة</th>
                <th className="p-3.5">المطلوب</th>
                <th className="p-3.5">المسدد</th>
                <th className="p-3.5">المتبقي</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5 text-center">إجراءات الاشتراك</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-200">
              {filteredStudents.map((st, idx) => {
                const circle = circles.find(c => c.id === st.circleId);
                const resolvedStTrackId = resolveStudentTrackId(st, circles);
                const studentTrack = (resolvedStTrackId ? tracks.find(t => t.id === resolvedStTrackId) : undefined) || activeTrack || tracks[0];
                const mishkatFeeInfo = isMishkatActive
                  ? resolveMishkatCycleFee(st.joinDate || st.createdAt, mishkatCycleCfg, defaultFee)
                  : null;
                const studentTrackFee = mishkatFeeInfo
                  ? mishkatFeeInfo.amount
                  : resolveTrackSubscriptionFee(studentTrack, todayHijriDay, effectiveFee).amount;
                const sub = getStudentSubscriptions(st.id)[0];

                const isCancelled = sub?.status === 'cancelled_before_start';
                const isWithdrawnUnpaid = sub?.status === 'withdrawn_unpaid';
                const isExempt = !isCancelled && Boolean(sub && (sub.status === 'exempt' || sub.paymentMethod === 'exempt'));
                const reqAmount = isCancelled || isExempt ? 0 : (sub ? (sub.requiredAmount ?? studentTrackFee) : studentTrackFee);
                const paidAmount = isCancelled || isExempt ? 0 : (sub ? (sub.paidAmount ?? 0) : 0);
                const isPaid = !isCancelled && !isExempt && (sub?.status === 'paid' || (paidAmount >= reqAmount && reqAmount > 0));
                const isOverdue = !isCancelled && !isExempt && !isPaid && !isWithdrawnUnpaid && sub?.status === 'overdue';
                const isPartial = !isCancelled && !isExempt && !isPaid && !isOverdue && !isWithdrawnUnpaid && (sub?.status === 'partial' || (paidAmount > 0 && paidAmount < reqAmount));
                const remainingAmount = isCancelled || isExempt || isPaid ? 0 : Math.max(0, reqAmount - paidAmount);
                const isArchivedRow = isStudentEffectivelyArchived(st, circles, tracks);
                const isEditingAmounts = editingAmountRow?.studentId === st.id;
                const isStatusMenuOpen = editingStatusStudentId === st.id;

                const statusBadgeConfig = isCancelled
                  ? {
                      label: 'انسحبت قبل البدء (ملغاة)',
                      className: 'bg-stone-100 text-stone-500 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700'
                    }
                  : isWithdrawnUnpaid
                  ? {
                      label: 'منسحبة (غير مسددة)',
                      className: 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]'
                    }
                  : isPaid
                  ? {
                      label: 'مدفوع بالكامل',
                      className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    }
                  : isExempt
                  ? {
                      label: 'معفاة / منحة دراسية',
                      className: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800'
                    }
                  : isPartial
                  ? {
                      label: 'مدفوع جزئياً',
                      className: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                    }
                  : isOverdue
                  ? {
                      label: 'متأخر عن السداد',
                      className: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                    }
                  : {
                      label: 'متبقي / غير مدفوع',
                      className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700'
                    };

                const submitInlineAmountEdit = () => {
                  if (!editingAmountRow) return;
                  const nextReq = Math.max(0, Number(editingAmountRow.required) || 0);
                  const nextPaid = Math.max(0, Number(editingAmountRow.paid) || 0);
                  const currentStatus = sub?.status;
                  const nextStatus: PaymentStatus =
                    currentStatus === 'cancelled_before_start' && nextReq === 0 && nextPaid === 0
                      ? 'cancelled_before_start'
                      : currentStatus === 'exempt' && nextReq === 0 && nextPaid === 0
                      ? 'exempt'
                      : nextPaid >= nextReq && nextReq > 0
                      ? 'paid'
                      : nextPaid > 0
                      ? 'partial'
                      : currentStatus === 'withdrawn_unpaid'
                      ? 'withdrawn_unpaid'
                      : 'pending';
                  void handleQuickInlineSubscriptionSave(st.id, {
                    status: nextStatus,
                    requiredAmount: nextReq,
                    paidAmount: nextPaid
                  });
                };

                return (
                  <tr key={st.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-800/30 transition">
                    <td className="p-3.5 text-stone-400 font-mono">{idx + 1}</td>
                    <td className="p-3.5">
                      <strong className="block text-stone-900 dark:text-stone-100 font-bold">
                        <span className={`privacy-student-name ${privacyBlur}`}>{st.name}</span>
                      </strong>
                      <span className={`text-[10px] text-stone-400 font-mono privacy-phone ${privacyBlur}`}>{st.code}</span>
                    </td>
                    {!activeTrack && (
                      <td className="p-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#8E5364]/10 text-[#722F37] border border-[#8E5364]/20">
                          <span>{studentTrack?.name}</span>
                        </span>
                      </td>
                    )}
                    <td className="p-3.5 text-stone-500">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={privacyBlur}>{circle?.name || 'غير محدد'}</span>
                        {isArchivedRow && (
                          <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3]">
                            {isMishkatActive ? 'منسحبة / مؤرشفة (مستحقة السداد)' : 'مؤرشفة'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 font-mono">
                      {isEditingAmounts ? (
                        <input
                          type="number"
                          min={0}
                          value={editingAmountRow.required}
                          onChange={e => setEditingAmountRow({ ...editingAmountRow, required: e.target.value })}
                          onKeyDown={e => {
                            if (e.key === 'Enter') submitInlineAmountEdit();
                            if (e.key === 'Escape') setEditingAmountRow(null);
                          }}
                          className="w-20 px-2 py-1 rounded-lg border border-[#8E5364] bg-white text-xs font-bold tabular-nums"
                          aria-label="المبلغ المطلوب"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingAmountRow({
                              studentId: st.id,
                              required: String(reqAmount),
                              paid: String(paidAmount)
                            })
                          }
                          title="انقري لتعديل المطلوب والمسدد مباشرة"
                          className="text-right hover:underline decoration-dashed underline-offset-4 cursor-pointer"
                        >
                          <div className={privacyBlur}>
                            {isCancelled
                              ? `0 ${currency} (ملغاة)`
                              : isExempt
                              ? `0 ${currency} (إعفاء)`
                              : `${reqAmount} ${currency}`}
                          </div>
                          {isMishkatActive && mishkatFeeInfo && !isExempt && !isCancelled && (
                            <span className="block text-[9px] font-sans font-bold text-stone-400 mt-0.5">
                              {mishkatFeeInfo.label}
                            </span>
                          )}
                        </button>
                      )}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-emerald-600">
                      {isEditingAmounts ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            autoFocus
                            value={editingAmountRow.paid}
                            onChange={e => setEditingAmountRow({ ...editingAmountRow, paid: e.target.value })}
                            onKeyDown={e => {
                              if (e.key === 'Enter') submitInlineAmountEdit();
                              if (e.key === 'Escape') setEditingAmountRow(null);
                            }}
                            className="w-20 px-2 py-1 rounded-lg border border-[#8E5364] bg-white text-xs font-bold text-stone-900 tabular-nums"
                            aria-label="المبلغ المسدد"
                          />
                          <button
                            type="button"
                            onClick={submitInlineAmountEdit}
                            title="حفظ المبلغ"
                            className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAmountRow(null)}
                            title="إلغاء"
                            className="p-1 rounded-lg bg-stone-100 text-stone-500 hover:bg-stone-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingAmountRow({
                              studentId: st.id,
                              required: String(reqAmount),
                              paid: String(paidAmount)
                            })
                          }
                          title="انقري لتعديل المبلغ المسدد مباشرة"
                          className="hover:underline decoration-dashed underline-offset-4 cursor-pointer"
                        >
                          <span className={privacyBlur}>{paidAmount} {currency}</span>
                        </button>
                      )}
                    </td>
                    <td className={`p-3.5 font-mono font-bold ${remainingAmount > 0 ? 'text-rose-600' : 'text-stone-400'}`}>
                      <span className={privacyBlur}>{remainingAmount} {currency}</span>
                    </td>
                    <td className="p-3.5 relative">
                      <button
                        type="button"
                        onClick={() => setEditingStatusStudentId(prev => (prev === st.id ? null : st.id))}
                        title="انقري لاختيار حالة السداد مباشرة"
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition cursor-pointer hover:opacity-85 active:scale-95 ${statusBadgeConfig.className}`}
                      >
                        {statusBadgeConfig.label}
                      </button>

                      {isStatusMenuOpen && (
                        <div className="absolute right-3 top-11 z-30 w-48 bg-white dark:bg-stone-900 rounded-2xl border border-[#E2D5CC] shadow-xl p-1.5 space-y-1">
                          {(
                            [
                              { status: 'paid', label: 'مدفوع', badge: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
                              { status: 'pending', label: 'متبقي', badge: 'bg-rose-50 text-rose-700 hover:bg-rose-100' },
                              { status: 'withdrawn_unpaid', label: 'منسحبة (غير مسددة)', badge: 'bg-[#FDF6F2] text-[#9A5643] hover:bg-[#F7E9E1]' },
                              { status: 'cancelled_before_start', label: 'انسحبت قبل البدء (ملغاة)', badge: 'bg-stone-100 text-stone-600 hover:bg-stone-200' },
                              { status: 'exempt', label: 'معفاة', badge: 'bg-purple-50 text-purple-700 hover:bg-purple-100' }
                            ] as const
                          ).map(opt => (
                            <button
                              key={opt.status}
                              type="button"
                              onClick={() => void handleQuickInlineSubscriptionSave(st.id, { status: opt.status })}
                              className={`w-full text-right px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer flex items-center justify-between ${opt.badge}`}
                            >
                              <span>{opt.label}</span>
                              {sub?.status === opt.status && <Check className="w-3 h-3 shrink-0" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => handleOpenPayment(st.id)}
                          className="w-9 h-9 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-xl transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
                          title="سند السداد"
                          aria-label="سند السداد"
                        >
                          <FileCheck className="w-4 h-4 shrink-0" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={activeTrack ? 8 : 9} className="p-8 text-center text-stone-400 text-xs">
                    {subscriptionTab === 'archived'
                      ? (selectedCycleFilter === 'all'
                          ? 'لا توجد اشتراكات مؤرشفة مطابقة للعرض حالياً.'
                          : `لا توجد طالبات مؤرشفات مسجلات ضمن دورة ${selectedCycleFilter}.`)
                      : activeTrack
                      ? `لا توجد طالبات نشطات مسجلات في ${activeTrack.name} حالياً.`
                      : 'لا توجد طالبات نشطات مسجلات في المنظومة حتى الآن.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* نافذة تعديل بيانات الاشتراك وسند السداد التفاعلية */}
      {showPaymentModal && selectedSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSavePayment}
            className="bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-800 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl text-right animate-in fade-in max-h-[92vh] overflow-y-auto"
            dir="rtl"
          >
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#8E5364]" />
                <span>تعديل بيانات الاشتراك: <span className={`privacy-student-name ${privacyBlur}`}>{students.find(s => s.id === selectedSub.studentId)?.name}</span></span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(false);
                  setSelectedSub(null);
                }}
                className="text-stone-400 hover:text-stone-600 p-1 rounded-lg cursor-pointer text-xs"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* 1. خيارات حالة الاشتراك القابلة للنقر والاختيار المباشر */}
              <div className="p-3.5 bg-[#FAF7F5] dark:bg-stone-800/90 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-700 dark:text-stone-200 text-xs">
                    حالة الاشتراك (انقري لاختيار الحالة):
                  </span>
                  <span className="text-[11px] font-bold text-stone-500">
                    المتبقي:{' '}
                    <strong className={`${selectedSub.status === 'exempt' || selectedSub.status === 'paid' || selectedSub.status === 'cancelled_before_start' ? 'text-emerald-600 font-mono' : 'text-rose-600 font-mono'} ${privacyBlur}`}>
                      {selectedSub.status === 'cancelled_before_start'
                        ? `0 ${currency} (ملغاة)`
                        : selectedSub.status === 'exempt'
                        ? `0 ${currency} (إعفاء)`
                        : selectedSub.status === 'paid'
                        ? `0 ${currency}`
                        : `${Math.max(0, Number(selectedSub.requiredAmount ?? defaultFee) - Number(selectedSub.paidAmount ?? 0))} ${currency}`}
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {/* خيار 1: مدفوع بالكامل */}
                  <button
                    type="button"
                    onClick={() => {
                      const req = Number(selectedSub.requiredAmount ?? defaultFee) || defaultFee;
                      setSelectedSub({
                        ...selectedSub,
                        status: 'paid',
                        requiredAmount: req,
                        paidAmount: req,
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'paid'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/30'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>مدفوع بالكامل</span>
                  </button>

                  {/* خيار 2: مدفوع جزئياً */}
                  <button
                    type="button"
                    onClick={() => {
                      const req = Number(selectedSub.requiredAmount ?? defaultFee) || defaultFee;
                      const currentPaid = Number(selectedSub.paidAmount ?? 0);
                      const nextPaid = (currentPaid <= 0 || currentPaid >= req) ? Math.round(req / 2) : currentPaid;
                      setSelectedSub({
                        ...selectedSub,
                        status: 'partial',
                        requiredAmount: req,
                        paidAmount: nextPaid,
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'partial'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs ring-2 ring-amber-400/30'
                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>مدفوع جزئياً</span>
                  </button>

                  {/* خيار 3: معفاة / منحة دراسية */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSub({
                        ...selectedSub,
                        status: 'exempt',
                        requiredAmount: 0,
                        paidAmount: 0,
                        paymentMethod: 'exempt'
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'exempt'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-xs ring-2 ring-purple-500/30'
                        : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100 dark:bg-purple-950/30 dark:text-purple-300 dark:border-purple-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>معفاة / منحة دراسية</span>
                  </button>

                  {/* خيار 4: متبقي / غير مدفوع */}
                  <button
                    type="button"
                    onClick={() => {
                      const req = Number(selectedSub.requiredAmount || defaultFee) || defaultFee;
                      setSelectedSub({
                        ...selectedSub,
                        status: 'pending',
                        requiredAmount: req,
                        paidAmount: 0,
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'pending'
                        ? 'bg-stone-700 text-white border-stone-700 shadow-xs ring-2 ring-stone-500/30'
                        : 'bg-stone-100 text-stone-700 border-stone-200 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>متبقي / غير مدفوع</span>
                  </button>

                  {/* خيار 5: منسحبة (غير مسددة) */}
                  <button
                    type="button"
                    onClick={() => {
                      const req = Number(selectedSub.requiredAmount || defaultFee) || defaultFee;
                      setSelectedSub({
                        ...selectedSub,
                        status: 'withdrawn_unpaid',
                        requiredAmount: req,
                        paidAmount: 0,
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'withdrawn_unpaid'
                        ? 'bg-[#9A5643] text-white border-[#9A5643] shadow-xs ring-2 ring-[#9A5643]/30'
                        : 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3] hover:bg-[#F7E9E1]'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>منسحبة (غير مسددة)</span>
                  </button>

                  {/* خيار 6: انسحبت قبل البدء (ملغاة) */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSub({
                        ...selectedSub,
                        status: 'cancelled_before_start',
                        requiredAmount: 0,
                        paidAmount: 0,
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'cancelled_before_start'
                        ? 'bg-stone-600 text-white border-stone-600 shadow-xs ring-2 ring-stone-500/30'
                        : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>انسحبت قبل البدء (ملغاة)</span>
                  </button>

                  {/* خيار 7: متأخر عن السداد */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSub({
                        ...selectedSub,
                        status: 'overdue',
                        paymentMethod: selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : (selectedSub.paymentMethod || 'bank_transfer')
                      });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                      selectedSub.status === 'overdue'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs ring-2 ring-rose-500/30'
                        : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>متأخر عن السداد</span>
                  </button>
                </div>

                {selectedSub.status === 'exempt' && (
                  <p className="text-[11px] text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/30 px-2.5 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800/60 font-medium">
                    تم تفعيل الإعفاء / المنحة الدراسية للطالبة وتصفير الرصيد المتبقي تلقائياً.
                  </p>
                )}
                {selectedSub.status === 'cancelled_before_start' && (
                  <p className="text-[11px] text-stone-600 bg-stone-100 px-2.5 py-1.5 rounded-xl border border-stone-200 font-medium">
                    تم اعتماد الانسحاب قبل البدء (ملغاة) وتصفير المطلوب والمتبقي دون احتساب أي مديونية على الدفعة.
                  </p>
                )}
              </div>

              {/* 2. الحقول التفاعلية للمبالغ وطريقة الدفع ورقم الإيصال والملاحظات */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-600 dark:text-stone-400 mb-1 font-bold">المبلغ المطلوب ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={selectedSub.requiredAmount ?? defaultFee}
                    onChange={e => {
                      const req = Math.max(0, Number(e.target.value) || 0);
                      const paid = Number(selectedSub.paidAmount ?? 0);
                      const isEx = selectedSub.status === 'exempt';
                      const isCan = selectedSub.status === 'cancelled_before_start';
                      const isWithdrawnUnp = selectedSub.status === 'withdrawn_unpaid';
                      const isOv = selectedSub.status === 'overdue';
                      const nextStatus: PaymentStatus = isCan
                        ? 'cancelled_before_start'
                        : isEx
                        ? 'exempt'
                        : paid >= req && req > 0
                        ? 'paid'
                        : paid > 0
                        ? 'partial'
                        : isWithdrawnUnp
                        ? 'withdrawn_unpaid'
                        : isOv
                        ? 'overdue'
                        : 'pending';
                      setSelectedSub({
                        ...selectedSub,
                        requiredAmount: req,
                        status: nextStatus
                      });
                    }}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2.5 font-mono font-bold focus:ring-2 focus:ring-[#8E5364]/30 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-stone-600 dark:text-stone-400 mb-1 font-bold">المبلغ المدفوع ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={selectedSub.paidAmount ?? 0}
                    onChange={e => {
                      const paid = Math.max(0, Number(e.target.value) || 0);
                      const req = Number(selectedSub.requiredAmount ?? defaultFee);
                      const isEx = selectedSub.status === 'exempt' && paid === 0;
                      const isCan = selectedSub.status === 'cancelled_before_start' && paid === 0;
                      const isWithdrawnUnp = selectedSub.status === 'withdrawn_unpaid' && paid === 0;
                      const isOv = selectedSub.status === 'overdue' && paid === 0;
                      const nextStatus: PaymentStatus = isCan
                        ? 'cancelled_before_start'
                        : isEx
                        ? 'exempt'
                        : paid >= req && req > 0
                        ? 'paid'
                        : paid > 0
                        ? 'partial'
                        : isWithdrawnUnp
                        ? 'withdrawn_unpaid'
                        : isOv
                        ? 'overdue'
                        : 'pending';
                      setSelectedSub({
                        ...selectedSub,
                        paidAmount: paid,
                        status: nextStatus,
                        paymentMethod: paid > 0 && selectedSub.paymentMethod === 'exempt' ? 'bank_transfer' : selectedSub.paymentMethod
                      });
                    }}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2.5 font-mono font-bold text-emerald-600 focus:ring-2 focus:ring-[#8E5364]/30 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-600 dark:text-stone-400 mb-1 font-bold">طريقة الدفع</label>
                  <select
                    value={selectedSub.paymentMethod || 'bank_transfer'}
                    onChange={e => {
                      const method = e.target.value as StudentSubscription['paymentMethod'];
                      if (method === 'exempt') {
                        setSelectedSub({
                          ...selectedSub,
                          paymentMethod: 'exempt',
                          status: 'exempt',
                          paidAmount: 0
                        });
                      } else {
                        const req = Number(selectedSub.requiredAmount ?? defaultFee);
                        const paid = Number(selectedSub.paidAmount ?? 0);
                        const nextStatus =
                          selectedSub.status === 'exempt'
                            ? (paid >= req && req > 0 ? 'paid' : paid > 0 ? 'partial' : 'pending')
                            : selectedSub.status;
                        setSelectedSub({
                          ...selectedSub,
                          paymentMethod: method,
                          status: nextStatus
                        });
                      }
                    }}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2.5 font-bold cursor-pointer focus:ring-2 focus:ring-[#8E5364]/30 outline-none"
                  >
                    <option value="bank_transfer">تحويل بنكي</option>
                    <option value="pos">شبكة / مدى</option>
                    <option value="cash">نقدي</option>
                    <option value="exempt">إعفاء</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-600 dark:text-stone-400 mb-1 font-bold">رقم الإيصال / المرجع</label>
                  <input
                    type="text"
                    placeholder="مثال: TXN-998822"
                    value={selectedSub.receiptNumber || ''}
                    onChange={e => setSelectedSub({ ...selectedSub, receiptNumber: e.target.value })}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2.5 focus:ring-2 focus:ring-[#8E5364]/30 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-stone-600 dark:text-stone-400 mb-1 font-bold">ملاحظات إضافية</label>
                <input
                  type="text"
                  placeholder="مثال: تم السداد عبر حساب ولي الأمر الراجحي..."
                  value={selectedSub.notes || ''}
                  onChange={e => setSelectedSub({ ...selectedSub, notes: e.target.value })}
                  className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2.5 focus:ring-2 focus:ring-[#8E5364]/30 outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
              <button
                type="submit"
                className="flex-1 py-2.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs active:scale-95"
              >
                حفظ التعديلات واعتماد السند
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(false);
                  setSelectedSub(null);
                }}
                className="px-4 py-2.5 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-xl text-xs font-bold cursor-pointer hover:bg-stone-200 transition"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة تعديل الرسوم العامة ودورة التحصيل أو إعدادات دورة مشكاة الغيم */}
      {showFeeSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-800 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl text-right animate-in fade-in" dir="rtl">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FAF7F5] dark:bg-stone-800 text-[#8E5364] flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100 font-quran">
                    {isMishkatActive ? 'إعدادات دورة مشكاة الغيم والتسعير' : 'تعديل الرسوم والاشتراك المالي'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {isMishkatActive
                      ? 'تخصيص نطاق الدورة الحالية ومواعيد وقيم التسجيل المبكر والعام بالهجري'
                      : 'ضبط الرسم الشهري المعتمد ودورة التحصيل في المقرأة'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFeeSettingsModal(false)}
                className="text-stone-400 hover:text-stone-600 p-1 rounded-lg cursor-pointer text-xs"
              >
                ✕
              </button>
            </div>

            {isMishkatActive ? (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-stone-700 dark:text-stone-300 mb-1.5 font-bold">
                    مسمى الدورة المالية الحالية
                  </label>
                  <input
                    type="text"
                    value={editingMishkatCfg.cycleLabel}
                    onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, cycleLabel: e.target.value })}
                    placeholder="مثال: من ١٥ رجب إلى ١٥ شعبان ١٤٤٨هـ"
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>

                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-800">فترة الدورة النشطة (من — إلى)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingMishkatCfg(prev => ({
                          ...prev,
                          cycleLabel: formatMishkatCycleLabel({ ...prev, cycleLabel: '' })
                        }))
                      }
                      className="text-[10px] font-bold text-theme-primary hover:underline cursor-pointer"
                    >
                      تحديث المسمى من التواريخ
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">يوم البداية</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.startDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, startDay: Number(e.target.value) || 1 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر البداية</label>
                      <select
                        value={editingMishkatCfg.startMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, startMonth: Number(e.target.value) || 7 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">يوم النهاية</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.endDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, endDay: Number(e.target.value) || 15 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر النهاية</label>
                      <select
                        value={editingMishkatCfg.endMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, endMonth: Number(e.target.value) || 8 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* التسجيل المبكر */}
                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-800">التسجيل المبكر</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={editingMishkatCfg.earlyPrice}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, earlyPrice: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-20 bg-white border border-stone-200 rounded-xl px-2.5 py-1 font-mono text-xs font-bold"
                      />
                      <span className="text-[11px] font-bold text-stone-500">{editingCurrency}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">من يوم</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.earlyStartDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, earlyStartDay: Number(e.target.value) || 1 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر</label>
                      <select
                        value={editingMishkatCfg.earlyStartMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, earlyStartMonth: Number(e.target.value) || 7 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">إلى يوم</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.earlyEndDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, earlyEndDay: Number(e.target.value) || 14 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر</label>
                      <select
                        value={editingMishkatCfg.earlyEndMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, earlyEndMonth: Number(e.target.value) || 7 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* التسجيل العام */}
                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-800">التسجيل العام</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={editingMishkatCfg.generalPrice}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, generalPrice: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-20 bg-white border border-stone-200 rounded-xl px-2.5 py-1 font-mono text-xs font-bold"
                      />
                      <span className="text-[11px] font-bold text-stone-500">{editingCurrency}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">من يوم</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.generalStartDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, generalStartDay: Number(e.target.value) || 15 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر</label>
                      <select
                        value={editingMishkatCfg.generalStartMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, generalStartMonth: Number(e.target.value) || 7 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">إلى يوم</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editingMishkatCfg.generalEndDay}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, generalEndDay: Number(e.target.value) || 15 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">شهر</label>
                      <select
                        value={editingMishkatCfg.generalEndMonth}
                        onChange={e => setEditingMishkatCfg({ ...editingMishkatCfg, generalEndMonth: Number(e.target.value) || 8 })}
                        className="w-full bg-white border border-stone-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                          <option key={m} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-stone-700 dark:text-stone-300 mb-1 font-bold">العملة المعتمدة</label>
                  <input
                    type="text"
                    value={editingCurrency}
                    onChange={e => setEditingCurrency(e.target.value)}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>

                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyToExisting}
                      onChange={e => setApplyToExisting(e.target.checked)}
                      className="accent-[#8E5364] rounded mt-0.5"
                    />
                    <div>
                      <span className="text-[11px] text-stone-800 font-bold block">
                        تطبيق تسعيرة المبكر/العام فوراً على الطالبات غير المسدّدات ({activeScopedStudents.length} طالبة)
                      </span>
                      <span className="text-[10px] text-stone-500 block mt-0.5 leading-relaxed">
                        يُحتسب تلقائياً بحسب تاريخ تسجيل كل طالبة مع حفظ السجلات المدفوعة أو المعفاة كما هي.
                      </span>
                    </div>
                  </label>

                  <button
                    type="button"
                    disabled={isSavingFeeSettings}
                    onClick={handleGenerateMissingCycleDues}
                    className="w-full py-2 px-3 rounded-xl bg-white hover:bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    توليد مستحقات الدورة الحالية للطالبات غير المرصودات فقط
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-stone-700 dark:text-stone-300 mb-1.5 font-bold">
                    رسم الاشتراك المعتمد للطالبة ({editingCurrency})
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={editingDefaultFee}
                      onChange={e => setEditingDefaultFee(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 font-mono text-sm font-bold text-stone-800 dark:text-stone-100 outline-hidden focus:border-[#8E5364]"
                    />
                    <span className="absolute left-3 top-2.5 text-stone-400 font-bold">{editingCurrency}</span>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-1">
                    المبلغ المتوقع الإجمالي للطالبات النشطات = عدد الطالبات النشطات ({activeScopedStudents.length}) × {editingDefaultFee} = {(activeScopedStudents.length * editingDefaultFee).toLocaleString()} {editingCurrency}
                  </p>
                </div>

                <div>
                  <label className="block text-stone-700 dark:text-stone-300 mb-1.5 font-bold">
                    اسم دورة التحصيل الحالية
                  </label>
                  <select
                    value={normalizeSelectedOrCustomCycle(editingCycle)}
                    onChange={e => setEditingCycle(e.target.value)}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2.5 text-xs font-bold text-stone-800 dark:text-stone-100 outline-hidden focus:border-[#8E5364] cursor-pointer"
                  >
                    {CANONICAL_HIJRI_MONTHS.map(monthName => {
                      const cycleOption = `${monthName} ${activeHijriYear}هـ`;
                      return (
                        <option key={cycleOption} value={cycleOption} className="bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100">
                          {cycleOption}
                        </option>
                      );
                    })}
                    {knownCustomCycles.map(customOption => (
                      <option key={customOption} value={customOption} className="bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100">
                        {customOption}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 dark:text-stone-300 mb-1.5 font-bold">
                    العملة المعتمدة
                  </label>
                  <input
                    type="text"
                    value={editingCurrency}
                    onChange={e => setEditingCurrency(e.target.value)}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>

                <div className="p-3 bg-[#FAF7F5] dark:bg-stone-800/60 rounded-2xl border border-[#E2D5CC] dark:border-stone-700/60 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyToExisting}
                      onChange={e => setApplyToExisting(e.target.checked)}
                      className="accent-[#8E5364] rounded mt-0.5"
                    />
                    <div>
                      <span className="text-[11px] text-stone-800 dark:text-stone-200 font-bold block">
                        تطبيق الرسم الجديد فوراً على الطالبات غير المسدّدات ({activeScopedStudents.length} طالبة)
                      </span>
                      <span className="text-[10px] text-stone-500 block mt-0.5 leading-relaxed">
                        يُطبّق تلقائياً التسعير النشط لكل مسار ويحافظ على أي مستحقات أو مدفوعات مسجلة مسبقاً دون تغيير.
                      </span>
                    </div>
                  </label>

                  <button
                    type="button"
                    disabled={isSavingFeeSettings}
                    onClick={handleGenerateMissingCycleDues}
                    className="w-full py-2 px-3 rounded-xl bg-white hover:bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    توليد مستحقات الدورة الحالية للطالبات غير المرصودات فقط
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                disabled={isSavingFeeSettings}
                onClick={handleSaveFeeSettings}
                className="flex-1 py-2.5 bg-theme-primary hover:bg-theme-primary-hover text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSavingFeeSettings ? 'جاري الحفظ والتطبيق...' : 'حفظ واعتماد التعديلات'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFeeSettingsModal(false)}
                className="px-4 py-2.5 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-xl text-xs font-bold cursor-pointer hover:bg-stone-200 transition"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
