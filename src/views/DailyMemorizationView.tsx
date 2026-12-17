import React, { useState, useMemo, useEffect } from 'react';
import { 
  BookOpen, Calendar, Clock, CheckCircle2, AlertCircle, 
  Search, Award, Edit3, X, Check, Sparkles, Plus, Minus,
  RotateCcw, Bookmark, ChevronLeft, Layers, Trash2, FileText, User,
  Zap, Trophy, ScrollText, XCircle, Unlock, Lock, Star, Settings, ClipboardCheck, AlertTriangle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { QURAN_SURAHS, SurahInfo } from '../data/quranData';
import {
  AttendanceRecord,
  defaultMasteryGuideConfig,
  CustomMasteryCriterion,
  MasteryGuideConfig,
  Student,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  AtqiniAssignment,
  StudentAtqiniSubmission,
  isSaqaaTrack,
  isMishkatTrack,
  deduplicateStudentsByName,
  resolveWeeklyExamDayIndex,
  resolveWeeklyExamDayLabel
} from '../types';
import { HijriDateNavigationBar, formatHijriDate, formatHijriShort, getHijriParts, getTodayISO, parseDateInput } from '../utils/hijriDate';
import { NOORANIA_LESSONS, isStudentDefaultNoorania, formatNooraniaRangeLabel, formatDailyStepLabel } from './MonthlyPlansView';
import {
  normalizeActiveTrackId,
  getTrackScopedCircles,
  getTrackScopedAtqini,
  resolveStudentTrackId,
  studentBelongsToTrack
} from '../services/trackScope';
import {
  resolveSaqaaDailyPageTarget,
  summarizeSaqaaDailyCardPages,
  summarizeDailyPageProgress
} from '../services/recitationProgress';

/**
 * دالة مساعدة لحساب عدد أوجه القرآن الكريم تقريبياً وبدقة
 * بناءً على رقم وبداية ونهاية السور والآيات
 */
export function calculatePortionPages(
  fromSurahNum: number,
  fromAyah: number,
  toSurahNum: number,
  toAyah: number
): number {
  if (!fromSurahNum || !toSurahNum) return 1;
  const s1 = QURAN_SURAHS.find(s => s.number === fromSurahNum);
  const s2 = QURAN_SURAHS.find(s => s.number === toSurahNum);
  if (!s1 || !s2) return 1;

  const getSurahEndPage = (num: number) => {
    const next = QURAN_SURAHS.find(s => s.number === num + 1);
    return next ? next.startPage : 604;
  };

  const s1EndPage = getSurahEndPage(fromSurahNum);
  const s1PagesTotal = Math.max(1, s1EndPage - s1.startPage);
  const clampedFromAyah = Math.max(1, Math.min(fromAyah || 1, s1.versesCount));

  if (fromSurahNum === toSurahNum) {
    const clampedToAyah = Math.max(clampedFromAyah, Math.min(toAyah || s1.versesCount, s1.versesCount));
    const versesSpan = clampedToAyah - clampedFromAyah + 1;
    const est = (versesSpan / s1.versesCount) * s1PagesTotal;
    const rounded = Math.round(est * 4) / 4;
    return Math.max(0.25, rounded);
  }

  if (fromSurahNum > toSurahNum) {
    return 1;
  }

  // عبر أكثر من سورة
  const s1RemVerses = s1.versesCount - clampedFromAyah + 1;
  const s1Pages = (s1RemVerses / s1.versesCount) * s1PagesTotal;

  let midPages = 0;
  for (let n = fromSurahNum + 1; n < toSurahNum; n++) {
    const mid = QURAN_SURAHS.find(s => s.number === n);
    if (mid) {
      midPages += Math.max(1, getSurahEndPage(n) - mid.startPage);
    }
  }

  const s2EndPage = getSurahEndPage(toSurahNum);
  const s2PagesTotal = Math.max(1, s2EndPage - s2.startPage);
  const clampedToAyah = Math.max(1, Math.min(toAyah || s2.versesCount, s2.versesCount));
  const s2Pages = (clampedToAyah / s2.versesCount) * s2PagesTotal;

  const total = s1Pages + midPages + s2Pages;
  return Math.max(0.25, Math.round(total * 4) / 4);
}

function formatPortionText(fromSurahNum: number, fromAyah: number, toSurahNum: number, toAyah: number): string {
  const s1 = QURAN_SURAHS.find(s => s.number === fromSurahNum);
  const s2 = QURAN_SURAHS.find(s => s.number === toSurahNum);
  if (!s1 || !s2) return '';
  if (fromSurahNum === toSurahNum) {
    return `سورة ${s1.name} (من آية ${fromAyah || 1} إلى آية ${toAyah || s1.versesCount})`;
  }
  return `من سورة ${s1.name} آية ${fromAyah || 1} إلى سورة ${s2.name} آية ${toAyah || s2.versesCount}`;
}

function formatPaceLabel(pages: number): string {
  return formatDailyStepLabel(pages);
}

/**
 * دالة حساب نهاية المقرر اليومي أو انتقال المقرر لليوم التالي تلقائياً حسب مقدار الأوجه اليومي
 */
function computeDailyPortionEnd(fromSurahNum: number, fromAyah: number, dailyPages: number): { toSurah: number; toAyah: number } {
  const s = QURAN_SURAHS.find(x => x.number === fromSurahNum);
  if (!s) return { toSurah: fromSurahNum, toAyah: fromAyah + 7 };
  const nextS = QURAN_SURAHS.find(x => x.number === fromSurahNum + 1);
  const surahEndPage = nextS ? nextS.startPage : 604;
  const surahTotalPages = Math.max(1, surahEndPage - s.startPage);
  const versesPerPage = Math.max(4, Math.round(s.versesCount / surahTotalPages));
  const targetVersesCount = Math.max(2, Math.round(versesPerPage * (dailyPages || 0.5)));
  const endAyah = Math.min(s.versesCount, (fromAyah || 1) + targetVersesCount - 1);
  return { toSurah: fromSurahNum, toAyah: endAyah };
}

function computeNextDayStart(lastToSurah: number, lastToAyah: number): { fromSurah: number; fromAyah: number } {
  const s = QURAN_SURAHS.find(x => x.number === lastToSurah);
  if (!s) return { fromSurah: lastToSurah, fromAyah: lastToAyah + 1 };
  if (lastToAyah < s.versesCount) {
    return { fromSurah: lastToSurah, fromAyah: lastToAyah + 1 };
  }
  const nextSurah = QURAN_SURAHS.find(x => x.number === lastToSurah + 1);
  if (nextSurah) {
    return { fromSurah: nextSurah.number, fromAyah: 1 };
  }
  return { fromSurah: lastToSurah, fromAyah: s.versesCount };
}

/**
 * مكوّن عداد تفاعلي بأزرار إضافة وإنقاص مع إمكانية الكتابة اليدوية
 */
interface CounterStepperProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  deductionNote?: string;
  variant?: 'danger' | 'warning' | 'purple' | 'primary' | 'emerald';
}

const CounterStepper: React.FC<CounterStepperProps> = ({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999,
  unit,
  deductionNote,
  variant = 'primary'
}) => {
  const colorMap = {
    danger: {
      border: 'border-rose-200 dark:border-rose-900/60',
      text: 'text-rose-700 dark:text-rose-400',
      btnHover: 'hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300'
    },
    warning: {
      border: 'border-amber-200 dark:border-amber-900/60',
      text: 'text-amber-700 dark:text-amber-400',
      btnHover: 'hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300'
    },
    purple: {
      border: 'border-purple-200 dark:border-purple-900/60',
      text: 'text-purple-700 dark:text-purple-400',
      btnHover: 'hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-700 dark:text-purple-300'
    },
    primary: {
      border: 'border-[#E2D5CC] dark:border-stone-700',
      text: 'text-[#8E5364] dark:text-[#E8BDC8]',
      btnHover: 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200'
    },
    emerald: {
      border: 'border-emerald-200 dark:border-emerald-900/60',
      text: 'text-emerald-700 dark:text-emerald-400',
      btnHover: 'hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
    }
  };

  const currentStyle = colorMap[variant];

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className={`block text-xs font-bold ${currentStyle.text}`}>
          {label}
        </label>
        {deductionNote && (
          <span className="text-[10px] text-stone-400 font-mono">
            {deductionNote}
          </span>
        )}
      </div>

      <div className={`flex items-center border-2 ${currentStyle.border} bg-white dark:bg-stone-900 rounded-2xl overflow-hidden shadow-2xs`}>
        <button
          type="button"
          onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}
          className={`w-9 h-9 flex items-center justify-center transition active:scale-95 cursor-pointer select-none ${currentStyle.btnHover}`}
          title="إنقاص (-)"
        >
          <Minus className="w-4 h-4" />
        </button>

        <div className="flex-1 flex items-center justify-center gap-0.5">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={e => {
              const parsed = parseFloat(e.target.value);
              onChange(isNaN(parsed) ? min : Math.max(min, Math.min(max, parsed)));
            }}
            className="w-12 text-center text-sm font-extrabold text-stone-900 dark:text-stone-100 bg-transparent outline-hidden"
          />
          {unit && <span className="text-[10px] text-stone-400 font-bold">{unit}</span>}
        </div>

        <button
          type="button"
          onClick={() => onChange(Math.min(max, Math.round((value + step) * 10) / 10))}
          className={`w-9 h-9 flex items-center justify-center transition active:scale-95 cursor-pointer select-none ${currentStyle.btnHover}`}
          title="إضافة (+)"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface DailyMemorizationViewProps {
  onSelectStudent?: (studentId: string) => void;
}

export const DailyMemorizationView: React.FC<DailyMemorizationViewProps> = ({
  onSelectStudent
}) => {
  const { 
    students, circles, tracks, currentUser, 
    dailyRecords, saveDailyRecord, deleteDailyRecord, settings,
    attendanceRecords, saveAttendance,
    atqiniAssignments, studentAtqiniSubmissions, saveAtqiniSubmission, monthlyPlans,
    studentPlans, saveStudentPlan, updateTrack, updateTrackSystemRules, showToast, allStudentScores,
    selectedTrackId, selectedCircleId, setSelectedCircleId, selectedDate, setSelectedDate
  } = useApp();

  const selectedTrackObj = useMemo(
    () => (selectedTrackId && selectedTrackId !== 'all' ? tracks.find(t => t.id === selectedTrackId) || null : null),
    [tracks, selectedTrackId]
  );
  const isMishkatMode = isMishkatTrack(selectedTrackObj);
  const mishkatArchivedBatchIds = useMemo(
    () => new Set((settings?.mishkatBatches || []).filter(b => b.status === 'archived').map(b => b.id)),
    [settings?.mishkatBatches]
  );

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);

  const availableCircles = useMemo(
    () => getTrackScopedCircles({ circles, tracks, activeTrackId, settings }),
    [circles, tracks, activeTrackId, settings]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [activeModalStudentId, setActiveModalStudentId] = useState<string | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<any>(null);

  // حالة رصد واجب «أتقني» للتجويد داخل نافذة التسميع اليومي الموحدة
  const [atqiniForm, setAtqiniForm] = useState<{
    status: 'mastered' | 'needs_improvement' | 'not_submitted';
    score: number;
    teacherNotes: string;
  }>({
    status: 'mastered',
    score: 10,
    teacherNotes: ''
  });
  const atqiniSectionRef = React.useRef<HTMLDivElement | null>(null);

  const getActiveAtqiniAssignment = (student: Student | null | undefined, dateIso = selectedDate): AtqiniAssignment | null => {
    if (!atqiniAssignments || atqiniAssignments.length === 0) return null;
    const stTrackId = resolveStudentTrackId(student, circles) || activeTrackId;
    const trackScoped = getTrackScopedAtqini({
      assignments: atqiniAssignments,
      circles,
      activeTrackId: stTrackId
    });
    const activeTrackAssignments = trackScoped.filter(
      a => !Boolean(a?.isArchived || (a as any)?.archived)
    );
    return (
      activeTrackAssignments.find(a => a.publishedDate === dateIso) ||
      activeTrackAssignments[0] ||
      null
    );
  };

  const getScheduledAtqiniInfo = (student: Student | null | undefined, dateIso = selectedDate) => {
    const ass = getActiveAtqiniAssignment(student, dateIso);
    const stTrackId = resolveStudentTrackId(student, circles) || activeTrackId;
    const activePlan = (monthlyPlans || []).find(p => p.trackId === stTrackId && (p.status === 'active' || (p as any).isActive));
    const title = ass?.title || 'واجب «أتقني» اليومي للتجويد';
    const rule = ass?.tajweedRule || (activePlan as any)?.tajweedRule || 'تطبيق أحكام التجويد المقررة';
    const maxScore = ass?.maxScore || 10;
    const assignmentId = ass?.id || `atq_track_${stTrackId || 'general'}`;
    return { ass, assignmentId, title, rule, maxScore };
  };

  const getStudentDailyAtqiniSub = (
    studentId: string,
    dateIso = selectedDate,
    assignment?: AtqiniAssignment | null
  ): StudentAtqiniSubmission | undefined => {
    const student = students.find(s => s.id === studentId);
    const targetAss = assignment !== undefined ? assignment : getActiveAtqiniAssignment(student, dateIso);
    const subs = studentAtqiniSubmissions || [];
    if (targetAss) {
      const exact = subs.find(
        s => s.assignmentId === targetAss.id && s.studentId === studentId && String(s.hijriDate || '').trim() === dateIso
      );
      if (exact) return exact;
      const studentSubs = subs.filter(s => s.assignmentId === targetAss.id && s.studentId === studentId);
      const legacy = studentSubs.find(s => {
        if (s.hijriDate) return false;
        const fallbackDate = s.submittedAt?.slice(0, 10) || targetAss.publishedDate || getTodayISO();
        return fallbackDate === dateIso || studentSubs.length === 1;
      });
      if (legacy) return legacy;
    }
    return subs.find(s => s.studentId === studentId && String(s.hijriDate || '').trim() === dateIso);
  };

  useEffect(() => {
    if (availableCircles.length > 0 && !availableCircles.some(c => c.id === selectedCircleId)) {
      setSelectedCircleId(availableCircles[0].id);
    }
  }, [availableCircles, selectedCircleId, setSelectedCircleId]);

  // حالة فتح كشف سجل الطالبة الشامل
  const [viewingStudentRecord, setViewingStudentRecord] = useState<Student | null>(null);

  const selectedCircle = circles.find(c => c.id === selectedCircleId);
  const isSaqaaMode = isSaqaaTrack(selectedTrackObj);
  const modalStudent = students.find(s => s.id === activeModalStudentId);
  const modalTrack = tracks.find(t => t.id === resolveStudentTrackId(modalStudent, circles)) || selectedTrackObj || tracks[0];
  const isModalSaqaa = isSaqaaTrack(modalTrack);

  // حساب بيانات كشف سجل الطالبة المحددة
  const studentRecords = useMemo(() => {
    if (!viewingStudentRecord) return [];
    return (dailyRecords || [])
      .filter(r => r.studentId === viewingStudentRecord.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [viewingStudentRecord, dailyRecords]);

  const studentCircle = useMemo(() => {
    if (!viewingStudentRecord) return null;
    return circles.find(c => c.id === viewingStudentRecord.circleId);
  }, [viewingStudentRecord, circles]);

  const studentTrack = useMemo(() => {
    if (!viewingStudentRecord) return null;
    const stTrackId = resolveStudentTrackId(viewingStudentRecord, circles);
    return (stTrackId ? tracks.find(t => t.id === stTrackId) : undefined) || selectedTrackObj || tracks[0];
  }, [viewingStudentRecord, circles, tracks, selectedTrackObj]);

  const studentScore = useMemo(() => {
    if (!viewingStudentRecord) return null;
    return allStudentScores ? allStudentScores[viewingStudentRecord.id] : null;
  }, [viewingStudentRecord, allStudentScores]);

  const modalStudentPlan = useMemo(() => {
    if (!modalStudent) return undefined;
    return (studentPlans || []).find(p => p.studentId === modalStudent.id && p.status === 'active')
      || (studentPlans || []).find(p => p.studentId === modalStudent.id);
  }, [modalStudent, studentPlans]);

  const isNewMemPlanEnabled = modalStudentPlan ? modalStudentPlan.newMemorization?.enabled !== false : true;
  const isFreeMemorization = Boolean(modalStudentPlan?.newMemorization?.isFreeMemorization);
  const isMinorRevPlanEnabled = modalStudentPlan ? modalStudentPlan.minorRevision?.enabled !== false : true;
  const isTamkeenRevPlanEnabled = modalStudentPlan
    ? (modalStudentPlan.tamkeenRevision?.enabled ?? modalStudentPlan.revision?.enabled) !== false
    : true;
  const isNooraniaTrack = Boolean(
    modalStudentPlan?.minorRevision?.isNoorania ||
    modalStudentPlan?.minorRevision?.revisionType === 'نورانية' ||
    isStudentDefaultNoorania(modalStudent?.name)
  );

  const studentStats = useMemo(() => {
    if (!studentRecords.length) {
      return { totalPages: 0, totalUnconditionedPages: 0, avgScore: 10, totalSessions: 0, totalMistakes: 0 };
    }
    const totalPages = Math.round(
      studentRecords.reduce((acc, r) => acc + (r.newMemorizationPages || 0), 0) * 100
    ) / 100;
    const totalScore = studentRecords.reduce((acc, r) => acc + (r.recitationScore || 0), 0);
    const avgScore = Math.round((totalScore / studentRecords.length) * 10) / 10;
    const totalMistakes = studentRecords.reduce((acc, r) => acc + (r.memorizationMistakes || 0), 0);
    return {
      totalPages,
      totalUnconditionedPages: 0,
      avgScore,
      totalSessions: studentRecords.length,
      totalMistakes
    };
  }, [studentRecords]);

  const trackMastery: MasteryGuideConfig = modalTrack?.systemRules?.masteryGuide || settings?.defaultMasteryGuide || defaultMasteryGuideConfig;
  
  // معايير المسار موحدة بالكامل — الأهداف المعتمدة لدرجة التحضير من 10:
  // الاستماع للمقرئ (5 مرات = 3 درجات)، التلاوة نظراً (5 مرات = 3 درجات)، التكرار المتقن (10 مرات = 4 درجات)
  const activeCriteriaList = useMemo(() => {
    if (trackMastery?.unifiedCriteria && trackMastery.unifiedCriteria.length > 0) {
      return trackMastery.unifiedCriteria.map(c => {
        if (c.id === 'crit-listen' && c.count === 3) return { ...c, count: 5 };
        if (c.id === 'crit-repeat' && c.count === 20) return { ...c, count: 10 };
        return c;
      });
    }
    const listenCountTarget = trackMastery?.listenToReciterTimes === 3 ? 5 : (trackMastery?.listenToReciterTimes || 5);
    const reciteCountTarget = trackMastery?.reciteLookingTimes || 5;
    const repeatCountTarget = trackMastery?.masteryRepetitionTimes === 20 ? 10 : (trackMastery?.masteryRepetitionTimes || 10);

    const list: Array<{ id: string; title: string; count: number; unit: string }> = [
      { id: 'crit-listen', title: 'الاستماع للمقرئ', count: listenCountTarget, unit: 'مرات' },
      { id: 'crit-recite', title: 'التلاوة نظراً من المصحف', count: reciteCountTarget, unit: 'مرات' },
      { id: 'crit-repeat', title: 'التكرار المتقن للوجه', count: repeatCountTarget, unit: 'مرات' }
    ];
    if (trackMastery?.customCriteria && Array.isArray(trackMastery.customCriteria)) {
      trackMastery.customCriteria.forEach((c, i) => {
        list.push({
          id: c.id || `crit-custom-${i}`,
          title: c.title,
          count: c.count || 1,
          unit: c.unit || 'مرات'
        });
      });
    }
    return list;
  }, [trackMastery]);

  const [isEditingMastery, setIsEditingMastery] = useState(false);
  const [editingCriteriaList, setEditingCriteriaList] = useState<Array<{ id: string; title: string; count: number; unit: string }>>([]);
  const [newCritName, setNewCritName] = useState('');
  const [newCritTimes, setNewCritTimes] = useState(2);
  const [newCritUnit, setNewCritUnit] = useState('مرات');

  // أعداد المرات المنجزة يدويًا لكل معيار (مثلاً: تسمع مرة نحط 1 ومرتين نحط 2)
  const [criteriaCounts, setCriteriaCounts] = useState<Record<string, number>>({});

  const handleOpenMasteryEditor = () => {
    setEditingCriteriaList(activeCriteriaList.map(c => ({ ...c })));
    setIsEditingMastery(prev => !prev);
  };

  const handleSaveMasteryStandards = async () => {
    if (!modalTrack) return;
    try {
      const currentRules = modalTrack.systemRules || {
        earlyPreparation: true,
        atqiniHomeworkRequired: true,
        thursdayChallenges: true,
        customPlansAllowed: true,
        detailedWorkflowText: '',
        masteryGuide: { ...defaultMasteryGuideConfig }
      };

      const listenItem = editingCriteriaList.find(c => c.id === 'crit-listen' || c.title.includes('استماع'));
      const reciteItem = editingCriteriaList.find(c => c.id === 'crit-recite' || c.title.includes('نظراً'));
      const repeatItem = editingCriteriaList.find(c => c.id === 'crit-repeat' || c.title.includes('تكرار'));

      const updatedGuide = {
        ...currentRules.masteryGuide,
        unifiedCriteria: editingCriteriaList,
        listenToReciterTimes: listenItem?.count || 3,
        reciteLookingTimes: reciteItem?.count || 5,
        masteryRepetitionTimes: repeatItem?.count || 20,
        customCriteria: editingCriteriaList.filter(c => c.id !== 'crit-listen' && c.id !== 'crit-recite' && c.id !== 'crit-repeat')
      };

      await updateTrackSystemRules(modalTrack.id, {
        masteryGuide: updatedGuide
      });
      setIsEditingMastery(false);
      showToast?.('تم حفظ وتحديث معايير دليل الإتقان بنجاح ✨');
    } catch (err: any) {
      showToast?.('تعذر تحديث المعايير: ' + err.message, 'error');
    }
  };

  // نموذج الرصد الكامل
  const [form, setForm] = useState({
    // قسم الحفظ الجديد
    newFromSurah: 2,
    newFromAyah: 1,
    newToSurah: 2,
    newToAyah: 15,
    newPages: 0.5,
    attemptedNewPages: 0.5,
    newOutcome: 'mastered' as 'mastered' | 'redo' | 'excused',
    isRolledOverRedo: false,
    newWithConditions: true, // رصد كمنجز بشروط
    recitedPortion: 'سورة البقرة (من آية 1 إلى آية 15)',
    hifzErrors: 0,
    alerts: 0,
    tajweedErrors: 0,
    notes: '',

    // المراجعة الصغرى (الربط القريب) أو مسار القاعدة النورانية
    minorFromSurah: 2,
    minorFromAyah: 1,
    minorToSurah: 2,
    minorToAyah: 25,
    minorFromLesson: 1,
    minorToLesson: 1,
    nooraniaLessonText: '',
    minorPages: 1,
    attemptedMinorPages: 1,
    minorOutcome: 'mastered' as 'mastered' | 'redo' | 'excused',
    minorDone: true,

    // مراجعة التمكين (المراجعة الكبرى)
    majorFromSurah: 11,
    majorFromAyah: 36,
    majorToSurah: 11,
    majorToAyah: 50,
    majorPages: 1,
    attemptedMajorPages: 1,
    majorOutcome: 'mastered' as 'mastered' | 'redo' | 'excused',
    majorDone: true,

    // معايير التحضير والإتقان
    criteriaListen: true,
    criteriaRecite: true,
    criteriaRepeat: true,
    hasMedal: false
  });

  // ثوابت الخصم من نظام المعايير
  const baseScore = settings?.gradingRules?.recitationBaseScore ?? 10;
  const hifzDeduction = settings?.gradingRules?.hifzErrorDeduction ?? 0.5;
  const alertDeduction = settings?.gradingRules?.alertDeduction ?? 0.25;
  const tajweedDeduction = settings?.gradingRules?.tajweedErrorDeduction ?? 0.25;

  // الحساب الفوري التلقائي لدرجة التحضير اليومي (من 10):
  // الاستماع للمقرئ (الهدف: 5 مرات) -> 3 درجات
  // التلاوة نظراً من المصحف (الهدف: 5 مرات) -> 3 درجات
  // التكرار المتقن للوجه (الهدف: 10 مرات) -> 4 درجات
  const prepScoreBreakdown = useMemo(() => {
    const listenCrit = activeCriteriaList.find(c => c.id === 'crit-listen' || c.title.includes('استماع')) || activeCriteriaList[0];
    const reciteCrit = activeCriteriaList.find(c => c.id === 'crit-recite' || c.title.includes('نظراً')) || activeCriteriaList[1];
    const repeatCrit = activeCriteriaList.find(c => c.id === 'crit-repeat' || c.title.includes('تكرار')) || activeCriteriaList[2];

    const listenTarget = Math.max(1, listenCrit?.count || 5);
    const reciteTarget = Math.max(1, reciteCrit?.count || 5);
    const repeatTarget = Math.max(1, repeatCrit?.count || 10);

    const listenDone = Math.max(0, Number(listenCrit ? criteriaCounts[listenCrit.id] ?? 0 : 0));
    const reciteDone = Math.max(0, Number(reciteCrit ? criteriaCounts[reciteCrit.id] ?? 0 : 0));
    const repeatDone = Math.max(0, Number(repeatCrit ? criteriaCounts[repeatCrit.id] ?? 0 : 0));

    const listenPoints = Math.round(Math.min(1, listenDone / listenTarget) * 3 * 100) / 100;
    const recitePoints = Math.round(Math.min(1, reciteDone / reciteTarget) * 3 * 100) / 100;
    const repeatPoints = Math.round(Math.min(1, repeatDone / repeatTarget) * 4 * 100) / 100;

    const totalOutOf10 = Math.min(10, Math.round((listenPoints + recitePoints + repeatPoints) * 10) / 10);
    return {
      listenTarget,
      reciteTarget,
      repeatTarget,
      listenDone,
      reciteDone,
      repeatDone,
      listenPoints,
      recitePoints,
      repeatPoints,
      totalOutOf10
    };
  }, [activeCriteriaList, criteriaCounts]);

  // الحساب الفوري التلقائي للدرجة النهائية للتسميع (من 10)
  const calculatedNewScore = useMemo(() => {
    const redoDeduction = form.newOutcome === 'redo' ? 1.5 : 0;
    const totalDeductions = 
      (Number(form.hifzErrors || 0) * hifzDeduction) +
      (Number(form.alerts || 0) * alertDeduction) +
      (Number(form.tajweedErrors || 0) * tajweedDeduction) +
      redoDeduction;
    
    return Math.max(0, Math.round((baseScore - totalDeductions) * 100) / 100);
  }, [form.hifzErrors, form.alerts, form.tajweedErrors, form.newOutcome, baseScore, hifzDeduction, alertDeduction, tajweedDeduction]);

  // تصفية الطالبات (إخفاء المؤرشفات أو التابعات لحلقات/دفعات مؤرشفة من شاشة التسميع اليومي)
  const circleStudents = useMemo(() => {
    let list = students.filter(s => {
      if (!studentBelongsToTrack(s, circles, activeTrackId)) return false;
      if (isMishkatMode) {
        return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
      }
      return !isStudentEffectivelyArchived(s, circles, tracks);
    });
    if (activeTrackId && availableCircles.length === 0) {
      return [];
    }
    if (selectedCircleId) {
      list = list.filter(s => s.circleId === selectedCircleId);
    }
    list = deduplicateStudentsByName(list);
    if (searchQuery.trim()) {
      list = list.filter(s => 
        s.name.includes(searchQuery) || (s.code && s.code.includes(searchQuery))
      );
    }
    return list;
  }, [students, circles, tracks, activeTrackId, availableCircles.length, selectedCircleId, searchQuery, isMishkatMode, settings?.mishkatBatches]);

  // فتح نافذة الرصد مع دعم تعديل السجلات السابقة ورصد واجب أتقني اليومي
  const handleOpenModal = (studentId: string, customRecord?: any, focusAtqini?: boolean) => {
    if (customRecord?.date) {
      setSelectedDate(customRecord.date);
    }
    setEditingRecordId(customRecord?.id || null);

    const targetDate = customRecord?.date || selectedDate;
    const existing: any = customRecord || (dailyRecords || []).find(
      r => r.studentId === studentId && r.date === targetDate
    );
    if (existing?.isLocked && existing?.isArchived) {
      showToast?.('هذا السجل مؤرشف ومقفل ضمن إغلاق الشهر الهجري للحلقة — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }

    const targetStudentObjForAtq = students.find(s => s.id === studentId);
    const { ass: targetAtqAss, maxScore: atqMaxScore } = getScheduledAtqiniInfo(targetStudentObjForAtq, targetDate);
    const existingAtqSub = getStudentDailyAtqiniSub(studentId, targetDate, targetAtqAss);

    if (existingAtqSub) {
      const resolvedAtqStatus: 'mastered' | 'needs_improvement' | 'not_submitted' =
        existingAtqSub.status === 'not_started' && !existingAtqSub.score
          ? 'not_submitted'
          : existingAtqSub.rating === 'جيد' ||
            (existingAtqSub.status === 'completed' && !existingAtqSub.isCompletedCorrectly && (existingAtqSub.score ?? 0) > 0)
          ? 'needs_improvement'
          : existingAtqSub.status === 'completed' || (existingAtqSub.score ?? 0) > 0
          ? 'mastered'
          : 'not_submitted';
      setAtqiniForm({
        status: resolvedAtqStatus,
        score:
          existingAtqSub.score ??
          (resolvedAtqStatus === 'mastered'
            ? atqMaxScore
            : resolvedAtqStatus === 'needs_improvement'
            ? Math.round(atqMaxScore * 0.7)
            : 0),
        teacherNotes: existingAtqSub.teacherNotes || ''
      });
    } else {
      setAtqiniForm({
        status: 'mastered',
        score: atqMaxScore,
        teacherNotes: ''
      });
    }

    const studentPlan = (studentPlans || []).find(p => p.studentId === studentId && p.status === 'active')
      || (studentPlans || []).find(p => p.studentId === studentId);

    const planNewEnabled = studentPlan ? studentPlan.newMemorization?.enabled !== false : true;
    const planIsFreeMem = Boolean(studentPlan?.newMemorization?.isFreeMemorization);
    const planMinorEnabled = studentPlan ? studentPlan.minorRevision?.enabled !== false : true;
    const planTamkeenEnabled = studentPlan
      ? (studentPlan.tamkeenRevision?.enabled ?? studentPlan.revision?.enabled) !== false
      : true;

    // تجهيز أعداد مرات المعايير المنجزة يدويًا
    const initCounts: Record<string, number> = {};
    activeCriteriaList.forEach(crit => {
      if (existing?.criteriaCounts && existing.criteriaCounts[crit.id] !== undefined) {
        initCounts[crit.id] = Number(existing.criteriaCounts[crit.id]) || 0;
      } else if (crit.id === 'crit-listen') {
        const val = existing?.criteriaListenCount ?? (existing?.conditions?.listenedToReader ? crit.count : 0);
        initCounts[crit.id] = existing ? val : crit.count;
      } else if (crit.id === 'crit-recite') {
        const val = existing?.criteriaReciteCount ?? (existing?.conditions?.recitedLooking ? crit.count : 0);
        initCounts[crit.id] = existing ? val : crit.count;
      } else if (crit.id === 'crit-repeat') {
        const val = existing?.criteriaRepeatCount ?? (existing?.conditions?.masteryRepetition ? crit.count : 0);
        initCounts[crit.id] = existing ? val : crit.count;
      } else {
        initCounts[crit.id] = existing ? 0 : crit.count;
      }
    });
    setCriteriaCounts(initCounts);

    if (existing) {
      const exAttemptedNew = existing.attemptedNewPages ?? existing.newMemorizationPages ?? existing.newPages ?? 0.5;
      const exNewOutcome: 'mastered' | 'redo' | 'excused' =
        existing.newOutcome || (existing.isRedoSession ? 'redo' : 'mastered');
      const exMinorOutcome: 'mastered' | 'redo' | 'excused' =
        existing.minorOutcome || (existing.minorRevisionPortion?.status === 'needs_repetition' ? 'redo' : existing.minorDone === false ? 'excused' : 'mastered');
      const exMajorOutcome: 'mastered' | 'redo' | 'excused' =
        existing.majorOutcome || (existing.tamkeenRevisionPortion?.status === 'needs_repetition' ? 'redo' : existing.majorDone === false ? 'excused' : 'mastered');

      setForm({
        newFromSurah: existing.newFromSurah ?? 2,
        newFromAyah: existing.newFromAyah ?? 1,
        newToSurah: existing.newToSurah ?? 2,
        newToAyah: existing.newToAyah ?? 15,
        newPages: planNewEnabled
          ? (exNewOutcome === 'mastered' ? (existing.newMemorizationPages ?? existing.newPages ?? exAttemptedNew) : 0)
          : 0,
        attemptedNewPages: exAttemptedNew,
        newOutcome: exNewOutcome,
        isRolledOverRedo: !!existing.isRedoSession || exNewOutcome === 'redo',
        newWithConditions: true,
        recitedPortion: existing.requiredPortionText ?? existing.recitedPortion ?? '',
        hifzErrors: existing.memorizationMistakes ?? existing.hifzErrors ?? 0,
        alerts: existing.hintsCount ?? existing.alerts ?? 0,
        tajweedErrors: existing.tajweedErrorsCount ?? existing.tajweedErrors ?? 0,
        notes: existing.notes || '',

        minorFromSurah: existing.minorRevisionPortion?.surahNumber ?? existing.minorFromSurah ?? 2,
        minorFromAyah: existing.minorRevisionPortion?.fromAyah ?? existing.minorFromAyah ?? 1,
        minorToSurah: existing.minorToSurah ?? existing.minorRevisionPortion?.surahNumber ?? 2,
        minorToAyah: existing.minorRevisionPortion?.toAyah ?? existing.minorToAyah ?? 25,
        minorFromLesson: existing.minorFromLesson ?? studentPlan?.minorRevision?.fromLesson ?? 1,
        minorToLesson: existing.minorToLesson ?? studentPlan?.minorRevision?.toLesson ?? 1,
        nooraniaLessonText:
          existing.minorRevisionPortion?.nooraniaLessonText ??
          existing.nooraniaLessonText ??
          formatNooraniaRangeLabel(
            existing.minorFromLesson ?? studentPlan?.minorRevision?.fromLesson ?? 1,
            existing.minorToLesson ?? studentPlan?.minorRevision?.toLesson ?? 1,
            studentPlan?.minorRevision?.customLessonText
          ),
        minorPages: planMinorEnabled
          ? (exMinorOutcome === 'mastered' ? (existing.minorRevisionPortion?.pagesCount ?? existing.minorPages ?? 1) : 0)
          : 0,
        attemptedMinorPages: existing.minorRevisionPortion?.pagesCount ?? existing.minorPages ?? 1,
        minorOutcome: exMinorOutcome,
        minorDone: planMinorEnabled ? exMinorOutcome === 'mastered' : false,

        majorFromSurah: existing.tamkeenRevisionPortion?.surahNumber ?? existing.majorFromSurah ?? 11,
        majorFromAyah: existing.tamkeenRevisionPortion?.fromAyah ?? existing.majorFromAyah ?? 36,
        majorToSurah: existing.majorToSurah ?? existing.tamkeenRevisionPortion?.surahNumber ?? 11,
        majorToAyah: existing.tamkeenRevisionPortion?.toAyah ?? existing.majorToAyah ?? 50,
        majorPages: planTamkeenEnabled
          ? (exMajorOutcome === 'mastered' ? (existing.tamkeenRevisionPortion?.pagesCount ?? existing.majorPages ?? 1) : 0)
          : 0,
        attemptedMajorPages: existing.tamkeenRevisionPortion?.pagesCount ?? existing.majorPages ?? 1,
        majorOutcome: exMajorOutcome,
        majorDone: planTamkeenEnabled ? exMajorOutcome === 'mastered' : false,

        criteriaListen: existing.conditions?.listenedToReader ?? existing.criteriaListen ?? true,
        criteriaRecite: existing.conditions?.recitedLooking ?? existing.criteriaRecite ?? true,
        criteriaRepeat: existing.conditions?.masteryRepetition ?? existing.criteriaRepeat ?? true,
        hasMedal: existing.conditions?.achievedDistinction ?? existing.hasMedal ?? false
      });
    } else {
      // فحص آخر سجل سابق للطالبة لمعرفة ما إذا كان هناك مقرر مُعاد للتثبيت (Redo) أو التقدم للمقرر التالي تلقائياً
      const priorRecords = (dailyRecords || [])
        .filter(r => r.studentId === studentId && r.date < targetDate)
        .sort((a, b) => b.date.localeCompare(a.date));
      const lastRec = priorRecords[0];

      const dailyPaceNew = planIsFreeMem
        ? 0.5
        : (typeof studentPlan?.newMemorization?.dailyAmountPages === 'number' && studentPlan.newMemorization.dailyAmountPages > 0
            ? studentPlan.newMemorization.dailyAmountPages
            : 0.5);

      let defFromS = studentPlan?.newMemorization?.fromSurah || 2;
      let defFromA = studentPlan?.newMemorization?.fromAyah || 1;
      let defToS = studentPlan?.newMemorization?.toSurah || defFromS;
      let defToA = studentPlan?.newMemorization?.toAyah || 15;
      let rolledOverRedo = false;
      let initialNewPages = planNewEnabled ? dailyPaceNew : 0;
      let portionLabel = '';

      if (!planIsFreeMem && lastRec && (lastRec.newOutcome === 'redo' || lastRec.isRedoSession)) {
        // ترحيل نفس المقرر المُعاد للتثبيت دون زيادة الأوجه أو التقدم (في الخطط المجدولة فقط)
        rolledOverRedo = true;
        defFromS = lastRec.newFromSurah ?? defFromS;
        defFromA = lastRec.newFromAyah ?? defFromA;
        defToS = lastRec.newToSurah ?? defToS;
        defToA = lastRec.newToAyah ?? defToA;
        initialNewPages = planNewEnabled
          ? (lastRec.attemptedNewPages || dailyPaceNew)
          : 0;
        portionLabel = lastRec.requiredPortionText || formatPortionText(defFromS, defFromA, defToS, defToA);
      } else if (lastRec && lastRec.newOutcome === 'mastered' && lastRec.newToSurah && lastRec.newToAyah) {
        // التقدم التلقائي للمقطع التالي بعد الإنجاز المتقن
        const nextStart = computeNextDayStart(lastRec.newToSurah, lastRec.newToAyah);
        defFromS = nextStart.fromSurah;
        defFromA = nextStart.fromAyah;
        const nextEnd = computeDailyPortionEnd(defFromS, defFromA, dailyPaceNew);
        defToS = nextEnd.toSurah;
        defToA = nextEnd.toAyah;
        portionLabel = formatPortionText(defFromS, defFromA, defToS, defToA);
      } else {
        // أول جلسة أو استناداً لبداية الخطة الشهرية
        const computedEnd = computeDailyPortionEnd(defFromS, defFromA, dailyPaceNew);
        defToS = computedEnd.toSurah;
        defToA = computedEnd.toAyah;
        portionLabel = formatPortionText(defFromS, defFromA, defToS, defToA);
      }

      const targetStudentObj = students.find(s => s.id === studentId);
      const isTargetNoorania = Boolean(
        studentPlan?.minorRevision?.isNoorania ||
        studentPlan?.minorRevision?.revisionType === 'نورانية' ||
        isStudentDefaultNoorania(targetStudentObj?.name)
      );
      const minFromLesson = studentPlan?.minorRevision?.fromLesson || 1;
      const minToLesson = studentPlan?.minorRevision?.toLesson || (isTargetNoorania ? 2 : 1);
      const defaultNooraniaText = formatNooraniaRangeLabel(
        minFromLesson,
        minToLesson,
        studentPlan?.minorRevision?.customLessonText
      );

      const minFromS = studentPlan?.minorRevision?.fromSurah || 2;
      const minFromA = studentPlan?.minorRevision?.fromAyah || 1;
      const minToS = studentPlan?.minorRevision?.toSurah || 2;
      const minToA = studentPlan?.minorRevision?.toAyah || 25;
      const initialMinorPages = planMinorEnabled
        ? (typeof studentPlan?.minorRevision?.dailyAmountPages === 'number' && studentPlan.minorRevision.dailyAmountPages > 0
            ? studentPlan.minorRevision.dailyAmountPages
            : isTargetNoorania
            ? 1
            : calculatePortionPages(minFromS, minFromA, minToS, minToA))
        : 0;

      const tamkSource = studentPlan?.tamkeenRevision || studentPlan?.revision;
      const majFromS = tamkSource?.fromSurah || 11;
      const majFromA = tamkSource?.fromAyah || 36;
      const majToS = tamkSource?.toSurah || 11;
      const majToA = tamkSource?.toAyah || 50;
      const initialMajorPages = planTamkeenEnabled
        ? (typeof tamkSource?.dailyAmountPages === 'number' && tamkSource.dailyAmountPages > 0
            ? tamkSource.dailyAmountPages
            : calculatePortionPages(majFromS, majFromA, majToS, majToA))
        : 0;

      setForm({
        newFromSurah: defFromS,
        newFromAyah: defFromA,
        newToSurah: defToS,
        newToAyah: defToA,
        newPages: initialNewPages,
        attemptedNewPages: initialNewPages,
        newOutcome: 'mastered',
        isRolledOverRedo: rolledOverRedo,
        newWithConditions: true,
        recitedPortion: planNewEnabled ? portionLabel : 'خطة الحفظ الجديد معطّلة لهذا الشهر',
        hifzErrors: 0,
        alerts: 0,
        tajweedErrors: 0,
        notes: '',

        minorFromSurah: minFromS,
        minorFromAyah: minFromA,
        minorToSurah: minToS,
        minorToAyah: minToA,
        minorFromLesson: minFromLesson,
        minorToLesson: minToLesson,
        nooraniaLessonText: defaultNooraniaText,
        minorPages: initialMinorPages,
        attemptedMinorPages: initialMinorPages,
        minorOutcome: 'mastered',
        minorDone: planMinorEnabled,

        majorFromSurah: majFromS,
        majorFromAyah: majFromA,
        majorToSurah: majToS,
        majorToAyah: majToA,
        majorPages: initialMajorPages,
        attemptedMajorPages: initialMajorPages,
        majorOutcome: 'mastered',
        majorDone: planTamkeenEnabled,

        criteriaListen: true,
        criteriaRecite: true,
        criteriaRepeat: true,
        hasMedal: false
      });
    }

    setActiveModalStudentId(studentId);
    if (focusAtqini) {
      setTimeout(() => {
        atqiniSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
  };

  // معالجات تغيير نطاق الحفظ الجديد وتحديث الأوجه والنص تلقائياً
  const handleNewPortionChange = (field: 'newFromSurah' | 'newFromAyah' | 'newToSurah' | 'newToAyah', val: number) => {
    setForm(prev => {
      const next = { ...prev, [field]: val };
      const autoPages = calculatePortionPages(next.newFromSurah, next.newFromAyah, next.newToSurah, next.newToAyah);
      const text = formatPortionText(next.newFromSurah, next.newFromAyah, next.newToSurah, next.newToAyah);
      return {
        ...next,
        attemptedNewPages: autoPages,
        newPages: prev.newOutcome === 'mastered' ? autoPages : 0,
        recitedPortion: text
      };
    });
  };

  // معالجات تغيير نطاق المراجعة الصغرى وتحديث الأوجه تلقائياً
  const handleMinorPortionChange = (field: 'minorFromSurah' | 'minorFromAyah' | 'minorToSurah' | 'minorToAyah', val: number) => {
    setForm(prev => {
      const next = { ...prev, [field]: val };
      const autoPages = calculatePortionPages(next.minorFromSurah, next.minorFromAyah, next.minorToSurah, next.minorToAyah);
      return {
        ...next,
        attemptedMinorPages: autoPages,
        minorPages: prev.minorOutcome === 'mastered' ? autoPages : 0
      };
    });
  };

  // معالجات تغيير نطاق مراجعة التمكين وتحديث الأوجه تلقائياً
  const handleMajorPortionChange = (field: 'majorFromSurah' | 'majorFromAyah' | 'majorToSurah' | 'majorToAyah', val: number) => {
    setForm(prev => {
      const next = { ...prev, [field]: val };
      const autoPages = calculatePortionPages(next.majorFromSurah, next.majorFromAyah, next.majorToSurah, next.majorToAyah);
      return {
        ...next,
        attemptedMajorPages: autoPages,
        majorPages: prev.majorOutcome === 'mastered' ? autoPages : 0
      };
    });
  };

  // حفظ واعتماد الرصد
  const handleSaveRecitation = async () => {
    if (!activeModalStudentId) return;

    const listenCount = prepScoreBreakdown.listenDone;
    const reciteCount = prepScoreBreakdown.reciteDone;
    const repeatCount = prepScoreBreakdown.repeatDone;

    // إذا تم اختيار "🔄 إعادة وتثبيت" أو "❌ لم يتم الإنجاز / اعتذار"، تبقى الأوجه المضافة للخطة 0 (مجمّدة)
    const isNewMastered = isNewMemPlanEnabled && form.newOutcome === 'mastered';
    const isMinorMastered = isMinorRevPlanEnabled && form.minorOutcome === 'mastered';
    const isMajorMastered = isTamkeenRevPlanEnabled && form.majorOutcome === 'mastered';

    const effectiveNewPages = isNewMastered ? Number(form.newPages || form.attemptedNewPages || 0) : 0;
    const effectiveMinorPages = isMinorMastered ? Number(form.minorPages || form.attemptedMinorPages || 0) : 0;
    const effectiveMajorPages = isMajorMastered ? Number(form.majorPages || form.attemptedMajorPages || 0) : 0;

    const autoStatusNote = !isNewMemPlanEnabled
      ? form.notes
      : form.newOutcome === 'redo'
        ? (form.notes ? `${form.notes} • [🔄 إعادة وتثبيت للمقرر في الجلسة القادمة]` : '🔄 يحتاج إعادة وتثبيت للمقرر في الجلسة القادمة')
        : form.newOutcome === 'excused'
        ? (form.notes ? `${form.notes} • [❌ اعتذار / لم يتم إنجاز المقرر]` : '❌ اعتذار / لم يتم إنجاز المقرر اليوم')
        : form.notes;

    await saveDailyRecord({
      ...(editingRecordId ? { id: editingRecordId } : {}),
      studentId: activeModalStudentId,
      circleId: selectedCircleId,
      date: selectedDate,
      dayName: getHijriParts(selectedDate).weekday,
      recitationScore: calculatedNewScore,
      preparationScore: isNewMemPlanEnabled ? prepScoreBreakdown.totalOutOf10 : undefined,
      memorizationMistakes: form.hifzErrors,
      hintsCount: form.alerts,
      tajweedErrorsCount: form.tajweedErrors,
      newMemorizationPages: effectiveNewPages,
      attemptedNewPages: isNewMemPlanEnabled ? Number(form.attemptedNewPages || form.newPages || 0.5) : 0,
      newOutcome: isNewMemPlanEnabled ? form.newOutcome : undefined,
      minorOutcome: form.minorOutcome,
      majorOutcome: form.majorOutcome,
      isRedoSession: isNewMemPlanEnabled && form.newOutcome === 'redo',
      newMemorizationCompleted: isNewMastered,
      newMemorizationWithConditions: isNewMemPlanEnabled,
      requiredPortionText: isNewMemPlanEnabled ? form.recitedPortion : 'مراجعة فقط (الحفظ الجديد معطّل)',
      revisionCompleted: isMinorMastered || isMajorMastered,
      revisionPages: effectiveMinorPages + effectiveMajorPages,
      minorRevisionPortion: {
        surahNumber: form.minorFromSurah,
        fromAyah: Number(form.minorFromAyah) || 1,
        toAyah: Number(form.minorToAyah) || 1,
        pagesCount: effectiveMinorPages,
        isNoorania: isNooraniaTrack,
        nooraniaLessonText: isNooraniaTrack
          ? (form.nooraniaLessonText || formatNooraniaRangeLabel(form.minorFromLesson, form.minorToLesson))
          : undefined,
        status: form.minorOutcome === 'mastered'
          ? 'excellent'
          : form.minorOutcome === 'redo'
          ? 'needs_repetition'
          : 'unrecited'
      },
      tamkeenRevisionPortion: {
        surahNumber: form.majorFromSurah,
        fromAyah: Number(form.majorFromAyah) || 1,
        toAyah: Number(form.majorToAyah) || 1,
        pagesCount: effectiveMajorPages,
        status: form.majorOutcome === 'mastered'
          ? 'excellent'
          : form.majorOutcome === 'redo'
          ? 'needs_repetition'
          : 'unrecited'
      },
      conditions: {
        listenedToReader: isNewMemPlanEnabled ? listenCount >= prepScoreBreakdown.listenTarget : false,
        recitedLooking: isNewMemPlanEnabled ? reciteCount >= prepScoreBreakdown.reciteTarget : false,
        masteryRepetition: isNewMemPlanEnabled ? repeatCount >= prepScoreBreakdown.repeatTarget : false,
        minorRevision: isMinorMastered,
        tamkeenRevision: isMajorMastered,
        achievedDistinction: form.hasMedal || (isNewMemPlanEnabled && prepScoreBreakdown.totalOutOf10 >= 10)
      },
      criteriaCounts: isNewMemPlanEnabled ? criteriaCounts : undefined,
      criteriaListenCount: isNewMemPlanEnabled ? listenCount : undefined,
      criteriaReciteCount: isNewMemPlanEnabled ? reciteCount : undefined,
      criteriaRepeatCount: isNewMemPlanEnabled ? repeatCount : undefined,
      status: 'completed',
      notes: autoStatusNote,
      recordedBy: currentUser?.name || 'معلمة الحلقة',
      recordedAt: new Date().toISOString(),
      ...(form as any),
      newPages: effectiveNewPages,
      minorPages: effectiveMinorPages,
      majorPages: effectiveMajorPages,
      minorDone: isMinorMastered,
      majorDone: isMajorMastered,
      newWithConditions: isNewMemPlanEnabled
    });

    // حفظ ومزامنة واجب «أتقني» اليومي للتجويد في نفس مستودع البيانات الموحد بدون تكرار (للمسارات القياسية فقط)
    if (!isModalSaqaa) {
      const targetStudent = students.find(s => s.id === activeModalStudentId);
      const { ass: targetAtqAss, assignmentId: targetAtqId, maxScore: atqMax } = getScheduledAtqiniInfo(targetStudent, selectedDate);
      const existingAtq = getStudentDailyAtqiniSub(activeModalStudentId, selectedDate, targetAtqAss);
      const clampedAtqScore = Math.max(0, Math.min(atqMax, Number(atqiniForm.score) || 0));

      await saveAtqiniSubmission({
        id: existingAtq?.hijriDate === selectedDate ? existingAtq?.id : undefined,
        assignmentId: targetAtqId,
        studentId: activeModalStudentId,
        hijriDate: selectedDate,
        hijriDateLabel: formatHijriShort(selectedDate),
        status: atqiniForm.status === 'not_submitted' ? 'not_started' : 'completed',
        isCompletedCorrectly: atqiniForm.status === 'mastered',
        extractedExamplesDone: atqiniForm.status === 'mastered' || atqiniForm.status === 'needs_improvement',
        appliedDuringRecitation: atqiniForm.status === 'mastered',
        rating: atqiniForm.status === 'mastered' ? 'ممتاز' : atqiniForm.status === 'needs_improvement' ? 'جيد' : 'لم يُنجز',
        score: atqiniForm.status === 'not_submitted' ? 0 : clampedAtqScore,
        teacherNotes: atqiniForm.teacherNotes.trim()
      });
    }

    setEditingRecordId(null);
    setActiveModalStudentId(null);
  };

  // تبديل التحضير المبكر بنقرة واحدة مباشرة من سجل التسميع ومزامنته مع سجل الحضور
  const handleQuickToggleEarlyPrep = async (student: Student) => {
    const existingAtt = (attendanceRecords || []).find(
      a => a.studentId === student.id && a.date === selectedDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast?.('سجل هذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const nextEarly = !existingAtt?.earlyPrepCardSent;
    const isManualAbsenceOrExcuse = Boolean(
      existingAtt &&
        (existingAtt.status === 'absent_unexcused' || existingAtt.status === 'absent_excused') &&
        !existingAtt.isManuallyCleared
    );

    if (isSaqaaMode && nextEarly && isManualAbsenceOrExcuse) {
      await saveAttendance({
        ...(existingAtt || {}),
        studentId: student.id,
        circleId: selectedCircleId || student.circleId || '',
        date: selectedDate,
        status: existingAtt!.status,
        earlyPrepCardSent: false,
        achievementCardSent: true,
        autoMarkedByDailyCard: false,
        reason: existingAtt?.reason,
        isManuallyCleared: false
      });
      showToast?.(
        `تم توثيق البطاقة للطالبة «${student.name}» مع الحفاظ على حالة (${
          existingAtt?.status === 'absent_excused' ? 'معتذرة' : 'غائبة'
        }) المرصودة يدوياً`
      );
      return;
    }

    const shouldAutoMark =
      isSaqaaMode &&
      nextEarly &&
      (!existingAtt ||
        existingAtt.status === 'unrecorded' ||
        existingAtt.isManuallyCleared ||
        existingAtt.autoMarkedByDailyCard);

    await saveAttendance({
      ...(existingAtt || {}),
      studentId: student.id,
      circleId: selectedCircleId || student.circleId || '',
      date: selectedDate,
      status: isSaqaaMode && !nextEarly ? (existingAtt?.status || 'present') : 'present',
      earlyPrepCardSent: nextEarly,
      achievementCardSent: isSaqaaMode && nextEarly ? true : !!existingAtt?.achievementCardSent,
      autoMarkedByDailyCard: shouldAutoMark ? true : !!existingAtt?.autoMarkedByDailyCard,
      reason: shouldAutoMark ? 'تحضير تلقائي عبر البطاقة اليومية' : existingAtt?.reason,
      isManuallyCleared: false
    });
  };

  const handleQuickToggleAchievementCard = async (student: Student) => {
    const existingAtt = (attendanceRecords || []).find(
      a => a.studentId === student.id && a.date === selectedDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast?.('سجل هذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const nextCard = !existingAtt?.achievementCardSent;

    if (isSaqaaMode) {
      const isManualAbsenceOrExcuse = Boolean(
        existingAtt &&
          (existingAtt.status === 'absent_unexcused' || existingAtt.status === 'absent_excused') &&
          !existingAtt.isManuallyCleared
      );
      const wasAutoSynced = Boolean(
        existingAtt?.autoMarkedByDailyCard ||
          (existingAtt?.reason || '').includes('تحضير تلقائي عبر البطاقة اليومية')
      );

      if (nextCard) {
        if (isManualAbsenceOrExcuse && existingAtt) {
          await saveAttendance({
            ...existingAtt,
            studentId: student.id,
            circleId: selectedCircleId || student.circleId || '',
            date: selectedDate,
            status: existingAtt.status,
            achievementCardSent: true,
            earlyPrepCardSent: false,
            autoMarkedByDailyCard: false,
            reason: existingAtt.reason,
            isManuallyCleared: false
          });
          showToast?.(
            `تم اعتماد «أنجزت» للطالبة «${student.name}» مع الحفاظ على حالة (${
              existingAtt.status === 'absent_excused' ? 'معتذرة' : 'غائبة'
            }) المرصودة يدوياً في سجل الحضور`
          );
          return;
        }

        const shouldAutoMarkPresent =
          !existingAtt ||
          existingAtt.status === 'unrecorded' ||
          Boolean(existingAtt.isManuallyCleared) ||
          wasAutoSynced;

        await saveAttendance({
          ...(existingAtt || {}),
          studentId: student.id,
          circleId: selectedCircleId || student.circleId || '',
          date: selectedDate,
          status: 'present',
          achievementCardSent: true,
          earlyPrepCardSent: !!existingAtt?.earlyPrepCardSent,
          autoMarkedByDailyCard: shouldAutoMarkPresent,
          reason: shouldAutoMarkPresent ? 'تحضير تلقائي عبر البطاقة اليومية' : existingAtt?.reason,
          isManuallyCleared: false
        });
        showToast?.(
          shouldAutoMarkPresent
            ? `تم اعتماد «أنجزت» وتحويل «${student.name}» إلى حاضرة تلقائياً في سجل الحضور ✓`
            : `تم اعتماد «أنجزت» للطالبة «${student.name}» ✓`
        );
        return;
      }

      // Unchecking "أنجزت"
      if (wasAutoSynced) {
        await saveAttendance({
          ...(existingAtt || {}),
          studentId: student.id,
          circleId: selectedCircleId || student.circleId || '',
          date: selectedDate,
          status: 'unrecorded',
          achievementCardSent: false,
          earlyPrepCardSent: false,
          autoMarkedByDailyCard: false,
          reason: undefined,
          isManuallyCleared: false
        });
        showToast?.(`تم إلغاء «أنجزت» والتراجع عن التحضير التلقائي للطالبة «${student.name}»`);
        return;
      }

      await saveAttendance({
        ...(existingAtt || {}),
        studentId: student.id,
        circleId: selectedCircleId || student.circleId || '',
        date: selectedDate,
        status: existingAtt?.status || 'unrecorded',
        achievementCardSent: false,
        earlyPrepCardSent: existingAtt?.status === 'present' ? !!existingAtt?.earlyPrepCardSent : false,
        autoMarkedByDailyCard: false,
        reason: existingAtt?.reason,
        isManuallyCleared: false
      });
      showToast?.(`تم إلغاء علامة البطاقة مع الإبقاء على حالة الحضور المرصودة يدوياً للطالبة «${student.name}»`);
      return;
    }

    await saveAttendance({
      ...(existingAtt || {}),
      studentId: student.id,
      circleId: selectedCircleId || student.circleId || '',
      date: selectedDate,
      status: nextCard ? 'present' : (existingAtt?.status || 'present'),
      achievementCardSent: nextCard,
      earlyPrepCardSent: nextCard ? !!existingAtt?.earlyPrepCardSent : false,
      isManuallyCleared: false
    });
    showToast?.(
      nextCard
        ? `تم اعتماد بطاقة الإنجاز اليومية للطالبة «${student.name}» ✓`
        : `تم إلغاء بطاقة الإنجاز اليومية للطالبة «${student.name}»`
    );
  };

  // تبديل حالة الحضور السريع للطالبة مباشرة من صف التسميع
  const handleQuickTogglePresent = async (student: Student) => {
    const existingAtt = (attendanceRecords || []).find(
      a => a.studentId === student.id && a.date === selectedDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast?.('سجل هذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const isCurrentlyPresent = existingAtt?.status === 'present';

    await saveAttendance({
      ...(existingAtt || {}),
      studentId: student.id,
      circleId: selectedCircleId || student.circleId || '',
      date: selectedDate,
      status: isCurrentlyPresent ? 'unrecorded' : 'present',
      earlyPrepCardSent: isCurrentlyPresent ? false : !!existingAtt?.earlyPrepCardSent
    });
  };

  const isSelectedDateThursday = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00`);
    if (!Number.isNaN(d.getTime()) && d.getDay() === 4) return true;
    const hijriWeekday = getHijriParts(selectedDate).weekday || '';
    return hijriWeekday.includes('الخميس');
  }, [selectedDate]);

  const isIsoDateFriday = (iso: string): boolean => {
    const d = parseDateInput(iso);
    return d ? d.getDay() === 5 : false;
  };
  const selectedDateObj = useMemo(() => parseDateInput(selectedDate || getTodayISO()) || new Date(), [selectedDate]);
  const isSelectedDateFriday = selectedDateObj.getDay() === 5;
  const circleExamDayIndex = resolveWeeklyExamDayIndex(selectedCircle?.weeklyExamDay);
  const circleExamDayLabel = resolveWeeklyExamDayLabel(selectedCircle?.weeklyExamDay);
  const isCircleWeeklyExamDay = isSaqaaMode && selectedDateObj.getDay() === circleExamDayIndex;

  const getSaqaaMissedCardsCount = (studentId: string): number => {
    return (attendanceRecords || []).filter(
      a => a.studentId === studentId && a.status === 'absent_unexcused' && !a.isManuallyCleared && !isIsoDateFriday(a.date)
    ).length;
  };

  const handleQuickMarkMissedCard = async (student: Student) => {
    if (isSelectedDateFriday) return;
    const existingAtt = (attendanceRecords || []).find(
      a => a.studentId === student.id && a.date === selectedDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast?.('سجل هذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const isCurrentlyMissed = existingAtt?.status === 'absent_unexcused' && !existingAtt?.isManuallyCleared;

    await saveAttendance({
      ...(existingAtt || {}),
      studentId: student.id,
      circleId: selectedCircleId || student.circleId || '',
      date: selectedDate,
      status: isCurrentlyMissed ? 'unrecorded' : 'absent_unexcused',
      achievementCardSent: false,
      earlyPrepCardSent: false,
      isManuallyCleared: false
    });
    showToast?.(
      isCurrentlyMissed
        ? `تم إلغاء تسجيل فقد البطاقة للطالبة «${student.name}»`
        : `تم تسجيل فقد بطاقة بدون عذر للطالبة «${student.name}»`
    );
  };

  const handleSetSaqaaDailyStatus = async (
    student: Student,
    targetStatus: 'completed' | 'early' | 'excused' | 'not_completed'
  ) => {
    const existingAtt = (attendanceRecords || []).find(
      a => a.studentId === student.id && a.date === selectedDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast?.('سجل هذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    if (targetStatus === 'not_completed' && isSelectedDateFriday) {
      showToast?.('يوم الجمعة راحة أسبوعية في سقاء الغيم — لا تُسجّل بطاقة «لم تنجز»');
      return;
    }

    const currentSaqaaStatus: 'completed' | 'early' | 'excused' | 'not_completed' | 'unrecorded' =
      existingAtt?.earlyPrepCardSent
        ? 'early'
        : existingAtt?.status === 'present' && existingAtt?.achievementCardSent
        ? 'completed'
        : existingAtt?.status === 'present'
        ? 'completed'
        : existingAtt?.status === 'absent_excused'
        ? 'excused'
        : existingAtt?.status === 'absent_unexcused' && !existingAtt?.isManuallyCleared
        ? 'not_completed'
        : 'unrecorded';

    const resolvedCircleId = selectedCircleId || student.circleId || existingAtt?.circleId || '';
    const nextStatus: 'completed' | 'early' | 'excused' | 'not_completed' | 'unrecorded' =
      currentSaqaaStatus === targetStatus ? 'unrecorded' : targetStatus;

    const prevAttSnapshot = existingAtt ? { ...existingAtt } : null;
    const activeStudentPlan =
      (studentPlans || []).find(p => p.studentId === student.id && p.status === 'active') ||
      (studentPlans || []).find(p => p.studentId === student.id) ||
      null;
    const prevPlanActualPages = activeStudentPlan?.newMemorization?.actualPages;

    const statusLabels: Record<'completed' | 'early' | 'excused' | 'not_completed' | 'unrecorded', string> = {
      completed: 'أنجزت',
      early: 'إنجاز مبكر',
      excused: 'بعذر',
      not_completed: 'لم تنجز',
      unrecorded: 'غير مرصود'
    };

    const buildAttendancePayload = (
      mode: 'completed' | 'early' | 'excused' | 'not_completed' | 'unrecorded'
    ) => {
      const base = {
        ...(existingAtt || {}),
        id: existingAtt?.id || `att_${student.id}_${selectedDate}`,
        studentId: student.id,
        circleId: resolvedCircleId,
        date: selectedDate,
        isManuallyCleared: false
      };
      if (mode === 'unrecorded') {
        return {
          ...base,
          status: 'unrecorded' as const,
          achievementCardSent: false,
          earlyPrepCardSent: false,
          autoMarkedByDailyCard: false,
          reason: ''
        };
      }
      if (mode === 'completed') {
        return {
          ...base,
          status: 'present' as const,
          achievementCardSent: true,
          earlyPrepCardSent: false,
          autoMarkedByDailyCard: true,
          reason: 'البطاقة اليومية — أنجزت'
        };
      }
      if (mode === 'early') {
        return {
          ...base,
          status: 'present' as const,
          achievementCardSent: true,
          earlyPrepCardSent: true,
          autoMarkedByDailyCard: true,
          reason: 'البطاقة اليومية — إنجاز مبكر (٥ فجراً – ٥ عصراً)'
        };
      }
      if (mode === 'excused') {
        return {
          ...base,
          status: 'absent_excused' as const,
          achievementCardSent: false,
          earlyPrepCardSent: false,
          autoMarkedByDailyCard: false,
          reason: existingAtt?.status === 'absent_excused' && existingAtt?.reason ? existingAtt.reason : 'بعذر'
        };
      }
      return {
        ...base,
        status: 'absent_unexcused' as const,
        achievementCardSent: false,
        earlyPrepCardSent: false,
        autoMarkedByDailyCard: false,
        reason: 'لم تنجز البطاقة اليومية'
      };
    };

    const syncSaqaaPlanActualPages = async (simRecord: Partial<AttendanceRecord>) => {
      if (!activeStudentPlan) return;
      const studentDailyCompleted = (dailyRecords || []).filter(
        r => r.studentId === student.id && r.status === 'completed'
      );
      const baseDaily = summarizeDailyPageProgress(studentDailyCompleted);
      const saqaaDailyTarget = resolveSaqaaDailyPageTarget(student, activeStudentPlan);
      const studentOtherAtt = (attendanceRecords || []).filter(
        a => a.studentId === student.id && a.date !== selectedDate
      );
      const simulatedAtt = [...studentOtherAtt, simRecord as any];
      const saqaaCardPages = summarizeSaqaaDailyCardPages(
        simulatedAtt,
        studentDailyCompleted,
        saqaaDailyTarget
      );
      const nextTotalPages = Math.round((baseDaily.newMemorizationPagesDone + saqaaCardPages) * 100) / 100;
      if (activeStudentPlan.newMemorization?.actualPages !== nextTotalPages) {
        await saveStudentPlan({
          ...activeStudentPlan,
          newMemorization: {
            ...activeStudentPlan.newMemorization,
            actualPages: nextTotalPages
          }
        });
      }
    };

    const nextPayload = buildAttendancePayload(nextStatus);
    await saveAttendance(nextPayload);
    await syncSaqaaPlanActualPages(nextPayload);

    showToast?.(
      `تم تحديث حالة ${student.name} إلى ${statusLabels[nextStatus]}`,
      'success',
      5000,
      {
        label: 'تراجع',
        onClick: async () => {
          const undoPayload = prevAttSnapshot
            ? {
                ...prevAttSnapshot,
                id: prevAttSnapshot.id || `att_${student.id}_${selectedDate}`,
                studentId: student.id,
                circleId: prevAttSnapshot.circleId || resolvedCircleId,
                date: selectedDate,
                reason: prevAttSnapshot.reason ?? ''
              }
            : buildAttendancePayload('unrecorded');
          await saveAttendance(undoPayload);
          if (activeStudentPlan) {
            if (typeof prevPlanActualPages === 'number' && Number.isFinite(prevPlanActualPages)) {
              await saveStudentPlan({
                ...activeStudentPlan,
                newMemorization: {
                  ...activeStudentPlan.newMemorization,
                  actualPages: prevPlanActualPages
                }
              });
            } else {
              await syncSaqaaPlanActualPages(undoPayload);
            }
          }
          showToast?.(`تم التراجع عن التحديث للطالبة ${student.name}`, 'info', 2500);
        }
      }
    );
  };

  const dayPresentCount = useMemo(() => {
    return circleStudents.filter(st => {
      const att = (attendanceRecords || []).find(a => a.studentId === st.id && a.date === selectedDate);
      const rec = (dailyRecords || []).find(r => r.studentId === st.id && r.date === selectedDate);
      return att?.status === 'present' || !!rec;
    }).length;
  }, [circleStudents, attendanceRecords, dailyRecords, selectedDate]);

  const dayEarlyPrepCount = useMemo(() => {
    return circleStudents.filter(st => {
      const att = (attendanceRecords || []).find(a => a.studentId === st.id && a.date === selectedDate);
      return !!att?.earlyPrepCardSent;
    }).length;
  }, [circleStudents, attendanceRecords, selectedDate]);

  const saqaaDailyStats = useMemo(() => {
    let completedOnly = 0;
    let early = 0;
    let excused = 0;
    let notCompleted = 0;
    for (const st of circleStudents) {
      const att = (attendanceRecords || []).find(a => a.studentId === st.id && a.date === selectedDate);
      if (!att) continue;
      if (att.earlyPrepCardSent) {
        early += 1;
      } else if (att.status === 'present' || att.achievementCardSent) {
        completedOnly += 1;
      } else if (att.status === 'absent_excused') {
        excused += 1;
      } else if (att.status === 'absent_unexcused' && !att.isManuallyCleared) {
        notCompleted += 1;
      }
    }
    return { completedOnly, early, excused, notCompleted };
  }, [circleStudents, attendanceRecords, selectedDate]);

  return (
    <div className="space-y-6 text-right pb-12" dir="rtl">
      {/* شريط رأس الصفحة */}
      <div className="bg-white dark:bg-stone-900 p-6 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#9A5643] shrink-0" />
            <h1 className="text-xl font-bold text-stone-800 dark:text-stone-100 font-quran">
              {isSaqaaMode
                ? 'البطاقة اليومية والحضور (سقاء الغيم)'
                : 'سجل التسميع والمراجعة اليومية (الأحد – الأربعاء)'}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1">
              <span>{isSaqaaMode ? `اختبار الحلقة يوم ${circleExamDayLabel}` : 'حضور وتحضير مبكر تلقائي'}</span>
              <Zap className="w-3 h-3 text-[#9A5643]" />
            </span>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {isSaqaaMode
              ? 'الإنجاز المبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً) — يُضاف مقدار الحفظ اليومي تلقائياً لخطة الطالبة، والتسميع الأسبوعي يُرصد من الجلسات الأسبوعية'
              : 'رصد الحفظ الجديد والمراجعة يسجّل الطالبة «حاضرة» تلقائياً، مع زر «تحضير مبكر» المباشر في كل صف'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <HijriDateNavigationBar
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
          />

          <div className="flex items-center gap-1.5 bg-[#FAF7F5] dark:bg-stone-800 px-3 py-2 rounded-2xl border border-[#E2D5CC] dark:border-stone-700">
            <select
              value={selectedCircleId}
              onChange={e => setSelectedCircleId(e.target.value)}
              className="bg-transparent text-xs font-bold text-stone-800 dark:text-stone-100 outline-hidden cursor-pointer"
            >
              {availableCircles.map(c => (
                <option key={c.id} value={c.id} className="dark:bg-stone-900">
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* تنبيه سير عمل يوم الخميس (التحديات والمراجعة الثنائية) — للمسارات القياسية فقط */}
      {!isSaqaaMode && isSelectedDateThursday && (
        <div className="bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-bold">
            <Trophy className="w-4 h-4 text-[#9A5643] shrink-0" />
            <span>
              يوم الخميس مخصص حصرياً لـ «التحديات والمراجعة الثنائية» — لا يُطلب إدخال تسميع يومي منفصل هنا، ويتم تسجيل حضور الخميس تلقائياً عند تقييم التحدي أو منح (+2 نقاط) في قسم التحديات.
            </span>
          </div>
        </div>
      )}

      {/* تنبيهات سقاء الغيم: راحة الجمعة أو يوم الاختبار الأسبوعي */}
      {isSaqaaMode && isSelectedDateFriday && (
        <div className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-4 flex items-center gap-2 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>يوم الجمعة — راحة أسبوعية في مسار سقاء الغيم (لا تُحتسب بطاقة مفقودة أو غياب)</span>
        </div>
      )}
      {isSaqaaMode && !isSelectedDateFriday && isCircleWeeklyExamDay && (
        <div className="bg-[#FDF6F2] border border-[#E5C3B3] rounded-2xl p-4 flex items-center gap-2 text-xs font-bold text-theme-primary">
          <Award className="w-4 h-4 text-theme-primary shrink-0" />
          <span>يوم التسميع والاختبار الأسبوعي لحلقة ({selectedCircle?.name || 'الحلقة'}) — يوم {circleExamDayLabel}</span>
        </div>
      )}

      {/* قائمة الطالبات */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 overflow-hidden shadow-xs space-y-3">
        <div className="p-5 border-b border-stone-100 dark:border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-stone-800 dark:text-stone-100">
              طالبات حلقة ({selectedCircle?.name || 'المحددة'}) — تاريخ: {formatHijriDate(selectedDate)}
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-stone-500">
              <span>إجمالي طالبات الحلقة: <strong className="privacy-count-digit">{circleStudents.length}</strong> طالبة</span>
              {isSaqaaMode ? (
                <>
                  <span>•</span>
                  <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>أنجزت: <span className="privacy-count-digit">{saqaaDailyStats.completedOnly}</span></span>
                  </span>
                  <span>•</span>
                  <span className="text-[#9A5643] font-bold inline-flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#9A5643]" />
                    <span>إنجاز مبكر: <span className="privacy-count-digit">{saqaaDailyStats.early}</span></span>
                  </span>
                  <span>•</span>
                  <span className="text-amber-700 font-bold inline-flex items-center gap-1">
                    <span>بعذر: <span className="privacy-count-digit">{saqaaDailyStats.excused}</span></span>
                  </span>
                  <span>•</span>
                  <span className="text-rose-700 font-bold inline-flex items-center gap-1">
                    <span>لم تنجز: <span className="privacy-count-digit">{saqaaDailyStats.notCompleted}</span></span>
                  </span>
                </>
              ) : (
                <>
                  <span>•</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                    <span>الحاضرات: <span className="privacy-count-digit">{dayPresentCount}</span> / <span className="privacy-count-digit">{circleStudents.length}</span></span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  </span>
                  <span>•</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#9A5643]" />
                    <span>تحضير مبكر: <span className="privacy-count-digit">{dayEarlyPrepCount}</span></span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-2.5" />
            <input
              type="text"
              placeholder="بحث باسم الطالبة..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl pr-9 pl-3 py-2 text-xs outline-hidden"
            />
          </div>
        </div>

        <div className="divide-y divide-stone-100 dark:divide-stone-800">
          {circleStudents.map(st => {
            const record = (dailyRecords || []).find(
              r => r.studentId === st.id && r.date === selectedDate
            );
            const attRecord = (attendanceRecords || []).find(
              a => a.studentId === st.id && a.date === selectedDate
            );
            const isEarlyPrep = !!attRecord?.earlyPrepCardSent;
            const isAchievementCard = !!attRecord?.achievementCardSent;
            const isMissedCard = attRecord?.status === 'absent_unexcused' && !attRecord?.isManuallyCleared;
            const missedCardsCount = isSaqaaMode ? getSaqaaMissedCardsCount(st.id) : 0;
            const isPresent = attRecord?.status === 'present' || !!record;
            const isRecordLocked = Boolean((record?.isLocked && record?.isArchived) || (attRecord?.isLocked && attRecord?.isArchived));

            return (
              <div 
                key={st.id} 
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-stone-50/50 dark:hover:bg-stone-800/30 transition"
              >
                <div 
                  onClick={() => setViewingStudentRecord(st)}
                  className="flex items-center gap-3 cursor-pointer group p-1.5 -m-1.5 rounded-2xl hover:bg-stone-100/70 dark:hover:bg-stone-800/70 transition select-none"
                  title="انقر لفتح كشف سجل الطالبة ومتابعة محفوظاتها ودرجاتها"
                >
                  <div className="w-10 h-10 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800 flex items-center justify-center font-bold text-sm text-[#8E5364] dark:text-[#E8BDC8] group-hover:bg-[#8E5364] group-hover:text-white transition shadow-2xs shrink-0">
                    <span className="privacy-student-name">{st.name.charAt(0)}</span>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-bold text-stone-900 dark:text-stone-100 text-sm group-hover:text-[#8E5364] dark:group-hover:text-[#E8BDC8] transition flex items-center gap-1">
                        <span className="privacy-student-name">{st.name}</span>
                        <FileText className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#8E5364] transition opacity-70" />
                      </h4>
                      {isSaqaaMode ? (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                            isEarlyPrep
                              ? 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]'
                              : (attRecord?.status === 'present' || isAchievementCard)
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                              : attRecord?.status === 'absent_excused'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : isMissedCard
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-stone-100 text-stone-500 border-stone-200'
                          }`}
                        >
                          {isEarlyPrep ? (
                            <>
                              <Zap className="w-3 h-3 text-[#9A5643]" />
                              <span>إنجاز مبكر</span>
                            </>
                          ) : (attRecord?.status === 'present' || isAchievementCard) ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>أنجزت</span>
                            </>
                          ) : attRecord?.status === 'absent_excused' ? (
                            <span>بعذر</span>
                          ) : isMissedCard ? (
                            <span>لم تنجز</span>
                          ) : (
                            <span>بانتظار الرصد</span>
                          )}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleQuickTogglePresent(st);
                          }}
                          title={isPresent ? 'الطالبة مسجلة حاضرة — انقري لتغيير الحالة' : 'انقري لتسجيل الطالبة حاضرة مباشرة'}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer inline-flex items-center gap-1 ${
                            isPresent
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/50'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-500 border-stone-200 dark:border-stone-700 hover:border-emerald-300 hover:text-emerald-700'
                          }`}
                        >
                          {isPresent ? (
                            <>
                              <span>حاضرة</span>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            </>
                          ) : (
                            <span>تسجيل حضور +</span>
                          )}
                        </button>
                      )}
                      {isSaqaaMode && missedCardsCount >= 2 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-theme-primary" />
                          <span>فقدت بطاقتين بدون عذر ({missedCardsCount})</span>
                        </span>
                      )}
                      {isRecordLocked && (
                        <span
                          title={record?.archivedCycleLabel || attRecord?.archivedCycleLabel || 'سجل شهر مؤرشف ومقفل'}
                          className="px-2 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <Lock className="w-3 h-3 text-[#9A5643]" />
                          <span>سجل مقفل (مؤرشف)</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="text-[11px] text-stone-400 font-mono">
                        <span className="privacy-phone">{st.code}</span>
                      </span>
                      {isSaqaaMode && st.dailyMemorizationTarget && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] text-[10px] font-bold">
                          {st.dailyMemorizationTarget === 'full_page' ? 'صفحة كاملة يومياً' : 'نصف صفحة يومياً'}
                        </span>
                      )}
                      {isSaqaaMode && st.planApprovalStatus && (
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          st.planApprovalStatus === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {st.planApprovalStatus === 'approved' ? 'الخطة معتمدة' : 'بانتظار خطة الطالبة'}
                        </span>
                      )}
                      <span className="text-[10px] text-[#8E5364] dark:text-[#E8BDC8] font-bold underline inline-flex items-center gap-1">
                        <span>فتح كشف السجل</span>
                        <ScrollText className="w-3 h-3 text-[#9A5643]" />
                      </span>
                    </div>
                  </div>
                </div>

                {isSaqaaMode ? (
                  <div className="flex flex-col sm:items-end gap-2">
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isRecordLocked}
                        onClick={() => handleSetSaqaaDailyStatus(st, 'completed')}
                        className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold border transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                          !isEarlyPrep && (attRecord?.status === 'present' || isAchievementCard)
                            ? 'bg-[#2D5A43] text-white border-[#2D5A43] shadow-xs'
                            : 'bg-[#FAF6F2] hover:bg-emerald-50 text-stone-700 hover:text-emerald-800 border-[#E2D5CC]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>أنجزت</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRecordLocked}
                        onClick={() => handleSetSaqaaDailyStatus(st, 'early')}
                        title="الإنجاز المبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً)"
                        className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold border transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                          isEarlyPrep
                            ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                            : 'bg-[#FAF6F2] hover:bg-[#FDF6F2] text-theme-primary border-[#E2D5CC]'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>إنجاز مبكر</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRecordLocked}
                        onClick={() => handleSetSaqaaDailyStatus(st, 'excused')}
                        className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold border transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                          attRecord?.status === 'absent_excused'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-[#FAF6F2] hover:bg-amber-50 text-stone-700 hover:text-amber-800 border-[#E2D5CC]'
                        }`}
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>بعذر</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRecordLocked || isSelectedDateFriday}
                        title={isSelectedDateFriday ? 'يوم الجمعة راحة أسبوعية' : 'تسجيل عدم إنجاز البطاقة اليومية'}
                        onClick={() => handleSetSaqaaDailyStatus(st, 'not_completed')}
                        className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold border transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                          isMissedCard
                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                            : 'bg-[#FAF6F2] hover:bg-rose-50 text-stone-700 hover:text-rose-700 border-[#E2D5CC]'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>لم تنجز</span>
                      </button>
                    </div>
                  </div>
                ) : (
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  {(() => {
                    const stPlan = (studentPlans || []).find(p => p.studentId === st.id && p.status === 'active')
                      || (studentPlans || []).find(p => p.studentId === st.id);
                    const isStFreeMem = Boolean(stPlan?.newMemorization?.isFreeMemorization);
                    const stCumulativePages = allStudentScores?.[st.id]?.newMemorizationPagesDone ?? 0;

                    if (!record) {
                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          {isStFreeMem && (
                            <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-[11px] font-extrabold inline-flex items-center gap-1">
                              <Unlock className="w-3.5 h-3.5 text-[#9A5643]" />
                              <span>الحفظ الحر • إجمالي المنجز: {stCumulativePages} صفحة متقنة</span>
                            </span>
                          )}
                          {isSelectedDateThursday ? (
                            <span className="px-3 py-1 rounded-xl bg-[#FAF6F2] dark:bg-stone-800 text-[#8E5364] dark:text-[#E8BDC8] border border-[#E8DFD8] dark:border-stone-700 text-xs font-bold inline-flex items-center gap-1.5">
                              <Trophy className="w-3.5 h-3.5 text-[#9A5643]" />
                              <span>يوم التحديات والمراجعة الثنائية</span>
                            </span>
                          ) : (
                            <span className="text-xs text-stone-400">
                              {isStFreeMem ? 'رصد تراكمي مفتوح حسب الاستطاعة' : 'بانتظار رصد التسميع'}
                            </span>
                          )}
                        </div>
                      );
                    }

                    const isStNewMemEnabled = stPlan ? stPlan.newMemorization?.enabled !== false : true;
                    return (
                      <div className="flex flex-wrap items-center gap-2 text-left">
                        {isStFreeMem && (
                          <span className="px-2.5 py-0.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                            <Unlock className="w-3 h-3 text-[#9A5643]" />
                            <span>الحفظ الحر (إجمالي الشهر: {stCumulativePages} ص)</span>
                          </span>
                        )}
                        <div className="text-xs text-stone-500 text-right">
                          <span>الدرجة: <strong className="text-[#8E5364] font-bold"><span className="privacy-score-digit">{record.recitationScore}</span>/10</strong></span>
                          {isStNewMemEnabled && (
                            <>
                              <span className="mx-1.5">•</span>
                              <span>التحضير: <strong className="text-emerald-700 dark:text-emerald-400 font-bold"><span className="privacy-score-digit">{record.preparationScore ?? 10}</span>/10</strong></span>
                              <span className="mx-1.5">•</span>
                              <span>{isStFreeMem ? 'الحفظ الحر:' : 'الأوجه المنجزة:'} <strong className="text-stone-800 dark:text-stone-200"><span className="privacy-score-digit">{record.newMemorizationPages ?? 0}</span> ص</strong></span>
                            </>
                          )}
                          {!isStNewMemEnabled && (
                            <>
                              <span className="mx-1.5">•</span>
                              <span>المراجعة: <strong className="text-stone-800 dark:text-stone-200"><span className="privacy-score-digit">{record.revisionPages ?? 0}</span> ص</strong></span>
                            </>
                          )}
                          <span className="mx-1.5">•</span>
                          <span>أخطاء: <strong className="text-[#9A5643]"><span className="privacy-score-digit">{record.memorizationMistakes ?? 0}</span></strong></span>
                        </div>
                        {!isStFreeMem && isStNewMemEnabled && (record.newOutcome === 'redo' || record.isRedoSession) ? (
                          <div className="px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1">
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة للتثبيت</span>
                          </div>
                        ) : !isStFreeMem && isStNewMemEnabled && record.newOutcome === 'excused' ? (
                          <div className="px-3 py-1 rounded-xl bg-[#FDF6F2] dark:bg-stone-800 border border-[#E5C3B3] text-[#9A5643] font-bold text-xs flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>اعتذار / لم يُنجز</span>
                          </div>
                        ) : (
                          <div className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 font-bold text-xs inline-flex items-center gap-1">
                            <span>تم الرصد</span>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex items-center gap-2 flex-nowrap">
                    {/* زر التحضير المبكر (أيقونة فقط) */}
                    <button
                      type="button"
                      onClick={() => handleQuickToggleEarlyPrep(st)}
                      title="تحضير مبكر"
                      aria-label="تحضير مبكر"
                      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition cursor-pointer active:scale-95 select-none border ${
                        isEarlyPrep
                          ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-xs'
                          : 'bg-[#FAF6F2] dark:bg-stone-800 hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] dark:border-stone-700 hover:border-theme-primary'
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                    </button>

                    {/* زر واجب «أتقني» للتجويد اليومي (أيقونة فقط — للمسارات القياسية فقط) */}
                    {(() => {
                      const stAtqInfo = getScheduledAtqiniInfo(st, selectedDate);
                      const stAtqSub = getStudentDailyAtqiniSub(st.id, selectedDate, stAtqInfo.ass);
                      const isAtqCompleted = Boolean(stAtqSub && stAtqSub.status === 'completed');

                      return (
                        <button
                          type="button"
                          onClick={() => handleOpenModal(st.id, record, true)}
                          title="واجب أتقني للتجويد"
                          aria-label="واجب أتقني للتجويد"
                          className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition cursor-pointer active:scale-95 select-none border ${
                            isAtqCompleted
                              ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-xs'
                              : 'bg-[#FAF6F2] dark:bg-stone-800 hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] dark:border-stone-700 hover:border-theme-primary'
                          }`}
                        >
                          <Award className="w-4 h-4" />
                        </button>
                      );
                    })()}

                    {!isRecordLocked && (!isSelectedDateThursday || !!record) && (
                      <button
                        type="button"
                        onClick={() => handleOpenModal(st.id)}
                        className="px-4 py-2 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 whitespace-nowrap shrink-0 bg-[#8E5364] hover:bg-[#744251]"
                        title={
                          record
                            ? 'تعديل هذا الرصد'
                            : 'رصد التسميع اليومي (يسجل الطالبة حاضرة تلقائياً)'
                        }
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{record ? 'تعديل الرصد' : 'رصد التسميع'}</span>
                      </button>
                    )}

                    {record && !isRecordLocked && (
                      <button
                        type="button"
                        onClick={() => setRecordToDelete(record)}
                        className="w-9 h-9 inline-flex items-center justify-center shrink-0 text-stone-400 hover:text-rose-600 rounded-xl hover:bg-rose-50 transition cursor-pointer border border-stone-200 dark:border-stone-800"
                        title="حذف هذا الرصد"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                )}
              </div>
            );
          })}

          {circleStudents.length === 0 && (
            <div className="p-8 text-center text-stone-400 text-xs">
              لا توجد طالبات في هذه الحلقة.
            </div>
          )}
        </div>
      </div>

      {/* ===================== النافذة المنبثقة لرصد التسميع اليومي ===================== */}
      {activeModalStudentId && modalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-[#1A1A1E] border border-[#E2D5CC] dark:border-stone-800 rounded-3xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl text-right" dir="rtl">
            
            {/* رأس النافذة */}
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-quran flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#9A5643]" />
                  <span>
                    {isModalSaqaa && isCircleWeeklyExamDay
                      ? `رصد الاختبار الأسبوعي: ${modalStudent.name}`
                      : `رصد تسميع: ${modalStudent.name}`}
                  </span>
                </h3>
                <span className="text-[11px] text-stone-400 font-bold inline-flex items-center gap-1">
                  <span>{formatHijriDate(selectedDate)} • يُسجَّل الحضور تلقائياً عند الحفظ</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const modalAtt = (attendanceRecords || []).find(
                    a => a.studentId === modalStudent.id && a.date === selectedDate
                  );
                  const modalEarly = !!modalAtt?.earlyPrepCardSent;
                  return (
                    <button
                      type="button"
                      onClick={() => handleQuickToggleEarlyPrep(modalStudent)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer border ${
                        modalEarly
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs ring-2 ring-emerald-500/20'
                          : 'bg-white text-stone-600 border-stone-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-400'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      <span>{isModalSaqaa ? 'إنجاز مبكر قبل ٥ عصراً' : 'تحضير مبكر'}</span>
                      {modalEarly && <Check className="w-3 h-3" />}
                    </button>
                  );
                })()}
                <button 
                  onClick={() => setActiveModalStudentId(null)}
                  className="p-1 rounded-xl text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* ===================== لافتة عرض مقرر اليوم تلقائياً (Scheduled Daily Targets / Free Memorization) ===================== */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-l from-[#FAF0F3] to-[#FAF7F5] dark:from-stone-900 dark:to-stone-900/70 border border-[#E2D5CC] dark:border-stone-700 space-y-2 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#744251] dark:text-[#E8BDC8] flex items-center gap-1.5">
                  <span>{isFreeMemorization ? '🔓' : '🎯'}</span>
                  <span>
                    {isFreeMemorization
                      ? 'الحفظ الحر: رصد تراكمي مفتوح حسب استطاعة الطالبة'
                      : 'مقرر اليوم المجدول تلقائياً (حسب خطة الطالبة):'}
                  </span>
                </span>
                {isFreeMemorization ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold">
                    إجمالي المنجز الشهري: {(allStudentScores?.[modalStudent.id]?.newMemorizationPagesDone ?? 0)} صفحة متقنة 🌟
                  </span>
                ) : (form.isRolledOverRedo || form.newOutcome === 'redo') ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold animate-pulse">
                    مقرر مُعاد للتثبيت ⏳
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white/90 dark:bg-stone-800/90 border border-[#E8DFD8] dark:border-stone-700">
                  <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 block mb-0.5">
                    {isFreeMemorization ? '🔓 الحفظ الحر:' : '📖 مقرر الحفظ الجديد لليوم:'}
                  </span>
                  {isNewMemPlanEnabled ? (
                    <div className="font-bold text-stone-800 dark:text-stone-100 flex flex-wrap items-center gap-1">
                      <span>{form.recitedPortion}</span>
                      <span className="text-[11px] font-extrabold text-[#8E5364] dark:text-[#E8BDC8]">
                        ({isFreeMemorization ? 'المقدار المسمّع اليوم:' : 'المقدار:'} {formatPaceLabel(Number(form.newOutcome === 'mastered' ? form.newPages : form.attemptedNewPages || 0.5))})
                      </span>
                    </div>
                  ) : (
                    <span className="text-stone-400 font-bold">معطّل لهذا الشهر 🔒</span>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-white/90 dark:bg-stone-800/90 border border-[#E8DFD8] dark:border-stone-700">
                  <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 block mb-0.5">
                    {isNooraniaTrack ? '🔤 مقرر القاعدة النورانية ومراجعة التمكين لليوم:' : '🔄 مقرر المراجعة لليوم:'}
                  </span>
                  {isMinorRevPlanEnabled || isTamkeenRevPlanEnabled ? (
                    <div className="font-bold text-stone-800 dark:text-stone-100 space-y-0.5 text-[11px]">
                      {isMinorRevPlanEnabled && (
                        <div>
                          <span className="text-amber-700 dark:text-amber-400">
                            {isNooraniaTrack ? 'القاعدة النورانية: ' : 'صغرى: '}
                          </span>
                          <span>
                            {isNooraniaTrack
                              ? (form.nooraniaLessonText || formatNooraniaRangeLabel(form.minorFromLesson, form.minorToLesson))
                              : formatPortionText(form.minorFromSurah, form.minorFromAyah, form.minorToSurah, form.minorToAyah)}
                          </span>
                        </div>
                      )}
                      {isTamkeenRevPlanEnabled && (
                        <div>
                          <span className="text-stone-500">تمكين: </span>
                          <span>{formatPortionText(form.majorFromSurah, form.majorFromAyah, form.majorToSurah, form.majorToAyah)}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-stone-400 font-bold">معطّل لهذا الشهر 🔒</span>
                  )}
                </div>
              </div>
            </div>

            {/* ===================== 1. قسم الحفظ الجديد / الحفظ الحر (المقرر والدرجة والأخطاء) ===================== */}
            <div className="p-4 rounded-3xl bg-[#FAF7F5] dark:bg-stone-900/60 border border-[#E2D5CC] dark:border-stone-800 space-y-4">
              
              {/* صندوق الدرجة النهائية المحصلة */}
              <div className="p-4 rounded-2xl bg-white dark:bg-stone-900 border border-[#EAE2DC] dark:border-stone-800 text-center space-y-1 shadow-2xs">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    {isFreeMemorization
                      ? 'الدرجة النهائية المحصلة لجودة التسميع في الحفظ الحر (من 10):'
                      : 'الدرجة النهائية المحصلة للحفظ (من 10):'}
                  </span>
                  {!isFreeMemorization && form.newOutcome === 'redo' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      يحتاج إعادة وتثبيت 🔄
                    </span>
                  )}
                </div>
                <div className="text-4xl font-extrabold text-[#744251] dark:text-[#E8BDC8] font-mono tracking-tight pt-1">
                  {calculatedNewScore}
                </div>
                <span className="text-[11px] text-stone-400 block pt-0.5">
                  تُحسب تلقائياً وفق معادلة الخصم المعتمدة بنظام المعايير
                </span>
              </div>

              {/* عدادات الأخطاء الثلاثة بأزرار (+ / -) وكتابة يدوية */}
              <div className="grid grid-cols-3 gap-2.5">
                <CounterStepper
                  label="أخطاء الحفظ"
                  value={form.hifzErrors}
                  onChange={v => setForm({ ...form, hifzErrors: v })}
                  step={1}
                  min={0}
                  deductionNote={`-${hifzDeduction}`}
                  variant="danger"
                />

                <CounterStepper
                  label="التنبيهات"
                  value={form.alerts}
                  onChange={v => setForm({ ...form, alerts: v })}
                  step={1}
                  min={0}
                  deductionNote={`-${alertDeduction}`}
                  variant="warning"
                />

                <CounterStepper
                  label="أخطاء التجويد"
                  value={form.tajweedErrors}
                  onChange={v => setForm({ ...form, tajweedErrors: v })}
                  step={1}
                  min={0}
                  deductionNote={`-${tajweedDeduction}`}
                  variant="purple"
                />
              </div>

              {/* مقرر الحفظ الجديد أو الحفظ الحر (يتزامن مع تفعيل/تعطيل القسم في الخطة الشهرية) */}
              {isNewMemPlanEnabled ? (
                <div className="p-3.5 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5 text-[#8E5364]" />
                      <span>{isFreeMemorization ? 'الحفظ الحر' : 'مقرر الحفظ الجديد:'}</span>
                      {isFreeMemorization ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-extrabold">
                          🔓 رصد تراكمي مفتوح حسب الاستطاعة
                        </span>
                      ) : (form.isRolledOverRedo || form.newOutcome === 'redo') ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                          مقرر مُعاد للتثبيت ⏳
                        </span>
                      ) : null}
                    </span>
                    
                    <div className="flex items-center gap-1.5 bg-[#FAF7F5] dark:bg-stone-800 px-2.5 py-1 rounded-xl border border-[#E2D5CC] dark:border-stone-700">
                      <span className="text-[11px] text-stone-500 font-bold">
                        {isFreeMemorization ? 'المقدار المسمّع اليوم (أوجه):' : 'الأوجه المعتمدة بالخطة:'}
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="20"
                        step="0.25"
                        value={form.newOutcome === 'mastered' ? form.newPages : 0}
                        disabled={form.newOutcome !== 'mastered'}
                        onChange={e => {
                          const val = Math.min(20, Math.max(0, parseFloat(e.target.value) || 0));
                          setForm({ ...form, newPages: val, attemptedNewPages: val || form.attemptedNewPages });
                        }}
                        className="w-16 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg py-0.5 outline-hidden focus:border-[#8E5364] disabled:opacity-50"
                      />
                    </div>
                  </div>

                  {/* في وضع الحفظ الحر: أزرار سريعة لاختيار أي مقدار (ربع، نصف، ثلاثة أرباع، وجه، وجه ونصف، وجهان) بدون تنبيهات نقص نصاب */}
                  {isFreeMemorization ? (
                    <div className="space-y-2 p-2.5 rounded-xl bg-gradient-to-l from-[#FAF0F3] to-[#FAF7F5] dark:from-stone-800 dark:to-stone-800/70 border border-[#E2D5CC] dark:border-stone-700">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <span className="font-bold text-[#744251] dark:text-[#E8BDC8]">
                          اختاري المقدار الذي سمّعته الطالبة اليوم (يُجمع تلقائياً في رصيدها الشهري 🌟):
                        </span>
                        <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                          الرصيد بعد جلسة اليوم: {Math.round(((allStudentScores?.[modalStudent.id]?.newMemorizationPagesDone ?? 0) - (editingRecordId ? (dailyRecords.find(r => r.id === editingRecordId)?.newMemorizationPages || 0) : 0) + (form.newOutcome === 'mastered' ? Number(form.newPages || 0) : 0)) * 100) / 100} صفحة متقنة
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { val: 0.25, label: 'ربع وجه (0.25)' },
                          { val: 0.5, label: 'نصف وجه (0.5)' },
                          { val: 0.75, label: 'ثلاثة أرباع (0.75)' },
                          { val: 1.0, label: 'وجه كامل (1.0)' },
                          { val: 1.5, label: 'وجه ونصف (1.5)' },
                          { val: 2.0, label: 'وجهان (2.0)' }
                        ].map(opt => {
                          const isSelectedVal = form.newOutcome === 'mastered' && Number(form.newPages) === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => {
                                const end = computeDailyPortionEnd(form.newFromSurah, form.newFromAyah, opt.val);
                                const portionTxt = formatPortionText(form.newFromSurah, form.newFromAyah, end.toSurah, end.toAyah);
                                setForm(prev => ({
                                  ...prev,
                                  newOutcome: 'mastered',
                                  newPages: opt.val,
                                  attemptedNewPages: opt.val,
                                  newToSurah: end.toSurah,
                                  newToAyah: end.toAyah,
                                  recitedPortion: portionTxt
                                }));
                              }}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                isSelectedVal
                                  ? 'bg-[#8E5364] text-white border-[#8E5364] shadow-2xs'
                                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-[#8E5364]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    /* أزرار الرصد الذكية بضغطة واحدة للخطط المجدولة (أُنجز بإتقان / إعادة وتثبيت / اعتذار) */
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold text-stone-600 dark:text-stone-400">
                        حالة إنجاز الحفظ الجديد لليوم (بنقرة واحدة):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setForm(prev => ({
                              ...prev,
                              newOutcome: 'mastered',
                              newPages: prev.attemptedNewPages || 0.5
                            }))
                          }
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            form.newOutcome === 'mastered'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>أُنجز بإتقان</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setForm(prev => ({
                              ...prev,
                              newOutcome: 'redo',
                              newPages: 0
                            }))
                          }
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            form.newOutcome === 'redo'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-xs ring-2 ring-amber-400/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-400'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>إعادة وتثبيت</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setForm(prev => ({
                              ...prev,
                              newOutcome: 'excused',
                              newPages: 0
                            }))
                          }
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            form.newOutcome === 'excused'
                              ? 'bg-[#9A5643] text-white border-[#9A5643] shadow-xs ring-2 ring-[#9A5643]/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-[#9A5643]'
                          }`}
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>لم يتم الإنجاز / اعتذار</span>
                        </button>
                      </div>

                      {form.newOutcome === 'redo' && (
                        <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          ⏳ تنبيه ذكي: سيتم تسجيل الطالبة «حاضرة»، وتجميد إضافة الأوجه (0 ص) في الخطة الشهرية اليوم، وترحيل نفس المقرر ({form.recitedPortion}) لجلسة الغد بوسم «مقرر مُعاد للتثبيت ⏳».
                        </div>
                      )}
                      {form.newOutcome === 'excused' && (
                        <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          📌 تبقى الأوجه المنجزة مجمّدة (0 ص) ويترحّل المقرر للجلسة القادمة دون التقدم في الخطة.
                        </div>
                      )}
                    </div>
                  )}

                  {/* تحديد السورة والآيات للحفظ الجديد */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">من سورة</label>
                      <select
                        value={form.newFromSurah}
                        onChange={e => handleNewPortionChange('newFromSurah', Number(e.target.value))}
                        className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      >
                        {QURAN_SURAHS.map(s => (
                          <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">من آية</label>
                      <input
                        type="number"
                        min="1"
                        value={form.newFromAyah}
                        onChange={e => handleNewPortionChange('newFromAyah', Number(e.target.value))}
                        className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">إلى سورة</label>
                      <select
                        value={form.newToSurah}
                        onChange={e => handleNewPortionChange('newToSurah', Number(e.target.value))}
                        className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      >
                        {QURAN_SURAHS.map(s => (
                          <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">إلى آية</label>
                      <input
                        type="number"
                        min="1"
                        value={form.newToAyah}
                        onChange={e => handleNewPortionChange('newToAyah', Number(e.target.value))}
                        className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      />
                    </div>
                  </div>

                  {/* نص المقرر التسميعي - كتابة وتعديل يدوي */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400">
                      نص المقرر الذي تم تسميعه:
                    </label>
                    <input
                      type="text"
                      value={form.recitedPortion}
                      onChange={e => setForm({ ...form, recitedPortion: e.target.value })}
                      placeholder="مثال: من سورة البقرة آية ١ إلى ٢٥"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F5] dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-xl text-xs text-stone-800 dark:text-stone-100 outline-hidden focus:ring-2 focus:ring-[#8E5364]"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-stone-100/80 dark:bg-stone-800/50 rounded-2xl border border-stone-200 dark:border-stone-700 flex items-center justify-between text-xs text-stone-500">
                  <span className="font-bold">١. خطة ومقرر الحفظ الجديد</span>
                  <span className="px-2.5 py-1 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 text-[11px] font-bold">
                    معطّل لهذا الشهر في الخطة الشهرية 🔒
                  </span>
                </div>
              )}

              {/* ملاحظات وتوجيهات للمعلمة */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                  ملاحظات وتوجيهات للمعلمة (اختياري):
                </label>
                <textarea
                  rows={2}
                  placeholder="مثال: إتقان ممتاز مع الانتباه لمراتب الغنن..."
                  value={form.notes}
                  onChange={e => setForm({ ...form, notes: e.target.value })}
                  className="w-full p-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl text-xs text-stone-800 dark:text-stone-100 outline-hidden resize-none focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>
            </div>

            {/* ===================== 2. المراجعة الصغرى (الربط القريب) أو مسار القاعدة النورانية ===================== */}
            {isMinorRevPlanEnabled ? (
              <div className="p-4 rounded-2xl bg-[#FCFAF8] dark:bg-stone-900/60 border border-[#EFEAE5] dark:border-stone-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-xs text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <span>{isNooraniaTrack ? '🔤' : '🔄'}</span>
                    <span>
                      {isNooraniaTrack
                        ? 'القاعدة النورانية (رصد الدرس والصفحات والتهجي):'
                        : 'المراجعة الصغرى (الربط القريب):'}
                    </span>
                  </h4>

                  {/* الأوجه / الدروس المنجزة للمراجعة الصغرى أو القاعدة النورانية */}
                  <div className="flex items-center gap-1.5 bg-white dark:bg-stone-800 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700">
                    <span className="text-[11px] text-stone-500 font-bold">
                      {isNooraniaTrack ? 'الدروس / الصفحات المنجزة:' : 'الأوجه المنجزة:'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      value={form.minorOutcome === 'mastered' ? form.minorPages : 0}
                      disabled={form.minorOutcome !== 'mastered'}
                      onChange={e => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setForm({ ...form, minorPages: val, attemptedMinorPages: val || form.attemptedMinorPages });
                      }}
                      className="w-16 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] font-mono bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg py-0.5 outline-hidden focus:border-[#8E5364] disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* أزرار الرصد الذكية للمراجعة الصغرى / القاعدة النورانية */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        minorOutcome: 'mastered',
                        minorPages: prev.attemptedMinorPages || 1,
                        minorDone: true
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.minorOutcome === 'mastered'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>✅ أُنجز بإتقان</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        minorOutcome: 'redo',
                        minorPages: 0,
                        minorDone: false
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.minorOutcome === 'redo'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>🔄 إعادة وتثبيت</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        minorOutcome: 'excused',
                        minorPages: 0,
                        minorDone: false
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.minorOutcome === 'excused'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>❌ لم يتم الإنجاز / اعتذار</span>
                  </button>
                </div>

                {isNooraniaTrack ? (
                  /* حقول رصد درس وصفحات وتهجي القاعدة النورانية */
                  <div className="space-y-2.5 text-xs pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-stone-500 mb-1">من درس القاعدة النورانية</label>
                        <select
                          value={form.minorFromLesson}
                          onChange={e => {
                            const fromL = Number(e.target.value);
                            const toL = Math.max(fromL, form.minorToLesson);
                            setForm(prev => ({
                              ...prev,
                              minorFromLesson: fromL,
                              minorToLesson: toL,
                              nooraniaLessonText: formatNooraniaRangeLabel(fromL, toL)
                            }));
                          }}
                          className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                        >
                          {NOORANIA_LESSONS.map(l => (
                            <option key={l.number} value={l.number}>{l.number}. {l.title}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-stone-500 mb-1">إلى درس القاعدة النورانية</label>
                        <select
                          value={form.minorToLesson}
                          onChange={e => {
                            const toL = Number(e.target.value);
                            setForm(prev => ({
                              ...prev,
                              minorToLesson: toL,
                              nooraniaLessonText: formatNooraniaRangeLabel(prev.minorFromLesson, toL)
                            }));
                          }}
                          className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                        >
                          {NOORANIA_LESSONS.map(l => (
                            <option key={l.number} value={l.number}>{l.number}. {l.title}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                        بيان الدرس والصفحات والتهجي الذي تم رصده اليوم:
                      </label>
                      <input
                        type="text"
                        value={form.nooraniaLessonText}
                        onChange={e => setForm(prev => ({ ...prev, nooraniaLessonText: e.target.value }))}
                        placeholder="مثال: الدرس الرابع (الحروف المتحركة) - صفحة ١١ مع التهجي المتقن"
                        className="w-full px-3.5 py-2 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs text-stone-800 dark:text-stone-100 outline-hidden focus:ring-2 focus:ring-[#8E5364]"
                      />
                    </div>
                  </div>
                ) : (
                  /* من سورة ومن آية إلى سورة وإلى آية */
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">من سورة</label>
                      <select
                        value={form.minorFromSurah}
                        onChange={e => handleMinorPortionChange('minorFromSurah', Number(e.target.value))}
                        className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      >
                        {QURAN_SURAHS.map(s => (
                          <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">من آية</label>
                      <input
                        type="number"
                        min="1"
                        value={form.minorFromAyah}
                        onChange={e => handleMinorPortionChange('minorFromAyah', Number(e.target.value))}
                        className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">إلى سورة</label>
                      <select
                        value={form.minorToSurah}
                        onChange={e => handleMinorPortionChange('minorToSurah', Number(e.target.value))}
                        className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      >
                        {QURAN_SURAHS.map(s => (
                          <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">إلى آية</label>
                      <input
                        type="number"
                        min="1"
                        value={form.minorToAyah}
                        onChange={e => handleMinorPortionChange('minorToAyah', Number(e.target.value))}
                        className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-stone-100/80 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 flex items-center justify-between text-xs text-stone-500">
                <span className="font-bold">
                  {isNooraniaTrack ? '٢. مسار القاعدة النورانية' : '٢. خطة المراجعة الصغرى (الربط القريب)'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 text-[11px] font-bold">
                  معطّل لهذا الشهر في الخطة الشهرية 🔒
                </span>
              </div>
            )}

            {/* ===================== 3. مراجعة التمكين (المراجعة الكبرى) ===================== */}
            {isTamkeenRevPlanEnabled ? (
              <div className="p-4 rounded-2xl bg-[#FCFAF8] dark:bg-stone-900/60 border border-[#EFEAE5] dark:border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <span>✨</span>
                    <span>مراجعة التمكين (المراجعة الكبرى):</span>
                  </h4>

                  {/* الأوجه المنجزة لمراجعة التمكين */}
                  <div className="flex items-center gap-1.5 bg-white dark:bg-stone-800 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700">
                    <span className="text-[11px] text-stone-500 font-bold">الأوجه المنجزة:</span>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      value={form.majorOutcome === 'mastered' ? form.majorPages : 0}
                      disabled={form.majorOutcome !== 'mastered'}
                      onChange={e => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setForm({ ...form, majorPages: val, attemptedMajorPages: val || form.attemptedMajorPages });
                      }}
                      className="w-16 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] font-mono bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg py-0.5 outline-hidden focus:border-[#8E5364] disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* أزرار الرصد الذكية لمراجعة التمكين */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        majorOutcome: 'mastered',
                        majorPages: prev.attemptedMajorPages || 2,
                        majorDone: true
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.majorOutcome === 'mastered'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>✅ أُنجز بإتقان</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        majorOutcome: 'redo',
                        majorPages: 0,
                        majorDone: false
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.majorOutcome === 'redo'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>🔄 إعادة وتثبيت</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm(prev => ({
                        ...prev,
                        majorOutcome: 'excused',
                        majorPages: 0,
                        majorDone: false
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center justify-center gap-1 ${
                      form.majorOutcome === 'excused'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span>❌ لم يتم الإنجاز / اعتذار</span>
                  </button>
                </div>

                {/* من سورة ومن آية إلى سورة وإلى آية */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">من سورة</label>
                    <select
                      value={form.majorFromSurah}
                      onChange={e => handleMajorPortionChange('majorFromSurah', Number(e.target.value))}
                      className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                    >
                      {QURAN_SURAHS.map(s => (
                        <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">من آية</label>
                    <input
                      type="number"
                      min="1"
                      value={form.majorFromAyah}
                      onChange={e => handleMajorPortionChange('majorFromAyah', Number(e.target.value))}
                      className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">إلى سورة</label>
                    <select
                      value={form.majorToSurah}
                      onChange={e => handleMajorPortionChange('majorToSurah', Number(e.target.value))}
                      className="w-full py-1.5 px-2 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                    >
                      {QURAN_SURAHS.map(s => (
                        <option key={s.number} value={s.number}>{s.number}. {s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-stone-500 mb-1">إلى آية</label>
                    <input
                      type="number"
                      min="1"
                      value={form.majorToAyah}
                      onChange={e => handleMajorPortionChange('majorToAyah', Number(e.target.value))}
                      className="w-full text-center py-1.5 border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 rounded-xl font-bold text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-stone-100/80 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 flex items-center justify-between text-xs text-stone-500">
                <span className="font-bold">٣. خطة مراجعة التمكين (المراجعة الكبرى)</span>
                <span className="px-2.5 py-1 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 text-[11px] font-bold">
                  معطّل لهذا الشهر في الخطة الشهرية 🔒
                </span>
              </div>
            )}

            {/* ===================== 4. معايير التحضير والإتقان (تظهر فقط عند تفعيل الحفظ الجديد) ===================== */}
            {isNewMemPlanEnabled && (
              <div className="p-4 rounded-2xl bg-[#FCFAF8] dark:bg-stone-900/60 border border-[#EFEAE5] dark:border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-xs font-bold text-stone-800 dark:text-stone-200">
                      معايير التحضير والإتقان (دليل مشكاة الغيم):
                    </span>
                    <span className="text-[10px] text-stone-400">
                      خاصة بمسار: {modalTrack?.name || 'المسار الحالي'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenMasteryEditor}
                    className="px-2.5 py-1 text-[11px] font-bold text-[#8E5364] dark:text-[#E8BDC8] bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl hover:bg-stone-50 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                  >
                    <span>{isEditingMastery ? 'إغلاق ✕' : '⚙️ تعديل أو إضافة معايير'}</span>
                  </button>
                </div>

                {/* لوحة التعديل الموحدة لكافة المعايير (كلها زي بعض) */}
                {isEditingMastery && (
                  <div className="p-3.5 bg-white dark:bg-stone-800 rounded-2xl border border-[#8E5364]/30 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between pb-1 border-b border-stone-100 dark:border-stone-700">
                      <span className="text-xs font-bold text-[#8E5364] dark:text-[#E8BDC8]">
                        إدارة معايير دليل الإتقان لمسار ({modalTrack?.name}):
                      </span>
                      <span className="text-[10px] text-stone-400">معايير موحدة قابلة للتعديل والإضافة والحذف</span>
                    </div>

                    {/* قائمة المعايير الموحدة الحالية */}
                    <div className="space-y-2">
                      {editingCriteriaList.map((crit, idx) => (
                        <div 
                          key={crit.id} 
                          className="p-2.5 bg-stone-50 dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex-1">
                            <input
                              type="text"
                              value={crit.title}
                              onChange={e => {
                                const nextTitle = e.target.value;
                                setEditingCriteriaList(prev => prev.map((c, i) => i === idx ? { ...c, title: nextTitle } : c));
                              }}
                              className="w-full text-xs font-bold text-stone-800 dark:text-stone-100 bg-transparent outline-hidden"
                              placeholder="اسم المعيار"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 bg-white dark:bg-stone-800 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700">
                              <span className="text-[10px] text-stone-400">المستهدف:</span>
                              <input
                                type="number"
                                min="1"
                                value={crit.count}
                                onChange={e => {
                                  const nextCount = Math.max(1, parseInt(e.target.value, 10) || 1);
                                  setEditingCriteriaList(prev => prev.map((c, i) => i === idx ? { ...c, count: nextCount } : c));
                                }}
                                className="w-12 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] bg-transparent outline-hidden"
                              />
                              <span className="text-[10px] text-stone-500 font-bold">{crit.unit || 'مرات'}</span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingCriteriaList(prev => prev.filter((_, i) => i !== idx));
                              }}
                              className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer transition"
                              title="حذف هذا المعيار"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* إضافة معيار جديد إلى القائمة */}
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-700 space-y-2">
                      <span className="block text-[11px] font-bold text-stone-700 dark:text-stone-300">
                        إضافة معيار جديد:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="اسم المعيار (مثال: الاستماع، التلاوة، التكرار، حفظ المعاني، التسميع للرفيقة...)"
                          value={newCritName}
                          onChange={e => setNewCritName(e.target.value)}
                          className="flex-1 py-1.5 px-2.5 bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl text-xs outline-hidden"
                        />
                        <input
                          type="number"
                          min="1"
                          value={newCritTimes}
                          onChange={e => setNewCritTimes(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="w-14 text-center py-1.5 bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold"
                          title="عدد المرات المستهدفة"
                        />
                        <input
                          type="text"
                          value={newCritUnit}
                          onChange={e => setNewCritUnit(e.target.value)}
                          placeholder="مرات"
                          className="w-14 text-center py-1.5 bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold"
                          title="الوحدة (مرات، مرة، حزب)"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newCritName.trim()) return;
                            const newC = {
                              id: `crit-${Date.now()}`,
                              title: newCritName.trim(),
                              count: Number(newCritTimes) || 1,
                              unit: newCritUnit.trim() || 'مرات'
                            };
                            setEditingCriteriaList(prev => [...prev, newC]);
                            setNewCritName('');
                          }}
                          className="px-2.5 py-1.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap active:scale-95 shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-700">
                      <button
                        type="button"
                        onClick={() => setIsEditingMastery(false)}
                        className="px-3 py-1.5 text-xs text-stone-500 hover:text-stone-700 cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveMasteryStandards}
                        className="px-4 py-1.5 text-xs font-bold text-white bg-[#8E5364] hover:bg-[#744251] rounded-xl transition shadow-xs cursor-pointer flex items-center gap-1 active:scale-95"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>حفظ وتطبيق المعايير</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* بطاقات المعايير الموحدة مع خانة كتابة الرقم يدوياً (تسمع مرة تحط 1 ومرتين تحط 2) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {activeCriteriaList.map(crit => {
                    const currentCount = criteriaCounts[crit.id] ?? 0;
                    const isDone = currentCount >= crit.count;
                    const isPartial = currentCount > 0 && !isDone;

                    return (
                      <div
                        key={crit.id}
                        className="p-3 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 space-y-2 hover:border-[#8E5364]/40 transition shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-bold text-xs text-stone-800 dark:text-stone-100 block">
                              {crit.title}
                            </span>
                            <span className="text-[10px] text-stone-400">
                              المستهدف: {crit.count} {crit.unit || 'مرات'}
                            </span>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isDone 
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' 
                              : isPartial 
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' 
                              : 'bg-stone-100 text-stone-500 dark:bg-stone-700 dark:text-stone-400'
                          }`}>
                            {isDone ? 'مكتمل ✅' : isPartial ? 'منجز جزئياً ⏳' : 'لم يُنجز'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-stone-100 dark:border-stone-700/60">
                          <label className="text-[11px] font-bold text-stone-600 dark:text-stone-400 cursor-pointer">
                            المنجز (اكتب الرقم):
                          </label>
                          
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCriteriaCounts(prev => ({
                                ...prev,
                                [crit.id]: Math.max(0, (Number(prev[crit.id]) || 0) - 1)
                              }))}
                              className="w-7 h-7 rounded-lg bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center font-bold hover:bg-stone-200 cursor-pointer active:scale-95"
                              title="إنقاص مرة واحدة"
                            >
                              -
                            </button>

                            <input
                              type="number"
                              min="0"
                              max="999"
                              value={criteriaCounts[crit.id] ?? 0}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0);
                                setCriteriaCounts(prev => ({ ...prev, [crit.id]: val }));
                              }}
                              className="w-14 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] font-mono bg-[#FAF7F5] dark:bg-stone-900 border-2 border-stone-200 dark:border-stone-700 focus:border-[#8E5364] rounded-lg py-1 outline-hidden"
                              title="اكتب عدد المرات المنجزة مباشرة"
                            />

                            <button
                              type="button"
                              onClick={() => setCriteriaCounts(prev => ({
                                ...prev,
                                [crit.id]: (Number(prev[crit.id]) || 0) + 1
                              }))}
                              className="w-7 h-7 rounded-lg bg-[#FAF7F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center font-bold hover:bg-stone-200 cursor-pointer active:scale-95"
                              title="زيادة مرة واحدة"
                            >
                              +
                            </button>

                            <span className="text-[10px] text-stone-400 font-bold mr-1">
                              {crit.unit || 'مرات'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* التقييم الآلي لدرجة التحضير اليومي من 10 */}
                {(() => {
                  const prepScore = prepScoreBreakdown.totalOutOf10;
                  const prepStatus: 'full' | 'partial' | 'needs_care' =
                    prepScore >= 9
                      ? 'full'
                      : prepScore >= 5
                        ? 'partial'
                        : 'needs_care';

                  return (
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-700/60 pb-2">
                        <div>
                          <span className="text-xs font-extrabold text-stone-800 dark:text-stone-100 block">
                            درجة التحضير اليومي المحسوبة تلقائياً (من 10):
                          </span>
                          <span className="text-[10px] text-stone-500">
                            الاستماع ({prepScoreBreakdown.listenPoints}/3) • التلاوة نظراً ({prepScoreBreakdown.recitePoints}/3) • التكرار المتقن ({prepScoreBreakdown.repeatPoints}/4)
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-3 py-1 rounded-xl font-mono text-base font-extrabold border ${
                            prepScore >= 9
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : prepScore >= 7
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                          }`}>
                            {prepScore} / 10
                          </span>
                          {prepScore >= 10 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold animate-in fade-in">
                              10/10 إتقان كامل ⭐
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, number> = {};
                            activeCriteriaList.forEach(c => { next[c.id] = c.count; });
                            setCriteriaCounts(next);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            prepStatus === 'full' && prepScore === 10
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-emerald-300'
                          }`}
                        >
                          <span>تحضير كامل (10/10) ⭐</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, number> = {};
                            activeCriteriaList.forEach(c => {
                              next[c.id] = Math.max(1, Math.floor(c.count / 2));
                            });
                            setCriteriaCounts(next);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            prepStatus === 'partial'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-xs ring-2 ring-amber-400/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-300'
                          }`}
                        >
                          <span>تحضير جزئي (نصف العدد) ⏳</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, number> = {};
                            activeCriteriaList.forEach(c => { next[c.id] = 0; });
                            setCriteriaCounts(next);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            prepStatus === 'needs_care' && prepScore === 0
                              ? 'bg-rose-600 text-white border-rose-600 shadow-xs ring-2 ring-rose-500/20'
                              : 'bg-[#FAF7F5] dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-rose-300'
                          }`}
                        >
                          <span>لم تحضّر (0/10) 💡</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* وسام التميز لليوم */}
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 cursor-pointer hover:border-amber-400 transition">
                  <input
                    type="checkbox"
                    checked={form.hasMedal}
                    onChange={e => setForm({ ...form, hasMedal: e.target.checked })}
                    className="accent-amber-500 w-4 h-4 cursor-pointer"
                  />
                  <span className="text-amber-800 dark:text-amber-300 font-bold text-xs">
                    ⭐ نيل وسام التميز والتفوق لليوم
                  </span>
                </label>
              </div>
            )}

            {/* ===================== 5. واجب أتقني اليومي (التجويد — للمسارات القياسية فقط) ===================== */}
            {!isModalSaqaa && (() => {
              const modalAtqInfo = getScheduledAtqiniInfo(modalStudent, selectedDate);
              const maxAtq = modalAtqInfo.maxScore;

              return (
                <div
                  ref={atqiniSectionRef}
                  className="p-4 rounded-2xl bg-[#FCFAF8] dark:bg-stone-900/60 border border-[#E2D5CC] dark:border-stone-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-theme-primary text-white flex items-center justify-center shadow-2xs shrink-0">
                        <Award className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-xs text-stone-800 dark:text-stone-100">
                          واجب أتقني اليومي (التجويد)
                        </h4>
                        <span className="text-[11px] font-bold text-theme-primary block">
                          {modalAtqInfo.title} • {modalAtqInfo.rule}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white dark:bg-stone-800 px-2.5 py-1 rounded-xl border border-[#E2D5CC] dark:border-stone-700">
                      <span className="text-[11px] text-stone-500 font-bold">الدرجة:</span>
                      <input
                        type="number"
                        min="0"
                        max={maxAtq}
                        step="0.5"
                        value={atqiniForm.status === 'not_submitted' ? 0 : atqiniForm.score}
                        disabled={atqiniForm.status === 'not_submitted'}
                        onChange={e => {
                          const val = Math.max(0, Math.min(maxAtq, parseFloat(e.target.value) || 0));
                          setAtqiniForm(prev => ({ ...prev, score: val }));
                        }}
                        className="w-14 text-center text-xs font-extrabold text-theme-primary font-mono bg-[#FAF7F5] dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-700 rounded-lg py-0.5 outline-hidden focus:border-theme-primary disabled:opacity-50"
                      />
                      <span className="text-[11px] text-stone-400 font-mono font-bold">/ {maxAtq}</span>
                    </div>
                  </div>

                  {/* أزرار الحالة السريعة بنقرة واحدة */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAtqiniForm(prev => ({
                          ...prev,
                          status: 'mastered',
                          score: maxAtq
                        }))
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        atqiniForm.status === 'mastered'
                          ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                          : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-[#E2D5CC] dark:border-stone-700 hover:border-theme-primary'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>متقن / مكتمل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAtqiniForm(prev => ({
                          ...prev,
                          status: 'needs_improvement',
                          score: Math.round(maxAtq * 0.7)
                        }))
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        atqiniForm.status === 'needs_improvement'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-[#E2D5CC] dark:border-stone-700 hover:border-amber-400'
                      }`}
                    >
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>يحتاج تحسين</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAtqiniForm(prev => ({
                          ...prev,
                          status: 'not_submitted',
                          score: 0
                        }))
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        atqiniForm.status === 'not_submitted'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-[#E2D5CC] dark:border-stone-700 hover:border-rose-400'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>لم يُسلّم</span>
                    </button>
                  </div>

                  {/* ملاحظة تجويدية مختصرة اختيارية */}
                  <input
                    type="text"
                    value={atqiniForm.teacherNotes}
                    onChange={e => setAtqiniForm(prev => ({ ...prev, teacherNotes: e.target.value }))}
                    placeholder="ملاحظة التجويد (اختياري)..."
                    className="w-full py-1.5 px-3 bg-white dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700 rounded-xl text-xs outline-hidden focus:border-theme-primary"
                  />
                </div>
              );
            })()}

            {/* ===================== أزرار الحفظ والإلغاء ===================== */}
            <div className="flex gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={handleSaveRecitation}
                className="flex-1 py-3 bg-[#744251] hover:bg-[#5e3541] text-white rounded-2xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>اعتماد وحفظ الدرجة ({calculatedNewScore})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveModalStudentId(null)}
                className="px-5 py-3 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-2xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== نافذة كشف سجل الطالبة الشامل ===================== */}
      {viewingStudentRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs">
          <div 
            className="bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-800 rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl text-right animate-in fade-in"
            dir="rtl"
          >
            {/* ترويسة الكشف */}
            <div className="p-5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700 text-[#9A5643] flex items-center justify-center shadow-2xs shrink-0">
                  <ScrollText className="w-5 h-5 text-[#9A5643]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 font-quran">
                      كشف سجل الطالبة: {viewingStudentRecord.name}
                    </h3>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FAF7F5] dark:bg-stone-800 text-[#8E5364] dark:text-[#E8BDC8] font-mono font-bold">
                      {viewingStudentRecord.code}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    حلقة: {studentCircle?.name || 'غير محدد'} • المسار: {studentTrack?.name || 'العام'} • المعلمة: أ. {studentCircle?.teacherName || 'معلمة الحلقة'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewingStudentRecord(null)}
                className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-500 flex items-center justify-center transition cursor-pointer"
                title="إغلاق الكشف"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* محتوى الكشف القابل للتمرير */}
            <div className="p-5 overflow-y-auto space-y-5 text-xs flex-1">
              
              {/* بطاقات المؤشرات السريعة لكشف الطالبة */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-[#FAF7F5] dark:bg-stone-800/60 p-3.5 rounded-2xl border border-[#E2D5CC] dark:border-stone-700/60">
                  <span className="text-[10px] text-stone-500 font-bold block">إجمالي الحفظ الجديد المنجز</span>
                  <p className="text-base sm:text-lg font-bold text-[#8E5364] dark:text-[#E8BDC8] mt-0.5">
                    {studentStats.totalPages} <span className="text-xs font-normal">أوجه منجزة</span>
                  </p>
                </div>
                <div className="bg-[#FAF7F5] dark:bg-stone-800/60 p-3.5 rounded-2xl border border-[#E2D5CC] dark:border-stone-700/60">
                  <span className="text-[10px] text-stone-500 font-bold block">متوسط درجات التسميع</span>
                  <p className="text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {studentStats.avgScore} <span className="text-xs font-normal">/ 10</span>
                  </p>
                </div>
                <div className="bg-[#FAF7F5] dark:bg-stone-800/60 p-3.5 rounded-2xl border border-[#E2D5CC] dark:border-stone-700/60">
                  <span className="text-[10px] text-stone-500 font-bold block">جلسات التسميع المسجلة</span>
                  <p className="text-base sm:text-lg font-bold text-stone-800 dark:text-stone-100 mt-0.5">
                    {studentStats.totalSessions} <span className="text-xs font-normal">جلسة</span>
                  </p>
                </div>
                <div className="bg-[#FAF7F5] dark:bg-stone-800/60 p-3.5 rounded-2xl border border-[#E2D5CC] dark:border-stone-700/60">
                  <span className="text-[10px] text-stone-500 font-bold block">النتيجة والتقدير العام</span>
                  <p className="text-base sm:text-lg font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                    {studentScore?.gradeLabel || 'قيد الرصد'} ({studentScore?.finalPercentage ?? 0}%)
                  </p>
                </div>
              </div>

              {/* جدول كشف جلسات التسميع والمراجعة اليومية */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-[#8E5364]" />
                    <span>بيان جلسات التسميع والمراجعة اليومية ({studentRecords.length} سجل)</span>
                  </h4>
                  {studentRecords.length > 0 && (
                    <span className="text-[10px] text-stone-400">مرتب تنازلياً حسب أحدث تاريخ</span>
                  )}
                </div>

                <div className="border border-[#E2D5CC] dark:border-stone-700 rounded-2xl overflow-hidden bg-white dark:bg-stone-900">
                  {studentRecords.length === 0 ? (
                    <div className="p-8 text-center text-stone-400 text-xs space-y-2">
                      <div className="text-2xl">📖</div>
                      <p className="font-bold text-stone-600 dark:text-stone-300">لا توجد سجلات تسميع سابقة لهذه الطالبة حتى الآن</p>
                      <p className="text-[11px] text-stone-400 max-w-sm mx-auto">
                        يمكنك رصد أول جلسة تسميع ومراجعة اليوم بالضغط على زر "رصد التسميع اليومي".
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-right text-[11px]">
                        <thead className="bg-[#FAF7F5] dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold sticky top-0 border-b border-[#E2D5CC] dark:border-stone-700">
                          <tr>
                            <th className="p-2.5">التاريخ واليوم</th>
                            <th className="p-2.5">المقرر المطلوب</th>
                            <th className="p-2.5 text-center">أوجه الحفظ الجديد</th>
                            <th className="p-2.5 text-center">أخطاء / تنبيهات</th>
                            <th className="p-2.5 text-center">الدرجة</th>
                            <th className="p-2.5">المراجعة والتمكين</th>
                            <th className="p-2.5">ملاحظات المعلمة</th>
                            <th className="p-2.5 text-center">الإجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {studentRecords.map(r => {
                            return (
                              <tr key={r.id || r.date} className="hover:bg-stone-50/60 dark:hover:bg-stone-800/40">
                                <td className="p-2.5 font-bold whitespace-nowrap">
                                  <div>{formatHijriShort(r.date)}</div>
                                  <span className="text-[10px] text-stone-400 font-normal">{r.dayName || getHijriParts(r.date).weekday}</span>
                                </td>
                                <td className="p-2.5 font-bold text-stone-800 dark:text-stone-200">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span>{r.requiredPortionText || 'مقرر الحفظ اليومي'}</span>
                                    {(r.newOutcome === 'redo' || r.isRedoSession) && (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                        🔄 إعادة للتثبيت
                                      </span>
                                    )}
                                    {r.newOutcome === 'excused' && (
                                      <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                        ❌ اعتذار
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5 text-center font-mono font-bold">
                                  <div className="flex flex-col items-center justify-center gap-0.5">
                                    <span className="text-[#8E5364] dark:text-[#E8BDC8]">
                                      {r.newMemorizationPages ?? 0} ص
                                    </span>
                                  </div>
                                </td>
                                <td className="p-2.5 text-center whitespace-nowrap">
                                  <span className="text-rose-600 font-mono font-bold">{r.memorizationMistakes ?? 0}</span>
                                  <span className="text-stone-400 mx-1">/</span>
                                  <span className="text-amber-600 font-mono">{r.hintsCount ?? 0}</span>
                                </td>
                                <td className="p-2.5 text-center whitespace-nowrap">
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className={`px-2 py-0.5 rounded-lg font-bold text-[10px] ${
                                      (r.recitationScore ?? 10) >= 9 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' :
                                      (r.recitationScore ?? 10) >= 7 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' :
                                      'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                                    }`}>
                                      تسميع: {r.recitationScore ?? 10}/10
                                    </span>
                                    {!(r.requiredPortionText || '').includes('الحفظ الجديد معطّل') && r.preparationScore !== undefined && (
                                      <span className="text-[10px] font-bold text-stone-500">
                                        تحضير: {r.preparationScore}/10
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5 text-[10px] text-stone-600 dark:text-stone-400 max-w-[150px]">
                                  <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1 ${
                                    r.revisionCompleted
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
                                  }`}>
                                    {r.revisionCompleted ? 'منجزة بالشروط ✅' : 'لم تُسرد بعد'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-[10px] text-stone-500 italic max-w-[140px] truncate">
                                  {r.notes || '—'}
                                </td>
                                <td className="p-2.5 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const sid = viewingStudentRecord.id;
                                        setViewingStudentRecord(null);
                                        handleOpenModal(sid, r);
                                      }}
                                      className="p-1.5 text-stone-500 hover:text-[#8E5364] hover:bg-[#FAF0F3] rounded-lg transition cursor-pointer"
                                      title="تعديل هذا السجل السابق"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRecordToDelete(r)}
                                      className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                      title="حذف هذا السجل"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

            </div>

            {/* شريط الإجراءات السفلي */}
            <div className="p-4 bg-[#FAF7F5] dark:bg-stone-800/80 border-t border-[#E2D5CC] dark:border-stone-800 rounded-b-3xl flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {onSelectStudent && (
                  <button
                    type="button"
                    onClick={() => {
                      const sid = viewingStudentRecord.id;
                      setViewingStudentRecord(null);
                      onSelectStudent(sid);
                    }}
                    className="px-4 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                    title="الانتقال لملف الإنجاز والشهادة الرسمية لهذه الطالبة"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    <span>فتح ملف الإنجاز والشهادة المعتمدة</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const sid = viewingStudentRecord.id;
                    setViewingStudentRecord(null);
                    handleOpenModal(sid);
                  }}
                  className="px-3.5 py-2 bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-[#8E5364] rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#8E5364]" />
                  <span>رصد تسميع اليوم لهذه الطالبة</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setViewingStudentRecord(null)}
                className="px-4 py-2 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-bold cursor-pointer transition"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Alert Modal for Recitation Record */}
      {recordToDelete && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 text-right space-y-4" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base font-quran">
                تأكيد حذف سجل التسميع
              </h3>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-400 font-semibold mt-1">
                تاريخ: {formatHijriDate(recordToDelete.date)} • {recordToDelete.requiredPortionText || 'مقرر التسميع'}
              </p>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed bg-[#FCFAF8] dark:bg-stone-800/60 p-3 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
              سيتم حذف سجل التسميع فوراً وتحديث درجات الطالبة سحابياً.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setRecordToDelete(null)}
                className="px-4 py-2 text-stone-600 dark:text-stone-300 text-xs font-bold rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={async () => {
                  const rid = recordToDelete.id;
                  setRecordToDelete(null);
                  await deleteDailyRecord(rid);
                  showToast?.('تم حذف سجل التسميع ومزامنة التغييرات سحابياً 🗑️');
                }}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
