import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Layers, Plus, Edit, Archive, Users, Calendar, Clock,
  Sparkles, Trophy, BookOpen, ChevronLeft, CheckCircle2,
  Sliders, UserCheck, Shield, AlertCircle, Trash2, RotateCcw,
  Eye, EyeOff, AlertTriangle, X, ExternalLink, CreditCard, FolderOpen, FolderPlus, Sprout, Leaf,
  HeartHandshake, Send, Copy, Settings
} from 'lucide-react';
import {
  Circle,
  CohortStatus,
  hasFullAccess,
  MonthlyPlan,
  Track,
  TrackCohortItem,
  TrackCustomRequirement,
  CriterionItem,
  defaultMasteryGuideConfig,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  deduplicateStudentsByName,
  isSaqaaTrack,
  isMishkatTrack,
  WEEKLY_EXAM_DAY_OPTIONS,
  resolveWeeklyExamDayLabel
} from '../types';
import {
  CircleIconPicker,
  RenderEntityIcon,
  isSproutIcon,
  isLeafIcon,
  isTextLogoIcon,
  normalizeEntityIcon
} from '../components/CircleIconLibrary';
import { TrackDetailView } from './TrackDetailView';
import { cleanTelegramUsername, triggerStudentTelegramAlert } from '../utils/telegramAlert';
import { optimizeImageFile } from '../utils/imageOptimizer';
import {
  CANONICAL_HIJRI_MONTHS,
  DEFAULT_TRACK_AUTO_PRICING,
  formatCohortCycleSpan,
  formatHijriDateRangeLabel,
  resolveTrackSubscriptionFee,
  toArabicDigits,
  toWesternDigits
} from '../services/subscriptionMath';
import {
  computeCircleCascadeTargets,
  resolveCanonicalHijriMonthName
} from '../services/circleCascadeArchive';
import { getHijriParts } from '../utils/hijriDate';

const TRACK_EMOJIS = [
  '🪴', '🌱', '🌿', '🌴', '🌸', '📖', '🌟', '💎', '🕊️', '📜',
  '🏆', '✨', '🪔', '🌙', '🕌', '💫', '🌾',
  '🛡️', '👑', '🎯', '💡', '📿', '🕯️', '⭐️', '🌺'
];

interface TracksCirclesViewProps {
  onSelectStudent: (studentId: string) => void;
  onNavigateToSection: (section: string) => void;
  onNavigateToTrackDetail?: (trackId: string) => void;
}

export const TracksCirclesView: React.FC<TracksCirclesViewProps> = ({
  onSelectStudent,
  onNavigateToSection,
  onNavigateToTrackDetail
}) => {
  const {
    tracks, circles, students, users, allStudentScores,
    monthlyPlans, monthlyExams, atqiniAssignments, challenges, dailyRecords, attendanceRecords,
    createTrack, updateTrack, archiveTrack, restoreTrack, deleteTrack,
    createCircle, updateCircle, archiveCircle, restoreCircle, cascadeArchiveCircle, cascadeRestoreCircle, deleteCircle,
    createStudent, archiveStudent, restoreStudent,
    currentUser, quickModalAction, clearQuickModal, settings, showToast,
    selectedTrackId: globalSelectedTrackId, setSelectedTrackId: setGlobalSelectedTrackId
  } = useApp();

  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    (globalSelectedTrackId && globalSelectedTrackId !== 'all') ? globalSelectedTrackId : (tracks[0]?.id || 't-1')
  );
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(true);
  const [circleStudentTab, setCircleStudentTab] = useState<'active' | 'archived'>('active');
  const [studentToCopy, setStudentToCopy] = useState<any>(null);
  const [copyTargetTrackId, setCopyTargetTrackId] = useState<string>('');
  const [copyTargetCircleId, setCopyTargetCircleId] = useState<string>('');

  const handleOpenCopyModal = (student: any) => {
    const activeTracks = (globalSelectedTrackId && globalSelectedTrackId !== 'all')
      ? tracks.filter(t => !t.isArchived && t.id === globalSelectedTrackId)
      : tracks.filter(t => !t.isArchived);
    const currentCircle = circles.find(c => c.id === student.circleId);
    const sourceTrackId = currentCircle?.trackId || student.trackId || '';
    const otherTracks = activeTracks.filter(t => t.id !== sourceTrackId);
    const defaultTrack = otherTracks[0] || activeTracks[0];
    const defaultTrackId = defaultTrack?.id || '';
    const trackCircles = circles.filter(c => !c.isArchived && (!defaultTrackId || c.trackId === defaultTrackId));
    const defaultCircleId = trackCircles[0]?.id || '';

    setStudentToCopy(student);
    setCopyTargetTrackId(defaultTrackId);
    setCopyTargetCircleId(defaultCircleId);
  };

  const handleConfirmCopyStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentToCopy || !copyTargetTrackId || !copyTargetCircleId) {
      showToast('يرجى اختيار المسار والحلقة أولاً', 'error');
      return;
    }
    const targetTrack = tracks.find(t => t.id === copyTargetTrackId);
    const targetCircle = circles.find(c => c.id === copyTargetCircleId);

    await createStudent({
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: `GH-${Math.floor(100 + Math.random() * 900)}`,
      name: studentToCopy.name,
      phone: studentToCopy.phone || '',
      telegramUsername: cleanTelegramUsername(studentToCopy.telegramUsername || ''),
      email: studentToCopy.email || '',
      notes: studentToCopy.notes || '',
      joinDate: studentToCopy.joinDate || '1448-01-01',
      trackId: copyTargetTrackId,
      circleId: copyTargetCircleId,
      status: 'active',
      archived: false,
      partnerStudentId: undefined,
      partnerStudentName: undefined
    });

    const cleanTrackName = (targetTrack?.name || 'المسار المختار').replace(/[🪴🤎]/g, '').trim();
    setStudentToCopy(null);
    showToast(
      `تم نسخ الطالبة «${studentToCopy.name}» إلى ${cleanTrackName} (${targetCircle?.name || 'الحلقة'}) بتصفير الدرجات والحضور وحفظها سحابياً`,
      'success'
    );
  };

  useEffect(() => {
    if (globalSelectedTrackId && globalSelectedTrackId !== 'all') {
      setSelectedTrackId(globalSelectedTrackId);
    }
  }, [globalSelectedTrackId]);

  // حالة فتح صفحة تفاصيل المسار المستقلة
  const [selectedTrackDetailId, setSelectedTrackDetailId] = useState<string | null>(null);

  // Modals state
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [circleModalOpen, setCircleModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editingCircle, setEditingCircle] = useState<Circle | null>(null);

  // Deletion confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean;
    type: 'circle' | 'track';
    id: string;
    name: string;
    studentsCount?: number;
  } | null>(null);

  // Cascade Archive & Restore modals for circles
  const [cascadeArchiveTarget, setCascadeArchiveTarget] = useState<Circle | null>(null);
  const [cascadeArchiveMonth, setCascadeArchiveMonth] = useState<string>('جمادى الأولى');
  const [cascadeArchiveYear, setCascadeArchiveYear] = useState<string>('1448');
  const [cascadeArchivePlanId, setCascadeArchivePlanId] = useState<string>('');
  const [cascadeArchiveAll, setCascadeArchiveAll] = useState<boolean>(true);
  const [cascadeArchiveCreateBatch, setCascadeArchiveCreateBatch] = useState<boolean>(true);
  const [cascadeArchiveBatchName, setCascadeArchiveBatchName] = useState<string>('');
  const [cascadeArchiveStartHijri, setCascadeArchiveStartHijri] = useState<string>('');
  const [cascadeArchiveEndHijri, setCascadeArchiveEndHijri] = useState<string>('');
  const [cascadeRestoreTarget, setCascadeRestoreTarget] = useState<Circle | null>(null);
  const [isCascadeSubmitting, setIsCascadeSubmitting] = useState<boolean>(false);

  // Saqaa cohort filter tabs & selection (only visible when Saqaa track is active)
  const [cohortStatusTab, setCohortStatusTab] = useState<CohortStatus>('active');
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(null);
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newCriterionTitle, setNewCriterionTitle] = useState('');
  const [newCriterionCount, setNewCriterionCount] = useState<number>(3);
  const [newCriterionUnit, setNewCriterionUnit] = useState<string>('مرات');

  // Form states
  const [trackForm, setTrackForm] = useState({
    name: '',
    code: '',
    description: '',
    logoUrl: '',
    textLogo: '',
    icon: '📖',
    isCohortMode: false,
    partnerMode: 'flexible' as 'flexible' | 'mandatory',
    cohortSettings: {
      cohortName: 'الدفعة الأولى',
      status: 'active' as CohortStatus,
      startDay: 18,
      startMonth: 7,
      startYear: 1448,
      endDay: 15,
      endMonth: 8,
      endYear: 1448,
      weeksCount: 4,
      cohorts: [] as TrackCohortItem[]
    },
    subscriptionFee: {
      amount: 250,
      currency: 'ر.س',
      period: 'monthly' as 'monthly' | 'term' | 'annual',
      notes: '',
      customCycleSpan: '',
      autoPricing: {
        ...DEFAULT_TRACK_AUTO_PRICING,
        earlyRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.earlyRegistration },
        generalRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.generalRegistration }
      }
    },
    systemRules: {
      earlyPreparation: true,
      atqiniHomeworkRequired: true,
      thursdayChallenges: true,
      customPlansAllowed: true,
      detailedWorkflowText: '',
      dailyCumulativeRevision: 'المراجعة التراكمية اليومية لما سبق حفظه بالتوازي مع الحفظ الذاتي',
      weeklyExamRuleText: 'التسميع والاختبار الأسبوعي يوم السبت أو الأحد (صفر حفظ جديد)',
      customRequirements: [] as TrackCustomRequirement[],
      workflowRulesInitialized: false,
      masteryGuide: { ...defaultMasteryGuideConfig }
    }
  });
  const [circleForm, setCircleForm] = useState({
    name: '', trackId: '', icon: '📖', teacherId: '', supervisorId: '',
    maxStudents: 15, scheduleDays: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
    weeklyExamDay: 'saturday' as string,
    cohortId: '',
    cohortStatus: 'active' as CohortStatus,
    startTime: '16:00', endTime: '18:00', earlyPrepCutoffTime: '15:45'
  });

  const activeTracks = tracks.filter(t => !t.isArchived);
  const archivedTracks = tracks.filter(t => t.isArchived);

  const hasGlobalTrackFilter = Boolean(globalSelectedTrackId && globalSelectedTrackId !== 'all');
  const globalFilterTrackObj = hasGlobalTrackFilter
    ? tracks.find(t => t.id === globalSelectedTrackId) || null
    : null;
  const isMishkatGlobalFilter = isMishkatTrack(globalFilterTrackObj);
  const displayedActiveTracks = hasGlobalTrackFilter
    ? activeTracks.filter(t => t.id === globalSelectedTrackId)
    : activeTracks;
  const displayedArchivedTracks = hasGlobalTrackFilter
    ? archivedTracks.filter(t => t.id === globalSelectedTrackId)
    : archivedTracks;

  const currentTrack = hasGlobalTrackFilter
    ? (displayedActiveTracks.find(t => t.id === selectedTrackId) || displayedActiveTracks[0] || displayedArchivedTracks[0])
    : (displayedActiveTracks.find(t => t.id === selectedTrackId) || displayedActiveTracks[0] || tracks.find(t => t.id === selectedTrackId) || tracks[0]);
  const isCurrentSaqaa = isSaqaaTrack(currentTrack);

  const getTrackCohorts = (trackObj?: Track | null): TrackCohortItem[] => {
    if (!trackObj || !isSaqaaTrack(trackObj)) return [];

    // Pull live active dates from active monthlyPlans or active saqaaBatches
    const activeBatch = (settings?.saqaaBatches || []).find(b => b.status === 'active');
    const activePlan = (monthlyPlans || []).find(
      p => p.trackId === trackObj.id && p.status !== 'archived' && !p.isArchived
    );
    const batchTs = Date.parse(activeBatch?.updatedAt || activeBatch?.createdAt || '') || 0;
    const planTs = Date.parse(activePlan?.updatedAt || activePlan?.createdAt || '') || 0;
    const preferPlanDates = Boolean(
      activePlan?.startDateHijri &&
      activePlan?.endDateHijri &&
      (planTs >= batchTs || !activeBatch?.startDateHijri || !activeBatch?.endDateHijri)
    );
    const liveStart = preferPlanDates
      ? activePlan?.startDateHijri?.trim()
      : activeBatch?.startDateHijri?.trim() || activePlan?.startDateHijri?.trim();
    const liveEnd = preferPlanDates
      ? activePlan?.endDateHijri?.trim()
      : activeBatch?.endDateHijri?.trim() || activePlan?.endDateHijri?.trim();
    const liveDateSpan = liveStart && liveEnd ? `من ${liveStart} إلى ${liveEnd}` : '';

    const savedCohorts = trackObj.cohortSettings?.cohorts;
    if (Array.isArray(savedCohorts) && savedCohorts.length > 0) {
      if (!liveDateSpan) return savedCohorts;
      return savedCohorts.map((coh, idx) => {
        const isActiveCoh = coh.status === 'active' || (idx === 0 && !savedCohorts.some(c => c.status === 'active'));
        if (!isActiveCoh) return coh;
        const baseName = (coh.name || activeBatch?.name || 'الدفعة الحالية').trim();
        return {
          ...coh,
          customCycleSpan: `${baseName} (${liveDateSpan})`
        };
      });
    }

    const cs = trackObj.cohortSettings;
    const sDay = cs?.startDay ?? 17;
    const sMonth = cs?.startMonth ?? 7;
    const sYear = cs?.startYear ?? 1448;
    const eDay = cs?.endDay ?? 15;
    const eMonth = cs?.endMonth ?? 8;
    const eYear = cs?.endYear ?? sYear;
    const cName = cs?.cohortName || activeBatch?.name || 'الدفعة الأولى';
    const span = liveDateSpan
      ? `${cName} (${liveDateSpan})`
      : (trackObj.subscriptionFee?.customCycleSpan || '').trim() ||
        formatCohortCycleSpan({
          cohortName: cName,
          startDay: sDay,
          startMonth: sMonth,
          startYear: sYear,
          endDay: eDay,
          endMonth: eMonth,
          endYear: eYear
        });
    return [
      {
        id: 'cohort-primary',
        name: cName,
        status: cs?.status || 'active',
        startDay: sDay,
        startMonth: sMonth,
        startYear: sYear,
        endDay: eDay,
        endMonth: eMonth,
        endYear: eYear,
        weeksCount: cs?.weeksCount ?? 4,
        customCycleSpan: span,
        earlyPrice: trackObj.subscriptionFee?.autoPricing?.earlyRegistration?.price ?? 50,
        generalPrice: trackObj.subscriptionFee?.autoPricing?.generalRegistration?.price ?? 60
      }
    ];
  };

  const currentTrackCohorts = getTrackCohorts(currentTrack);
  const filteredTrackCohorts = isCurrentSaqaa
    ? currentTrackCohorts.filter(c => (c.status || 'active') === cohortStatusTab)
    : [];

  const archivedMishkatBatchIds = React.useMemo(
    () =>
      new Set(
        (settings?.mishkatBatches || [])
          .filter(b => b.status === 'archived')
          .map(b => b.id)
      ),
    [settings?.mishkatBatches]
  );

  const isCircleArchivedInCurrentTrack = (c: Circle): boolean => {
    if (c.trackId !== currentTrack?.id) return false;
    if (c.isArchived) return true;
    if (isMishkatTrack(currentTrack) && c.batchId && archivedMishkatBatchIds.has(c.batchId)) {
      return true;
    }
    return false;
  };

  const allTrackCircles = circles.filter(
    c => c.trackId === currentTrack?.id && !isCircleArchivedInCurrentTrack(c)
  );
  const trackCircles = isCurrentSaqaa
    ? allTrackCircles.filter(circle => {
        if (selectedCohortId) {
          const isFirstActiveCohort =
            filteredTrackCohorts[0]?.id === selectedCohortId && cohortStatusTab === 'active';
          if (circle.cohortId) return circle.cohortId === selectedCohortId;
          return isFirstActiveCohort;
        }
        const circleCohort = currentTrackCohorts.find(ch => ch.id === circle.cohortId);
        const effectiveStatus: CohortStatus =
          circle.cohortStatus || circleCohort?.status || 'active';
        return effectiveStatus === cohortStatusTab;
      })
    : allTrackCircles;

  const archivedTrackCircles = circles.filter(isCircleArchivedInCurrentTrack);
  const trackStudents = deduplicateStudentsByName(
    students.filter(s => {
      const sCircle = s.circleId ? circles.find(c => c.id === s.circleId) : undefined;
      const effectiveTrackId = sCircle?.trackId || s.trackId;
      if (effectiveTrackId !== currentTrack?.id) return false;
      if (isMishkatTrack(currentTrack)) {
        return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
      }
      return s.status === 'active' && !s.archived;
    })
  );

  const teachers = users.filter(u => u.role === 'teacher' || u.role === 'leader');
  const supervisors = users.filter(u => u.role === 'supervisor' || u.role === 'leader');

  React.useEffect(() => {
    if (quickModalAction?.type === 'circle') {
      handleOpenCircleModal();
      clearQuickModal();
    } else if (quickModalAction?.type === 'track') {
      handleOpenTrackModal();
      clearQuickModal();
    }
  }, [quickModalAction]);

  // عرض صفحة تفاصيل ونظام المسار عند اختيار مسار معين
  if (selectedTrackDetailId) {
    return (
      <TrackDetailView
        trackId={selectedTrackDetailId}
        onBack={() => setSelectedTrackDetailId(null)}
        onNavigateToSection={onNavigateToSection}
      />
    );
  }

  const buildDefaultUnifiedCriteria = (mg?: Track['systemRules'] extends infer R ? any : any): CriterionItem[] => {
    if (mg?.unifiedCriteria && Array.isArray(mg.unifiedCriteria) && mg.unifiedCriteria.length > 0) {
      return mg.unifiedCriteria.map((c: CriterionItem) => ({ ...c }));
    }
    const base: CriterionItem[] = [
      { id: 'crit-listen', title: 'الاستماع للمقرئ', count: mg?.listenToReciterTimes || 5, unit: 'مرات تكرار' },
      { id: 'crit-recite', title: 'التلاوة نظراً من المصحف', count: mg?.reciteLookingTimes || 5, unit: 'مرات تلاوة' },
      { id: 'crit-repeat', title: 'التكرار المتقن غيباً', count: mg?.masteryRepetitionTimes || 10, unit: 'مرة غيباً' }
    ];
    if (Array.isArray(mg?.customCriteria)) {
      mg.customCriteria.forEach((c: any, idx: number) => {
        base.push({
          id: c.id || `crit-custom-${idx}`,
          title: c.title,
          count: c.count || 1,
          unit: c.unit || 'مرات',
          description: c.description
        });
      });
    }
    return base;
  };

  const handleOpenTrackModal = (track?: Track) => {
    setNewRuleTitle('');
    setNewCriterionTitle('');
    if (track) {
      const cohortEnabled = isSaqaaTrack(track);
      const cs = track.cohortSettings;
      const startDay = cs?.startDay ?? 18;
      const startMonth = cs?.startMonth ?? 7;
      const startYear = cs?.startYear ?? 1448;
      const endDay = cs?.endDay ?? 15;
      const endMonth = cs?.endMonth ?? 8;
      const endYear = cs?.endYear ?? startYear;
      const cohortName = cs?.cohortName || 'الدفعة الأولى';
      const generatedSpan = formatCohortCycleSpan({
        cohortName,
        startDay,
        startMonth,
        startYear,
        endDay,
        endMonth,
        endYear
      });
      const existingCohorts = getTrackCohorts(track);
      const existingSpan =
        (track.subscriptionFee?.customCycleSpan || track.subscriptionFee?.autoPricing?.customCycleSpan || '').trim() ||
        (cohortEnabled ? generatedSpan : '');

      setEditingTrack(track);
      setTrackForm({
        name: track.name,
        code: track.code,
        description: track.description || '',
        logoUrl: track.logoUrl || '',
        textLogo: track.textLogo || track.logoText || '',
        icon: normalizeEntityIcon(track.icon, '📖'),
        isCohortMode: cohortEnabled,
        partnerMode: track.partnerMode || 'flexible',
        cohortSettings: {
          cohortName,
          status: cs?.status || 'active',
          startDay,
          startMonth,
          startYear,
          endDay,
          endMonth,
          endYear,
          weeksCount: cs?.weeksCount ?? 4,
          cohorts: existingCohorts
        },
        subscriptionFee: {
          amount: track.subscriptionFee?.amount ?? 250,
          currency: track.subscriptionFee?.currency || 'ر.س',
          period: track.subscriptionFee?.period || 'monthly',
          notes: track.subscriptionFee?.notes || '',
          customCycleSpan: existingSpan,
          autoPricing: {
            enabled: cohortEnabled ? (track.subscriptionFee?.autoPricing?.enabled ?? true) : false,
            earlyRegistration: {
              startDay: track.subscriptionFee?.autoPricing?.earlyRegistration?.startDay ?? 1,
              endDay: track.subscriptionFee?.autoPricing?.earlyRegistration?.endDay ?? 9,
              price: track.subscriptionFee?.autoPricing?.earlyRegistration?.price ?? 50
            },
            generalRegistration: {
              startDay: track.subscriptionFee?.autoPricing?.generalRegistration?.startDay ?? 10,
              endDay: track.subscriptionFee?.autoPricing?.generalRegistration?.endDay ?? 13,
              price: track.subscriptionFee?.autoPricing?.generalRegistration?.price ?? 60
            },
            customCycleSpan: existingSpan
          }
        },
        systemRules: (() => {
          const existingCustom: TrackCustomRequirement[] = Array.isArray(track.systemRules?.customRequirements)
            ? track.systemRules.customRequirements.map(r => ({ ...r }))
            : [];
          const alreadyInit = Boolean(track.systemRules?.workflowRulesInitialized);
          let resolvedReqs = existingCustom;
          if (cohortEnabled && !alreadyInit) {
            const defaults: TrackCustomRequirement[] = [
              {
                id: 'rule-early-prep',
                title: 'إلزامية بطاقة التحضير المبكر قبل بدء الحلقة',
                enabled: track.systemRules?.earlyPreparation ?? true,
                systemKey: 'earlyPreparation'
              },
              {
                id: 'rule-thursday-challenges',
                title: 'تفعيل تحديات الخميس (اختياري)',
                enabled: track.systemRules?.thursdayChallenges ?? true,
                systemKey: 'thursdayChallenges'
              }
            ];
            const existingIds = new Set(existingCustom.map(r => r.id));
            resolvedReqs = [
              ...defaults.filter(d => !existingIds.has(d.id)),
              ...existingCustom
            ];
          }
          return {
            earlyPreparation: track.systemRules?.earlyPreparation ?? true,
            atqiniHomeworkRequired: track.systemRules?.atqiniHomeworkRequired ?? true,
            thursdayChallenges: track.systemRules?.thursdayChallenges ?? true,
            customPlansAllowed: track.systemRules?.customPlansAllowed ?? true,
            detailedWorkflowText: track.systemRules?.detailedWorkflowText || '',
            dailyCumulativeRevision:
              track.systemRules?.dailyCumulativeRevision ||
              'المراجعة التراكمية اليومية لما سبق حفظه بالتوازي مع الحفظ الذاتي',
            weeklyExamRuleText:
              track.systemRules?.weeklyExamRuleText ||
              'التسميع والاختبار الأسبوعي يوم السبت أو الأحد (صفر حفظ جديد)',
            customRequirements: resolvedReqs,
            workflowRulesInitialized: cohortEnabled ? true : Boolean(track.systemRules?.workflowRulesInitialized),
            masteryGuide: {
              ...(track.systemRules?.masteryGuide || defaultMasteryGuideConfig),
              unifiedCriteria: buildDefaultUnifiedCriteria(track.systemRules?.masteryGuide)
            }
          };
        })()
      });
    } else {
      setEditingTrack(null);
      setTrackForm({
        name: '',
        code: `MG-${Date.now().toString().slice(-3)}`,
        description: '',
        logoUrl: '',
        textLogo: '',
        icon: '📖',
        isCohortMode: false,
        partnerMode: 'flexible',
        cohortSettings: {
          cohortName: 'الدفعة الأولى',
          status: 'active',
          startDay: 18,
          startMonth: 7,
          startYear: 1448,
          endDay: 15,
          endMonth: 8,
          endYear: 1448,
          weeksCount: 4,
          cohorts: []
        },
        subscriptionFee: {
          amount: 250,
          currency: 'ر.س',
          period: 'monthly',
          notes: '',
          customCycleSpan: '',
          autoPricing: {
            ...DEFAULT_TRACK_AUTO_PRICING,
            earlyRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.earlyRegistration },
            generalRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.generalRegistration }
          }
        },
        systemRules: {
          earlyPreparation: true,
          atqiniHomeworkRequired: true,
          thursdayChallenges: true,
          customPlansAllowed: true,
          detailedWorkflowText: '',
          dailyCumulativeRevision: 'المراجعة التراكمية اليومية لما سبق حفظه بالتوازي مع الحفظ الذاتي',
          weeklyExamRuleText: 'التسميع والاختبار الأسبوعي يوم السبت أو الأحد (صفر حفظ جديد)',
          customRequirements: [],
          workflowRulesInitialized: false,
          masteryGuide: {
            ...defaultMasteryGuideConfig,
            unifiedCriteria: buildDefaultUnifiedCriteria(defaultMasteryGuideConfig)
          }
        }
      });
    }
    setTrackModalOpen(true);
  };

  const handleTrackLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('حجم شعار المسار يجب أن يكون أقل من 2 ميجابايت', 'error');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await optimizeImageFile(file, 360, 360);
      setTrackForm(prev => ({ ...prev, logoUrl: dataUrl, textLogo: '' }));
    } catch {
      showToast('تعذرت معالجة صورة شعار المسار', 'error');
    }
  };

  const handleSaveTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackForm.name.trim()) return;
    const cleanedTextLogo = (trackForm.textLogo || '').trim();
    const effectiveCohortMode = Boolean(trackForm.isCohortMode || trackForm.name.includes('سقاء الغيم'));
    const cs = trackForm.cohortSettings;
    const formattedSpan = effectiveCohortMode
      ? formatCohortCycleSpan({
          cohortName: cs.cohortName || 'الدفعة الأولى',
          startDay: cs.startDay || 18,
          startMonth: cs.startMonth || 7,
          startYear: cs.startYear || 1448,
          endDay: cs.endDay || 15,
          endMonth: cs.endMonth || 8,
          endYear: cs.endYear || cs.startYear || 1448
        })
      : '';
    const cleanedCycleSpan = effectiveCohortMode
      ? (formattedSpan || (trackForm.subscriptionFee.customCycleSpan || '').trim())
      : '';

    const primaryCohortEntry: TrackCohortItem = {
      id: cs.cohorts?.[0]?.id || 'cohort-primary',
      name: (cs.cohortName || 'الدفعة الأولى').trim(),
      status: cs.status || 'active',
      startDay: cs.startDay || 18,
      startMonth: cs.startMonth || 7,
      startYear: cs.startYear || 1448,
      endDay: cs.endDay || 15,
      endMonth: cs.endMonth || 8,
      endYear: cs.endYear || cs.startYear || 1448,
      weeksCount: cs.weeksCount || 4,
      customCycleSpan: cleanedCycleSpan,
      earlyPrice: trackForm.subscriptionFee.autoPricing?.earlyRegistration?.price ?? 50,
      generalPrice: trackForm.subscriptionFee.autoPricing?.generalRegistration?.price ?? 60
    };
    const mergedCohorts = effectiveCohortMode
      ? cs.cohorts && cs.cohorts.length > 0
        ? cs.cohorts.map((item, idx) => (idx === 0 ? { ...item, ...primaryCohortEntry } : item))
        : [primaryCohortEntry]
      : undefined;

    const criteriaList = trackForm.systemRules.masteryGuide?.unifiedCriteria || [];
    const listenItem = criteriaList.find(c => c.id === 'crit-listen' || c.title.includes('استماع'));
    const reciteItem = criteriaList.find(c => c.id === 'crit-recite' || c.title.includes('نظراً'));
    const repeatItem = criteriaList.find(c => c.id === 'crit-repeat' || c.title.includes('تكرار'));

    const normalizedPayload: Partial<Track> = {
      ...trackForm,
      isCohortMode: effectiveCohortMode,
      ...(effectiveCohortMode
        ? {
            partnerMode: trackForm.partnerMode || 'flexible',
            cohortSettings: {
              ...cs,
              cohorts: mergedCohorts
            }
          }
        : {}),
      logoUrl: trackForm.logoUrl || '',
      textLogo: trackForm.logoUrl ? '' : cleanedTextLogo,
      logoText: trackForm.logoUrl ? '' : cleanedTextLogo,
      icon: normalizeEntityIcon(trackForm.icon, '📖'),
      subscriptionFee: {
        ...trackForm.subscriptionFee,
        customCycleSpan: cleanedCycleSpan,
        autoPricing: {
          ...trackForm.subscriptionFee.autoPricing,
          enabled: effectiveCohortMode ? Boolean(trackForm.subscriptionFee.autoPricing?.enabled) : false,
          customCycleSpan: cleanedCycleSpan
        }
      },
      systemRules: (() => {
        const cleanedCustomReqs = (trackForm.systemRules.customRequirements || [])
          .map(r => ({ ...r, title: (r.title || '').trim() }))
          .filter(r => r.title.length > 0);
        const earlyRule = cleanedCustomReqs.find(
          r => r.systemKey === 'earlyPreparation' || r.id === 'rule-early-prep'
        );
        const thursdayRule = cleanedCustomReqs.find(
          r => r.systemKey === 'thursdayChallenges' || r.id === 'rule-thursday-challenges'
        );
        return {
          ...trackForm.systemRules,
          ...(effectiveCohortMode
            ? {
                earlyPreparation: earlyRule ? earlyRule.enabled : false,
                thursdayChallenges: thursdayRule ? thursdayRule.enabled : false,
                customRequirements: cleanedCustomReqs,
                workflowRulesInitialized: true
              }
            : {}),
          atqiniHomeworkRequired: effectiveCohortMode ? false : trackForm.systemRules.atqiniHomeworkRequired,
          masteryGuide: {
            ...trackForm.systemRules.masteryGuide,
            unifiedCriteria: criteriaList,
            listenToReciterTimes: listenItem?.count || trackForm.systemRules.masteryGuide?.listenToReciterTimes || 5,
            reciteLookingTimes: reciteItem?.count || trackForm.systemRules.masteryGuide?.reciteLookingTimes || 5,
            masteryRepetitionTimes: repeatItem?.count || trackForm.systemRules.masteryGuide?.masteryRepetitionTimes || 10
          }
        };
      })()
    };
    try {
      if (editingTrack) {
        await updateTrack(editingTrack.id, normalizedPayload);
      } else {
        const created = await createTrack(normalizedPayload);
        setSelectedTrackId(created.id);
        setGlobalSelectedTrackId(created.id);
      }
      setTrackModalOpen(false);
    } catch (error: any) {
      showToast(error?.message || 'تعذر حفظ المسار. تحققي من الاتصال ثم أعيدي المحاولة.', 'error');
    }
  };

  const handleOpenCircleModal = (circle?: Circle) => {
    const defaultTrackId = currentTrack?.id || (hasGlobalTrackFilter ? (globalSelectedTrackId || '') : (activeTracks[0]?.id || tracks[0]?.id || ''));
    const defaultTrackObj = tracks.find(t => t.id === defaultTrackId);
    const defaultCohorts = getTrackCohorts(defaultTrackObj);
    const defaultCohortId = selectedCohortId || defaultCohorts[0]?.id || '';
    if (circle) {
      const cTrack = tracks.find(t => t.id === (circle.trackId || defaultTrackId));
      const cCohorts = getTrackCohorts(cTrack);
      setEditingCircle(circle);
      setCircleForm({
        name: circle.name,
        trackId: circle.trackId || defaultTrackId,
        icon: normalizeEntityIcon(circle.icon, '📖'),
        teacherId: circle.teacherId,
        supervisorId: circle.supervisorId,
        maxStudents: circle.maxStudents || 15,
        scheduleDays: circle.scheduleDays || ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
        weeklyExamDay: circle.weeklyExamDay || 'saturday',
        cohortId: circle.cohortId || cCohorts[0]?.id || '',
        cohortStatus: circle.cohortStatus || cohortStatusTab || 'active',
        startTime: circle.startTime || '16:00',
        endTime: circle.endTime || '18:00',
        earlyPrepCutoffTime: circle.earlyPrepCutoffTime || '15:45'
      });
    } else {
      setEditingCircle(null);
      setCircleForm({
        name: '',
        trackId: defaultTrackId,
        icon: '📖',
        teacherId: teachers[0]?.id || '',
        supervisorId: supervisors[0]?.id || '',
        maxStudents: 15,
        scheduleDays: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
        weeklyExamDay: 'saturday',
        cohortId: defaultCohortId,
        cohortStatus: cohortStatusTab || 'active',
        startTime: '16:00',
        endTime: '18:00',
        earlyPrepCutoffTime: '15:45'
      });
    }
    setCircleModalOpen(true);
  };

  const handleSaveCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!circleForm.name.trim()) return;
    const teacher = users.find(u => u.id === circleForm.teacherId);
    const supervisor = users.find(u => u.id === circleForm.supervisorId);

    const trackId = circleForm.trackId || currentTrack?.id || (hasGlobalTrackFilter ? (globalSelectedTrackId || '') : (activeTracks[0]?.id || tracks[0]?.id || 't-1'));
    const targetTrackObj = tracks.find(t => t.id === trackId);
    const targetCohorts = getTrackCohorts(targetTrackObj);
    const matchedCohort = targetCohorts.find(c => c.id === circleForm.cohortId);

    const payload = {
      ...circleForm,
      icon: normalizeEntityIcon(circleForm.icon, '📖'),
      trackId,
      ...(isSaqaaTrack(targetTrackObj)
        ? {
            cohortId: matchedCohort?.id || circleForm.cohortId || targetCohorts[0]?.id,
            cohortStatus: matchedCohort?.status || circleForm.cohortStatus || 'active',
            cohortLabel: matchedCohort?.name || targetCohorts[0]?.name
          }
        : {}),
      teacherName: teacher ? teacher.name : 'غير محدد',
      supervisorName: supervisor ? supervisor.name : 'غير محدد'
    };

    if (editingCircle) {
      await updateCircle(editingCircle.id, payload);
    } else {
      await createCircle(payload);
    }
    setSelectedTrackId(trackId);
    setGlobalSelectedTrackId(trackId);
    setCircleModalOpen(false);
  };

  const confirmDeleteCircle = (circle: Circle, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const studentsInCircle = students.filter(s => s.circleId === circle.id && s.status === 'active').length;
    setConfirmDelete({
      open: true,
      type: 'circle',
      id: circle.id,
      name: circle.name,
      studentsCount: studentsInCircle
    });
  };

  const confirmDeleteTrack = (track: Track) => {
    const studentsInTrack = students.filter(s => s.trackId === track.id && s.status === 'active').length;
    setConfirmDelete({
      open: true,
      type: 'track',
      id: track.id,
      name: track.name,
      studentsCount: studentsInTrack
    });
  };

  const isPlanEligibleForCircleArchive = (plan: MonthlyPlan, circle: Circle): boolean => {
    if (plan.status === 'archived' || Boolean(plan.isArchived)) return false;
    const targetTrack = tracks.find(t => t.id === circle.trackId);
    if (plan.circleId) {
      const planCircle = circles.find(c => c.id === plan.circleId);
      if (planCircle && planCircle.trackId !== circle.trackId) return false;
      if (plan.circleId !== circle.id) return false;
    }
    const resolvedPlanTrackId = plan.trackId || circles.find(c => c.id === plan.circleId)?.trackId;
    if (resolvedPlanTrackId !== circle.trackId) return false;

    const combinedText = `${plan.title || ''} ${plan.hijriMonth || ''}`.trim();
    if (isMishkatTrack(targetTrack)) {
      if (
        combinedText.includes('سقاء الغيم') ||
        combinedText.includes('سقاء') ||
        combinedText.includes('إتقان') ||
        combinedText.includes('اتقان')
      ) {
        return false;
      }
    } else if (isSaqaaTrack(targetTrack)) {
      if (
        combinedText.includes('مشكاة') ||
        combinedText.includes('إتقان') ||
        combinedText.includes('اتقان')
      ) {
        return false;
      }
    } else if (targetTrack) {
      if (combinedText.includes('سقاء الغيم') || combinedText.includes('مشكاة الغيم')) {
        return false;
      }
    }
    return true;
  };

  const openCascadeArchiveModal = (circle: Circle, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const nowHijri = getHijriParts();
    const eligiblePlans = monthlyPlans.filter(p => isPlanEligibleForCircleArchive(p, circle));
    const activeTrackPlan =
      eligiblePlans.find(p => p.circleId === circle.id) || eligiblePlans[0];
    const fallbackMonthIdx = nowHijri.day <= 10
      ? (nowHijri.month === 1 ? 12 : nowHijri.month - 1)
      : nowHijri.month;
    const fallbackYear = nowHijri.day <= 10 && nowHijri.month === 1
      ? nowHijri.year - 1
      : nowHijri.year;

    const defaultMonth = activeTrackPlan
      ? resolveCanonicalHijriMonthName(activeTrackPlan.hijriMonth || activeTrackPlan.title, fallbackMonthIdx)
      : CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, fallbackMonthIdx - 1))];
    const defaultYear = activeTrackPlan?.hijriYear
      ? (toWesternDigits(activeTrackPlan.hijriYear).replace(/[^\d]/g, '') || String(fallbackYear))
      : String(fallbackYear);

    const circleTrack = tracks.find(t => t.id === circle.trackId);
    const isMishkat = isMishkatTrack(circleTrack);
    const rangeStart = (activeTrackPlan?.startDateHijri || '').trim();
    const rangeEnd = (activeTrackPlan?.endDateHijri || '').trim();
    const defaultStartText = rangeStart
      ? (rangeStart.includes('14') ? rangeStart : `${rangeStart} ${defaultYear}هـ`)
      : `٥ ${defaultMonth} ${defaultYear}هـ`;
    const defaultEndText = rangeEnd
      ? (rangeEnd.includes('14') ? rangeEnd : `${rangeEnd} ${defaultYear}هـ`)
      : `١ ${CANONICAL_HIJRI_MONTHS[Math.min(11, Math.max(0, CANONICAL_HIJRI_MONTHS.indexOf(defaultMonth as any) + 1))]} ${defaultYear}هـ`;

    setCascadeArchiveMonth(defaultMonth);
    setCascadeArchiveYear(defaultYear);
    setCascadeArchivePlanId(activeTrackPlan?.id || '');
    setCascadeArchiveAll(true);
    setCascadeArchiveCreateBatch(isMishkat);
    setCascadeArchiveBatchName(`دفعة ${defaultMonth} ${toArabicDigits(defaultYear)}هـ`);
    setCascadeArchiveStartHijri(defaultStartText);
    setCascadeArchiveEndHijri(defaultEndText);
    setCascadeArchiveTarget(circle);
  };

  const cascadeArchivePreview = React.useMemo(() => {
    if (!cascadeArchiveTarget) return null;
    const derivedRangeLabel = formatHijriDateRangeLabel(cascadeArchiveStartHijri, cascadeArchiveEndHijri);
    const targetTrack = tracks.find(t => t.id === cascadeArchiveTarget.trackId);
    return computeCircleCascadeTargets(
      cascadeArchiveTarget,
      {
        hijriMonthName: cascadeArchiveMonth,
        hijriYear: cascadeArchiveYear,
        cycleLabel: derivedRangeLabel || undefined,
        startDateHijri: cascadeArchiveStartHijri || undefined,
        endDateHijri: cascadeArchiveEndHijri || undefined,
        targetPlanId: cascadeArchivePlanId || undefined,
        isMishkatCircle: isMishkatTrack(targetTrack),
        isSaqaaCircle: isSaqaaTrack(targetTrack)
      },
      {
        students,
        monthlyPlans,
        monthlyExams,
        atqiniAssignments,
        challenges,
        dailyRecords,
        attendanceRecords
      }
    );
  }, [
    cascadeArchiveTarget,
    cascadeArchiveMonth,
    cascadeArchiveYear,
    cascadeArchiveStartHijri,
    cascadeArchiveEndHijri,
    cascadeArchivePlanId,
    tracks,
    students,
    monthlyPlans,
    monthlyExams,
    atqiniAssignments,
    challenges,
    dailyRecords,
    attendanceRecords
  ]);

  const handleConfirmCascadeArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cascadeArchiveTarget || isCascadeSubmitting) return;
    setIsCascadeSubmitting(true);
    try {
      const targetId = cascadeArchiveTarget.id;
      const derivedRangeLabel = formatHijriDateRangeLabel(cascadeArchiveStartHijri, cascadeArchiveEndHijri);
      const circleTrack = tracks.find(t => t.id === cascadeArchiveTarget.trackId);
      const isMishkat = isMishkatTrack(circleTrack);
      await cascadeArchiveCircle(targetId, {
        hijriMonthName: cascadeArchiveMonth,
        hijriYear: cascadeArchiveYear,
        cycleLabel: derivedRangeLabel || undefined,
        startDateHijri: cascadeArchiveStartHijri || undefined,
        endDateHijri: cascadeArchiveEndHijri || undefined,
        targetPlanId: cascadeArchivePlanId || undefined,
        cascadeAll: cascadeArchiveAll,
        batchArchive: isMishkat
          ? {
              createBatchRecord: cascadeArchiveCreateBatch,
              batchName: cascadeArchiveBatchName.trim() || undefined,
              startDateHijri: cascadeArchiveStartHijri.trim() || undefined,
              endDateHijri: cascadeArchiveEndHijri.trim() || undefined,
              cycleLabel: derivedRangeLabel || undefined
            }
          : undefined
      });
      if (selectedCircleId === targetId) {
        setSelectedCircleId(null);
      }
      setCircleModalOpen(false);
      setCascadeArchiveTarget(null);
    } finally {
      setIsCascadeSubmitting(false);
    }
  };

  const handleConfirmCascadeRestore = async (restoreLinked: boolean) => {
    if (!cascadeRestoreTarget || isCascadeSubmitting) return;
    setIsCascadeSubmitting(true);
    try {
      await cascadeRestoreCircle(cascadeRestoreTarget.id, { restoreLinked });
      setCascadeRestoreTarget(null);
    } finally {
      setIsCascadeSubmitting(false);
    }
  };

  const executeConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'circle') {
      await archiveCircle(confirmDelete.id);
      if (selectedCircleId === confirmDelete.id) {
        setSelectedCircleId(null);
      }
      setCircleModalOpen(false);
    } else if (confirmDelete.type === 'track') {
      await archiveTrack(confirmDelete.id);
      const remainingTracks = activeTracks.filter(t => t.id !== confirmDelete.id);
      if (remainingTracks.length > 0) {
        setSelectedTrackId(remainingTracks[0].id);
      }
      setTrackModalOpen(false);
    }
    setConfirmDelete(null);
  };

  const executePermanentDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'circle') {
      await deleteCircle(confirmDelete.id);
      if (selectedCircleId === confirmDelete.id) {
        setSelectedCircleId(null);
      }
      setCircleModalOpen(false);
    } else if (confirmDelete.type === 'track') {
      await deleteTrack(confirmDelete.id);
      const remainingTracks = activeTracks.filter(t => t.id !== confirmDelete.id);
      if (remainingTracks.length > 0) {
        setSelectedTrackId(remainingTracks[0].id);
      }
      setTrackModalOpen(false);
    }
    setConfirmDelete(null);
  };

  const activeCircle = selectedCircleId ? circles.find(c => c.id === selectedCircleId) : null;
  const activeCircleStudents = activeCircle
    ? deduplicateStudentsByName(
        students.filter(s => {
          if (s.circleId !== activeCircle.id) return false;
          if (isMishkatTrack(currentTrack)) {
            return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
          }
          return !isStudentEffectivelyArchived(s, circles, tracks);
        })
      )
    : [];
  const archivedCircleStudents = activeCircle
    ? students.filter(s => s.circleId === activeCircle.id && isStudentEffectivelyArchived(s, circles, tracks))
    : [];

  return (
    <div className="space-y-6">

      {/* Header and Track Selector Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Layers className="w-5 h-5 text-[#8E5364]" />
            <h2 className="text-xl font-bold text-stone-900 font-quran">
              {isMishkatGlobalFilter ? 'الحلقات — مشكاة الغيم' : 'المسارات والحلقات القرآنية'}
            </h2>
          </div>
          <p className="text-xs text-stone-500">
            {isMishkatGlobalFilter
              ? 'إدارة حلقات مشكاة الغيم وتوزيع الطالبات وأرشفة واستعادة الحلقات'
              : 'إدارة مسارات الحفظ المعتمدة، والحلقات الفرعية، وتوزيع الطالبات وحذف أو أرشفة واستعادة الحلقات'}
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {(displayedArchivedTracks.length > 0 || archivedTrackCircles.length > 0) && (
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              title={showArchived ? 'إخفاء الأرشيف' : 'عرض المحذوف والمؤرشف'}
              aria-label={showArchived ? 'إخفاء الأرشيف' : 'عرض المحذوف والمؤرشف'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition border cursor-pointer active:scale-95 shrink-0 ${
                showArchived
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-white hover:bg-stone-50 text-theme-primary border-stone-200'
              }`}
            >
              <Archive className="w-4 h-4" />
            </button>
          )}

          {hasFullAccess(currentUser) && !isMishkatGlobalFilter && (
            <button
              type="button"
              onClick={() => handleOpenTrackModal()}
              title="إضافة مسار جديد"
              aria-label="إضافة مسار جديد"
              className="w-10 h-10 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-xl flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleOpenCircleModal()}
            title="إضافة حلقة جديدة"
            aria-label="إضافة حلقة جديدة"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition cursor-pointer active:scale-95 shrink-0"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Track Selection Tabs (hidden when a specific track is selected in the top bar) */}
      {!hasGlobalTrackFilter && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {displayedActiveTracks.map((track) => (
            <button
              key={track.id}
              onClick={() => { 
                setSelectedTrackId(track.id); 
                setSelectedCircleId(null); 
                setSelectedCohortId(null);
                setGlobalSelectedTrackId(track.id);
              }}
              className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
                selectedTrackId === track.id
                  ? 'bg-[#8E5364] text-white shadow-xs'
                  : 'bg-white text-stone-700 hover:bg-[#FAF6F2] border border-[#E8DFD8]'
              }`}
            >
              <RenderEntityIcon
                icon={track.icon}
                className="text-sm"
                sproutClassName={`w-4 h-4 ${selectedTrackId === track.id ? 'text-white' : 'text-[#96503E]'}`}
                inverted={selectedTrackId === track.id}
              />
              <span>{(track.name || '').replace(/[🪴🤎]/g, '').trim()}</span>
              {track.logoUrl ? (
                <img
                  src={track.logoUrl}
                  alt={track.name}
                  className="w-5 h-5 rounded-md object-contain bg-white p-0.5 border border-stone-200 shrink-0"
                />
              ) : (track.textLogo || track.logoText)?.trim() ? (
                <RenderEntityIcon
                  icon={(track.textLogo || track.logoText || '').trim()}
                  inverted={selectedTrackId === track.id}
                />
              ) : null}
              <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                selectedTrackId === track.id ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
              }`}>
                {circles.filter(c => c.trackId === track.id && !c.isArchived).length} حلقات
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Track Overview Card */}
      {currentTrack && (
        <div className="bg-white p-6 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div className="flex items-start gap-3">
              {currentTrack.logoUrl ? (
                <div className="w-12 h-12 rounded-2xl bg-white border border-stone-200 shadow-2xs p-1 flex items-center justify-center shrink-0">
                  <img src={currentTrack.logoUrl} alt={currentTrack.name} className="w-full h-full object-contain" />
                </div>
              ) : (currentTrack.textLogo || currentTrack.logoText)?.trim() ? (
                <div className="min-w-12 h-12 px-2.5 rounded-2xl bg-[#FAF0F3] border border-[#E8D5D8] flex items-center justify-center gap-1.5 text-xl shrink-0">
                  <RenderEntityIcon
                    icon={currentTrack.icon}
                    className="text-xl"
                    sproutClassName="w-5 h-5 text-[#96503E]"
                    fallback="lucide-book"
                  />
                  <RenderEntityIcon icon={(currentTrack.textLogo || currentTrack.logoText || '').trim()} />
                </div>
              ) : (
                <div className="min-w-12 h-12 px-2.5 rounded-2xl bg-[#FAF0F3] border border-[#E8D5D8] flex items-center justify-center text-xl shrink-0">
                  <RenderEntityIcon
                    icon={currentTrack.icon}
                    className="text-xl"
                    sproutClassName="w-6 h-6 text-[#96503E]"
                    fallback="lucide-book"
                  />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-bold text-stone-900">{(currentTrack.name || '').replace(/[🪴🤎]/g, '').trim()}</h3>
                  {(currentTrack.textLogo || currentTrack.logoText)?.trim() && (
                    <RenderEntityIcon icon={(currentTrack.textLogo || currentTrack.logoText || '').trim()} />
                  )}
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#EBF3EE] text-[#2D5A43] font-semibold">
                    {currentTrack.code}
                  </span>
                  {currentTrack.isArchived && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold">
                      مسار مؤرشف
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 mt-1 max-w-2xl leading-relaxed">
                  {currentTrack.description || 'لا يوجد وصف مضاف لهذا المسار.'}
                </p>
              </div>
            </div>

            <div className="flex flex-nowrap items-center gap-2 shrink-0 self-start sm:self-auto">
              {/* زر الانتقال إلى قسم المعلمات والمشرفات */}
              <button
                type="button"
                onClick={() => onNavigateToSection('staff')}
                title="المعلمات والمشرفات"
                aria-label="المعلمات والمشرفات"
                className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
              >
                <Users className="w-4 h-4" />
              </button>

              {/* زر الدخول لصفحة دليل الإتقان ومعايير المسار */}
              <button
                type="button"
                onClick={() => onNavigateToTrackDetail ? onNavigateToTrackDetail(currentTrack.id) : setSelectedTrackDetailId(currentTrack.id)}
                title="دليل الإتقان والمعايير"
                aria-label="دليل الإتقان والمعايير"
                className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
              >
                <BookOpen className="w-4 h-4" />
              </button>

              {hasFullAccess(currentUser) && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenTrackModal(currentTrack)}
                    title="تعديل المسار"
                    aria-label="تعديل المسار"
                    className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
                  >
                    <Edit className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => confirmDeleteTrack(currentTrack)}
                    title="حذف المسار"
                    aria-label="حذف المسار"
                    className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Track Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div
              onClick={() => onNavigateToSection('students')}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF6F2] border border-[#EFE8E2] transition cursor-pointer group shadow-2xs"
              title="انقري للانتقال إلى شؤون الطالبات"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>إجمالي الطالبات</span>
                <ChevronLeft className="w-3 h-3 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-stone-900 group-hover:text-[#8E5364] transition">
                <span className="privacy-count-digit">{trackStudents.length}</span>
              </div>
            </div>
            <div
              onClick={() => setSelectedCircleId(null)}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF6F2] border border-[#EFE8E2] transition cursor-pointer group shadow-2xs"
              title="عرض كافة الحلقات النشطة"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>عدد الحلقات النشطة</span>
                <ChevronLeft className="w-3 h-3 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-[#8E5364]">
                <span className="privacy-count-digit">{trackCircles.length}</span>
              </div>
            </div>
            <div
              onClick={() => onNavigateToSection('staff')}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF0F3] border border-[#EFE8E2] hover:border-[#8E5364]/40 transition cursor-pointer group shadow-2xs"
              title="انقري للانتقال إلى قسم وسجل المعلمات والمشرفات 👩‍🏫"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>الكادر التعليمي</span>
                <ChevronLeft className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-stone-900 group-hover:text-[#8E5364] transition">
                <span className="privacy-count-digit">{new Set(trackCircles.map(c => c.teacherId)).size}</span> معلمات
              </div>
              <div className="text-[10px] text-[#8E5364] font-bold mt-1 group-hover:underline flex items-center justify-center gap-0.5">
                <span>سجل المعلمات والمشرفات</span>
                <span>←</span>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2]">
              <div className="text-xs text-stone-600 mb-1">متوسط إنجاز المسار</div>
              <div className="text-xl font-extrabold text-[#2D5A43]">
                <span className="privacy-score-digit">
                  {trackStudents.length > 0
                    ? Math.round(trackStudents.reduce((acc, s) => acc + (allStudentScores[s.id]?.finalPercentage || 0), 0) / trackStudents.length)
                    : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saqaa Al-Ghaym Cohort Filter Tabs & Cohort Cards (ONLY when Saqaa track is active) */}
      {isCurrentSaqaa && (
        <div className="bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: 'active', label: 'الدفعات النشطة' },
                  { id: 'previous', label: 'الدفعات السابقة' },
                  { id: 'archived', label: 'الدفعات المؤرشفة' }
                ] as const
              ).map(tab => {
                const count = currentTrackCohorts.filter(c => (c.status || 'active') === tab.id).length;
                const activeTabBtn = cohortStatusTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCohortStatusTab(tab.id);
                      setSelectedCohortId(null);
                      setSelectedCircleId(null);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      activeTabBtn
                        ? 'bg-theme-primary text-white shadow-2xs'
                        : 'bg-[#FAF6F2] text-stone-700 hover:bg-[#F2ECE6] border border-[#E8DFD8]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      activeTabBtn ? 'bg-white/20 text-white' : 'bg-white text-stone-600'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasFullAccess(currentUser) && currentTrack && (
              <button
                type="button"
                onClick={() => handleOpenTrackModal(currentTrack)}
                className="px-3 py-2 rounded-xl bg-[#FDF6F2] hover:bg-theme-primary text-theme-primary hover:text-white border border-[#E5C3B3] text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إدارة وإضافة الدفعات</span>
              </button>
            )}
          </div>

          {filteredTrackCohorts.length === 0 ? (
            <div className="p-5 rounded-2xl bg-[#FCFAF8] border border-dashed border-[#E2D5CC] text-center text-xs text-stone-500">
              لا توجد دفعات ضمن هذا التصنيف حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredTrackCohorts.map((cohort, idx) => {
                const isSelectedCohort = selectedCohortId === cohort.id;
                const cohortCirclesCount = allTrackCircles.filter(circle => {
                  if (circle.cohortId) return circle.cohortId === cohort.id;
                  return idx === 0 && cohortStatusTab === 'active';
                }).length;
                const spanLabel =
                  cohort.customCycleSpan ||
                  formatCohortCycleSpan({
                    cohortName: cohort.name,
                    startDay: cohort.startDay,
                    startMonth: cohort.startMonth,
                    startYear: cohort.startYear,
                    endDay: cohort.endDay,
                    endMonth: cohort.endMonth,
                    endYear: cohort.endYear
                  });
                return (
                  <button
                    key={cohort.id}
                    type="button"
                    onClick={() => {
                      setSelectedCohortId(isSelectedCohort ? null : cohort.id);
                      setSelectedCircleId(null);
                    }}
                    className={`p-4 rounded-2xl border text-right transition cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelectedCohort
                        ? 'bg-[#FCF7F9] border-theme-primary ring-2 ring-theme-primary/20 shadow-xs'
                        : 'bg-[#FCFAF8] border-[#E8DFD8] hover:border-theme-primary/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-stone-900">{cohort.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isSelectedCohort ? 'bg-theme-primary text-white' : 'bg-white text-theme-primary border border-[#E5C3B3]'
                      }`}>
                        {cohortCirclesCount} حلقات
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-theme-primary">{spanLabel}</div>
                    <div className="flex items-center justify-between text-[10px] text-stone-500 pt-1 border-t border-stone-200/60">
                      <span>المدة: {toArabicDigits(cohort.weeksCount || 4)} أسابيع</span>
                      <span>
                        {cohort.earlyPrice ?? 50} / {cohort.generalPrice ?? 60} ﷼
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Circles Grid Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
              <span>الحلقات التابعة للمسار ({trackCircles.length})</span>
            </h3>
            <span className="text-xs text-stone-400">
              انقري على الحلقة لعرض سجلها وتفاصيل طالباتها أو تعديلها وحذفها
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToSection('staff')}
            className="self-start sm:self-auto px-3.5 py-1.5 bg-[#FAF0F3] hover:bg-[#8E5364] text-[#8E5364] hover:text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-[#8E5364]/20 cursor-pointer shadow-2xs active:scale-95"
            title="الانتقال إلى سجل المعلمات والمشرفات"
          >
            <Users className="w-3.5 h-3.5" />
            <span>الوصول إلى قسم المعلمات والمشرفات</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {trackCircles.length === 0 ? (
          <div className="bg-white p-8 rounded-3xl border border-stone-200 text-center space-y-3">
            <div className="flex justify-center">
              <FolderOpen className="w-10 h-10 text-[#96503E]/40 stroke-[1.5]" />
            </div>
            <h4 className="font-bold text-stone-700 text-sm">لا توجد حلقات نشطة في هذا المسار</h4>
            <p className="text-xs text-stone-400 max-w-sm mx-auto">
              يمكنك إنشاء حلقة جديدة وتعيين المعلمة والمشرفة وتحديد جدول الأيام وساعة التحضير
            </p>
            <button
              onClick={() => handleOpenCircleModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#8E5364] text-white rounded-xl text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة حلقة الآن</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trackCircles.map((circle) => {
              const cStudents = deduplicateStudentsByName(
                students.filter(s => {
                  if (s.circleId !== circle.id) return false;
                  if (isMishkatTrack(currentTrack)) {
                    return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
                  }
                  return s.status === 'active' && !s.archived;
                })
              );
              const isSelected = selectedCircleId === circle.id;
              const avgCircleScore = cStudents.length > 0
                ? Math.round(cStudents.reduce((acc, s) => acc + (allStudentScores[s.id]?.finalPercentage || 0), 0) / cStudents.length)
                : 0;

              return (
                <div
                  key={circle.id}
                  onClick={() => setSelectedCircleId(isSelected ? null : circle.id)}
                  className={`p-5 rounded-3xl border transition-all cursor-pointer relative ${
                    isSelected
                      ? 'bg-[#FCF7F9] border-[#D4A5B3] ring-2 ring-[#8E5364]/20 shadow-sm'
                      : 'bg-white border-[#E8DFD8] hover:border-[#CDBEB5] shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="min-w-10 h-10 px-1.5 rounded-2xl bg-[#FAF6F2] border border-[#E8DFD8] flex items-center justify-center shrink-0">
                        <RenderEntityIcon
                          icon={circle.icon}
                          className="text-2xl"
                          sproutClassName="w-5 h-5 text-[#96503E]"
                        />
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-bold text-stone-900 text-base">{(circle.name || '').replace(/[🪴🤎]/g, '').trim()}</h4>
                          {currentTrack?.logoUrl ? (
                            <img
                              src={currentTrack.logoUrl}
                              alt={currentTrack.name}
                              className="w-5 h-5 rounded-md object-contain bg-white p-0.5 border border-stone-200 shrink-0"
                            />
                          ) : (currentTrack?.textLogo || currentTrack?.logoText)?.trim() ? (
                            <RenderEntityIcon icon={(currentTrack?.textLogo || currentTrack?.logoText || '').trim()} />
                          ) : currentTrack && isTextLogoIcon(currentTrack.icon) ? (
                            <RenderEntityIcon icon={currentTrack.icon} />
                          ) : null}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          المعلمة: <strong className="text-stone-700">{circle.teacherName}</strong>
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#EBF3EE] text-[#2D5A43]">
                      <span className="privacy-score-digit">{avgCircleScore}</span>%
                    </span>
                  </div>

                  <div className="space-y-2 text-xs text-stone-600 mb-4">
                    <div className="flex justify-between text-[11px]">
                      <span>استيعاب الحلقة:</span>
                      <span className="font-semibold text-stone-800">
                        <span className="privacy-count-digit">{cStudents.length}</span> / {circle.maxStudents} طالبة
                      </span>
                    </div>
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: '#F6EFEA' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, (cStudents.length / circle.maxStudents) * 100)}%`,
                          backgroundColor: '#9A5643'
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-stone-400 pt-1">
                      <span>المشرفة: {circle.supervisorName}</span>
                      <span>{circle.scheduleDays.join('، ')}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-stone-400">
                      <span>الوقت: {circle.startTime} - {circle.endTime}</span>
                      <span className="text-amber-700 font-medium">التحضير: حتى {circle.earlyPrepCutoffTime}</span>
                    </div>
                    {isSaqaaTrack(currentTrack) && (
                      <div className="flex items-center justify-between text-[11px] pt-1 text-theme-primary font-bold">
                        <span>الاختبار والتسميع الأسبوعي:</span>
                        <span>{resolveWeeklyExamDayLabel(circle.weeklyExamDay)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-stone-100">
                    <div className="flex items-center gap-1.5 flex-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenCircleModal(circle);
                        }}
                        className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                        title="تعديل الحلقة"
                        aria-label="تعديل الحلقة"
                      >
                        <Edit className="w-3.5 h-3.5 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => openCascadeArchiveModal(circle, e)}
                        className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                        title="أرشفة الحلقة وإغلاق الشهر الهجري"
                        aria-label="أرشفة الحلقة وإغلاق الشهر الهجري"
                      >
                        <Archive className="w-3.5 h-3.5 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => confirmDeleteCircle(circle, e)}
                        className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                        title="حذف الحلقة"
                        aria-label="حذف الحلقة"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>

                    <span className="text-xs text-[#8E5364] font-bold flex items-center gap-1">
                      <span>{isSelected ? 'إغلاق التفاصيل' : 'فتح سجل الحلقة'}</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Archived Items Section (Visibly listed at bottom when archived items exist & showArchived is enabled) */}
      {showArchived && (archivedTrackCircles.length > 0 || displayedArchivedTracks.length > 0) && (
        <div className="bg-[#FAF7F4] p-5 rounded-3xl border border-dashed border-[#D4C4B7] space-y-4 animate-in fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold text-stone-800 text-sm flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#9A5643]" />
              <span>
                {isMishkatGlobalFilter || isMishkatTrack(currentTrack)
                  ? `سجل الحلقات المؤرشفة (المحفوظة بأمان) (${archivedTrackCircles.length})`
                  : 'سجل الحلقات والمسارات المؤرشفة (المحفوظة بأمان)'}
              </span>
            </h4>
            <span className="text-[11px] text-stone-500">
              جميع سجلات الطالبات والدرجات محفوظة ويمكن استعادتها فوراً
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {archivedTrackCircles.map(c => {
              const linkedBatch = (settings?.mishkatBatches || []).find(
                b => b.status === 'archived' && (b.id === c.batchId || (b.circleIds || []).includes(c.id))
              );
              const enrolledCount = students.filter(s => s.circleId === c.id).length;
              return (
                <div key={c.id} className="p-4 bg-white rounded-2xl border border-[#E8DFD8] flex items-center justify-between gap-3 shadow-2xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <RenderEntityIcon icon={c.icon} className="text-base" sproutClassName="w-4 h-4 text-[#96503E]" />
                      <strong className="text-xs text-stone-900">{c.name}</strong>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">
                        حلقة مؤرشفة
                      </span>
                      {linkedBatch && (
                        <span className="text-[10px] bg-[#FBF4F6] text-[#8E5364] border border-[#E7D4DA] px-2 py-0.5 rounded-full font-bold">
                          {linkedBatch.name}
                        </span>
                      )}
                      {c.archivedCycleLabel && (
                        <span className="text-[10px] bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] px-2 py-0.5 rounded-full font-bold">
                          دورة: {c.archivedCycleLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-1 flex items-center gap-2 flex-wrap">
                      <span>المعلمة: {c.teacherName}</span>
                      <span>•</span>
                      <span>{enrolledCount} طالبة</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCascadeRestoreTarget(c)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEDDF] text-[#2D5A43] text-xs font-bold rounded-xl transition cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة الحلقة</span>
                  </button>
                </div>
              );
            })}

              {displayedArchivedTracks.map(t => (
                <div key={t.id} className="p-4 bg-white rounded-2xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <RenderEntityIcon icon={t.icon} className="text-base" sproutClassName="w-4 h-4 text-[#96503E]" />
                      <strong className="text-xs text-stone-800">{t.name}</strong>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">مسار مؤرشف</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1">{t.code}</div>
                  </div>
                  <button
                    onClick={() => restoreTrack(t.id)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEDDF] text-[#2D5A43] text-xs font-bold rounded-xl transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة المسار</span>
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Selected Circle Detailed Workspace */}
      {activeCircle && (
        <div className="bg-white p-6 rounded-3xl border border-[#8E5364]/30 shadow-md space-y-6 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <RenderEntityIcon icon={activeCircle.icon} className="text-2xl" sproutClassName="w-6 h-6 text-[#96503E]" />
                <h3 className="text-lg font-bold text-stone-900">
                  سجل حلقة {activeCircle.name}
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                المعلمة: <strong>{activeCircle.teacherName}</strong> • المشرفة: <strong>{activeCircle.supervisorName}</strong> • الأيام: <strong>{activeCircle.scheduleDays.join('، ')}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onNavigateToSection('attendance')}
                className="px-3 py-1.5 bg-[#EBF3EE] text-[#2D5A43] rounded-xl text-xs font-bold hover:bg-[#DCEADA] transition"
              >
                رصد الحضور
              </button>
              <button
                onClick={() => onNavigateToSection('recitation')}
                className="px-3 py-1.5 bg-[#F6EEF1] text-[#8E5364] rounded-xl text-xs font-bold hover:bg-[#EBDDE2] transition"
              >
                جلسة التسميع اليومي
              </button>
              <button
                type="button"
                onClick={() => handleOpenCircleModal(activeCircle)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="تعديل الحلقة"
                aria-label="تعديل الحلقة"
              >
                <Edit className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={(e) => openCascadeArchiveModal(activeCircle, e)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="أرشفة الحلقة وإغلاق الشهر الهجري"
                aria-label="أرشفة الحلقة وإغلاق الشهر الهجري"
              >
                <Archive className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={(e) => confirmDeleteCircle(activeCircle, e)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="حذف الحلقة"
                aria-label="حذف الحلقة"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {/* Students in Circle Table + Dedicated Archive Tab */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCircleStudentTab('active')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    circleStudentTab === 'active'
                      ? 'bg-[#8E5364] text-white shadow-2xs'
                      : 'bg-[#FAF7F5] text-stone-600 hover:bg-stone-200/70 border border-stone-200'
                  }`}
                >
                  طالبات الحلقة المسجلات ({activeCircleStudents.length} / {activeCircle.maxStudents})
                </button>
                <button
                  type="button"
                  onClick={() => setCircleStudentTab('archived')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                    circleStudentTab === 'archived'
                      ? 'bg-[#7B3F30] text-white shadow-2xs'
                      : 'bg-[#F6EFEA] text-[#7B3F30] hover:bg-[#EDE0D6] border border-[#DFCEBF]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>الأرشيف / المؤرشفات ({archivedCircleStudents.length})</span>
                </button>
              </div>
              <button
                onClick={() => onNavigateToSection('students')}
                className="text-xs text-[#8E5364] font-bold hover:underline"
              >
                إدارة الطالبات وتوزيع الحلقات ←
              </button>
            </div>

            {circleStudentTab === 'archived' ? (
              archivedCircleStudents.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-[#DFCEBF] bg-[#FCFAF8]">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-[#F6EFEA] text-[#7B3F30] border-b border-[#DFCEBF]">
                        <th className="p-3">#</th>
                        <th className="p-3">كود الطالبة</th>
                        <th className="p-3">اسم الطالبة</th>
                        <th className="p-3">حالة الانقطاع / السبب</th>
                        <th className="p-3">الحفظ المحفوظ</th>
                        <th className="p-3">المعدل التراكمي</th>
                        <th className="p-3 text-center">استعادة وملف الإنجاز</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE6DE]">
                      {archivedCircleStudents.map((st, idx) => {
                        const score = allStudentScores[st.id];
                        return (
                          <tr key={st.id} className="hover:bg-[#FAF5F0] transition">
                            <td className="p-3 font-semibold text-stone-400">{idx + 1}</td>
                            <td className="p-3 font-mono text-[11px] text-stone-500">
                              <span className="privacy-phone">{st.code}</span>
                            </td>
                            <td className="p-3 font-bold text-stone-900">
                              <span className="privacy-student-name">{st.name}</span>
                            </td>
                            <td className="p-3">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[11px] font-bold">
                                <AlertTriangle className="w-3.5 h-3.5 text-[#9A5643]" />
                                <span>تجاوزت حد الغياب (منقطعة)</span>
                              </span>
                              {st.archivedReason && (
                                <div className="text-[10px] text-[#9A5643] mt-0.5">{st.archivedReason}</div>
                              )}
                            </td>
                            <td className="p-3 font-semibold text-stone-700">
                              {score?.newMemorizationPagesDone ?? 0} / {score?.newMemorizationPagesTarget ?? 0} ص
                            </td>
                            <td className="p-3 font-extrabold text-sm text-[#7B3F30]">
                              {score?.finalPercentage ?? 100}%
                            </td>
                            <td className="p-3 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerStudentTelegramAlert({
                                      studentName: st.name,
                                      circleName: activeCircle?.name || 'الحلقة القرآنية',
                                      absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                      telegramUsername: st.telegramUsername,
                                      showToast
                                    })
                                  }
                                  className="px-2.5 py-1.5 bg-[#FDF6F2] hover:bg-[#9A5643] text-[#9A5643] hover:text-white border border-[#E5C3B3] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>تنبيه تيليجرام</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => restoreStudent(st.id)}
                                  className="px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEADA] text-[#2D5A43] border border-[#B8D8C5] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>إلغاء الأرشفة واستعادة للحلقة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectStudent(st.id)}
                                  className="px-2.5 py-1.5 bg-[#8E5364] text-white rounded-lg text-[11px] font-semibold hover:bg-[#744251] transition cursor-pointer"
                                >
                                  ملف الإنجاز
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCopyModal(st)}
                                  className="p-1.5 text-stone-500 hover:text-[#9A5643] rounded-lg hover:bg-[#FAF6F2] transition cursor-pointer"
                                  title="نسخ الطالبة إلى مسار وحلقة أخرى"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-stone-500 bg-[#FAF7F5] rounded-2xl border border-dashed border-[#DFCEBF]">
                  لا توجد طالبات مؤرشفات في هذه الحلقة حالياً.
                </div>
              )
            ) : activeCircleStudents.length > 0 ? (
              <div className="overflow-x-auto rounded-2xl border border-stone-100">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F5] text-stone-600 border-b border-stone-200">
                      <th className="p-3">#</th>
                      <th className="p-3">كود الطالبة</th>
                      <th className="p-3">اسم الطالبة</th>
                      <th className="p-3">الرفيقة المعتمدة</th>
                      <th className="p-3">الحفظ المنجز</th>
                      <th className="p-3">نسبة الحضور</th>
                      <th className="p-3">المعدل التراكمي</th>
                      <th className="p-3">التقدير الحالي</th>
                      <th className="p-3 text-center">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {activeCircleStudents.map((st, idx) => {
                      const score = allStudentScores[st.id];
                      return (
                        <tr key={st.id} className="hover:bg-[#FAF7F9] transition">
                          <td className="p-3 font-semibold text-stone-400">{idx + 1}</td>
                          <td className="p-3 font-mono text-[11px] text-stone-500">
                            <span className="privacy-phone">{st.code}</span>
                          </td>
                          <td className="p-3 font-bold text-stone-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="privacy-student-name">{st.name}</span>
                              {(score?.absentUnexcusedCount ?? 0) >= 3 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 text-[#9A5643]" />
                                  <span>تجاوزت حد الغياب (منقطعة)</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-stone-600">
                            {st.partnerStudentName ? (
                              <span className="inline-flex items-center gap-1 bg-[#F5ECE8] text-[#7A4B37] px-2 py-0.5 rounded-full text-[11px]">
                                <HeartHandshake className="w-3 h-3 text-[#9A5643]" />
                                <span className="privacy-student-name">{st.partnerStudentName}</span>
                              </span>
                            ) : (
                              <span className="text-stone-300 text-[11px]">غير معينة</span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="font-semibold text-stone-700">
                              {score?.newMemorizationPagesDone} / {score?.newMemorizationPagesTarget} ص
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="font-semibold text-[#2D5A43]">{score?.attendanceRate}%</span>
                          </td>
                          <td className="p-3">
                            <span className="font-extrabold text-sm text-stone-900">
                              {score?.finalPercentage}%
                            </span>
                          </td>
                          <td className="p-3">
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white inline-block"
                              style={{ backgroundColor: score?.gradeColor || '#2D5A43' }}
                            >
                              {score?.gradeLabel} (#{score?.rankInCircle})
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                              {(score?.absentUnexcusedCount ?? 0) >= 3 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerStudentTelegramAlert({
                                      studentName: st.name,
                                      circleName: activeCircle?.name || 'الحلقة القرآنية',
                                      absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                      telegramUsername: st.telegramUsername,
                                      showToast
                                    })
                                  }
                                  className="px-2.5 py-1 bg-[#FDF6F2] hover:bg-[#9A5643] text-[#9A5643] hover:text-white border border-[#E5C3B3] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>تنبيه تيليجرام</span>
                                </button>
                              )}
                              <button
                                onClick={() => onSelectStudent(st.id)}
                                className="px-3 py-1 bg-[#8E5364] text-white rounded-lg text-[11px] font-semibold hover:bg-[#744251] transition cursor-pointer"
                              >
                                ملف الإنجاز
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenCopyModal(st)}
                                className="p-1.5 text-stone-500 hover:text-[#9A5643] rounded-lg hover:bg-[#FAF6F2] transition cursor-pointer"
                                title="نسخ الطالبة إلى مسار وحلقة أخرى"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => archiveStudent(st.id, 'نقل إلى قسم المؤرشفات')}
                                className="px-2.5 py-1 bg-[#F6EFEA] hover:bg-[#7B3F30] text-[#7B3F30] hover:text-white border border-[#DFCEBF] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                title="نقل إلى قسم المؤرشفات"
                              >
                                <Archive className="w-3 h-3" />
                                <span>نقل إلى قسم المؤرشفات</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-stone-400 bg-stone-50 rounded-2xl">
                لا توجد طالبات مسجلات في هذه الحلقة بعد.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Deletion / Archiving */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-[60] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-[#E8DFD8] space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-stone-900 text-sm font-quran truncate">
                    أرشفة أو حذف «{confirmDelete.name}»
                  </h3>
                  {Boolean(confirmDelete.studentsCount) && (
                    <span className="inline-block text-[10px] font-bold text-stone-500 mt-0.5">
                      {confirmDelete.studentsCount} طالبة مسجلة
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="text-stone-400 hover:text-stone-600 cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 text-stone-600 text-xs rounded-xl hover:bg-stone-100 font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmDelete}
                className="px-4 py-2 bg-[#FAF6F2] hover:bg-[#EFEAE5] text-[#8E5364] border border-[#E2D5CC] text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{confirmDelete.type === 'circle' ? 'أرشفة الحلقة' : 'أرشفة المسار'}</span>
              </button>
              <button
                type="button"
                onClick={executePermanentDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف نهائي</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Track Modal */}
      {trackModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3 border-b border-stone-100 pb-2">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                {editingTrack ? 'تعديل بيانات المسار' : 'إضافة مسار قرآني جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTrack} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">اسم المسار</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: مسار إتقان وضبط المتشابهات"
                  value={trackForm.name}
                  onChange={e => {
                    const nextName = e.target.value;
                    const isSaqaaName = nextName.includes('سقاء الغيم');
                    setTrackForm(prev => ({
                      ...prev,
                      name: nextName,
                      isCohortMode: isSaqaaName ? true : prev.isCohortMode,
                      subscriptionFee: isSaqaaName
                        ? {
                            ...prev.subscriptionFee,
                            autoPricing: {
                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                              enabled: true
                            }
                          }
                        : prev.subscriptionFee
                    }));
                  }}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">رمز المسار الكودي</label>
                <input
                  type="text"
                  placeholder="مثال: MG-MUT"
                  value={trackForm.code}
                  onChange={e => setTrackForm({ ...trackForm, code: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>

              {/* خانة وصف ونبذة عن المسار المضافة والمحسنة */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-stone-700">وصف المسار وأهدافه</label>
                <textarea
                  rows={3}
                  placeholder="اكتبي هنا نبذة تعريفية عن المسار، أهدافه، والفئة المستهدفة..."
                  value={trackForm.description}
                  onChange={e => setTrackForm({ ...trackForm, description: e.target.value })}
                  className="w-full p-2.5 border border-stone-200 rounded-xl text-xs leading-relaxed focus:ring-2 focus:ring-[#8E5364] resize-none"
                />
              </div>

              {/* Track Icon & Emoji Picker */}
              <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-700">
                      أيقونة وإيموجي المسار:
                    </label>
                    <span className="text-[11px] text-stone-500">
                      تظهر في رأس المسار، وبطاقات الحلقات، وقوائم التبديل
                    </span>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#8E5364]/30 shadow-xs flex items-center justify-center text-2xl">
                    <RenderEntityIcon
                      icon={trackForm.icon || '📖'}
                      className="text-2xl"
                      sproutClassName="w-5 h-5 text-[#96503E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-8 gap-1.5 p-2 bg-white rounded-xl border border-stone-200 max-h-36 overflow-y-auto">
                  {TRACK_EMOJIS.map((emoji) => {
                    const isSelected = trackForm.icon === emoji;

                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setTrackForm(prev => ({ ...prev, icon: emoji }))}
                        className={`h-8 w-8 rounded-lg flex items-center justify-center text-lg transition cursor-pointer hover:scale-115 active:scale-90 ${
                          isSelected
                            ? 'bg-[#8E5364] text-white ring-2 ring-[#8E5364] shadow-xs'
                            : 'hover:bg-stone-100 text-stone-800'
                        }`}
                        title={emoji === '🪴' ? 'نبتة 🪴' : emoji === '🌱' ? 'فسيلة 🌱' : emoji === '🌿' ? 'ريحان 🌿' : emoji}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1 text-xs text-stone-600">
                  <span>أو اكتبي رمزاً مخصصاً:</span>
                  <input
                    type="text"
                    maxLength={8}
                    value={trackForm.icon}
                    onChange={e => setTrackForm(prev => ({ ...prev, icon: e.target.value }))}
                    placeholder="🪴"
                    className="w-20 px-2 py-1 text-center border border-stone-200 rounded-lg text-sm bg-white font-bold"
                  />
                </div>
              </div>

              {/* Track Logo Upload & Custom Text Logo */}
              <div className="p-3 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-stone-700">شعار أو صورة المسار:</label>
                  {(trackForm.logoUrl || trackForm.textLogo.trim()) && (
                    <button
                      type="button"
                      onClick={() => setTrackForm(prev => ({ ...prev, logoUrl: '', textLogo: '' }))}
                      className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                    >
                      إزالة الشعار
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <label className="px-3 py-1.5 bg-white border border-stone-300 hover:border-theme-primary rounded-xl text-xs font-bold text-stone-700 cursor-pointer flex items-center gap-1.5 shadow-2xs transition">
                    <span>رفع شعار المسار من الجهاز 🖼️</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleTrackLogoUpload}
                      className="hidden"
                    />
                  </label>

                  {trackForm.logoUrl && (
                    <img
                      src={trackForm.logoUrl}
                      alt="شعار المسار"
                      className="w-8 h-8 rounded-lg object-contain border border-stone-200 bg-white p-0.5"
                    />
                  )}

                  {!trackForm.logoUrl && trackForm.textLogo.trim() && (
                    <RenderEntityIcon icon={trackForm.textLogo.trim()} />
                  )}
                </div>

                <div className="pt-2 border-t border-stone-200/70 space-y-1.5">
                  <label className="block text-[11px] font-bold text-stone-600">
                    أو اكتبي شعاراً نصياً للمسار:
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={trackForm.textLogo}
                    onChange={e =>
                      setTrackForm(prev => ({
                        ...prev,
                        textLogo: e.target.value,
                        logoUrl: e.target.value.trim() ? '' : prev.logoUrl
                      }))
                    }
                    placeholder="مثال: مشكاة الغيم"
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-theme-primary/30 focus:border-theme-primary"
                  />
                </div>
              </div>

              {/* رسوم الاشتراك المالي المستقل للمسار */}
              <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <CreditCard className="w-4 h-4 text-[#8E5364]" />
                  <span>رسوم الاشتراك المالي الخاصة بالمسار</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">مبلغ الاشتراك (ر.س) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={trackForm.subscriptionFee.amount}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        subscriptionFee: {
                          ...prev.subscriptionFee,
                          amount: Number(e.target.value) || 0
                        }
                      }))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">دورية التحصيل</label>
                    <select
                      value={trackForm.subscriptionFee.period}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        subscriptionFee: {
                          ...prev.subscriptionFee,
                          period: e.target.value as any
                        }
                      }))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                    >
                      <option value="monthly">شهرياً (لكل شهر هجري)</option>
                      <option value="term">فصلياً (لكل فصل دراسي)</option>
                      <option value="annual">سنوياً</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">ملاحظات وشروط رسوم المسار</label>
                  <input
                    type="text"
                    placeholder="مثال: يشمل الحقيبة ومتابعة التسميع اليومي والشهادة المعتمدة"
                    value={trackForm.subscriptionFee.notes || ''}
                    onChange={e => setTrackForm(prev => ({
                      ...prev,
                      subscriptionFee: {
                        ...prev.subscriptionFee,
                        notes: e.target.value
                      }
                    }))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white"
                  />
                </div>

                {/* وضع الدفعات المرنة والبطاقة اليومية (سقاء الغيم) — معزول تماماً عن بقية المسارات */}
                {(() => {
                  const isCohortModeActive = Boolean(trackForm.isCohortMode || (trackForm.name || '').includes('سقاء الغيم'));
                  const autoPricing = trackForm.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING;
                  const resolvedPreview = resolveTrackSubscriptionFee(
                    {
                      name: trackForm.name,
                      isCohortMode: isCohortModeActive,
                      subscriptionFee: trackForm.subscriptionFee
                    },
                    undefined,
                    trackForm.subscriptionFee.amount
                  );

                  return (
                    <div className="pt-2.5 mt-1 border-t border-stone-200/80 space-y-2.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isCohortModeActive}
                        onClick={() => {
                          const nextEnabled = !isCohortModeActive;
                          setTrackForm(prev => ({
                            ...prev,
                            isCohortMode: nextEnabled,
                            subscriptionFee: {
                              ...prev.subscriptionFee,
                              autoPricing: {
                                ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                enabled: nextEnabled
                              }
                            }
                          }));
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                          isCohortModeActive
                            ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                            : 'bg-white text-stone-700 border-stone-200 hover:border-theme-primary/50'
                        }`}
                      >
                        <span className="text-right">تفعيل وضع الدفعات المرنة والبطاقة اليومية (سقاء الغيم)</span>
                        <span
                          className={`w-8 h-4 rounded-full p-0.5 transition flex items-center shrink-0 ${
                            isCohortModeActive ? 'bg-white/30 justify-start' : 'bg-stone-200 justify-end'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-full bg-white shadow-xs block" />
                        </span>
                      </button>

                      {isCohortModeActive && (
                        <div className="space-y-3 p-3.5 bg-white rounded-2xl border border-[#E5C3B3] shadow-2xs">
                          {/* اسم الدفعة وحالتها */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-bold text-stone-700 mb-1">اسم الدفعة</label>
                              <input
                                type="text"
                                placeholder="مثال: الدفعة الأولى"
                                value={trackForm.cohortSettings.cohortName}
                                onChange={e => {
                                  const nextName = e.target.value;
                                  const nextSpan = formatCohortCycleSpan({
                                    cohortName: nextName,
                                    startDay: trackForm.cohortSettings.startDay,
                                    startMonth: trackForm.cohortSettings.startMonth,
                                    startYear: trackForm.cohortSettings.startYear,
                                    endDay: trackForm.cohortSettings.endDay,
                                    endMonth: trackForm.cohortSettings.endMonth,
                                    endYear: trackForm.cohortSettings.endYear
                                  });
                                  setTrackForm(prev => ({
                                    ...prev,
                                    cohortSettings: { ...prev.cohortSettings, cohortName: nextName },
                                    subscriptionFee: {
                                      ...prev.subscriptionFee,
                                      customCycleSpan: nextSpan,
                                      autoPricing: {
                                        ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                        customCycleSpan: nextSpan
                                      }
                                    }
                                  }));
                                }}
                                className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-[#FCFAF8] font-bold text-stone-800"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-stone-700 mb-1">تصنيف الدفعة</label>
                              <select
                                value={trackForm.cohortSettings.status}
                                onChange={e =>
                                  setTrackForm(prev => ({
                                    ...prev,
                                    cohortSettings: { ...prev.cohortSettings, status: e.target.value as CohortStatus }
                                  }))
                                }
                                className="w-full px-2.5 py-2 border border-stone-200 rounded-xl text-xs bg-[#FCFAF8] font-bold"
                              >
                                <option value="active">نشطة</option>
                                <option value="previous">سابقة</option>
                                <option value="archived">مؤرشفة</option>
                              </select>
                            </div>
                          </div>

                          {/* القوائم المنسدلة المنظمة لبداية ونهاية الدفعة (هجري) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                              <span className="block text-[11px] font-bold text-theme-primary">بداية الدفعة (هجري)</span>
                              <div className="grid grid-cols-3 gap-1.5">
                                <select
                                  value={trackForm.cohortSettings.startDay}
                                  onChange={e => {
                                    const val = Number(e.target.value) || 1;
                                    const nextSpan = formatCohortCycleSpan({
                                      cohortName: trackForm.cohortSettings.cohortName,
                                      startDay: val,
                                      startMonth: trackForm.cohortSettings.startMonth,
                                      startYear: trackForm.cohortSettings.startYear,
                                      endDay: trackForm.cohortSettings.endDay,
                                      endMonth: trackForm.cohortSettings.endMonth,
                                      endYear: trackForm.cohortSettings.endYear
                                    });
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, startDay: val },
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        customCycleSpan: nextSpan,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          customCycleSpan: nextSpan
                                        }
                                      }
                                    }));
                                  }}
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                >
                                  {Array.from({ length: 30 }, (_, i) => i + 1).map(d => (
                                    <option key={d} value={d}>{toArabicDigits(d)}</option>
                                  ))}
                                </select>
                                <select
                                  value={trackForm.cohortSettings.startMonth}
                                  onChange={e => {
                                    const val = Number(e.target.value) || 1;
                                    const nextSpan = formatCohortCycleSpan({
                                      cohortName: trackForm.cohortSettings.cohortName,
                                      startDay: trackForm.cohortSettings.startDay,
                                      startMonth: val,
                                      startYear: trackForm.cohortSettings.startYear,
                                      endDay: trackForm.cohortSettings.endDay,
                                      endMonth: trackForm.cohortSettings.endMonth,
                                      endYear: trackForm.cohortSettings.endYear
                                    });
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, startMonth: val },
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        customCycleSpan: nextSpan,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          customCycleSpan: nextSpan
                                        }
                                      }
                                    }));
                                  }}
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                >
                                  {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                                    <option key={m} value={idx + 1}>{m}</option>
                                  ))}
                                </select>
                                <select
                                  value={trackForm.cohortSettings.startYear}
                                  onChange={e => {
                                    const val = Number(e.target.value) || 1448;
                                    const nextSpan = formatCohortCycleSpan({
                                      cohortName: trackForm.cohortSettings.cohortName,
                                      startDay: trackForm.cohortSettings.startDay,
                                      startMonth: trackForm.cohortSettings.startMonth,
                                      startYear: val,
                                      endDay: trackForm.cohortSettings.endDay,
                                      endMonth: trackForm.cohortSettings.endMonth,
                                      endYear: val
                                    });
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, startYear: val, endYear: val },
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        customCycleSpan: nextSpan,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          customCycleSpan: nextSpan
                                        }
                                      }
                                    }));
                                  }}
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                >
                                  {[1447, 1448, 1449].map(y => (
                                    <option key={y} value={y}>{toArabicDigits(y)}</option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                              <span className="block text-[11px] font-bold text-theme-primary">نهاية الدفعة (هجري)</span>
                              <div className="grid grid-cols-3 gap-1.5">
                                <select
                                  value={trackForm.cohortSettings.endDay}
                                  onChange={e => {
                                    const val = Number(e.target.value) || 15;
                                    const nextSpan = formatCohortCycleSpan({
                                      cohortName: trackForm.cohortSettings.cohortName,
                                      startDay: trackForm.cohortSettings.startDay,
                                      startMonth: trackForm.cohortSettings.startMonth,
                                      startYear: trackForm.cohortSettings.startYear,
                                      endDay: val,
                                      endMonth: trackForm.cohortSettings.endMonth,
                                      endYear: trackForm.cohortSettings.endYear
                                    });
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, endDay: val },
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        customCycleSpan: nextSpan,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          customCycleSpan: nextSpan
                                        }
                                      }
                                    }));
                                  }}
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                >
                                  {Array.from({ length: 30 }, (_, i) => i + 1).map(d => (
                                    <option key={d} value={d}>{toArabicDigits(d)}</option>
                                  ))}
                                </select>
                                <select
                                  value={trackForm.cohortSettings.endMonth}
                                  onChange={e => {
                                    const val = Number(e.target.value) || 8;
                                    const nextSpan = formatCohortCycleSpan({
                                      cohortName: trackForm.cohortSettings.cohortName,
                                      startDay: trackForm.cohortSettings.startDay,
                                      startMonth: trackForm.cohortSettings.startMonth,
                                      startYear: trackForm.cohortSettings.startYear,
                                      endDay: trackForm.cohortSettings.endDay,
                                      endMonth: val,
                                      endYear: trackForm.cohortSettings.endYear
                                    });
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, endMonth: val },
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        customCycleSpan: nextSpan,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          customCycleSpan: nextSpan
                                        }
                                      }
                                    }));
                                  }}
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                >
                                  {CANONICAL_HIJRI_MONTHS.map((m, idx) => (
                                    <option key={m} value={idx + 1}>{m}</option>
                                  ))}
                                </select>
                                <select
                                  value={trackForm.cohortSettings.weeksCount}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      cohortSettings: { ...prev.cohortSettings, weeksCount: Number(e.target.value) || 4 }
                                    }))
                                  }
                                  className="px-2 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                                  title="عدد أسابيع الدفعة"
                                >
                                  {[3, 4, 5, 6, 8, 10, 12].map(w => (
                                    <option key={w} value={w}>{toArabicDigits(w)} أسابيع</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>

                          {/* المعاينة التلقائية المنسقة للدفعة */}
                          <div className="px-3 py-2 rounded-xl bg-[#FDF6F2] border border-[#E5C3B3] text-[11px] font-bold text-theme-primary flex items-center justify-between gap-2 flex-wrap">
                            <span>
                              {formatCohortCycleSpan({
                                cohortName: trackForm.cohortSettings.cohortName,
                                startDay: trackForm.cohortSettings.startDay,
                                startMonth: trackForm.cohortSettings.startMonth,
                                startYear: trackForm.cohortSettings.startYear,
                                endDay: trackForm.cohortSettings.endDay,
                                endMonth: trackForm.cohortSettings.endMonth,
                                endYear: trackForm.cohortSettings.endYear
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const cs = trackForm.cohortSettings;
                                const span = formatCohortCycleSpan({
                                  cohortName: cs.cohortName,
                                  startDay: cs.startDay,
                                  startMonth: cs.startMonth,
                                  startYear: cs.startYear,
                                  endDay: cs.endDay,
                                  endMonth: cs.endMonth,
                                  endYear: cs.endYear
                                });
                                const newCohort: TrackCohortItem = {
                                  id: `cohort-${Date.now()}`,
                                  name: (cs.cohortName || 'دفعة جديدة').trim(),
                                  status: cs.status || 'active',
                                  startDay: cs.startDay,
                                  startMonth: cs.startMonth,
                                  startYear: cs.startYear,
                                  endDay: cs.endDay,
                                  endMonth: cs.endMonth,
                                  endYear: cs.endYear,
                                  weeksCount: cs.weeksCount,
                                  customCycleSpan: span,
                                  earlyPrice: autoPricing.earlyRegistration.price,
                                  generalPrice: autoPricing.generalRegistration.price
                                };
                                setTrackForm(prev => ({
                                  ...prev,
                                  cohortSettings: {
                                    ...prev.cohortSettings,
                                    cohorts: [...(prev.cohortSettings.cohorts || []), newCohort]
                                  }
                                }));
                              }}
                              className="px-2.5 py-1 rounded-lg bg-theme-primary text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>حفظ كدفعة جديدة بالقائمة</span>
                            </button>
                          </div>

                          {trackForm.cohortSettings.cohorts.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <span className="block text-[10px] font-bold text-stone-500">الدفعات المسجلة بالمسار:</span>
                              <div className="space-y-1 max-h-32 overflow-y-auto">
                                {trackForm.cohortSettings.cohorts.map((ch, idx) => (
                                  <div key={ch.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#FCFAF8] border border-stone-200 text-[11px]">
                                    <span className="font-bold text-stone-800 truncate">{ch.customCycleSpan || ch.name}</span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <select
                                        value={ch.status}
                                        onChange={e =>
                                          setTrackForm(prev => ({
                                            ...prev,
                                            cohortSettings: {
                                              ...prev.cohortSettings,
                                              cohorts: prev.cohortSettings.cohorts.map((item, i) =>
                                                i === idx ? { ...item, status: e.target.value as CohortStatus } : item
                                              )
                                            }
                                          }))
                                        }
                                        className="px-1.5 py-0.5 border border-stone-200 rounded-lg text-[10px] bg-white font-bold"
                                      >
                                        <option value="active">نشطة</option>
                                        <option value="previous">سابقة</option>
                                        <option value="archived">مؤرشفة</option>
                                      </select>
                                      {trackForm.cohortSettings.cohorts.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setTrackForm(prev => ({
                                              ...prev,
                                              cohortSettings: {
                                                ...prev.cohortSettings,
                                                cohorts: prev.cohortSettings.cohorts.filter((_, i) => i !== idx)
                                              }
                                            }))
                                          }
                                          className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                          title="حذف الدفعة"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* نظام تعيين الرفيقة */}
                          <div className="pt-2 border-t border-stone-100 space-y-1.5">
                            <span className="block text-[11px] font-bold text-stone-700">نظام تعيين الرفيقة بالمسار</span>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setTrackForm(prev => ({ ...prev, partnerMode: 'flexible' }))}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                  trackForm.partnerMode !== 'mandatory'
                                    ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                                    : 'bg-[#FCFAF8] text-stone-700 border-stone-200'
                                }`}
                              >
                                مرن (من داخل أو خارج الدورة)
                              </button>
                              <button
                                type="button"
                                onClick={() => setTrackForm(prev => ({ ...prev, partnerMode: 'mandatory' }))}
                                className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                  trackForm.partnerMode === 'mandatory'
                                    ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                                    : 'bg-[#FCFAF8] text-stone-700 border-stone-200'
                                }`}
                              >
                                إلزامي (من داخل الدورة فقط)
                              </button>
                            </div>
                          </div>

                          {/* التسعير التلقائي حسب التاريخ الهجري */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[11px] font-bold">
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span>{resolvedPreview.statusBadge}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setTrackForm(prev => ({
                                  ...prev,
                                  subscriptionFee: {
                                    ...prev.subscriptionFee,
                                    autoPricing: {
                                      ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                      enabled: !autoPricing.enabled
                                    }
                                  }
                                }))
                              }
                              className={`text-[10px] font-bold px-2 py-1 rounded-lg border cursor-pointer transition ${
                                autoPricing.enabled
                                  ? 'bg-theme-primary text-white border-theme-primary'
                                  : 'bg-stone-50 text-stone-600 border-stone-200'
                              }`}
                            >
                              {autoPricing.enabled ? 'التسعير التلقائي: مفعّل' : 'التسعير التلقائي: متوقف'}
                            </button>
                          </div>

                          {autoPricing.enabled && (
                            <>
                              {/* الصف الأول: التسجيل المبكر */}
                              <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                                <span className="block text-[11px] font-bold text-theme-primary">
                                  التسجيل المبكر (هجري)
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">من يوم</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={30}
                                      value={autoPricing.earlyRegistration.startDay}
                                      onChange={e => {
                                        const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              earlyRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                                startDay: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">إلى يوم</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={30}
                                      value={autoPricing.earlyRegistration.endDay}
                                      onChange={e => {
                                        const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              earlyRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                                endDay: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">السعر ﷼</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={autoPricing.earlyRegistration.price}
                                      onChange={e => {
                                        const val = Math.max(0, Number(e.target.value) || 0);
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              earlyRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                                price: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center text-theme-primary"
                                    />
                                  </div>
                                </div>
                              </div>

                              {/* الصف الثاني: التسجيل العام */}
                              <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                                <span className="block text-[11px] font-bold text-stone-700">
                                  التسجيل العام (هجري)
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">من يوم</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={30}
                                      value={autoPricing.generalRegistration.startDay}
                                      onChange={e => {
                                        const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              generalRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                                startDay: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">إلى يوم</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={30}
                                      value={autoPricing.generalRegistration.endDay}
                                      onChange={e => {
                                        const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              generalRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                                endDay: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-500 mb-0.5">السعر ﷼</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={autoPricing.generalRegistration.price}
                                      onChange={e => {
                                        const val = Math.max(0, Number(e.target.value) || 0);
                                        setTrackForm(prev => ({
                                          ...prev,
                                          subscriptionFee: {
                                            ...prev.subscriptionFee,
                                            autoPricing: {
                                              ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                              generalRegistration: {
                                                ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                                price: val
                                              }
                                            }
                                          }
                                        }));
                                      }}
                                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center text-theme-primary"
                                    />
                                  </div>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* متطلبات الواجبات ونظام وسير عمل المسار */}
              {(() => {
                const isSaqaaModal = Boolean(trackForm.isCohortMode || (trackForm.name || '').includes('سقاء الغيم'));
                const criteriaList = trackForm.systemRules.masteryGuide?.unifiedCriteria || [];
                const customReqs = trackForm.systemRules.customRequirements || [];

                return (
                  <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                      <Sliders className="w-4 h-4 text-[#8E5364]" />
                      <span>متطلبات الواجبات وسير العمل بالمسار</span>
                    </div>

                    <div className="space-y-2 text-xs">
                      {!isSaqaaModal ? (
                        <>
                          <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                            <input
                              type="checkbox"
                              checked={trackForm.systemRules.atqiniHomeworkRequired}
                              onChange={e => setTrackForm(prev => ({
                                ...prev,
                                systemRules: {
                                  ...prev.systemRules,
                                  atqiniHomeworkRequired: e.target.checked
                                }
                              }))}
                              className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                            />
                            <span className="font-bold text-stone-700">اشتراط واجبات أتقني التجويدية لهذا المسار</span>
                          </label>

                          <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                            <input
                              type="checkbox"
                              checked={trackForm.systemRules.earlyPreparation}
                              onChange={e => setTrackForm(prev => ({
                                ...prev,
                                systemRules: {
                                  ...prev.systemRules,
                                  earlyPreparation: e.target.checked
                                }
                              }))}
                              className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                            />
                            <span className="font-bold text-stone-700">إلزامية بطاقة التحضير المبكر قبل بدء الحلقة</span>
                          </label>

                          <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                            <input
                              type="checkbox"
                              checked={trackForm.systemRules.thursdayChallenges}
                              onChange={e => setTrackForm(prev => ({
                                ...prev,
                                systemRules: {
                                  ...prev.systemRules,
                                  thursdayChallenges: e.target.checked
                                }
                              }))}
                              className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                            />
                            <span className="font-bold text-stone-700">تفعيل تحديات الخميس التنافسية والمراجعة الثنائية</span>
                          </label>
                        </>
                      ) : (
                        <>
                          {/* جميع بنود وضوابط سير العمل ديناميكية (تعديل نصي + تفعيل + حذف) */}
                          <div className="space-y-1.5">
                            {customReqs.map((req, idx) => (
                              <div key={req.id} className="flex items-center gap-1.5 p-2 bg-white rounded-xl border border-stone-200 focus-within:border-[#8E5364] transition">
                                <input
                                  type="checkbox"
                                  checked={req.enabled}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        customRequirements: (prev.systemRules.customRequirements || []).map((r, i) =>
                                          i === idx ? { ...r, enabled: e.target.checked } : r
                                        )
                                      }
                                    }))
                                  }
                                  className="rounded text-[#8E5364] focus:ring-[#8E5364] shrink-0 cursor-pointer"
                                />
                                <input
                                  type="text"
                                  value={req.title}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        customRequirements: (prev.systemRules.customRequirements || []).map((r, i) =>
                                          i === idx ? { ...r, title: e.target.value } : r
                                        )
                                      }
                                    }))
                                  }
                                  placeholder="أدخلي نص المتطلب..."
                                  className="flex-1 text-xs font-bold text-stone-700 bg-transparent outline-hidden min-w-0"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        customRequirements: (prev.systemRules.customRequirements || []).filter((_, i) => i !== idx)
                                      }
                                    }))
                                  }
                                  title="حذف البند"
                                  aria-label="حذف البند"
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}

                            <div className="flex items-center gap-1.5 pt-0.5">
                              <input
                                type="text"
                                value={newRuleTitle}
                                onChange={e => setNewRuleTitle(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (!newRuleTitle.trim()) return;
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        customRequirements: [
                                          ...(prev.systemRules.customRequirements || []),
                                          { id: `req-${Date.now()}`, title: newRuleTitle.trim(), enabled: true }
                                        ]
                                      }
                                    }));
                                    setNewRuleTitle('');
                                  }
                                }}
                                placeholder="أضيفي متطلباً أو قاعدة عمل جديدة..."
                                className="flex-1 px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white outline-hidden focus:border-[#8E5364]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (!newRuleTitle.trim()) return;
                                  setTrackForm(prev => ({
                                    ...prev,
                                    systemRules: {
                                      ...prev.systemRules,
                                      customRequirements: [
                                        ...(prev.systemRules.customRequirements || []),
                                        { id: `req-${Date.now()}`, title: newRuleTitle.trim(), enabled: true }
                                      ]
                                    }
                                  }));
                                  setNewRuleTitle('');
                                }}
                                title="إضافة متطلب"
                                className="w-8 h-8 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-stone-200/70">
                            <div>
                              <label className="block text-[11px] font-bold text-stone-600 mb-1">المراجعة التراكمية اليومية</label>
                              <input
                                type="text"
                                value={trackForm.systemRules.dailyCumulativeRevision || ''}
                                onChange={e =>
                                  setTrackForm(prev => ({
                                    ...prev,
                                    systemRules: { ...prev.systemRules, dailyCumulativeRevision: e.target.value }
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-stone-600 mb-1">التسميع والاختبار الأسبوعي</label>
                              <input
                                type="text"
                                value={trackForm.systemRules.weeklyExamRuleText || ''}
                                onChange={e =>
                                  setTrackForm(prev => ({
                                    ...prev,
                                    systemRules: { ...prev.systemRules, weeklyExamRuleText: e.target.value }
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                              />
                            </div>
                          </div>

                          {/* معايير دليل الإتقان المباشرة داخل نافذة المسار (إضافة / تعديل / حذف) */}
                          <div className="space-y-1.5 pt-2 border-t border-stone-200/70">
                            <span className="block text-[11px] font-bold text-theme-primary">معايير دليل الإتقان والضوابط (إضافة / تعديل / حذف)</span>
                            {criteriaList.map((crit, idx) => (
                              <div key={crit.id} className="flex items-center gap-1.5 p-2 bg-white rounded-xl border border-stone-200">
                                <input
                                  type="text"
                                  value={crit.title}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        masteryGuide: {
                                          ...prev.systemRules.masteryGuide,
                                          unifiedCriteria: (prev.systemRules.masteryGuide?.unifiedCriteria || []).map((c, i) =>
                                            i === idx ? { ...c, title: e.target.value } : c
                                          )
                                        }
                                      }
                                    }))
                                  }
                                  className="flex-1 text-xs font-bold bg-transparent outline-hidden"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  value={crit.count}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        masteryGuide: {
                                          ...prev.systemRules.masteryGuide,
                                          unifiedCriteria: (prev.systemRules.masteryGuide?.unifiedCriteria || []).map((c, i) =>
                                            i === idx ? { ...c, count: Math.max(1, Number(e.target.value) || 1) } : c
                                          )
                                        }
                                      }
                                    }))
                                  }
                                  className="w-12 px-1.5 py-1 border border-stone-200 rounded-lg text-center text-xs font-bold bg-[#FCFAF8]"
                                />
                                <input
                                  type="text"
                                  value={crit.unit}
                                  onChange={e =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        masteryGuide: {
                                          ...prev.systemRules.masteryGuide,
                                          unifiedCriteria: (prev.systemRules.masteryGuide?.unifiedCriteria || []).map((c, i) =>
                                            i === idx ? { ...c, unit: e.target.value } : c
                                          )
                                        }
                                      }
                                    }))
                                  }
                                  className="w-16 px-1.5 py-1 border border-stone-200 rounded-lg text-center text-[11px] font-bold bg-[#FCFAF8]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTrackForm(prev => ({
                                      ...prev,
                                      systemRules: {
                                        ...prev.systemRules,
                                        masteryGuide: {
                                          ...prev.systemRules.masteryGuide,
                                          unifiedCriteria: (prev.systemRules.masteryGuide?.unifiedCriteria || []).filter((_, i) => i !== idx)
                                        }
                                      }
                                    }))
                                  }
                                  title="حذف المعيار"
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={newCriterionTitle}
                                onChange={e => setNewCriterionTitle(e.target.value)}
                                placeholder="معيار جديد (مثال: ترديد مع القارئ...)"
                                className="flex-1 px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white outline-hidden"
                              />
                              <input
                                type="number"
                                min={1}
                                value={newCriterionCount}
                                onChange={e => setNewCriterionCount(Math.max(1, Number(e.target.value) || 1))}
                                className="w-12 px-1.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white text-center font-bold"
                              />
                              <input
                                type="text"
                                value={newCriterionUnit}
                                onChange={e => setNewCriterionUnit(e.target.value)}
                                className="w-14 px-1.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white text-center font-bold"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (!newCriterionTitle.trim()) return;
                                  setTrackForm(prev => ({
                                    ...prev,
                                    systemRules: {
                                      ...prev.systemRules,
                                      masteryGuide: {
                                        ...prev.systemRules.masteryGuide,
                                        unifiedCriteria: [
                                          ...(prev.systemRules.masteryGuide?.unifiedCriteria || []),
                                          {
                                            id: `crit-${Date.now()}`,
                                            title: newCriterionTitle.trim(),
                                            count: newCriterionCount || 1,
                                            unit: newCriterionUnit || 'مرات'
                                          }
                                        ]
                                      }
                                    }
                                  }));
                                  setNewCriterionTitle('');
                                }}
                                title="إضافة معيار"
                                className="w-8 h-8 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">تفاصيل آلية وسير العمل اليومية للمسار</label>
                      <textarea
                        rows={2}
                        placeholder="شرح الخطوات اليومية للتسميع والمراجعة والواجبات الخاصة بهذا المسار..."
                        value={trackForm.systemRules.detailedWorkflowText || ''}
                        onChange={e => setTrackForm(prev => ({
                          ...prev,
                          systemRules: {
                            ...prev.systemRules,
                            detailedWorkflowText: e.target.value
                          }
                        }))}
                        className="w-full p-2.5 border border-stone-200 rounded-xl text-xs bg-white resize-none"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Track Mastery Guide Shortcut */}
              {editingTrack && (
                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] flex items-center justify-between gap-3">
                  <div className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-theme-primary" />
                    <span>معايير دليل الإتقان وضوابط التسميع</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackModalOpen(false);
                      setSelectedTrackDetailId(editingTrack.id);
                    }}
                    title="تعديل المعايير"
                    aria-label="تعديل المعايير"
                    className="w-10 h-10 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white transition flex items-center justify-center shadow-2xs shrink-0 active:scale-95 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                {editingTrack && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrackModalOpen(false);
                      confirmDeleteTrack(editingTrack);
                    }}
                    title="حذف المسار"
                    aria-label="حذف المسار"
                    className="w-10 h-10 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                  </button>
                )}
                <div className="flex items-center gap-2 mr-auto">
                  <button
                    type="button"
                    onClick={() => setTrackModalOpen(false)}
                    className="px-4 py-2.5 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition active:scale-95 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold rounded-xl shadow-xs transition active:scale-95 cursor-pointer touch-manipulation"
                  >
                    حفظ المسار
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Circle Modal */}
      {circleModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                {editingCircle ? 'تعديل بيانات الحلقة' : 'إضافة حلقة جديدة للمسار'}
              </h3>
              <button onClick={() => setCircleModalOpen(false)} className="text-stone-400 hover:text-stone-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCircle} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">اسم الحلقة *</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: حلقة راسخات (٤)"
                    value={circleForm.name}
                    onChange={e => setCircleForm({ ...circleForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">المسار التابعة له *</label>
                  <select
                    value={circleForm.trackId}
                    onChange={e => setCircleForm({ ...circleForm, trackId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {displayedActiveTracks.map(t => (
                      <option key={t.id} value={t.id}>{(t.name || '').replace(/[🪴🤎]/g, '').trim()}</option>
                    ))}
                  </select>
                </div>
              </div>

              <CircleIconPicker
                selectedIcon={circleForm.icon || '📖'}
                onSelectIcon={(icon) => setCircleForm(prev => ({ ...prev, icon }))}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">معلمة الحلقة</label>
                  <select
                    value={circleForm.teacherId}
                    onChange={e => setCircleForm({ ...circleForm, teacherId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {teachers.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.title})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">مشرفة الحلقة</label>
                  <select
                    value={circleForm.supervisorId}
                    onChange={e => setCircleForm({ ...circleForm, supervisorId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {supervisors.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.title})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">الحد الأقصى للطالبات</label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={circleForm.maxStudents}
                    onChange={e => setCircleForm({ ...circleForm, maxStudents: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">وقت البدء</label>
                  <input
                    type="time"
                    value={circleForm.startTime}
                    onChange={e => setCircleForm({ ...circleForm, startTime: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">وقت الانتهاء</label>
                  <input
                    type="time"
                    value={circleForm.endTime}
                    onChange={e => setCircleForm({ ...circleForm, endTime: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  آخر موعد لقبول بطاقة التحضير المبكر (ساعة التحضير المبكر ⭐)
                </label>
                <input
                  type="time"
                  value={circleForm.earlyPrepCutoffTime}
                  onChange={e => setCircleForm({ ...circleForm, earlyPrepCutoffTime: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              {isSaqaaTrack(tracks.find(t => t.id === circleForm.trackId)) && (
                <div className="p-3 bg-[#FCFAF8] rounded-2xl border border-[#E5C3B3] space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-theme-primary mb-1">
                      الدفعة التابعة لها الحلقة (سقاء الغيم)
                    </label>
                    <select
                      value={circleForm.cohortId}
                      onChange={e => {
                        const targetT = tracks.find(t => t.id === circleForm.trackId);
                        const coh = getTrackCohorts(targetT).find(c => c.id === e.target.value);
                        setCircleForm(prev => ({
                          ...prev,
                          cohortId: e.target.value,
                          cohortStatus: coh?.status || prev.cohortStatus
                        }));
                      }}
                      className="w-full px-3 py-2 border border-[#E5C3B3] rounded-xl text-xs bg-white font-bold"
                    >
                      {getTrackCohorts(tracks.find(t => t.id === circleForm.trackId)).map(coh => (
                        <option key={coh.id} value={coh.id}>
                          {coh.customCycleSpan || coh.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-theme-primary">
                      يوم التسميع والاختبار الأسبوعي (سقاء الغيم)
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {WEEKLY_EXAM_DAY_OPTIONS.map(opt => {
                        const isSelected = (circleForm.weeklyExamDay || 'saturday') === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setCircleForm(prev => ({ ...prev, weeklyExamDay: opt.key }))}
                            className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              isSelected
                                ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:border-theme-primary/50'
                            }`}
                          >
                            {opt.buttonLabel}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={
                        WEEKLY_EXAM_DAY_OPTIONS.some(d => d.key === (circleForm.weeklyExamDay || 'saturday'))
                          ? ''
                          : (circleForm.weeklyExamDay || '')
                      }
                      onChange={e =>
                        setCircleForm(prev => ({
                          ...prev,
                          weeklyExamDay: e.target.value || 'saturday'
                        }))
                      }
                      placeholder="أو كتابة يوم مخصص (اختياري)..."
                      className="w-full px-3 py-1.5 border border-[#E5C3B3] rounded-xl text-xs bg-white text-stone-700 focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                {editingCircle && (
                  <button
                    type="button"
                    onClick={() => confirmDeleteCircle(editingCircle)}
                    title="أرشفة / حذف الحلقة"
                    aria-label="أرشفة / حذف الحلقة"
                    className="w-9 h-9 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 inline-flex items-center justify-center transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <div className="flex items-center gap-2 mr-auto">
                  <button
                    type="button"
                    onClick={() => setCircleModalOpen(false)}
                    className="px-4 py-2.5 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition active:scale-95 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    style={{ backgroundColor: settings.primaryColor || '#8E5364' }}
                    className="px-6 py-2.5 text-white text-xs font-bold rounded-xl shadow-xs transition hover:brightness-105 active:scale-95 cursor-pointer touch-manipulation"
                  >
                    حفظ
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mini Modal: Copy Student to Another Track & Circle */}
      {studentToCopy && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-xl border border-[#E8DFD8] space-y-4 text-right" dir="rtl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FAF6F2] border border-[#E5C3B3] text-[#9A5643] flex items-center justify-center">
                  <Copy className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm font-quran">
                    نسخ الطالبة إلى مسار آخر
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {studentToCopy.name} {studentToCopy.phone ? `• ${studentToCopy.phone}` : ''}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmCopyStudent} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  المسار الآخر المستهدف *
                </label>
                <select
                  value={copyTargetTrackId}
                  onChange={e => {
                    const nextTrackId = e.target.value;
                    const circlesInTrack = circles.filter(c => !c.isArchived && c.trackId === nextTrackId);
                    setCopyTargetTrackId(nextTrackId);
                    setCopyTargetCircleId(circlesInTrack[0]?.id || '');
                  }}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                >
                  {displayedActiveTracks.map(t => {
                    const currentCircle = circles.find(c => c.id === studentToCopy.circleId);
                    const isCurrentTrack = t.id === (studentToCopy.trackId || currentCircle?.trackId);
                    return (
                      <option key={t.id} value={t.id}>
                        {(t.name || '').replace(/[🪴🤎]/g, '').trim()}
                        {isCurrentTrack ? ' (المسار الحالي)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  الحلقة في المسار المستهدف *
                </label>
                <select
                  value={copyTargetCircleId}
                  onChange={e => setCopyTargetCircleId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                >
                  {circles
                    .filter(c => !c.isArchived && (!copyTargetTrackId || c.trackId === copyTargetTrackId))
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.teacherName})
                      </option>
                    ))}
                  {circles.filter(c => !c.isArchived && (!copyTargetTrackId || c.trackId === copyTargetTrackId)).length === 0 && (
                    <option value="">لا توجد حلقات نشطة في هذا المسار</option>
                  )}
                </select>
              </div>

              <div className="p-3 rounded-2xl bg-[#FAF6F2] border border-[#E8DFD8] text-[11px] text-stone-600 leading-relaxed">
                سيتم نسخ <strong>الاسم ورقم الجوال والملاحظات</strong> إلى المسار والحلقة المختارة مع <strong>تصفير الدرجات والحضور (0%)</strong> في المسار الجديد، وحفظها في السحابة مباشرة دون التأثير على سجلها الحالي.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setStudentToCopy(null)}
                  className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={!copyTargetTrackId || !copyTargetCircleId}
                  style={{ backgroundColor: settings.primaryColor || '#8E5364' }}
                  className="px-5 py-2 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition hover:brightness-105 cursor-pointer flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ وحفظ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cascade Archive Modal for Circle + Hijri Month */}
      {cascadeArchiveTarget && cascadeArchivePreview && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-[#E8DFD8] space-y-4 text-right" dir="rtl">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-theme-primary text-white flex items-center justify-center shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-base font-quran">
                    أرشفة الحلقة وإغلاق الشهر الهجري
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    الحلقة: <strong className="text-theme-primary">{cascadeArchiveTarget.name}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCascadeArchiveTarget(null)}
                className="text-stone-400 hover:text-stone-600 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCascadeArchive} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    الشهر الهجري المُراد إغلاقه *
                  </label>
                  <select
                    value={cascadeArchiveMonth}
                    onChange={e => setCascadeArchiveMonth(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E2D5CC] rounded-xl text-xs font-bold bg-white text-stone-800 focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                  >
                    {CANONICAL_HIJRI_MONTHS.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    السنة الهجرية *
                  </label>
                  <input
                    type="text"
                    value={cascadeArchiveYear}
                    onChange={e => setCascadeArchiveYear(toWesternDigits(e.target.value))}
                    placeholder="1448"
                    className="w-full px-3 py-2 border border-[#E2D5CC] rounded-xl text-xs font-bold bg-white text-center font-mono focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                  />
                </div>
              </div>

              {/* Optional specific plan selector strictly scoped to the target circle's track */}
              {(() => {
                const eligibleArchivePlans = monthlyPlans.filter(p =>
                  isPlanEligibleForCircleArchive(p, cascadeArchiveTarget)
                );
                if (eligibleArchivePlans.length === 0) return null;
                return (
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      الخطة الشهرية المرتبطة (اختياري)
                    </label>
                    <select
                      value={cascadeArchivePlanId}
                      onChange={e => setCascadeArchivePlanId(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E2D5CC] rounded-xl text-xs bg-white text-stone-800 focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                    >
                      <option value="">تحديد تلقائي حسب الشهر الهجري ({cascadeArchivePreview.cycleLabel})</option>
                      {eligibleArchivePlans.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.hijriMonth} {p.hijriYear})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}

              {isMishkatTrack(tracks.find(t => t.id === cascadeArchiveTarget.trackId)) && (
                <div className="p-3.5 rounded-2xl bg-[#FCF9F6] border border-[#E2D5CC] space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cascadeArchiveCreateBatch}
                      onChange={e => setCascadeArchiveCreateBatch(e.target.checked)}
                      className="mt-0.5 rounded accent-[#8E5364]"
                    />
                    <div>
                      <div className="text-xs font-bold text-stone-900">
                        حفظ الأرشفة كدفعة مكتملة ومجمدة في قسم «الدفعات»
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5">
                        تُحفظ الحلقة وطالباتها ودرجاتها ومدفوعاتها داخل الدفعة المحددة وتختفي تماماً من القوائم النشطة.
                      </div>
                    </div>
                  </label>

                  {cascadeArchiveCreateBatch && (
                    <div className="space-y-2.5 pt-1 border-t border-[#EFE7E0]">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          اسم الدفعة في الأرشيف (لدمج الحلقات المتعددة اكتبي نفس الاسم أو اختاريه)
                        </label>
                        <input
                          type="text"
                          value={cascadeArchiveBatchName}
                          onChange={e => setCascadeArchiveBatchName(e.target.value)}
                          placeholder="مثال: وللقرآن تبذل النفائس (22)"
                          className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                        />
                        {(settings?.mishkatBatches || []).filter(b => b.status === 'archived').length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {(settings?.mishkatBatches || [])
                              .filter(b => b.status === 'archived')
                              .slice(0, 4)
                              .map(b => (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() => {
                                    setCascadeArchiveBatchName(b.name);
                                    if (b.startDateHijri) setCascadeArchiveStartHijri(b.startDateHijri);
                                    if (b.endDateHijri) setCascadeArchiveEndHijri(b.endDateHijri);
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-white hover:bg-[#FAF6F2] text-[#8E5364] border border-[#E2D5CC] text-[10px] font-bold cursor-pointer"
                                >
                                  دمج مع: {b.name}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">تاريخ البداية الهجري</label>
                          <input
                            type="text"
                            value={cascadeArchiveStartHijri}
                            onChange={e => setCascadeArchiveStartHijri(e.target.value)}
                            placeholder="٥ جمادى الآخر ١٤٤٨هـ"
                            className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-stone-700 mb-1">تاريخ النهاية الهجري</label>
                          <input
                            type="text"
                            value={cascadeArchiveEndHijri}
                            onChange={e => setCascadeArchiveEndHijri(e.target.value)}
                            placeholder="١ رجب ١٤٤٨هـ"
                            className="w-full px-3 py-1.5 rounded-xl border border-[#E2D5CC] bg-white text-xs focus:outline-hidden focus:ring-2 focus:ring-theme-primary"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Toggle full cascade vs circle only */}
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FAF6F2] border border-[#E2D5CC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={cascadeArchiveAll}
                  onChange={e => setCascadeArchiveAll(e.target.checked)}
                  className="mt-0.5 rounded accent-[#8E5364]"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-stone-900">
                    أرشفة شاملة لكل سجلات فترة {cascadeArchivePreview.cycleLabel}
                  </div>
                  <div className="text-[11px] text-stone-600 leading-relaxed">
                    نقل الخطط والاختبارات والواجبات والتحديات إلى «المؤرشفة» وقفل سجلات التسميع والحضور لهذه الفترة دون حذف أي درجة أو ملف إنجاز.
                  </div>
                </div>
              </label>

              {/* Live preview counts */}
              <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2] space-y-2">
                <div className="text-[11px] font-bold text-stone-700">
                  ملخص ما سيتم أرشفته وحفظه بأمان ({cascadeArchivePreview.cycleLabel}):
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                    <span className="text-stone-600">الطالبات</span>
                    <strong className="text-theme-primary">{cascadeArchivePreview.studentsToArchive.length}</strong>
                  </div>
                  {cascadeArchiveAll && (
                    <>
                      <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                        <span className="text-stone-600">الخطط الشهرية</span>
                        <strong className="text-theme-primary">{cascadeArchivePreview.plansToArchive.length}</strong>
                      </div>
                      <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                        <span className="text-stone-600">الاختبارات</span>
                        <strong className="text-theme-primary">{cascadeArchivePreview.examsToArchive.length}</strong>
                      </div>
                      {!isSaqaaTrack(tracks.find(t => t.id === cascadeArchiveTarget.trackId)) && (
                        <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                          <span className="text-stone-600">واجبات أتقني</span>
                          <strong className="text-theme-primary">{cascadeArchivePreview.atqiniToArchive.length}</strong>
                        </div>
                      )}
                      <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                        <span className="text-stone-600">التحديات</span>
                        <strong className="text-theme-primary">{cascadeArchivePreview.challengesToArchive.length}</strong>
                      </div>
                      <div className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                        <span className="text-stone-600">سجلات مقفلة</span>
                        <strong className="text-theme-primary">
                          {cascadeArchivePreview.dailyRecordsToLock.length + cascadeArchivePreview.attendanceRecordsToLock.length}
                        </strong>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setCascadeArchiveTarget(null)}
                  className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isCascadeSubmitting}
                  className="px-5 py-2 bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{cascadeArchiveAll ? 'تأكيد الأرشفة الشاملة' : 'أرشفة الحلقة وطالباتها'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Click Cascade Restore Modal for Archived Circle */}
      {cascadeRestoreTarget && (() => {
        const meta = cascadeRestoreTarget.archivedCascadeMeta;
        const linkedPlansCount =
          meta?.planIds?.length ??
          monthlyPlans.filter(
            p =>
              p.archivedByCircleId === cascadeRestoreTarget.id ||
              Boolean(
                cascadeRestoreTarget.batchId &&
                  p.batchId === cascadeRestoreTarget.batchId &&
                  (!p.circleId || p.circleId === cascadeRestoreTarget.id) &&
                  (p.isArchived || p.status === 'archived')
              )
          ).length;
        const linkedExamsCount = meta?.examIds?.length ?? monthlyExams.filter(e => e.archivedByCircleId === cascadeRestoreTarget.id).length;
        const linkedAtqiniCount = meta?.atqiniIds?.length ?? atqiniAssignments.filter(a => a.archivedByCircleId === cascadeRestoreTarget.id).length;
        const linkedChallengesCount = meta?.challengeIds?.length ?? challenges.filter(ch => ch.archivedByCircleId === cascadeRestoreTarget.id).length;
        const linkedLogsCount =
          (meta?.dailyRecordIds?.length ?? dailyRecords.filter(r => r.archivedByCircleId === cascadeRestoreTarget.id).length) +
          (meta?.attendanceRecordIds?.length ?? attendanceRecords.filter(a => a.archivedByCircleId === cascadeRestoreTarget.id).length);
        const hasLinkedItems =
          linkedPlansCount + linkedExamsCount + linkedAtqiniCount + linkedChallengesCount + linkedLogsCount > 0;

        return (
          <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E8DFD8] space-y-4 text-right" dir="rtl">
              <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#EBF3EE] text-[#2D5A43] flex items-center justify-center shrink-0">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-stone-900 text-base font-quran">
                      استعادة الحلقة من الأرشيف
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {cascadeRestoreTarget.name}
                      {cascadeRestoreTarget.archivedCycleLabel ? ` • دورة ${cascadeRestoreTarget.archivedCycleLabel}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCascadeRestoreTarget(null)}
                  className="text-stone-400 hover:text-stone-600 cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {hasLinkedItems ? (
                <div className="p-3.5 rounded-2xl bg-[#FAF6F2] border border-[#E2D5CC] text-xs text-stone-700 space-y-1.5">
                  <p className="font-bold text-stone-900">
                    توجد سجلات شهرية مرتبطة بأرشفة هذه الحلقة:
                  </p>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    خطط: <strong>{linkedPlansCount}</strong> • اختبارات: <strong>{linkedExamsCount}</strong> • أتقني: <strong>{linkedAtqiniCount}</strong> • تحديات: <strong>{linkedChallengesCount}</strong> • سجلات يومية وحضور مقفلة: <strong>{linkedLogsCount}</strong>
                  </p>
                </div>
              ) : (
                <p className="text-xs text-stone-600 leading-relaxed">
                  سيتم استعادة الحلقة وطالباتها إلى القائمة النشطة فوراً.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setCascadeRestoreTarget(null)}
                  className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
                >
                  إلغاء
                </button>
                {hasLinkedItems && (
                  <button
                    type="button"
                    disabled={isCascadeSubmitting}
                    onClick={() => handleConfirmCascadeRestore(false)}
                    className="px-3.5 py-2 bg-[#FAF6F2] hover:bg-[#EFEAE5] text-stone-700 border border-[#E2D5CC] text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    استعادة الحلقة فقط
                  </button>
                )}
                <button
                  type="button"
                  disabled={isCascadeSubmitting}
                  onClick={() => handleConfirmCascadeRestore(true)}
                  className="px-5 py-2 bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{hasLinkedItems ? 'استعادة شاملة' : 'تأكيد الاستعادة'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
};
