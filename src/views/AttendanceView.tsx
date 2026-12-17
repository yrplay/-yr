import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  CheckSquare, Calendar, Users, Clock, CheckCircle2, XCircle,
  AlertCircle, AlertTriangle, Star, Sparkles, Filter, Save, ChevronLeft, ChevronRight, Trash2,
  Download, Award, X, Camera, Palette, Image as ImageIcon, Type, Plus, Minus, RotateCcw, Archive, Lock,
  ClipboardCheck, Zap, Send, Grid3X3, Square, MinusSquare, Frame, ImagePlus, UserPlus, SlidersHorizontal, Trophy, ListOrdered, MessageCircle
} from 'lucide-react';
import { toPng } from 'html-to-image';
import {
  AttendanceRecord,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  isPlanHistoricalOrArchived,
  isSaqaaTrack,
  isMishkatTrack,
  deduplicateStudentsByName,
  resolveWeeklyExamDayIndex,
  resolveWeeklyExamDayLabel
} from '../types';
import { HijriDateNavigationBar, formatHijriDate, formatHijriDateTime, getHijriParts, getStudyWeekInfo, getTodayISO, parseDateInput } from '../utils/hijriDate';
import { triggerStudentTelegramAlert } from '../utils/telegramAlert';
import { SaqaaWarningModal, SaqaaWarningModalTarget } from '../components/SaqaaWarningModal';
import { getSaqaaStudentAbsenceSummary } from '../utils/saqaaWarnings';
import {
  normalizeActiveTrackId,
  getTrackScopedCircles,
  getTrackScopedPlans
} from '../services/trackScope';

interface HonorsBoardStudentItem {
  id: string;
  name: string;
  stars: number;
}

export const AttendanceView: React.FC = () => {
  const {
    students, circles, tracks, monthlyPlans, attendanceRecords, dailyRecords, studentChallengeSubmissions,
    saveAttendance, saveBulkAttendance,
    clearStudentDayAttendance,
    archiveStudent, restoreStudent,
    showToast, allStudentScores, selectedTrackId,
    selectedCircleId, setSelectedCircleId, selectedDate, setSelectedDate, settings
  } = useApp();

  const selectedTrackObj = React.useMemo(
    () => (selectedTrackId && selectedTrackId !== 'all' ? tracks.find(t => t.id === selectedTrackId) || null : null),
    [tracks, selectedTrackId]
  );
  const isSaqaaMode = isSaqaaTrack(selectedTrackObj);
  const isMishkatMode = isMishkatTrack(selectedTrackObj);
  const mishkatArchivedBatchIds = React.useMemo(
    () => new Set((settings?.mishkatBatches || []).filter(b => b.status === 'archived').map(b => b.id)),
    [settings?.mishkatBatches]
  );

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);
  const availableCircles = React.useMemo(
    () => getTrackScopedCircles({ circles, tracks, activeTrackId, settings }),
    [circles, tracks, activeTrackId, settings]
  );

  const [statusFilter, setStatusFilter] = useState<'all' | 'present' | 'early_prep' | 'absent' | 'archived'>('all');
  const [reasonInputs, setReasonInputs] = useState<Record<string, string>>({});
  const [showHonorsBoardModal, setShowHonorsBoardModal] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const honorsBoardRef = useRef<HTMLDivElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  // Group / Circle Competition Leaderboard Studio ("استوديو منافسة المجموعات والحلقات")
  const [showGroupCompetitionModal, setShowGroupCompetitionModal] = useState(false);
  const [competitionPeriod, setCompetitionPeriod] = useState<'week' | 'month'>('week');
  const [isExportingCompetitionPng, setIsExportingCompetitionPng] = useState(false);
  const competitionWinnerCardRef = useRef<HTMLDivElement | null>(null);
  const compLogoInputRef = useRef<HTMLInputElement | null>(null);
  const compBgInputRef = useRef<HTMLInputElement | null>(null);
  const compActiveDragCleanupRef = useRef<(() => void) | null>(null);

  // Competition Studio Customization State
  const [compShowOtherGroups, setCompShowOtherGroups] = useState<boolean>(true);
  const [compShowColorsPopover, setCompShowColorsPopover] = useState<boolean>(false);
  const [compShowSliders, setCompShowSliders] = useState<boolean>(false);
  const [compShowAlignmentGrid, setCompShowAlignmentGrid] = useState<boolean>(false);
  const [compShowOuterBorder, setCompShowOuterBorder] = useState<boolean>(true);
  const [compShowHeaderBox, setCompShowHeaderBox] = useState<boolean>(true);
  const [compShowHeaderBorder, setCompShowHeaderBorder] = useState<boolean>(true);
  const [compShowPillBorder, setCompShowPillBorder] = useState<boolean>(true);
  const [compShowStatsCardBorder, setCompShowStatsCardBorder] = useState<boolean>(true);
  const [compShowOtherGroupsBorder, setCompShowOtherGroupsBorder] = useState<boolean>(true);

  const [compLogoUrl, setCompLogoUrl] = useState<string>(() => settings?.logoUrl || '');
  const [compLogoSize, setCompLogoSize] = useState<number>(64);
  // Stored ONLY in local component state (lightweight compressed Base64 data:image/jpeg)
  const [compCustomBgUrl, setCompCustomBgUrl] = useState<string>('');

  // Competition Card Colors
  const [compBgColor, setCompBgColor] = useState<string>('#FFFDF8');
  const [compBgTintColor, setCompBgTintColor] = useState<string>('#FFFFFF');
  const [compBgTintOpacity, setCompBgTintOpacity] = useState<number>(0);
  const [compOuterBorderColor, setCompOuterBorderColor] = useState<string>('#C9A24D');
  const [compHeaderBgColor, setCompHeaderBgColor] = useState<string>('#9A5643');
  const [compHeaderBorderColor, setCompHeaderBorderColor] = useState<string>('#C9A24D');
  const [compPillBgColor, setCompPillBgColor] = useState<string>('#FBF7EE');
  const [compPillBorderColor, setCompPillBorderColor] = useState<string>('#C9A24D');
  const [compStatsCardBgColor, setCompStatsCardBgColor] = useState<string>('#FFFBEB');
  const [compStatsCardBorderColor, setCompStatsCardBorderColor] = useState<string>('#C9A24D');
  const [compOtherGroupsBgColor, setCompOtherGroupsBgColor] = useState<string>('#FFFBEB');
  const [compOtherGroupsBorderColor, setCompOtherGroupsBorderColor] = useState<string>('#C9A24D');

  // Competition Card Text Colors
  const [compTitleTextColor, setCompTitleTextColor] = useState<string>('#FFFFFF');
  const [compPillTextColor, setCompPillTextColor] = useState<string>('#78350F');
  const [compWinnerTextColor, setCompWinnerTextColor] = useState<string>('#1C1917');
  const [compStatsTextColor, setCompStatsTextColor] = useState<string>('#78350F');
  const [compOtherGroupsTextColor, setCompOtherGroupsTextColor] = useState<string>('#292524');
  const [compDuaTextColor, setCompDuaTextColor] = useState<string>('#57534E');
  const [compSignatureTextColor, setCompSignatureTextColor] = useState<string>('#292524');

  // Competition Card Typography & Editable Texts
  const [compFontFamily, setCompFontFamily] = useState<'Thmanyah Sans' | 'Cairo' | 'Tajawal' | 'Amiri' | 'Readex Pro'>('Thmanyah Sans');
  const [compFontScale, setCompFontScale] = useState<number>(1);
  const [compAcademySubtitle, setCompAcademySubtitle] = useState<string>(
    settings?.name || 'مقرأة غيث الغيم لتعليم القرآن الكريم'
  );
  const [compMainTitle, setCompMainTitle] = useState<string>(
    'تتويج المجموعة الفائزة في منافسة الحلقات'
  );
  const [compRankPillCustomText, setCompRankPillCustomText] = useState<string>('');
  const [compOtherGroupsSectionTitle, setCompOtherGroupsSectionTitle] = useState<string>(
    'ترتيب وإحصائيات بقية المجموعات المتنافسة'
  );
  const [compClosingDua, setCompClosingDua] = useState<string>(
    'بارك الله في جهود معلمات الحلقات وطالباتهنّ وزادهنّ همّةً وتألقاً'
  );

  // Bottom Opposite Signatures State ("قائدة المقرأة" on Right, "المشرفة" on Left)
  const [compLeaderLabel, setCompLeaderLabel] = useState<string>('قائدة المقرأة:');
  const [compLeaderName, setCompLeaderName] = useState<string>(
    `أ. ${settings?.leaderName || 'ريفة المنصوري'}`
  );
  const [compSupervisorLabel, setCompSupervisorLabel] = useState<string>('المشرفة:');
  const [compSupervisorName, setCompSupervisorName] = useState<string>('أ. مشرفة الحلقة');
  const [compSignatureFontSize, setCompSignatureFontSize] = useState<number>(11.5);

  // Free Drag-and-Drop Offsets for all 9 Competition Canvas Elements
  type CompCanvasElementKey =
    | 'logo'
    | 'banner'
    | 'pill'
    | 'winner'
    | 'stats'
    | 'otherGroups'
    | 'dua'
    | 'leaderSig'
    | 'supervisorSig';

  interface CompOffset {
    x: number;
    y: number;
  }

  const DEFAULT_COMP_OFFSETS: Record<CompCanvasElementKey, CompOffset> = {
    logo: { x: 0, y: 0 },
    banner: { x: 0, y: 0 },
    pill: { x: 0, y: 0 },
    winner: { x: 0, y: 0 },
    stats: { x: 0, y: 0 },
    otherGroups: { x: 0, y: 0 },
    dua: { x: 0, y: 0 },
    leaderSig: { x: 0, y: 0 },
    supervisorSig: { x: 0, y: 0 }
  };

  const [compElementOffsets, setCompElementOffsets] = useState<Record<CompCanvasElementKey, CompOffset>>(
    DEFAULT_COMP_OFFSETS
  );
  const [compDraggingElement, setCompDraggingElement] = useState<CompCanvasElementKey | null>(null);
  const [compSelectedElement, setCompSelectedElement] = useState<CompCanvasElementKey | null>(null);

  React.useEffect(() => {
    if (availableCircles.length > 0 && !availableCircles.some(c => c.id === selectedCircleId)) {
      const nextId = availableCircles[0].id;
      if (nextId && nextId !== selectedCircleId) {
        setSelectedCircleId(nextId);
      }
    }
  }, [availableCircles, selectedCircleId, setSelectedCircleId]);

  const activeCircle = React.useMemo(
    () => availableCircles.find(c => c.id === selectedCircleId) || availableCircles[0] || null,
    [availableCircles, selectedCircleId]
  );
  const activeTrack = React.useMemo(
    () => tracks.find(t => t.id === activeCircle?.trackId),
    [tracks, activeCircle?.trackId]
  );
  const [archiveChoiceStudent, setArchiveChoiceStudent] = useState<{ id: string; name: string; missedCount?: number } | null>(null);
  const [warningModalTarget, setWarningModalTarget] = useState<SaqaaWarningModalTarget | null>(null);

  const circleStudents = React.useMemo(
    () => {
      if (!activeCircle) return [];
      return deduplicateStudentsByName(
        students.filter(s => {
          if (s.circleId !== activeCircle.id) return false;
          if (isMishkatMode) {
            return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
          }
          return !isStudentEffectivelyArchived(s, circles, tracks);
        })
      );
    },
    [students, circles, tracks, activeCircle, isMishkatMode, settings?.mishkatBatches]
  );
  const archivedCircleStudents = React.useMemo(
    () => {
      if (!activeCircle) return [];
      return students.filter(
        s =>
          s.circleId === activeCircle.id &&
          isStudentEffectivelyArchived(s, circles, tracks) &&
          !(isMishkatMode && s.batchId && mishkatArchivedBatchIds.has(s.batchId))
      );
    },
    [students, circles, tracks, activeCircle, isMishkatMode, mishkatArchivedBatchIds]
  );

  const isSelectedDateThursday = React.useMemo(() => {
    const info = getStudyWeekInfo(selectedDate || getTodayISO());
    return info.weekdayIndex === 4;
  }, [selectedDate]);

  const isIsoDateFriday = (iso: string): boolean => {
    const d = parseDateInput(iso);
    return d ? d.getDay() === 5 : false;
  };
  const selectedDateObj = React.useMemo(() => parseDateInput(selectedDate || getTodayISO()) || new Date(), [selectedDate]);
  const isSelectedDateFriday = selectedDateObj.getDay() === 5;
  const circleExamDayIndex = resolveWeeklyExamDayIndex(activeCircle?.weeklyExamDay);
  const circleExamDayLabel = resolveWeeklyExamDayLabel(activeCircle?.weeklyExamDay);
  const isCircleWeeklyExamDay = isSaqaaMode && selectedDateObj.getDay() === circleExamDayIndex;

  const getSaqaaMissedCardsCount = (studentId: string): number => {
    return attendanceRecords.filter(
      a => a.studentId === studentId && !a.isArchived && a.status === 'absent_unexcused' && !a.isManuallyCleared && !isIsoDateFriday(a.date)
    ).length;
  };

  // Active Monthly Plan for the selected circle/track (preferring latest non-historical active plan)
  const activeMonthlyPlan = React.useMemo(() => {
    const scopedPlans = getTrackScopedPlans({
      plans: monthlyPlans || [],
      circles,
      activeTrackId: activeCircle?.trackId || activeTrackId
    });
    const nonHistorical = scopedPlans.filter(p => !isPlanHistoricalOrArchived(p, scopedPlans));
    const pool = nonHistorical.length > 0 ? nonHistorical : scopedPlans.filter(p => p.status === 'active');
    return [...pool].reverse()[0] || scopedPlans[scopedPlans.length - 1] || null;
  }, [monthlyPlans, circles, activeCircle?.trackId, activeTrackId]);

  // Shared Sunday–Thursday Study Week Info
  const selectedStudyWeekInfo = React.useMemo(() => {
    return getStudyWeekInfo(selectedDate || getTodayISO(), {
      planStartDateHijri: activeMonthlyPlan?.startDateHijri,
      planHijriMonth: activeMonthlyPlan?.hijriMonth,
      isDefaultSeedPlan: activeMonthlyPlan?.id === 'mp-1'
    });
  }, [selectedDate, activeMonthlyPlan]);

  // Sunday–Thursday ISO dates for the selected week
  const selectedWeekDaysISO = selectedStudyWeekInfo.weekDaysISO;

  const selectedHijriParts = React.useMemo(() => getHijriParts(selectedDate || getTodayISO()), [selectedDate]);

  // Formatted Hijri Week & Month header for the Weekly Honors Board
  const hijriWeekHeader = selectedStudyWeekInfo.weekLabelArabic;

  // Strict weekly absence counter (Sunday through Thursday): counts both excused and unexcused absences
  const getStudentWeeklyAbsencesForDates = (studentId: string, weekDays: string[]): number => {
    let absences = 0;
    for (const dateIso of weekDays) {
      const existing = attendanceRecords.find(a => a.studentId === studentId && a.date === dateIso);
      if (existing?.isManuallyCleared) {
        continue;
      }
      if (existing) {
        if (existing.status === 'absent_unexcused' || existing.status === 'absent_excused') {
          absences += 1;
        }
        continue;
      }
      const dailyRec = dailyRecords.find(r => r.studentId === studentId && r.date === dateIso);
      if (dailyRec && (dailyRec.status === 'absent' || dailyRec.status === 'excused')) {
        absences += 1;
      }
    }
    return absences;
  };

  const getStudentWeeklyAbsences = (studentId: string): number => {
    return getStudentWeeklyAbsencesForDates(studentId, selectedWeekDaysISO);
  };

  // Compute cumulative stars up to the selected week of the month (Week 1 -> 1 star, Week 2 -> 2 stars, Week 3 -> 3 stars, Week 4 -> 4 stars)
  const getStudentCumulativeMonthStars = (studentId: string): number => {
    const targetWeekNumber = Math.min(4, Math.max(1, selectedStudyWeekInfo.weekNumber || 1));
    const weekSundayIso = selectedWeekDaysISO[0] || getTodayISO();
    const parts = weekSundayIso.split('-').map(Number);
    const currentSunday = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
    if (Number.isNaN(currentSunday.getTime())) return targetWeekNumber;
    currentSunday.setHours(12, 0, 0, 0);

    let earnedStars = 0;
    for (let w = 0; w < targetWeekNumber; w++) {
      const wkSun = new Date(currentSunday);
      wkSun.setDate(currentSunday.getDate() - w * 7);
      const wkDays: string[] = [];
      for (let i = 0; i <= 4; i++) {
        const cur = new Date(wkSun);
        cur.setDate(wkSun.getDate() + i);
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, '0');
        const dayNum = String(cur.getDate()).padStart(2, '0');
        wkDays.push(`${y}-${m}-${dayNum}`);
      }
      if (getStudentWeeklyAbsencesForDates(studentId, wkDays) === 0) {
        earnedStars += 1;
      }
    }
    return Math.max(1, Math.min(4, earnedStars));
  };

  // Strict Zero-Absence Qualification for Weekly Honors Board (متألقات الأسبوع = صفر غياب)
  const weeklyHonorStudents = React.useMemo(() => {
    return circleStudents.filter(st => getStudentWeeklyAbsences(st.id) === 0);
  }, [circleStudents, attendanceRecords, dailyRecords, selectedWeekDaysISO]);

  // ============================================================================
  // Interactive Honors Board Studio State (محرر وتصميم لوحة الشرف التفاعلي)
  // ============================================================================
  const [boardAcademyTitle, setBoardAcademyTitle] = useState<string>(
    settings?.name || 'مقرأة غيث الغيم لتعليم القرآن الكريم'
  );
  const [boardMainTitle, setBoardMainTitle] = useState<string>('لوحة شرف متألقات الأسبوع');
  const [boardTrackCircleBadge, setBoardTrackCircleBadge] = useState<string>(
    `${activeCircle?.name || 'الحلقة'} • ${activeTrack?.name || 'مسار الحفظ والتمكين'}`
  );
  const [boardWeekDateLabel, setBoardWeekDateLabel] = useState<string>(hijriWeekHeader);
  const [boardSubtitle, setBoardSubtitle] = useState<string>(
    'نجمات الانضباط والحضور التام طوال الأسبوع 🌟'
  );
  const [boardDescription, setBoardDescription] = useState<string>(
    'انضباط كامل بنسبة ١٠٠٪ (صفر غياب من الأحد إلى الخميس)'
  );
  const [boardClosingDua, setBoardClosingDua] = useState<string>(
    '«مع خالص الدعوات بالتوفيق والاستمرار في درب القرآن الكريم»'
  );
  const [boardTeacherLabel, setBoardTeacherLabel] = useState<string>('معلمة الحلقة:');
  const [boardTeacherName, setBoardTeacherName] = useState<string>(
    `أ. ${activeCircle?.teacherName || 'معلمة الحلقة'}`
  );
  const [boardLeaderLabel, setBoardLeaderLabel] = useState<string>('قائدة المقرأة / المشرفة:');
  const [boardLeaderName, setBoardLeaderName] = useState<string>(
    `أ. ${settings?.leaderName || 'ريفة المنصوري'}`
  );

  // Studio Visual Controls
  const [boardBgColor, setBoardBgColor] = useState<string>('#FAF4E8');
  const [boardBgTintColor, setBoardBgTintColor] = useState<string>('#FFFFFF');
  const [boardBgTintOpacity, setBoardBgTintOpacity] = useState<number>(0);
  const [boardHeaderBgColor, setBoardHeaderBgColor] = useState<string>('#2D5A43');
  const [boardAccentColor, setBoardAccentColor] = useState<string>('#C9A24D');
  // Dedicated Text Color States for all 5 board text groups
  const [headerTextColor, setHeaderTextColor] = useState<string>('#FFFFFF');
  const [subheadDateTextColor, setSubheadDateTextColor] = useState<string>('#2D5A43');
  const [studentNameTextColor, setStudentNameTextColor] = useState<string>('#1C1917');
  const [closingDuaTextColor, setClosingDuaTextColor] = useState<string>('#2D5A43');
  const [signatureTextColor, setSignatureTextColor] = useState<string>('#1C1917');

  const [boardFontFamily, setBoardFontFamily] = useState<'Thmanyah Sans' | 'Cairo' | 'Tajawal' | 'Amiri' | 'Readex Pro'>('Thmanyah Sans');
  const [boardFontScale, setBoardFontScale] = useState<number>(1);
  const [boardLogoUrl, setBoardLogoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('ghaith_honors_custom_logo_v1') || settings?.logoUrl || '';
    } catch {
      return settings?.logoUrl || '';
    }
  });
  const [boardLogoSize, setBoardLogoSize] = useState<number>(68);
  const [boardCustomBgUrl, setBoardCustomBgUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('ghaith_honors_custom_bg_v1') || '';
    } catch {
      return '';
    }
  });
  const [showOuterBorder, setShowOuterBorder] = useState<boolean>(true);
  const [showHeaderBox, setShowHeaderBox] = useState<boolean>(true);
  const [showHeaderBorder, setShowHeaderBorder] = useState<boolean>(true);
  const [boardHeaderBorderColor, setBoardHeaderBorderColor] = useState<string>('#C9A24D');
  const [boardStudentCardBorderColor, setBoardStudentCardBorderColor] = useState<string>('#C9A24D');
  const [boardStudentCardBgColor, setBoardStudentCardBgColor] = useState<string>('#FFFFFF');
  const [boardTrackPillBgColor, setBoardTrackPillBgColor] = useState<string>('#FFFFFF');
  const [boardTrackPillBorderColor, setBoardTrackPillBorderColor] = useState<string>('#C9A24D');
  const [headerWidthPercent, setHeaderWidthPercent] = useState<number>(85);
  const [headerPaddingY, setHeaderPaddingY] = useState<number>(12);
  const [canvasExtraHeight, setCanvasExtraHeight] = useState<number>(0);

  // Refs for active drag/resize cleanup & ObjectURL memory management
  const activeDragCleanupRef = useRef<(() => void) | null>(null);
  const bgObjectUrlRef = useRef<string | null>(null);
  const logoObjectUrlRef = useRef<string | null>(null);

  // Strictly clean up any active window drag listeners and ObjectURLs on unmount
  useEffect(() => {
    return () => {
      if (activeDragCleanupRef.current) {
        activeDragCleanupRef.current();
        activeDragCleanupRef.current = null;
      }
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
        bgObjectUrlRef.current = null;
      }
      if (logoObjectUrlRef.current) {
        URL.revokeObjectURL(logoObjectUrlRef.current);
        logoObjectUrlRef.current = null;
      }
    };
  }, []);

  // Freehand Drag-and-Drop State for all 7 Primary Canvas Elements
  type CanvasElementKey = 'logo' | 'banner' | 'badge' | 'students' | 'dua' | 'teacherSig' | 'leaderSig';
  interface CanvasElementTransform {
    x: number;
    y: number;
    scale: number;
  }

  const DEFAULT_ELEMENT_TRANSFORMS: Record<CanvasElementKey, CanvasElementTransform> = {
    logo: { x: 0, y: 0, scale: 1 },
    banner: { x: 0, y: 0, scale: 1 },
    badge: { x: 0, y: 0, scale: 1 },
    students: { x: 0, y: 0, scale: 1 },
    dua: { x: 0, y: 0, scale: 1 },
    teacherSig: { x: 0, y: 0, scale: 1 },
    leaderSig: { x: 0, y: 0, scale: 1 }
  };

  const [elementTransforms, setElementTransforms] = useState<Record<CanvasElementKey, CanvasElementTransform>>(
    DEFAULT_ELEMENT_TRANSFORMS
  );
  const [selectedCanvasElement, setSelectedCanvasElement] = useState<CanvasElementKey | null>(null);
  const [draggingElement, setDraggingElement] = useState<CanvasElementKey | null>(null);

  const [showColorsPopover, setShowColorsPopover] = useState<boolean>(false);
  const [showAlignmentGrid, setShowAlignmentGrid] = useState<boolean>(false);
  const [showLayoutSliders, setShowLayoutSliders] = useState<boolean>(false);

  const BG_COLOR_PRESETS = [
    { label: 'بيج ملكي', color: '#FAF4E8' },
    { label: 'أوف وايت', color: '#FDFBF7' },
    { label: 'وردي باستيل', color: '#FDF2F5' },
    { label: 'أخضر باستيل', color: '#EFF7F3' },
    { label: 'سماوي هادئ', color: '#F0F6FA' },
    { label: 'زمردي داكن', color: '#1B3B2B' },
    { label: 'كحلي ملكي', color: '#17253B' }
  ];

  const TEXT_COLOR_SWATCHES = [
    { label: 'ذهبي', color: '#B8860B', headerText: '#FFF8DC' },
    { label: 'كحلي', color: '#1E3A5F', headerText: '#FFFFFF' },
    { label: 'زيتي', color: '#2D5A43', headerText: '#FFFFFF' },
    { label: 'عنابي', color: '#7A283B', headerText: '#FFF5F7' },
    { label: 'أسود ملكي', color: '#141413', headerText: '#FFFFFF' }
  ];

  const updateElementScale = (key: CanvasElementKey, delta: number) => {
    setElementTransforms(prev => ({
      ...prev,
      [key]: {
        ...prev[key],
        scale: Math.max(0.55, Math.min(1.85, Number((prev[key].scale + delta).toFixed(2))))
      }
    }));
  };

  const resetAllElementTransforms = () => {
    setElementTransforms(DEFAULT_ELEMENT_TRANSFORMS);
    setCanvasExtraHeight(0);
    setSelectedCanvasElement(null);
  };

  // Optimized Pointer / Touch Freehand Drag Handler:
  // Uses requestAnimationFrame + direct DOM CSS translate3d during drag,
  // and commits final (x, y) to React state ONLY ONCE on mouseup / touchend.
  const handleStartDragElement = (
    key: CanvasElementKey,
    e: React.MouseEvent<HTMLElement> | React.TouchEvent<HTMLElement>
  ) => {
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('[data-no-drag="true"]')) {
      return;
    }

    // Ensure any previous drag listeners are cleaned up before starting a new drag
    if (activeDragCleanupRef.current) {
      activeDragCleanupRef.current();
      activeDragCleanupRef.current = null;
    }

    const containerEl = e.currentTarget as HTMLElement;
    const isTouch = 'touches' in e;
    const startClientX = isTouch ? e.touches[0].clientX : e.clientX;
    const startClientY = isTouch ? e.touches[0].clientY : e.clientY;
    const initialTransform = elementTransforms[key] || { x: 0, y: 0, scale: 1 };

    setSelectedCanvasElement(key);
    let hasMoved = false;
    let latestDx = 0;
    let latestDy = 0;
    let rafId: number | null = null;

    const applyDomPreview = () => {
      rafId = null;
      if (!containerEl) return;
      containerEl.style.willChange = 'transform';
      containerEl.style.transform = `translate3d(calc(-50% + ${Math.round(latestDx)}px), ${Math.round(latestDy)}px, 0) scale(${initialTransform.scale})`;
    };

    const handleMove = (moveEvent: MouseEvent | TouchEvent) => {
      const curX = 'touches' in moveEvent ? moveEvent.touches[0]?.clientX ?? startClientX : moveEvent.clientX;
      const curY = 'touches' in moveEvent ? moveEvent.touches[0]?.clientY ?? startClientY : moveEvent.clientY;
      const dx = curX - startClientX;
      const dy = curY - startClientY;

      if (!hasMoved && Math.hypot(dx, dy) > 4) {
        hasMoved = true;
        setDraggingElement(key);
        if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) {
          document.activeElement.blur();
        }
      }

      if (hasMoved) {
        if (moveEvent.cancelable) {
          moveEvent.preventDefault();
        }
        latestDx = dx;
        latestDy = dy;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(applyDomPreview);
        }
      }
    };

    const cleanupListeners = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
      window.removeEventListener('touchcancel', handleUp);
    };

    const handleUp = () => {
      cleanupListeners();
      activeDragCleanupRef.current = null;

      if (containerEl) {
        containerEl.style.willChange = 'auto';
        containerEl.style.transform = `translateX(-50%) scale(${initialTransform.scale})`;
      }

      setDraggingElement(null);

      if (hasMoved) {
        const finalX = Math.round(initialTransform.x + latestDx);
        const finalY = Math.round(initialTransform.y + latestDy);
        setElementTransforms(prev => ({
          ...prev,
          [key]: {
            ...prev[key],
            x: finalX,
            y: finalY
          }
        }));
      }
    };

    activeDragCleanupRef.current = cleanupListeners;
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
    window.addEventListener('touchcancel', handleUp);
  };

  // Optimized Corner Resize Handle Drag:
  // Uses requestAnimationFrame + direct DOM CSS scale during drag, commits once on mouseup / touchend.
  const handleStartResizeElement = (
    key: CanvasElementKey,
    e: React.MouseEvent<HTMLElement> | React.TouchEvent<HTMLElement>
  ) => {
    e.stopPropagation();

    if (activeDragCleanupRef.current) {
      activeDragCleanupRef.current();
      activeDragCleanupRef.current = null;
    }

    const handleEl = e.currentTarget as HTMLElement;
    const containerEl = handleEl.parentElement as HTMLElement | null;
    const isTouch = 'touches' in e;
    const startClientY = isTouch ? e.touches[0].clientY : e.clientY;
    const initialScale = elementTransforms[key]?.scale || 1;
    let latestScale = initialScale;
    let hasResized = false;
    let rafId: number | null = null;

    setSelectedCanvasElement(key);

    const applyResizePreview = () => {
      rafId = null;
      if (!containerEl) return;
      containerEl.style.willChange = 'transform';
      containerEl.style.transform = `translate3d(-50%, 0, 0) scale(${latestScale})`;
    };

    const handleMove = (moveEvent: MouseEvent | TouchEvent) => {
      if (moveEvent.cancelable) moveEvent.preventDefault();
      const curY = 'touches' in moveEvent ? moveEvent.touches[0]?.clientY ?? startClientY : moveEvent.clientY;
      const dy = curY - startClientY;
      hasResized = true;
      latestScale = Math.max(0.55, Math.min(1.85, Number((initialScale + dy * 0.005).toFixed(2))));
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyResizePreview);
      }
    };

    const cleanupListeners = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
      window.removeEventListener('touchcancel', handleUp);
    };

    const handleUp = () => {
      cleanupListeners();
      activeDragCleanupRef.current = null;

      if (containerEl) {
        containerEl.style.willChange = 'auto';
        containerEl.style.transform = `translateX(-50%) scale(${latestScale})`;
      }

      if (hasResized) {
        setElementTransforms(prev => ({
          ...prev,
          [key]: {
            ...prev[key],
            scale: latestScale
          }
        }));
      }
    };

    activeDragCleanupRef.current = cleanupListeners;
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
    window.addEventListener('touchcancel', handleUp);
  };

  // Editable Student List & Cumulative Stars inside the Studio
  const [boardStudentItems, setBoardStudentItems] = useState<HonorsBoardStudentItem[]>([]);
  const lastSyncedHonorSignatureRef = useRef<string>('');

  // Compute deterministic auto-list & primitive string signature to prevent infinite useEffect loops
  const autoHonorItems = React.useMemo<HonorsBoardStudentItem[]>(() => {
    return weeklyHonorStudents.map(st => ({
      id: st.id,
      name: st.name,
      stars: getStudentCumulativeMonthStars(st.id)
    }));
  }, [weeklyHonorStudents, selectedStudyWeekInfo.weekNumber, selectedWeekDaysISO, attendanceRecords, dailyRecords]);

  const autoHonorSignature = React.useMemo(
    () => autoHonorItems.map(item => `${item.id}:${item.name}:${item.stars}`).join('|'),
    [autoHonorItems]
  );

  // Manual reset callback for the "استعادة التلقائي" button
  const resetStudioStudentsFromAuto = React.useCallback(() => {
    lastSyncedHonorSignatureRef.current = autoHonorSignature;
    setBoardStudentItems(autoHonorItems);
  }, [autoHonorItems, autoHonorSignature]);

  useEffect(() => {
    const nextBadge = `${activeCircle?.name || 'الحلقة'} • ${activeTrack?.name || 'مسار الحفظ والتمكين'}`;
    const nextTeacher = `أ. ${activeCircle?.teacherName || 'معلمة الحلقة'}`;
    setBoardTrackCircleBadge(prev => (prev === nextBadge ? prev : nextBadge));
    setBoardTeacherName(prev => (prev === nextTeacher ? prev : nextTeacher));
  }, [activeCircle?.id, activeCircle?.name, activeCircle?.teacherName, activeTrack?.name]);

  useEffect(() => {
    setBoardWeekDateLabel(hijriWeekHeader);
  }, [hijriWeekHeader, selectedDate, showHonorsBoardModal]);

  useEffect(() => {
    if (lastSyncedHonorSignatureRef.current !== autoHonorSignature) {
      lastSyncedHonorSignatureRef.current = autoHonorSignature;
      setBoardStudentItems(autoHonorItems);
    }
  }, [autoHonorSignature, autoHonorItems]);

  const handleSetStudentStars = (id: string, starsCount: number) => {
    setBoardStudentItems(prev =>
      prev.map(item =>
        item.id === id ? { ...item, stars: Math.max(1, Math.min(6, starsCount)) } : item
      )
    );
  };

  const handleSetAllStudentsStars = (starsCount: number) => {
    setBoardStudentItems(prev =>
      prev.map(item => ({ ...item, stars: Math.max(1, Math.min(4, starsCount)) }))
    );
  };

  const handleAddBoardStudent = () => {
    const defaultStars = Math.min(4, Math.max(1, selectedStudyWeekInfo.weekNumber || 1));
    const newId = `custom-honor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setBoardStudentItems(prev => [
      ...prev,
      {
        id: newId,
        name: 'اسم الطالبة المتألقة',
        stars: defaultStars
      }
    ]);
  };

  const handleRemoveBoardStudent = (id: string) => {
    setBoardStudentItems(prev => prev.filter(item => item.id !== id));
  };

  const handleUpdateBoardStudentName = (id: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setBoardStudentItems(prev =>
      prev.map(item => (item.id === id ? { ...item, name: trimmed } : item))
    );
  };

  // Offscreen Canvas Image Downscaler (max 1920x1080 at 0.75 quality) to protect localStorage 5MB quota
  const downscaleImageUrlForStorage = (
    srcUrl: string,
    maxWidth = 1920,
    maxHeight = 1080,
    quality = 0.75,
    preservePngAlpha = false
  ): Promise<string> => {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        try {
          let targetW = img.naturalWidth || img.width || maxWidth;
          let targetH = img.naturalHeight || img.height || maxHeight;
          if (targetW > maxWidth || targetH > maxHeight) {
            const ratio = Math.min(maxWidth / targetW, maxHeight / targetH);
            targetW = Math.max(1, Math.round(targetW * ratio));
            targetH = Math.max(1, Math.round(targetH * ratio));
          }
          const offCanvas = document.createElement('canvas');
          offCanvas.width = targetW;
          offCanvas.height = targetH;
          const ctx = offCanvas.getContext('2d');
          if (!ctx) {
            resolve('');
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const mime = preservePngAlpha ? 'image/png' : 'image/jpeg';
          const compressedDataUrl = offCanvas.toDataURL(mime, quality);
          resolve(compressedDataUrl);
        } catch {
          resolve('');
        }
      };
      img.onerror = () => resolve('');
      img.src = srcUrl;
    });
  };

  const readFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
      logoObjectUrlRef.current = null;
    }

    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl) return;

    const compressed = await downscaleImageUrlForStorage(rawDataUrl, 600, 600, 0.9, true);
    const finalDataUrl = compressed || rawDataUrl;

    setBoardLogoUrl(finalDataUrl);
    try {
      localStorage.setItem('ghaith_honors_custom_logo_v1', finalDataUrl);
    } catch {
      // Ignore quota errors silently — Base64 dataUrl remains active in state
    }
    showToast?.('تم رفع شعار المقرأة وإضافته أعلى اللوحة فوراً 🖼️');
  };

  const handleUploadBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (bgObjectUrlRef.current) {
      URL.revokeObjectURL(bgObjectUrlRef.current);
      bgObjectUrlRef.current = null;
    }

    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl) return;

    const compressed = await downscaleImageUrlForStorage(rawDataUrl, 1920, 1080, 0.85, false);
    const finalDataUrl = compressed || rawDataUrl;

    setBoardCustomBgUrl(finalDataUrl);
    try {
      localStorage.setItem('ghaith_honors_custom_bg_v1', finalDataUrl);
    } catch {
      // Ignore quota errors silently — Base64 dataUrl remains active in state
    }
    showToast?.('تم تطبيق الخلفية المخصصة بوضوح كامل ١٠٠٪ وبدون أي بطء 🌄');
  };

  // Get or compute record for a student on selectedDate (including passive real-time derivation if not yet persisted)
  const getRecord = (studentId: string): Partial<AttendanceRecord> & { syncSource?: string } => {
    const existing = attendanceRecords.find(a => a.studentId === studentId && a.date === selectedDate);

    // If teacher manually deleted/cleared this day's attendance, do NOT auto-repopulate from recitation/challenges
    if (existing?.isManuallyCleared) {
      return {
        ...existing,
        studentId,
        circleId: activeCircle?.id || existing.circleId || '',
        date: selectedDate,
        status: 'unrecorded',
        earlyPrepCardSent: false,
        syncSource: ''
      };
    }

    const hasDailyRecitation = dailyRecords.some(
      r => r.studentId === studentId && r.date === selectedDate && (r.status === 'completed' || (r.recitationScore ?? 0) > 0)
    );
    const hasChallengeActivity = studentChallengeSubmissions.some(
      sub =>
        sub.studentId === studentId &&
        sub.status !== 'not_completed' &&
        (
          (sub.totalPointsEarned ?? 0) > 0 ||
          (sub.earlyPrepPointsEarned ?? 0) > 0 ||
          !!sub.earlyAchievementCompleted ||
          !!sub.peerReviewEvaluation?.jointRevisionCompleted
        ) &&
        (
          sub.hijriDate === selectedDate ||
          (sub.evaluatedAt || sub.updatedAt || '').startsWith(selectedDate) ||
          isSelectedDateThursday
        )
    );
    const hasChallengeEarlyBonus = studentChallengeSubmissions.some(
      sub =>
        sub.studentId === studentId &&
        sub.status !== 'not_completed' &&
        (
          sub.hijriDate === selectedDate ||
          (sub.evaluatedAt || sub.updatedAt || '').startsWith(selectedDate) ||
          isSelectedDateThursday
        ) &&
        ((sub.earlyPrepPointsEarned ?? 0) > 0 || !!sub.earlyAchievementCompleted)
    );

    let syncSource = (existing?.recordedBy || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace('تلقائي • سجل التسميع', 'تلقائي - سجل التسميع')
      .trim();
    if (existing?.status === 'absent_unexcused' || existing?.status === 'absent_excused') {
      if (existing.autoMarkedByChallenge) {
        syncSource = 'تلقائي - عدم إنجاز التحدي';
      }
    } else if (
      existing?.status === 'present' &&
      (existing.autoMarkedByDailyCard || (existing.reason || '').includes('تحضير تلقائي عبر البطاقة اليومية'))
    ) {
      syncSource = 'تحضير تلقائي عبر البطاقة اليومية';
    } else if (isSelectedDateThursday && hasChallengeActivity) {
      syncSource = 'تلقائي - تحديات الخميس';
    } else if (hasDailyRecitation) {
      syncSource = 'تلقائي - سجل التسميع';
    } else if (existing?.earlyPrepCardSent) {
      syncSource = 'تلقائي - التحضير المبكر';
    }

    if (existing) {
      return {
        ...existing,
        status: existing.status === 'unrecorded' && (hasDailyRecitation || hasChallengeActivity) ? 'present' : existing.status,
        earlyPrepCardSent: !!existing.earlyPrepCardSent,
        achievementCardSent: !!existing.achievementCardSent,
        syncSource: syncSource || 'متزامن تلقائياً'
      };
    }

    if (hasDailyRecitation || hasChallengeActivity) {
      return {
        studentId,
        circleId: activeCircle?.id || '',
        date: selectedDate,
        status: 'present',
        earlyPrepCardSent: hasChallengeEarlyBonus,
        achievementCardSent: false,
        syncSource
      };
    }

    return {
      studentId,
      circleId: activeCircle?.id || '',
      date: selectedDate,
      status: 'unrecorded',
      earlyPrepCardSent: false,
      achievementCardSent: false,
      syncSource: ''
    };
  };

  const handleUpdateStatus = async (studentId: string, status: 'present' | 'absent_unexcused' | 'absent_excused') => {
    const rec = getRecord(studentId);
    if (rec.isLocked && rec.isArchived) {
      showToast?.('سجل الحضور لهذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const existingReason = rec.reason || '';
    const cleanManualReason = existingReason.includes('تحضير تلقائي عبر البطاقة اليومية') ? undefined : existingReason;
    await saveAttendance({
      ...rec,
      studentId,
      circleId: activeCircle?.id || rec.circleId || '',
      date: selectedDate,
      status,
      earlyPrepCardSent: status === 'present' ? !!rec.earlyPrepCardSent : false,
      achievementCardSent: status === 'present' ? !!rec.achievementCardSent : false,
      isManuallyCleared: false,
      autoMarkedByChallenge: false,
      autoMarkedByDailyCard: false,
      reason: status === 'absent_excused' ? (reasonInputs[studentId] || cleanManualReason || '') : undefined
    });
  };

  const handleToggleDailyAchievementCard = async (studentId: string) => {
    const rec = getRecord(studentId);
    if (rec.isLocked && rec.isArchived) {
      showToast?.('سجل الحضور لهذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const nextCard = !rec.achievementCardSent;
    const isManualAbsenceOrExcuse = Boolean(
      (rec.status === 'absent_unexcused' || rec.status === 'absent_excused') && !rec.isManuallyCleared
    );
    const wasAutoSynced = Boolean(
      rec.autoMarkedByDailyCard || (rec.reason || '').includes('تحضير تلقائي عبر البطاقة اليومية')
    );

    if (nextCard && isManualAbsenceOrExcuse) {
      await saveAttendance({
        ...rec,
        studentId,
        circleId: activeCircle?.id || rec.circleId || '',
        date: selectedDate,
        status: rec.status,
        achievementCardSent: true,
        earlyPrepCardSent: false,
        autoMarkedByDailyCard: false,
        reason: rec.reason,
        isManuallyCleared: false
      });
      showToast?.('تم اعتماد بطاقة الإنجاز مع الإبقاء على حالة الغياب/الاعتذار المرصودة يدوياً');
      return;
    }

    if (!nextCard && wasAutoSynced) {
      await saveAttendance({
        ...rec,
        studentId,
        circleId: activeCircle?.id || rec.circleId || '',
        date: selectedDate,
        status: 'unrecorded',
        achievementCardSent: false,
        earlyPrepCardSent: false,
        autoMarkedByDailyCard: false,
        reason: undefined,
        isManuallyCleared: false
      });
      showToast?.('تم إلغاء بطاقة الإنجاز والتراجع عن التحضير التلقائي لهذا اليوم');
      return;
    }

    const shouldAutoMarkPresent =
      nextCard && (!rec.status || rec.status === 'unrecorded' || Boolean(rec.isManuallyCleared) || wasAutoSynced);

    await saveAttendance({
      ...rec,
      studentId,
      circleId: activeCircle?.id || rec.circleId || '',
      date: selectedDate,
      status: nextCard ? 'present' : (rec.status && rec.status !== 'unrecorded' ? rec.status : 'unrecorded'),
      achievementCardSent: nextCard,
      earlyPrepCardSent: nextCard ? !!rec.earlyPrepCardSent : false,
      autoMarkedByDailyCard: shouldAutoMarkPresent,
      reason: shouldAutoMarkPresent ? 'تحضير تلقائي عبر البطاقة اليومية' : rec.reason,
      isManuallyCleared: false
    });
    showToast?.(
      nextCard
        ? 'تم اعتماد بطاقة الإنجاز اليومية وتسجيل الحضور ✓'
        : 'تم إلغاء اعتماد بطاقة الإنجاز اليومية لهذا اليوم'
    );
  };

  const handleToggleEarlyPrep = async (studentId: string) => {
    const rec = getRecord(studentId);
    if (rec.isLocked && rec.isArchived) {
      showToast?.('سجل الحضور لهذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const nextEarly = !rec.earlyPrepCardSent;
    const nextStatus = nextEarly
      ? 'present'
      : (rec.status && rec.status !== 'unrecorded' ? rec.status : 'present');
    await saveAttendance({
      ...rec,
      studentId,
      circleId: activeCircle?.id || rec.circleId || '',
      date: selectedDate,
      status: nextStatus,
      earlyPrepCardSent: nextEarly,
      achievementCardSent: isSaqaaMode && nextEarly ? true : !!rec.achievementCardSent,
      isManuallyCleared: false
    });
    showToast?.(
      nextEarly
        ? (isSaqaaMode ? 'تم تفعيل الإنجاز المبكر (خلال ٥ أيام فقط من ٥ فجراً إلى ٥ عصراً) ⚡' : 'تم تفعيل التحضير المبكر ⚡ وإضافته لرصيد الطالبة')
        : (isSaqaaMode ? 'تم إلغاء الإنجاز المبكر لهذا اليوم' : 'تم إلغاء التحضير المبكر لهذا اليوم وخصمه من العداد الشهري')
    );
  };

  const handleClearStudentAttendance = async (studentId: string, studentName: string) => {
    const rec = getRecord(studentId);
    if (rec.isLocked && rec.isArchived) {
      showToast?.('سجل الحضور لهذا اليوم مؤرشف ومقفل — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    await clearStudentDayAttendance(studentId, selectedDate);
    setReasonInputs(prev => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    showToast?.(`تم مسح سجل الحضور والتحضير المبكر للطالبة «${studentName}» وتحديث الإحصائية فوراً 🗑️`);
  };

  const handleBulkPresent = async () => {
    const updates = circleStudents.map(st => {
      const rec = getRecord(st.id);
      return {
        ...rec,
        studentId: st.id,
        circleId: activeCircle?.id || st.circleId || '',
        date: selectedDate,
        status: 'present' as const,
        isManuallyCleared: false
      };
    });
    await saveBulkAttendance(updates);
  };

  const handleBulkEarlyPrep = async () => {
    const updates = circleStudents.map(st => {
      const rec = getRecord(st.id);
      return {
        ...rec,
        studentId: st.id,
        circleId: activeCircle?.id || st.circleId || '',
        date: selectedDate,
        status: 'present' as const,
        earlyPrepCardSent: true,
        isManuallyCleared: false
      };
    });
    await saveBulkAttendance(updates);
  };

  const loadImageElement = (src: string): Promise<HTMLImageElement | null> => {
    return new Promise(resolve => {
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  };

  // Compute dynamic base Y positions & total canvas height for the Freehand Drag-and-Drop Canvas
  const hasLogoOnBoard = Boolean(boardLogoUrl);
  const studentRowsCount = Math.max(1, Math.ceil(boardStudentItems.length / 3));
  const baseLogoTop = 20;
  const baseBannerTop = hasLogoOnBoard ? 98 : 26;
  const baseBadgeTop = hasLogoOnBoard ? 196 : 124;
  const baseStudentsTop = hasLogoOnBoard ? 298 : 226;
  const studentsBlockHeight = Math.max(66, studentRowsCount * 62);
  const baseDuaTop = baseStudentsTop + studentsBlockHeight + 24;
  const baseSigTop = baseDuaTop + 42;
  const computedCanvasHeight = Math.max(492, baseSigTop + 82 + canvasExtraHeight);

  // High-resolution Canvas fallback generator (1080px Retina) respecting all Freehand Drag-and-Drop coordinates
  const generateHonorsBoardCanvasDataUrl = async (): Promise<string> => {
    const width = 1080;
    const ratio = 1.85;
    const height = Math.round(computedCanvasHeight * ratio);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const scale = boardFontScale;
    const fontName = boardFontFamily;

    // 1. Solid Background Color + Optional Custom Image (object-fit: cover) + Optional Tint Overlay
    ctx.fillStyle = boardBgColor;
    ctx.fillRect(0, 0, width, height);

    const bgImg = await loadImageElement(boardCustomBgUrl);
    if (bgImg) {
      const imgW = bgImg.naturalWidth || bgImg.width || width;
      const imgH = bgImg.naturalHeight || bgImg.height || height;
      const coverScale = Math.max(width / imgW, height / imgH);
      const drawW = imgW * coverScale;
      const drawH = imgH * coverScale;
      const drawX = (width - drawW) / 2;
      const drawY = (height - drawH) / 2;
      ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
    }

    if (boardBgTintOpacity > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, boardBgTintOpacity / 100));
      ctx.fillStyle = boardBgTintColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // 2. Optional Outer Gold/Accent Frame
    if (showOuterBorder) {
      ctx.strokeStyle = boardAccentColor;
      ctx.lineWidth = 7;
      ctx.strokeRect(28, 28, width - 56, height - 56);
      ctx.strokeStyle = `${boardAccentColor}88`;
      ctx.lineWidth = 2;
      ctx.strokeRect(42, 42, width - 84, height - 84);
    }

    ctx.textAlign = 'center';
    ctx.direction = 'rtl';

    // 3. Free Logo
    const logoImg = await loadImageElement(boardLogoUrl);
    if (logoImg) {
      const t = elementTransforms.logo;
      const logoSize = Math.round(boardLogoSize * ratio * t.scale);
      const lx = width / 2 + t.x * ratio - logoSize / 2;
      const ly = (baseLogoTop + t.y) * ratio;
      ctx.drawImage(logoImg, lx, ly, logoSize, logoSize);
    }

    // 4. Top Banner / Rectangle
    {
      const t = elementTransforms.banner;
      const s = scale * t.scale;
      const centerX = width / 2 + t.x * ratio;
      const headerY = (baseBannerTop + t.y) * ratio;
      const bannerW = Math.round((width - 140) * (headerWidthPercent / 100) * t.scale);
      const bannerX = Math.round(centerX - bannerW / 2);
      const padY = Math.round(headerPaddingY * ratio * t.scale);
      const hasAcademyTitle = Boolean(boardAcademyTitle.trim());
      const hasMainTitle = Boolean(boardMainTitle.trim());
      const baseContentH = hasAcademyTitle && hasMainTitle ? 105 : 64;
      const bannerH = Math.round(baseContentH * t.scale + padY * 2);

      if (hasAcademyTitle || hasMainTitle) {
        if (showHeaderBox) {
          ctx.fillStyle = boardHeaderBgColor;
          ctx.beginPath();
          ctx.roundRect(bannerX, headerY, bannerW, bannerH, 26);
          ctx.fill();
          if (showHeaderBorder) {
            ctx.strokeStyle = boardHeaderBorderColor;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          ctx.fillStyle = headerTextColor;
          if (hasAcademyTitle && hasMainTitle) {
            ctx.font = `bold ${Math.round(23 * s)}px "${fontName}", sans-serif`;
            ctx.fillText(boardAcademyTitle, centerX, headerY + padY + 32 * t.scale);

            ctx.font = `bold ${Math.round(42 * s)}px "${fontName}", serif`;
            ctx.fillText(boardMainTitle, centerX, headerY + padY + 86 * t.scale);
          } else if (hasMainTitle) {
            ctx.font = `bold ${Math.round(42 * s)}px "${fontName}", serif`;
            ctx.fillText(boardMainTitle, centerX, headerY + bannerH / 2 + 14 * t.scale);
          } else if (hasAcademyTitle) {
            ctx.font = `bold ${Math.round(25 * s)}px "${fontName}", sans-serif`;
            ctx.fillText(boardAcademyTitle, centerX, headerY + bannerH / 2 + 9 * t.scale);
          }
        } else {
          if (hasAcademyTitle && hasMainTitle) {
            ctx.fillStyle = headerTextColor === '#FFFFFF' ? boardHeaderBgColor : headerTextColor;
            ctx.font = `bold ${Math.round(24 * s)}px "${fontName}", sans-serif`;
            ctx.fillText(boardAcademyTitle, centerX, headerY + 30);

            ctx.fillStyle = headerTextColor === '#FFFFFF' ? studentNameTextColor : headerTextColor;
            ctx.font = `bold ${Math.round(44 * s)}px "${fontName}", serif`;
            ctx.fillText(boardMainTitle, centerX, headerY + 86);
          } else if (hasMainTitle) {
            ctx.fillStyle = headerTextColor === '#FFFFFF' ? studentNameTextColor : headerTextColor;
            ctx.font = `bold ${Math.round(44 * s)}px "${fontName}", serif`;
            ctx.fillText(boardMainTitle, centerX, headerY + 58);
          } else if (hasAcademyTitle) {
            ctx.fillStyle = headerTextColor === '#FFFFFF' ? boardHeaderBgColor : headerTextColor;
            ctx.font = `bold ${Math.round(26 * s)}px "${fontName}", sans-serif`;
            ctx.fillText(boardAcademyTitle, centerX, headerY + 50);
          }
        }
      }
    }

    // 5. Subtitle Badge & Description Block
    {
      const t = elementTransforms.badge;
      const s = scale * t.scale;
      const centerX = width / 2 + t.x * ratio;
      const badgeY = (baseBadgeTop + t.y) * ratio;
      const hasTrackBadge = Boolean(boardTrackCircleBadge.trim());
      const hasWeekLabel = Boolean(boardWeekDateLabel.trim());

      if (hasTrackBadge || hasWeekLabel) {
        const pillText =
          hasTrackBadge && hasWeekLabel
            ? `${boardTrackCircleBadge}  •  ${boardWeekDateLabel}`
            : hasTrackBadge
              ? boardTrackCircleBadge
              : boardWeekDateLabel;

        ctx.font = `bold ${Math.round(22 * s)}px "${fontName}", sans-serif`;
        const pillTextW = ctx.measureText(pillText).width;
        const pillW = Math.round(pillTextW + 76 * t.scale);
        const pillH = Math.round(44 * t.scale);
        const pillX = Math.round(centerX - pillW / 2);
        const pillY = Math.round(badgeY - 6 * t.scale);

        if (boardTrackPillBgColor && boardTrackPillBgColor !== 'transparent') {
          ctx.fillStyle = boardTrackPillBgColor;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, Math.round(pillH / 2));
          ctx.fill();
        }
        if (boardTrackPillBorderColor && boardTrackPillBorderColor !== 'transparent') {
          ctx.strokeStyle = boardTrackPillBorderColor;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, Math.round(pillH / 2));
          ctx.stroke();
        }

        ctx.fillStyle = subheadDateTextColor;
        ctx.fillText(pillText, centerX, badgeY + Math.round(24 * t.scale));
      }

      if (boardSubtitle.trim()) {
        ctx.fillStyle = subheadDateTextColor;
        ctx.font = `bold ${Math.round(28 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardSubtitle, centerX, badgeY + Math.round(82 * t.scale));
      }

      if (boardDescription.trim()) {
        ctx.fillStyle = subheadDateTextColor;
        ctx.font = `bold ${Math.round(20 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardDescription, centerX, badgeY + Math.round(120 * t.scale));
      }
    }

    // 6. Compact Student Name Cards Grid
    {
      const t = elementTransforms.students;
      const s = scale * t.scale;
      const cols = 3;
      const cardRowHeight = Math.round(94 * t.scale);
      const gridStartY = (baseStudentsTop + t.y) * ratio;
      const gridOffsetX = t.x * ratio;

      boardStudentItems.forEach((st, idx) => {
        const row = Math.floor(idx / cols);
        const colInRow = idx % cols;
        ctx.font = `bold ${Math.round(24 * s)}px "${fontName}", sans-serif`;
        const textWidth = ctx.measureText(st.name).width;
        const cardW = Math.max(210 * t.scale, Math.min(300 * t.scale, Math.round(textWidth + 62 * t.scale)));
        const cardH = Math.round(72 * t.scale);
        const slotW = (width - 150) / cols;
        const slotCenterX = width - 75 - slotW * colInRow - slotW / 2 + gridOffsetX;
        const x = Math.round(slotCenterX - cardW / 2);
        const y = gridStartY + row * cardRowHeight;

        ctx.fillStyle = boardStudentCardBgColor === 'transparent' ? 'rgba(255, 255, 255, 0)' : boardStudentCardBgColor;
        ctx.strokeStyle = boardStudentCardBorderColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, cardH, 16);
        if (boardStudentCardBgColor !== 'transparent') {
          ctx.fill();
        }
        ctx.stroke();

        ctx.fillStyle = studentNameTextColor;
        ctx.font = `bold ${Math.round(24 * s)}px "${fontName}", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(st.name, x + cardW / 2, y + Math.round(31 * t.scale));

        const starsStr = Array.from({ length: st.stars }, () => '🌟').join('');
        ctx.font = `bold ${Math.round(19 * s)}px sans-serif`;
        ctx.fillText(starsStr, x + cardW / 2, y + Math.round(58 * t.scale));
      });
    }

    // 7. Closing Dua Quote
    if (boardClosingDua.trim()) {
      const t = elementTransforms.dua;
      const s = scale * t.scale;
      const duaX = width / 2 + t.x * ratio;
      const duaY = (baseDuaTop + t.y) * ratio + 24;
      ctx.textAlign = 'center';
      ctx.fillStyle = closingDuaTextColor;
      ctx.font = `bold ${Math.round(26 * s)}px "${fontName}", serif`;
      ctx.fillText(boardClosingDua, duaX, duaY);
    }

    // 8. Teacher Signature Block (Right Side, Internally Centered)
    if (boardTeacherLabel.trim() || boardTeacherName.trim()) {
      const t = elementTransforms.teacherSig;
      const s = scale * t.scale;
      const sigX = width * 0.76 + t.x * ratio;
      const sigY = (baseSigTop + t.y) * ratio + 22;
      ctx.textAlign = 'center';
      ctx.fillStyle = signatureTextColor;
      if (boardTeacherLabel.trim()) {
        ctx.font = `bold ${Math.round(21 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardTeacherLabel, sigX, sigY);
      }
      if (boardTeacherName.trim()) {
        ctx.font = `bold ${Math.round(25 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardTeacherName, sigX, sigY + (boardTeacherLabel.trim() ? Math.round(34 * t.scale) : Math.round(16 * t.scale)));
      }
    }

    // 9. Leader Signature Block (Left Side, Internally Centered)
    if (boardLeaderLabel.trim() || boardLeaderName.trim()) {
      const t = elementTransforms.leaderSig;
      const s = scale * t.scale;
      const sigX = width * 0.24 + t.x * ratio;
      const sigY = (baseSigTop + t.y) * ratio + 22;
      ctx.textAlign = 'center';
      ctx.fillStyle = signatureTextColor;
      if (boardLeaderLabel.trim()) {
        ctx.font = `bold ${Math.round(21 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardLeaderLabel, sigX, sigY);
      }
      if (boardLeaderName.trim()) {
        ctx.font = `bold ${Math.round(25 * s)}px "${fontName}", sans-serif`;
        ctx.fillText(boardLeaderName, sigX, sigY + (boardLeaderLabel.trim() ? Math.round(34 * t.scale) : Math.round(16 * t.scale)));
      }
    }

    return canvas.toDataURL('image/png');
  };

  const handleDownloadHonorsPng = async () => {
    if (isExportingPng) return;
    setSelectedCanvasElement(null);
    setIsExportingPng(true);
    try {
      // Wait for React state flush (hiding alignment grid & selection rings) + fonts & image decode
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      if (typeof document !== 'undefined' && 'fonts' in document) {
        try {
          await document.fonts.ready;
        } catch {
          // ignore
        }
      }

      let dataUrl = '';
      const boardEl = honorsBoardRef.current;
      if (boardEl) {
        // Ensure all <img> elements inside the board (custom background & logo) are decoded
        const imgs = Array.from(boardEl.querySelectorAll('img'));
        await Promise.all(
          imgs.map(img => (typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve()))
        );

        const rect = boardEl.getBoundingClientRect();
        const exactWidth = Math.round(rect.width) || boardEl.offsetWidth || 640;
        const exactHeight = Math.round(rect.height) || boardEl.offsetHeight || computedCanvasHeight;

        const exportOptions = {
          pixelRatio: 3,
          cacheBust: false,
          width: exactWidth,
          height: exactHeight,
          backgroundColor: boardBgColor,
          style: {
            width: `${exactWidth}px`,
            minWidth: `${exactWidth}px`,
            maxWidth: `${exactWidth}px`,
            height: `${exactHeight}px`,
            minHeight: `${exactHeight}px`,
            maxHeight: `${exactHeight}px`,
            margin: '0',
            boxSizing: 'border-box',
            backgroundColor: boardBgColor,
            borderColor: showOuterBorder ? boardAccentColor : 'transparent',
            borderWidth: showOuterBorder ? '4px' : '0px',
            borderStyle: showOuterBorder ? 'solid' : 'none'
          },
          filter: (node: Node) => {
            if (
              node instanceof HTMLElement &&
              (node.dataset?.exportIgnore === 'true' || node.dataset?.html2canvasIgnore === 'true')
            ) {
              return false;
            }
            return true;
          }
        };

        try {
          dataUrl = await toPng(boardEl, exportOptions);
        } catch {
          try {
            dataUrl = await toPng(boardEl, { ...exportOptions, skipFonts: true });
          } catch {
            dataUrl = await generateHonorsBoardCanvasDataUrl();
          }
        }
      } else {
        dataUrl = await generateHonorsBoardCanvasDataUrl();
      }

      if (!dataUrl) {
        dataUrl = await generateHonorsBoardCanvasDataUrl();
      }

      const link = document.createElement('a');
      const safeCircleName = (activeCircle?.name || 'الحلقة').replace(/\s+/g, '-');
      link.download = `لوحة-شرف-متألقات-الأسبوع-${safeCircleName}-${selectedDate}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast?.('تم حفظ وتحميل لوحة شرف متألقات الأسبوع بدقة Retina عالية للواتساب 📸');
    } catch {
      showToast?.('حدث خطأ أثناء تصدير الصورة، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsExportingPng(false);
    }
  };

  // Stats for the day in this circle
  const dayRecords = circleStudents.map(s => getRecord(s.id));
  const presentCount = dayRecords.filter(r => r.status === 'present').length;
  const unexcusedCount = dayRecords.filter(r => r.status === 'absent_unexcused').length;
  const excusedCount = dayRecords.filter(r => r.status === 'absent_excused').length;
  const earlyPrepCount = dayRecords.filter(r => r.earlyPrepCardSent).length;
  const absentTotalCount = unexcusedCount + excusedCount;
  const weeklyStarQualifiedCount = weeklyHonorStudents.length;

  const filteredStudents = circleStudents.filter(st => {
    const rec = getRecord(st.id);
    if (statusFilter === 'present') return rec.status === 'present';
    if (statusFilter === 'early_prep') return !!rec.earlyPrepCardSent;
    if (statusFilter === 'absent') return rec.status === 'absent_unexcused' || rec.status === 'absent_excused';
    return true;
  });

  // Group / Circle Competition Leaderboard ("منافسة المجموعات والحلقات")
  const competitionDaysISO = React.useMemo(() => {
    if (competitionPeriod === 'week') {
      return selectedWeekDaysISO;
    }
    const targetHijriMonth = selectedStudyWeekInfo.hijriMonthName;
    const baseIso = selectedDate || getTodayISO();
    const baseDate = new Date(baseIso + 'T12:00:00');
    const monthStudyDays: string[] = [];
    for (let offset = -30; offset <= 30; offset++) {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + offset);
      const dow = d.getDay();
      if (dow < 0 || dow > 4) continue; // Only Sunday (0) to Thursday (4)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const info = getStudyWeekInfo(iso, {
        planStartDateHijri: activeMonthlyPlan?.startDateHijri,
        planHijriMonth: activeMonthlyPlan?.hijriMonth,
        isDefaultSeedPlan: activeMonthlyPlan?.id === 'mp-1'
      });
      if (info.hijriMonthName === targetHijriMonth) {
        monthStudyDays.push(iso);
      }
    }
    return monthStudyDays.length > 0 ? monthStudyDays : selectedWeekDaysISO;
  }, [competitionPeriod, selectedWeekDaysISO, selectedStudyWeekInfo.hijriMonthName, selectedDate, activeMonthlyPlan]);

  const groupCompetitionLeaderboard = React.useMemo(() => {
    const todayIso = getTodayISO();
    const activeCirclesList = availableCircles;
    const daysToEvaluate = competitionDaysISO.filter(d => d <= todayIso);
    const effectiveDays = daysToEvaluate.length > 0 ? daysToEvaluate : [selectedDate || todayIso];

    const rows = activeCirclesList.map(circle => {
      const trackObj = tracks.find(t => t.id === circle.trackId);
      const cStudents = deduplicateStudentsByName(
        students.filter(s => {
          if (s.circleId !== circle.id) return false;
          if (isMishkatTrack(trackObj)) {
            return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
          }
          return !isStudentEffectivelyArchived(s, circles, tracks);
        })
      );
      const studentCount = cStudents.length;

      let presentSessions = 0;
      let absentSessions = 0;
      let excusedSessions = 0;
      let earlyPrepSessions = 0;
      let totalEvaluatedSessions = 0;

      effectiveDays.forEach(dayIso => {
        cStudents.forEach(st => {
          totalEvaluatedSessions++;
          const existing = attendanceRecords.find(a => a.studentId === st.id && a.date === dayIso);
          const dailyRec = dailyRecords.find(r => r.studentId === st.id && r.date === dayIso);

          if (existing && !existing.isManuallyCleared) {
            if (existing.status === 'present') {
              presentSessions++;
            } else if (existing.status === 'absent_unexcused') {
              absentSessions++;
            } else if (existing.status === 'absent_excused') {
              excusedSessions++;
              absentSessions++;
            }
            if (existing.earlyPrepCardSent) {
              earlyPrepSessions++;
            }
          } else if (dailyRec) {
            if (dailyRec.status === 'absent') {
              absentSessions++;
            } else if (dailyRec.status === 'excused') {
              excusedSessions++;
              absentSessions++;
            } else {
              presentSessions++;
            }
          } else {
            // Default mirror state: present if not marked absent
            presentSessions++;
          }
        });
      });

      const denominator = Math.max(1, totalEvaluatedSessions);
      const attendanceRate = studentCount > 0
        ? Math.min(100, Math.round(((presentSessions + excusedSessions * 0.4) / denominator) * 100))
        : 0;

      const earlyPrepRate = studentCount > 0
        ? Math.min(100, Math.round((earlyPrepSessions / denominator) * 100))
        : 0;

      const zeroAbsenceScore = studentCount > 0
        ? Math.max(0, 100 - Math.round((absentSessions / denominator) * 100))
        : 0;

      const totalCompetitionScore = studentCount > 0
        ? Math.min(100, Math.round(attendanceRate * 0.45 + zeroAbsenceScore * 0.25 + earlyPrepRate * 0.30))
        : 0;

      return {
        circleId: circle.id,
        circleName: circle.name,
        trackName: trackObj?.name || 'مسار الحفظ',
        teacherName: circle.teacherName || 'غير محدد',
        studentCount,
        presentSessions,
        absentSessions,
        earlyPrepSessions,
        attendanceRate,
        earlyPrepRate,
        totalCompetitionScore
      };
    });

    return rows.sort((a, b) => {
      if (b.totalCompetitionScore !== a.totalCompetitionScore) {
        return b.totalCompetitionScore - a.totalCompetitionScore;
      }
      if (a.absentSessions !== b.absentSessions) {
        return a.absentSessions - b.absentSessions;
      }
      if (b.earlyPrepRate !== a.earlyPrepRate) {
        return b.earlyPrepRate - a.earlyPrepRate;
      }
      return b.attendanceRate - a.attendanceRate;
    });
  }, [availableCircles, circles, tracks, students, competitionDaysISO, selectedDate, attendanceRecords, dailyRecords]);

  // Offscreen <canvas> image resizer & compressor (maxWidth 1400px, quality 0.85) stored ONLY in local component state
  const compressCompetitionImageFile = (
    file: File,
    maxWidth = 1400,
    quality = 0.85,
    preserveAlpha = false
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl) {
          reject(new Error('Empty file result'));
          return;
        }
        const img = new window.Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          try {
            let targetW = img.naturalWidth || img.width || 800;
            let targetH = img.naturalHeight || img.height || 800;
            if (targetW > maxWidth) {
              const ratio = maxWidth / targetW;
              targetW = maxWidth;
              targetH = Math.max(1, Math.round(targetH * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawDataUrl);
              return;
            }
            if (!preserveAlpha) {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, targetW, targetH);
            }
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const mime = preserveAlpha ? 'image/png' : 'image/jpeg';
            const compressed = canvas.toDataURL(mime, quality);
            resolve(compressed || rawDataUrl);
          } catch {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleUploadCompetitionLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedLogo = await compressCompetitionImageFile(file, 500, 0.9, true);
      setCompLogoUrl(compressedLogo);
    } catch {
      showToast?.('تعذر تحميل صورة الشعار', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadCompetitionBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedBg = await compressCompetitionImageFile(file, 1400, 0.85, false);
      setCompCustomBgUrl(compressedBg);
      showToast?.('تم تطبيق الخلفية المخصصة بنجاح');
    } catch {
      showToast?.('تعذر تحميل صورة الخلفية', 'error');
    } finally {
      e.target.value = '';
    }
  };

  // Free Drag-and-Drop Pointer Handler for Competition Studio Canvas Elements
  const handleStartDragCompElement = (
    key: CompCanvasElementKey,
    e: React.PointerEvent<HTMLElement>
  ) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('[data-no-drag="true"]') ||
      target.closest('button') ||
      target.closest('input') ||
      (target.isContentEditable && document.activeElement === target)
    ) {
      return;
    }

    e.stopPropagation();
    setCompSelectedElement(key);
    setCompDraggingElement(key);

    const startX = e.clientX;
    const startY = e.clientY;
    const initialOffset = compElementOffsets[key] || { x: 0, y: 0 };

    if (compActiveDragCleanupRef.current) {
      compActiveDragCleanupRef.current();
      compActiveDragCleanupRef.current = null;
    }

    const onPointerMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;
      setCompElementOffsets(prev => ({
        ...prev,
        [key]: {
          x: Math.round(initialOffset.x + dx),
          y: Math.round(initialOffset.y + dy)
        }
      }));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      setCompDraggingElement(null);
      compActiveDragCleanupRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();
    };

    compActiveDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleResetCompetitionPositions = () => {
    setCompElementOffsets(DEFAULT_COMP_OFFSETS);
    setCompSelectedElement(null);
    showToast?.('تمت إعادة ضبط مواضع جميع العناصر في البطاقة');
  };

  const handleResetCompetitionStudio = () => {
    setCompElementOffsets(DEFAULT_COMP_OFFSETS);
    setCompSelectedElement(null);
    setCompShowOtherGroups(true);
    setCompShowOuterBorder(true);
    setCompShowHeaderBox(true);
    setCompShowHeaderBorder(true);
    setCompShowPillBorder(true);
    setCompShowStatsCardBorder(true);
    setCompShowOtherGroupsBorder(true);
    setCompShowAlignmentGrid(false);
    setCompLogoSize(64);
    setCompCustomBgUrl('');
    setCompBgColor('#FFFDF8');
    setCompBgTintColor('#FFFFFF');
    setCompBgTintOpacity(0);
    setCompOuterBorderColor('#C9A24D');
    setCompHeaderBgColor('#9A5643');
    setCompHeaderBorderColor('#C9A24D');
    setCompPillBgColor('#FBF7EE');
    setCompPillBorderColor('#C9A24D');
    setCompStatsCardBgColor('#FFFBEB');
    setCompStatsCardBorderColor('#C9A24D');
    setCompOtherGroupsBgColor('#FFFBEB');
    setCompOtherGroupsBorderColor('#C9A24D');
    setCompTitleTextColor('#FFFFFF');
    setCompPillTextColor('#78350F');
    setCompWinnerTextColor('#1C1917');
    setCompStatsTextColor('#78350F');
    setCompOtherGroupsTextColor('#292524');
    setCompDuaTextColor('#57534E');
    setCompSignatureTextColor('#292524');
    setCompFontFamily('Thmanyah Sans');
    setCompFontScale(1);
    setCompSignatureFontSize(11.5);
    setCompAcademySubtitle(settings?.name || 'مقرأة غيث الغيم لتعليم القرآن الكريم');
    setCompMainTitle('تتويج المجموعة الفائزة في منافسة الحلقات');
    setCompRankPillCustomText('');
    setCompOtherGroupsSectionTitle('ترتيب وإحصائيات بقية المجموعات المتنافسة');
    setCompClosingDua('بارك الله في جهود معلمات الحلقات وطالباتهنّ وزادهنّ همّةً وتألقاً');
    setCompLeaderLabel('قائدة المقرأة:');
    setCompLeaderName(`أ. ${settings?.leaderName || 'ريفة المنصوري'}`);
    setCompSupervisorLabel('المشرفة:');
    setCompSupervisorName('أ. مشرفة الحلقة');
    showToast?.('تمت إعادة ضبط المواضع وتصميم بطاقة المنافسة بالكامل');
  };

  const handleExportWinnerGroupPng = async () => {
    if (!competitionWinnerCardRef.current || isExportingCompetitionPng) return;
    setCompSelectedElement(null);
    setIsExportingCompetitionPng(true);
    try {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      if (typeof document !== 'undefined' && 'fonts' in document) {
        try {
          await document.fonts.ready;
        } catch {
          // ignore
        }
      }
      const cardEl = competitionWinnerCardRef.current;
      const imgs = Array.from(cardEl.querySelectorAll('img'));
      await Promise.all(
        imgs.map(img => (typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve()))
      );

      const rect = cardEl.getBoundingClientRect();
      const exactWidth = Math.round(rect.width) || cardEl.offsetWidth || 620;
      const exactHeight = Math.round(rect.height) || cardEl.offsetHeight;

      const exportOptions = {
        cacheBust: false,
        pixelRatio: 3,
        width: exactWidth,
        height: exactHeight,
        backgroundColor: compBgColor,
        style: {
          width: `${exactWidth}px`,
          minWidth: `${exactWidth}px`,
          maxWidth: `${exactWidth}px`,
          height: `${exactHeight}px`,
          minHeight: `${exactHeight}px`,
          maxHeight: `${exactHeight}px`,
          margin: '0',
          boxSizing: 'border-box',
          backgroundColor: compBgColor,
          borderColor: compShowOuterBorder ? compOuterBorderColor : 'transparent',
          borderWidth: compShowOuterBorder ? '4px' : '0px',
          borderStyle: compShowOuterBorder ? 'solid' : 'none'
        },
        filter: (node: Node) => {
          if (
            node instanceof HTMLElement &&
            (node.dataset?.exportIgnore === 'true' || node.dataset?.html2canvasIgnore === 'true')
          ) {
            return false;
          }
          return true;
        }
      };

      let dataUrl = '';
      try {
        dataUrl = await toPng(cardEl, exportOptions);
      } catch {
        dataUrl = await toPng(cardEl, { ...exportOptions, skipFonts: true });
      }

      const link = document.createElement('a');
      const winnerName = (groupCompetitionLeaderboard[0]?.circleName || 'المجموعة-الفائزة').replace(/\s+/g, '-');
      link.download = `بطاقة-تتويج-منافسة-المجموعات-${winnerName}-${selectedDate}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast?.('تم تصدير بطاقة منافسة المجموعات بصيغة PNG بدقة عالية بنجاح');
    } catch {
      showToast?.('تعذر تصدير البطاقة، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsExportingCompetitionPng(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <ClipboardCheck className="w-5 h-5 text-[#9A5643]" />
            <h2 className="text-xl font-bold text-stone-900 font-quran">لوحة متابعة الحضور والتحضير المبكر التلقائي</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1">
              <Zap className="w-3 h-3 text-[#9A5643]" />
              <span>مزامنة فورية بالخلفية</span>
            </span>
          </div>
          <p className="text-xs text-stone-500 flex flex-wrap items-center gap-1">
            <span>مرآة تلقائية تعرض الحضور والتحضير المبكر ونجمة الالتزام الأسبوعي</span>
            <Star className="w-3.5 h-3.5 text-[#9A5643] inline" />
            <span>(متألقات الأسبوع = صفر غياب) مع استوديو تصميم لوحة الشرف للواتساب</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={() => setShowHonorsBoardModal(true)}
            title="لوحة متألقات الأسبوع"
            aria-label="لوحة متألقات الأسبوع"
            className="relative w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition active:scale-95 cursor-pointer shrink-0"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-theme-primary border border-theme-primary/30 text-[10px] font-bold font-mono flex items-center justify-center shadow-2xs">
              {weeklyStarQualifiedCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowGroupCompetitionModal(true)}
            title="منافسة المجموعات"
            aria-label="منافسة المجموعات"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition active:scale-95 cursor-pointer shrink-0"
          >
            <Trophy className="w-4 h-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={handleBulkPresent}
            title="اعتماد حضور الجميع"
            aria-label="اعتماد حضور الجميع"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition active:scale-95 cursor-pointer shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={handleBulkEarlyPrep}
            title="تحضير مبكر للجميع"
            aria-label="تحضير مبكر للجميع"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition active:scale-95 cursor-pointer shrink-0"
          >
            <Zap className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* Circle & Date Bar */}
      <div className="bg-white p-4 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          
          {/* Circle Selector */}
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">الحلقة:</label>
            <select
              value={selectedCircleId}
              onChange={e => setSelectedCircleId(e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-bold bg-white focus:ring-2 focus:ring-[#8E5364]"
            >
              {availableCircles.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} — أ. {c.teacherName} (حتى {c.earlyPrepCutoffTime} مبكر)
                </option>
              ))}
            </select>
          </div>

          {/* Hijri Date Selector & Navigation (السابق / اليوم / التالي) */}
          <div>
            <HijriDateNavigationBar
              label="تاريخ الجلسة (تقويم أم القرى):"
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
            />
          </div>

        </div>

        {/* Interactive Filter & Metrics Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              title="كافة الطالبات"
              aria-label="كافة الطالبات"
              className={`h-9 px-3 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 border ${
                statusFilter === 'all'
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-[#FAF6F2] text-theme-primary hover:bg-[#F2ECE6] border-[#E2D5CC]'
              }`}
            >
              <span>الكل</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                statusFilter === 'all' ? 'bg-white/20 text-white' : 'bg-white text-theme-primary'
              }`}>
                {circleStudents.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('present')}
              title="الحاضرات"
              aria-label="الحاضرات"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 border active:scale-95 ${
                statusFilter === 'present'
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-[#FAF6F2] text-theme-primary hover:bg-[#F2ECE6] border-[#E2D5CC]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                statusFilter === 'present' ? 'bg-white/20 text-white' : 'bg-white text-theme-primary'
              }`}>
                {presentCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('early_prep')}
              title="التحضير المبكر"
              aria-label="التحضير المبكر"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 border active:scale-95 ${
                statusFilter === 'early_prep'
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-[#FAF6F2] text-theme-primary hover:bg-[#F2ECE6] border-[#E2D5CC]'
              }`}
            >
              <Zap className="w-4 h-4 shrink-0" />
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                statusFilter === 'early_prep' ? 'bg-white/20 text-white' : 'bg-white text-theme-primary'
              }`}>
                {earlyPrepCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('absent')}
              title="الغياب والأعذار"
              aria-label="الغياب والأعذار"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 border active:scale-95 ${
                statusFilter === 'absent'
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-[#FAF6F2] text-theme-primary hover:bg-[#F2ECE6] border-[#E2D5CC]'
              }`}
            >
              <XCircle className="w-4 h-4 shrink-0" />
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                statusFilter === 'absent' ? 'bg-white/20 text-white' : 'bg-white text-theme-primary'
              }`}>
                {absentTotalCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('archived')}
              title="الأرشيف / المؤرشفات"
              aria-label="الأرشيف / المؤرشفات"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 border active:scale-95 ${
                statusFilter === 'archived'
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-[#FAF6F2] text-theme-primary hover:bg-[#F2ECE6] border-[#E2D5CC]'
              }`}
            >
              <Archive className="w-4 h-4 shrink-0" />
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                statusFilter === 'archived' ? 'bg-white/20 text-white' : 'bg-white text-theme-primary'
              }`}>
                {archivedCircleStudents.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600">
            <span>حضور: <strong className="text-emerald-700">{presentCount}</strong></span>
            <span>•</span>
            <span>تحضير مبكر: <strong className="text-amber-700">{earlyPrepCount}</strong></span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <span>متألقات الأسبوع (0 غياب):</span>
              <Star className="w-3.5 h-3.5 text-[#9A5643]" />
              <strong className="text-amber-600">{weeklyStarQualifiedCount}</strong>
            </span>
            <span>•</span>
            <span>غياب بعذر: <strong className="text-amber-600">{excusedCount}</strong></span>
            <span>•</span>
            <span>دون عذر: <strong className="text-[#9A5643]">{unexcusedCount}</strong></span>
          </div>
        </div>

        {/* Saqaa Al-Ghaym Isolated Mode Banner */}
        {isSaqaaMode && (
          <div
            className={`mt-2 p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
              isSelectedDateFriday
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : isCircleWeeklyExamDay
                ? 'bg-[#FDF6F2] border-[#E5C3B3] text-theme-primary'
                : 'bg-[#FAF6F2] border-[#E2D5CC] text-stone-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {isSelectedDateFriday ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>يوم الجمعة — راحة أسبوعية (صفر خصم أو فقد بطاقات في مسار سقاء الغيم)</span>
                </>
              ) : isCircleWeeklyExamDay ? (
                <>
                  <Award className="w-4 h-4 text-theme-primary shrink-0" />
                  <span>يوم التسميع والاختبار الأسبوعي لحلقة {activeCircle?.name || ''} — يوم {circleExamDayLabel}</span>
                </>
              ) : (
                <>
                  <ClipboardCheck className="w-4 h-4 text-theme-primary shrink-0" />
                  <span>متابعة البطاقة اليومية (سقاء الغيم) • الإنجاز المبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً) • اختبار الحلقة الأسبوعي يوم {circleExamDayLabel}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Archive Section ("قسم الطالبات المؤرشفات") when tab is active */}
      {statusFilter === 'archived' ? (
        <div className="bg-white rounded-3xl border border-[#DFCEBF] shadow-2xs p-5 sm:p-6 space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-stone-900 flex items-center gap-2 font-quran">
                <Archive className="w-5 h-5 text-[#9A5643]" />
                <span>قسم الطالبات المؤرشفات — حلقة {activeCircle?.name} ({archivedCircleStudents.length})</span>
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                الطالبات اللاتي تجاوزن حد الغياب بدون عذر (&gt; 3 أيام) أو تم نقلهن للأرشيف. مخفيات من جدول الحضور اليومي وشاشة التسميع ومخصومات من عداد الحلقة النشط، مع الاحتفاظ بـ 100% من سجلاتهن وملف الإنجاز.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="px-3.5 py-2 rounded-xl bg-[#FAF6F2] hover:bg-[#EFEAE5] text-stone-700 text-xs font-bold border border-stone-200 transition cursor-pointer self-start sm:self-auto"
            >
              ← العودة لجدول الحضور النشط
            </button>
          </div>

          {archivedCircleStudents.length === 0 ? (
            <div className="p-8 text-center bg-[#FAF7F5] rounded-2xl border border-dashed border-[#DFCEBF] space-y-2">
              <div className="flex justify-center">
                <Archive className="w-8 h-8 text-[#9A5643]/60" />
              </div>
              <p className="text-sm font-bold text-stone-700">لا توجد طالبات مؤرشفات في هذه الحلقة حالياً</p>
              <p className="text-xs text-stone-500">
                عند تجاوز الطالبة 3 أيام غياب بدون عذر (&gt; 3 بدون عذر) يتم نقلها تلقائياً إلى هذا القسم مع حفظ كامل بياناتها.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {archivedCircleStudents.map((st, i) => {
                const stScore = allStudentScores[st.id];
                const stUnexcused = stScore?.absentUnexcusedCount ?? 0;
                return (
                  <div
                    key={st.id}
                    className="p-4 rounded-2xl bg-[#FCFAF8] border border-[#E6D7CC] flex flex-col justify-between gap-3 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#F6EFEA] text-[#7B3F30] text-xs font-bold flex items-center justify-center">
                            {i + 1}
                          </span>
                          <div>
                            <h4 className="font-bold text-stone-900 text-sm">
                              <span className="privacy-student-name">{st.name}</span>
                            </h4>
                            <span className="text-[11px] text-stone-400 font-mono">
                              كود: <span className="privacy-phone">{st.code}</span>
                            </span>
                          </div>
                        </div>

                        {(() => {
                          const isSardDhati = (st.archivedReason || '').includes('سرد ذاتي');
                          return (
                            <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 ${
                              isSardDhati
                                ? 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC]'
                                : 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]'
                            }`}>
                              {isSardDhati ? (
                                <>
                                  <ClipboardCheck className="w-3.5 h-3.5 text-theme-primary" />
                                  <span>سرد ذاتي</span>
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="w-3.5 h-3.5 text-[#9A5643]" />
                                  <span>{isSaqaaMode ? 'منقطعة (فقدت بطاقتين)' : 'تجاوزت حد الغياب (منقطعة)'}</span>
                                </>
                              )}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="text-[11px] text-stone-600 bg-white px-3 py-2 rounded-xl border border-stone-100 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          سبب الأرشفة: <strong className="text-[#9A5643]">{st.archivedReason || `تجاوزت حد الغياب (${stUnexcused} بدون عذر)`}</strong>
                        </span>
                        <span>
                          الحفظ المحفوظ: <strong className="text-[#2D5A43]">{stScore?.newMemorizationPagesDone ?? 0} ص</strong> • المعدل: <strong className="text-[#7B3F30]">{stScore?.finalPercentage ?? 100}%</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-stone-200/60">
                      <button
                        type="button"
                        onClick={() =>
                          triggerStudentTelegramAlert({
                            studentName: st.name,
                            circleName: activeCircle?.name || 'الحلقة القرآنية',
                            absenceCount: Math.max(4, stUnexcused || 4),
                            telegramUsername: st.telegramUsername,
                            showToast
                          })
                        }
                        className="w-full sm:w-auto px-3.5 py-2 bg-[#FDF6F2] hover:bg-[#9A5643] text-[#9A5643] hover:text-white border border-[#E5C3B3] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>تنبيه تيليجرام</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => restoreStudent(st.id)}
                        className="w-full sm:w-auto px-4 py-2 bg-[#EBF3EE] hover:bg-[#DCEADA] text-[#2D5A43] border border-[#B8D8C5] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>إلغاء الأرشفة واستعادة للحلقة</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Attendance Content: Mobile Cards View (sm/md screens) & Desktop Table View (lg screens) */}
      
      {/* Mobile Card Layout for Phones & Tablets */}
      <div className="block lg:hidden space-y-3">
        {filteredStudents.map((student, idx) => {
          const rec = getRecord(student.id);
          const score = allStudentScores[student.id];
          const weeklyAbsences = getStudentWeeklyAbsences(student.id);
          const hasWeeklyStar = weeklyAbsences === 0;
          const hasActiveLog = rec.status !== 'unrecorded' || !!rec.earlyPrepCardSent || !!rec.achievementCardSent;
          const isRecordLocked = Boolean(rec.isLocked && rec.isArchived);
          const saqaaSummary = isSaqaaMode
            ? getSaqaaStudentAbsenceSummary(student.id, attendanceRecords, settings?.saqaaWeeklySessions)
            : null;
          const missedCardsCount = isSaqaaMode ? (saqaaSummary?.dailyUnexcusedCount ?? 0) : (score?.absentUnexcusedCount ?? 0);
          const showAlertBadge = isSaqaaMode ? missedCardsCount >= 2 : (score?.absentUnexcusedCount ?? 0) >= 3;
          const hasLegacyRestoredAbsences = attendanceRecords.some(
            a => a.studentId === student.id && (a.reason || '').includes('تمت الاستعادة للحلقة')
          );
          const wasPreviouslyArchivedForAbsence =
            Boolean(student.absenceWarningHistory) || hasLegacyRestoredAbsences;

          return (
            <div
              key={student.id}
              className="bg-white rounded-2xl border border-[#E8DFD8] p-4 shadow-2xs space-y-3"
            >
              {/* Header: Student Name, Code & Early Prep Button */}
              <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-stone-100 text-stone-500 text-[10px] flex items-center justify-center font-bold">
                      {idx + 1}
                    </span>
                    <h3 className="font-bold text-stone-900 text-sm">
                      <span className="privacy-student-name">{student.name}</span>
                    </h3>
                    {isRecordLocked && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[10px] font-bold inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#9A5643]" />
                        <span>مقفل (مؤرشف)</span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono mt-0.5 mr-7">
                    كود: <span className="privacy-phone">{student.code}</span> • حضور: <strong className="text-[#2D5A43]"><span className="privacy-score-digit">{score?.attendanceRate ?? 100}</span>%</strong> • مبكر: <strong className="text-amber-700 privacy-score-digit">{score?.earlyPrepCount ?? 0}</strong>
                  </div>
                  {(showAlertBadge || wasPreviouslyArchivedForAbsence) && (
                    <div className="mt-1.5 mr-7 space-y-1.5">
                      {isSaqaaMode && showAlertBadge ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[10px] font-bold ${
                              missedCardsCount > 2
                                ? 'bg-rose-50 text-rose-700 border-rose-300'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            <span>
                              {missedCardsCount > 2
                                ? '🚨 مستحقة للاستبعاد'
                                : '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setWarningModalTarget({
                                studentId: student.id,
                                studentName: student.name,
                                circleName: activeCircle?.name || 'سقاء الغيم',
                                phone: student.phone,
                                badgeText:
                                  missedCardsCount > 2
                                    ? '🚨 مستحقة للاستبعاد'
                                    : '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)',
                                severity: missedCardsCount > 2 ? 'dismissal' : 'warning',
                                reasonText:
                                  missedCardsCount > 2
                                    ? `تجاوزت الحد المسموح للغياب بدون عذر في البطاقة اليومية (${missedCardsCount} غياب بدون عذر)`
                                    : 'وصول الغياب بدون عذر في البطاقة اليومية إلى يومين (إنذار قبل الاستبعاد)'
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#FAF6F2] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E2D5CC] text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
                          >
                            <MessageCircle className="w-3 h-3 shrink-0" />
                            <span>رسالة تنبيه</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveChoiceStudent({ id: student.id, name: student.name, missedCount: missedCardsCount })}
                            title="نقل إلى قسم المؤرشفات"
                            aria-label="نقل إلى قسم المؤرشفات"
                            className="w-7 h-7 rounded-lg bg-theme-primary hover:bg-theme-primary-hover text-white inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                          >
                            <Archive className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      ) : (
                        <>
                          {wasPreviouslyArchivedForAbsence && (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[10px] font-bold"
                              title={student.absenceWarningReason || 'سبق أرشفتها لتجاوز الغياب'}
                            >
                              <AlertTriangle className="w-3 h-3 text-theme-primary shrink-0" />
                              <span>
                                تنبيه: سبق أرشفتها لتجاوز الغياب
                                {(score?.absentUnexcusedCount ?? 0) > 0 ? ` (${score?.absentUnexcusedCount} بدون عذر)` : ''}
                              </span>
                            </span>
                          )}
                          {showAlertBadge && !wasPreviouslyArchivedForAbsence && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3 text-theme-primary" />
                              <span>
                                {`تجاوزت حد الغياب (منقطعة) (${score?.absentUnexcusedCount} بدون عذر)`}
                              </span>
                            </span>
                          )}
                          {showAlertBadge && (
                            <div className="flex items-center justify-center gap-1.5 flex-nowrap mt-1.5 w-fit">
                              <button
                                type="button"
                                onClick={() =>
                                  triggerStudentTelegramAlert({
                                    studentName: student.name,
                                    circleName: activeCircle?.name || 'الحلقة القرآنية',
                                    absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                    telegramUsername: student.telegramUsername,
                                    showToast
                                  })
                                }
                                title="تنبيه تيليجرام"
                                aria-label="تنبيه تيليجرام"
                                className="w-8 h-8 rounded-lg bg-[#FDF6F2] hover:bg-theme-primary text-theme-primary hover:text-white border border-[#E5C3B3] inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              >
                                <Send className="w-3.5 h-3.5 shrink-0" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  archiveStudent(student.id, `تجاوزت حد الغياب (${score?.absentUnexcusedCount ?? 4} بدون عذر) — منقطعة`);
                                }}
                                title="نقل إلى قسم المؤرشفات"
                                aria-label="نقل إلى قسم المؤرشفات"
                                className="w-8 h-8 rounded-lg bg-theme-primary hover:bg-theme-primary-hover text-white inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              >
                                <Archive className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {rec.syncSource && rec.status === 'present' && (
                    <div className="mt-1 mr-7">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold">
                        {rec.syncSource}
                      </span>
                    </div>
                  )}
                </div>

                {/* Mobile Early Prep / Daily Card & Delete Buttons */}
                <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
                  {isSaqaaMode && (
                    <button
                      type="button"
                      onClick={() => handleToggleDailyAchievementCard(student.id)}
                      title="بطاقة الإنجاز اليومية"
                      aria-label="بطاقة الإنجاز اليومية"
                      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer touch-manipulation border ${
                        rec.achievementCardSent
                          ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-2xs'
                          : 'bg-[#FAF6F2] hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] hover:border-theme-primary'
                      }`}
                    >
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleEarlyPrep(student.id)}
                    title={isSaqaaMode ? 'إنجاز مبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً)' : 'تحضير مبكر'}
                    aria-label={isSaqaaMode ? 'إنجاز مبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً)' : 'تحضير مبكر'}
                    className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer touch-manipulation border ${
                      rec.earlyPrepCardSent
                        ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-2xs'
                        : 'bg-[#FAF6F2] hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] hover:border-theme-primary'
                    }`}
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleClearStudentAttendance(student.id, student.name)}
                    disabled={!hasActiveLog || isRecordLocked}
                    className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition border ${
                      hasActiveLog && !isRecordLocked
                        ? 'text-[#9A5643] hover:text-white bg-[#FDF6F2] hover:bg-[#9A5643] border-[#E5C3B3] cursor-pointer'
                        : 'text-stone-300 bg-stone-50 border-stone-200 cursor-not-allowed'
                    }`}
                    title={isRecordLocked ? 'سجل مؤرشف ومقفل' : 'مسح وإعادة ضبط حضور وتحضير الطالبة لهذا اليوم'}
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Mobile Weekly Star Badge Row */}
              <div className="flex items-center justify-between bg-[#FCFAF7] px-3 py-2 rounded-xl border border-amber-200/70">
                <span className="text-[11px] font-bold text-stone-700 inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-[#9A5643]" />
                  <span>نجمة الالتزام الأسبوعي:</span>
                </span>
                {hasWeeklyStar ? (
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-yellow-500 text-white shadow-sm ring-2 ring-amber-300/50">
                    <Star className="w-3 h-3 fill-white text-white" />
                    <span>متألقة الأسبوع</span>
                    <span className="text-[10px] bg-white/20 px-1.5 py-0.2 rounded-full">0 غياب</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 bg-stone-100 text-stone-500 border border-stone-300">
                    <span>مستبعدة ({weeklyAbsences} غياب هذا الأسبوع)</span>
                  </span>
                )}
              </div>

              {/* Status Action Buttons (Touch-friendly 44px min height) */}
              {isSaqaaMode && isSelectedDateFriday ? (
                <div className="py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold text-center">
                  راحة أسبوعية (الجمعة) — لا توجد بطاقة مطلوبة ولا يُحتسب فقد بطاقة
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(student.id, 'present')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 active:scale-95 cursor-pointer touch-manipulation border ${
                      rec.status === 'present'
                        ? 'bg-[#2D5A43] text-white border-[#2D5A43] shadow-xs'
                        : 'bg-[#FAF6F2] hover:bg-[#EFEAE5] text-stone-700 border-stone-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isSaqaaMode ? 'بطاقة منجزة' : 'حاضرة'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(student.id, 'absent_excused')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 active:scale-95 cursor-pointer touch-manipulation border ${
                      rec.status === 'absent_excused'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-[#FAF6F2] hover:bg-[#EFEAE5] text-stone-700 border-stone-200'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>بعذر</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(student.id, 'absent_unexcused')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 active:scale-95 cursor-pointer touch-manipulation border ${
                      rec.status === 'absent_unexcused'
                        ? 'bg-[#9A5643] text-white border-[#9A5643] shadow-xs'
                        : 'bg-[#FAF6F2] hover:bg-[#EFEAE5] text-stone-700 border-stone-200'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{isSaqaaMode ? 'فقد بطاقة' : 'بدون عذر'}</span>
                  </button>
                </div>
              )}

              {/* Excused Reason Input on Mobile */}
              {rec.status === 'absent_excused' && (
                <div className="pt-1">
                  <input
                    type="text"
                    placeholder="اكتبي سبب العذر هنا..."
                    value={reasonInputs[student.id] !== undefined ? reasonInputs[student.id] : (rec.reason || '')}
                    onChange={e => setReasonInputs({ ...reasonInputs, [student.id]: e.target.value })}
                    onBlur={() => handleUpdateStatus(student.id, 'absent_excused')}
                    className="w-full px-3 py-2 text-xs border border-amber-300 rounded-xl bg-amber-50/50 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table View */}
      <div className="hidden lg:block bg-white rounded-3xl border border-[#E8DFD8] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-[#FAF6F2] text-stone-600 font-bold border-b border-stone-200">
                <th className="p-3.5">#</th>
                <th className="p-3.5">اسم الطالبة</th>
                <th className="p-3.5 text-center">
                  <span className="inline-flex items-center gap-1">
                    <span>{isSaqaaMode ? 'البطاقة اليومية وإنجاز ٥ عصراً' : 'التحضير المبكر'}</span>
                    <Zap className="w-3.5 h-3.5 text-[#9A5643]" />
                  </span>
                </th>
                <th className="p-3.5 text-center">
                  <span className="inline-flex items-center gap-1">
                    <span>نجمة الالتزام</span>
                    <Star className="w-3.5 h-3.5 text-[#9A5643]" />
                  </span>
                </th>
                <th className="p-3.5 text-center">{isSaqaaMode ? 'حالة البطاقة اليومية' : 'حالة الحضور'}</th>
                <th className="p-3.5">مصدر المزامنة التلقائية</th>
                <th className="p-3.5">سبب الغياب (إن وُجد)</th>
                <th className="p-3.5">الإحصائية التراكمية</th>
                <th className="p-3.5 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredStudents.map((student, idx) => {
                const rec = getRecord(student.id);
                const score = allStudentScores[student.id];
                const weeklyAbsences = getStudentWeeklyAbsences(student.id);
                const hasWeeklyStar = weeklyAbsences === 0;
                const hasActiveLog = rec.status !== 'unrecorded' || !!rec.earlyPrepCardSent || !!rec.achievementCardSent;
                const isRecordLocked = Boolean(rec.isLocked && rec.isArchived);
                const saqaaSummary = isSaqaaMode
                  ? getSaqaaStudentAbsenceSummary(student.id, attendanceRecords, settings?.saqaaWeeklySessions)
                  : null;
                const missedCardsCount = isSaqaaMode ? (saqaaSummary?.dailyUnexcusedCount ?? 0) : (score?.absentUnexcusedCount ?? 0);
                const showAlertBadge = isSaqaaMode ? missedCardsCount >= 2 : (score?.absentUnexcusedCount ?? 0) >= 3;
                const hasLegacyRestoredAbsences = attendanceRecords.some(
                  a => a.studentId === student.id && (a.reason || '').includes('تمت الاستعادة للحلقة')
                );
                const wasPreviouslyArchivedForAbsence =
                  Boolean(student.absenceWarningHistory) || hasLegacyRestoredAbsences;

                return (
                  <tr key={student.id} className="hover:bg-[#FCF9FA] transition">
                    <td className="p-3.5 font-semibold text-stone-400">{idx + 1}</td>

                    <td className="p-3.5">
                      <div className="font-bold text-stone-900 text-sm flex flex-wrap items-center gap-1.5">
                        <span className="privacy-student-name">{student.name}</span>
                        {isRecordLocked && (
                          <span className="px-2 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[10px] font-bold inline-flex items-center gap-1">
                            <Lock className="w-3 h-3 text-[#9A5643]" />
                            <span>مقفل (مؤرشف)</span>
                          </span>
                        )}
                        {isSaqaaMode && showAlertBadge ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 ${
                              missedCardsCount > 2
                                ? 'bg-rose-50 text-rose-700 border-rose-300'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            <span>
                              {missedCardsCount > 2
                                ? '🚨 مستحقة للاستبعاد'
                                : '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)'}
                            </span>
                          </span>
                        ) : (
                          <>
                            {wasPreviouslyArchivedForAbsence && (
                              <span
                                className="px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1"
                                title={student.absenceWarningReason || 'سبق أرشفتها لتجاوز الغياب'}
                              >
                                <AlertTriangle className="w-3 h-3 text-[#9A5643] shrink-0" />
                                <span>
                                  تنبيه: سبق أرشفتها لتجاوز الغياب
                                  {(score?.absentUnexcusedCount ?? 0) > 0 ? ` (${score?.absentUnexcusedCount} بدون عذر)` : ''}
                                </span>
                              </span>
                            )}
                            {showAlertBadge && !wasPreviouslyArchivedForAbsence && (
                              <span className="px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-[#9A5643]" />
                                <span>تجاوزت حد الغياب (منقطعة)</span>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-stone-400 font-mono">
                        <span className="privacy-phone">{student.code}</span>
                      </div>
                      {showAlertBadge && (
                        <div className="flex items-center justify-center gap-1.5 flex-nowrap mt-1.5 w-fit">
                          {isSaqaaMode ? (
                            <button
                              type="button"
                              onClick={() =>
                                setWarningModalTarget({
                                  studentId: student.id,
                                  studentName: student.name,
                                  circleName: activeCircle?.name || 'سقاء الغيم',
                                  phone: student.phone,
                                  badgeText:
                                    missedCardsCount > 2
                                      ? '🚨 مستحقة للاستبعاد'
                                      : '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)',
                                  severity: missedCardsCount > 2 ? 'dismissal' : 'warning',
                                  reasonText:
                                    missedCardsCount > 2
                                      ? `تجاوزت الحد المسموح للغياب بدون عذر في البطاقة اليومية (${missedCardsCount} غياب بدون عذر)`
                                      : 'وصول الغياب بدون عذر في البطاقة اليومية إلى يومين (إنذار قبل الاستبعاد)'
                                })
                              }
                              className="px-2.5 h-7 rounded-lg bg-[#FAF6F2] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E2D5CC] inline-flex items-center justify-center gap-1 text-[10px] font-bold transition cursor-pointer shadow-2xs active:scale-95 shrink-0 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span>رسالة تنبيه</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                triggerStudentTelegramAlert({
                                  studentName: student.name,
                                  circleName: activeCircle?.name || 'الحلقة القرآنية',
                                  absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                  telegramUsername: student.telegramUsername,
                                  showToast
                                })
                              }
                              title="تنبيه تيليجرام"
                              aria-label="تنبيه تيليجرام"
                              className="w-8 h-8 rounded-lg bg-[#FDF6F2] hover:bg-theme-primary text-theme-primary hover:text-white border border-[#E5C3B3] inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            >
                              <Send className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isSaqaaMode) {
                                setArchiveChoiceStudent({ id: student.id, name: student.name, missedCount: missedCardsCount });
                              } else {
                                archiveStudent(student.id, `تجاوزت حد الغياب (${score?.absentUnexcusedCount ?? 4} بدون عذر) — منقطعة`);
                              }
                            }}
                            title="نقل إلى قسم المؤرشفات"
                            aria-label="نقل إلى قسم المؤرشفات"
                            className="w-8 h-8 rounded-lg bg-theme-primary hover:bg-theme-primary-hover text-white inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                          >
                            <Archive className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Early Prep / Daily Card 2-Way Toggle */}
                    <td className="p-3.5 text-center">
                      {isSaqaaMode ? (
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleDailyAchievementCard(student.id)}
                            title="بطاقة الإنجاز اليومية"
                            aria-label="بطاقة الإنجاز اليومية"
                            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer touch-manipulation border ${
                              rec.achievementCardSent
                                ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-2xs'
                                : 'bg-[#FAF6F2] hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] hover:border-theme-primary'
                            }`}
                          >
                            <ClipboardCheck className="w-4 h-4 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleEarlyPrep(student.id)}
                            title="إنجاز مبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً)"
                            aria-label="إنجاز مبكر خلال ٥ أيام فقط (من ٥ فجراً إلى ٥ عصراً)"
                            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer touch-manipulation border ${
                              rec.earlyPrepCardSent
                                ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-2xs'
                                : 'bg-[#FAF6F2] hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] hover:border-theme-primary'
                            }`}
                          >
                            <Zap className="w-4 h-4 shrink-0" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleEarlyPrep(student.id)}
                          title="تحضير مبكر"
                          aria-label="تحضير مبكر"
                          className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer touch-manipulation border ${
                            rec.earlyPrepCardSent
                              ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary shadow-2xs'
                              : 'bg-[#FAF6F2] hover:bg-[#F3ECE5] text-theme-primary border-[#E2D5CC] hover:border-theme-primary'
                          }`}
                        >
                          <Zap className="w-4 h-4 shrink-0" />
                        </button>
                      )}
                    </td>

                    {/* Weekly Commitment Star Column */}
                    <td className="p-3.5 text-center">
                      <div className="flex flex-col items-center gap-1">
                        {hasWeeklyStar ? (
                          <span
                            className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 ${
                              isSelectedDateThursday
                                ? 'bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 text-white border border-amber-400 shadow-md ring-2 ring-amber-300/60'
                                : 'bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs'
                            }`}
                          >
                            <Star className="w-3.5 h-3.5 text-[#9A5643]" />
                            <span>متألقة الأسبوع</span>
                            {isSelectedDateThursday && <span className="text-[10px] bg-white/25 px-1.5 py-0.2 rounded-full">تتويج</span>}
                          </span>
                        ) : (
                          <span className="px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-stone-100 text-stone-400 border border-stone-200">
                            <span>غير مستحقة ({weeklyAbsences} غياب)</span>
                          </span>
                        )}
                        <span className="text-[10px] text-stone-400">
                          {hasWeeklyStar
                            ? '0 غياب (الأحد–الخميس)'
                            : 'تُمنح لمن لم تغب طوال الأسبوع'}
                        </span>
                      </div>
                    </td>

                    {/* Attendance Status Buttons */}
                    <td className="p-3.5 text-center">
                      {isSaqaaMode && isSelectedDateFriday ? (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>راحة أسبوعية (الجمعة)</span>
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 bg-[#FAF6F2] p-1 rounded-xl border border-[#EFE8E2]">
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(student.id, 'present')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 active:scale-95 cursor-pointer touch-manipulation ${
                              rec.status === 'present'
                                ? 'bg-[#2D5A43] text-white shadow-2xs'
                                : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isSaqaaMode ? 'بطاقة منجزة' : 'حاضرة'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(student.id, 'absent_unexcused')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 active:scale-95 cursor-pointer touch-manipulation ${
                              rec.status === 'absent_unexcused'
                                ? 'bg-[#9A5643] text-white shadow-2xs'
                                : 'text-stone-600 hover:text-[#9A5643]'
                            }`}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{isSaqaaMode ? 'فقد بطاقة' : 'بدون عذر'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(student.id, 'absent_excused')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 active:scale-95 cursor-pointer touch-manipulation ${
                              rec.status === 'absent_excused'
                                ? 'bg-amber-600 text-white shadow-2xs'
                                : 'text-stone-600 hover:text-amber-700'
                            }`}
                          >
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>بعذر</span>
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Sync Source & Time */}
                    <td className="p-3.5">
                      {rec.status === 'present' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/70 text-[11px] font-bold">
                            {rec.syncSource || 'سجل التسميع / الحضور'}
                          </span>
                          {rec.recordedAt && (
                            <div className="text-[10px] text-stone-400">
                              {formatHijriDateTime(rec.recordedAt)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-stone-300 text-[11px]">لم يُسجل حضور بعد</span>
                      )}
                    </td>

                    {/* Reason input for excused absence */}
                    <td className="p-3.5">
                      {rec.status === 'absent_excused' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            placeholder="اكتبي سبب العذر..."
                            value={reasonInputs[student.id] !== undefined ? reasonInputs[student.id] : (rec.reason || '')}
                            onChange={e => setReasonInputs({ ...reasonInputs, [student.id]: e.target.value })}
                            onBlur={() => handleUpdateStatus(student.id, 'absent_excused')}
                            className="px-2.5 py-1 text-xs border border-amber-300 rounded-lg w-full bg-amber-50/50"
                          />
                        </div>
                      ) : (
                        <span className="text-stone-300 text-[11px]">—</span>
                      )}
                    </td>

                    {/* Cumulative Monthly Stats */}
                    <td className="p-3.5">
                      <div className="font-semibold text-stone-800">
                        حضور: <span className="text-[#2D5A43] font-bold privacy-score-digit">{score?.attendanceRate ?? 100}%</span>
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {isSaqaaMode ? 'فقد بطاقة:' : 'غياب:'} <span className="privacy-score-digit font-bold text-[#9A5643]">{(score?.absentUnexcusedCount ?? 0) + (score?.absentExcusedCount ?? 0)}</span> ({missedCardsCount} دون عذر) | مبكر: <span className="privacy-score-digit font-bold text-emerald-700">{score?.earlyPrepCount ?? 0}</span>
                      </div>
                      <div className="text-[10px] text-[#7B3F30] font-bold mt-0.5 inline-flex items-center gap-1">
                        <span>نجوم الشهر:</span>
                        <Star className="w-3 h-3 text-[#9A5643]" />
                        <span className="privacy-score-digit">{score?.weeklyStarsCount ?? 4}</span>/4
                      </div>
                    </td>

                    {/* Actions: Reset/Delete Day Attendance or Quick Archive */}
                    <td className="p-3.5 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleClearStudentAttendance(student.id, student.name)}
                          disabled={!hasActiveLog || isRecordLocked}
                          className={`p-2 rounded-xl transition inline-flex items-center justify-center border ${
                            hasActiveLog && !isRecordLocked
                              ? 'text-[#9A5643] hover:text-white bg-[#FDF6F2] hover:bg-[#9A5643] border-[#E5C3B3] shadow-2xs cursor-pointer'
                              : 'text-stone-300 bg-stone-50 border-stone-100 cursor-not-allowed'
                          }`}
                          title={isRecordLocked ? 'سجل مؤرشف ومقفل' : 'حذف وإعادة ضبط حالة الحضور والتحضير المبكر لهذا اليوم'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSaqaaMode) {
                              setArchiveChoiceStudent({ id: student.id, name: student.name, missedCount: missedCardsCount });
                            } else {
                              archiveStudent(student.id, 'نقل يدوي إلى قسم المؤرشفات (منقطعة)');
                            }
                          }}
                          className="p-2 rounded-xl transition inline-flex items-center justify-center border text-[#7B3F30] hover:text-white bg-[#F6EFEA] hover:bg-[#7B3F30] border-[#DFCEBF] shadow-2xs cursor-pointer"
                          title="نقل إلى قسم المؤرشفات"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* ==========================================================================
          Weekly Honors Board Visual Studio Modal (محرر وتصميم لوحة الشرف التفاعلي)
         ========================================================================== */}
      {showHonorsBoardModal && (
        <ErrorBoundary fallbackTitle="حدث خطأ غير متوقع في عرض استوديو لوحة الشرف — اضغطي لإعادة التنشيط">
        <div
          className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-2 sm:p-5 overflow-y-auto animate-in fade-in"
          dir="rtl"
        >
          {/* Hidden File Inputs for Logo & Custom Background */}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadLogo}
            className="hidden"
          />
          <input
            ref={bgInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadBackground}
            className="hidden"
          />

          <div className="w-full max-w-2xl my-auto space-y-3">
            {/* Studio Floating Control Toolbar (شريط أدوات التصميم والتحكم البصري المدمج) */}
            <div className="bg-white/95 backdrop-blur-md p-3 rounded-2xl border border-[#E2D5CC] shadow-xl space-y-2.5">
              {/* Top Row: Clean Studio Title + Compact Export PNG & Close */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                <h3 className="text-xs sm:text-sm font-bold text-stone-900">
                  استوديو لوحة الشرف
                </h3>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownloadHonorsPng}
                    disabled={isExportingPng}
                    title="حفظ ومشاركة كصورة PNG"
                    aria-label="حفظ ومشاركة كصورة PNG"
                    className="h-9 px-3 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{isExportingPng ? 'جاري التصدير...' : 'حفظ PNG'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHonorsBoardModal(false)}
                    className="w-9 h-9 rounded-xl bg-[#FAF6F2] hover:bg-[#F2ECE6] text-theme-primary border border-[#E2D5CC] flex items-center justify-center transition cursor-pointer"
                    title="إغلاق"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Compact Icon-Only Bar + Font, Zoom, & Star Presets */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {/* a) Single "الألوان" (Colors) Popover Button */}
                <button
                  type="button"
                  onClick={() => {
                    setShowColorsPopover(prev => !prev);
                    setShowLayoutSliders(false);
                  }}
                  title="الألوان"
                  aria-label="الألوان"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showColorsPopover
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Palette className="w-4 h-4" />
                </button>

                {/* b) Compact Icon-Only Visibility & Layout Toggles */}
                {/* Alignment Grid Toggle */}
                <button
                  type="button"
                  onClick={() => setShowAlignmentGrid(prev => !prev)}
                  title="شبكة المحاذاة"
                  aria-label="شبكة المحاذاة"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showAlignmentGrid
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Grid3X3 className="w-4 h-4" />
                </button>

                {/* Toggle Top Rectangle */}
                <button
                  type="button"
                  onClick={() => setShowHeaderBox(prev => !prev)}
                  title="إخفاء/إظهار المستطيل العلوي"
                  aria-label="إخفاء/إظهار المستطيل العلوي"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showHeaderBox
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Square className="w-4 h-4" />
                </button>

                {/* Toggle Top Rectangle Border */}
                <button
                  type="button"
                  onClick={() => setShowHeaderBorder(prev => !prev)}
                  title="إخفاء/إظهار حدود المستطيل"
                  aria-label="إخفاء/إظهار حدود المستطيل"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showHeaderBorder
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <MinusSquare className="w-4 h-4" />
                </button>

                {/* Toggle Outer Frame */}
                <button
                  type="button"
                  onClick={() => setShowOuterBorder(prev => !prev)}
                  title="إخفاء/إظهار الإطار الخارجي"
                  aria-label="إخفاء/إظهار الإطار الخارجي"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showOuterBorder
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Frame className="w-4 h-4" />
                </button>

                {/* c) Compact Icon-Only Media, Elements & Adjustments */}
                {/* Upload Logo */}
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  title="شعار المقرأة"
                  aria-label="شعار المقرأة"
                  className="w-9 h-9 rounded-xl bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] hover:bg-[#F2ECE6] flex items-center justify-center transition cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                {/* Upload Custom Background */}
                <button
                  type="button"
                  onClick={() => bgInputRef.current?.click()}
                  title="خلفية مخصصة"
                  aria-label="خلفية مخصصة"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    boardCustomBgUrl
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                {boardCustomBgUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (bgObjectUrlRef.current) {
                        URL.revokeObjectURL(bgObjectUrlRef.current);
                        bgObjectUrlRef.current = null;
                      }
                      try {
                        localStorage.removeItem('ghaith_honors_custom_bg_v1');
                      } catch {
                        // ignore
                      }
                      setBoardCustomBgUrl('');
                    }}
                    className="w-9 h-9 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center transition cursor-pointer"
                    title="إلغاء الخلفية المخصصة"
                    aria-label="إلغاء الخلفية المخصصة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                {/* Add Student */}
                <button
                  type="button"
                  onClick={handleAddBoardStudent}
                  title="إضافة طالبة"
                  aria-label="إضافة طالبة"
                  className="w-9 h-9 rounded-xl bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] hover:bg-[#F2ECE6] flex items-center justify-center transition cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                </button>

                {/* Dimensions Sliders */}
                <button
                  type="button"
                  onClick={() => {
                    setShowLayoutSliders(prev => !prev);
                    setShowColorsPopover(false);
                  }}
                  title="أبعاد المستطيل والشعار"
                  aria-label="أبعاد المستطيل والشعار"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showLayoutSliders
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                {/* Reset Positions */}
                <button
                  type="button"
                  onClick={() => {
                    resetStudioStudentsFromAuto();
                    resetAllElementTransforms();
                  }}
                  title="إعادة ضبط المواضع"
                  aria-label="إعادة ضبط المواضع"
                  className="w-9 h-9 rounded-xl bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] hover:bg-[#F2ECE6] flex items-center justify-center transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* d) Compact Font Selector, -A/100%/+A Zoom, and ★ 1 2 3 4 Star Selector */}
                <div className="h-9 inline-flex items-center gap-1 bg-[#FAF6F2] px-2.5 rounded-xl border border-[#E2D5CC]">
                  <Type className="w-3.5 h-3.5 text-theme-primary" />
                  <select
                    value={boardFontFamily}
                    onChange={e => setBoardFontFamily(e.target.value as any)}
                    className="bg-transparent text-xs font-bold text-stone-800 focus:outline-hidden cursor-pointer"
                    title="نوع الخط"
                    aria-label="نوع الخط"
                  >
                    <option value="Thmanyah Sans">ثمانية</option>
                    <option value="Cairo">القاهرة</option>
                    <option value="Tajawal">تجوال</option>
                    <option value="Amiri">أميري</option>
                    <option value="Readex Pro">Readex</option>
                  </select>
                </div>

                {/* -A / 100% / +A */}
                <div className="h-9 inline-flex items-center bg-[#FAF6F2] rounded-xl border border-[#E2D5CC] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setBoardFontScale(prev => Math.min(1.35, Number((prev + 0.06).toFixed(2))))}
                    className="px-2 h-full hover:bg-[#F2ECE6] font-bold text-theme-primary cursor-pointer"
                    title="تكبير النص"
                    aria-label="تكبير النص"
                  >
                    +A
                  </button>
                  <span className="text-[10px] font-mono text-stone-600 px-1.5 border-x border-[#E2D5CC]">
                    {Math.round(boardFontScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setBoardFontScale(prev => Math.max(0.8, Number((prev - 0.06).toFixed(2))))}
                    className="px-2 h-full hover:bg-[#F2ECE6] font-bold text-theme-primary cursor-pointer"
                    title="تصغير النص"
                    aria-label="تصغير النص"
                  >
                    -A
                  </button>
                </div>

                {/* Compact Star-Count Selector (★ 1 2 3 4) */}
                <div
                  className="h-9 inline-flex items-center gap-1 bg-[#FAF6F2] px-2 rounded-xl border border-[#E2D5CC]"
                  title="عدد النجوم"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  {[1, 2, 3, 4].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleSetAllStudentsStars(n)}
                      className="w-6 h-6 rounded-lg bg-white hover:bg-theme-primary hover:text-white text-theme-primary border border-[#E2D5CC] text-[11px] font-bold transition cursor-pointer flex items-center justify-center"
                      title={`${n} نجوم`}
                      aria-label={`${n} نجوم`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unified "الألوان" (Colors) Floating Popover Card containing all 8 color pickers with ultra-short 1–2 word labels */}
              {showColorsPopover && (
                <div className="pt-2.5 border-t border-stone-100 bg-[#FCFAF8] p-3 rounded-xl space-y-2.5 animate-in fade-in text-[11px]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* 1. الخلفية */}
                    <div className="flex flex-col gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-stone-800">الخلفية</span>
                        <div className="flex items-center gap-1">
                          {BG_COLOR_PRESETS.map(p => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setBoardBgColor(p.color)}
                              style={{ backgroundColor: p.color }}
                              title={p.label}
                              aria-label={p.label}
                              className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                                boardBgColor.toLowerCase() === p.color.toLowerCase()
                                  ? 'ring-2 ring-offset-1 ring-theme-primary border-white scale-110'
                                  : 'border-stone-300 hover:scale-105'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={boardBgColor}
                            onChange={e => setBoardBgColor(e.target.value)}
                            title="الخلفية"
                            aria-label="الخلفية"
                            className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                          />
                        </div>
                      </div>
                      {/* Compact Overlay Tint Row inside الخلفية */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100 text-[10px]">
                        <span className="text-stone-500 font-bold">تظليل: {boardBgTintOpacity}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={boardBgTintOpacity}
                          onChange={e => setBoardBgTintOpacity(Number(e.target.value))}
                          className="w-24 accent-theme-primary cursor-pointer"
                        />
                        <input
                          type="color"
                          value={boardBgTintColor}
                          onChange={e => setBoardBgTintColor(e.target.value)}
                          title="لون التظليل"
                          aria-label="لون التظليل"
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 2. المستطيل */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">المستطيل</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#B8860B', label: 'ذهبي' },
                          { color: '#7A283B', label: 'عنابي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setBoardHeaderBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              boardHeaderBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-white scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardHeaderBgColor}
                          onChange={e => setBoardHeaderBgColor(e.target.value)}
                          title="المستطيل"
                          aria-label="المستطيل"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 3. حدود المستطيل */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">حدود المستطيل</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setBoardHeaderBorderColor(swatch.color);
                              setShowHeaderBorder(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              showHeaderBorder && boardHeaderBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardHeaderBorderColor}
                          onChange={e => {
                            setBoardHeaderBorderColor(e.target.value);
                            setShowHeaderBorder(true);
                          }}
                          title="حدود المستطيل"
                          aria-label="حدود المستطيل"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 4. بطاقة الطالبة */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">بطاقة الطالبة</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#FAF6F2', label: 'كريمي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#FDF7E7', label: 'بيج ذهبي' },
                          { color: '#EFF6F1', label: 'زيتي فاتح' },
                          { color: '#FDF2F5', label: 'وردي فاتح' },
                          { color: '#F5EBE6', label: 'بني فاتح' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setBoardStudentCardBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              boardStudentCardBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardStudentCardBgColor.startsWith('#') ? boardStudentCardBgColor : '#FFFFFF'}
                          onChange={e => setBoardStudentCardBgColor(e.target.value)}
                          title="بطاقة الطالبة"
                          aria-label="بطاقة الطالبة"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 5. إطار الطالبة */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار الطالبة</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#D47A8F', label: 'وردي' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#1E293B', label: 'كحلي' },
                          { color: '#FFFFFF', label: 'أبيض' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setBoardStudentCardBorderColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              boardStudentCardBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardStudentCardBorderColor}
                          onChange={e => setBoardStudentCardBorderColor(e.target.value)}
                          title="إطار الطالبة"
                          aria-label="إطار الطالبة"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 6. شريط الحلقة */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">شريط الحلقة</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#FAF6F2', label: 'كريمي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#FDF7E7', label: 'ذهبي فاتح' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setBoardTrackPillBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              boardTrackPillBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardTrackPillBgColor.startsWith('#') ? boardTrackPillBgColor : '#FFFFFF'}
                          onChange={e => setBoardTrackPillBgColor(e.target.value)}
                          title="شريط الحلقة"
                          aria-label="شريط الحلقة"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 7. إطار شريط الحلقة */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار شريط الحلقة</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#D47A8F', label: 'وردي' },
                          { color: '#1E293B', label: 'كحلي' },
                          { color: '#FFFFFF', label: 'أبيض' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setBoardTrackPillBorderColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer flex items-center justify-center ${
                              boardTrackPillBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setBoardTrackPillBorderColor('transparent')}
                          title="بدون إطار"
                          aria-label="بدون إطار"
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            boardTrackPillBorderColor === 'transparent'
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          بدون إطار
                        </button>
                        <input
                          type="color"
                          value={boardTrackPillBorderColor.startsWith('#') ? boardTrackPillBorderColor : '#C9A24D'}
                          onChange={e => setBoardTrackPillBorderColor(e.target.value)}
                          title="إطار شريط الحلقة"
                          aria-label="إطار شريط الحلقة"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* الإطار الخارجي */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">الإطار الخارجي</span>
                      <div className="flex items-center gap-1">
                        {['#C9A24D', '#9A5643', '#2D5A43', '#1E293B', '#FFFFFF'].map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setBoardAccentColor(c)}
                            style={{ backgroundColor: c }}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              boardAccentColor.toLowerCase() === c.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                            title={c}
                          />
                        ))}
                        <input
                          type="color"
                          value={boardAccentColor}
                          onChange={e => setBoardAccentColor(e.target.value)}
                          title="الإطار الخارجي"
                          aria-label="الإطار الخارجي"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 8. النصوص (Presets + Individual Pickers with short labels) */}
                  <div className="bg-white p-2.5 rounded-xl border border-stone-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-stone-100">
                      <span className="font-bold text-stone-800">النصوص</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {TEXT_COLOR_SWATCHES.map(preset => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setHeaderTextColor(showHeaderBox ? preset.headerText : preset.color);
                              setSubheadDateTextColor(preset.color);
                              setStudentNameTextColor(preset.color);
                              setClosingDuaTextColor(preset.color);
                              setSignatureTextColor(preset.color);
                            }}
                            style={{ backgroundColor: preset.color }}
                            className="px-2 py-0.5 rounded-md text-white text-[10px] font-bold shadow-2xs hover:opacity-90 transition cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[10px]">
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">العنوان</span>
                        <input
                          type="color"
                          value={headerTextColor}
                          onChange={e => setHeaderTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الحلقة</span>
                        <input
                          type="color"
                          value={subheadDateTextColor}
                          onChange={e => setSubheadDateTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الطالبات</span>
                        <input
                          type="color"
                          value={studentNameTextColor}
                          onChange={e => setStudentNameTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الدعاء</span>
                        <input
                          type="color"
                          value={closingDuaTextColor}
                          onChange={e => setClosingDuaTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">التوقيع</span>
                        <input
                          type="color"
                          value={signatureTextColor}
                          onChange={e => setSignatureTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Optional Sliders for Header Box Dimensions, Logo Size, & Canvas Height */}
              {showLayoutSliders && (
                <div className="pt-2 border-t border-stone-100 bg-[#FCFAF8] p-2.5 rounded-xl grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                  <label className="flex flex-col gap-1 font-bold text-stone-700 bg-white p-2 rounded-lg border border-stone-200/70">
                    <div className="flex justify-between">
                      <span>عرض المستطيل</span>
                      <span className="text-amber-800 font-mono">{headerWidthPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={45}
                      max={100}
                      value={headerWidthPercent}
                      onChange={e => setHeaderWidthPercent(Number(e.target.value))}
                      disabled={!showHeaderBox}
                      className="accent-theme-primary cursor-pointer disabled:opacity-40"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-bold text-stone-700 bg-white p-2 rounded-lg border border-stone-200/70">
                    <div className="flex justify-between">
                      <span>ارتفاع المستطيل</span>
                      <span className="text-amber-800 font-mono">{headerPaddingY}px</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={30}
                      value={headerPaddingY}
                      onChange={e => setHeaderPaddingY(Number(e.target.value))}
                      disabled={!showHeaderBox}
                      className="accent-theme-primary cursor-pointer disabled:opacity-40"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-bold text-stone-700 bg-white p-2 rounded-lg border border-stone-200/70">
                    <div className="flex justify-between">
                      <span>حجم الشعار</span>
                      <span className="text-amber-800 font-mono">{boardLogoSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={140}
                      value={boardLogoSize}
                      onChange={e => setBoardLogoSize(Number(e.target.value))}
                      className="accent-theme-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-bold text-stone-700 bg-white p-2 rounded-lg border border-stone-200/70">
                    <div className="flex justify-between">
                      <span>طول اللوحة</span>
                      <span className="text-emerald-800 font-mono" dir="ltr">+{canvasExtraHeight}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={220}
                      value={canvasExtraHeight}
                      onChange={e => setCanvasExtraHeight(Number(e.target.value))}
                      className="accent-theme-primary cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* ====================================================================
                The Freehand Drag-and-Drop Celebratory Honors Board Canvas
                - Every element is position: absolute and freely draggable (mouse/touch)
                - Direct scaling handles (+ / - and corner resize handle ⤡) on hover/select
                - Signatures on Right & Left with internal centered flex alignment
                - Solid Background Color + Custom Image + Tint Overlay
               ==================================================================== */}
            <div
              ref={honorsBoardRef}
              onClick={e => {
                if (e.target === e.currentTarget) {
                  setSelectedCanvasElement(null);
                }
              }}
              style={{
                fontFamily: `"${boardFontFamily}", sans-serif`,
                height: `${computedCanvasHeight}px`,
                borderColor: showOuterBorder ? boardAccentColor : 'transparent',
                borderWidth: showOuterBorder ? '4px' : '0px',
                borderStyle: showOuterBorder ? 'solid' : 'none',
                color: studentNameTextColor,
                backgroundColor: boardBgColor
              }}
              className="relative overflow-hidden rounded-[32px] shadow-2xl text-center select-none"
              dir="rtl"
            >
              {/* Custom Uploaded Background Image Layer (Actual <img> for 100% reliable PNG export) */}
              {boardCustomBgUrl && (
                <img
                  src={boardCustomBgUrl}
                  alt=""
                  draggable={false}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    zIndex: 0,
                    pointerEvents: 'none'
                  }}
                />
              )}

              {/* Adjustable Background Tint / Overlay Layer */}
              {boardBgTintOpacity > 0 && (
                <div
                  style={{
                    backgroundColor: boardBgTintColor,
                    opacity: boardBgTintOpacity / 100,
                    zIndex: 1
                  }}
                  className="pointer-events-none absolute inset-0"
                />
              )}

              {/* Optional Inner Decorative Frame */}
              {showOuterBorder && (
                <div
                  style={{
                    borderColor: `${boardAccentColor}80`,
                    borderWidth: '1.5px',
                    borderStyle: 'solid',
                    zIndex: 2
                  }}
                  className="pointer-events-none absolute inset-3 sm:inset-4 rounded-[24px]"
                />
              )}

              {/* Non-Interactive Alignment Grid Overlay (شبكة المحاذاة — Excluded from PNG export) */}
              {showAlignmentGrid && !isExportingPng && (
                <div
                  data-export-ignore="true"
                  data-html2canvas-ignore="true"
                  className="pointer-events-none absolute inset-0 z-25 overflow-hidden"
                >
                  {/* Symmetrical Quarter / Zone Guide Lines (25% & 75%) */}
                  <div className="absolute inset-y-0 left-1/4 border-l border-dashed border-[#9A5643]/30" />
                  <div className="absolute inset-y-0 left-3/4 border-l border-dashed border-[#9A5643]/30" />
                  <div className="absolute inset-x-0 top-1/4 border-t border-dashed border-[#9A5643]/30" />
                  <div className="absolute inset-x-0 top-3/4 border-t border-dashed border-[#9A5643]/30" />

                  {/* Prominent Dashed Center Axes (50% Vertical & 50% Horizontal) */}
                  <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-[#9A5643]/65" />
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-[#9A5643]/65" />
                </div>
              )}

              {/* 1. DRAGGABLE LOGO (الشعار) */}
              {boardLogoUrl && (
                <div
                  onMouseDown={e => handleStartDragElement('logo', e)}
                  onTouchStart={e => handleStartDragElement('logo', e)}
                  style={{
                    position: 'absolute',
                    top: `${baseLogoTop + elementTransforms.logo.y}px`,
                    left: `calc(50% + ${elementTransforms.logo.x}px)`,
                    transform: `translateX(-50%) scale(${elementTransforms.logo.scale})`,
                    cursor: draggingElement === 'logo' ? 'grabbing' : 'grab',
                    zIndex: selectedCanvasElement === 'logo' ? 30 : 15
                  }}
                  className={`group p-1 rounded-2xl transition-shadow ${
                    selectedCanvasElement === 'logo'
                      ? 'ring-2 ring-amber-500/80 bg-amber-50/20'
                      : 'hover:ring-1 hover:ring-amber-400/60'
                  }`}
                >
                  {/* Floating Scale & Remove Controls (Excluded from PNG export) */}
                  <div
                    data-export-ignore="true"
                    data-no-drag="true"
                    className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-stone-900/90 text-white px-2 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                  >
                    <span>✋ اسحبي</span>
                    <button
                      type="button"
                      onClick={() => updateElementScale('logo', 0.08)}
                      className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                      title="تكبير الشعار"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => updateElementScale('logo', -0.08)}
                      className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                      title="تصغير الشعار"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (logoObjectUrlRef.current) {
                          URL.revokeObjectURL(logoObjectUrlRef.current);
                          logoObjectUrlRef.current = null;
                        }
                        try {
                          localStorage.removeItem('ghaith_honors_custom_logo_v1');
                        } catch {
                          // ignore
                        }
                        setBoardLogoUrl('');
                      }}
                      className="px-1 text-rose-300 hover:text-rose-200 font-bold cursor-pointer"
                      title="حذف الشعار"
                    >
                      ✕
                    </button>
                  </div>

                  <img
                    src={boardLogoUrl}
                    alt="شعار المقرأة"
                    crossOrigin="anonymous"
                    draggable={false}
                    style={{
                      width: `${boardLogoSize}px`,
                      height: `${boardLogoSize}px`
                    }}
                    className="object-contain drop-shadow-xs pointer-events-none"
                  />

                  {/* Corner Resize Handle */}
                  <div
                    data-export-ignore="true"
                    data-no-drag="true"
                    onMouseDown={e => handleStartResizeElement('logo', e)}
                    onTouchStart={e => handleStartResizeElement('logo', e)}
                    className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                    title="اسحبي لتغيير الحجم"
                  >
                    ⤡
                  </div>
                </div>
              )}

              {/* 2. DRAGGABLE TOP BANNER / RECTANGLE (المستطيل العلوي) */}
              <div
                onMouseDown={e => handleStartDragElement('banner', e)}
                onTouchStart={e => handleStartDragElement('banner', e)}
                style={{
                  position: 'absolute',
                  top: `${baseBannerTop + elementTransforms.banner.y}px`,
                  left: `calc(50% + ${elementTransforms.banner.x}px)`,
                  width: `${headerWidthPercent}%`,
                  transform: `translateX(-50%) scale(${elementTransforms.banner.scale})`,
                  cursor: draggingElement === 'banner' ? 'grabbing' : 'grab',
                  zIndex: selectedCanvasElement === 'banner' ? 30 : 14
                }}
                className={`group rounded-2xl transition-shadow ${
                  selectedCanvasElement === 'banner'
                    ? 'ring-2 ring-amber-500/80'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                {/* Floating Scale Toolbar */}
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-stone-900/90 text-white px-2.5 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي المستطيل</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('banner', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                    title="تكبير المستطيل"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('banner', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                    title="تصغير المستطيل"
                  >
                    A-
                  </button>
                </div>

                <div
                  style={
                    !boardAcademyTitle.trim() && !boardMainTitle.trim()
                      ? { display: 'none' }
                      : showHeaderBox
                        ? {
                            paddingTop: `${headerPaddingY}px`,
                            paddingBottom: `${headerPaddingY}px`,
                            paddingLeft: '20px',
                            paddingRight: '20px',
                            backgroundColor: boardHeaderBgColor,
                            borderColor: showHeaderBorder ? boardHeaderBorderColor : 'transparent',
                            borderWidth: showHeaderBorder ? '2px' : '0px',
                            borderStyle: showHeaderBorder ? 'solid' : 'none'
                          }
                        : {
                            paddingTop: '4px',
                            paddingBottom: '4px'
                          }
                  }
                  className={`w-full flex flex-col items-center justify-center transition-all ${
                    showHeaderBox ? 'rounded-2xl shadow-md' : 'bg-transparent'
                  }`}
                >
                  <div
                    contentEditable
                    suppressContentEditableWarning
                    onInput={e => {
                      if (!(e.currentTarget.textContent || '').trim()) {
                        setBoardAcademyTitle('');
                      }
                    }}
                    onBlur={e => setBoardAcademyTitle((e.currentTarget.textContent || '').trim())}
                    style={{
                      display: !boardAcademyTitle.trim() ? 'none' : 'block',
                      fontSize: `${Math.round(12 * boardFontScale)}px`,
                      color: showHeaderBox
                        ? headerTextColor
                        : headerTextColor === '#FFFFFF'
                          ? boardHeaderBgColor
                          : headerTextColor
                    }}
                    className={`font-bold tracking-wide opacity-95 outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text text-center ${
                      boardMainTitle.trim() ? 'mb-0.5' : ''
                    }`}
                  >
                    {boardAcademyTitle}
                  </div>

                  <h2
                    contentEditable
                    suppressContentEditableWarning
                    onInput={e => {
                      if (!(e.currentTarget.textContent || '').trim()) {
                        setBoardMainTitle('');
                      }
                    }}
                    onBlur={e => setBoardMainTitle((e.currentTarget.textContent || '').trim())}
                    style={{
                      display: !boardMainTitle.trim() ? 'none' : 'block',
                      fontSize: `${Math.round(23 * boardFontScale)}px`,
                      color: showHeaderBox
                        ? headerTextColor
                        : headerTextColor === '#FFFFFF'
                          ? studentNameTextColor
                          : headerTextColor
                    }}
                    className="font-bold outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text text-center leading-snug"
                  >
                    {boardMainTitle}
                  </h2>
                </div>

                {/* Corner Resize Handle */}
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('banner', e)}
                  onTouchStart={e => handleStartResizeElement('banner', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتكبير أو تصغير المستطيل"
                >
                  ⤡
                </div>
              </div>

              {/* 3. DRAGGABLE SUBTITLE BADGE & DESCRIPTION (اسم المسار والحلقة والتاريخ والوصف) */}
              <div
                onMouseDown={e => handleStartDragElement('badge', e)}
                onTouchStart={e => handleStartDragElement('badge', e)}
                style={{
                  position: 'absolute',
                  top: `${baseBadgeTop + elementTransforms.badge.y}px`,
                  left: `calc(50% + ${elementTransforms.badge.x}px)`,
                  width: '96%',
                  transform: `translateX(-50%) scale(${elementTransforms.badge.scale})`,
                  cursor: draggingElement === 'badge' ? 'grabbing' : 'grab',
                  zIndex: selectedCanvasElement === 'badge' ? 30 : 13
                }}
                className={`group p-1.5 rounded-2xl flex flex-col items-center gap-3 transition-shadow ${
                  selectedCanvasElement === 'badge'
                    ? 'ring-2 ring-amber-500/80 bg-amber-50/15'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                {/* Floating Scale Toolbar */}
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-stone-900/90 text-white px-2.5 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي المسار والوصف</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('badge', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('badge', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A-
                  </button>
                </div>

                <div
                  style={{
                    display:
                      !boardTrackCircleBadge.trim() && !boardWeekDateLabel.trim()
                        ? 'none'
                        : 'flex'
                  }}
                  className="flex justify-center w-full"
                >
                  <div
                    style={{
                      fontSize: `${Math.round(12 * boardFontScale)}px`,
                      backgroundColor: boardTrackPillBgColor,
                      borderColor: boardTrackPillBorderColor === 'transparent' ? 'transparent' : boardTrackPillBorderColor,
                      borderWidth: boardTrackPillBorderColor === 'transparent' ? '0px' : '2px',
                      borderStyle: boardTrackPillBorderColor === 'transparent' ? 'none' : 'solid',
                      color: subheadDateTextColor,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingLeft: '22px',
                      paddingRight: '22px',
                      paddingTop: '6px',
                      paddingBottom: '6px',
                      lineHeight: 1.4
                    }}
                    className="inline-flex flex-nowrap items-center justify-center gap-2 rounded-full font-bold shadow-2xs whitespace-nowrap"
                  >
                    <span
                      contentEditable
                      suppressContentEditableWarning
                      onInput={e => {
                        if (!(e.currentTarget.textContent || '').trim()) {
                          setBoardTrackCircleBadge('');
                        }
                      }}
                      onBlur={e => setBoardTrackCircleBadge((e.currentTarget.textContent || '').trim())}
                      style={{
                        display: !boardTrackCircleBadge.trim() ? 'none' : 'inline',
                        whiteSpace: 'nowrap'
                      }}
                      className="outline-hidden hover:bg-amber-50/50 rounded-md px-1 cursor-text whitespace-nowrap"
                    >
                      {boardTrackCircleBadge}
                    </span>
                    <span
                      style={{
                        display:
                          !boardTrackCircleBadge.trim() || !boardWeekDateLabel.trim()
                            ? 'none'
                            : 'inline',
                        color: boardAccentColor,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      •
                    </span>
                    <span
                      contentEditable
                      suppressContentEditableWarning
                      onInput={e => {
                        if (!(e.currentTarget.textContent || '').trim()) {
                          setBoardWeekDateLabel('');
                        }
                      }}
                      onBlur={e => setBoardWeekDateLabel((e.currentTarget.textContent || '').trim())}
                      style={{
                        display: !boardWeekDateLabel.trim() ? 'none' : 'inline',
                        whiteSpace: 'nowrap'
                      }}
                      className="outline-hidden hover:bg-amber-50/50 rounded-md px-1 cursor-text whitespace-nowrap"
                    >
                      {boardWeekDateLabel}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    display:
                      !boardSubtitle.trim() && !boardDescription.trim()
                        ? 'none'
                        : 'flex'
                  }}
                  className="flex flex-col items-center justify-center gap-1 mt-0.5"
                >
                  <p
                    contentEditable
                    suppressContentEditableWarning
                    onInput={e => {
                      if (!(e.currentTarget.textContent || '').trim()) {
                        setBoardSubtitle('');
                      }
                    }}
                    onBlur={e => setBoardSubtitle((e.currentTarget.textContent || '').trim())}
                    style={{
                      display: !boardSubtitle.trim() ? 'none' : 'inline-block',
                      fontSize: `${Math.round(15 * boardFontScale)}px`,
                      color: subheadDateTextColor,
                      lineHeight: 1.5
                    }}
                    className="font-bold outline-hidden hover:bg-amber-100/50 rounded-lg px-2 py-0.5 cursor-text text-center"
                  >
                    {boardSubtitle}
                  </p>
                  <div style={{ display: !boardDescription.trim() ? 'none' : 'block' }}>
                    <p
                      contentEditable
                      suppressContentEditableWarning
                      onInput={e => {
                        if (!(e.currentTarget.textContent || '').trim()) {
                          setBoardDescription('');
                        }
                      }}
                      onBlur={e => setBoardDescription((e.currentTarget.textContent || '').trim())}
                      style={{
                        display: !boardDescription.trim() ? 'none' : 'inline-block',
                        fontSize: `${Math.round(11.5 * boardFontScale)}px`,
                        color: subheadDateTextColor,
                        lineHeight: 1.45
                      }}
                      className="font-bold opacity-90 outline-hidden hover:bg-amber-100/50 rounded-lg px-2 py-0.5 cursor-text text-center"
                    >
                      {boardDescription}
                    </p>
                  </div>
                </div>

                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('badge', e)}
                  onTouchStart={e => handleStartResizeElement('badge', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتغيير الحجم"
                >
                  ⤡
                </div>
              </div>

              {/* 4. DRAGGABLE STUDENT CARDS GRID (شبكة بطاقات أسماء الطالبات) */}
              <div
                onMouseDown={e => handleStartDragElement('students', e)}
                onTouchStart={e => handleStartDragElement('students', e)}
                style={{
                  position: 'absolute',
                  top: `${baseStudentsTop + elementTransforms.students.y}px`,
                  left: `calc(50% + ${elementTransforms.students.x}px)`,
                  width: '92%',
                  transform: `translateX(-50%) scale(${elementTransforms.students.scale})`,
                  cursor: draggingElement === 'students' ? 'grabbing' : 'grab',
                  zIndex: selectedCanvasElement === 'students' ? 30 : 12
                }}
                className={`group p-1.5 rounded-2xl transition-shadow ${
                  selectedCanvasElement === 'students'
                    ? 'ring-2 ring-amber-500/80 bg-amber-50/15'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                {/* Floating Scale Toolbar */}
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-stone-900/90 text-white px-2.5 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي شبكة الطالبات</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('students', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('students', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A-
                  </button>
                </div>

                {boardStudentItems.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    {boardStudentItems.map(st => (
                      <div
                        key={st.id}
                        style={{
                          backgroundColor: boardStudentCardBgColor,
                          borderColor: boardStudentCardBorderColor
                        }}
                        className="group/card relative w-fit inline-flex flex-col items-center justify-center py-1.5 px-4 rounded-xl border shadow-2xs transition hover:shadow-md"
                      >
                        <button
                          type="button"
                          data-export-ignore="true"
                          data-no-drag="true"
                          onClick={() => handleRemoveBoardStudent(st.id)}
                          className="opacity-0 group-hover/card:opacity-100 absolute -top-2 -left-2 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[9px] shadow-xs transition cursor-pointer"
                          title="حذف الطالبة من اللوحة"
                        >
                          <Minus className="w-2.5 h-2.5" />
                        </button>

                        <div
                          contentEditable
                          suppressContentEditableWarning
                          onBlur={e => handleUpdateBoardStudentName(st.id, e.currentTarget.textContent || st.name)}
                          style={{
                            fontSize: `${Math.round(14 * boardFontScale)}px`,
                            color: studentNameTextColor
                          }}
                          className="font-bold text-center leading-snug outline-hidden hover:bg-amber-50/80 rounded-md px-1 cursor-text whitespace-nowrap privacy-student-name"
                        >
                          {st.name}
                        </div>

                        <div
                          data-no-drag="true"
                          className="mt-0.5 flex items-center justify-center gap-0.5 leading-none"
                        >
                          <button
                            type="button"
                            data-export-ignore="true"
                            onClick={() => handleSetStudentStars(st.id, st.stars - 1)}
                            disabled={st.stars <= 1}
                            className="opacity-0 group-hover/card:opacity-100 w-3.5 h-3.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 text-[9px] font-bold flex items-center justify-center transition cursor-pointer disabled:opacity-20"
                            title="إنقاص نجمة"
                          >
                            -
                          </button>

                          <div
                            onClick={() => handleSetStudentStars(st.id, st.stars >= 4 ? 1 : st.stars + 1)}
                            className="inline-flex items-center justify-center gap-0.5 cursor-pointer select-none"
                            title="انقري لتغيير عدد النجوم التراكمية (1 إلى 4 نجوم)"
                          >
                            {Array.from({ length: st.stars }).map((_, sIdx) => (
                              <span
                                key={sIdx}
                                style={{ fontSize: `${Math.round(12 * boardFontScale)}px` }}
                                className="leading-none"
                              >
                                🌟
                              </span>
                            ))}
                          </div>

                          <button
                            type="button"
                            data-export-ignore="true"
                            onClick={() => handleSetStudentStars(st.id, st.stars + 1)}
                            disabled={st.stars >= 6}
                            className="opacity-0 group-hover/card:opacity-100 w-3.5 h-3.5 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 text-[9px] font-bold flex items-center justify-center transition cursor-pointer disabled:opacity-20"
                            title="إضافة نجمة"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-5 px-4 rounded-2xl bg-white/80 border border-stone-200 text-stone-500 text-xs font-bold">
                    لا توجد طالبات مدرجات حالياً — يمكنك النقر على «➕ إضافة طالبة» لإضافة الأسماء يدوياً.
                  </div>
                )}

                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('students', e)}
                  onTouchStart={e => handleStartResizeElement('students', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتكبير أو تصغير البطاقات"
                >
                  ⤡
                </div>
              </div>

              {/* 5. DRAGGABLE MAIN DUA / QUOTE (عبارة الدعاء والتهنئة) */}
              <div
                onMouseDown={e => handleStartDragElement('dua', e)}
                onTouchStart={e => handleStartDragElement('dua', e)}
                style={{
                  display: !boardClosingDua.trim() ? 'none' : 'block',
                  position: 'absolute',
                  top: `${baseDuaTop + elementTransforms.dua.y}px`,
                  left: `calc(50% + ${elementTransforms.dua.x}px)`,
                  width: '88%',
                  transform: `translateX(-50%) scale(${elementTransforms.dua.scale})`,
                  cursor: draggingElement === 'dua' ? 'grabbing' : 'grab',
                  zIndex: selectedCanvasElement === 'dua' ? 30 : 14
                }}
                className={`group p-1 rounded-xl transition-shadow ${
                  selectedCanvasElement === 'dua'
                    ? 'ring-2 ring-amber-500/80 bg-amber-50/15'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-stone-900/90 text-white px-2.5 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي الدعاء</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('dua', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('dua', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    A-
                  </button>
                </div>

                <p
                  contentEditable
                  suppressContentEditableWarning
                  onInput={e => {
                    if (!(e.currentTarget.textContent || '').trim()) {
                      setBoardClosingDua('');
                    }
                  }}
                  onBlur={e => setBoardClosingDua((e.currentTarget.textContent || '').trim())}
                  style={{
                    display: !boardClosingDua.trim() ? 'none' : 'inline-block',
                    fontSize: `${Math.round(13.5 * boardFontScale)}px`,
                    color: closingDuaTextColor
                  }}
                  className="font-bold outline-hidden hover:bg-amber-50/80 rounded-lg px-2 py-0.5 cursor-text"
                >
                  {boardClosingDua}
                </p>

                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('dua', e)}
                  onTouchStart={e => handleStartResizeElement('dua', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتغيير الحجم"
                >
                  ⤡
                </div>
              </div>

              {/* 6. DRAGGABLE TEACHER SIGNATURE BLOCK (Right Side, Internal Centered Alignment) */}
              <div
                onMouseDown={e => handleStartDragElement('teacherSig', e)}
                onTouchStart={e => handleStartDragElement('teacherSig', e)}
                style={{
                  display:
                    !boardTeacherLabel.trim() && !boardTeacherName.trim()
                      ? 'none'
                      : 'flex',
                  position: 'absolute',
                  top: `${baseSigTop + elementTransforms.teacherSig.y}px`,
                  left: `calc(76% + ${elementTransforms.teacherSig.x}px)`,
                  transform: `translateX(-50%) scale(${elementTransforms.teacherSig.scale})`,
                  cursor: draggingElement === 'teacherSig' ? 'grabbing' : 'grab',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  zIndex: selectedCanvasElement === 'teacherSig' ? 30 : 15
                }}
                className={`group px-3 py-1.5 rounded-xl space-y-0.5 transition-shadow ${
                  selectedCanvasElement === 'teacherSig'
                    ? 'ring-2 ring-amber-500/80 bg-amber-50/20'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-stone-900/90 text-white px-2 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي توقيع المعلمة</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('teacherSig', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('teacherSig', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    -
                  </button>
                </div>

                <div
                  contentEditable
                  suppressContentEditableWarning
                  onInput={e => {
                    if (!(e.currentTarget.textContent || '').trim()) {
                      setBoardTeacherLabel('');
                    }
                  }}
                  onBlur={e => setBoardTeacherLabel((e.currentTarget.textContent || '').trim())}
                  style={{
                    display: !boardTeacherLabel.trim() ? 'none' : 'block',
                    fontSize: `${Math.round(11.5 * boardFontScale)}px`,
                    color: signatureTextColor
                  }}
                  className="font-bold opacity-85 text-center outline-hidden hover:bg-amber-50/70 rounded-md px-1.5 cursor-text whitespace-nowrap"
                >
                  {boardTeacherLabel}
                </div>
                <div
                  contentEditable
                  suppressContentEditableWarning
                  onInput={e => {
                    if (!(e.currentTarget.textContent || '').trim()) {
                      setBoardTeacherName('');
                    }
                  }}
                  onBlur={e => setBoardTeacherName((e.currentTarget.textContent || '').trim())}
                  style={{
                    display: !boardTeacherName.trim() ? 'none' : 'block',
                    fontSize: `${Math.round(14 * boardFontScale)}px`,
                    color: signatureTextColor
                  }}
                  className="font-bold text-center outline-hidden hover:bg-amber-50/70 rounded-md px-1.5 cursor-text whitespace-nowrap"
                >
                  {boardTeacherName}
                </div>

                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('teacherSig', e)}
                  onTouchStart={e => handleStartResizeElement('teacherSig', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتغيير الحجم"
                >
                  ⤡
                </div>
              </div>

              {/* 7. DRAGGABLE LEADER SIGNATURE BLOCK (Left Side, Internal Centered Alignment) */}
              <div
                onMouseDown={e => handleStartDragElement('leaderSig', e)}
                onTouchStart={e => handleStartDragElement('leaderSig', e)}
                style={{
                  display:
                    !boardLeaderLabel.trim() && !boardLeaderName.trim()
                      ? 'none'
                      : 'flex',
                  position: 'absolute',
                  top: `${baseSigTop + elementTransforms.leaderSig.y}px`,
                  left: `calc(24% + ${elementTransforms.leaderSig.x}px)`,
                  transform: `translateX(-50%) scale(${elementTransforms.leaderSig.scale})`,
                  cursor: draggingElement === 'leaderSig' ? 'grabbing' : 'grab',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  zIndex: selectedCanvasElement === 'leaderSig' ? 30 : 15
                }}
                className={`group px-3 py-1.5 rounded-xl space-y-0.5 transition-shadow ${
                  selectedCanvasElement === 'leaderSig'
                    ? 'ring-2 ring-amber-500/80 bg-amber-50/20'
                    : 'hover:ring-1 hover:ring-amber-400/60'
                }`}
              >
                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-stone-900/90 text-white px-2 py-0.5 rounded-full text-[10px] shadow-md whitespace-nowrap transition z-40"
                >
                  <span>✋ اسحبي توقيع القائدة</span>
                  <button
                    type="button"
                    onClick={() => updateElementScale('leaderSig', 0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElementScale('leaderSig', -0.06)}
                    className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                  >
                    -
                  </button>
                </div>

                <div
                  contentEditable
                  suppressContentEditableWarning
                  onInput={e => {
                    if (!(e.currentTarget.textContent || '').trim()) {
                      setBoardLeaderLabel('');
                    }
                  }}
                  onBlur={e => setBoardLeaderLabel((e.currentTarget.textContent || '').trim())}
                  style={{
                    display: !boardLeaderLabel.trim() ? 'none' : 'block',
                    fontSize: `${Math.round(11.5 * boardFontScale)}px`,
                    color: signatureTextColor
                  }}
                  className="font-bold opacity-85 text-center outline-hidden hover:bg-amber-50/70 rounded-md px-1.5 cursor-text whitespace-nowrap"
                >
                  {boardLeaderLabel}
                </div>
                <div
                  contentEditable
                  suppressContentEditableWarning
                  onInput={e => {
                    if (!(e.currentTarget.textContent || '').trim()) {
                      setBoardLeaderName('');
                    }
                  }}
                  onBlur={e => setBoardLeaderName((e.currentTarget.textContent || '').trim())}
                  style={{
                    display: !boardLeaderName.trim() ? 'none' : 'block',
                    fontSize: `${Math.round(14 * boardFontScale)}px`,
                    color: signatureTextColor
                  }}
                  className="font-bold text-center outline-hidden hover:bg-amber-50/70 rounded-md px-1.5 cursor-text whitespace-nowrap"
                >
                  {boardLeaderName}
                </div>

                <div
                  data-export-ignore="true"
                  data-no-drag="true"
                  onMouseDown={e => handleStartResizeElement('leaderSig', e)}
                  onTouchStart={e => handleStartResizeElement('leaderSig', e)}
                  className="opacity-0 group-hover:opacity-100 absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center shadow-xs cursor-nwse-resize"
                  title="اسحبي لتغيير الحجم"
                >
                  ⤡
                </div>
              </div>

            </div>
          </div>
        </div>
        </ErrorBoundary>
      )}

      {/* GROUP / CIRCLE COMPETITION LEADERBOARD STUDIO MODAL ("استوديو منافسة المجموعات والحلقات") */}
      {showGroupCompetitionModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setShowGroupCompetitionModal(false)}
        >
          <div
            className="w-full max-w-2xl my-auto space-y-3"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            {/* Hidden File Inputs Inside Stop-Propagated Container to Prevent Modal Close / Freeze */}
            <input
              ref={compLogoInputRef}
              type="file"
              accept="image/*"
              onClick={e => e.stopPropagation()}
              onChange={handleUploadCompetitionLogo}
              className="hidden"
            />
            <input
              ref={compBgInputRef}
              type="file"
              accept="image/*"
              onClick={e => e.stopPropagation()}
              onChange={handleUploadCompetitionBg}
              className="hidden"
            />

            {/* Studio Floating Control Toolbar (شريط أدوات استوديو منافسة المجموعات) */}
            <div className="bg-white/95 backdrop-blur-md p-3 rounded-2xl border border-[#E2D5CC] shadow-xl space-y-2.5">
              {/* Top Row: Studio Title + Period Toggle + Compact Export PNG & Close */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-theme-primary text-white flex items-center justify-center shadow-2xs shrink-0">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-bold text-stone-900">
                    استوديو منافسة المجموعات والحلقات
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Period Switcher */}
                  <div className="inline-flex rounded-xl bg-[#FAF6F2] p-0.5 border border-[#E2D5CC]">
                    <button
                      type="button"
                      onClick={() => {
                        setCompetitionPeriod('week');
                        setCompRankPillCustomText('');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        competitionPeriod === 'week'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {selectedStudyWeekInfo.weekLabelArabic} (الأحد - الخميس)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompetitionPeriod('month');
                        setCompRankPillCustomText('');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        competitionPeriod === 'month'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      شهر {selectedStudyWeekInfo.hijriMonthName}
                    </button>
                  </div>

                  {/* Export PNG Button */}
                  <button
                    type="button"
                    onClick={handleExportWinnerGroupPng}
                    disabled={isExportingCompetitionPng || groupCompetitionLeaderboard.length === 0}
                    title="تصدير PNG"
                    aria-label="تصدير PNG"
                    className="h-9 px-3 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold shadow-xs transition active:scale-95 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{isExportingCompetitionPng ? 'جاري التصدير...' : 'تصدير PNG'}</span>
                  </button>

                  {/* Close Modal Button */}
                  <button
                    type="button"
                    onClick={() => setShowGroupCompetitionModal(false)}
                    className="w-9 h-9 rounded-xl bg-[#FAF6F2] hover:bg-[#F2ECE6] text-theme-primary border border-[#E2D5CC] flex items-center justify-center transition cursor-pointer"
                    title="إغلاق"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Compact Icon-Only Bar + Font & Zoom Controls */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {/* a) Single "الألوان" Popover Button */}
                <button
                  type="button"
                  onClick={() => {
                    setCompShowColorsPopover(prev => !prev);
                    setCompShowSliders(false);
                  }}
                  title="الألوان"
                  aria-label="الألوان"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowColorsPopover
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Palette className="w-4 h-4" />
                </button>

                {/* Toggle Other Groups Statistics List inside Card (Default ON) */}
                <button
                  type="button"
                  onClick={() => setCompShowOtherGroups(prev => !prev)}
                  title="إظهار/إخفاء إحصائيات بقية المجموعات"
                  aria-label="إظهار/إخفاء إحصائيات بقية المجموعات"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowOtherGroups
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <ListOrdered className="w-4 h-4" />
                </button>

                {/* b) Visibility & Frame Toggles */}
                {/* Alignment Grid Toggle */}
                <button
                  type="button"
                  onClick={() => setCompShowAlignmentGrid(prev => !prev)}
                  title="شبكة المحاذاة"
                  aria-label="شبكة المحاذاة"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowAlignmentGrid
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Grid3X3 className="w-4 h-4" />
                </button>

                {/* Toggle Top Rectangle */}
                <button
                  type="button"
                  onClick={() => setCompShowHeaderBox(prev => !prev)}
                  title="إخفاء/إظهار المستطيل العلوي"
                  aria-label="إخفاء/إظهار المستطيل العلوي"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowHeaderBox
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Square className="w-4 h-4" />
                </button>

                {/* Toggle Top Rectangle Border */}
                <button
                  type="button"
                  onClick={() => setCompShowHeaderBorder(prev => !prev)}
                  title="إخفاء/إظهار حدود المستطيل"
                  aria-label="إخفاء/إظهار حدود المستطيل"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowHeaderBorder
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <MinusSquare className="w-4 h-4" />
                </button>

                {/* Toggle Outer Frame */}
                <button
                  type="button"
                  onClick={() => setCompShowOuterBorder(prev => !prev)}
                  title="إخفاء/إظهار الإطار الخارجي"
                  aria-label="إخفاء/إظهار الإطار الخارجي"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowOuterBorder
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <Frame className="w-4 h-4" />
                </button>

                {/* c) Logo & Custom Background Upload */}
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    compLogoInputRef.current?.click();
                  }}
                  title="تغيير شعار المقرأة"
                  aria-label="تغيير شعار المقرأة"
                  className="w-9 h-9 rounded-xl bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] hover:bg-[#F2ECE6] flex items-center justify-center transition cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                {compLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setCompLogoUrl('')}
                    title="استعادة الشعار الافتراضي"
                    aria-label="استعادة الشعار الافتراضي"
                    className="w-9 h-9 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    compBgInputRef.current?.click();
                  }}
                  title="خلفية مخصصة"
                  aria-label="خلفية مخصصة"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compCustomBgUrl
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                {compCustomBgUrl && (
                  <button
                    type="button"
                    onClick={() => setCompCustomBgUrl('')}
                    className="h-9 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1 text-[11px] font-bold transition cursor-pointer"
                    title="إزالة الخلفية"
                    aria-label="إزالة الخلفية"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>إزالة الخلفية</span>
                  </button>
                )}

                {/* Logo & Signature Size Sliders Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setCompShowSliders(prev => !prev);
                    setCompShowColorsPopover(false);
                  }}
                  title="حجم الشعار وخط التوقيع"
                  aria-label="حجم الشعار وخط التوقيع"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    compShowSliders
                      ? 'bg-theme-primary text-white border-theme-primary shadow-xs'
                      : 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC] hover:bg-[#F2ECE6]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                {/* Reset Positions & Studio Button */}
                <button
                  type="button"
                  onClick={handleResetCompetitionPositions}
                  onDoubleClick={handleResetCompetitionStudio}
                  title="إعادة ضبط المواضع (نقر مزدوج لإعادة ضبط التصميم بالكامل)"
                  aria-label="إعادة ضبط المواضع"
                  className="w-9 h-9 rounded-xl bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] hover:bg-[#F2ECE6] flex items-center justify-center transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* Font Selector */}
                <div className="h-9 inline-flex items-center gap-1 bg-[#FAF6F2] px-2.5 rounded-xl border border-[#E2D5CC]">
                  <Type className="w-3.5 h-3.5 text-theme-primary" />
                  <select
                    value={compFontFamily}
                    onChange={e => setCompFontFamily(e.target.value as any)}
                    className="bg-transparent text-xs font-bold text-stone-800 focus:outline-hidden cursor-pointer"
                    title="نوع الخط"
                    aria-label="نوع الخط"
                  >
                    <option value="Thmanyah Sans">ثمانية</option>
                    <option value="Cairo">القاهرة</option>
                    <option value="Tajawal">تجوال</option>
                    <option value="Amiri">أميري</option>
                    <option value="Readex Pro">Readex</option>
                  </select>
                </div>

                {/* -A / 100% / +A Text Scale Controls */}
                <div className="h-9 inline-flex items-center bg-[#FAF6F2] rounded-xl border border-[#E2D5CC] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCompFontScale(prev => Math.min(1.35, Number((prev + 0.06).toFixed(2))))}
                    className="px-2 h-full hover:bg-[#F2ECE6] font-bold text-theme-primary cursor-pointer"
                    title="تكبير النص"
                    aria-label="تكبير النص"
                  >
                    +A
                  </button>
                  <span className="text-[10px] font-mono text-stone-600 px-1.5 border-x border-[#E2D5CC]">
                    {Math.round(compFontScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setCompFontScale(prev => Math.max(0.8, Number((prev - 0.06).toFixed(2))))}
                    className="px-2 h-full hover:bg-[#F2ECE6] font-bold text-theme-primary cursor-pointer"
                    title="تصغير النص"
                    aria-label="تصغير النص"
                  >
                    -A
                  </button>
                </div>
              </div>

              {/* Logo Size & Signature Font Size Sliders Popover */}
              {compShowSliders && (
                <div className="pt-2 border-t border-stone-100 bg-[#FCFAF8] p-2.5 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2 bg-white p-2 rounded-xl border border-stone-200">
                    <span className="font-bold text-stone-700 shrink-0">حجم شعار المقرأة: {compLogoSize}px</span>
                    <input
                      type="range"
                      min={36}
                      max={130}
                      value={compLogoSize}
                      onChange={e => setCompLogoSize(Number(e.target.value))}
                      className="w-28 accent-theme-primary cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 bg-white p-2 rounded-xl border border-stone-200">
                    <span className="font-bold text-stone-700 shrink-0">
                      حجم خط التوقيع: {compSignatureFontSize}px
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCompSignatureFontSize(prev => Math.max(8, Number((prev - 0.5).toFixed(1))))}
                        className="w-6 h-6 rounded-lg bg-[#FAF6F2] hover:bg-[#F2ECE6] text-theme-primary border border-[#E2D5CC] font-bold flex items-center justify-center cursor-pointer"
                        title="تصغير خط التوقيع"
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min={8}
                        max={20}
                        step={0.5}
                        value={compSignatureFontSize}
                        onChange={e => setCompSignatureFontSize(Number(e.target.value))}
                        className="w-20 accent-theme-primary cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setCompSignatureFontSize(prev => Math.min(20, Number((prev + 0.5).toFixed(1))))}
                        className="w-6 h-6 rounded-lg bg-[#FAF6F2] hover:bg-[#F2ECE6] text-theme-primary border border-[#E2D5CC] font-bold flex items-center justify-center cursor-pointer"
                        title="تكبير خط التوقيع"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Unified "الألوان" (Colors & Granular Borders) Popover for Competition Studio */}
              {compShowColorsPopover && (
                <div className="pt-2.5 border-t border-stone-100 bg-[#FCFAF8] p-3 rounded-xl space-y-2.5 animate-in fade-in text-[11px]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* 1. الخلفية + إزالة الخلفية */}
                    <div className="flex flex-col gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-stone-800">الخلفية</span>
                        <div className="flex items-center gap-1">
                          {BG_COLOR_PRESETS.map(p => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setCompBgColor(p.color)}
                              style={{ backgroundColor: p.color }}
                              title={p.label}
                              aria-label={p.label}
                              className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                                compBgColor.toLowerCase() === p.color.toLowerCase()
                                  ? 'ring-2 ring-offset-1 ring-theme-primary border-white scale-110'
                                  : 'border-stone-300 hover:scale-105'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={compBgColor}
                            onChange={e => setCompBgColor(e.target.value)}
                            title="الخلفية"
                            aria-label="الخلفية"
                            className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100 text-[10px]">
                        <span className="text-stone-500 font-bold">تظليل: {compBgTintOpacity}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={compBgTintOpacity}
                          onChange={e => setCompBgTintOpacity(Number(e.target.value))}
                          className="w-20 accent-theme-primary cursor-pointer"
                        />
                        <input
                          type="color"
                          value={compBgTintColor}
                          onChange={e => setCompBgTintColor(e.target.value)}
                          title="لون التظليل"
                          aria-label="لون التظليل"
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                        {compCustomBgUrl && (
                          <button
                            type="button"
                            onClick={() => setCompCustomBgUrl('')}
                            className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                          >
                            إزالة الخلفية
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 2. الإطار الخارجي (Outer Frame Color & Show/Hide Toggle) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">الإطار الخارجي</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {['#C9A24D', '#9A5643', '#2D5A43', '#1E293B', '#FFFFFF'].map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setCompOuterBorderColor(c);
                              setCompShowOuterBorder(true);
                            }}
                            style={{ backgroundColor: c }}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowOuterBorder && compOuterBorderColor.toLowerCase() === c.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                            title={c}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowOuterBorder(prev => !prev)}
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowOuterBorder
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          {compShowOuterBorder ? 'بدون إطار' : 'إظهار الإطار'}
                        </button>
                        <input
                          type="color"
                          value={compOuterBorderColor}
                          onChange={e => {
                            setCompOuterBorderColor(e.target.value);
                            setCompShowOuterBorder(true);
                          }}
                          title="الإطار الخارجي"
                          aria-label="الإطار الخارجي"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 3. المستطيل العلوي (Fill + Show/Hide Box) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">المستطيل العلوي</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#B8860B', label: 'ذهبي' },
                          { color: '#7A283B', label: 'عنابي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setCompHeaderBgColor(swatch.color);
                              setCompShowHeaderBox(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowHeaderBox && compHeaderBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-white scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowHeaderBox(prev => !prev)}
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowHeaderBox
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          {compShowHeaderBox ? 'إخفاء' : 'إظهار'}
                        </button>
                        <input
                          type="color"
                          value={compHeaderBgColor}
                          onChange={e => {
                            setCompHeaderBgColor(e.target.value);
                            setCompShowHeaderBox(true);
                          }}
                          title="المستطيل العلوي"
                          aria-label="المستطيل العلوي"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 4. إطار المستطيل العلوي (Border Color + Border Toggle) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار المستطيل</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setCompHeaderBorderColor(swatch.color);
                              setCompShowHeaderBorder(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowHeaderBorder && compHeaderBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowHeaderBorder(prev => !prev)}
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowHeaderBorder
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          بدون إطار
                        </button>
                        <input
                          type="color"
                          value={compHeaderBorderColor}
                          onChange={e => {
                            setCompHeaderBorderColor(e.target.value);
                            setCompShowHeaderBorder(true);
                          }}
                          title="إطار المستطيل"
                          aria-label="إطار المستطيل"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 5. شريط المركز والأسبوع (Pill Fill) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">تعبئة الشريط</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#FBF7EE', label: 'كريمي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#FDF7E7', label: 'ذهبي فاتح' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setCompPillBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compPillBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={compPillBgColor}
                          onChange={e => setCompPillBgColor(e.target.value)}
                          title="تعبئة الشريط"
                          aria-label="تعبئة الشريط"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 6. إطار شريط المركز (Pill Border Color + Toggle) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار الشريط</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#D47A8F', label: 'وردي' },
                          { color: '#1E293B', label: 'كحلي' },
                          { color: '#FFFFFF', label: 'أبيض' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setCompPillBorderColor(swatch.color);
                              setCompShowPillBorder(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowPillBorder && compPillBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowPillBorder(prev => !prev)}
                          title="إظهار/إخفاء إطار الشريط"
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowPillBorder
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          بدون إطار
                        </button>
                        <input
                          type="color"
                          value={compPillBorderColor.startsWith('#') ? compPillBorderColor : '#C9A24D'}
                          onChange={e => {
                            setCompPillBorderColor(e.target.value);
                            setCompShowPillBorder(true);
                          }}
                          title="إطار الشريط"
                          aria-label="إطار الشريط"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 7. بطاقات الإحصائيات الـ 4 (Stats Cards Fill) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">بطاقات الإحصاء</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#FFFBEB', label: 'ذهبي ناعم' },
                          { color: '#FAF6F2', label: 'كريمي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#EFF6F1', label: 'زيتي فاتح' },
                          { color: '#FDF2F5', label: 'وردي فاتح' },
                          { color: '#F5EBE6', label: 'بني فاتح' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setCompStatsCardBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compStatsCardBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={compStatsCardBgColor}
                          onChange={e => setCompStatsCardBgColor(e.target.value)}
                          title="بطاقات الإحصاء"
                          aria-label="بطاقات الإحصاء"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 8. إطار بطاقات الإحصائيات (Stats Cards Border Color + Toggle) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار الإحصاء</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#FDE68A', label: 'ذهبي فاتح' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#D47A8F', label: 'وردي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setCompStatsCardBorderColor(swatch.color);
                              setCompShowStatsCardBorder(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowStatsCardBorder && compStatsCardBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowStatsCardBorder(prev => !prev)}
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowStatsCardBorder
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          بدون إطار
                        </button>
                        <input
                          type="color"
                          value={compStatsCardBorderColor}
                          onChange={e => {
                            setCompStatsCardBorderColor(e.target.value);
                            setCompShowStatsCardBorder(true);
                          }}
                          title="إطار الإحصاء"
                          aria-label="إطار الإحصاء"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 9. بطاقات بقية المجموعات (Other Groups Cards Fill) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">بطاقات الحلقات</span>
                      <div className="flex items-center gap-1">
                        {[
                          { color: '#FFFBEB', label: 'ذهبي ناعم' },
                          { color: '#FAF6F2', label: 'كريمي' },
                          { color: '#FFFFFF', label: 'أبيض' },
                          { color: '#EFF6F1', label: 'زيتي فاتح' },
                          { color: '#FDF2F5', label: 'وردي فاتح' },
                          { color: '#F5EBE6', label: 'بني فاتح' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => setCompOtherGroupsBgColor(swatch.color)}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compOtherGroupsBgColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={compOtherGroupsBgColor}
                          onChange={e => setCompOtherGroupsBgColor(e.target.value)}
                          title="بطاقات الحلقات"
                          aria-label="بطاقات الحلقات"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>

                    {/* 10. إطار بطاقات بقية المجموعات (Other Groups Cards Border + Toggle) */}
                    <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-xl border border-stone-200">
                      <span className="font-bold text-stone-800">إطار الحلقات</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {[
                          { color: '#C9A24D', label: 'ذهبي' },
                          { color: '#FDE68A', label: 'ذهبي فاتح' },
                          { color: '#9A5643', label: 'بني دافئ' },
                          { color: '#2D5A43', label: 'أخضر زيتي' },
                          { color: '#D47A8F', label: 'وردي' },
                          { color: '#1E293B', label: 'كحلي' }
                        ].map(swatch => (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              setCompOtherGroupsBorderColor(swatch.color);
                              setCompShowOtherGroupsBorder(true);
                            }}
                            style={{ backgroundColor: swatch.color }}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              compShowOtherGroupsBorder && compOtherGroupsBorderColor.toLowerCase() === swatch.color.toLowerCase()
                                ? 'ring-2 ring-offset-1 ring-theme-primary border-stone-400 scale-110'
                                : 'border-stone-300 hover:scale-105'
                            }`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setCompShowOtherGroupsBorder(prev => !prev)}
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition cursor-pointer ${
                            !compShowOtherGroupsBorder
                              ? 'bg-theme-primary text-white border-theme-primary'
                              : 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          بدون إطار
                        </button>
                        <input
                          type="color"
                          value={compOtherGroupsBorderColor}
                          onChange={e => {
                            setCompOtherGroupsBorderColor(e.target.value);
                            setCompShowOtherGroupsBorder(true);
                          }}
                          title="إطار الحلقات"
                          aria-label="إطار الحلقات"
                          className="w-5 h-5 rounded-md border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 11. ألوان النصوص (Title, Pill, Winner, Stats, Other Groups, Dua, Signatures) */}
                  <div className="bg-white p-2.5 rounded-xl border border-stone-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-stone-100">
                      <span className="font-bold text-stone-800">ألوان النصوص</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {TEXT_COLOR_SWATCHES.map(preset => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setCompTitleTextColor(compShowHeaderBox ? preset.headerText : preset.color);
                              setCompPillTextColor(preset.color);
                              setCompWinnerTextColor(preset.color);
                              setCompStatsTextColor(preset.color);
                              setCompOtherGroupsTextColor(preset.color);
                              setCompDuaTextColor(preset.color);
                              setCompSignatureTextColor(preset.color);
                            }}
                            style={{ backgroundColor: preset.color }}
                            className="px-2 py-0.5 rounded-md text-white text-[10px] font-bold shadow-2xs hover:opacity-90 transition cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 text-[10px]">
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">العنوان</span>
                        <input
                          type="color"
                          value={compTitleTextColor}
                          onChange={e => setCompTitleTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الشريط</span>
                        <input
                          type="color"
                          value={compPillTextColor}
                          onChange={e => setCompPillTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الفائزة</span>
                        <input
                          type="color"
                          value={compWinnerTextColor}
                          onChange={e => setCompWinnerTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الإحصاء</span>
                        <input
                          type="color"
                          value={compStatsTextColor}
                          onChange={e => setCompStatsTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الحلقات</span>
                        <input
                          type="color"
                          value={compOtherGroupsTextColor}
                          onChange={e => setCompOtherGroupsTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">الدعاء</span>
                        <input
                          type="color"
                          value={compDuaTextColor}
                          onChange={e => setCompDuaTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FAF6F2] px-2 py-1 rounded-lg border border-stone-200/80 cursor-pointer">
                        <span className="font-bold text-stone-700">التوقيع</span>
                        <input
                          type="color"
                          value={compSignatureTextColor}
                          onChange={e => setCompSignatureTextColor(e.target.value)}
                          className="w-4 h-4 rounded border border-stone-300 cursor-pointer bg-transparent"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ====================================================================
                Exportable Group Competition Card Canvas (بطاقة منافسة المجموعات والحلقات)
                - Every element is freely draggable via pointer events (mouse/touch)
                - Granular Border Toggle & Color Controls for every visual container
                - Auto-collapsing click-to-edit text
                - Bottom Opposite Signatures ("قائدة المقرأة" on Right, "المشرفة" on Left)
               ==================================================================== */}
            {groupCompetitionLeaderboard.length > 0 ? (
              <div className="flex justify-center overflow-x-auto pb-2">
                <div
                  ref={competitionWinnerCardRef}
                  onClick={e => {
                    if (e.target === e.currentTarget) {
                      setCompSelectedElement(null);
                    }
                  }}
                  style={{
                    width: '620px',
                    minWidth: '620px',
                    fontFamily: `"${compFontFamily}", sans-serif`,
                    backgroundColor: compBgColor,
                    borderColor: compShowOuterBorder ? compOuterBorderColor : 'transparent',
                    borderWidth: compShowOuterBorder ? '4px' : '0px',
                    borderStyle: compShowOuterBorder ? 'solid' : 'none',
                    color: compWinnerTextColor
                  }}
                  className="relative rounded-[32px] p-6 sm:p-7 text-center shadow-2xl overflow-hidden select-none"
                  dir="rtl"
                >
                  {/* Custom Uploaded Background Image Layer (Lightweight Compressed Base64 <img>) */}
                  {compCustomBgUrl && (
                    <img
                      src={compCustomBgUrl}
                      alt=""
                      draggable={false}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        zIndex: 0,
                        pointerEvents: 'none'
                      }}
                    />
                  )}

                  {/* Background Tint Overlay */}
                  {compBgTintOpacity > 0 && (
                    <div
                      style={{
                        backgroundColor: compBgTintColor,
                        opacity: compBgTintOpacity / 100,
                        zIndex: 1
                      }}
                      className="pointer-events-none absolute inset-0"
                    />
                  )}

                  {/* Optional Inner Decorative Frame */}
                  {compShowOuterBorder && (
                    <div
                      style={{
                        borderColor: `${compOuterBorderColor}70`,
                        borderWidth: '1.5px',
                        borderStyle: 'solid',
                        zIndex: 2
                      }}
                      className="pointer-events-none absolute inset-3 rounded-[24px]"
                    />
                  )}

                  {/* Alignment Grid Overlay (Strictly excluded from PNG export) */}
                  {compShowAlignmentGrid && !isExportingCompetitionPng && (
                    <div
                      data-export-ignore="true"
                      data-html2canvas-ignore="true"
                      className="pointer-events-none absolute inset-0 z-25 overflow-hidden"
                    >
                      <div className="absolute inset-y-0 left-1/4 border-l border-dashed border-[#9A5643]/30" />
                      <div className="absolute inset-y-0 left-3/4 border-l border-dashed border-[#9A5643]/30" />
                      <div className="absolute inset-x-0 top-1/4 border-t border-dashed border-[#9A5643]/30" />
                      <div className="absolute inset-x-0 top-3/4 border-t border-dashed border-[#9A5643]/30" />
                      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-[#9A5643]/65" />
                      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-[#9A5643]/65" />
                    </div>
                  )}

                  {/* Main Card Content Container */}
                  <div className="relative z-10 flex flex-col items-center space-y-3.5">
                    {/* 1. DRAGGABLE LOGO ("شعار المقرأة") */}
                    <div
                      onPointerDown={e => handleStartDragCompElement('logo', e)}
                      style={{
                        transform: `translate3d(${compElementOffsets.logo.x}px, ${compElementOffsets.logo.y}px, 0)`,
                        touchAction: 'none',
                        cursor: compDraggingElement === 'logo' ? 'grabbing' : 'grab',
                        zIndex: compSelectedElement === 'logo' ? 30 : 12
                      }}
                      className={`flex justify-center p-1 rounded-2xl transition-shadow ${
                        compSelectedElement === 'logo' && !isExportingCompetitionPng
                          ? 'ring-2 ring-amber-500/80'
                          : 'hover:ring-1 hover:ring-amber-400/50'
                      }`}
                    >
                      {compLogoUrl ? (
                        <img
                          src={compLogoUrl}
                          alt="شعار المقرأة"
                          crossOrigin="anonymous"
                          draggable={false}
                          width={compLogoSize}
                          height={compLogoSize}
                          style={{
                            width: `${compLogoSize}px`,
                            height: `${compLogoSize}px`
                          }}
                          className="object-contain drop-shadow-xs pointer-events-none"
                        />
                      ) : (
                        <div
                          style={{
                            width: `${compLogoSize}px`,
                            height: `${compLogoSize}px`,
                            borderColor: `${compOuterBorderColor}90`
                          }}
                          className="rounded-2xl bg-white/95 border-2 shadow-xs flex items-center justify-center p-2 pointer-events-none"
                        >
                          <svg
                            width={Math.round(compLogoSize * 0.72)}
                            height={Math.round(compLogoSize * 0.72)}
                            viewBox="0 0 48 48"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            style={{
                              width: `${Math.round(compLogoSize * 0.72)}px`,
                              height: `${Math.round(compLogoSize * 0.72)}px`
                            }}
                          >
                            {/* غيمة الغيث والبركة + الكتاب المفتوح (شعار غيث الغيم) */}
                            <path
                              d="M15 27H35C38.3137 27 41 24.3137 41 21C41 17.9255 38.6879 15.3905 35.702 15.0369C34.8012 10.172 30.3512 6.5 25 6.5C20.2215 6.5 16.1782 9.5754 14.7495 13.8617C11.9896 14.6644 10 17.2063 10 20.25C10 23.9779 12.2386 27 15 27Z"
                              fill="#9A5643"
                              fillOpacity="0.18"
                              stroke="#9A5643"
                              strokeWidth="2.4"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M12 33C12 31.3431 13.3431 30 15 30H22.5C23.3284 30 24 30.6716 24 31.5V42.5C24 41.7 23.2 41 21.8 41H14C12.8954 41 12 41.8954 12 43V33Z"
                              fill="#C9A24D"
                              fillOpacity="0.25"
                              stroke="#9A5643"
                              strokeWidth="2.2"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M36 33C36 31.3431 34.6569 30 33 30H25.5C24.6716 30 24 30.6716 24 31.5V42.5C24 41.7 24.8 41 26.2 41H34C35.1046 41 36 41.8954 36 43V33Z"
                              fill="#C9A24D"
                              fillOpacity="0.25"
                              stroke="#9A5643"
                              strokeWidth="2.2"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                      )}
                    </div>

                    {/* 2. DRAGGABLE TOP BANNER RECTANGLE (Auto-collapsing empty lines & centered remaining text) */}
                    <div
                      onPointerDown={e => handleStartDragCompElement('banner', e)}
                      style={
                        !compAcademySubtitle.trim() && !compMainTitle.trim()
                          ? { display: 'none' }
                          : {
                              transform: `translate3d(${compElementOffsets.banner.x}px, ${compElementOffsets.banner.y}px, 0)`,
                              touchAction: 'none',
                              cursor: compDraggingElement === 'banner' ? 'grabbing' : 'grab',
                              zIndex: compSelectedElement === 'banner' ? 30 : 12,
                              ...(compShowHeaderBox
                                ? {
                                    backgroundColor: compHeaderBgColor,
                                    borderColor: compShowHeaderBorder ? compHeaderBorderColor : 'transparent',
                                    borderWidth: compShowHeaderBorder ? '2px' : '0px',
                                    borderStyle: compShowHeaderBorder ? 'solid' : 'none',
                                    paddingTop: '11px',
                                    paddingBottom: '11px',
                                    paddingLeft: '20px',
                                    paddingRight: '20px'
                                  }
                                : {
                                    paddingTop: '2px',
                                    paddingBottom: '2px'
                                  })
                            }
                      }
                      className={`w-full flex flex-col items-center justify-center transition-shadow ${
                        compShowHeaderBox ? 'rounded-2xl shadow-md' : 'bg-transparent'
                      } ${
                        compSelectedElement === 'banner' && !isExportingCompetitionPng
                          ? 'ring-2 ring-amber-500/80'
                          : 'hover:ring-1 hover:ring-amber-400/50'
                      }`}
                    >
                      <div
                        contentEditable
                        suppressContentEditableWarning
                        onInput={e => {
                          if (!(e.currentTarget.textContent || '').trim()) {
                            setCompAcademySubtitle('');
                          }
                        }}
                        onBlur={e => setCompAcademySubtitle((e.currentTarget.textContent || '').trim())}
                        style={{
                          display: !compAcademySubtitle.trim() ? 'none' : 'block',
                          fontSize: `${Math.round(12 * compFontScale)}px`,
                          color: compShowHeaderBox
                            ? compTitleTextColor
                            : compTitleTextColor === '#FFFFFF'
                              ? compHeaderBgColor
                              : compTitleTextColor
                        }}
                        className={`font-bold opacity-95 outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text text-center ${
                          compMainTitle.trim() ? 'mb-0.5' : ''
                        }`}
                      >
                        {compAcademySubtitle}
                      </div>

                      <h2
                        contentEditable
                        suppressContentEditableWarning
                        onInput={e => {
                          if (!(e.currentTarget.textContent || '').trim()) {
                            setCompMainTitle('');
                          }
                        }}
                        onBlur={e => setCompMainTitle((e.currentTarget.textContent || '').trim())}
                        style={{
                          display: !compMainTitle.trim() ? 'none' : 'block',
                          fontSize: `${Math.round(19 * compFontScale)}px`,
                          color: compShowHeaderBox
                            ? compTitleTextColor
                            : compTitleTextColor === '#FFFFFF'
                              ? compWinnerTextColor
                              : compTitleTextColor
                        }}
                        className="font-extrabold outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text text-center leading-snug"
                      >
                        {compMainTitle}
                      </h2>
                    </div>

                    {/* 3. DRAGGABLE RANK & WEEK/MONTH PILL BADGE (Click-to-edit & Auto-collapse) */}
                    {(() => {
                      const defaultPillText =
                        competitionPeriod === 'week'
                          ? `${selectedStudyWeekInfo.weekLabelArabic} • المركز الأول`
                          : `شهر ${selectedStudyWeekInfo.hijriMonthName} • المركز الأول`;
                      const activePillText =
                        compRankPillCustomText !== '' ? compRankPillCustomText : defaultPillText;
                      const showBorder =
                        compShowPillBorder && compPillBorderColor !== 'transparent';

                      return (
                        <div
                          onPointerDown={e => handleStartDragCompElement('pill', e)}
                          style={{
                            display: activePillText === '__HIDDEN__' ? 'none' : 'flex',
                            transform: `translate3d(${compElementOffsets.pill.x}px, ${compElementOffsets.pill.y}px, 0)`,
                            touchAction: 'none',
                            cursor: compDraggingElement === 'pill' ? 'grabbing' : 'grab',
                            zIndex: compSelectedElement === 'pill' ? 30 : 12
                          }}
                          className={`justify-center w-full p-0.5 rounded-full transition-shadow ${
                            compSelectedElement === 'pill' && !isExportingCompetitionPng
                              ? 'ring-2 ring-amber-500/80'
                              : 'hover:ring-1 hover:ring-amber-400/50'
                          }`}
                        >
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={e => {
                              const txt = (e.currentTarget.textContent || '').trim();
                              if (!txt) {
                                setCompRankPillCustomText('__HIDDEN__');
                              }
                            }}
                            onBlur={e => {
                              const txt = (e.currentTarget.textContent || '').trim();
                              setCompRankPillCustomText(txt ? txt : '__HIDDEN__');
                            }}
                            style={{
                              fontSize: `${Math.round(12 * compFontScale)}px`,
                              backgroundColor: compPillBgColor,
                              borderColor: showBorder ? compPillBorderColor : 'transparent',
                              borderWidth: showBorder ? '2px' : '0px',
                              borderStyle: showBorder ? 'solid' : 'none',
                              color: compPillTextColor,
                              whiteSpace: 'nowrap',
                              lineHeight: 1.4
                            }}
                            className="inline-flex items-center justify-center gap-2 px-5 py-1.5 rounded-full font-bold shadow-2xs outline-hidden cursor-text whitespace-nowrap"
                          >
                            {activePillText === '__HIDDEN__' ? '' : activePillText}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4. DRAGGABLE WINNER HIGHLIGHT SECTION */}
                    <div
                      onPointerDown={e => handleStartDragCompElement('winner', e)}
                      style={{
                        transform: `translate3d(${compElementOffsets.winner.x}px, ${compElementOffsets.winner.y}px, 0)`,
                        touchAction: 'none',
                        cursor: compDraggingElement === 'winner' ? 'grabbing' : 'grab',
                        zIndex: compSelectedElement === 'winner' ? 30 : 12
                      }}
                      className={`w-full py-1 px-2 rounded-2xl transition-shadow ${
                        compSelectedElement === 'winner' && !isExportingCompetitionPng
                          ? 'ring-2 ring-amber-500/80'
                          : 'hover:ring-1 hover:ring-amber-400/50'
                      }`}
                    >
                      <div
                        style={{
                          fontSize: `${Math.round(24 * compFontScale)}px`,
                          color: compWinnerTextColor
                        }}
                        className="font-extrabold leading-tight"
                      >
                        {groupCompetitionLeaderboard[0].circleName}
                      </div>
                      <div
                        style={{
                          fontSize: `${Math.round(12.5 * compFontScale)}px`,
                          color: compWinnerTextColor
                        }}
                        className="font-bold opacity-80 mt-0.5"
                      >
                        {groupCompetitionLeaderboard[0].trackName} • بإشراف المعلمة:{' '}
                        {groupCompetitionLeaderboard[0].teacherName} ({groupCompetitionLeaderboard[0].studentCount} طالبة)
                      </div>
                    </div>

                    {/* 5. DRAGGABLE 4 STATS CARDS GRID */}
                    <div
                      onPointerDown={e => handleStartDragCompElement('stats', e)}
                      style={{
                        transform: `translate3d(${compElementOffsets.stats.x}px, ${compElementOffsets.stats.y}px, 0)`,
                        touchAction: 'none',
                        cursor: compDraggingElement === 'stats' ? 'grabbing' : 'grab',
                        zIndex: compSelectedElement === 'stats' ? 30 : 12
                      }}
                      className={`w-full grid grid-cols-4 gap-2 p-1 rounded-2xl transition-shadow ${
                        compSelectedElement === 'stats' && !isExportingCompetitionPng
                          ? 'ring-2 ring-amber-500/80'
                          : 'hover:ring-1 hover:ring-amber-400/50'
                      }`}
                    >
                      {[
                        {
                          label: 'عدد الغيابات',
                          value:
                            groupCompetitionLeaderboard[0].absentSessions === 0
                              ? '٠ غياب'
                              : `${groupCompetitionLeaderboard[0].absentSessions} غياب`
                        },
                        {
                          label: 'نسبة الحضور',
                          value: `${groupCompetitionLeaderboard[0].attendanceRate}%`
                        },
                        {
                          label: 'التحضير المبكر',
                          value: `${groupCompetitionLeaderboard[0].earlyPrepRate}%`
                        },
                        {
                          label: 'المجموع الكلي',
                          value: `${groupCompetitionLeaderboard[0].totalCompetitionScore}%`
                        }
                      ].map(item => (
                        <div
                          key={item.label}
                          style={{
                            backgroundColor: compStatsCardBgColor,
                            borderColor: compShowStatsCardBorder ? compStatsCardBorderColor : 'transparent',
                            borderWidth: compShowStatsCardBorder ? '1.5px' : '0px',
                            borderStyle: compShowStatsCardBorder ? 'solid' : 'none'
                          }}
                          className="rounded-2xl p-2.5 flex flex-col items-center justify-center shadow-2xs"
                        >
                          <div
                            style={{
                              fontSize: `${Math.round(10.5 * compFontScale)}px`,
                              color: compStatsTextColor
                            }}
                            className="font-bold opacity-85"
                          >
                            {item.label}
                          </div>
                          <div
                            style={{
                              fontSize: `${Math.round(15 * compFontScale)}px`,
                              color: compStatsTextColor
                            }}
                            className="font-extrabold mt-0.5"
                          >
                            {item.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* 6. DRAGGABLE OTHER COMPETING GROUPS' STATISTICS LIST (Default ON, Included in PNG Export) */}
                    {compShowOtherGroups && groupCompetitionLeaderboard.length > 1 && (
                      <div
                        onPointerDown={e => handleStartDragCompElement('otherGroups', e)}
                        style={{
                          transform: `translate3d(${compElementOffsets.otherGroups.x}px, ${compElementOffsets.otherGroups.y}px, 0)`,
                          touchAction: 'none',
                          cursor: compDraggingElement === 'otherGroups' ? 'grabbing' : 'grab',
                          zIndex: compSelectedElement === 'otherGroups' ? 30 : 12
                        }}
                        className={`w-full pt-3 border-t border-stone-200/80 space-y-2 p-1 rounded-2xl transition-shadow ${
                          compSelectedElement === 'otherGroups' && !isExportingCompetitionPng
                            ? 'ring-2 ring-amber-500/80'
                            : 'hover:ring-1 hover:ring-amber-400/50'
                        }`}
                      >
                        {/* Click-to-edit Section Header */}
                        <div
                          contentEditable
                          suppressContentEditableWarning
                          onInput={e => {
                            if (!(e.currentTarget.textContent || '').trim()) {
                              setCompOtherGroupsSectionTitle('');
                            }
                          }}
                          onBlur={e =>
                            setCompOtherGroupsSectionTitle((e.currentTarget.textContent || '').trim())
                          }
                          style={{
                            display: !compOtherGroupsSectionTitle.trim() ? 'none' : 'block',
                            fontSize: `${Math.round(12 * compFontScale)}px`,
                            color: compOtherGroupsTextColor
                          }}
                          className="font-extrabold text-center outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text"
                        >
                          {compOtherGroupsSectionTitle}
                        </div>

                        <div className="space-y-1.5">
                          {groupCompetitionLeaderboard.slice(1).map((grp, idx) => {
                            const rankNumber = idx + 2;
                            const rankNames: Record<number, string> = {
                              2: 'المركز الثاني',
                              3: 'المركز الثالث',
                              4: 'المركز الرابع',
                              5: 'المركز الخامس',
                              6: 'المركز السادس',
                              7: 'المركز السابع',
                              8: 'المركز الثامن'
                            };
                            const rankLabel = rankNames[rankNumber] || `المركز ${rankNumber}`;

                            return (
                              <div
                                key={grp.circleId}
                                style={{
                                  backgroundColor: compOtherGroupsBgColor,
                                  borderColor: compShowOtherGroupsBorder ? compOtherGroupsBorderColor : 'transparent',
                                  borderWidth: compShowOtherGroupsBorder ? '1.5px' : '0px',
                                  borderStyle: compShowOtherGroupsBorder ? 'solid' : 'none',
                                  color: compOtherGroupsTextColor
                                }}
                                className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-right shadow-2xs"
                              >
                                {/* Group Rank & Info */}
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    style={{
                                      backgroundColor: compHeaderBgColor,
                                      color: '#FFFFFF',
                                      fontSize: `${Math.round(11 * compFontScale)}px`
                                    }}
                                    className="w-7 h-7 rounded-xl font-extrabold flex items-center justify-center shrink-0 shadow-2xs"
                                  >
                                    {rankNumber}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        style={{
                                          fontSize: `${Math.round(13 * compFontScale)}px`,
                                          color: compOtherGroupsTextColor
                                        }}
                                        className="font-extrabold truncate"
                                      >
                                        {grp.circleName}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: `${Math.round(10 * compFontScale)}px`,
                                          backgroundColor: `${compHeaderBgColor}15`,
                                          color: compOtherGroupsTextColor
                                        }}
                                        className="px-2 py-0.5 rounded-full font-bold"
                                      >
                                        {rankLabel}
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        fontSize: `${Math.round(10.5 * compFontScale)}px`,
                                        color: compOtherGroupsTextColor
                                      }}
                                      className="font-bold opacity-75 truncate"
                                    >
                                      أ. {grp.teacherName} • {grp.trackName}
                                    </div>
                                  </div>
                                </div>

                                {/* 4 Clear Statistical Badges: Absences, Attendance %, Early Prep %, Total Score % */}
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {/* عدد الغيابات (Highlighted Clearly) */}
                                  <div
                                    style={{
                                      borderColor: compShowOtherGroupsBorder ? compOtherGroupsBorderColor : 'transparent',
                                      borderWidth: compShowOtherGroupsBorder ? '1px' : '0px',
                                      borderStyle: compShowOtherGroupsBorder ? 'solid' : 'none'
                                    }}
                                    className="px-2.5 py-1 rounded-xl bg-white/90 text-center min-w-[58px]"
                                  >
                                    <div
                                      style={{ fontSize: `${Math.round(9 * compFontScale)}px` }}
                                      className="font-bold opacity-70"
                                    >
                                      الغيابات
                                    </div>
                                    <div
                                      style={{
                                        fontSize: `${Math.round(11.5 * compFontScale)}px`,
                                        color: grp.absentSessions === 0 ? '#15803D' : '#B91C1C'
                                      }}
                                      className="font-extrabold"
                                    >
                                      {grp.absentSessions === 0 ? '٠ غياب' : `${grp.absentSessions} غياب`}
                                    </div>
                                  </div>

                                  {/* نسبة الحضور (%) */}
                                  <div
                                    style={{
                                      borderColor: compShowOtherGroupsBorder ? compOtherGroupsBorderColor : 'transparent',
                                      borderWidth: compShowOtherGroupsBorder ? '1px' : '0px',
                                      borderStyle: compShowOtherGroupsBorder ? 'solid' : 'none'
                                    }}
                                    className="px-2 py-1 rounded-xl bg-white/90 text-center min-w-[52px]"
                                  >
                                    <div
                                      style={{ fontSize: `${Math.round(9 * compFontScale)}px` }}
                                      className="font-bold opacity-70"
                                    >
                                      الحضور
                                    </div>
                                    <div
                                      style={{
                                        fontSize: `${Math.round(11.5 * compFontScale)}px`,
                                        color: compOtherGroupsTextColor
                                      }}
                                      className="font-extrabold"
                                    >
                                      {grp.attendanceRate}%
                                    </div>
                                  </div>

                                  {/* التحضير المبكر (%) */}
                                  <div
                                    style={{
                                      borderColor: compShowOtherGroupsBorder ? compOtherGroupsBorderColor : 'transparent',
                                      borderWidth: compShowOtherGroupsBorder ? '1px' : '0px',
                                      borderStyle: compShowOtherGroupsBorder ? 'solid' : 'none'
                                    }}
                                    className="px-2 py-1 rounded-xl bg-white/90 text-center min-w-[52px]"
                                  >
                                    <div
                                      style={{ fontSize: `${Math.round(9 * compFontScale)}px` }}
                                      className="font-bold opacity-70"
                                    >
                                      المبكر
                                    </div>
                                    <div
                                      style={{
                                        fontSize: `${Math.round(11.5 * compFontScale)}px`,
                                        color: compOtherGroupsTextColor
                                      }}
                                      className="font-extrabold"
                                    >
                                      {grp.earlyPrepRate}%
                                    </div>
                                  </div>

                                  {/* المجموع الكلي (%) */}
                                  <div
                                    style={{
                                      backgroundColor: compPillBgColor,
                                      borderColor: compShowOtherGroupsBorder
                                        ? compPillBorderColor === 'transparent'
                                          ? compOtherGroupsBorderColor
                                          : compPillBorderColor
                                        : 'transparent',
                                      borderWidth: compShowOtherGroupsBorder ? '1px' : '0px',
                                      borderStyle: compShowOtherGroupsBorder ? 'solid' : 'none'
                                    }}
                                    className="px-2.5 py-1 rounded-xl text-center min-w-[56px]"
                                  >
                                    <div
                                      style={{ fontSize: `${Math.round(9 * compFontScale)}px` }}
                                      className="font-bold opacity-75"
                                    >
                                      المجموع
                                    </div>
                                    <div
                                      style={{
                                        fontSize: `${Math.round(12 * compFontScale)}px`,
                                        color: compOtherGroupsTextColor
                                      }}
                                      className="font-extrabold"
                                    >
                                      {grp.totalCompetitionScore}%
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 7. DRAGGABLE CLOSING DUA / BLESSING LINE (Click-to-edit & Auto-collapse) */}
                    <div
                      onPointerDown={e => handleStartDragCompElement('dua', e)}
                      style={{
                        display: !compClosingDua.trim() ? 'none' : 'block',
                        transform: `translate3d(${compElementOffsets.dua.x}px, ${compElementOffsets.dua.y}px, 0)`,
                        touchAction: 'none',
                        cursor: compDraggingElement === 'dua' ? 'grabbing' : 'grab',
                        zIndex: compSelectedElement === 'dua' ? 30 : 12
                      }}
                      className={`w-full pt-1 rounded-xl transition-shadow ${
                        compSelectedElement === 'dua' && !isExportingCompetitionPng
                          ? 'ring-2 ring-amber-500/80'
                          : 'hover:ring-1 hover:ring-amber-400/50'
                      }`}
                    >
                      <p
                        contentEditable
                        suppressContentEditableWarning
                        onInput={e => {
                          if (!(e.currentTarget.textContent || '').trim()) {
                            setCompClosingDua('');
                          }
                        }}
                        onBlur={e => setCompClosingDua((e.currentTarget.textContent || '').trim())}
                        style={{
                          display: !compClosingDua.trim() ? 'none' : 'inline-block',
                          fontSize: `${Math.round(12.5 * compFontScale)}px`,
                          color: compDuaTextColor
                        }}
                        className="font-bold outline-hidden hover:bg-black/5 rounded-lg px-2 py-0.5 cursor-text text-center"
                      >
                        {compClosingDua}
                      </p>
                    </div>

                    {/* 8 & 9. BOTTOM OPPOSITE SIGNATURES ("قائدة المقرأة" on Right, "المشرفة" on Left) */}
                    {(compLeaderLabel.trim() ||
                      compLeaderName.trim() ||
                      compSupervisorLabel.trim() ||
                      compSupervisorName.trim()) && (
                      <div className="w-full pt-2 flex items-start justify-between gap-4 px-3">
                        {/* Right Signature Block: قائدة المقرأة */}
                        <div
                          onPointerDown={e => handleStartDragCompElement('leaderSig', e)}
                          style={{
                            display:
                              !compLeaderLabel.trim() && !compLeaderName.trim()
                                ? 'none'
                                : 'flex',
                            transform: `translate3d(${compElementOffsets.leaderSig.x}px, ${compElementOffsets.leaderSig.y}px, 0)`,
                            touchAction: 'none',
                            cursor: compDraggingElement === 'leaderSig' ? 'grabbing' : 'grab',
                            zIndex: compSelectedElement === 'leaderSig' ? 30 : 15
                          }}
                          className={`group flex-col items-center justify-center text-center px-3 py-1 rounded-xl transition-shadow relative ${
                            compSelectedElement === 'leaderSig' && !isExportingCompetitionPng
                              ? 'ring-2 ring-amber-500/80 bg-amber-50/20'
                              : 'hover:ring-1 hover:ring-amber-400/50'
                          }`}
                        >
                          {/* Floating Signature Font Size Mini Toolbar (Excluded from PNG export) */}
                          <div
                            data-export-ignore="true"
                            data-html2canvas-ignore="true"
                            data-no-drag="true"
                            className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-stone-900/90 text-white px-2 py-0.5 rounded-full text-[9px] shadow-md whitespace-nowrap transition z-40"
                          >
                            <span>✋ اسحبي</span>
                            <button
                              type="button"
                              onClick={() =>
                                setCompSignatureFontSize(prev => Math.min(20, Number((prev + 0.5).toFixed(1))))
                              }
                              className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                              title="تكبير خط التوقيع"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCompSignatureFontSize(prev => Math.max(8, Number((prev - 0.5).toFixed(1))))
                              }
                              className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                              title="تصغير خط التوقيع"
                            >
                              -
                            </button>
                          </div>

                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={e => {
                              if (!(e.currentTarget.textContent || '').trim()) {
                                setCompLeaderLabel('');
                              }
                            }}
                            onBlur={e => setCompLeaderLabel((e.currentTarget.textContent || '').trim())}
                            style={{
                              display: !compLeaderLabel.trim() ? 'none' : 'block',
                              fontSize: `${Math.round(compSignatureFontSize * 0.92)}px`,
                              color: compSignatureTextColor
                            }}
                            className="font-bold opacity-85 outline-hidden hover:bg-black/5 rounded-md px-1.5 cursor-text whitespace-nowrap"
                          >
                            {compLeaderLabel}
                          </div>

                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={e => {
                              if (!(e.currentTarget.textContent || '').trim()) {
                                setCompLeaderName('');
                              }
                            }}
                            onBlur={e => setCompLeaderName((e.currentTarget.textContent || '').trim())}
                            style={{
                              display: !compLeaderName.trim() ? 'none' : 'block',
                              fontSize: `${Math.round(compSignatureFontSize * 1.05)}px`,
                              color: compSignatureTextColor
                            }}
                            className="font-extrabold outline-hidden hover:bg-black/5 rounded-md px-1.5 cursor-text whitespace-nowrap mt-0.5"
                          >
                            {compLeaderName}
                          </div>
                        </div>

                        {/* Left Signature Block: المشرفة */}
                        <div
                          onPointerDown={e => handleStartDragCompElement('supervisorSig', e)}
                          style={{
                            display:
                              !compSupervisorLabel.trim() && !compSupervisorName.trim()
                                ? 'none'
                                : 'flex',
                            transform: `translate3d(${compElementOffsets.supervisorSig.x}px, ${compElementOffsets.supervisorSig.y}px, 0)`,
                            touchAction: 'none',
                            cursor: compDraggingElement === 'supervisorSig' ? 'grabbing' : 'grab',
                            zIndex: compSelectedElement === 'supervisorSig' ? 30 : 15
                          }}
                          className={`group flex-col items-center justify-center text-center px-3 py-1 rounded-xl transition-shadow relative ${
                            compSelectedElement === 'supervisorSig' && !isExportingCompetitionPng
                              ? 'ring-2 ring-amber-500/80 bg-amber-50/20'
                              : 'hover:ring-1 hover:ring-amber-400/50'
                          }`}
                        >
                          {/* Floating Signature Font Size Mini Toolbar (Excluded from PNG export) */}
                          <div
                            data-export-ignore="true"
                            data-html2canvas-ignore="true"
                            data-no-drag="true"
                            className="opacity-0 group-hover:opacity-100 absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-stone-900/90 text-white px-2 py-0.5 rounded-full text-[9px] shadow-md whitespace-nowrap transition z-40"
                          >
                            <span>✋ اسحبي</span>
                            <button
                              type="button"
                              onClick={() =>
                                setCompSignatureFontSize(prev => Math.min(20, Number((prev + 0.5).toFixed(1))))
                              }
                              className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                              title="تكبير خط التوقيع"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCompSignatureFontSize(prev => Math.max(8, Number((prev - 0.5).toFixed(1))))
                              }
                              className="px-1 hover:text-amber-300 font-bold cursor-pointer"
                              title="تصغير خط التوقيع"
                            >
                              -
                            </button>
                          </div>

                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={e => {
                              if (!(e.currentTarget.textContent || '').trim()) {
                                setCompSupervisorLabel('');
                              }
                            }}
                            onBlur={e => setCompSupervisorLabel((e.currentTarget.textContent || '').trim())}
                            style={{
                              display: !compSupervisorLabel.trim() ? 'none' : 'block',
                              fontSize: `${Math.round(compSignatureFontSize * 0.92)}px`,
                              color: compSignatureTextColor
                            }}
                            className="font-bold opacity-85 outline-hidden hover:bg-black/5 rounded-md px-1.5 cursor-text whitespace-nowrap"
                          >
                            {compSupervisorLabel}
                          </div>

                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onInput={e => {
                              if (!(e.currentTarget.textContent || '').trim()) {
                                setCompSupervisorName('');
                              }
                            }}
                            onBlur={e => setCompSupervisorName((e.currentTarget.textContent || '').trim())}
                            style={{
                              display: !compSupervisorName.trim() ? 'none' : 'block',
                              fontSize: `${Math.round(compSignatureFontSize * 1.05)}px`,
                              color: compSignatureTextColor
                            }}
                            className="font-extrabold outline-hidden hover:bg-black/5 rounded-md px-1.5 cursor-text whitespace-nowrap mt-0.5"
                          >
                            {compSupervisorName}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-3xl p-8 text-center text-stone-500 text-sm font-bold shadow-xl">
                لا توجد حلقات نشطة حالياً للمقارنة.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Saqaa Al-Ghaym Archive Choice Modal ("سرد ذاتي" vs "منقطعة") */}
      {archiveChoiceStudent && (
        <div className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in" dir="rtl">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-[#E2D5CC] space-y-4 text-right">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#FAF6F2] border border-[#E2D5CC] text-theme-primary flex items-center justify-center">
                  <Archive className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm font-quran">نقل الطالبة للأرشيف (سقاء الغيم)</h3>
                  <p className="text-[11px] text-stone-500">{archiveChoiceStudent.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArchiveChoiceStudent(null)}
                className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              حدّدي حالة الأرشفة المناسبة للطالبة مع حفظ 100% من سجلاتها وملف إنجازها:
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  const target = archiveChoiceStudent;
                  setArchiveChoiceStudent(null);
                  await archiveStudent(target.id, 'سرد ذاتي (سقاء الغيم) — متابعة ذاتية مع حفظ كامل السجلات');
                }}
                className="w-full p-3.5 rounded-2xl bg-theme-primary hover:bg-theme-primary-hover text-white text-right transition shadow-xs cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-xs">سرد ذاتي</div>
                  <div className="text-[11px] text-white/85 mt-0.5">تستمر في المراجعة الذاتية وتُحفظ سجلاتها منفصلة عن المنقطعات</div>
                </div>
                <ClipboardCheck className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  const target = archiveChoiceStudent;
                  setArchiveChoiceStudent(null);
                  await archiveStudent(
                    target.id,
                    target.missedCount && target.missedCount >= 2
                      ? `فقدت بطاقتين بدون عذر (${target.missedCount}) — منقطعة`
                      : 'نقل يدوي إلى قسم المؤرشفات (منقطعة)'
                  );
                }}
                className="w-full p-3.5 rounded-2xl bg-[#FDF6F2] hover:bg-[#F5E7DF] text-theme-primary border border-[#E5C3B3] text-right transition cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-xs">منقطعة (فقدت بطاقتين بدون عذر)</div>
                  <div className="text-[11px] text-stone-600 mt-0.5">نقل كطالبة منقطعة عن المسار</div>
                </div>
                <AlertTriangle className="w-4 h-4 shrink-0 text-theme-primary" />
              </button>
            </div>
          </div>
        </div>
      )}

      <SaqaaWarningModal
        target={warningModalTarget}
        onClose={() => setWarningModalTarget(null)}
        showToast={showToast}
      />

    </div>
  );
};
