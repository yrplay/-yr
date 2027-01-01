import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Trophy, Plus, Edit, Pencil, Trash2, HeartHandshake, CheckCircle2,
  Calendar, Clock, Star, Users, Award, Shield, FileText, ChevronLeft,
  Printer, X, AlertCircle, UsersRound, ClipboardCheck, ScrollText, ArrowLeftRight,
  Archive, RotateCcw, Flame, Sparkles, XCircle
} from 'lucide-react';
import {
  Challenge,
  ChallengeType,
  hasFullAccess,
  StudentChallengeSubmission,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  isMishkatTrack,
  isSaqaaTrack,
  deduplicateStudentsByName
} from '../types';
import { formatHijriDate, formatHijriShort, formatHijriDateTime, getHijriParts, getTodayISO, HijriDateNavigationBar, parseDateInput } from '../utils/hijriDate';
import {
  normalizeActiveTrackId,
  getTrackScopedChallenges,
  studentBelongsToTrack,
  resolveStudentTrackId
} from '../services/trackScope';
import { RafiqatAlUnsModule } from '../components/RafiqatAlUnsModule';
import {
  getChallengeEffectiveCap,
  isActiveNonArchivedCircle,
  isStrictMishkatTrackId,
  isStudentEnrolledInMonth
} from '../utils/rafiqatAlUns';

export const ChallengesView: React.FC = () => {
  const {
    challenges, studentChallengeSubmissions, students, circles, tracks,
    createChallenge, updateChallenge, archiveChallenge, restoreChallenge, deleteChallenge,
    saveChallengeSubmission, toggleChallengeEarlyAchievement, toggleChallengeWeeklyStar,
    currentUser, users, quickModalAction, clearQuickModal, settings, updateSettings, isPrivacyMode,
    attendanceRecords, allStudentScores, selectedTrackId, selectedDate, setSelectedDate
  } = useApp();

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);

  const selectedTrackObj = React.useMemo(
    () => (activeTrackId ? tracks.find(t => t.id === activeTrackId) || null : null),
    [tracks, activeTrackId]
  );
  const isMishkatMode = isMishkatTrack(selectedTrackObj);
  const isSaqaaMode = isSaqaaTrack(selectedTrackObj);

  const resolveChallengeThursdayISO = React.useCallback((baseIso?: string): string => {
    const fallback = baseIso || getTodayISO();
    const parsed = parseDateInput(fallback);
    if (!parsed) return fallback;
    if (parsed.getDay() === 4) return fallback;
    const diffToThursday = 4 - parsed.getDay();
    parsed.setDate(parsed.getDate() + diffToThursday);
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const [challengeDate, setChallengeDate] = useState<string>(() =>
    isSaqaaTrack(selectedTrackObj) ? (selectedDate || getTodayISO()) : resolveChallengeThursdayISO(selectedDate || getTodayISO())
  );

  React.useEffect(() => {
    if (selectedDate) {
      setChallengeDate(isSaqaaMode ? selectedDate : resolveChallengeThursdayISO(selectedDate));
    }
  }, [selectedDate, isSaqaaMode, resolveChallengeThursdayISO]);

  const handleChallengeDateChange = (newDate: string) => {
    setChallengeDate(newDate);
    setSelectedDate(newDate);
  };

  const getChallengeTypeMeta = (type?: ChallengeType) => {
    switch (type) {
      case 'daily':
        return { label: 'يومي', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      case 'group_competitive':
        return { label: 'تنافسي بين المجموعات', badgeClass: 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]' };
      case 'individual_competitive':
        return { label: 'فردي بين الطالبات', badgeClass: 'bg-[#FAF0F3] text-[#8E5364] border-[#8E5364]/25' };
      case 'grand_revision':
        return { label: 'المراجعة الكبرى', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
      case 'custom':
        return { label: 'تحدٍ مخصص', badgeClass: 'bg-stone-100 text-stone-700 border-stone-200' };
      case 'thursday_challenge':
      default:
        return { label: 'تحدي الخميس', badgeClass: 'bg-stone-100 text-stone-700 border-stone-200' };
    }
  };

  const availableChallenges = React.useMemo(
    () => getTrackScopedChallenges({ challenges, circles, activeTrackId }),
    [challenges, activeTrackId, circles]
  );

  const activeChallenges = React.useMemo(
    () => availableChallenges.filter(ch => !ch.archived && !ch.isArchived && ch.status !== 'archived'),
    [availableChallenges]
  );

  const archivedChallenges = React.useMemo(
    () => availableChallenges.filter(ch => Boolean(ch.archived || ch.isArchived || ch.status === 'archived')),
    [availableChallenges]
  );

  const [activeTab, setActiveTab] = useState<'thursday' | 'archived' | 'peer_review' | 'rafiqat'>('thursday');

  React.useEffect(() => {
    if (!isMishkatMode && activeTab === 'rafiqat') {
      setActiveTab('thursday');
    }
  }, [isMishkatMode, activeTab]);

  const displayedChallenges = React.useMemo(
    () => (activeTab === 'archived' ? archivedChallenges : activeChallenges),
    [activeTab, activeChallenges, archivedChallenges]
  );

  const [selectedChallengeId, setSelectedChallengeId] = useState<string>(
    activeChallenges[0]?.id || availableChallenges[0]?.id || ''
  );

  React.useEffect(() => {
    if (displayedChallenges.length === 0) {
      if (selectedChallengeId !== '') setSelectedChallengeId('');
      return;
    }
    if (!displayedChallenges.some(c => c.id === selectedChallengeId)) {
      setSelectedChallengeId(displayedChallenges[0].id);
    }
  }, [displayedChallenges, selectedChallengeId]);

  // حالة فلترة وبحث الإنجاز المبكر
  const [earlySearchQuery, setEarlySearchQuery] = useState('');
  const [earlyCircleFilter, setEarlyCircleFilter] = useState('all');
  const [earlyStatusFilter, setEarlyStatusFilter] = useState<'all' | 'awarded' | 'pending'>('all');

  // Modals state
  const [challengeModalOpen, setChallengeModalOpen] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState<Challenge | null>(null);

  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [evalStudent, setEvalStudent] = useState<any>(null);

  // كشف سجل الثنائيات المعتمد
  const [selectedPairRecord, setSelectedPairRecord] = useState<{
    student: any;
    partner: any;
    sub: StudentChallengeSubmission | null;
  } | null>(null);

  // حالة تعديل وإضافة وحذف مهام ونقاط التحدي
  const [isEditingEvalTasks, setIsEditingEvalTasks] = useState(false);
  const [editableTasks, setEditableTasks] = useState<{ id: string; name: string; maxPoints: number }[]>([]);

  // Automatically open modal when quickModalAction is triggered
  React.useEffect(() => {
    if (quickModalAction?.type === 'challenge') {
      handleOpenChallengeModal();
      clearQuickModal();
    }
  }, [quickModalAction]);

  // Challenge Form State
  const [challengeForm, setChallengeForm] = useState({
    title: '',
    type: 'thursday_challenge' as ChallengeType,
    description: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    startTime: '16:00',
    endTime: '20:00',
    requiredSurahs: '',
    repetitionRequirements: '',
    completionConditions: '',
    dueDateDescription: 'الخميس قبل الساعة ٨:٠٠ مساءً',
    maxTotalPoints: 10,
    earlyPrepPoints: 2,
    includesPeerReview: true,
    targetGroupNames: [] as string[],
    tasks: [
      { id: 't-1', name: 'الاستماع المجود للمقرر مرتين', maxPoints: 2 },
      { id: 't-2', name: 'التكرار الفردي المتقن غيباً ٥ مرات', maxPoints: 2 },
      { id: 't-3', name: 'المراجعة الثنائية والتسميع المتبادل مع الرفيقة', maxPoints: 4 },
      { id: 't-4', name: 'التحضير المبكر وإرسال بطاقة الإنجاز', maxPoints: 2 }
    ]
  });

  // Submission Evaluation Form State (including Peer Review rubric)
  const [subForm, setSubForm] = useState({
    completionStatus: 'completed' as 'completed' | 'not_completed',
    earlyPrepPointsEarned: 2,
    weeklyStarAwarded: true,
    tasksCompleted: [] as { taskId: string, completed: boolean, earnedPoints: number }[],
    peerReviewEvaluation: {
      jointRevisionCompleted: true,
      commitmentScore: 2,
      detectedErrorsScore: 2,
      correctionScore: 1,
      collaborationScore: 1,
      onTimeScore: 2,
      totalEarned: 8,
      notes: ''
    },
    totalPointsEarned: 10,
    teacherNotes: ''
  });

  // Delete Challenge Modal State
  const [challengeToDelete, setChallengeToDelete] = useState<{ id: string; title: string } | null>(null);
  const [cannotDeleteNotice, setCannotDeleteNotice] = useState(false);

  const currentChallenge =
    displayedChallenges.find(c => c.id === selectedChallengeId) ||
    displayedChallenges[0] ||
    activeChallenges[0] ||
    availableChallenges[0];

  const isViewingArchivedChallenge = Boolean(
    activeTab === 'archived' || currentChallenge?.isArchived || currentChallenge?.status === 'archived'
  );

  const mishkatArchivedBatchIds = React.useMemo(
    () => new Set((settings?.mishkatBatches || []).filter(b => b.status === 'archived').map(b => b.id)),
    [settings?.mishkatBatches]
  );

  const selectedHijriMonthKey = React.useMemo(() => {
    try {
      const p = getHijriParts(challengeDate || getTodayISO());
      return `${p.year}-${String(p.month).padStart(2, '0')}`;
    } catch {
      const p = getHijriParts(getTodayISO());
      return `${p.year}-${String(p.month).padStart(2, '0')}`;
    }
  }, [challengeDate]);

  const trackCircles = React.useMemo(() => {
    const trackById = new Map(tracks.map(t => [t.id, t]));
    return (circles || []).filter(c => {
      if (!isActiveNonArchivedCircle(c, mishkatArchivedBatchIds)) return false;
      const parentTrack = c.trackId ? trackById.get(c.trackId) : undefined;
      if (parentTrack?.isArchived) return false;

      if (isMishkatMode) {
        if (parentTrack && isSaqaaTrack(parentTrack)) return false;
        return isStrictMishkatTrackId(c.trackId, tracks) || c.trackId === activeTrackId;
      }

      if (isSaqaaMode) {
        if (parentTrack && isMishkatTrack(parentTrack)) return false;
        return c.trackId === activeTrackId;
      }

      return !activeTrackId || c.trackId === activeTrackId;
    });
  }, [circles, tracks, mishkatArchivedBatchIds, isMishkatMode, isSaqaaMode, activeTrackId]);

  const activeCircleIds = React.useMemo(
    () => new Set(trackCircles.map(c => c.id)),
    [trackCircles]
  );

  const activeStudents = React.useMemo(() => {
    const trackById = new Map(tracks.map(t => [t.id, t]));
    const filtered = (students || []).filter(s => {
      if (!s) return false;
      // 1. Strict track isolation
      if (!studentBelongsToTrack(s, circles, activeTrackId)) return false;
      const resolvedTid = resolveStudentTrackId(s, circles);
      const stTrack = resolvedTid ? trackById.get(resolvedTid) : undefined;
      if (isMishkatMode) {
        if (stTrack && isSaqaaTrack(stTrack)) return false;
        if (!isStrictMishkatTrackId(resolvedTid, tracks) && resolvedTid !== activeTrackId) {
          return false;
        }
      } else if (isSaqaaMode) {
        if (stTrack && isMishkatTrack(stTrack)) return false;
      }

      // 2. Must belong to an active (non-archived) circle in the active track
      if (!s.circleId || !activeCircleIds.has(s.circleId)) return false;

      // 3. Strictly active student only (exclude archived, suspended, dropped, transferred, inactive)
      if (s.status !== 'active') return false;
      if (s.archived === true) return false;
      if (typeof s.archivedAt === 'string' ? s.archivedAt.trim().length > 0 : Boolean(s.archivedAt)) {
        return false;
      }
      if (isMishkatMode && isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches)) {
        return false;
      }
      if (isStudentEffectivelyArchived(s, circles, tracks)) return false;

      // 4. Enrolled on or before the selected Hijri month
      if (!isStudentEnrolledInMonth(s, selectedHijriMonthKey)) return false;

      return true;
    });
    return deduplicateStudentsByName(filtered);
  }, [
    students,
    circles,
    tracks,
    activeTrackId,
    activeCircleIds,
    selectedHijriMonthKey,
    isMishkatMode,
    isSaqaaMode,
    settings?.mishkatBatches
  ]);

  const effectiveCircleFilter = earlyCircleFilter !== 'all' && trackCircles.some(c => c.id === earlyCircleFilter)
    ? earlyCircleFilter
    : 'all';

  const isEarlyAwardedForStudent = (studentId: string) => {
    const sub = studentChallengeSubmissions.find(
      c => c.challengeId === currentChallenge?.id && c.studentId === studentId
    );
    return (sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted;
  };

  const isWeeklyStarForStudent = (studentId: string) => {
    const sub = studentChallengeSubmissions.find(
      c => c.challengeId === currentChallenge?.id && c.studentId === studentId
    );
    if (sub?.weeklyStarAwarded !== undefined) {
      return sub.weeklyStarAwarded;
    }
    return allStudentScores[studentId]?.hasWeeklyStar ?? true;
  };

  const awardedEarlyCount = activeStudents.filter(s => isEarlyAwardedForStudent(s.id)).length;

  const circleScopedStudents = activeStudents.filter(student => {
    if (effectiveCircleFilter !== 'all' && student.circleId !== effectiveCircleFilter) return false;
    return true;
  });

  const circleAwardedCount = circleScopedStudents.filter(s => isEarlyAwardedForStudent(s.id)).length;
  const circleWeeklyStarCount = circleScopedStudents.filter(s => isWeeklyStarForStudent(s.id)).length;
  const circlePendingCount = circleScopedStudents.length - circleAwardedCount;

  const filteredEarlyStudents = circleScopedStudents.filter(student => {
    const isAwarded = isEarlyAwardedForStudent(student.id);
    if (earlyStatusFilter === 'awarded' && !isAwarded) return false;
    if (earlyStatusFilter === 'pending' && isAwarded) return false;
    if (earlySearchQuery.trim()) {
      const q = earlySearchQuery.trim().toLowerCase();
      const matchName = student.name.toLowerCase().includes(q);
      const matchCode = (student.code || '').toLowerCase().includes(q);
      const matchPartner = (student.partnerStudentName || '').toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchPartner) return false;
    }
    return true;
  });

  const handleDeleteChallenge = (challengeId: string, challengeTitle: string) => {
    if (!isSaqaaMode && challenges.length <= 1) {
      setCannotDeleteNotice(true);
      return;
    }
    setChallengeToDelete({ id: challengeId, title: challengeTitle });
  };

  const confirmDeleteChallenge = async () => {
    if (!challengeToDelete) return;
    const targetId = challengeToDelete.id;
    setChallengeToDelete(null);
    await deleteChallenge(targetId);
    const remaining = challenges.filter(c => c.id !== targetId);
    if (remaining.length > 0) {
      setSelectedChallengeId(remaining[0].id);
    }
  };

  const handleOpenChallengeModal = (challenge?: Challenge) => {
    if (challenge) {
      setEditingChallenge(challenge);
      setChallengeForm({
        title: challenge.title,
        type: challenge.type,
        description: challenge.description,
        startDate: challenge.startDate,
        endDate: challenge.endDate,
        startTime: challenge.startTime || '16:00',
        endTime: challenge.endTime || '20:00',
        requiredSurahs: challenge.requiredSurahs,
        repetitionRequirements: challenge.repetitionRequirements,
        completionConditions: challenge.completionConditions,
        dueDateDescription: challenge.dueDateDescription,
        maxTotalPoints: challenge.maxTotalPoints,
        earlyPrepPoints: challenge.earlyPrepPoints,
        includesPeerReview: challenge.includesPeerReview ?? true,
        targetGroupNames: challenge.targetGroupNames || trackCircles.map(c => c.name),
        tasks: (challenge.tasks || []).map((t: any) => ({
          id: t.id,
          name: t.name || t.title || '',
          maxPoints: t.maxPoints ?? t.points ?? 2
        }))
      });
    } else {
      setEditingChallenge(null);
      const todayIso = getTodayISO();
      setChallengeForm({
        title: isSaqaaMode ? 'تحدي سقاء الغيم الجديد' : 'تحدي الخميس القرآني الجديد',
        type: isSaqaaMode ? 'daily' : 'thursday_challenge',
        description: isSaqaaMode
          ? 'تحدي تحفيزي مرن لرفع الإنجاز والالتزام بالخطة القرآنية.'
          : 'تحدي تمكيني لتثبيت المحفوظ وإتقان الترتيل والمراجعة الثنائية مع الرفيقة.',
        startDate: todayIso,
        endDate: todayIso,
        startTime: '16:00',
        endTime: '20:00',
        requiredSurahs: isSaqaaMode ? 'مقرر الحفظ اليومي والأسبوعي' : 'سورة البقرة: مقرر الأسبوع',
        repetitionRequirements: isSaqaaMode ? 'إنجاز البطاقة اليومية والمراجعة المتقنة' : 'الاستماع مرتين + التكرار ٥ مرات غيباً',
        completionConditions: isSaqaaMode ? 'توثيق الإنجاز حسب نوع التحدي (يومي / مجموعات / فردي)' : 'إتمام السماع والتكرار والتسميع للرفيقة وتدوين الأخطاء',
        dueDateDescription: isSaqaaMode ? 'مفتوح ومرن حسب التحدي' : 'الخميس قبل الساعة ٨:٠٠ مساءً',
        maxTotalPoints: 10,
        earlyPrepPoints: 2,
        includesPeerReview: !isSaqaaMode,
        targetGroupNames: trackCircles.map(c => c.name),
        tasks: isSaqaaMode
          ? [
              { id: 't-1', name: 'إتمام البطاقة اليومية في الوقت المحدد', maxPoints: 4 },
              { id: 't-2', name: 'الإنجاز المبكر (٥ فجراً – ٥ عصراً)', maxPoints: 3 },
              { id: 't-3', name: 'جودة الإتقان في التسميع والمراجعة', maxPoints: 3 }
            ]
          : [
              { id: 't-1', name: 'الاستماع المجود للمقرر مرتين', maxPoints: 2 },
              { id: 't-2', name: 'التكرار الفردي المتقن غيباً ٥ مرات', maxPoints: 2 },
              { id: 't-3', name: 'المراجعة الثنائية والتسميع المتبادل مع الرفيقة', maxPoints: 4 },
              { id: 't-4', name: 'التحضير المبكر وإرسال بطاقة الإنجاز', maxPoints: 2 }
            ]
      });
    }
    setChallengeModalOpen(true);
  };

  const handleSaveChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeForm.title.trim()) return;
    const tasksSum = (challengeForm.tasks || []).reduce(
      (sum, t) => sum + Math.max(0, Number(t.maxPoints ?? 0)),
      0
    );
    const isThu = challengeForm.type === 'thursday_challenge';
    const computedMax = tasksSum > 0 ? (isThu ? Math.min(60, tasksSum) : tasksSum) : (isThu ? Math.min(60, challengeForm.maxTotalPoints || 10) : challengeForm.maxTotalPoints || 10);
    const earlyTask = (challengeForm.tasks || []).find(t =>
      String(t.name || '').includes('تحضير مبكر') || String(t.name || '').includes('التحضير المبكر')
    );
    const payload = {
      ...challengeForm,
      maxTotalPoints: computedMax,
      ...(earlyTask ? { earlyPrepPoints: Number(earlyTask.maxPoints ?? challengeForm.earlyPrepPoints) } : {}),
      targetGroupNames: challengeForm.type === 'group_competitive' ? challengeForm.targetGroupNames : []
    };
    if (editingChallenge) {
      await updateChallenge(editingChallenge.id, payload);
      setSelectedChallengeId(editingChallenge.id);
    } else {
      const created = await createChallenge({
        ...payload,
        trackId: activeTrackId || currentChallenge?.trackId || tracks[0]?.id || 't-1'
      });
      if (created?.id) {
        setSelectedChallengeId(created.id);
      }
    }
    setActiveTab('thursday');
    setChallengeModalOpen(false);
  };

  const handleOpenEvalModal = (student: any) => {
    setEvalStudent(student);
    const existing = studentChallengeSubmissions.find(
      s => s.challengeId === currentChallenge?.id && s.studentId === student.id
    );

    const challengeTasks = currentChallenge?.tasks || [];

    const autoQualifiedWeeklyStar = allStudentScores[student.id]?.hasWeeklyStar ?? true;

    if (existing) {
      const existingIsNotCompleted = existing.status === 'not_completed';
      const normalizedTasks = challengeTasks.map((t: any) => {
        const found = (existing.tasksCompleted || []).find((et: any) => et.taskId === t.id);
        const maxPts = Number(t.maxPoints ?? t.points ?? 2);
        return {
          taskId: t.id,
          completed: existingIsNotCompleted ? false : (found ? !!found.completed : true),
          earnedPoints: maxPts
        };
      });
      setSubForm({
        completionStatus: existingIsNotCompleted ? 'not_completed' : 'completed',
        earlyPrepPointsEarned: existingIsNotCompleted ? 0 : (existing.earlyPrepPointsEarned || 0),
        weeklyStarAwarded: existing.weeklyStarAwarded !== undefined ? existing.weeklyStarAwarded : autoQualifiedWeeklyStar,
        tasksCompleted: normalizedTasks,
        peerReviewEvaluation: existing.peerReviewEvaluation || {
          jointRevisionCompleted: !existingIsNotCompleted,
          commitmentScore: existingIsNotCompleted ? 0 : 2,
          detectedErrorsScore: existingIsNotCompleted ? 0 : 2,
          correctionScore: existingIsNotCompleted ? 0 : 1,
          collaborationScore: existingIsNotCompleted ? 0 : 1,
          onTimeScore: existingIsNotCompleted ? 0 : 2,
          totalEarned: existingIsNotCompleted ? 0 : 8,
          notes: ''
        },
        totalPointsEarned: existingIsNotCompleted ? 0 : existing.totalPointsEarned,
        teacherNotes: existing.teacherNotes || ''
      });
    } else {
      const initialTasks = challengeTasks.map((t: any) => ({
        taskId: t.id,
        completed: true,
        earnedPoints: Number(t.maxPoints ?? t.points ?? 2)
      }));
      setSubForm({
        completionStatus: 'completed',
        earlyPrepPointsEarned: currentChallenge?.earlyPrepPoints || 2,
        weeklyStarAwarded: autoQualifiedWeeklyStar,
        tasksCompleted: initialTasks,
        peerReviewEvaluation: {
          jointRevisionCompleted: true,
          commitmentScore: 2,
          detectedErrorsScore: 2,
          correctionScore: 1,
          collaborationScore: 1,
          onTimeScore: 2,
          totalEarned: 8,
          notes: ''
        },
        totalPointsEarned: currentChallenge?.maxTotalPoints || 10,
        teacherNotes: ''
      });
    }
    setEvalModalOpen(true);
  };

  const handleSaveSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalStudent || !currentChallenge) return;

    const studentCircle = circles.find(c => c.id === evalStudent.circleId);
    const resolvedTrackId = evalStudent.trackId || studentCircle?.trackId || currentChallenge.trackId;
    const challengeHijriLabel = formatHijriDate(challengeDate, { includeWeekday: true });
    const isNotCompleted = subForm.completionStatus === 'not_completed';

    const challengeTasks = currentChallenge.tasks || [];
    let tasksSum = 0;
    let earlyPointsFromTask = 0;
    let peerRevisionDone = !isNotCompleted;

    const evaluatedTasks = challengeTasks.map((t: any) => {
      const found = subForm.tasksCompleted.find(st => st.taskId === t.id);
      const isCompleted = isNotCompleted ? false : (found ? !!found.completed : true);
      const pts = Number(t.maxPoints ?? t.points ?? 2);
      if (isCompleted) {
        tasksSum += pts;
      }
      const taskTitle = String(t.name || t.title || '');
      if (taskTitle.includes('المبكر') || taskTitle.includes('الإنجاز') || taskTitle.includes('التحضير')) {
        earlyPointsFromTask = isCompleted ? pts : 0;
      }
      if (taskTitle.includes('الرفيقة') || taskTitle.includes('الثنائية') || taskTitle.includes('المراجعة')) {
        peerRevisionDone = isCompleted;
      }
      return {
        taskId: t.id,
        completed: isCompleted,
        earnedPoints: isCompleted ? pts : 0
      };
    });

    const effectiveCap = getChallengeEffectiveCap(currentChallenge);
    const finalTotal = isNotCompleted ? 0 : Math.min(effectiveCap, tasksSum);

    await saveChallengeSubmission({
      challengeId: currentChallenge.id,
      studentId: evalStudent.id,
      trackId: resolvedTrackId,
      status: isNotCompleted ? 'not_completed' : 'completed',
      hijriDate: challengeDate,
      hijriDateLabel: challengeHijriLabel,
      partnerStudentId: evalStudent.partnerStudentId,
      partnerStudentName: evalStudent.partnerStudentName,
      tasksCompleted: evaluatedTasks,
      earlyPrepPointsEarned: isNotCompleted ? 0 : earlyPointsFromTask,
      earlyAchievementCompleted: !isNotCompleted && earlyPointsFromTask > 0,
      weeklyStarAwarded: subForm.weeklyStarAwarded,
      peerReviewEvaluation: {
        ...subForm.peerReviewEvaluation,
        jointRevisionCompleted: isNotCompleted ? false : peerRevisionDone,
        commitmentScore: isNotCompleted ? 0 : subForm.peerReviewEvaluation.commitmentScore,
        detectedErrorsScore: isNotCompleted ? 0 : subForm.peerReviewEvaluation.detectedErrorsScore,
        correctionScore: isNotCompleted ? 0 : subForm.peerReviewEvaluation.correctionScore,
        collaborationScore: isNotCompleted ? 0 : subForm.peerReviewEvaluation.collaborationScore,
        onTimeScore: isNotCompleted ? 0 : subForm.peerReviewEvaluation.onTimeScore,
        totalEarned: isNotCompleted ? 0 : Number(finalTotal.toFixed(1))
      },
      totalPointsEarned: Number(finalTotal.toFixed(1)),
      teacherNotes: subForm.teacherNotes
    });

    setEvalModalOpen(false);
  };

  return (
    <div className="space-y-6">

      {/* Header Bar with Integrated View-Switcher Tabs & Create Challenge Action */}
      <div className="flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-theme-primary shrink-0" />
          <h2 className="text-xl font-bold text-stone-900 font-quran">التحديات القرآنية والمراجعة الثنائية</h2>
        </div>

        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('thursday')}
            title="التحديات النشطة"
            aria-label="التحديات النشطة"
            className={`h-10 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-2xs active:scale-95 ${
              activeTab === 'thursday'
                ? 'bg-theme-primary text-white border border-theme-primary'
                : 'bg-white text-theme-primary hover:bg-stone-50 border border-stone-200'
            }`}
          >
            <Flame className={`w-4 h-4 shrink-0 ${activeTab === 'thursday' ? 'text-white' : 'text-theme-primary'}`} />
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
              activeTab === 'thursday'
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-600'
            }`}>
              {activeChallenges.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('archived')}
            title="التحديات المؤرشفة"
            aria-label="التحديات المؤرشفة"
            className={`h-10 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-2xs active:scale-95 ${
              activeTab === 'archived'
                ? 'bg-theme-primary text-white border border-theme-primary'
                : 'bg-white text-theme-primary hover:bg-stone-50 border border-stone-200'
            }`}
          >
            <Archive className={`w-4 h-4 shrink-0 ${activeTab === 'archived' ? 'text-white' : 'text-theme-primary'}`} />
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
              activeTab === 'archived'
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-600'
            }`}>
              {archivedChallenges.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('peer_review')}
            title="مصفوفة المراجعة الثنائية"
            aria-label="مصفوفة المراجعة الثنائية"
            className={`w-10 h-10 rounded-xl text-xs font-bold transition flex items-center justify-center cursor-pointer shrink-0 shadow-2xs active:scale-95 ${
              activeTab === 'peer_review'
                ? 'bg-theme-primary text-white border border-theme-primary'
                : 'bg-white text-theme-primary hover:bg-stone-50 border border-stone-200'
            }`}
          >
            <Users className={`w-4 h-4 shrink-0 ${activeTab === 'peer_review' ? 'text-white' : 'text-theme-primary'}`} />
          </button>

          {isMishkatMode && (
            <button
              type="button"
              onClick={() => setActiveTab('rafiqat')}
              title="تحدي رفيقتا الأُنس"
              aria-label="تحدي رفيقتا الأُنس"
              className={`h-10 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-2xs active:scale-95 ${
                activeTab === 'rafiqat'
                  ? 'bg-[#8E5364] text-white border border-[#8E5364]'
                  : 'bg-[#FBF3EE] text-[#8E5364] hover:bg-[#F5E7DF] border border-[#E5C9D0]'
              }`}
            >
              <HeartHandshake className={`w-4 h-4 shrink-0 ${activeTab === 'rafiqat' ? 'text-white' : 'text-[#8E5364]'}`} />
              <span className="hidden sm:inline">رفيقتا الأُنس</span>
            </button>
          )}

          <div className="h-6 w-px bg-stone-300/70 mx-1 shrink-0" />

          <button
            type="button"
            onClick={() => handleOpenChallengeModal()}
            title="إنشاء تحدٍ قرآني جديد"
            aria-label="إنشاء تحدٍ قرآني جديد"
            className="w-10 h-10 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* تحدي رفيقتا الأُنس — خاص بمسار مشكاة الغيم (مصدر بيانات موحّد مع تحديات الخميس) */}
      {isMishkatMode && activeTab === 'rafiqat' && (
        <RafiqatAlUnsModule
          trackId={activeTrackId || selectedTrackObj?.id || 't-1'}
          trackName={selectedTrackObj?.name || 'مشكاة الغيم'}
          tracks={tracks}
          allStudents={students}
          circles={circles}
          staffUsers={users}
          attendanceRecords={attendanceRecords || []}
          challenges={activeChallenges}
          selectedChallengeId={selectedChallengeId}
          onSelectChallenge={setSelectedChallengeId}
          studentChallengeSubmissions={studentChallengeSubmissions || []}
          onCreateChallenge={createChallenge}
          onUpdateChallenge={updateChallenge}
          onSaveChallengeSubmission={saveChallengeSubmission}
          settings={settings}
          defaultDate={challengeDate}
          isPrivacyMode={isPrivacyMode}
          canEditRules={hasFullAccess(currentUser) || Boolean(currentUser?.permissions?.canManageChallenges)}
          onUpdateSettings={updateSettings}
        />
      )}

      {/* Challenges List Selector (عرض التحديات النشطة أو المؤرشفة مع إمكانية الأرشفة والاستعادة والحذف والتعديل) */}
      {activeTab !== 'peer_review' && activeTab !== 'rafiqat' && (
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
            <div className="flex items-center gap-2">
              {activeTab === 'archived' ? (
                <Archive className="w-4 h-4 text-theme-primary" />
              ) : (
                <Trophy className="w-4 h-4 text-theme-primary" />
              )}
              <h3 className="font-bold text-stone-900 text-sm">
                {activeTab === 'archived'
                  ? `التحديات القرآنية المؤرشفة (${archivedChallenges.length})`
                  : `التحديات القرآنية النشطة للشهر الحالي (${activeChallenges.length})`}
              </h3>
            </div>
          </div>

          {displayedChallenges.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[#FAF6F2] border border-[#EFE8E2] text-stone-500 text-xs space-y-2">
              <Archive className="w-6 h-6 text-[#9A5643] mx-auto opacity-80" />
              <p className="font-bold text-stone-700">
                {activeTab === 'archived'
                  ? 'لا توجد تحديات مؤرشفة حالياً'
                  : 'لا توجد تحديات نشطة حالياً — يمكنك إنشاء تحدٍ جديد للشهر الحالي أو استعادة تحدٍ من الأرشيف'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {displayedChallenges.map(ch => {
                const isSelected = currentChallenge?.id === ch.id;
                const isArchivedCh = Boolean(ch.isArchived || ch.status === 'archived');
                const typeMeta = getChallengeTypeMeta(ch.type);
                return (
                  <div
                    key={ch.id}
                    onClick={() => setSelectedChallengeId(ch.id)}
                    className={`p-3.5 rounded-2xl border transition text-right cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-[#FAF2F4] border-[#8E5364] ring-2 ring-[#8E5364]/20 shadow-xs'
                        : 'bg-[#FCFAF8] border-stone-200 hover:border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                          <Star className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#9A5643] fill-[#9A5643]' : 'text-stone-400'}`} />
                          <span className={`font-bold text-xs truncate ${isSelected ? 'text-[#8E5364]' : 'text-stone-900'}`}>
                            {ch.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeMeta.badgeClass}`}>
                            {typeMeta.label}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            {ch.maxTotalPoints} نقاط
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] text-stone-500 space-y-1 mb-2">
                        <div className="truncate">
                          آلية ومقرر: <strong className="text-stone-700">{ch.requiredSurahs || 'غير محدد'}</strong>
                        </div>
                        <div className="text-[10px] text-stone-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-[#9A5643]" />
                          <span>{ch.dueDateDescription || formatHijriShort(ch.startDate)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-stone-200/60 mt-auto gap-1">
                      <span className={`text-[10px] font-bold inline-flex items-center gap-1 ${isSelected ? 'text-[#8E5364]' : 'text-stone-400'}`}>
                        {isSelected ? (
                          <>
                            <span>المحدد والمعروض حالياً</span>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          </>
                        ) : (
                          <span>انقري لاختياره</span>
                        )}
                      </span>

                      <div className="flex items-center gap-2 flex-nowrap" onClick={e => e.stopPropagation()}>
                        {isArchivedCh ? (
                          <button
                            type="button"
                            onClick={() => restoreChallenge(ch.id)}
                            className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            title="استعادة التحدي"
                            aria-label="استعادة التحدي"
                          >
                            <RotateCcw className="w-4 h-4 shrink-0" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => archiveChallenge(ch.id)}
                            className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            title="أرشفة التحدي"
                            aria-label="أرشفة التحدي"
                          >
                            <Archive className="w-4 h-4 shrink-0" />
                          </button>
                        )}
                        {hasFullAccess(currentUser) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenChallengeModal(ch)}
                              className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              title="تعديل هذا التحدي"
                              aria-label="تعديل هذا التحدي"
                            >
                              <Pencil className="w-4 h-4 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteChallenge(ch.id, ch.title)}
                              className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              title="حذف التحدي"
                              aria-label="حذف التحدي"
                            >
                              <Trash2 className="w-4 h-4 shrink-0" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Challenge Overview Card (معلومات وتفاصيل التحدي المختار) */}
      {currentChallenge && activeTab !== 'peer_review' && activeTab !== 'rafiqat' && displayedChallenges.length > 0 && (
        <div className="bg-white p-6 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Star className="w-5 h-5 text-[#9A5643] fill-[#9A5643] shrink-0" />
                <h3 className="text-base sm:text-lg font-bold text-stone-900">{currentChallenge.title}</h3>
                {(() => {
                  const activeTypeMeta = getChallengeTypeMeta(currentChallenge.type);
                  return (
                    <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${activeTypeMeta.badgeClass}`}>
                      {activeTypeMeta.label}
                    </span>
                  );
                })()}
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                  {currentChallenge.maxTotalPoints} نقاط
                </span>
                {currentChallenge.isArchived || currentChallenge.status === 'archived' ? (
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] font-bold border border-[#DFCEBF] inline-flex items-center gap-1">
                    <Archive className="w-3 h-3 text-[#9A5643]" />
                    <span>تحدٍ مؤرشف (سجلات محفوظة)</span>
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                    التحدي المختار المعروض حالياً
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-1">
                آلية التحدي والمقرر: <strong className="text-stone-800">{currentChallenge.requiredSurahs}</strong> • الموعد: <strong>{currentChallenge.dueDateDescription || (isSaqaaMode ? 'مرن ومفتوح' : 'الخميس')}</strong>
              </p>
            </div>

            <div className="flex items-center gap-2 flex-nowrap self-start sm:self-auto shrink-0">
              {currentChallenge.isArchived || currentChallenge.status === 'archived' ? (
                <button
                  type="button"
                  onClick={() => restoreChallenge(currentChallenge.id)}
                  className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                  title="استعادة التحدي"
                  aria-label="استعادة التحدي"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => archiveChallenge(currentChallenge.id)}
                  className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                  title="أرشفة التحدي"
                  aria-label="أرشفة التحدي"
                >
                  <Archive className="w-4 h-4 shrink-0" />
                </button>
              )}
              {hasFullAccess(currentUser) && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenChallengeModal(currentChallenge)}
                    className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                    title="تعديل هذا التحدي"
                    aria-label="تعديل هذا التحدي"
                  >
                    <Pencil className="w-4 h-4 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteChallenge(currentChallenge.id, currentChallenge.title)}
                    className="w-9 h-9 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                    title="حذف التحدي"
                    aria-label="حذف التحدي"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2]">
              <span className="font-bold text-stone-800 block mb-1">آلية التحدي والمقرر المطلوب:</span>
              <p className="text-stone-600 leading-relaxed text-[11px]">{currentChallenge.requiredSurahs || currentChallenge.description || 'حفظ وتثبيت المقرر الأسبوعي'}</p>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2]">
              <span className="font-bold text-stone-800 block mb-1">مقدار التكرار والاستماع:</span>
              <p className="text-stone-600 leading-relaxed text-[11px]">{currentChallenge.repetitionRequirements || 'الاستماع مرتين + التكرار ٥ مرات غيباً'}</p>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2]">
              <span className="font-bold text-stone-800 block mb-1">شروط إتمام التحدي وموعد التسليم:</span>
              <p className="text-stone-600 leading-relaxed text-[11px]">{currentChallenge.completionConditions || currentChallenge.dueDateDescription || 'الخميس قبل الساعة ٨:٠٠ مساءً'}</p>
            </div>
          </div>

          {/* Tasks & Points Summary */}
          {currentChallenge.tasks && currentChallenge.tasks.length > 0 && (
            <div className="pt-2 border-t border-stone-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-stone-700">مهام ونقاط هذا التحدي ({currentChallenge.tasks.length}):</span>
                {hasFullAccess(currentUser) && (
                  <button
                    type="button"
                    onClick={() => handleOpenChallengeModal(currentChallenge)}
                    className="text-[11px] font-bold text-[#8E5364] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Edit className="w-3 h-3" />
                    <span>تعديل المهام والنقاط</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {currentChallenge.tasks.map((task: any, idx: number) => (
                  <span
                    key={task.id || idx}
                    className="px-2.5 py-1 rounded-xl bg-stone-50 border border-stone-200 text-[11px] font-medium text-stone-700 flex items-center gap-1.5"
                  >
                    <span>{task.name || task.title}</span>
                    <strong className="text-[#8E5364] font-bold bg-white px-1.5 py-0.5 rounded-md border border-stone-200">
                      {task.maxPoints ?? task.points ?? 2} نقاط
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Roster & Evaluation Table for Challenge (Permanent Clean Table View with Integrated Filters) */}
      {activeTab !== 'rafiqat' && (activeTab !== 'peer_review' ? (
        <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xs overflow-hidden">
          {/* Header & Live Summary */}
          <div className="p-4 sm:p-5 border-b border-stone-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-bold text-stone-900 text-sm sm:text-base font-quran">
                  {isSaqaaMode ? 'سجل نتائج الطالبات في التحديات القرآنية' : 'سجل نتائج الطالبات في التحدي والمراجعة الثنائية'}
                </h4>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1">
                  <span>الإنجاز المبكر +{currentChallenge?.earlyPrepPoints || 2} نقاط</span>
                  <Star className="w-3 h-3 text-[#9A5643] fill-[#9A5643]" />
                </span>
                {!isSaqaaMode && (
                  <span className="text-xs text-[#8E5364] font-semibold">
                    • المراجعة الثنائية جزء مدمج داخل التحدي
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-1">
                {isSaqaaMode
                  ? `عند رصد نتيجة التحدي أو منح (+${currentChallenge?.earlyPrepPoints || 2} نقاط) للإنجاز المبكر، يتم تحديث سجل الطالبة ومزامنته مباشرة حسب تاريخ التحدي المختار.`
                  : `عند رصد نتيجة التحدي أو منح (+${currentChallenge?.earlyPrepPoints || 2} نقاط) للإنجاز المبكر، يتم تسجيل الطالبة «حاضرة» تلقائياً في كشف حضور الخميس دون الحاجة لتكرار الرصد في سجل التسميع اليومي.`}
              </p>
            </div>

            {/* Live Early Achievement & Weekly Star Counter Pill */}
            <div className="flex flex-wrap items-center gap-2 bg-[#FAF6F2] px-3 py-2 rounded-2xl border border-[#EFE8E2] self-start lg:self-auto shrink-0">
              <div className="text-center px-2.5 border-l border-stone-200">
                <div className="text-[10px] text-stone-500 font-medium inline-flex items-center gap-1">
                  <span>نجمة الانضباط الأسبوعي</span>
                  <Star className="w-2.5 h-2.5 text-[#9A5643] fill-[#9A5643]" />
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-amber-700">
                  {circleWeeklyStarCount} <span className="text-[10px] text-stone-400 font-normal">/ {circleScopedStudents.length}</span>
                </div>
              </div>
              <div className="text-center px-2.5 border-l border-stone-200">
                <div className="text-[10px] text-stone-500 font-medium">المنجزات مبكراً</div>
                <div className="text-xs sm:text-sm font-extrabold text-emerald-700">
                  {circleAwardedCount} <span className="text-[10px] text-stone-400 font-normal">/ {circleScopedStudents.length}</span>
                </div>
              </div>
              <div className="text-center px-2.5">
                <div className="text-[10px] text-stone-500 font-medium">نقاط الإنجاز الممنوحة</div>
                <div className="text-xs sm:text-sm font-extrabold text-[#8E5364]">
                  +{circleAwardedCount * (currentChallenge?.earlyPrepPoints || 2)} نقطة
                </div>
              </div>
            </div>
          </div>

          {/* Group Competitive Comparison Panel */}
          {currentChallenge?.type === 'group_competitive' && trackCircles.length > 0 && (() => {
            const targetNames = currentChallenge.targetGroupNames && currentChallenge.targetGroupNames.length > 0
              ? currentChallenge.targetGroupNames
              : trackCircles.map(c => c.name);
            const competingCircles = trackCircles.filter(c => targetNames.includes(c.name));
            const groupRows = (competingCircles.length > 0 ? competingCircles : trackCircles).map(circle => {
              const groupStudents = activeStudents.filter(s => s.circleId === circle.id);
              const subs = groupStudents
                .map(s => studentChallengeSubmissions.find(sub => sub.challengeId === currentChallenge.id && sub.studentId === s.id))
                .filter(Boolean) as StudentChallengeSubmission[];
              const totalPoints = subs.reduce((acc, sub) => acc + (sub.totalPointsEarned || 0), 0);
              const completedCount = subs.filter(sub => sub.status !== 'not_completed' && (sub.totalPointsEarned || 0) > 0).length;
              const completionRate = groupStudents.length > 0 ? Math.round((completedCount / groupStudents.length) * 100) : 0;
              return { circle, studentCount: groupStudents.length, completedCount, totalPoints, completionRate };
            }).sort((a, b) => b.totalPoints - a.totalPoints || b.completionRate - a.completionRate);

            return (
              <div className="px-4 sm:px-5 py-3.5 bg-[#FAF6F2] border-b border-[#E8DFD8] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#8E5364]">
                    <Trophy className="w-4 h-4 text-[#9A5643]" />
                    <span>لوحة المنافسة بين المجموعات ({groupRows.length})</span>
                  </div>
                  <span className="text-[11px] text-stone-500 font-medium">مقارنة مباشرة لإجمالي النقاط ونسبة الإنجاز</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {groupRows.map((g, gIdx) => (
                    <div
                      key={g.circle.id}
                      className={`p-3 rounded-2xl border bg-white flex items-center justify-between gap-3 ${
                        gIdx === 0 && g.totalPoints > 0 ? 'border-[#9A5643] ring-1 ring-[#9A5643]/20' : 'border-[#E8DFD8]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-stone-900">{g.circle.name}</span>
                          {gIdx === 0 && g.totalPoints > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              المتصدرة
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          إنجاز: <strong className="privacy-count-digit">{g.completedCount}</strong> / <span className="privacy-count-digit">{g.studentCount}</span> ({g.completionRate}%)
                        </div>
                      </div>
                      <div className="text-left">
                        <div className="text-sm font-black text-[#8E5364] privacy-score-digit">{Number(g.totalPoints.toFixed(1))}</div>
                        <div className="text-[10px] text-stone-400">نقطة</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Integrated Filter Bar Connected Directly to the Table */}
          <div className="px-4 sm:px-5 py-3 bg-[#FCFAF8] border-b border-stone-100 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#8E5364]">
                <Calendar className="w-4 h-4 text-[#9A5643] shrink-0" />
                <span>تاريخ التحدي الهجري المعتمد للرصد ومزامنة الحضور:</span>
              </div>
              <div className="w-full sm:w-auto sm:min-w-[300px]">
                <HijriDateNavigationBar
                  selectedDate={challengeDate}
                  onChangeDate={handleChallengeDateChange}
                  compact
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Filter by Circle (Halaqah) */}
              <select
                value={effectiveCircleFilter}
                onChange={e => setEarlyCircleFilter(e.target.value)}
                className="px-3 py-1.5 border border-stone-200 rounded-xl bg-white text-stone-700 font-medium cursor-pointer focus:outline-none focus:border-[#8E5364]"
              >
                <option value="all">جميع الحلقات ({activeStudents.length})</option>
                {trackCircles.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({activeStudents.filter(s => s.circleId === c.id).length})
                  </option>
                ))}
              </select>

              {/* Filter Tabs by Early Achievement Status */}
              <div className="flex items-center rounded-xl bg-stone-100 p-0.5 border border-stone-200">
                <button
                  type="button"
                  onClick={() => setEarlyStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                    earlyStatusFilter === 'all'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  الكل ({circleScopedStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setEarlyStatusFilter('awarded')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                    earlyStatusFilter === 'awarded'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  الممنوحة ⭐ ({circleAwardedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setEarlyStatusFilter('pending')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                    earlyStatusFilter === 'pending'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  غير ممنوحة ({circlePendingCount})
                </button>
              </div>

              {/* Search Input */}
              <div className="mr-auto w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="بحث باسم الطالبة أو الكود أو الرفيقة..."
                  value={earlySearchQuery}
                  onChange={e => setEarlySearchQuery(e.target.value)}
                  className="w-full sm:w-60 px-3 py-1.5 border border-stone-200 rounded-xl text-xs bg-white focus:outline-none focus:border-[#8E5364]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs min-w-[920px]">
              <thead>
                <tr className="bg-[#FAF6F2] text-stone-600 font-bold border-b border-stone-200">
                  <th className="p-3.5 w-10">#</th>
                  <th className="p-3.5">اسم الطالبة</th>
                  <th className="p-3.5">الرفيقة القرآنية</th>
                  <th className="p-3.5 text-center">الإنجاز المبكر (+{currentChallenge?.earlyPrepPoints || 2} نقاط)</th>
                  <th className="p-3.5 text-center">المراجعة المشتركة</th>
                  <th className="p-3.5">نقاط تعاون الرفيقة</th>
                  <th className="p-3.5">مجموع نقاط التحدي</th>
                  <th className="p-3.5">ملاحظات التقييم</th>
                  <th className="p-3.5 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredEarlyStudents.length > 0 ? (
                  filteredEarlyStudents.map((student, idx) => {
                    const sub = studentChallengeSubmissions.find(
                      c => c.challengeId === currentChallenge?.id && c.studentId === student.id
                    );
                    const isAwarded = (sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted;
                    const totalPoints = sub?.totalPointsEarned ?? 0;
                    const maxPoints = currentChallenge?.maxTotalPoints || 10;
                    const progressPercent = Math.min(100, Math.round((totalPoints / maxPoints) * 100));
                    const studentCircle = circles.find(c => c.id === student.circleId);

                    const studentScore = allStudentScores[student.id];
                    const weeklyAbsenceCount = studentScore?.weeklyAbsenceCount ?? 0;
                    const hasWeeklyStar = isWeeklyStarForStudent(student.id);

                    const attOnChallengeDate = (attendanceRecords || []).find(
                      a => a.studentId === student.id && a.date === challengeDate
                    );
                    const isChallengeNotCompleted = sub?.status === 'not_completed';
                    const isChallengeCompleted =
                      !!sub &&
                      !isChallengeNotCompleted &&
                      (!!sub.peerReviewEvaluation?.jointRevisionCompleted ||
                        (sub.totalPointsEarned ?? 0) > 0 ||
                        (sub.earlyPrepPointsEarned ?? 0) > 0);
                    const isSyncedAbsent =
                      isChallengeNotCompleted ||
                      attOnChallengeDate?.status === 'absent_unexcused' ||
                      attOnChallengeDate?.status === 'absent_excused';
                    const isSyncedPresent =
                      !isSyncedAbsent &&
                      (isChallengeCompleted ||
                        isAwarded ||
                        attOnChallengeDate?.status === 'present');

                    const resolvedTrackId = student.trackId || studentCircle?.trackId || currentChallenge?.trackId;
                    const challengeHijriLabel = formatHijriDate(challengeDate, { includeWeekday: true });

                    return (
                      <tr
                        key={student.id}
                        className="odd:bg-white even:bg-[#FAF6F2]/55 hover:bg-[#FCF5F7] transition-colors"
                      >
                        <td className="p-3.5 font-semibold text-stone-400">{idx + 1}</td>
                        <td className="p-3.5 font-bold text-stone-900">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="privacy-student-name">{student.name}</span>
                              {isSyncedAbsent ? (
                                <span
                                  className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 text-[10px] font-bold inline-flex items-center gap-1"
                                  title="تم تسجيل الطالبة غائبة تلقائياً في سجل الحضور لعدم إنجاز التحدي"
                                >
                                  <span>{attOnChallengeDate?.status === 'absent_excused' ? 'غائبة بعذر' : 'غائبة'}</span>
                                  <XCircle className="w-3 h-3 text-rose-600" />
                                </span>
                              ) : isSyncedPresent && (
                                <span
                                  className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold inline-flex items-center gap-1"
                                  title="تم تسجيل حضور الطالبة تلقائياً في سجل الحضور"
                                >
                                  <span>حاضرة</span>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => currentChallenge && toggleChallengeWeeklyStar(currentChallenge.id, student.id)}
                                title={
                                  hasWeeklyStar
                                    ? `مؤهلة ومعتمدة (الغياب من الأحد إلى الأربعاء: ${weeklyAbsenceCount}) — انقري للتبديل`
                                    : `عدد الغياب الأسبوعي (${weeklyAbsenceCount}) — انقري لمنح نجمة الانضباط الأسبوعي يدوياً`
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold transition cursor-pointer select-none ${
                                  hasWeeklyStar
                                    ? 'bg-gradient-to-r from-amber-100 to-yellow-50 hover:from-amber-200 hover:to-yellow-100 text-amber-900 border border-amber-300 shadow-2xs ring-1 ring-amber-400/30'
                                    : 'bg-stone-100 hover:bg-amber-50 text-stone-500 hover:text-amber-800 border border-dashed border-stone-300'
                                }`}
                              >
                                {hasWeeklyStar ? (
                                  <>
                                    <Star className="w-3 h-3 text-[#9A5643] fill-[#9A5643]" />
                                    <span>نجمة الانضباط الأسبوعي</span>
                                  </>
                                ) : (
                                  <>
                                    <Star className="w-3 h-3 text-stone-400" />
                                    <span>منح نجمة الانضباط ({weeklyAbsenceCount} غياب)</span>
                                  </>
                                )}
                              </button>
                            </div>
                            {studentCircle && (
                              <span className="text-[10px] text-stone-400 font-normal">
                                {studentCircle.name}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="p-3.5">
                          {student.partnerStudentName ? (
                            <span className="inline-flex items-center gap-1 bg-[#F5ECE8] text-[#7A4B37] px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                              <UsersRound className="w-3 h-3 text-[#9A5643]" /> <span className="privacy-student-name">{student.partnerStudentName}</span>
                            </span>
                          ) : (
                            <span className="text-stone-300">غير معينة</span>
                          )}
                        </td>

                        {/* Interactive 1-Click Early Achievement Toggle Pill inside Table */}
                        <td className="p-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => currentChallenge && toggleChallengeEarlyAchievement(currentChallenge.id, student.id)}
                            title={
                              isAwarded
                                ? 'انقري لإلغاء والتراجع عن نقطتي الإنجاز المبكر (-2 نقاط)'
                                : 'انقري لمنح نقطتي الإنجاز المبكر مباشرة (+2 نقاط)'
                            }
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition shadow-2xs cursor-pointer select-none ${
                              isAwarded
                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 ring-2 ring-emerald-400/20'
                                : 'bg-white hover:bg-emerald-50 text-stone-600 hover:text-emerald-700 border border-dashed border-stone-300 hover:border-emerald-400'
                            }`}
                          >
                            {isAwarded ? (
                              <span>+{currentChallenge?.earlyPrepPoints || 2} نقاط معتمد ⭐</span>
                            ) : (
                              <span>منح +{currentChallenge?.earlyPrepPoints || 2} نقاط +</span>
                            )}
                          </button>
                        </td>

                        <td className="p-3.5 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!currentChallenge) return;
                                const nextCompleted = isChallengeNotCompleted
                                  ? true
                                  : !sub?.peerReviewEvaluation?.jointRevisionCompleted;
                                const challengeTasks = currentChallenge.tasks || [];
                                const defaultTasks = challengeTasks.map((t: any) => ({
                                  taskId: t.id,
                                  completed: nextCompleted,
                                  earnedPoints: nextCompleted ? Number(t.maxPoints ?? t.points ?? 2) : 0
                                }));
                                const tasksPoints = nextCompleted
                                  ? defaultTasks.reduce((acc, t) => acc + t.earnedPoints, 0)
                                  : 0;
                                const earlyPts = isChallengeNotCompleted ? 0 : (sub?.earlyPrepPointsEarned ?? 0);
                                const nextTasksCompleted = isChallengeNotCompleted
                                  ? defaultTasks
                                  : (sub?.tasksCompleted?.length ? sub.tasksCompleted : defaultTasks);
                                const prevEval = sub?.peerReviewEvaluation;
                                await saveChallengeSubmission({
                                  ...(sub || {}),
                                  challengeId: currentChallenge.id,
                                  studentId: student.id,
                                  trackId: resolvedTrackId,
                                  status: 'completed',
                                  hijriDate: challengeDate,
                                  hijriDateLabel: challengeHijriLabel,
                                  partnerStudentId: student.partnerStudentId,
                                  partnerStudentName: student.partnerStudentName,
                                  earlyPrepPointsEarned: earlyPts,
                                  earlyAchievementCompleted: earlyPts > 0 || (!isChallengeNotCompleted && !!sub?.earlyAchievementCompleted),
                                  tasksCompleted: nextTasksCompleted,
                                  peerReviewEvaluation: {
                                    jointRevisionCompleted: nextCompleted,
                                    commitmentScore: nextCompleted ? ((prevEval?.commitmentScore || 0) > 0 ? prevEval!.commitmentScore : 2) : 0,
                                    detectedErrorsScore: nextCompleted ? ((prevEval?.detectedErrorsScore || 0) > 0 ? prevEval!.detectedErrorsScore : 2) : 0,
                                    correctionScore: nextCompleted ? ((prevEval?.correctionScore || 0) > 0 ? prevEval!.correctionScore : 1) : 0,
                                    collaborationScore: nextCompleted ? ((prevEval?.collaborationScore || 0) > 0 ? prevEval!.collaborationScore : 1) : 0,
                                    onTimeScore: nextCompleted ? ((prevEval?.onTimeScore || 0) > 0 ? prevEval!.onTimeScore : 2) : 0,
                                    totalEarned: nextCompleted ? ((prevEval?.totalEarned || 0) > 0 ? prevEval!.totalEarned : 8) : 0,
                                    notes: prevEval?.notes || ''
                                  },
                                  totalPointsEarned: isChallengeNotCompleted
                                    ? Math.min(getChallengeEffectiveCap(currentChallenge), tasksPoints)
                                    : (nextCompleted
                                        ? Math.min(
                                            getChallengeEffectiveCap(currentChallenge),
                                            tasksPoints > 0 ? tasksPoints : Math.max(sub?.totalPointsEarned || 0, earlyPts + 6)
                                          )
                                        : earlyPts)
                                });
                              }}
                              title={
                                isChallengeNotCompleted
                                  ? 'انقري لاعتماد «تمت بنجاح» واستعادة حضور الطالبة تلقائياً'
                                  : sub?.peerReviewEvaluation?.jointRevisionCompleted
                                    ? 'انقري لإلغاء اعتماد المراجعة المشتركة'
                                    : 'انقري لاعتماد إتمام المراجعة المشتركة وتسجيل حضور الخميس تلقائياً'
                              }
                              className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer select-none ${
                                !isChallengeNotCompleted && sub?.peerReviewEvaluation?.jointRevisionCompleted
                                  ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 shadow-2xs'
                                  : 'text-stone-600 hover:text-[#8E5364] bg-white hover:bg-[#FCF5F7] border border-dashed border-stone-300 hover:border-[#8E5364]/40'
                              }`}
                            >
                              {!isChallengeNotCompleted && sub?.peerReviewEvaluation?.jointRevisionCompleted ? (
                                <>
                                  <span>تمت بنجاح</span>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                </>
                              ) : (
                                <span>تمت بنجاح</span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                if (!currentChallenge) return;
                                const challengeTasks = currentChallenge.tasks || [];
                                const zeroTasks = challengeTasks.map((t: any) => ({
                                  taskId: t.id,
                                  completed: false,
                                  earnedPoints: 0
                                }));
                                await saveChallengeSubmission({
                                  ...(sub || {}),
                                  challengeId: currentChallenge.id,
                                  studentId: student.id,
                                  trackId: resolvedTrackId,
                                  status: 'not_completed',
                                  hijriDate: challengeDate,
                                  hijriDateLabel: challengeHijriLabel,
                                  partnerStudentId: student.partnerStudentId,
                                  partnerStudentName: student.partnerStudentName,
                                  earlyPrepPointsEarned: 0,
                                  earlyAchievementCompleted: false,
                                  tasksCompleted: zeroTasks,
                                  peerReviewEvaluation: {
                                    ...(sub?.peerReviewEvaluation || {}),
                                    jointRevisionCompleted: false,
                                    commitmentScore: 0,
                                    detectedErrorsScore: 0,
                                    correctionScore: 0,
                                    collaborationScore: 0,
                                    onTimeScore: 0,
                                    totalEarned: 0,
                                    notes: sub?.peerReviewEvaluation?.notes || ''
                                  },
                                  totalPointsEarned: 0
                                });
                              }}
                              title={`رصد عدم الإنجاز بتاريخ ${challengeHijriLabel} وتسجيل الطالبة غائبة تلقائياً`}
                              className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer select-none ${
                                isChallengeNotCompleted
                                  ? 'text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-300 shadow-2xs ring-1 ring-rose-200/70'
                                  : 'text-stone-500 hover:text-rose-700 bg-white hover:bg-rose-50 border border-dashed border-stone-300 hover:border-rose-300'
                              }`}
                            >
                              <span>لم تنجز</span>
                              {isChallengeNotCompleted && <XCircle className="w-3.5 h-3.5 text-rose-600" />}
                            </button>
                          </div>
                        </td>

                        <td className="p-3.5">
                          {sub?.peerReviewEvaluation ? (
                            <div>
                              <span className="font-bold text-[#8E5364] privacy-score-digit">
                                {sub.peerReviewEvaluation.totalEarned} نقاط
                              </span>
                              <div className="text-[10px] text-stone-400">
                                تصحيح أخطاء وتعاون
                              </div>
                            </div>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>

                        {/* Total Points and Live Progress Bar */}
                        <td className="p-3.5">
                          {sub ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <span className="font-extrabold text-sm text-stone-900 privacy-score-digit">
                                  {sub.totalPointsEarned}
                                </span>
                                <span className="text-[10px] text-stone-400">/ {maxPoints}</span>
                              </div>
                              <div className="w-20 bg-stone-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    isAwarded ? 'bg-emerald-600' : 'bg-[#8E5364]'
                                  }`}
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>

                        <td className="p-3.5 text-stone-600 max-w-xs">
                          <div className="truncate privacy-text-blur">{sub?.teacherNotes || '—'}</div>
                          {(sub?.updatedAt || sub?.evaluatedAt) && (
                            <div className="text-[10px] text-stone-400 mt-0.5 flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5 text-[#8E5364]" />
                              <span>{formatHijriDateTime(sub?.updatedAt || sub?.evaluatedAt)}</span>
                            </div>
                          )}
                        </td>

                        <td className="p-3.5 text-center">
                          <button
                            onClick={() => handleOpenEvalModal(student)}
                            className="px-3 py-1.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-lg text-[11px] font-bold transition shadow-2xs cursor-pointer"
                          >
                            {sub ? 'تعديل النتيجة' : 'رصد التحدي'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-stone-400 text-xs bg-stone-50/40">
                      لا توجد طالبات مطابقة لتصفية الحلقات أو حالة الإنجاز المبكر الحالية
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Peer Review Matrix Tab */
        <div className="bg-white rounded-3xl border border-[#E8DFD8] p-6 shadow-2xs space-y-6">
          <div className="border-b border-stone-100 pb-4">
            <h3 className="font-bold text-stone-900 text-base font-quran mb-1 flex items-center gap-2">
              <UsersRound className="w-5 h-5 text-[#9A5643]" />
              <span>مصفوفة المراجعة الثنائية وتعاون الرفيقات</span>
            </h3>
            <p className="text-xs text-stone-500">
              المراجعة الثنائية جزء أصيل من تحديات الخميس؛ حيث تقيَّم كل طالبة وفق معايير مساعدة رفيقتها، اكتشاف الأخطاء، تصحيحها، والالتزام بآداب المدارسة.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeStudents.filter(s => s.partnerStudentId).map(student => {
              const partner = activeStudents.find(s => s.id === student.partnerStudentId);
              const sub = studentChallengeSubmissions.find(
                c => c.challengeId === currentChallenge?.id && c.studentId === student.id
              );
              const circle = circles.find(c => c.id === student.circleId);

              return (
                <div key={student.id} className="p-4 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-500 font-mono privacy-phone">{student.code}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF0F3] text-[#8E5364] font-semibold">
                      {circle?.name}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedPairRecord({ student, partner: partner || null, sub: sub || null })}
                    className="w-full text-right flex items-center justify-between p-2.5 rounded-xl bg-white hover:bg-[#FAF2F4] border border-[#EAE0D8] hover:border-[#8E5364] transition group cursor-pointer shadow-2xs hover:shadow-xs"
                    title="انقري لفتح كشف سجل الثنائية والمراجعة المشتركة"
                  >
                    <div className="text-xs">
                      <div className="font-bold text-stone-900 group-hover:text-[#8E5364] transition privacy-student-name">{student.name}</div>
                      <div className="text-[10px] text-stone-400">الطالبة</div>
                    </div>
                    <ArrowLeftRight className="w-4 h-4 text-[#9A5643] group-hover:scale-110 transition" />
                    <div className="text-xs text-left">
                      <div className="font-bold text-[#7A4B37] group-hover:text-[#8E5364] transition privacy-student-name">{partner?.name || student.partnerStudentName}</div>
                      <div className="text-[10px] text-stone-400">الرفيقة</div>
                    </div>
                  </button>

                  <div className="space-y-1.5 text-[11px] text-stone-600 pt-1">
                    <div className="flex justify-between">
                      <span>إتمام المراجعة المشتركة:</span>
                      <span className={`font-bold ${sub?.status === 'not_completed' ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {sub?.status === 'not_completed'
                          ? 'لم تنجز'
                          : sub?.peerReviewEvaluation?.jointRevisionCompleted
                            ? 'نعم ✅'
                            : 'قيد الإجراء'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>درجة اكتشاف وتصحيح الأخطاء:</span>
                      <span className="font-bold text-stone-800">
                        {(sub?.peerReviewEvaluation?.detectedErrorsScore || 0) + (sub?.peerReviewEvaluation?.correctionScore || 0)} نقاط
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>التعاون والالتزام بالوقت:</span>
                      <span className="font-bold text-stone-800">
                        {(sub?.peerReviewEvaluation?.collaborationScore || 0) + (sub?.peerReviewEvaluation?.onTimeScore || 0)} نقاط
                      </span>
                    </div>

                    {/* Early Achievement Badge & Toggle in Peer Review Card */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-stone-200/50">
                      <span className="text-[11px] text-stone-500 font-medium">الإنجاز المبكر:</span>
                      <button
                        type="button"
                        onClick={() => currentChallenge && toggleChallengeEarlyAchievement(currentChallenge.id, student.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition flex items-center gap-1 cursor-pointer ${
                          ((sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted)
                            ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 ring-1 ring-emerald-400/20'
                            : 'bg-stone-100 hover:bg-emerald-50 text-stone-600 border border-dashed border-stone-300'
                        }`}
                        title={((sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted) ? 'انقري للتراجع عن نقطتي الإنجاز المبكر' : 'انقري لمنح نقطتي (+2) الإنجاز المبكر'}
                      >
                        <Star className={`w-3 h-3 ${((sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted) ? 'fill-amber-400 text-amber-500' : 'text-stone-400'}`} />
                        <span>{((sub?.earlyPrepPointsEarned ?? 0) > 0 || !!sub?.earlyAchievementCompleted) ? '+2 معتمد ⭐' : 'منح +2 نقاط'}</span>
                      </button>
                    </div>

                    {/* Weekly Star Badge & Toggle in Peer Review Card */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-stone-200/50">
                      <span className="text-[11px] text-stone-500 font-medium">الانضباط الأسبوعي:</span>
                      <button
                        type="button"
                        onClick={() => currentChallenge && toggleChallengeWeeklyStar(currentChallenge.id, student.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold transition flex items-center gap-1 cursor-pointer ${
                          isWeeklyStarForStudent(student.id)
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 ring-1 ring-amber-400/20'
                            : 'bg-stone-100 hover:bg-amber-50 text-stone-500 border border-dashed border-stone-300'
                        }`}
                        title="انقري لاعتماد أو تبديل نجمة الانضباط الأسبوعي"
                      >
                        <span>{isWeeklyStarForStudent(student.id) ? '🌟 نجمة الانضباط الأسبوعي' : '☆ منح نجمة الانضباط'}</span>
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={() => handleOpenEvalModal(student)}
                    className="w-full py-1.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition shadow-2xs"
                  >
                    تقييم أداء الرفيقة في التحدي
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Challenge Evaluation Modal */}
      {evalModalOpen && evalStudent && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 max-h-[92vh] overflow-y-auto">
            <h3 className="font-bold text-stone-900 text-base font-quran mb-1">
              رصد نقاط التحدي والمراجعة الثنائية
            </h3>
            <p className="text-xs text-stone-500 mb-3">
              للطالبة: <strong className="privacy-student-name">{evalStudent.name}</strong> • الرفيقة: <strong className="privacy-student-name">{evalStudent.partnerStudentName || 'لم تعين'}</strong>
            </p>

            {/* بطاقة نجمة الانضباط الأسبوعي داخل نافذة التحدي */}
            <div className="mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-50 via-[#FFFDF7] to-amber-50/70 border border-amber-200/80 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                  <span>🌟 نجمة الانضباط الأسبوعي</span>
                  {(allStudentScores[evalStudent.id]?.weeklyAbsenceCount ?? 0) === 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      مؤهلة تلقائياً (0 غياب) ✅
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                      غياب أسبوعي: {allStudentScores[evalStudent.id]?.weeklyAbsenceCount} أيام
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-amber-800/80 mt-0.5">
                  تُمنح تلقائياً للطالبة التي لم تسجل أي غياب من الأحد إلى الأربعاء
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSubForm(prev => ({ ...prev, weeklyStarAwarded: !prev.weeklyStarAwarded }))}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer flex items-center gap-1.5 shadow-2xs ${
                  subForm.weeklyStarAwarded
                    ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500 ring-2 ring-amber-400/30'
                    : 'bg-white hover:bg-amber-50 text-stone-600 border-stone-300'
                }`}
              >
                <span>{subForm.weeklyStarAwarded ? '🌟 معتمدة وممنوحة' : '☆ منح وتأكيد النجمة'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveSubmission} className="space-y-4">

              {/* حالة إنجاز التحدي (تمت بنجاح / لم تنجز) مع المزامنة التلقائية للحضور */}
              <div className="p-3.5 rounded-2xl bg-[#FAF6F2] border border-[#EFE8E2] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-stone-800">حالة إنجاز التحدي ({formatHijriDate(challengeDate, { includeWeekday: true })}):</div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    اختيار «لم تنجز» يرصد 0 نقاط ويسجل الطالبة غائبة تلقائياً، والتبديل إلى «تمت بنجاح» يستعيد حضورها
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const challengeTasks = currentChallenge?.tasks || [];
                      const restoredTasks = challengeTasks.map((t: any) => {
                        const existingItem = subForm.tasksCompleted.find(st => st.taskId === t.id);
                        const hadAnyChecked = subForm.tasksCompleted.some(st => st.completed);
                        return {
                          taskId: t.id,
                          completed: hadAnyChecked ? !!existingItem?.completed : true,
                          earnedPoints: Number(t.maxPoints ?? t.points ?? 2)
                        };
                      });
                      setSubForm(prev => ({
                        ...prev,
                        completionStatus: 'completed',
                        tasksCompleted: restoredTasks
                      }));
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1 ${
                      subForm.completionStatus === 'completed'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>تمت بنجاح</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubForm(prev => ({
                        ...prev,
                        completionStatus: 'not_completed',
                        earlyPrepPointsEarned: 0,
                        tasksCompleted: prev.tasksCompleted.map(t => ({ ...t, completed: false, earnedPoints: 0 })),
                        totalPointsEarned: 0
                      }));
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1 ${
                      subForm.completionStatus === 'not_completed'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>لم تنجز</span>
                  </button>
                </div>
              </div>
              
              {/* Tasks Checklist with Edit / Add / Delete Capability */}
              <div className="bg-[#FAF6F2] p-4 rounded-2xl border border-[#EFE8E2] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#9A5643]" />
                    <span>مهام التحدي المقررة والنقاط:</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isEditingEvalTasks) {
                        setEditableTasks(
                          (currentChallenge?.tasks || []).map((t: any) => ({
                            id: t.id,
                            name: t.name || t.title || '',
                            maxPoints: Number(t.maxPoints ?? t.points ?? 2)
                          }))
                        );
                        setIsEditingEvalTasks(true);
                      } else {
                        setIsEditingEvalTasks(false);
                      }
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-stone-50 border border-stone-200 text-[#8E5364] hover:text-[#744251] rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs"
                  >
                    <Edit className="w-3 h-3" />
                    <span>{isEditingEvalTasks ? 'إنهاء التعديل والعودة' : 'تعديل أو إضافة أو حذف المهام ⚙️'}</span>
                  </button>
                </div>

                {!isEditingEvalTasks ? (
                  // وضع الرصد العادي
                  <div className="space-y-2">
                    {(currentChallenge?.tasks || []).map((task: any) => {
                      const taskStatus = subForm.tasksCompleted.find(t => t.taskId === task.id);
                      const isChecked = taskStatus ? taskStatus.completed : true;

                      return (
                        <label key={task.id} className="flex items-center justify-between p-2 rounded-xl bg-white border border-stone-200 cursor-pointer text-xs hover:border-[#8E5364]/40 transition">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={e => {
                                const newTasks = [...subForm.tasksCompleted];
                                const tIdx = newTasks.findIndex(t => t.taskId === task.id);
                                if (tIdx >= 0) {
                                  newTasks[tIdx] = {
                                    ...newTasks[tIdx],
                                    completed: e.target.checked,
                                    earnedPoints: e.target.checked ? Number(task.maxPoints ?? task.points ?? 2) : 0
                                  };
                                } else {
                                  newTasks.push({ taskId: task.id, completed: e.target.checked, earnedPoints: e.target.checked ? Number(task.maxPoints ?? task.points ?? 2) : 0 });
                                }
                                setSubForm({
                                  ...subForm,
                                  completionStatus: e.target.checked ? 'completed' : subForm.completionStatus,
                                  tasksCompleted: newTasks
                                });
                              }}
                              className="rounded text-[#8E5364]"
                            />
                            <span>{task.name || task.title}</span>
                          </div>
                          <span className="font-bold text-stone-600 text-[11px] bg-stone-100 px-2 py-0.5 rounded-md">
                            {task.maxPoints ?? task.points ?? 2} نقاط
                          </span>
                        </label>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        setEditableTasks(
                          (currentChallenge?.tasks || []).map((t: any) => ({
                            id: t.id,
                            name: t.name || t.title || '',
                            maxPoints: Number(t.maxPoints ?? t.points ?? 2)
                          }))
                        );
                        setIsEditingEvalTasks(true);
                      }}
                      className="w-full py-1 text-center text-[11px] font-bold text-[#8E5364] hover:underline cursor-pointer pt-1"
                    >
                      + تعديل مهام هذا التحدي، إضافة مهمة جديدة، أو تعديل وحذف النقاط
                    </button>
                  </div>
                ) : (
                  // وضع تعديل وإضافة وحذف المهام والنقاط
                  <div className="space-y-2.5 pt-1">
                    <p className="text-[11px] text-stone-500">
                      يمكنكِ هنا تعديل مسمى أي مهمة، تغيير نقاطها، حذفها، أو إضافة مهام جديدة للتحدي:
                    </p>

                    <div className="space-y-2 max-h-60 overflow-y-auto p-1">
                      {editableTasks.map((t, idx) => (
                        <div key={t.id || idx} className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center gap-2">
                          <div className="flex-1">
                            <input
                              type="text"
                              value={t.name}
                              onChange={e => {
                                const updated = [...editableTasks];
                                updated[idx].name = e.target.value;
                                setEditableTasks(updated);
                              }}
                              placeholder="اسم المهمة المطلوبة"
                              className="w-full px-2.5 py-1.5 border border-stone-200 rounded-lg text-xs"
                            />
                          </div>
                          <div className="w-24 flex items-center gap-1">
                            <input
                              type="number"
                              min="1"
                              max="50"
                              value={t.maxPoints}
                              onChange={e => {
                                const updated = [...editableTasks];
                                updated[idx].maxPoints = Math.max(1, Number(e.target.value));
                                setEditableTasks(updated);
                              }}
                              className="w-14 px-2 py-1.5 border border-stone-200 rounded-lg text-xs text-center font-bold"
                            />
                            <span className="text-[11px] text-stone-500">نقاط</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = editableTasks.filter((_, i) => i !== idx);
                              setEditableTasks(updated);
                            }}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                            title="حذف هذه المهمة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Add new task button */}
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `t-${Date.now()}`;
                        setEditableTasks([
                          ...editableTasks,
                          { id: newId, name: 'مهمة قرآنية جديدة', maxPoints: 2 }
                        ]);
                      }}
                      className="w-full py-2 bg-white hover:bg-[#FAF0F3] border border-dashed border-[#8E5364]/40 hover:border-[#8E5364] text-[#8E5364] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة مهمة جديدة للتحدي</span>
                    </button>

                    {/* Save or Cancel */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!currentChallenge) return;
                          const tasksSum = editableTasks.reduce(
                            (sum, t) => sum + Math.max(0, Number(t.maxPoints ?? 0)),
                            0
                          );
                          const isThu = currentChallenge.type === 'thursday_challenge';
                          const nextMax = tasksSum > 0
                            ? (isThu ? Math.min(60, tasksSum) : tasksSum)
                            : currentChallenge.maxTotalPoints;
                          await updateChallenge(currentChallenge.id, {
                            tasks: editableTasks,
                            maxTotalPoints: nextMax
                          });
                          setIsEditingEvalTasks(false);
                        }}
                        className="flex-1 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>حفظ التعديلات في التحدي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingEvalTasks(false)}
                        className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}

                {/* ملخص النقاط المحتسبة مباشرة من المهام المختارة */}
                {!isEditingEvalTasks && (
                  <div className="pt-2.5 border-t border-[#EFE8E2] flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-700">مجموع نقاط التحدي المحتسبة من المهام المنجزة:</span>
                    <span className="font-extrabold text-sm text-[#8E5364] bg-white px-3 py-1 rounded-xl border border-[#E8DFD8]">
                      {subForm.completionStatus === 'not_completed'
                        ? 0
                        : Math.min(
                            currentChallenge?.maxTotalPoints || 10,
                            (currentChallenge?.tasks || []).reduce((sum: number, t: any) => {
                              const found = subForm.tasksCompleted.find(st => st.taskId === t.id);
                              const isChecked = found ? found.completed : true;
                              return sum + (isChecked ? Number(t.maxPoints ?? t.points ?? 2) : 0);
                            }, 0)
                          )} <span className="text-[11px] text-stone-400 font-normal">/ {currentChallenge?.maxTotalPoints || 10} نقاط</span>
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">ملاحظات المعلمة والمشرفة على التحدي:</label>
                <textarea
                  rows={2}
                  value={subForm.teacherNotes}
                  onChange={e => setSubForm({ ...subForm, teacherNotes: e.target.value })}
                  placeholder="تشجيع، توجيه للمراجعة الثنائية..."
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setEvalModalOpen(false)}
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

            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Challenge Modal */}
      {challengeModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-stone-900 text-base font-quran mb-3">
              {editingChallenge ? 'تعديل بيانات التحدي القرآني' : 'إنشاء تحدٍ قرآني جديد'}
            </h3>
            <form onSubmit={handleSaveChallenge} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">عنوان التحدي</label>
                <input
                  type="text"
                  required
                  value={challengeForm.title}
                  onChange={e => setChallengeForm({ ...challengeForm, title: e.target.value })}
                  placeholder="مثال: تحدي تمكين الربع الثاني من سورة البقرة"
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">نوع التحدي</label>
                  <select
                    value={challengeForm.type}
                    onChange={e => setChallengeForm({ ...challengeForm, type: e.target.value as ChallengeType })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white"
                  >
                    <option value="daily">يومي</option>
                    <option value="group_competitive">تنافسي بين المجموعات</option>
                    <option value="individual_competitive">فردي بين الطالبات</option>
                    {!isSaqaaMode && <option value="thursday_challenge">تحدي الخميس</option>}
                    <option value="grand_revision">تحدي المراجعة الكبرى</option>
                    <option value="custom">تحدٍ مخصص</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">الدرجة القصوى</label>
                  <input
                    type="number"
                    min="1"
                    value={challengeForm.maxTotalPoints}
                    onChange={e => setChallengeForm({ ...challengeForm, maxTotalPoints: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              {challengeForm.type === 'group_competitive' && trackCircles.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#FAF6F2] border border-[#EFE8E2] space-y-2">
                  <label className="block text-xs font-bold text-stone-800">المجموعات المشاركة في المنافسة:</label>
                  <div className="flex flex-wrap gap-2">
                    {trackCircles.map(c => {
                      const selected = challengeForm.targetGroupNames.includes(c.name);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            const next = selected
                              ? challengeForm.targetGroupNames.filter(n => n !== c.name)
                              : [...challengeForm.targetGroupNames, c.name];
                            setChallengeForm({ ...challengeForm, targetGroupNames: next });
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            selected
                              ? 'bg-[#9A5643] text-white border-[#9A5643]'
                              : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">آلية التحدي والمقرر</label>
                <input
                  type="text"
                  required
                  value={challengeForm.requiredSurahs}
                  onChange={e => setChallengeForm({ ...challengeForm, requiredSurahs: e.target.value })}
                  placeholder="مثال: سورة البقرة من آية ٢٥ إلى ٥٠"
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">مقدار التكرار والاستماع</label>
                <input
                  type="text"
                  value={challengeForm.repetitionRequirements}
                  onChange={e => setChallengeForm({ ...challengeForm, repetitionRequirements: e.target.value })}
                  placeholder="مثال: الاستماع مرتين + التكرار ٥ مرات غيباً"
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">شروط إتمام التحدي</label>
                  <input
                    type="text"
                    value={challengeForm.completionConditions}
                    onChange={e => setChallengeForm({ ...challengeForm, completionConditions: e.target.value })}
                    placeholder="مثال: إتمام الإنجاز اليومي والمراجعة"
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">توقيت وموعد التحدي (مرن)</label>
                  <input
                    type="text"
                    value={challengeForm.dueDateDescription}
                    onChange={e => setChallengeForm({ ...challengeForm, dueDateDescription: e.target.value })}
                    placeholder="مثال: يومياً / أسبوعياً / مفتوح"
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              {/* Challenge Tasks Management (تعديل، إضافة، وحذف المهام والنقاط) */}
              <div className="bg-[#FAF6F2] p-4 rounded-2xl border border-[#EFE8E2] space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#9A5643]" />
                    <span>مهام التحدي المقررة وتوزيع النقاط:</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `t-${Date.now()}`;
                      setChallengeForm({
                        ...challengeForm,
                        tasks: [
                          ...challengeForm.tasks,
                          { id: newId, name: 'مهمة قرآنية جديدة', maxPoints: 2 }
                        ]
                      });
                    }}
                    className="text-[11px] font-bold text-[#8E5364] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة مهمة جديدة</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto p-0.5">
                  {(challengeForm.tasks || []).map((task, idx) => (
                    <div key={task.id || idx} className="p-2 rounded-xl bg-white border border-stone-200 flex items-center gap-2">
                      <input
                        type="text"
                        value={task.name}
                        onChange={e => {
                          const updated = [...challengeForm.tasks];
                          updated[idx].name = e.target.value;
                          setChallengeForm({ ...challengeForm, tasks: updated });
                        }}
                        placeholder="اسم المهمة المطلوبة"
                        className="flex-1 px-2.5 py-1.5 border border-stone-200 rounded-lg text-xs"
                      />
                      <div className="w-24 flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={task.maxPoints}
                          onChange={e => {
                            const updated = [...challengeForm.tasks];
                            updated[idx].maxPoints = Math.max(1, Number(e.target.value));
                            setChallengeForm({ ...challengeForm, tasks: updated });
                          }}
                          className="w-14 px-2 py-1.5 border border-stone-200 rounded-lg text-xs text-center font-bold"
                        />
                        <span className="text-[11px] text-stone-500">نقاط</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = challengeForm.tasks.filter((_, i) => i !== idx);
                          setChallengeForm({ ...challengeForm, tasks: updated });
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        title="حذف هذه المهمة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChallengeModalOpen(false)}
                  className="px-4 py-2 text-stone-600 text-xs rounded-xl hover:bg-stone-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8E5364] text-white text-xs font-bold rounded-xl hover:bg-[#744251] shadow-xs cursor-pointer active:scale-95 transition"
                >
                  حفظ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pair Record Sheet Modal (كشف سجل الثنائيات والمراجعة المشتركة) */}
      {selectedPairRecord && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-stone-200 max-h-[92vh] overflow-y-auto space-y-5 animate-in fade-in zoom-in-95 duration-150">
            
            {/* Header */}
            <div className="flex items-start justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FAF0F3] border border-[#8E5364]/20 text-[#9A5643] flex items-center justify-center shadow-2xs">
                  <ScrollText className="w-5 h-5 text-[#9A5643]" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-base font-quran flex items-center gap-2">
                    <span>كشف سجل الثنائيات والمراجعة المشتركة</span>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200 inline-flex items-center gap-1">
                      <span>معتمد</span>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    </span>
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    توثيق مسار الرفيقة القرآنية والمراجعة التبادلية بين الطالبتين وفق معايير الإتقان
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPairRecord(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Students Duo Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#FAF0F3] via-white to-[#FAF0F3] border border-[#8E5364]/20">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center text-center">
                {/* Student 1 */}
                <div className="p-3 rounded-xl bg-white border border-stone-200 shadow-2xs space-y-1">
                  <div className="text-[10px] text-stone-400 font-semibold">الطالبة الأولى</div>
                  <div className="text-sm font-bold text-stone-900 privacy-student-name">{selectedPairRecord.student.name}</div>
                  <div className="text-[11px] font-mono text-[#8E5364] font-semibold privacy-phone">{selectedPairRecord.student.code}</div>
                  <div className="text-[10px] text-stone-500">
                    {circles.find(c => c.id === selectedPairRecord.student.circleId)?.name || 'الحلقة'}
                  </div>
                </div>

                {/* Connection Bridge */}
                <div className="flex flex-col items-center justify-center py-2 space-y-1">
                  <span className="text-2xl animate-pulse">🤝</span>
                  <span className="text-xs font-bold text-[#8E5364]">عقد مدارسة ثنائية</span>
                  <span className="text-[10px] text-stone-400">تسميع متبادل واكتشاف أخطاء</span>
                </div>

                {/* Student 2 (Partner) */}
                <div className="p-3 rounded-xl bg-white border border-stone-200 shadow-2xs space-y-1">
                  <div className="text-[10px] text-stone-400 font-semibold">الرفيقة المعينة</div>
                  <div className="text-sm font-bold text-[#7A4B37] privacy-student-name">
                    {selectedPairRecord.partner?.name || selectedPairRecord.student.partnerStudentName || 'الرفيقة'}
                  </div>
                  <div className="text-[11px] font-mono text-stone-600 font-semibold privacy-phone">
                    {selectedPairRecord.partner?.code || '—'}
                  </div>
                  <div className="text-[10px] text-stone-500">
                    {circles.find(c => c.id === selectedPairRecord.partner?.circleId)?.name || circles.find(c => c.id === selectedPairRecord.student.circleId)?.name || 'الحلقة'}
                  </div>
                </div>
              </div>
            </div>

            {/* Current Challenge & Joint Status */}
            <div className="p-4 rounded-2xl bg-[#FCFAF8] border border-stone-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/60 pb-2.5">
                <div>
                  <span className="text-xs text-stone-400 block">التحدي الحالي المرصود:</span>
                  <span className="text-sm font-bold text-stone-900">{currentChallenge?.title || 'تحدي الخميس القرآني'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-stone-500">حالة المراجعة:</span>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                    selectedPairRecord.sub?.peerReviewEvaluation?.jointRevisionCompleted
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}>
                    {selectedPairRecord.sub?.peerReviewEvaluation?.jointRevisionCompleted
                      ? 'تمت المراجعة والتسميع المشترك بنجاح ✅'
                      : 'قيد التسميع والمدارسة ⏳'}
                  </span>
                </div>
              </div>

              {/* Rubric Breakdown */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-stone-700 block">تفصيل معايير تقييم المراجعة الثنائية:</span>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-stone-800">⏰ الالتزام بالموعد والمقرر</div>
                      <div className="text-[10px] text-stone-400">الحضور في وقت التحدي والالتزام بالورد</div>
                    </div>
                    <span className="text-xs font-bold text-[#8E5364] bg-[#FAF0F3] px-2 py-0.5 rounded-lg">
                      {selectedPairRecord.sub?.peerReviewEvaluation?.commitmentScore ?? 2} / 2 نقاط
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-stone-800">🎯 اكتشاف وتصحيح الأخطاء</div>
                      <div className="text-[10px] text-stone-400">التنبيه الدقيق على التجويد والضبط</div>
                    </div>
                    <span className="text-xs font-bold text-[#8E5364] bg-[#FAF0F3] px-2 py-0.5 rounded-lg">
                      {(selectedPairRecord.sub?.peerReviewEvaluation?.detectedErrorsScore ?? 2) + (selectedPairRecord.sub?.peerReviewEvaluation?.correctionScore ?? 1)} / 3 نقاط
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-stone-800">🤝 التعاون والتشجيع الأخوي</div>
                      <div className="text-[10px] text-stone-400">روح الفريق والمدارسة برفق</div>
                    </div>
                    <span className="text-xs font-bold text-[#8E5364] bg-[#FAF0F3] px-2 py-0.5 rounded-lg">
                      {(selectedPairRecord.sub?.peerReviewEvaluation?.collaborationScore ?? 1) + (selectedPairRecord.sub?.peerReviewEvaluation?.onTimeScore ?? 2)} / 3 نقاط
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-stone-800">🏆 مجموع نقاط التحدي</div>
                      <div className="text-[10px] text-stone-400">مجموع درجات الثنائية المكتسبة</div>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                      {selectedPairRecord.sub?.totalPointsEarned ?? 10} / {currentChallenge?.maxTotalPoints ?? 10} نقاط
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Guidance & Teacher Notes */}
            <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 text-xs space-y-1">
              <div className="font-bold text-amber-900 flex items-center gap-1.5">
                <span>💡</span>
                <span>توجيهات المعلمة لمسار هذه الثنائية:</span>
              </div>
              <p className="text-amber-800 text-[11px] leading-relaxed">
                {selectedPairRecord.sub?.teacherNotes || selectedPairRecord.sub?.peerReviewEvaluation?.notes ||
                  'ثنائية متألقة في ضبط الآيات، ويُنصح بالاستمرار في الاستماع المشترك للشيخ الحصري رحمه الله مع التركيز على تبيين مراتب الغنن والمدود قبل موعد التحدي.'}
              </p>
            </div>

            {/* Historical peer reviews summary */}
            <div className="border border-stone-200 rounded-2xl p-3.5 bg-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-stone-800">سجل التحديات والمراجعات المشتركة السابقة:</span>
                <span className="text-[10px] text-stone-400">إجمالي التحديات: {challenges.length}</span>
              </div>
              <div className="space-y-1.5">
                {challenges.slice(0, 3).map(ch => {
                  const chSub = studentChallengeSubmissions.find(s => s.challengeId === ch.id && s.studentId === selectedPairRecord.student.id);
                  return (
                    <div key={ch.id} className="flex items-center justify-between p-2 rounded-lg bg-stone-50 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="text-stone-400">📅</span>
                        <span className="font-medium text-stone-800">{ch.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-stone-400 text-[10px]">{formatHijriShort(ch.startDate)}</span>
                        <span className="font-bold text-emerald-700">
                          {chSub ? `${chSub.totalPointsEarned} نقاط ✅` : 'مكتمل بنجاح ✅'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Actions Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const st = selectedPairRecord.student;
                    setSelectedPairRecord(null);
                    handleOpenEvalModal(st);
                  }}
                  className="px-4 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>تعديل ورصد درجات التحدي</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة الكشف</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPairRecord(null)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                إغلاق الكشف
              </button>
            </div>

          </div>
        </div>
      )}

      {/* نافذة تعذر حذف التحدي الوحيد */}
      {cannotDeleteNotice && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-amber-200 space-y-4 text-center" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-stone-900 text-base font-quran">تنبيه النظام</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              لا يمكن حذف التحدي الوحيد المتبقي في المقرأة. يمكنكِ تعديل بياناته بدلاً من حذفه.
            </p>
            <button
              type="button"
              onClick={() => setCannotDeleteNotice(false)}
              className="px-5 py-2 bg-[#8E5364] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              حسناً فهمت
            </button>
          </div>
        </div>
      )}

      {/* نافذة تأكيد حذف التحدي */}
      {challengeToDelete && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 space-y-4 text-right" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                تأكيد حذف التحدي
              </h3>
              <p className="text-sm font-bold text-rose-700">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 font-bold mt-1">
                «{challengeToDelete.title}»
              </p>
            </div>

            <p className="text-xs text-stone-500 leading-relaxed bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200 text-center">
              سيتم حذف التحدي وسجلات المشاركة المرتبطة به نهائياً وتحديث السحابة فوراً.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setChallengeToDelete(null)}
                className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmDeleteChallenge}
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
