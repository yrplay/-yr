import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Download, Award, Calendar, CheckCircle2,
  Clock, BookOpen, Sparkles, Trophy, HeartHandshake, FileText,
  UserCheck, Shield, ChevronLeft, Check, FileSignature,
  Eye, Edit3, Palette, X, RefreshCw, Upload, Trash2, Printer,
  ScrollText, Star, Unlock, AlertTriangle, Save, Archive
} from 'lucide-react';
import { OfficialSeal } from '../components/OfficialSeal';
import { isStudentDefaultNoorania } from './MonthlyPlansView';
import { CertificateDefaultsConfig, ExamResultStatus, isStudentEffectivelyArchived, isPlanHistoricalOrArchived, isExamHistoricalOrArchived, deduplicateStudentsByName, hasStudentAbsenceWarningHistory, isSaqaaTrack } from '../types';
import { getHijriParts } from '../utils/hijriDate';
import {
  buildScopeFromCycleFilter,
  buildScopeFromMonthlyPlan,
  collectHistoricalHijriCycles,
  findBestCycleOrPlanScopeForStudent,
  isArchivedStudentInMonthOrCycle,
  resolveActiveCycleLabel
} from '../services/monthScopedArchivedFilter';
import {
  normalizeActiveTrackId,
  studentBelongsToTrack,
  resolveStudentTrackId,
  getTrackScopedPlans,
  examBelongsToTrack
} from '../services/trackScope';

const CERTIFICATE_DEFAULTS_STORAGE_KEY = 'ghaith_certificate_defaults_v1';

const readLocalCertificateDefaults = (): CertificateDefaultsConfig | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(CERTIFICATE_DEFAULTS_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalCertificateDefaults = (cfg: CertificateDefaultsConfig) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CERTIFICATE_DEFAULTS_STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
};

const resolveLatestCertificateDefaults = (
  ...candidates: Array<CertificateDefaultsConfig | undefined | null>
): CertificateDefaultsConfig | undefined => {
  let winner: CertificateDefaultsConfig | undefined;
  let winnerTime = -1;
  for (const c of candidates) {
    if (!c || typeof c !== 'object') continue;
    const parsedTime = c.updatedAt ? Date.parse(c.updatedAt) : 0;
    const t = Number.isFinite(parsedTime) ? parsedTime : 0;
    if (!winner || t >= winnerTime) {
      winner = c;
      winnerTime = t;
    }
  }
  return winner;
};

const downscaleSealImageForStorage = (dataUrl: string, maxDim = 480): Promise<string> =>
  new Promise(resolve => {
    if (!dataUrl || dataUrl.length <= 150000 || typeof Image === 'undefined') {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/png');
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

interface StudentPortfolioViewProps {
  initialStudentId?: string;
  initialCycleLabel?: string;
  onSelectStudent?: (studentId: string) => void;
  onNavigateToSection?: (section: string) => void;
}

export const StudentPortfolioView: React.FC<StudentPortfolioViewProps> = ({
  initialStudentId,
  initialCycleLabel,
  onNavigateToSection
}) => {
  const {
    students, circles, tracks, users, monthlyPlans, studentPlans,
    dailyRecords, attendanceRecords, studentAtqiniSubmissions,
    studentChallengeSubmissions, studentExamResults, monthlyExams,
    studentSubscriptions, challenges,
    allStudentScores, settings, showToast, updateSettings,
    saveStudentPlan, updateStudent, saveDailyRecord, saveExamResult,
    selectedTrackId
  } = useApp();

  const activeHijriYear = React.useMemo(() => {
    const p = getHijriParts();
    return p.year >= 1448 ? p.year : 1448;
  }, []);

  const activeCurrentCycleLabel = React.useMemo(
    () => resolveActiveCycleLabel(tracks, selectedTrackId, settings?.currentHijriMonth),
    [tracks, selectedTrackId, settings?.currentHijriMonth]
  );

  const archiveScopeCollections = React.useMemo(
    () => ({
      circles,
      tracks,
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
    }),
    [
      circles,
      tracks,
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
    ]
  );

  const initialTargetStudent = initialStudentId ? students.find(s => s.id === initialStudentId) : undefined;
  const isInitialStudentArchived = initialTargetStudent
    ? isStudentEffectivelyArchived(initialTargetStudent, circles, tracks)
    : false;

  const resolveScopeForTargetStudent = React.useCallback(
    (target: typeof initialTargetStudent): string => {
      if (!target) return 'active_current';
      const activeScope = buildScopeFromCycleFilter(activeCurrentCycleLabel, tracks, activeHijriYear);
      if (isArchivedStudentInMonthOrCycle(target, activeScope, archiveScopeCollections)) {
        return 'active_current';
      }
      const best = findBestCycleOrPlanScopeForStudent(target, archiveScopeCollections);
      if (best?.type === 'plan') return best.id;
      if (best?.type === 'cycle') return `cycle:${best.label}`;
      return 'active_current';
    },
    [activeCurrentCycleLabel, tracks, activeHijriYear, archiveScopeCollections]
  );

  const [selectedPortfolioScope, setSelectedPortfolioScope] = useState<string>(() => {
    if (initialCycleLabel && initialCycleLabel.trim() && initialCycleLabel.trim() !== activeCurrentCycleLabel.trim()) {
      return `cycle:${initialCycleLabel.trim()}`;
    }
    return isInitialStudentArchived ? resolveScopeForTargetStudent(initialTargetStudent) : 'active_current';
  });
  const [studentFilterMode, setStudentFilterMode] = useState<'all' | 'active' | 'archived'>(
    isInitialStudentArchived ? 'archived' : 'all'
  );

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);

  useEffect(() => {
    if (initialStudentId) {
      const target = students.find(s => s.id === initialStudentId);
      if (target && studentBelongsToTrack(target, circles, activeTrackId)) {
        const archived = isStudentEffectivelyArchived(target, circles, tracks);
        if (initialCycleLabel && initialCycleLabel.trim() && initialCycleLabel.trim() !== activeCurrentCycleLabel.trim()) {
          setSelectedPortfolioScope(`cycle:${initialCycleLabel.trim()}`);
        } else {
          setSelectedPortfolioScope(archived ? resolveScopeForTargetStudent(target) : 'active_current');
        }
        setStudentFilterMode(archived ? 'archived' : 'all');
        setSelectedStudentId(target.id);
      }
    }
  }, [initialStudentId, initialCycleLabel, activeCurrentCycleLabel, students, circles, tracks, activeTrackId, resolveScopeForTargetStudent]);

  const trackScopedStudents = React.useMemo(() => {
    const filtered = students.filter(s => studentBelongsToTrack(s, circles, activeTrackId));
    const deduped = deduplicateStudentsByName(filtered);
    if (initialStudentId && !deduped.some(s => s.id === initialStudentId)) {
      const exactTarget = filtered.find(s => s.id === initialStudentId);
      if (exactTarget) {
        return [exactTarget, ...deduped];
      }
    }
    return deduped;
  }, [students, circles, activeTrackId, initialStudentId]);

  const historicalCycleOptions = React.useMemo(() => {
    const base = collectHistoricalHijriCycles(trackScopedStudents, archiveScopeCollections, selectedTrackId).filter(
      label => label !== activeCurrentCycleLabel
    );
    if (initialCycleLabel && initialCycleLabel.trim() && initialCycleLabel.trim() !== activeCurrentCycleLabel.trim() && !base.includes(initialCycleLabel.trim())) {
      return [initialCycleLabel.trim(), ...base];
    }
    return base;
  }, [trackScopedStudents, archiveScopeCollections, selectedTrackId, activeCurrentCycleLabel, initialCycleLabel]);

  const trackScopedPlans = React.useMemo(
    () => getTrackScopedPlans({ plans: monthlyPlans, circles, activeTrackId }),
    [monthlyPlans, circles, activeTrackId]
  );

  const selectedPortfolioMonthScope = React.useMemo(() => {
    if (selectedPortfolioScope === 'active_current') {
      return buildScopeFromCycleFilter(activeCurrentCycleLabel, tracks, activeHijriYear);
    }
    if (selectedPortfolioScope.startsWith('cycle:')) {
      return buildScopeFromCycleFilter(selectedPortfolioScope.slice(6), tracks, activeHijriYear);
    }
    const plan = trackScopedPlans.find(p => p.id === selectedPortfolioScope)
      || (!activeTrackId ? monthlyPlans.find(p => p.id === selectedPortfolioScope) : undefined);
    if (plan) {
      return buildScopeFromMonthlyPlan(plan, tracks, activeHijriYear);
    }
    return buildScopeFromCycleFilter(activeCurrentCycleLabel, tracks, activeHijriYear);
  }, [selectedPortfolioScope, activeCurrentCycleLabel, tracks, activeHijriYear, trackScopedPlans, activeTrackId, monthlyPlans]);

  const activeScopeDisplayLabel = React.useMemo(() => {
    if (selectedPortfolioScope === 'active_current') return activeCurrentCycleLabel;
    if (selectedPortfolioScope.startsWith('cycle:')) return selectedPortfolioScope.slice(6);
    const plan = trackScopedPlans.find(p => p.id === selectedPortfolioScope)
      || (!activeTrackId ? monthlyPlans.find(p => p.id === selectedPortfolioScope) : undefined);
    return plan ? `${plan.title} (${plan.hijriMonth})` : activeCurrentCycleLabel;
  }, [selectedPortfolioScope, activeCurrentCycleLabel, trackScopedPlans, activeTrackId, monthlyPlans]);

  const activeList = React.useMemo(
    () => trackScopedStudents.filter(s => !isStudentEffectivelyArchived(s, circles, tracks)),
    [trackScopedStudents, circles, tracks]
  );

  const monthScopedArchivedList = React.useMemo(
    () =>
      trackScopedStudents.filter(
        s =>
          isStudentEffectivelyArchived(s, circles, tracks) &&
          isArchivedStudentInMonthOrCycle(s, selectedPortfolioMonthScope, archiveScopeCollections)
      ),
    [trackScopedStudents, circles, tracks, selectedPortfolioMonthScope, archiveScopeCollections]
  );

  const activeStudentsCount = activeList.length;
  const archivedStudentsCount = monthScopedArchivedList.length;

  const availableStudents = React.useMemo(() => {
    let base: typeof trackScopedStudents;
    if (studentFilterMode === 'archived') {
      base = monthScopedArchivedList;
    } else if (studentFilterMode === 'active') {
      base = activeList;
    } else {
      // في العرض المدمج: الطالبات النشطات + المؤرشفات اللاتي ينتمين للشهر الهجري / الدورة المحددة فقط
      base = [...activeList, ...monthScopedArchivedList];
    }
    if (initialStudentId && !base.some(s => s.id === initialStudentId)) {
      const exactTarget = trackScopedStudents.find(s => s.id === initialStudentId);
      if (exactTarget) {
        return [exactTarget, ...base];
      }
    }
    return base;
  }, [activeList, monthScopedArchivedList, studentFilterMode, initialStudentId, trackScopedStudents]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    if (initialStudentId && availableStudents.some(s => s.id === initialStudentId)) return initialStudentId;
    return availableStudents[0]?.id || '';
  });

  useEffect(() => {
    if (availableStudents.length === 0) {
      if (selectedStudentId !== '') setSelectedStudentId('');
      return;
    }
    if (!availableStudents.some(s => s.id === selectedStudentId)) {
      setSelectedStudentId(availableStudents[0].id);
    }
  }, [availableStudents, selectedStudentId]);

  const student = availableStudents.find(s => s.id === selectedStudentId) || availableStudents[0] || null;
  const circle = circles.find(c => c.id === student?.circleId);
  const studentTrackId = resolveStudentTrackId(student, circles) || activeTrackId || undefined;
  const track = (studentTrackId ? tracks.find(t => t.id === studentTrackId) : undefined) || tracks[0];
  const score = student ? allStudentScores[student.id] : undefined;
  const isSelectedStudentArchived = student ? isStudentEffectivelyArchived(student, circles, tracks) : false;
  const hasSelectedStudentAbsenceWarning = student
    ? hasStudentAbsenceWarningHistory(
        student,
        score?.absentUnexcusedCount ?? 0,
        isSaqaaTrack(track),
        score?.absentUnexcusedCount ?? 0,
        attendanceRecords.some(a => a.studentId === student.id && (a.reason || '').includes('تمت الاستعادة للحلقة'))
      )
    : false;

  // Active student plan strictly scoped to the student's track
  const studentTrackPlans = getTrackScopedPlans({
    plans: monthlyPlans,
    circles,
    activeTrackId: studentTrackId || null
  });
  const activeStudentPlan = studentPlans.find(sp => sp.studentId === student?.id && sp.status === 'active')
    || studentPlans.find(sp => sp.studentId === student?.id)
    || studentTrackPlans[0]
    || null;

  const currentPlan = studentTrackPlans.find(p => p.id === (activeStudentPlan as any)?.monthlyPlanId) || studentTrackPlans[0] || null;

  // Specific student records
  const studentAtqini = studentAtqiniSubmissions.filter(a => a.studentId === student?.id);
  const studentChallenges = studentChallengeSubmissions.filter(c => c.studentId === student?.id);
  const studentExams = studentExamResults.filter(e => e.studentId === student?.id);
  const scopePlan =
    selectedPortfolioScope !== 'active_current' && !selectedPortfolioScope.startsWith('cycle:')
      ? trackScopedPlans.find(p => p.id === selectedPortfolioScope)
      : undefined;
  const effectiveScopePlan = scopePlan || currentPlan || undefined;

  const trackExams = studentExams.filter(result => {
    const ex = monthlyExams.find(m => m.id === result.examId);
    return examBelongsToTrack(ex, circles, monthlyPlans, studentTrackId || null);
  });

  const examMatchesPlan = (examId: string, plan?: typeof currentPlan | null) => {
    if (!plan) return false;
    const ex = monthlyExams.find(m => m.id === examId);
    if (!ex) return false;
    if (ex.monthlyPlanId === plan.id) return true;
    const hijriHint = String(plan.hijriMonth || '').trim();
    if (hijriHint && `${ex.title || ''} ${ex.examDateHijri || ''}`.includes(hijriHint)) return true;
    return false;
  };

  const planMatchedExams = effectiveScopePlan
    ? trackExams.filter(r => examMatchesPlan(r.examId, effectiveScopePlan))
    : [];
  const activeTrackExams = trackExams.filter(r => {
    const ex = monthlyExams.find(m => m.id === r.examId);
    return !isExamHistoricalOrArchived(ex, monthlyExams, monthlyPlans);
  });

  const examCandidates = scopePlan
    ? planMatchedExams
    : planMatchedExams.length > 0
      ? planMatchedExams
      : activeTrackExams.length > 0
        ? activeTrackExams
        : trackExams;

  const isConcreteExamResult = (r: typeof studentExams[number]) =>
    (r.status === 'examined' || (!r.status && typeof r.score === 'number')) &&
    typeof r.score === 'number' &&
    Number.isFinite(r.score);

  const studentExam = [...examCandidates].sort((a, b) => {
    const gradedDiff = (isConcreteExamResult(b) ? 1 : 0) - (isConcreteExamResult(a) ? 1 : 0);
    if (gradedDiff !== 0) return gradedDiff;
    const aTime = Date.parse(a.evaluatedAt || '') || 0;
    const bTime = Date.parse(b.evaluatedAt || '') || 0;
    return bTime - aTime;
  })[0];

  const trackScopedExamDefs = monthlyExams.filter(ex =>
    examBelongsToTrack(ex, circles, monthlyPlans, studentTrackId || null)
  );
  const studentExamDef =
    trackScopedExamDefs.find(ex => ex.id === studentExam?.examId) ||
    trackScopedExamDefs.find(ex => examMatchesPlan(ex.id, effectiveScopePlan)) ||
    trackScopedExamDefs.find(ex => !isExamHistoricalOrArchived(ex, monthlyExams, monthlyPlans)) ||
    trackScopedExamDefs[0];
  const examMaxScore = studentExamDef?.maxScore || score?.examRawMax || 100;

  const effectiveExamStatus: ExamResultStatus | 'unrecorded' = !studentExam
    ? 'unrecorded'
    : studentExam.status
      ? studentExam.status
      : (studentExam.score === null || studentExam.score === undefined)
        ? 'postponed'
        : 'examined';

  const hasValidExamScore =
    effectiveExamStatus === 'examined' &&
    studentExam !== undefined &&
    typeof studentExam.score === 'number' &&
    Number.isFinite(studentExam.score);

  const examPercentage =
    hasValidExamScore && examMaxScore > 0
      ? Math.round((Math.min(examMaxScore, Math.max(0, studentExam!.score!)) / examMaxScore) * 100)
      : null;

  const examGradeBadge =
    examPercentage === null
      ? ''
      : examPercentage >= 95
        ? 'ممتاز مرتفع'
        : examPercentage >= 90
          ? 'ممتاز'
          : examPercentage >= 85
            ? 'جيد جداً مرتفع'
            : examPercentage >= 80
              ? 'جيد جداً'
              : examPercentage >= 75
                ? 'جيد مرتفع'
                : examPercentage >= 70
                  ? 'جيد'
                  : examPercentage >= 60
                    ? 'مقبول'
                    : 'يحتاج لمتابعة';

  const DEFAULT_TEACHER_NOTE =
    'طالبة مجتهدة ومثابرة، أظهرت إتقاناً متميزاً في الحفظ والتجويد والمراجعة مع رفيقتها. نوصي بالاستمرار على هذا النهج الراسخ.';
  const rawExamNotes = (studentExam?.notes || '').trim();
  const customExamNotes = rawExamNotes === 'رصد معتمد من ملف الإنجاز' ? '' : rawExamNotes;
  const customStudentNotes = (student?.notes || '').trim();
  const resolvedTeacherNotes = customExamNotes || customStudentNotes || DEFAULT_TEACHER_NOTE;

  const examActualText = hasValidExamScore
    ? `${studentExam!.score} درجة (${examPercentage}%)`
    : effectiveExamStatus === 'absent_unexcused'
      ? 'غائبة بدون عذر (0 درجة)'
      : effectiveExamStatus === 'exempt'
        ? 'معفاة / غير مطالبة'
        : 'لم تختبر / مؤجل';

  const examGradeCellText = hasValidExamScore
    ? `${studentExam!.score} من ${examMaxScore}`
    : effectiveExamStatus === 'absent_unexcused'
      ? `0 من ${examMaxScore}`
      : effectiveExamStatus === 'exempt'
        ? 'معفاة (—)'
        : 'مؤجل (—)';

  const isSaqaaMode = isSaqaaTrack(track);
  const hasNoRecordedScores = !score || (score.totalPossiblePoints ?? 0) <= 0;
  const displayFinalPercentage = hasNoRecordedScores ? 0 : (score?.finalPercentage ?? 0);
  const displayGradeLabel = hasNoRecordedScores ? 'قيد الرصد' : (score?.gradeLabel || 'قيد الرصد');
  const displayGradeLetter = hasNoRecordedScores ? '—' : (score?.gradeLetter || '—');
  const displayGradeColor = hasNoRecordedScores ? '#2D5A43' : (score?.gradeColor || '#2D5A43');
  const displayEarnedPoints = hasNoRecordedScores ? 0 : (score?.totalEarnedPoints ?? 0);
  const displayPossiblePoints = hasNoRecordedScores ? 0 : (score?.totalPossiblePoints ?? 0);

  const attendanceMaxScore = score?.attendanceMax ?? (isSaqaaMode ? 25 : 20);
  const attendanceEarnedScore = score ? (score.attendanceScore ?? 0) : 0;
  const memorizationMaxScore = score?.memorizationMax ?? 25;
  const memorizationEarnedScore = score ? (score.memorizationScore ?? 0) : 0;
  const conditionsMaxScore = score?.conditionsMax ?? 10;
  const atqiniMaxScore = score?.atqiniMax ?? 10;
  const atqiniEarnedScore = score ? (score.atqiniScore ?? 0) : 0;
  const challengesMaxScore = score?.challengesMax ?? 10;
  const challengesEarnedScore = score ? (score.challengesScore ?? 0) : 0;

  const teacher =
    users.find(u => u.id === circle?.teacherId) ||
    users.find(u => u.role === 'teacher' && Boolean(circle?.id) && Array.isArray(u.circleIds) && u.circleIds.includes(circle!.id)) ||
    users.find(u => u.role === 'teacher' && Boolean(circle?.teacherName) && u.name.trim() === String(circle?.teacherName || '').trim());
  const leader = users.find(u => u.role === 'leader');
  const teacherSig = teacher?.signatureUrl;
  const leaderSig = settings.leaderSignatureUrl || leader?.signatureUrl;

  const isNewMemPlanEnabled = (activeStudentPlan as any)?.newMemorization
    ? (activeStudentPlan as any).newMemorization.enabled !== false
    : true;
  const isFreeMemorization = Boolean((activeStudentPlan as any)?.newMemorization?.isFreeMemorization);

  const isNooraniaTrack = Boolean(
    (activeStudentPlan as any)?.minorRevision?.isNoorania ||
    (activeStudentPlan as any)?.minorRevision?.revisionType === 'نورانية' ||
    isStudentDefaultNoorania(student?.name)
  );
  const minorSectionLabel = isNooraniaTrack ? 'القاعدة النورانية' : 'المراجعة الصغرى';
  const targetMinorPages =
    (activeStudentPlan as any)?.minorRevision?.targetPages ?? (isNooraniaTrack ? 6 : 4);

  // الخطة تحدد المستهدف، وملخص السجلات اليومية هو المصدر الوحيد للمنجز.
  const targetNewPages = !isNewMemPlanEnabled || isFreeMemorization
    ? 0
    : ((activeStudentPlan as any)?.newMemorization?.targetPages ?? score?.newMemorizationPagesTarget ?? 8);
  const targetRevPages =
    (activeStudentPlan as any)?.tamkeenRevision?.targetPages ??
    (activeStudentPlan as any)?.revision?.targetPages ??
    score?.revisionPagesTarget ??
    4;
  const doneNewPages = score?.newMemorizationPagesDone ?? 0;
  const doneRevPages = score?.revisionPagesDone ?? 0;
  const doneMinorRevisionPages = score?.minorRevisionPagesDone ?? 0;
  const doneTamkeenPages = score?.tamkeenRevisionPagesDone ?? 0;
  const doneUnclassifiedRevisionPages = score?.unclassifiedRevisionPagesDone ?? 0;

  const totalAbsentDays = (score?.absentUnexcusedCount || 0) + (score?.absentExcusedCount || 0);
  const totalActiveWeeksCount = score?.totalActiveWeeksCount ?? 4;
  const weeklyStarsCount = score?.weeklyStarsCount ?? Math.max(0, totalActiveWeeksCount - totalAbsentDays);
  const weeklyStarsEmojis = weeklyStarsCount > 0 ? '🌟'.repeat(weeklyStarsCount) : 'لا توجد نجوم هذا الشهر';
  const hasFullWeeklyStarsHonor = score?.hasFullWeeklyStarsHonor ?? (weeklyStarsCount >= totalActiveWeeksCount && totalAbsentDays === 0);

  // تفصيل سقاء الغيم (مقيد بمسار سقاء الغيم فقط)
  const saqaaAttendanceRecords = React.useMemo(() => {
    if (!isSaqaaMode || !student) return [];
    return attendanceRecords.filter(a => a.studentId === student.id);
  }, [isSaqaaMode, student, attendanceRecords]);

  const saqaaEarlyCount = saqaaAttendanceRecords.filter(
    a => a.earlyPrepCardSent === true
  ).length;
  const saqaaTotalCompletedCards = saqaaAttendanceRecords.filter(
    a => a.status === 'present' || a.achievementCardSent === true || a.earlyPrepCardSent === true
  ).length;
  const saqaaExcusedCardsCount = saqaaAttendanceRecords.filter(a => a.status === 'absent_excused').length;
  const saqaaMissedCardsCount = saqaaAttendanceRecords.filter(a => a.status === 'absent_unexcused').length;
  const saqaaRecordedCardsTotal = saqaaAttendanceRecords.filter(
    a => a.status === 'present' || a.status === 'late' || a.status === 'absent_excused' || a.status === 'absent_unexcused'
  ).length;
  const saqaaCardCompletionPct = saqaaRecordedCardsTotal > 0
    ? Math.min(100, Math.round((saqaaTotalCompletedCards / saqaaRecordedCardsTotal) * 100))
    : 0;
  const saqaaDailyPortionSize = student?.dailyMemorizationTarget === 'full_page' ? 1 : 0.5;
  const saqaaDailyPortionLabel = student?.dailyMemorizationTarget === 'full_page' ? 'صفحة كاملة يومياً' : 'نصف صفحة يومياً';
  const saqaaEstimatedCardPages = Number((saqaaTotalCompletedCards * saqaaDailyPortionSize).toFixed(2));
  const saqaaDoneNewPages = doneNewPages > 0 ? doneNewPages : saqaaEstimatedCardPages;
  const saqaaDailyCardMax = score?.saqaaDailyCardMax ?? 25;
  const saqaaDailyCardScore = score?.saqaaDailyCardScore ?? 0;
  const saqaaEarlyPrepMax = score?.saqaaEarlyPrepMax ?? 10;
  const saqaaEarlyPrepScore = score?.saqaaEarlyPrepScore ?? 0;
  const saqaaCumulativeRevMax = score?.saqaaCumulativeRevMax ?? 15;
  const saqaaCumulativeRevScore = score?.saqaaCumulativeRevScore ?? 0;
  const saqaaCumulativeDaysDone = score?.saqaaCumulativeDaysDone ?? 0;
  const saqaaCumulativeDaysEligible = score?.saqaaCumulativeDaysEligible ?? 0;
  const saqaaWeeklySessionMax = score?.saqaaWeeklySessionMax ?? 25;
  const saqaaWeeklySessionScore = score?.saqaaWeeklySessionScore ?? 0;
  const saqaaChallengesEarnedRaw = score?.saqaaChallengesEarnedRaw ?? studentChallenges.reduce((sum, c) => sum + (Number(c.totalPointsEarned) || 0), 0);
  const saqaaChallengesCount = score?.saqaaChallengesCount ?? studentChallenges.length;
  const saqaaDailyCardEval = saqaaRecordedCardsTotal === 0
    ? {
        badgeText: 'قيد الرصد - لم تُرصد بطاقات يومية بعد',
        badgeClass: 'bg-stone-50 text-stone-700 border-stone-200',
        barColor: '#2D5A43',
        htmlColor: '#2D5A43',
        htmlBg: '#EDF3EF',
        htmlBorder: '#B7D4C2'
      }
    : saqaaCardCompletionPct >= 85
    ? {
        badgeText: 'التزام متميز بالبطاقة اليومية',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        barColor: '#2D5A43',
        htmlColor: '#047857',
        htmlBg: '#ecfdf5',
        htmlBorder: '#a7f3d0'
      }
    : saqaaCardCompletionPct >= 65
    ? {
        badgeText: 'التزام جيد - يُوصى بالمواظبة اليومية',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        barColor: '#D97706',
        htmlColor: '#b45309',
        htmlBg: '#fffbeb',
        htmlBorder: '#fde68a'
      }
    : {
        badgeText: 'تحتاج إلى متابعة في إنجاز البطاقة اليومية',
        badgeClass: 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]',
        barColor: '#9A5643',
        htmlColor: '#9A5643',
        htmlBg: '#FDF6F2',
        htmlBorder: '#E5C3B3'
      };

  const saqaaWeeklyBreakdown = React.useMemo(() => {
    if (!isSaqaaMode || !student) {
      return {
        sessions: [] as NonNullable<typeof settings.saqaaWeeklySessions>,
        presentCount: 0,
        excusedCount: 0,
        unexcusedCount: 0,
        totalPages: 0,
        avgGrade: '0',
        latestSession: undefined as NonNullable<typeof settings.saqaaWeeklySessions>[number] | undefined
      };
    }
    const sessions = (settings?.saqaaWeeklySessions || [])
      .filter(
        ws =>
          ws &&
          ws.studentId === student.id &&
          ((ws.attendanceStatus && ws.attendanceStatus !== 'unrecorded') ||
            (ws.surahOrPortion || '').trim().length > 0 ||
            (Number(ws.pagesCount) || 0) > 0)
      )
      .sort((a, b) => (Date.parse(b.date || b.updatedAt || '') || 0) - (Date.parse(a.date || a.updatedAt || '') || 0));
    const presentCount = sessions.filter(ws => ws.attendanceStatus === 'present').length;
    const excusedCount = sessions.filter(ws => ws.attendanceStatus === 'absent_excused').length;
    const unexcusedCount = sessions.filter(ws => ws.attendanceStatus === 'absent_unexcused').length;
    const totalPages = Number(sessions.reduce((sum, ws) => sum + (Number(ws.pagesCount) || 0), 0).toFixed(2));
    const graded = sessions.filter(
      ws =>
        ws.attendanceStatus !== 'absent_unexcused' &&
        ((ws.attendanceStatus && ws.attendanceStatus !== 'unrecorded') ||
          (ws.surahOrPortion || '').trim().length > 0 ||
          (Number(ws.pagesCount) || 0) > 0)
    );
    const avgGrade = graded.length > 0
      ? (graded.reduce((sum, ws) => sum + (Number(ws.evaluationGrade) || 0), 0) / graded.length).toFixed(1)
      : '0';
    return {
      sessions,
      presentCount,
      excusedCount,
      unexcusedCount,
      totalPages,
      avgGrade,
      latestSession: sessions[0]
    };
  }, [isSaqaaMode, student, settings?.saqaaWeeklySessions]);

  // حساب معدل الالتزام بمعايير التحضير والإتقان (من 10 ونسبة مئوية %)
  const studentDailyCompleted = dailyRecords.filter(d => d.studentId === student?.id && d.status === 'completed');
  const prepAvgOutOf10 = studentDailyCompleted.length > 0
    ? Number((score?.preparationAvgOutOf10 ?? score?.conditionsFulfilledScore ?? 10).toFixed(1))
    : 10;
  const prepRatePercent = studentDailyCompleted.length > 0
    ? Math.min(100, Math.max(0, score?.preparationRatePercent ?? Math.round(prepAvgOutOf10 * 10)))
    : 100;
  const prepEvaluation = prepAvgOutOf10 >= 9
    ? {
        badgeText: 'ممتازة وملتزمة بالتحضير المتقن',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        barColor: '#2D5A43',
        htmlColor: '#047857',
        htmlBg: '#ecfdf5',
        htmlBorder: '#a7f3d0'
      }
    : prepAvgOutOf10 >= 7
    ? {
        badgeText: 'جيدة جداً - تحتاج زيادة التكرار',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        barColor: '#D97706',
        htmlColor: '#b45309',
        htmlBg: '#fffbeb',
        htmlBorder: '#fde68a'
      }
    : {
        badgeText: 'دون المستوى المطلوب - يلزم العناية بالاستماع والتكرار',
        badgeClass: 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]',
        barColor: '#9A5643',
        htmlColor: '#9A5643',
        htmlBg: '#FDF6F2',
        htmlBorder: '#E5C3B3'
      };

  const getResolvedCertificateDefaults = React.useCallback(() => {
    const saved = resolveLatestCertificateDefaults(
      readLocalCertificateDefaults(),
      settings.certificateDefaults
    );
    return {
      hasSaved: Boolean(saved),
      primaryColor: saved?.primaryColor || settings.primaryColor || '#8E5364',
      secondaryColor: saved?.secondaryColor || settings.secondaryColor || '#2D5A43',
      customCertDate:
        saved?.customCertDate && saved.customCertDate.trim()
          ? saved.customCertDate
          : `${settings.currentHijriMonth || 'ربيع الآخر - جمادى الأولى'} ${settings.academicYear || '١٤٤٦هـ'}`,
      showSeal: saved?.showOfficialSeal !== undefined ? saved.showOfficialSeal : settings.showOfficialSeal !== false,
      showTeacherSig: saved?.showTeacherSig !== undefined ? saved.showTeacherSig : true,
      showLeaderSig: saved?.showLeaderSig !== undefined ? saved.showLeaderSig : true,
      sealImageUrl: saved?.sealImageUrl !== undefined ? saved.sealImageUrl : (settings.sealImageUrl || '')
    };
  }, [
    settings.certificateDefaults,
    settings.primaryColor,
    settings.secondaryColor,
    settings.currentHijriMonth,
    settings.academicYear,
    settings.showOfficialSeal,
    settings.sealImageUrl
  ]);

  const initialCertDefaults = React.useMemo(() => getResolvedCertificateDefaults(), []);

  // Dynamic Free Color Customization state
  const [customPrimaryColor, setCustomPrimaryColor] = useState<string>(initialCertDefaults.primaryColor);
  const [customSecondaryColor, setCustomSecondaryColor] = useState<string>(initialCertDefaults.secondaryColor);

  // Manually editable certificate Hijri date
  const [customCertDate, setCustomCertDate] = useState<string>(initialCertDefaults.customCertDate);

  // Real-time toggles for seal and signatures
  const [showSeal, setShowSeal] = useState<boolean>(initialCertDefaults.showSeal);
  const [showTeacherSig, setShowTeacherSig] = useState<boolean>(initialCertDefaults.showTeacherSig);
  const [showLeaderSig, setShowLeaderSig] = useState<boolean>(initialCertDefaults.showLeaderSig);
  const [customSealImageUrl, setCustomSealImageUrl] = useState<string>(initialCertDefaults.sealImageUrl);
  const [certDefaultsSaved, setCertDefaultsSaved] = useState<boolean>(false);
  const certSavedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal states
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [showQuickEditModal, setShowQuickEditModal] = useState<boolean>(false);

  const applySavedCertificateDefaults = React.useCallback(() => {
    const resolved = getResolvedCertificateDefaults();
    setCustomPrimaryColor(resolved.primaryColor);
    setCustomSecondaryColor(resolved.secondaryColor);
    setCustomCertDate(resolved.customCertDate);
    setShowSeal(resolved.showSeal);
    setShowTeacherSig(resolved.showTeacherSig);
    setShowLeaderSig(resolved.showLeaderSig);
    setCustomSealImageUrl(resolved.sealImageUrl);
  }, [getResolvedCertificateDefaults]);

  const applySavedCertificateDefaultsRef = React.useRef(applySavedCertificateDefaults);
  applySavedCertificateDefaultsRef.current = applySavedCertificateDefaults;

  // Synchronize when cloud/settings certificateDefaults hydrate or change (outside active modal editing)
  useEffect(() => {
    if (settings.certificateDefaults) {
      const merged = resolveLatestCertificateDefaults(
        readLocalCertificateDefaults(),
        settings.certificateDefaults
      );
      if (merged) {
        writeLocalCertificateDefaults(merged);
      }
    }
    if (!showPreviewModal) {
      applySavedCertificateDefaultsRef.current();
    }
  }, [settings.certificateDefaults, settings.sealImageUrl, showPreviewModal]);

  // Auto-load & pre-fill saved defaults whenever opening certificate preview modal or switching student
  useEffect(() => {
    if (showPreviewModal) {
      applySavedCertificateDefaultsRef.current();
    }
  }, [showPreviewModal, selectedStudentId]);

  useEffect(() => {
    return () => {
      if (certSavedTimerRef.current) {
        clearTimeout(certSavedTimerRef.current);
      }
    };
  }, []);

  // Quick edit student achievement form state
  const [quickEditForm, setQuickEditForm] = useState<{
    targetPages: number;
    actualPages: number;
    revisionTargetPages: number;
    revisionActualPages: number;
    notes: string;
    examStatus: ExamResultStatus;
    examScore: number | null;
  }>({
    targetPages: targetNewPages,
    actualPages: doneNewPages,
    revisionTargetPages: targetRevPages,
    revisionActualPages: doneRevPages,
    notes: customExamNotes || customStudentNotes || '',
    examStatus: effectiveExamStatus === 'unrecorded' ? 'postponed' : effectiveExamStatus,
    examScore: hasValidExamScore ? studentExam!.score : effectiveExamStatus === 'absent_unexcused' ? 0 : null
  });

  // Sync quick edit form when student or exam result changes
  useEffect(() => {
    setQuickEditForm({
      targetPages: targetNewPages,
      actualPages: doneNewPages,
      revisionTargetPages: targetRevPages,
      revisionActualPages: doneRevPages,
      notes: customExamNotes || customStudentNotes || '',
      examStatus: effectiveExamStatus === 'unrecorded' ? 'postponed' : effectiveExamStatus,
      examScore: hasValidExamScore ? studentExam!.score : effectiveExamStatus === 'absent_unexcused' ? 0 : null
    });
  }, [selectedStudentId, activeStudentPlan, score, studentExam, effectiveExamStatus, hasValidExamScore, customExamNotes, customStudentNotes]);

  // Preset theme color swatches for quick selection
  const presetPalettes = [
    { name: 'العنابي الأصيل', primary: '#8E5364', secondary: '#2D5A43' },
    { name: 'الزمردي القرآني', primary: '#2D5A43', secondary: '#8E5364' },
    { name: 'الكحلي الملكي', primary: '#1E3A8A', secondary: '#B45309' },
    { name: 'الذهبي التراثي', primary: '#B45309', secondary: '#1E3A8A' },
    { name: 'الزيتي العتيق', primary: '#3F6212', secondary: '#78350F' },
    { name: 'البنفسجي الوقور', primary: '#6B21A8', secondary: '#047857' },
    { name: 'العنابي الداكن', primary: '#831843', secondary: '#1E293B' }
  ];

  const handleCustomSealUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('حجم صورة الختم يجب أن يكون أقل من 2 ميجابايت', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async ev => {
      const rawDataUrl = ev.target?.result as string;
      const dataUrl = await downscaleSealImageForStorage(rawDataUrl, 480);
      setCustomSealImageUrl(dataUrl);
      setShowSeal(true);
      const existingDefaults = resolveLatestCertificateDefaults(
        readLocalCertificateDefaults(),
        settings.certificateDefaults
      );
      if (existingDefaults) {
        const updatedDefaults: CertificateDefaultsConfig = {
          ...existingDefaults,
          sealImageUrl: dataUrl,
          showOfficialSeal: true,
          updatedAt: new Date().toISOString()
        };
        writeLocalCertificateDefaults(updatedDefaults);
        await updateSettings({ sealImageUrl: dataUrl, certificateDefaults: updatedDefaults }, true);
      } else {
        await updateSettings({ sealImageUrl: dataUrl }, true);
      }
      showToast('تم حفظ وتركيب صورة الختم المخصص بنجاح 💮');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveCustomSeal = async () => {
    setCustomSealImageUrl('');
    const existingDefaults = resolveLatestCertificateDefaults(
      readLocalCertificateDefaults(),
      settings.certificateDefaults
    );
    if (existingDefaults) {
      const updatedDefaults: CertificateDefaultsConfig = {
        ...existingDefaults,
        sealImageUrl: '',
        updatedAt: new Date().toISOString()
      };
      writeLocalCertificateDefaults(updatedDefaults);
      await updateSettings({ sealImageUrl: '', certificateDefaults: updatedDefaults }, true);
    } else {
      await updateSettings({ sealImageUrl: '' }, true);
    }
    showToast('تم حذف صورة الختم المخصص والعودة للختم النظامي');
  };

  const handleSaveCertificateDefaults = async () => {
    const nextDefaults: CertificateDefaultsConfig = {
      primaryColor: customPrimaryColor,
      secondaryColor: customSecondaryColor,
      customCertDate:
        customCertDate.trim() ||
        `${settings.currentHijriMonth || 'ربيع الآخر - جمادى الأولى'} ${settings.academicYear || '١٤٤٦هـ'}`,
      showOfficialSeal: showSeal,
      showTeacherSig,
      showLeaderSig,
      sealImageUrl: customSealImageUrl,
      updatedAt: new Date().toISOString()
    };

    writeLocalCertificateDefaults(nextDefaults);

    setCertDefaultsSaved(true);
    if (certSavedTimerRef.current) clearTimeout(certSavedTimerRef.current);
    certSavedTimerRef.current = setTimeout(() => {
      setCertDefaultsSaved(false);
    }, 2800);

    showToast('تم حفظ إعدادات الشهادة (الألوان، التاريخ، والأختام) كافتراضي لجميع الطالبات');

    await updateSettings(
      {
        certificateDefaults: nextDefaults,
        sealImageUrl: customSealImageUrl
      },
      true
    );
  };

  const handleSaveQuickEdit = async () => {
    if (!student) return;
    try {
      // 1. Update student plan directly with official accomplished targets
      await saveStudentPlan({
        id: (activeStudentPlan as any)?.id,
        studentId: student.id,
        monthlyPlanId: currentPlan?.id || 'mp-1',
        newMemorization: {
          ...((activeStudentPlan as any)?.newMemorization || {}),
          targetPages: Number(quickEditForm.targetPages),
          actualPages: Number(quickEditForm.actualPages)
        },
        revision: {
          ...((activeStudentPlan as any)?.revision || {}),
          targetPages: Number(quickEditForm.revisionTargetPages),
          actualPages: Number(quickEditForm.revisionActualPages)
        },
        status: 'active'
      });

      // 3. Update student notes
      if (quickEditForm.notes !== student.notes) {
        await updateStudent(student.id, { notes: quickEditForm.notes });
      }

      // 4. Update exam status, score & synced teacher notes accurately
      await saveExamResult({
        studentId: student.id,
        examId: studentExam?.examId || studentExamDef?.id || trackScopedExamDefs[0]?.id || '',
        status: quickEditForm.examStatus,
        score:
          quickEditForm.examStatus === 'postponed' || quickEditForm.examStatus === 'exempt'
            ? null
            : quickEditForm.examStatus === 'absent_unexcused'
              ? 0
              : (quickEditForm.examScore !== null && !Number.isNaN(Number(quickEditForm.examScore))
                  ? Number(quickEditForm.examScore)
                  : null),
        notes: quickEditForm.notes
      });

      setShowQuickEditModal(false);
      showToast('تم حفظ وتحديث بيانات الخطة والصفحات المنجزة بنجاح ✅', 'success');
    } catch (err: any) {
      showToast('تعذر حفظ البيانات: ' + err.message, 'error');
    }
  };

  // Generate pure, self-contained HTML certificate
  const buildCertificateHtmlString = () => {
    if (!student) return '';
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>شهادة إنجاز معتمدة - ${student.name} - مقرأة ${settings.name}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Tajawal', sans-serif;
      background: #FAF7F5;
      color: #2D2426;
      padding: 24px 15px;
      direction: rtl;
    }
    .cert-card {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      border: 3px solid ${customPrimaryColor};
      border-radius: 20px;
      padding: 26px 32px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.06);
      position: relative;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #E8DFD8;
      padding-bottom: 14px;
      margin-bottom: 14px;
    }
    .header h1 {
      font-family: 'Amiri', serif;
      font-size: 28px;
      color: #1c1917;
      margin-bottom: 2px;
    }
    .badge-top {
      background: ${customPrimaryColor}15;
      color: ${customPrimaryColor};
      padding: 5px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: bold;
      border: 1px solid ${customPrimaryColor}35;
      display: inline-block;
    }
    .student-banner {
      background: linear-gradient(135deg, ${customPrimaryColor}0d, ${customSecondaryColor}0d);
      border: 1px solid ${customPrimaryColor}30;
      border-radius: 14px;
      padding: 12px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }
    .student-name {
      font-size: 23px;
      font-weight: 800;
      color: ${customPrimaryColor};
      font-family: 'Amiri', serif;
    }
    .stat-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .stat-box {
      background: #FCFAF8;
      border: 1px solid #EFE8E2;
      border-radius: 12px;
      padding: 8px 6px;
      text-align: center;
    }
    .stat-label { font-size: 10.5px; color: #78716c; margin-bottom: 2px; }
    .stat-value { font-size: 15px; font-weight: bold; color: #1c1917; }
    .section-title {
      font-size: 13px;
      font-weight: bold;
      color: #1c1917;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .table-custom {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 11px;
    }
    .table-custom th, .table-custom td {
      border: 1px solid #EAE2DB;
      padding: 6px 8px;
      text-align: right;
    }
    .table-custom th {
      background: #F7EFE9;
      font-weight: bold;
    }
    .remarks-box {
      background: #FCFAF8;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid #EFE8E2;
      margin-bottom: 12px;
      font-size: 11.5px;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 14px;
      border-top: 2px solid #E8DFD8;
      padding-top: 12px;
    }
    .seal {
      width: 78px;
      height: 78px;
      border-radius: 50%;
      border: 3.5px double ${customPrimaryColor};
      color: ${customPrimaryColor};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: bold;
      transform: rotate(-6deg);
    }
    .seal-img {
      width: 76px;
      height: 76px;
      object-fit: contain;
      transform: rotate(-5deg);
      filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));
    }
    .dev-credit {
      margin-top: 10px;
      text-align: center;
      font-size: 9.5px;
      color: #a8a29e;
      font-family: sans-serif;
    }
    @page {
      size: A4 landscape;
      margin: 5mm;
    }
    @media print {
      html, body {
        width: 100% !important;
        height: 100% !important;
        max-height: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: white !important;
        overflow: hidden !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        page-break-inside: avoid !important;
        page-break-after: avoid !important;
        break-inside: avoid !important;
      }
      .no-print { display: none !important; }
      .cert-card {
        box-shadow: none !important;
        border-width: 2.5px !important;
        border-radius: 16px !important;
        max-width: 100% !important;
        width: 100% !important;
        height: calc(100vh - 10mm) !important;
        max-height: calc(100vh - 10mm) !important;
        padding: 12px 20px !important;
        margin: 0 auto !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        box-sizing: border-box !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: space-between !important;
      }
      .header {
        padding-bottom: 6px !important;
        margin-bottom: 6px !important;
      }
      .header h1 {
        font-size: 21px !important;
      }
      .header p {
        font-size: 10.5px !important;
      }
      .badge-top {
        font-size: 10px !important;
        padding: 3px 8px !important;
      }
      .student-banner {
        padding: 6px 12px !important;
        margin-bottom: 6px !important;
        border-radius: 10px !important;
      }
      .student-name {
        font-size: 18px !important;
      }
      .stat-grid {
        gap: 5px !important;
        margin-bottom: 6px !important;
      }
      .stat-box {
        padding: 4px 3px !important;
        border-radius: 6px !important;
      }
      .stat-label {
        font-size: 9px !important;
      }
      .stat-value {
        font-size: 12.5px !important;
      }
      .section-title {
        font-size: 11px !important;
        margin-bottom: 3px !important;
      }
      .table-custom {
        margin-bottom: 6px !important;
        font-size: 9.5px !important;
      }
      .table-custom th, .table-custom td {
        padding: 3px 5px !important;
      }
      .remarks-box {
        padding: 5px 8px !important;
        margin-bottom: 5px !important;
        font-size: 10px !important;
      }
      .footer {
        margin-top: 5px !important;
        padding-top: 5px !important;
      }
      .seal {
        width: 58px !important;
        height: 58px !important;
        font-size: 8px !important;
      }
      .seal-img {
        width: 56px !important;
        height: 56px !important;
      }
      .dev-credit {
        margin-top: 2px !important;
        font-size: 7.5px !important;
      }
    }
  </style>
</head>
<body>
  <!-- Print and Save PDF button visible on browser, hidden in print -->
  <div class="no-print" style="text-align: center; margin: 0 auto 16px auto; max-width: 900px;">
    <button onclick="window.print()" style="padding: 10px 26px; background: ${customPrimaryColor}; color: white; border: none; border-radius: 14px; font-family: 'Tajawal', sans-serif; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,0.15); display: inline-flex; align-items: center; gap: 8px; transition: transform 0.1s;" onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
      <span style="font-size: 16px;">🖨️</span>
      <span>طباعة الشهادة أو حفظ كـ PDF الآن</span>
    </button>
  </div>
  <div class="cert-card">
    <div class="header">
      <div style="display: flex; align-items: center; gap: 16px;">
        ${settings.logoUrl ? `
          <img src="${settings.logoUrl}" alt="شعار مقرأة ${settings.name}" style="height: 65px; max-width: 130px; object-fit: contain; border-radius: 12px; background: white; padding: 2px; border: 1px solid #E8DFD8;" />
        ` : `
          <div style="width: 58px; height: 58px; border-radius: 16px; background: ${customPrimaryColor}15; border: 1.5px solid ${customPrimaryColor}35; display: flex; align-items: center; justify-content: center; font-size: 28px;">
            📖
          </div>
        `}
        <div>
          <h1>مقرأة ${settings.name}</h1>
          <p style="font-size: 13px; color: #78716c;">${settings.subtitle} • ${track.name}</p>
          <p style="font-size: 12px; color: #a8a29e;">إشراف قائدة المقرأة: <strong>${settings.leaderName}</strong></p>
        </div>
      </div>
      <div style="text-align: left;">
        <span class="badge-top">تقرير إنجاز شهري معتمد</span>
        <p style="font-size: 11px; color: #78716c; margin-top: 6px; font-weight: bold;">${customCertDate}</p>
      </div>
    </div>

    <div class="student-banner">
      <div>
        <div style="font-size: 12px; color: #78716c; margin-bottom: 2px;">اسم الطالبة المتميزة:</div>
        <div class="student-name">${student.name}</div>
        <div style="font-size: 12px; color: #78716c; margin-top: 4px;">
          الكود: <strong>${student.code}</strong> • حلقة: <strong>${circle?.name}</strong> • المعلمة: <strong>${circle?.teacherName}</strong>
        </div>
      </div>
      <div style="text-align: center; background: white; padding: 12px 24px; border-radius: 14px; border: 1px solid #E5D5D9;">
        <div style="font-size: 11px; color: #78716c;">النسبة المئوية والتقدير</div>
        <div style="font-size: 28px; font-weight: 900; color: ${customPrimaryColor};">${displayFinalPercentage}%</div>
        <div style="font-size: 12px; font-weight: bold; color: ${displayGradeColor};">${displayGradeLabel}</div>
      </div>
    </div>

    ${isSaqaaMode ? `
    <div class="stat-grid">
      <div class="stat-box">
        <div class="stat-label">البطاقة اليومية (٥ أيام)</div>
        <div class="stat-value" style="color: ${customSecondaryColor};">${saqaaCardCompletionPct}%</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">${saqaaTotalCompletedCards} من ${saqaaRecordedCardsTotal} بطاقات</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">الإنجاز المبكر</div>
        <div class="stat-value" style="color: #9A5643;">${saqaaEarlyCount} بطاقات</div>
        <div style="font-size: 9px; color: #a8a29e; margin-top: 2px;">٥ فجراً إلى ٥ عصراً</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">الحفظ الجديد المنجز</div>
        <div class="stat-value">${saqaaDoneNewPages} ص</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">${saqaaDailyPortionLabel}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">المراجعة التراكمية</div>
        <div class="stat-value">${saqaaCumulativeDaysEligible > 0 ? `${saqaaCumulativeDaysDone}/${saqaaCumulativeDaysEligible} يوم` : 'اليوم 2+'}</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">سحب المحفوظ يومياً</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">الجلسات الأسبوعية</div>
        <div class="stat-value" style="color: ${customPrimaryColor};">${saqaaWeeklyBreakdown.presentCount} حضور</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">تقييم: ${saqaaWeeklyBreakdown.avgGrade}/10 · ${saqaaWeeklyBreakdown.totalPages} وجه</div>
      </div>
    </div>

    <div class="section-title">تفاصيل الأداء التراكمي المعتمد (مسار سقاء الغيم):</div>
    <table class="table-custom">
      <thead>
        <tr>
          <th>المجال / المعيار</th>
          <th>الضابط المعتمد</th>
          <th>المنجز الفعلي</th>
          <th>الدرجة</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>البطاقة اليومية (الحفظ الذاتي ٥ أيام)</strong></td>
          <td>الاستماع، السرد الذاتي، الصلاة، الرفيقة</td>
          <td>
            <div>نسبة ${saqaaCardCompletionPct}% • أنجزت: ${saqaaTotalCompletedCards} يوم (${saqaaExcusedCardsCount} بعذر • ${saqaaMissedCardsCount} لم تنجز)</div>
            <div style="margin-top: 2px; color: #57534e;">الحفظ الجديد المنجز: <strong>${saqaaDoneNewPages} صفحة</strong> (${saqaaDailyPortionLabel})</div>
          </td>
          <td><strong>${saqaaDailyCardScore} من ${saqaaDailyCardMax}</strong></td>
        </tr>
        <tr>
          <td><strong>الإنجاز المبكر</strong></td>
          <td>خلال ٥ أيام (من ٥ فجراً إلى ٥ عصراً)</td>
          <td>${saqaaEarlyCount} بطاقات مبكرة من أصل ${saqaaRecordedCardsTotal}</td>
          <td><strong>${saqaaEarlyPrepScore} من ${saqaaEarlyPrepMax}</strong></td>
        </tr>
        <tr>
          <td><strong>المراجعة التراكمية اليومية</strong></td>
          <td>سحب المحفوظ السابق بدءاً من اليوم الثاني</td>
          <td>${saqaaCumulativeDaysEligible > 0 ? `${saqaaCumulativeDaysDone} من ${saqaaCumulativeDaysEligible} أيام منجزة` : 'تبدأ من اليوم الثاني في الدورة'}</td>
          <td><strong>${saqaaCumulativeRevScore} من ${saqaaCumulativeRevMax}</strong></td>
        </tr>
        <tr>
          <td><strong>الجلسات الأسبوعية (التسميع والحضور)</strong></td>
          <td>حضور جلسة التسميع وإتقانها</td>
          <td>حضرت وسمّعت: ${saqaaWeeklyBreakdown.presentCount} • بعذر: ${saqaaWeeklyBreakdown.excusedCount} • بدون عذر: ${saqaaWeeklyBreakdown.unexcusedCount} • ${saqaaWeeklyBreakdown.totalPages} وجه (متوسط ${saqaaWeeklyBreakdown.avgGrade}/10)</td>
          <td><strong>${saqaaWeeklySessionScore} من ${saqaaWeeklySessionMax}</strong></td>
        </tr>
        <tr>
          <td><strong>التحديات المستمرة</strong></td>
          <td>يومية، تنافسية بين المجموعات، أو فردية</td>
          <td>${saqaaChallengesCount} مشاركات • +${saqaaChallengesEarnedRaw} نقطة مكتسبة</td>
          <td><strong>${challengesEarnedScore} من ${challengesMaxScore}</strong></td>
        </tr>
        <tr>
          <td><strong>الاختبار الشهري الختامي</strong></td>
          <td>${studentExam?.customPortion || 'الاختبار الختامي في نهاية الدورة'}</td>
          <td><span style="display:inline-block; padding: 2px 8px; border-radius: 8px; background: ${hasValidExamScore ? '#ecfdf5' : effectiveExamStatus === 'absent_unexcused' ? '#fff1f2' : '#f5f5f4'}; color: ${hasValidExamScore ? '#047857' : effectiveExamStatus === 'absent_unexcused' ? '#be123c' : '#57534e'}; font-weight: bold;">${examActualText}</span></td>
          <td><strong>${examGradeCellText}</strong></td>
        </tr>
      </tbody>
    </table>
    ` : `
    <div class="stat-grid">
      <div class="stat-box">
        <div class="stat-label">نسبة الحضور</div>
        <div class="stat-value" style="color: ${customSecondaryColor};">${score?.attendanceRate || 0}%</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">${score?.presentCount || 0} جلسات</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">أيام الغياب</div>
        <div class="stat-value" style="color: ${totalAbsentDays > 0 ? '#b91c1c' : customSecondaryColor};">${totalAbsentDays} أيام</div>
        <div style="font-size: 9px; color: #a8a29e; margin-top: 2px;">${score?.absentExcusedCount || 0} بعذر • ${score?.absentUnexcusedCount || 0} دون عذر</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">${isFreeMemorization ? 'نوع الخطة: الحفظ الحر' : 'الحفظ الجديد المنجز'}</div>
        <div class="stat-value">${isFreeMemorization ? `${doneNewPages} صفحة متقنة 🌟` : `${doneNewPages} ص`}</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">${isFreeMemorization ? `إجمالي المنجز: ${doneNewPages} صفحة متقنة 🌟` : `المستهدف: ${targetNewPages} ص`}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">${minorSectionLabel}</div>
        <div class="stat-value">${doneMinorRevisionPages} ${isNooraniaTrack ? 'درس/ص' : 'ص'}</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">المستهدف: ${targetMinorPages} ${isNooraniaTrack ? 'درس/ص' : 'ص'}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">مراجعة التمكين</div>
        <div class="stat-value">${doneTamkeenPages} ص</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">المستهدف: ${targetRevPages} ص</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">الترتيب في الحلقة</div>
        <div class="stat-value" style="color: ${customPrimaryColor};">المركز ${score?.rankInCircle || 1}</div>
        <div style="font-size: 9px; color: #78716c; margin-top: 2px;">في حلقة ${circle?.name || ''}</div>
      </div>
    </div>

    <div class="section-title">تفاصيل الأداء التراكمي المعتمد:</div>
    <table class="table-custom">
      <thead>
        <tr>
          <th>المجال / المعيار</th>
          <th>المقرر المستهدف</th>
          <th>المنجز الفعلي</th>
          <th>التقييم / الدرجة</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>الحضور والانضباط</strong></td>
          <td>حضور جلسات التسميع المقررة</td>
          <td>
            <div>نسبة ${score?.attendanceRate || 0}% • غياب: ${totalAbsentDays} أيام (${score?.absentExcusedCount || 0} بعذر • ${score?.absentUnexcusedCount || 0} دون عذر)</div>
            <div style="margin-top: 3px; font-weight: bold; color: #92400e;">نجوم الانضباط الأسبوعية: ${weeklyStarsEmojis} (${weeklyStarsCount} من ${totalActiveWeeksCount})</div>
            ${hasFullWeeklyStarsHonor ? `<div style="margin-top: 3px; display: inline-block; padding: 2px 8px; border-radius: 10px; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; font-weight: 800; font-size: 10px;">طالبة ملتزمة بنجوم الانضباط الكاملة 🌟</div>` : ''}
          </td>
          <td><strong>${attendanceEarnedScore} من ${attendanceMaxScore}</strong></td>
        </tr>
        ${isNewMemPlanEnabled ? `<tr>
          <td><strong>${isFreeMemorization ? 'الحفظ الحر' : 'الحفظ الجديد'}</strong></td>
          <td>${isFreeMemorization ? 'نوع الخطة: الحفظ الحر' : `${targetNewPages} صفحات`}</td>
          <td>${isFreeMemorization ? `<strong>إجمالي المنجز: ${doneNewPages} صفحة متقنة 🌟</strong>` : `${doneNewPages} صفحات`}</td>
          <td><strong>${memorizationEarnedScore} من ${memorizationMaxScore}</strong></td>
        </tr>` : ''}
        <tr>
          <td><strong>${minorSectionLabel}</strong></td>
          <td>${isNooraniaTrack ? `${targetMinorPages} دروس / صفحات` : `${targetMinorPages} صفحات (ربط قريب)`}</td>
          <td>${doneMinorRevisionPages} ${isNooraniaTrack ? 'دروس / صفحات' : 'صفحات'}</td>
          <td>${isNooraniaTrack ? 'متقن بالتهجي ✅' : 'متقن ✅'}</td>
        </tr>
        <tr>
          <td><strong>مراجعة التمكين</strong></td>
          <td>${targetRevPages} صفحات</td>
          <td>${doneTamkeenPages} صفحات</td>
          <td>متقن بالشروط ✅</td>
        </tr>
        ${isNewMemPlanEnabled ? `<tr>
          <td><strong>معدل الالتزام بمعايير التحضير والإتقان</strong></td>
          <td>الاستماع (5) • التلاوة نظراً (5) • التكرار (10)</td>
          <td><span style="display:inline-block; padding: 2px 8px; border-radius: 10px; background: ${prepEvaluation.htmlBg}; color: ${prepEvaluation.htmlColor}; border: 1px solid ${prepEvaluation.htmlBorder}; font-weight: bold;">${prepEvaluation.badgeText} (${prepRatePercent}%)</span></td>
          <td><strong>${score?.conditionsFulfilledScore ?? prepAvgOutOf10} من ${conditionsMaxScore}</strong></td>
        </tr>` : ''}
        ${doneUnclassifiedRevisionPages > 0 ? `<tr><td><strong>مراجعة مسجلة دون تفصيل (سجلات سابقة)</strong></td><td>—</td><td>${doneUnclassifiedRevisionPages} صفحات</td><td>غير مصنفة</td></tr>` : ''}
        <tr>
          <td><strong>واجبات «أتقني» للتجويد</strong></td>
          <td>تطبيق أحكام التجويد واستخراج الأمثلة</td>
          <td>${score?.atqiniCompletedCount || 1} واجب منجز</td>
          <td><strong>${atqiniEarnedScore} من ${atqiniMaxScore}</strong></td>
        </tr>
        <tr>
          <td><strong>التحديات والمراجعة الثنائية</strong></td>
          <td>مع الرفيقة: ${student.partnerStudentName || 'الرفيقة المعتمدة'}</td>
          <td>منجز بتميز وتعاون مثمر ⭐</td>
          <td><strong>${challengesEarnedScore} من ${challengesMaxScore}</strong></td>
        </tr>
        <tr>
          <td><strong>الاختبار الشهري</strong></td>
          <td>${studentExam?.customPortion || 'اختبار تمكيني شامل'}</td>
          <td><span style="display:inline-block; padding: 2px 8px; border-radius: 8px; background: ${hasValidExamScore ? '#ecfdf5' : effectiveExamStatus === 'absent_unexcused' ? '#fff1f2' : '#f5f5f4'}; color: ${hasValidExamScore ? '#047857' : effectiveExamStatus === 'absent_unexcused' ? '#be123c' : '#57534e'}; font-weight: bold;">${examActualText}</span></td>
          <td><strong>${examGradeCellText}</strong></td>
        </tr>
      </tbody>
    </table>
    `}

    <div class="remarks-box" style="background: #FCFAF8; padding: 12px 16px; border-radius: 12px; border: 1px solid #EFE8E2; margin-bottom: 14px;">
      <div style="font-size: 11px; font-weight: bold; color: #78716c; margin-bottom: 4px;">توصيات وملاحظات المعلمة والمشرفة:</div>
      <div style="font-size: 12.5px; font-style: normal; color: #44403c; line-height: 1.5;">
        "${resolvedTeacherNotes}"
      </div>
    </div>

    <div class="footer">
      <div style="text-align: center; min-width: 130px;">
        <div style="font-size: 12px; color: #78716c;">معلمة الحلقة</div>
        <div style="font-size: 14px; font-weight: bold; margin-top: 3px;">أ. ${circle?.teacherName || 'معلمة الحلقة'}</div>
        ${showTeacherSig && teacherSig ? `<img src="${teacherSig}" alt="توقيع المعلمة" style="height: 36px; max-width: 100px; object-fit: contain; margin: 3px auto; display: block;" />` : showTeacherSig ? `<div style="font-size: 10px; color: #a8a29e; margin-top: 4px;">(التوقيع معتمد بالنظام)</div>` : ''}
      </div>

      <div style="text-align: center; min-width: 90px;">
        ${showSeal ? (customSealImageUrl ? `
          <img class="seal-img" src="${customSealImageUrl}" alt="الختم الرسمي" style="width: 76px; height: 76px; object-fit: contain; transform: rotate(-5deg); filter: drop-shadow(0 2px 4px rgba(0,0,0,0.1));" />
        ` : `
          <div class="seal">
            <span>مقرأة</span>
            <span style="font-size: 12px; font-family: 'Amiri';">${settings.name || 'غيث الغيم'}</span>
            <span style="font-size: 8px;">${settings.sealText || 'ختم الاعتماد الرسمي'}</span>
          </div>
        `) : ''}
      </div>

      <div style="text-align: center; min-width: 130px;">
        <div style="font-size: 12px; color: #78716c;">قائدة مقرأة ${settings.name || 'غيث الغيم'}</div>
        <div style="font-size: 14px; font-weight: bold; margin-top: 3px;">${settings.leaderName || 'ريفة المنصوري'}</div>
        ${showLeaderSig && leaderSig ? `<img src="${leaderSig}" alt="توقيع القائدة" style="height: 36px; max-width: 100px; object-fit: contain; margin: 3px auto; display: block;" />` : showLeaderSig ? `<div style="font-size: 10px; color: #a8a29e; margin-top: 4px;">(الاعتماد النهائي)</div>` : ''}
      </div>
    </div>
    <div class="dev-credit" style="margin-top: 10px; text-align: center; font-size: 9.5px; color: #a8a29e; font-family: sans-serif;">
      تم الإصدار والتوثيق عبر منصة غيث الغيم الإدارية • تطوير: ياسر التاج · yr_alhosine
    </div>
  </div>
</body>
</html>`;
  };

  // Export 1: HTML Download
  const handleDownloadHtml = () => {
    if (!student) return;
    const certHtml = buildCertificateHtmlString();
    const blob = new Blob([certHtml], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `شهادة_إنجاز_${student.name.replace(/\s+/g, '_')}_${customCertDate.replace(/\s+/g, '_')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('تم تنزيل شهادة الإنجاز بصيغة HTML بنجاح 🌐');
  };

  // Export 2: PDF Export (Triggers formatted print-to-pdf)
  const handleDownloadPdf = () => {
    if (!student) return;
    try {
      const certHtml = buildCertificateHtmlString();
      const printWindow = window.open('', '_blank', 'width=950,height=750');
      if (printWindow) {
        printWindow.document.write(certHtml);
        printWindow.document.close();
        printWindow.focus();
        showToast('جاري فتح نافذة حفظ وتصدير الشهادة كـ PDF... اختر "حفظ بتنسيق PDF" (Save as PDF) 📄', 'success');
        setTimeout(() => {
          try {
            printWindow.print();
          } catch (e) {
            console.log('PDF window print handled', e);
          }
        }, 400);
      } else {
        // Fallback: download HTML so user has the certified document
        handleDownloadHtml();
        showToast('تم حفظ الشهادة بصيغة ويب يمكن حفظها مباشرة كـ PDF 📄');
      }
    } catch (err) {
      handleDownloadHtml();
    }
  };

  return (
    <div className="space-y-6">

      {/* Selector & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          <ScrollText className="w-6 h-6 text-[#9A5643] shrink-0" />
          <div>
            <label className="block text-[11px] font-bold text-stone-600 mb-0.5">
              الشهر الهجري / الدورة أو الخطة:
            </label>
            <select
              value={selectedPortfolioScope}
              onChange={e => setSelectedPortfolioScope(e.target.value)}
              className="px-3 py-1.5 border border-stone-200 rounded-xl text-xs font-bold bg-[#FAF6F2] text-[#7B3F30] focus:ring-2 focus:ring-[#8E5364]"
            >
              <option value="active_current">الشهر / الدورة النشطة ({activeCurrentCycleLabel})</option>
              {trackScopedPlans.map(p => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.hijriMonth}{isPlanHistoricalOrArchived(p, monthlyPlans) ? ' - مؤرشف' : ''})
                </option>
              ))}
              {historicalCycleOptions.map(cycleLabel => (
                <option key={`cycle:${cycleLabel}`} value={`cycle:${cycleLabel}`}>
                  دورة / شهر: {cycleLabel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-stone-600 mb-0.5">
              اختاري الطالبة لعرض ملف إنجازها وشهادتها الشهرية:
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={student?.id || ''}
                disabled={availableStudents.length === 0}
                onChange={e => setSelectedStudentId(e.target.value)}
                className="px-3 py-1.5 border border-stone-200 rounded-xl text-xs font-bold bg-white focus:ring-2 focus:ring-[#8E5364] disabled:opacity-60"
              >
                {availableStudents.length === 0 ? (
                  <option value="">لا توجد طالبات ضمن هذا التصفية</option>
                ) : (
                  availableStudents.map(s => {
                    const c = circles.find(ci => ci.id === s.circleId);
                    const isStArchived = isStudentEffectivelyArchived(s, circles, tracks);
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code}) - {c?.name || 'غير محدد'}{isStArchived ? ' [مؤرشفة]' : ''}
                      </option>
                    );
                  })
                )}
              </select>

              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[#FAF6F2] border border-[#E8DFD8]">
                <button
                  type="button"
                  onClick={() => setStudentFilterMode('all')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    studentFilterMode === 'all'
                      ? 'bg-theme-primary text-white shadow-2xs'
                      : 'text-stone-600 hover:text-theme-primary'
                  }`}
                >
                  الكل ({activeStudentsCount + archivedStudentsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStudentFilterMode('active')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    studentFilterMode === 'active'
                      ? 'bg-theme-primary text-white shadow-2xs'
                      : 'text-stone-600 hover:text-theme-primary'
                  }`}
                >
                  النشطات ({activeStudentsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStudentFilterMode('archived')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                    studentFilterMode === 'archived'
                      ? 'bg-theme-primary text-white shadow-2xs'
                      : 'text-stone-600 hover:text-theme-primary'
                  }`}
                >
                  <Archive className="w-3 h-3" />
                  <span>المؤرشفات ({archivedStudentsCount})</span>
                </button>
              </div>
            </div>
          </div>
          {student && (isSelectedStudentArchived || hasSelectedStudentAbsenceWarning) && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              {isSelectedStudentArchived && (
                <span className="px-2.5 py-1 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[11px] font-bold inline-flex items-center gap-1">
                  <Archive className="w-3 h-3 text-[#9A5643]" />
                  <span>مؤرشفة (سجلاتها محفوظة للتصدير والمشاركة)</span>
                </span>
              )}
              {hasSelectedStudentAbsenceWarning && (
                <span
                  className="px-2.5 py-1 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[11px] font-bold inline-flex items-center gap-1"
                  title={student.absenceWarningReason || student.archivedReason || 'سبق أرشفتها لتجاوز الغياب'}
                >
                  <AlertTriangle className="w-3 h-3 text-[#9A5643]" />
                  <span>تنبيه: سبق أرشفتها لتجاوز الغياب</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Clean top action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick PDF Export */}
          <button
            disabled={!student}
            onClick={handleDownloadPdf}
            className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl text-xs font-bold text-rose-700 transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            title="تنزيل الشهادة بصيغة PDF"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            <span>تنزيل PDF</span>
          </button>

          {/* Quick HTML Export */}
          <button
            disabled={!student}
            onClick={handleDownloadHtml}
            className="flex items-center gap-1.5 px-3 py-2 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            title="تنزيل الشهادة بصيغة HTML مستقلة"
          >
            <Download className="w-3.5 h-3.5 text-stone-500" />
            <span>تنزيل HTML</span>
          </button>

          {/* Dedicated Preview Modal Button */}
          <button
            disabled={!student}
            onClick={() => setShowPreviewModal(true)}
            style={{ backgroundColor: customPrimaryColor }}
            className="flex items-center gap-1.5 px-4 py-2 hover:brightness-105 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Eye className="w-4 h-4" />
            <span>معاينة الشهادة وتنسيقها</span>
          </button>
        </div>
      </div>

      {!student ? (
        <div className="bg-white rounded-3xl border border-[#E8DFD8] p-10 text-center space-y-3 shadow-2xs">
          <Archive className="w-10 h-10 text-[#9A5643]/60 mx-auto" />
          <h3 className="text-base font-bold text-stone-800 font-quran">
            {studentFilterMode === 'archived'
              ? `لا توجد طالبات مؤرشفات مسجلات ضمن ${activeScopeDisplayLabel}`
              : 'لا توجد طالبات متاحات ضمن هذا النطاق حالياً'}
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            تُعرض هنا فقط الطالبات المؤرشفات اللاتي لديهن تسجيل أو سداد أو حضور أو درجات خلال الشهر الهجري أو الدورة المحددة، مع استبعاد أشهر الأرشيف السابقة.
          </p>
          <button
            type="button"
            onClick={() => setStudentFilterMode('all')}
            className="px-4 py-2 bg-theme-primary hover:bg-theme-primary-hover text-white rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer"
          >
            عرض كافة الطالبات في الفترة المحددة
          </button>
        </div>
      ) : (
        <>

      {/* Official Certificate & Portfolio Document Card (On-Screen View) */}
      <div
        className="bg-white rounded-3xl border-2 p-6 sm:p-10 shadow-sm space-y-8 relative overflow-hidden"
        style={{ borderColor: customPrimaryColor }}
      >
        
        {/* Certificate Frame Pattern Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#E8DFD8] pb-6 text-center sm:text-right">
          <div className="flex items-center justify-center sm:justify-start gap-3">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="شعار المقرأة"
                className="w-16 h-16 object-contain rounded-2xl border border-stone-200 p-1 bg-white shadow-2xs"
              />
            ) : (
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-2xs"
                style={{ backgroundColor: `${customPrimaryColor}15`, border: `1.5px solid ${customPrimaryColor}30` }}
              >
                <BookOpen className="w-7 h-7 text-[#9A5643]" />
              </div>
            )}
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 font-quran">
                مقرأة {settings.name}
              </h1>
              <p className="text-xs text-stone-500 font-medium">
                {settings.subtitle} • {track.name}
              </p>
              <p className="text-[11px] text-stone-400">
                إشراف قائدة المقرأة: <strong>{settings.leaderName}</strong>
              </p>
            </div>
          </div>

          <div className="text-center sm:text-left bg-[#FCFAF8] p-3 rounded-2xl border border-[#EFE8E2]">
            <span className="text-[11px] font-bold text-stone-400 block uppercase">ملف الإنجاز والتقرير الشهري</span>
            <div className="text-sm font-extrabold" style={{ color: customPrimaryColor }}>
              {currentPlan?.title || 'خطة شهر ربيع الآخر وجمادى الأولى ١٤٤٦هـ'}
            </div>
            <div className="text-[11px] text-stone-500 font-bold mt-1">
              تاريخ الاعتماد: {customCertDate}
            </div>
          </div>
        </div>

        {/* Student Metadata Header */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-[#FCFAF8] p-4 rounded-2xl border border-[#EFE8E2] text-xs">
          <div>
            <span className="text-stone-400 block text-[10px]">اسم الطالبة:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <strong className="text-sm font-quran" style={{ color: customPrimaryColor }}>
                <span className="privacy-student-name">{student.name}</span>
              </strong>
              {isSelectedStudentArchived && (
                <span className="px-2 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[10px] font-bold">
                  مؤرشفة
                </span>
              )}
            </div>
          </div>
          <div>
            <span className="text-stone-400 block text-[10px]">كود الطالبة والحلقة:</span>
            <strong className="text-stone-800">
              <span className="privacy-phone">{student.code}</span> • {circle?.name}
            </strong>
          </div>
          <div>
            <span className="text-stone-400 block text-[10px]">المعلمة والمشرفة:</span>
            <strong className="text-stone-800">أ. {circle?.teacherName} • أ. {circle?.supervisorName}</strong>
          </div>
          <div>
            <span className="text-stone-400 block text-[10px]">الرفيقة القرآنية:</span>
            <strong className="text-[#7A4B37]">
              {student.partnerStudentName ? <span className="privacy-student-name">{student.partnerStudentName}</span> : 'لم تعين'}
            </strong>
          </div>
          <div>
            <span className="text-stone-400 block text-[10px]">الحضور والغياب:</span>
            <strong className={totalAbsentDays > 0 ? "text-rose-700 font-bold" : "text-emerald-700 font-bold"}>
              حضور {score?.attendanceRate || 0}% • غياب {totalAbsentDays} أيام
            </strong>
          </div>
        </div>

        {/* Honor Badge Banner */}
        <div
          className="rounded-3xl p-6 text-white text-center sm:text-right relative overflow-hidden shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{ backgroundColor: displayGradeColor }}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-semibold mb-2">
              <Award className="w-3.5 h-3.5" />
              <span>التقدير والنتيجة النهائية للخطة الشهرية</span>
            </div>
            <div className="text-3xl sm:text-4xl font-black font-quran">
              {hasNoRecordedScores ? 'قيد الرصد' : `${displayGradeLabel} (${displayGradeLetter})`}
            </div>
            <p className="text-white/80 text-xs mt-1">
              ترتيب الطالبة: المركز <strong>#{score?.rankInCircle || 1}</strong> في {circle?.name} • والمركز <strong>#{score?.rankInTrack || 1}</strong> في {track.name}
            </p>
          </div>

          <div className="bg-white/15 backdrop-blur px-6 py-4 rounded-2xl border border-white/20 text-center shrink-0">
            <span className="text-xs text-white/80 font-medium block">النسبة المئوية العامة</span>
            <span className="text-4xl sm:text-5xl font-black">{displayFinalPercentage}%</span>
            <span className="text-[11px] text-white/70 block mt-1">
              مجموع النقاط: {displayEarnedPoints} من {displayPossiblePoints}
            </span>
          </div>
        </div>

        {/* Dedicated Metric Card & Monthly Progress Bar */}
        {isSaqaaMode ? (
          <div
            onClick={() => onNavigateToSection?.('attendance')}
            className="p-5 rounded-2xl border-2 border-[#E8DFD8] bg-gradient-to-l from-[#FAF6F3] via-white to-[#F4F9F6] space-y-3.5 shadow-2xs hover:border-[#8E5364] transition cursor-pointer"
            title="انقر لفتح سجل البطاقة اليومية (الحفظ الذاتي ٥ أيام)"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold shadow-2xs shrink-0"
                  style={{ backgroundColor: saqaaDailyCardEval.barColor }}
                >
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-stone-900 text-sm sm:text-base font-quran">
                    معدل الالتزام بالبطاقة اليومية (الحفظ الذاتي ٥ أيام)
                  </h4>
                  <p className="text-[11px] text-stone-500">
                    الاستماع للقارئ، السرد الذاتي نظراً وغيباً، السرد في الصلاة، السرد مع الرفيقة، والمراجعة التراكمية
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                <span className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 ${saqaaDailyCardEval.badgeClass}`}>
                  {saqaaRecordedCardsTotal > 0 && saqaaCardCompletionPct < 65 ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#9A5643]" />
                  ) : (
                    <Star className="w-3.5 h-3.5 text-[#9A5643] fill-[#9A5643]" />
                  )}
                  <span>{saqaaDailyCardEval.badgeText}</span>
                </span>
                <div className="bg-white px-3.5 py-1.5 rounded-xl border border-stone-200 text-center shadow-2xs">
                  <span className="text-[10px] text-stone-400 block">درجة البطاقة اليومية</span>
                  <strong className="text-sm font-black privacy-score-digit" style={{ color: saqaaDailyCardEval.barColor }}>
                    {saqaaDailyCardScore} من {saqaaDailyCardMax} ({saqaaCardCompletionPct}%)
                  </strong>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-stone-600">
                <span>مؤشر إنجاز البطاقة اليومية خلال أيام الحفظ الذاتي الخمسة</span>
                <span className="privacy-score-digit" style={{ color: saqaaDailyCardEval.barColor }}>
                  {saqaaCardCompletionPct}% ({saqaaTotalCompletedCards} من {saqaaRecordedCardsTotal} بطاقات)
                </span>
              </div>
              <div className="w-full h-3 bg-stone-200/80 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${saqaaRecordedCardsTotal > 0 ? Math.min(100, Math.max(4, saqaaCardCompletionPct)) : 0}%`,
                    backgroundColor: saqaaDailyCardEval.barColor
                  }}
                />
              </div>
            </div>
          </div>
        ) : (
          isNewMemPlanEnabled && (
            <div
              onClick={() => onNavigateToSection?.('recitation')}
              className="p-5 rounded-2xl border-2 border-[#E8DFD8] bg-gradient-to-l from-[#FAF6F3] via-white to-[#F4F9F6] space-y-3.5 shadow-2xs hover:border-[#8E5364] transition cursor-pointer"
              title="انقر لفتح سجل التسميع ومعايير التحضير اليومي"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold shadow-2xs shrink-0"
                    style={{ backgroundColor: prepEvaluation.barColor }}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-stone-900 text-sm sm:text-base font-quran">
                      معدل الالتزام بمعايير التحضير والإتقان
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      الاستماع للمقرئ (5 مرات = 3 درجات) • التلاوة نظراً (5 مرات = 3 درجات) • التكرار المتقن (10 مرات = 4 درجات)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                  <span className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 ${prepEvaluation.badgeClass}`}>
                    {prepAvgOutOf10 < 7 ? <AlertTriangle className="w-3.5 h-3.5 text-[#9A5643]" /> : <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />}
                    <span>{prepEvaluation.badgeText}</span>
                  </span>
                  <div className="bg-white px-3.5 py-1.5 rounded-xl border border-stone-200 text-center shadow-2xs">
                    <span className="text-[10px] text-stone-400 block">متوسط التحضير</span>
                    <strong className="text-sm font-black privacy-score-digit" style={{ color: prepEvaluation.barColor }}>
                      {score?.conditionsFulfilledScore ?? prepAvgOutOf10} من {conditionsMaxScore} ({prepRatePercent}%)
                    </strong>
                  </div>
                </div>
              </div>

              {/* Monthly Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-stone-600">
                  <span>مؤشر الإنجاز الشهري لمعايير التحضير المسبق</span>
                  <span className="privacy-score-digit" style={{ color: prepEvaluation.barColor }}>
                    {prepRatePercent}% ({prepAvgOutOf10} من 10 درجات)
                  </span>
                </div>
                <div className="w-full h-3 bg-stone-200/80 rounded-full overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(4, prepRatePercent))}%`,
                      backgroundColor: prepEvaluation.barColor
                    }}
                  />
                </div>
              </div>
            </div>
          )
        )}

        {/* Detailed Sections Grid */}
        {isSaqaaMode ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Saqaa Card 1: New Memorization & Cumulative Daily Revision */}
            <div
              onClick={() => onNavigateToSection?.('monthly_plans')}
              className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#8E5364] hover:shadow-md transition-all duration-200 cursor-pointer relative"
              title="انقر لفتح خطة الحفظ الجديد والمراجعة التراكمية"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <BookOpen className="w-4 h-4" style={{ color: customPrimaryColor }} />
                  <span>إنجاز خطة الحفظ الجديد</span>
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigateToSection?.('attendance');
                    }}
                    className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#FAF6F2] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E8DFD8] transition"
                    title="فتح البطاقة اليومية"
                  >
                    البطاقة اليومية ↗
                  </button>
                  <span className="text-[10px] font-bold text-[#8E5364] group-hover:underline flex items-center gap-0.5 bg-[#FAF2F4] px-2 py-0.5 rounded-lg">
                    الخطط ↗
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-stone-600">
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>المقدار اليومي المعتمد:</span>
                  <strong className="text-stone-800">{saqaaDailyPortionLabel}</strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>الحفظ الجديد المنجز (من البطاقة اليومية):</span>
                  <strong className="text-stone-900">
                    {targetNewPages > 0 ? `${saqaaDoneNewPages} من ${targetNewPages} صفحات` : `${saqaaDoneNewPages} صفحة متقنة`}
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>المراجعة التراكمية اليومية:</span>
                  <strong className="text-[#2D5A43]">
                    {saqaaCumulativeDaysEligible > 0
                      ? `${saqaaCumulativeDaysDone} من ${saqaaCumulativeDaysEligible} أيام (من اليوم الثاني)`
                      : 'تبدأ من اليوم الثاني في الدورة'}
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>صفحات المراجعة المرصودة:</span>
                  <strong className="text-stone-800">{doneRevPages} من {targetRevPages} صفحات</strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                  <span>درجة المراجعة التراكمية:</span>
                  <span style={{ color: customPrimaryColor }}>{saqaaCumulativeRevScore} من {saqaaCumulativeRevMax} نقطة</span>
                </div>
              </div>
            </div>

            {/* Saqaa Card 2: Daily Card & Early Prep */}
            <div
              onClick={() => onNavigateToSection?.('attendance')}
              className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#2D5A43] hover:shadow-md transition-all duration-200 cursor-pointer relative"
              title="انقر لفتح سجل البطاقة اليومية والإنجاز المبكر"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <Clock className="w-4 h-4" style={{ color: customSecondaryColor }} />
                  <span>البطاقة اليومية والإنجاز المبكر</span>
                </h4>
                <span className="text-[10px] font-bold text-[#2D5A43] group-hover:underline flex items-center gap-0.5 bg-[#EDF3EF] px-2 py-0.5 rounded-lg">
                  فتح البطاقة اليومية ↗
                </span>
              </div>

              <div className="space-y-1.5 text-stone-600">
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>أنجزت / إنجاز مبكر:</span>
                  <strong style={{ color: customSecondaryColor }}>
                    {saqaaTotalCompletedCards} يوم ({saqaaCardCompletionPct}%)
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>حالات الغياب والتأخير:</span>
                  <strong className={saqaaMissedCardsCount > 0 ? 'text-rose-700' : 'text-stone-700'}>
                    {saqaaExcusedCardsCount} بعذر · {saqaaMissedCardsCount} لم تنجز
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>الإنجاز المبكر (٥ فجراً – ٥ عصراً):</span>
                  <strong className="text-[#9A5643]">
                    {saqaaEarlyCount} بطاقات · {saqaaEarlyPrepScore} من {saqaaEarlyPrepMax} نقطة
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>أيام الحفظ الذاتي المرصودة:</span>
                  <strong className="text-stone-800">{saqaaRecordedCardsTotal} أيام</strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                  <span>درجة البطاقة اليومية (٥ أيام):</span>
                  <span style={{ color: customSecondaryColor }}>{saqaaDailyCardScore} من {saqaaDailyCardMax} نقطة</span>
                </div>
              </div>
            </div>

            {/* Saqaa Card 3: Weekly Sessions */}
            <div
              onClick={() => onNavigateToSection?.('weekly-sessions')}
              className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#8E5364] hover:shadow-md transition-all duration-200 cursor-pointer relative"
              title="انقر للانتقال مباشرة إلى صفحة الجلسات الأسبوعية"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <BookOpen className="w-4 h-4" style={{ color: customPrimaryColor }} />
                  <span>الجلسات الأسبوعية (التسميع والحضور)</span>
                </h4>
                <span className="text-[10px] font-bold text-[#8E5364] group-hover:underline flex items-center gap-0.5 bg-[#FAF2F4] px-2 py-0.5 rounded-lg">
                  فتح الجلسات الأسبوعية ↗
                </span>
              </div>

              <div className="space-y-1.5 text-stone-600">
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>حضرت وسمّعت:</span>
                  <strong className="text-[#2D5A43]">
                    {saqaaWeeklyBreakdown.presentCount} من {saqaaWeeklyBreakdown.sessions.length} جلسات
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>الغياب الأسبوعي:</span>
                  <strong className={saqaaWeeklyBreakdown.unexcusedCount > 0 ? 'text-rose-700' : 'text-stone-700'}>
                    {saqaaWeeklyBreakdown.excusedCount} غائبة بعذر · {saqaaWeeklyBreakdown.unexcusedCount} بدون عذر
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>إجمالي الأوجه المسمّعة أسبوعياً:</span>
                  <strong className="text-[#9A5643]">{saqaaWeeklyBreakdown.totalPages} وجه</strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>آخر مقرر ومتوسط التقييم:</span>
                  <strong className="text-stone-800 truncate max-w-[200px]">
                    {saqaaWeeklyBreakdown.latestSession?.surahOrPortion || 'لم يُرصد بعد'} · {saqaaWeeklyBreakdown.avgGrade} من 10
                  </strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                  <span>درجة الجلسات الأسبوعية:</span>
                  <span style={{ color: customPrimaryColor }}>{saqaaWeeklySessionScore} من {saqaaWeeklySessionMax} نقطة</span>
                </div>
              </div>
            </div>

            {/* Saqaa Card 4: Continuous Challenges */}
            <div
              onClick={() => onNavigateToSection?.('challenges')}
              className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-amber-600 hover:shadow-md transition-all duration-200 cursor-pointer relative"
              title="انقر للانتقال مباشرة إلى التحديات المستمرة"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#9A5643]" />
                  <span>التحديات المستمرة</span>
                </h4>
                <span className="text-[10px] font-bold text-amber-800 group-hover:underline flex items-center gap-0.5 bg-amber-50 px-2 py-0.5 rounded-lg">
                  فتح قسم التحديات ↗
                </span>
              </div>

              <div className="space-y-1.5 text-stone-600">
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>نطاق التحديات:</span>
                  <strong className="text-stone-900">يومية، تنافسية بين المجموعات، وفردية</strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>عدد التحديات المشاركة بها:</span>
                  <strong className="text-stone-900">
                    {saqaaChallengesCount > 0 ? `${saqaaChallengesCount} تحديات مرصودة` : 'لم تُرصد مشاركات بعد'}
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                  <span>نقاط التحديات المكتسبة:</span>
                  <strong className="text-[#7A4B37]">+{saqaaChallengesEarnedRaw} نقطة</strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                  <span>درجة التحديات المستمرة:</span>
                  <span className="text-amber-800">{challengesEarnedScore} من {challengesMaxScore} نقطة</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          
          {/* Section 1: Memorization & Revision Plan */}
          <div
            onClick={() => onNavigateToSection?.('recitation')}
            className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#8E5364] hover:shadow-md transition-all duration-200 cursor-pointer relative"
            title="انقر للانتقال مباشرة إلى قسم التسميع اليومي ومتابعة درجات الحفظ"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                <BookOpen className="w-4 h-4" style={{ color: customPrimaryColor }} />
                <span>إنجاز خطة الحفظ والمراجعة</span>
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigateToSection?.('monthly_plans');
                  }}
                  className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#FAF6F2] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E8DFD8] transition"
                  title="فتح الخطة الشهرية المعتمدة"
                >
                  الخطة ↗
                </button>
                <span className="text-[10px] font-bold text-[#8E5364] group-hover:underline flex items-center gap-0.5 bg-[#FAF2F4] px-2 py-0.5 rounded-lg">
                  فتح التسميع ↗
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-stone-600">
              {isFreeMemorization && isNewMemPlanEnabled && (
                <div className="flex justify-between items-center py-1 px-2 rounded-xl bg-amber-50/80 border border-amber-200/80">
                  <span className="font-bold text-amber-900">نوع الخطة: الحفظ الحر</span>
                  <span className="text-[11px] font-extrabold text-[#8E5364] inline-flex items-center gap-1">
                    <span>رصد تراكمي مفتوح</span>
                    <Unlock className="w-3 h-3 text-[#9A5643]" />
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>{isFreeMemorization ? 'الحفظ الحر:' : 'الحفظ الجديد المنجز (بشروط):'}</span>
                {isNewMemPlanEnabled ? (
                  isFreeMemorization ? (
                    <strong className="text-emerald-800 font-extrabold inline-flex items-center gap-1">
                      <span>إجمالي المنجز: {doneNewPages} صفحة متقنة</span>
                      <Star className="w-3.5 h-3.5 text-[#9A5643] fill-[#9A5643]" />
                    </strong>
                  ) : (
                    <strong className="text-stone-900">{doneNewPages} من {targetNewPages} صفحات</strong>
                  )
                ) : (
                  <strong className="text-stone-500">خطة مراجعة فقط (الحفظ الجديد معطّل)</strong>
                )}
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>{isNooraniaTrack ? 'مسار القاعدة النورانية:' : 'المراجعة الصغرى المنجزة:'}</span>
                <strong className="text-stone-900">
                  {doneMinorRevisionPages} من {targetMinorPages} {isNooraniaTrack ? 'دروس / صفحات' : 'صفحات'}
                </strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>مراجعة التمكين:</span>
                <strong className="text-stone-900">{doneTamkeenPages} من {targetRevPages} صفحات</strong>
              </div>
              {doneUnclassifiedRevisionPages > 0 && (
                <div className="flex justify-between items-center py-0.5 px-1 text-amber-700" title="سجلات قديمة لم تكن تميّز بين أنواع المراجعة">
                  <span>مراجعة مسجلة دون تفصيل:</span>
                  <strong>{doneUnclassifiedRevisionPages} صفحات</strong>
                </div>
              )}
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>أخطاء الحفظ المرصودة:</span>
                <strong className="text-rose-700">{score?.memorizationMistakesTotal || 0} أخطاء</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>التنبيهات والأخطاء التجويدية:</span>
                <strong className="text-stone-900">{score?.hintsTotal || 0} تنبيه • {score?.tajweedErrorsTotal || 0} تجويد</strong>
              </div>
              <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                <span>درجة الحفظ والمراجعة:</span>
                <span style={{ color: customPrimaryColor }}>{memorizationEarnedScore} من {memorizationMaxScore} نقطة</span>
              </div>
            </div>
          </div>

          {/* Section 2: Attendance & Early Prep */}
          <div
            onClick={() => onNavigateToSection?.('attendance')}
            className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#2D5A43] hover:shadow-md transition-all duration-200 cursor-pointer relative"
            title="انقر للانتقال مباشرة إلى كشف وسجل الحضور والتحضير المبكر"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4" style={{ color: customSecondaryColor }} />
                <span>الحضور والانضباط والتحضير المبكر</span>
              </h4>
              <span className="text-[10px] font-bold text-[#2D5A43] group-hover:underline flex items-center gap-0.5 bg-[#EDF3EF] px-2 py-0.5 rounded-lg">
                فتح سجل الحضور ↗
              </span>
            </div>

            <div className="space-y-1.5 text-stone-600">
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>نسبة الحضور التراكمية:</span>
                <strong style={{ color: customSecondaryColor }}>{score?.attendanceRate}%</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>عدد أيام الحضور الفعلي:</span>
                <strong className="text-stone-900">{score?.presentCount} جلسات</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>إجمالي أيام الغياب:</span>
                <strong className={totalAbsentDays > 0 ? "text-rose-700 font-bold" : "text-emerald-700 font-bold"}>
                  {totalAbsentDays} أيام ({score?.absentExcusedCount || 0} بعذر • {score?.absentUnexcusedCount || 0} دون عذر)
                </strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>بطاقات التحضير المبكر:</span>
                <strong className="text-amber-800">{score?.earlyPrepCount} بطاقات في الموعد</strong>
              </div>
              <div className="flex justify-between items-center py-1 px-1.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                <span className="font-bold text-amber-900">نجوم الانضباط الأسبوعية:</span>
                <strong className="text-amber-900 font-extrabold tracking-wide inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-[#9A5643] fill-[#9A5643]" />
                  <span className="text-[10px] font-bold text-amber-700">({weeklyStarsCount} من {totalActiveWeeksCount})</span>
                </strong>
              </div>
              {hasFullWeeklyStarsHonor && (
                <div className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 border border-amber-300 text-amber-950 font-extrabold text-[11px] flex items-center justify-center gap-1.5 shadow-2xs">
                  <Star className="w-3.5 h-3.5 text-[#9A5643] fill-[#9A5643]" />
                  <span>طالبة ملتزمة بنجوم الانضباط الكاملة</span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                <span>درجة الحضور والانضباط:</span>
                <span style={{ color: customSecondaryColor }}>{attendanceEarnedScore} من {attendanceMaxScore} نقطة</span>
              </div>
            </div>
          </div>

          {/* Section 3: Atqini (Tajweed) */}
          <div
            onClick={() => onNavigateToSection?.('atqini')}
            className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-[#8E5364] hover:shadow-md transition-all duration-200 cursor-pointer relative"
            title="انقر للانتقال مباشرة إلى منصة واجبات أتقني للتجويد"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4" style={{ color: customPrimaryColor }} />
                <span>واجبات «أتقني» للتجويد</span>
              </h4>
              <span className="text-[10px] font-bold text-[#8E5364] group-hover:underline flex items-center gap-0.5 bg-[#FAF2F4] px-2 py-0.5 rounded-lg">
                فتح واجبات أتقني ↗
              </span>
            </div>

            <div className="space-y-1.5 text-stone-600">
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>الواجبات المنجزة:</span>
                <strong className="text-stone-900">{score?.atqiniCompletedCount} واجبات مكتملة</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>استخراج الأمثلة من المحفوظ:</span>
                <strong className="text-emerald-700 inline-flex items-center gap-1">
                  <span>متقن</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                </strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>تطبيق الأحكام أثناء التسميع:</span>
                <strong className="text-emerald-700 inline-flex items-center gap-1">
                  <span>ممتاز</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                </strong>
              </div>
              <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                <span>درجة التجويد «أتقني»:</span>
                <span style={{ color: customPrimaryColor }}>{atqiniEarnedScore} من {atqiniMaxScore} نقطة</span>
              </div>
            </div>
          </div>

          {/* Section 4: Challenges & Peer Review */}
          <div
            onClick={() => onNavigateToSection?.('challenges')}
            className="group p-4 rounded-2xl border border-[#E8DFD8] bg-white space-y-2.5 hover:border-amber-600 hover:shadow-md transition-all duration-200 cursor-pointer relative"
            title="انقر للانتقال مباشرة إلى تحدي الخميس والمراجعة الثنائية"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#9A5643]" />
                <span>تحدي الخميس والمراجعة الثنائية</span>
              </h4>
              <span className="text-[10px] font-bold text-amber-800 group-hover:underline flex items-center gap-0.5 bg-amber-50 px-2 py-0.5 rounded-lg">
                فتح قسم التحديات ↗
              </span>
            </div>

            <div className="space-y-1.5 text-stone-600">
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>المراجعة المشتركة مع الرفيقة:</span>
                <strong className="text-stone-900">{student.partnerStudentName ? `مع ${student.partnerStudentName}` : 'إنجاز تام وتعاون مثمر'}</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>الالتزام التام بالمطلوب:</span>
                <strong className="text-stone-900">متقن وفق الضوابط</strong>
              </div>
              <div className="flex justify-between items-center py-0.5 hover:bg-stone-50 rounded px-1 transition">
                <span>نقاط المراجعة:</span>
                <strong className="text-[#7A4B37]">+{score?.peerReviewScore || 0} نقاط</strong>
              </div>
              <div className="flex justify-between pt-1 border-t border-stone-100 font-bold text-stone-900 items-center">
                <span>مجموع درجات التحديات:</span>
                <span className="text-amber-800">{challengesEarnedScore} من {challengesMaxScore} نقطة</span>
              </div>
            </div>
          </div>

        </div>
        )}

        {/* Section 5: Monthly Exam & Teacher Remark */}
        <div
          onClick={() => onNavigateToSection?.('exams')}
          className="group p-4 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2] hover:border-[#2D5A43] hover:shadow-md transition-all duration-200 cursor-pointer space-y-3 text-xs relative"
          title="انقر للانتقال مباشرة إلى كشف وجدول الاختبارات الشهرية"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2D5A43]" />
              <div>
                <span className="font-bold text-stone-900">
                  {isSaqaaMode ? 'نتيجة الاختبار الشهري الختامي:' : 'نتيجة الاختبار الشهري التمكيني:'}
                </span>
                {studentExam?.customPortion && (
                  <span className="text-[11px] text-stone-500 mr-2 block sm:inline">
                    (المقرر المرصود: {studentExam.customPortion})
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              {hasValidExamScore ? (
                <div className="flex items-center gap-2">
                  <div className="text-sm font-extrabold text-[#2D5A43]">
                    {studentExam!.score} من {examMaxScore} درجة
                  </div>
                  {examPercentage !== null && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-[#2D5A43] border border-emerald-200 text-[11px] font-extrabold">
                      {examPercentage}% • {examGradeBadge}
                    </span>
                  )}
                </div>
              ) : effectiveExamStatus === 'absent_unexcused' ? (
                <span className="px-3 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold">
                  غائبة بدون عذر (0 من {examMaxScore})
                </span>
              ) : effectiveExamStatus === 'exempt' ? (
                <span className="px-3 py-1 rounded-xl bg-sky-50 text-sky-800 border border-sky-200 text-xs font-extrabold">
                  معفاة / غير مطالبة (—) • لا تدخل في المعدل
                </span>
              ) : (
                <span className="px-3 py-1 rounded-xl bg-stone-100 text-stone-700 border border-stone-200 text-xs font-extrabold">
                  {isSaqaaMode
                    ? 'لم تختبر / مؤجل (—) • النسبة محتسبة من المعايير المرصودة'
                    : 'لم تختبر / مؤجل (—) • النسبة محتسبة من (التسميع + الحضور + التحضير)'}
                </span>
              )}
              <span className="text-[10px] font-bold text-[#2D5A43] group-hover:underline flex items-center gap-0.5 bg-[#EDF3EF] px-2 py-0.5 rounded-lg">
                فتح كشف الاختبارات ↗
              </span>
            </div>
          </div>

          <div>
            <span className="font-bold text-stone-700 block mb-1">توصيات وملاحظات المعلمة والمشرفة:</span>
            <p className="text-stone-600 not-italic bg-white p-3 rounded-xl border border-stone-200 leading-relaxed">
              "{resolvedTeacherNotes}"
            </p>
          </div>
        </div>

        {/* Certificate Seal & Signatures Footer */}
        <div className="pt-6 border-t-2 border-[#E8DFD8] flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-right">
          <div className="flex flex-col items-center sm:items-start min-w-[130px]">
            <div className="text-xs text-stone-500">معلمة الحلقة</div>
            <div className="text-sm font-bold text-stone-900 font-quran mt-1">
              أ. {circle?.teacherName || 'معلمة الحلقة'}
            </div>
            {showTeacherSig && (
              teacherSig ? (
                <div className="mt-1 flex flex-col items-center sm:items-start">
                  <img
                    src={teacherSig}
                    alt="توقيع المعلمة"
                    className="h-9 max-w-[110px] object-contain drop-shadow-2xs"
                  />
                  <span className="text-[9px] text-emerald-700 font-semibold">توقيع معتمد ✅</span>
                </div>
              ) : (
                <div className="text-[10px] text-stone-400 mt-1">التوقيع المعتمد</div>
              )
            )}
          </div>

          {/* Official Seal */}
          {showSeal && (
            <OfficialSeal
              institutionName={settings.name}
              sealText={settings.sealText}
              sealSubtitle={settings.sealSubtitle}
              sealImageUrl={customSealImageUrl}
              leaderName={settings.leaderName}
              color={customPrimaryColor}
              size="md"
            />
          )}

          <div className="flex flex-col items-center sm:items-end min-w-[130px] text-center sm:text-left">
            <div className="text-xs text-stone-500">قائدة مقرأة {settings.name || 'غيث الغيم'}</div>
            <div className="text-sm font-bold text-stone-900 font-quran mt-1">
              {settings.leaderName || 'ريفة المنصوري'}
            </div>
            {showLeaderSig && (
              leaderSig ? (
                <div className="mt-1 flex flex-col items-center sm:items-end">
                  <img
                    src={leaderSig}
                    alt="توقيع القائدة"
                    className="h-9 max-w-[110px] object-contain drop-shadow-2xs"
                  />
                  <span className="text-[9px] text-emerald-700 font-semibold">الاعتماد النهائي ✅</span>
                </div>
              ) : (
                <div className="text-[10px] text-stone-400 mt-1">الاعتماد النهائي</div>
              )
            )}
          </div>
        </div>

        {/* Certificate Issuance & Development Note */}
        <div className="mt-4 pt-3 border-t border-[#E8DFD8]/60 flex flex-col sm:flex-row items-center justify-between text-[11px] text-stone-400 gap-2">
          <div className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#9A5643]" />
            <span>شهادة إنجاز رسمية موثقة ومعتمدة من إدارة مقرأة {settings.name || 'غيث الغيم'}</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] text-stone-500 font-mono">
            <span>تطوير النظام:</span>
            <span className="font-bold text-[#8E5364]">بواسطة ياسر التاج · yr_alhosine</span>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 1. DEDICATED CERTIFICATE PREVIEW MODAL (نافذة معاينة الشهادة قبل التصدير) */}
      {/* ========================================================================= */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex flex-col items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[95vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden">
            
            {/* Modal Top Header */}
            <div className="px-6 py-4 bg-[#FAF7F5] border-b border-[#E8DFD8] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <ScrollText className="w-5 h-5 text-[#9A5643]" />
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-stone-900 font-quran flex flex-wrap items-center gap-2">
                    <span>معاينة واعتماد شهادة إنجاز: {student.name}</span>
                    {isSelectedStudentArchived && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF] text-[10px] font-sans font-bold">
                        مؤرشفة
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-stone-500">
                    يمكنك تعديل الألوان بحرية، تغيير التاريخ يدوياً، وتحديد الأختام والتواقيع قبل الحفظ
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPreviewModal(false)}
                className="w-8 h-8 rounded-full bg-stone-200 hover:bg-stone-300 flex items-center justify-center text-stone-700 transition cursor-pointer"
                title="إغلاق المعاينة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Controls Toolbar (Free Color Picker + Editable Date + Seal/Signature Options + Export Buttons) */}
            <div className="p-4 sm:p-5 bg-white border-b border-[#E8DFD8] space-y-4 shrink-0 overflow-y-auto max-h-[40vh]">
              
              {/* Row 1: Free Color Picker & Editable Date */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                
                {/* Editable Date Input */}
                <div className="lg:col-span-5 bg-[#FAF6F2] p-3 rounded-2xl border border-[#E8DFD8]">
                  <label className="block text-xs font-bold text-stone-700 mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#8E5364]" />
                    <span>تاريخ الشهادة والاعتماد (قابل للتعديل يدوي):</span>
                  </label>
                  <input
                    type="text"
                    value={customCertDate}
                    onChange={e => setCustomCertDate(e.target.value)}
                    placeholder="مثال: ربيع الآخر - جمادى الأولى ١٤٤٦هـ"
                    className="w-full px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-[#8E5364]"
                  />
                  <span className="text-[10px] text-stone-400 mt-1 block">
                    يمكنك كتابة أي تاريخ هجري أو عبارة تريدين ظهورها على الشهادة
                  </span>
                </div>

                {/* Free Color Picker Tool */}
                <div className="lg:col-span-7 bg-[#FAF6F2] p-3 rounded-2xl border border-[#E8DFD8] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[#8E5364]" />
                      <span>اختيار اللون الحر للشهادة:</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveCertificateDefaults}
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border transition-all cursor-pointer flex items-center gap-1 ${
                        certDefaultsSaved
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 ring-2 ring-emerald-200 shadow-xs'
                          : 'bg-white text-[#8E5364] border-[#E8DFD8] hover:bg-[#FAF6F2] hover:border-[#8E5364]/40'
                      }`}
                      title="حفظ الألوان والتاريخ والأختام كافتراضي لجميع الشهادات"
                    >
                      {certDefaultsSaved ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>تم الحفظ كافتراضي ✓</span>
                        </>
                      ) : (
                        <span>حفظ كهوية افتراضية 💾</span>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* Primary Color Picker */}
                    <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-xl border border-stone-200">
                      <span className="text-[11px] font-bold text-stone-600">الأساسي:</span>
                      <input
                        type="color"
                        value={customPrimaryColor}
                        onChange={e => setCustomPrimaryColor(e.target.value)}
                        className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                        title="اختيار اللون الأساسي بحرية"
                      />
                      <span className="text-[10px] font-mono text-stone-500 uppercase">{customPrimaryColor}</span>
                    </div>

                    {/* Secondary Color Picker */}
                    <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-xl border border-stone-200">
                      <span className="text-[11px] font-bold text-stone-600">الفرعي:</span>
                      <input
                        type="color"
                        value={customSecondaryColor}
                        onChange={e => setCustomSecondaryColor(e.target.value)}
                        className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                        title="اختيار اللون الفرعي بحرية"
                      />
                      <span className="text-[10px] font-mono text-stone-500 uppercase">{customSecondaryColor}</span>
                    </div>

                    {/* Quick Preset Palette Swatches */}
                    <div className="flex items-center gap-1 flex-wrap">
                      {presetPalettes.map(palette => (
                        <button
                          key={palette.name}
                          onClick={() => {
                            setCustomPrimaryColor(palette.primary);
                            setCustomSecondaryColor(palette.secondary);
                          }}
                          className={`w-6 h-6 rounded-full border-2 transition transform active:scale-90 ${
                            customPrimaryColor === palette.primary ? 'ring-2 ring-stone-800 scale-110' : 'border-white'
                          }`}
                          style={{ backgroundColor: palette.primary }}
                          title={palette.name}
                        />
                      ))}
                    </div>
                  </div>
                </div>

              </div>

              {/* Row 2: Seal and Signature Toggles + Upload + EXPORT BUTTONS ONLY (PDF & HTML) */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-stone-100">
                {/* Toggles */}
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-stone-700 bg-white px-2.5 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50">
                    <input
                      type="checkbox"
                      checked={showSeal}
                      onChange={e => setShowSeal(e.target.checked)}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364] w-4 h-4 cursor-pointer"
                    />
                    <span>الختم الرسمي</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-stone-700 bg-white px-2.5 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50">
                    <input
                      type="checkbox"
                      checked={showTeacherSig}
                      onChange={e => setShowTeacherSig(e.target.checked)}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364] w-4 h-4 cursor-pointer"
                    />
                    <span>توقيع المعلمة</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-stone-700 bg-white px-2.5 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50">
                    <input
                      type="checkbox"
                      checked={showLeaderSig}
                      onChange={e => setShowLeaderSig(e.target.checked)}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364] w-4 h-4 cursor-pointer"
                    />
                    <span>توقيع القائدة</span>
                  </label>

                  <label
                    style={{ backgroundColor: customPrimaryColor }}
                    className="px-2.5 py-1.5 hover:brightness-105 text-white rounded-xl cursor-pointer text-[11px] font-bold transition shadow-xs flex items-center gap-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع صورة ختم</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCustomSealUpload}
                    />
                  </label>

                  {customSealImageUrl && (
                    <button
                      onClick={handleRemoveCustomSeal}
                      className="px-2.5 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer text-[11px] font-bold transition flex items-center gap-1"
                      title="حذف صورة الختم والرجوع للختم الافتراضي"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف الختم</span>
                    </button>
                  )}
                </div>

                {/* The Two Export Buttons (PDF & HTML only, No print button) */}
                <div className="flex items-center gap-2 self-stretch sm:self-auto">
                  <button
                    onClick={handleDownloadPdf}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer active:scale-95"
                    title="حفظ الشهادة بتنسيق PDF رسمي قابل للمشاركة والطباعة"
                  >
                    <FileText className="w-4 h-4" />
                    <span>تنزيل بصيغة PDF 📄</span>
                  </button>

                  <button
                    onClick={handleDownloadHtml}
                    style={{ color: customPrimaryColor }}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer active:scale-95"
                    title="تنزيل الشهادة كملف HTML مستقل كامل التنسيقات"
                  >
                    <Download className="w-4 h-4" />
                    <span>تنزيل كـ HTML 🌐</span>
                  </button>
                </div>
              </div>

            </div>

            {/* Modal Body: High Resolution Live Preview */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#FAF7F5] flex justify-center">
              <div
                className="bg-white rounded-3xl border-2 p-6 sm:p-8 shadow-sm space-y-6 max-w-3xl w-full transition-colors duration-200"
                style={{ borderColor: customPrimaryColor }}
              >
                
                {/* Header with Logo and editable Date */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#E8DFD8] pb-5 text-center sm:text-right">
                  <div className="flex items-center justify-center sm:justify-start gap-3">
                    {settings.logoUrl ? (
                      <img
                        src={settings.logoUrl}
                        alt="شعار المقرأة"
                        className="w-14 h-14 object-contain rounded-2xl border border-stone-200 p-1 bg-white shadow-2xs"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shadow-2xs"
                        style={{ backgroundColor: `${customPrimaryColor}15`, border: `1.5px solid ${customPrimaryColor}30` }}
                      >
                        📖
                      </div>
                    )}
                    <div>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-stone-900 font-quran">
                        مقرأة {settings.name}
                      </h2>
                      <p className="text-xs text-stone-500 font-medium">
                        {settings.subtitle} • {track.name}
                      </p>
                      <p className="text-[11px] text-stone-400">
                        إشراف قائدة المقرأة: <strong>{settings.leaderName}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="text-center sm:text-left bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] font-bold text-stone-400 block uppercase">تقرير إنجاز شهري معتمد</span>
                    <div className="text-xs font-bold text-stone-700 mt-0.5">
                      {customCertDate}
                    </div>
                  </div>
                </div>

                {/* Student Banner */}
                <div
                  className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border"
                  style={{
                    backgroundColor: `${customPrimaryColor}08`,
                    borderColor: `${customPrimaryColor}25`
                  }}
                >
                  <div>
                    <span className="text-[11px] text-stone-500 block">اسم الطالبة المتميزة:</span>
                    <h3 className="text-2xl font-bold font-quran" style={{ color: customPrimaryColor }}>
                      {student.name}
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      الكود: <strong>{student.code}</strong> • حلقة: <strong>{circle?.name}</strong> • المعلمة: <strong>{circle?.teacherName}</strong>
                    </p>
                  </div>
                  <div className="bg-white px-5 py-2.5 rounded-xl border border-stone-200 text-center shrink-0">
                    <span className="text-[10px] text-stone-500 block">النسبة التراكمية</span>
                    <span className="text-2xl font-black" style={{ color: customPrimaryColor }}>{displayFinalPercentage}%</span>
                    <span className="text-[11px] font-bold block" style={{ color: displayGradeColor }}>
                      {displayGradeLabel}
                    </span>
                  </div>
                </div>

                {isSaqaaMode ? (
                  <>
                    {/* Saqaa Key Stats Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                      <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                        <span className="text-[10px] text-stone-500 block">البطاقة اليومية (٥ أيام)</span>
                        <strong className="text-sm font-bold" style={{ color: customSecondaryColor }}>{saqaaCardCompletionPct}%</strong>
                        <span className="text-[9px] text-stone-400 block mt-0.5">{saqaaTotalCompletedCards} من {saqaaRecordedCardsTotal} بطاقات</span>
                      </div>
                      <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                        <span className="text-[10px] text-stone-500 block">الإنجاز المبكر</span>
                        <strong className="text-sm font-bold text-[#9A5643]">{saqaaEarlyCount} بطاقات</strong>
                        <span className="text-[9px] text-stone-400 block mt-0.5">٥ فجراً إلى ٥ عصراً</span>
                      </div>
                      <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                        <span className="text-[10px] text-stone-500 block">الحفظ الجديد المنجز</span>
                        <strong className="text-sm font-bold text-stone-900">{saqaaDoneNewPages} ص</strong>
                        <span className="text-[9px] text-stone-400 block mt-0.5">{saqaaDailyPortionLabel}</span>
                      </div>
                      <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                        <span className="text-[10px] text-stone-500 block">المراجعة التراكمية</span>
                        <strong className="text-sm font-bold text-stone-900">
                          {saqaaCumulativeDaysEligible > 0 ? `${saqaaCumulativeDaysDone}/${saqaaCumulativeDaysEligible} يوم` : 'اليوم 2+'}
                        </strong>
                        <span className="text-[9px] text-stone-400 block mt-0.5">سحب المحفوظ يومياً</span>
                      </div>
                      <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                        <span className="text-[10px] text-stone-500 block">الجلسات الأسبوعية</span>
                        <strong className="text-sm font-bold" style={{ color: customPrimaryColor }}>{saqaaWeeklyBreakdown.presentCount} حضور</strong>
                        <span className="text-[9px] text-stone-400 block mt-0.5">تقييم {saqaaWeeklyBreakdown.avgGrade}/10 · {saqaaWeeklyBreakdown.totalPages} وجه</span>
                      </div>
                    </div>

                    {/* Saqaa Table Overview */}
                    <div className="border border-stone-200 rounded-xl overflow-hidden text-xs">
                      <table className="w-full text-right border-collapse">
                        <thead>
                          <tr className="bg-[#FAF7F5] border-b border-stone-200 font-bold text-stone-700">
                            <th className="p-2.5">المعيار</th>
                            <th className="p-2.5">الضابط المعتمد</th>
                            <th className="p-2.5">المنجز الفعلي</th>
                            <th className="p-2.5">الدرجة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 text-stone-600">
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">البطاقة اليومية (الحفظ الذاتي ٥ أيام)</td>
                            <td className="p-2.5">الاستماع، السرد الذاتي، الصلاة، الرفيقة</td>
                            <td className="p-2.5 space-y-0.5">
                              <div>نسبة {saqaaCardCompletionPct}% • أنجزت {saqaaTotalCompletedCards} يوم ({saqaaExcusedCardsCount} بعذر • {saqaaMissedCardsCount} لم تنجز)</div>
                              <div className="text-[11px] font-bold text-stone-700">الحفظ الجديد المنجز: {saqaaDoneNewPages} صفحة ({saqaaDailyPortionLabel})</div>
                            </td>
                            <td className="p-2.5 font-bold" style={{ color: customSecondaryColor }}>
                              {saqaaDailyCardScore} من {saqaaDailyCardMax}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">الإنجاز المبكر</td>
                            <td className="p-2.5">خلال ٥ أيام (من ٥ فجراً إلى ٥ عصراً)</td>
                            <td className="p-2.5">{saqaaEarlyCount} بطاقات مبكرة من أصل {saqaaRecordedCardsTotal}</td>
                            <td className="p-2.5 font-bold text-[#9A5643]">
                              {saqaaEarlyPrepScore} من {saqaaEarlyPrepMax}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">المراجعة التراكمية اليومية</td>
                            <td className="p-2.5">سحب المحفوظ السابق بدءاً من اليوم الثاني</td>
                            <td className="p-2.5">
                              {saqaaCumulativeDaysEligible > 0
                                ? `${saqaaCumulativeDaysDone} من ${saqaaCumulativeDaysEligible} أيام منجزة`
                                : 'تبدأ من اليوم الثاني في الدورة'}
                            </td>
                            <td className="p-2.5 font-bold" style={{ color: customPrimaryColor }}>
                              {saqaaCumulativeRevScore} من {saqaaCumulativeRevMax}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">الجلسات الأسبوعية (التسميع والحضور)</td>
                            <td className="p-2.5">حضور جلسة التسميع وإتقانها</td>
                            <td className="p-2.5">
                              حضرت {saqaaWeeklyBreakdown.presentCount} · بعذر {saqaaWeeklyBreakdown.excusedCount} · بدون عذر {saqaaWeeklyBreakdown.unexcusedCount} · {saqaaWeeklyBreakdown.totalPages} وجه ({saqaaWeeklyBreakdown.avgGrade}/10)
                            </td>
                            <td className="p-2.5 font-bold" style={{ color: customPrimaryColor }}>
                              {saqaaWeeklySessionScore} من {saqaaWeeklySessionMax}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">التحديات المستمرة</td>
                            <td className="p-2.5">يومية، تنافسية بين المجموعات، وفردية</td>
                            <td className="p-2.5">{saqaaChallengesCount} مشاركات • +{saqaaChallengesEarnedRaw} نقطة</td>
                            <td className="p-2.5 font-bold text-amber-800">
                              {challengesEarnedScore} من {challengesMaxScore}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-bold text-stone-900">الاختبار الشهري الختامي</td>
                            <td className="p-2.5">{studentExam?.customPortion || 'الاختبار الختامي في نهاية الدورة'}</td>
                            <td className="p-2.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                  hasValidExamScore
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : effectiveExamStatus === 'absent_unexcused'
                                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                                      : 'bg-stone-100 text-stone-700 border-stone-200'
                                }`}
                              >
                                {examActualText}
                              </span>
                            </td>
                            <td className="p-2.5 font-bold text-emerald-800">{examGradeCellText}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                {/* Key Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">نسبة الحضور</span>
                    <strong className="text-sm font-bold" style={{ color: customSecondaryColor }}>{score?.attendanceRate || 0}%</strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">{score?.presentCount || 0} جلسات</span>
                  </div>
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">أيام الغياب</span>
                    <strong className="text-sm font-bold" style={{ color: totalAbsentDays > 0 ? '#b91c1c' : customSecondaryColor }}>
                      {totalAbsentDays} أيام
                    </strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">{score?.absentExcusedCount || 0} بعذر</span>
                  </div>
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">
                      {isFreeMemorization ? 'نوع الخطة: الحفظ الحر' : 'الحفظ الجديد'}
                    </span>
                    <strong className="text-sm font-bold text-stone-900">
                      {isFreeMemorization ? `${doneNewPages} صفحة متقنة 🌟` : `${doneNewPages} ص`}
                    </strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">
                      {isFreeMemorization ? `إجمالي المنجز: ${doneNewPages} صفحة متقنة 🌟` : `المستهدف: ${targetNewPages} ص`}
                    </span>
                  </div>
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">{minorSectionLabel}</span>
                    <strong className="text-sm font-bold text-stone-900">
                      {doneMinorRevisionPages} {isNooraniaTrack ? 'درس/ص' : 'ص'}
                    </strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">
                      المستهدف: {targetMinorPages} {isNooraniaTrack ? 'درس/ص' : 'ص'}
                    </span>
                  </div>
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">مراجعة التمكين</span>
                    <strong className="text-sm font-bold text-stone-900">{doneTamkeenPages} ص</strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">المستهدف: {targetRevPages} ص</span>
                  </div>
                  <div className="bg-[#FCFAF8] p-2.5 rounded-xl border border-[#EFE8E2]">
                    <span className="text-[10px] text-stone-500 block">الترتيب في الحلقة</span>
                    <strong className="text-sm font-bold" style={{ color: customPrimaryColor }}>المركز #{score?.rankInCircle || 1}</strong>
                    <span className="text-[9px] text-stone-400 block mt-0.5">حلقة {circle?.name}</span>
                  </div>
                </div>

                {/* Table Overview */}
                <div className="border border-stone-200 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-[#FAF7F5] border-b border-stone-200 font-bold text-stone-700">
                        <th className="p-2.5">المعيار</th>
                        <th className="p-2.5">المقرر المستهدف</th>
                        <th className="p-2.5">المنجز الفعلي</th>
                        <th className="p-2.5">الدرجة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-600">
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">الحضور والانضباط</td>
                        <td className="p-2.5">حضور الجلسات المقررة</td>
                        <td className="p-2.5 space-y-1">
                          <div>حضور {score?.attendanceRate || 0}% • غياب {totalAbsentDays} أيام</div>
                          <div className="text-[11px] font-bold text-amber-800">
                            نجوم الانضباط الأسبوعية: {weeklyStarsEmojis} ({weeklyStarsCount} من {totalActiveWeeksCount})
                          </div>
                          {hasFullWeeklyStarsHonor && (
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold">
                              طالبة ملتزمة بنجوم الانضباط الكاملة 🌟
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 font-bold" style={{ color: customSecondaryColor }}>
                          {attendanceEarnedScore} من {attendanceMaxScore}
                        </td>
                      </tr>
                      {isNewMemPlanEnabled && (
                        <tr>
                          <td className="p-2.5 font-bold text-stone-900">
                            {isFreeMemorization ? 'الحفظ الحر' : 'الحفظ الجديد'}
                          </td>
                          <td className="p-2.5">
                            {isFreeMemorization ? 'نوع الخطة: الحفظ الحر' : `${targetNewPages} صفحات`}
                          </td>
                          <td className="p-2.5 font-bold text-emerald-800">
                            {isFreeMemorization ? `إجمالي المنجز: ${doneNewPages} صفحة متقنة 🌟` : `${doneNewPages} صفحات`}
                          </td>
                          <td className="p-2.5 font-bold" style={{ color: customPrimaryColor }}>
                            {memorizationEarnedScore} من {memorizationMaxScore}
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">{minorSectionLabel}</td>
                        <td className="p-2.5">
                          {isNooraniaTrack ? `${targetMinorPages} دروس / صفحات` : `${targetMinorPages} صفحات (ربط قريب)`}
                        </td>
                        <td className="p-2.5">
                          {doneMinorRevisionPages} {isNooraniaTrack ? 'دروس / صفحات' : 'صفحات'}
                        </td>
                        <td className="p-2.5 text-emerald-700 font-bold">
                          {isNooraniaTrack ? 'متقن بالتهجي ✅' : 'متقن ✅'}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">مراجعة التمكين</td>
                        <td className="p-2.5">{targetRevPages} صفحات</td>
                        <td className="p-2.5">{doneTamkeenPages} صفحات</td>
                        <td className="p-2.5 text-emerald-700 font-bold">متقن بالشروط ✅</td>
                      </tr>
                      {isNewMemPlanEnabled && (
                        <tr>
                          <td className="p-2.5 font-bold text-stone-900">الالتزام بمعايير التحضير والإتقان</td>
                          <td className="p-2.5">الاستماع (5) • التلاوة (5) • التكرار (10)</td>
                          <td className="p-2.5">
                            <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold border ${prepEvaluation.badgeClass}`}>
                              {prepEvaluation.badgeText} ({prepRatePercent}%)
                            </span>
                          </td>
                          <td className="p-2.5 font-bold" style={{ color: prepEvaluation.barColor }}>
                            {score?.conditionsFulfilledScore ?? prepAvgOutOf10} من {conditionsMaxScore}
                          </td>
                        </tr>
                      )}
                      {doneUnclassifiedRevisionPages > 0 && (
                        <tr>
                          <td className="p-2.5 font-bold text-amber-700">مراجعة مسجلة دون تفصيل</td>
                          <td className="p-2.5">—</td>
                          <td className="p-2.5">{doneUnclassifiedRevisionPages} صفحات</td>
                          <td className="p-2.5">سجلات سابقة</td>
                        </tr>
                      )}
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">واجبات التجويد «أتقني»</td>
                        <td className="p-2.5">استخراج وتطبيق الأحكام</td>
                        <td className="p-2.5">{score?.atqiniCompletedCount || 1} واجب منجز</td>
                        <td className="p-2.5 font-bold" style={{ color: customPrimaryColor }}>
                          {atqiniEarnedScore} من {atqiniMaxScore}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">التحديات والمراجعة الثنائية</td>
                        <td className="p-2.5">مع الرفيقة القرآنية</td>
                        <td className="p-2.5">منجز بتميز ⭐</td>
                        <td className="p-2.5 font-bold text-amber-800">
                          {challengesEarnedScore} من {challengesMaxScore}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2.5 font-bold text-stone-900">الاختبار الشهري</td>
                        <td className="p-2.5">{studentExam?.customPortion || 'اختبار تمكيني شامل'}</td>
                        <td className="p-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                              hasValidExamScore
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : effectiveExamStatus === 'absent_unexcused'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-stone-100 text-stone-700 border-stone-200'
                            }`}
                          >
                            {examActualText}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-emerald-800">{examGradeCellText}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                  </>
                )}

                {/* Teacher Remarks Box in Preview */}
                <div className="bg-[#FCFAF8] p-3.5 rounded-xl border border-[#EFE8E2] text-xs">
                  <span className="font-bold text-stone-700 block mb-1">توصيات وملاحظات المعلمة والمشرفة:</span>
                  <p className="text-stone-600 not-italic leading-relaxed">
                    "{resolvedTeacherNotes}"
                  </p>
                </div>

                {/* Footer with Signatures and Seal */}
                <div className="pt-4 border-t-2 border-[#E8DFD8] flex items-center justify-between text-center">
                  <div className="min-w-[100px]">
                    <div className="text-[11px] text-stone-500">معلمة الحلقة</div>
                    <div className="text-xs font-bold text-stone-900 font-quran mt-0.5">
                      أ. {circle?.teacherName || 'معلمة الحلقة'}
                    </div>
                    {showTeacherSig && (
                      teacherSig ? (
                        <img
                          src={teacherSig}
                          alt="توقيع المعلمة"
                          className="h-8 max-w-[90px] object-contain mx-auto mt-1"
                        />
                      ) : (
                        <span className="text-[9px] text-stone-400 block mt-1">(التوقيع معتمد)</span>
                      )
                    )}
                  </div>

                  {showSeal && (
                    <OfficialSeal
                      institutionName={settings.name}
                      sealText={settings.sealText}
                      sealSubtitle={settings.sealSubtitle}
                      sealImageUrl={customSealImageUrl}
                      leaderName={settings.leaderName}
                      color={customPrimaryColor}
                      size="sm"
                    />
                  )}

                  <div className="min-w-[100px]">
                    <div className="text-[11px] text-stone-500">قائدة المقرأة</div>
                    <div className="text-xs font-bold text-stone-900 font-quran mt-0.5">
                      {settings.leaderName || 'ريفة المنصوري'}
                    </div>
                    {showLeaderSig && (
                      leaderSig ? (
                        <img
                          src={leaderSig}
                          alt="توقيع القائدة"
                          className="h-8 max-w-[90px] object-contain mx-auto mt-1"
                        />
                      ) : (
                        <span className="text-[9px] text-stone-400 block mt-1">(الاعتماد النهائي)</span>
                      )
                    )}
                  </div>
                </div>

              </div>
            </div>

            {/* Modal Bottom Close Bar */}
            <div className="px-6 py-3 bg-stone-100 border-t border-stone-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-stone-500 font-medium">
                تطوير النظام: ياسر التاج · yr_alhosine • مقرأة {settings.name}
              </span>
              <button
                onClick={() => setShowPreviewModal(false)}
                className="px-4 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                إغلاق المعاينة
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. QUICK EDIT STUDENT PLAN & ACHIEVEMENT MODAL (تعديل الخطة والصفحات) */}
      {/* ========================================================================= */}
      {showQuickEditModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 space-y-4">
            
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-[#8E5364]" />
                <h3 className="text-base font-bold text-stone-900 font-quran">
                  تعديل خطة وإنجاز الطالبة: {student.name}
                </h3>
              </div>
              <button
                onClick={() => setShowQuickEditModal(false)}
                className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              
              {/* Target & Done Pages for New Memorization */}
              {isFreeMemorization ? (
                <div className="bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200 flex items-center justify-between gap-3">
                  <div>
                    <span className="block font-bold text-[#8E5364]">نوع الخطة: الحفظ الحر 🔓</span>
                    <span className="text-[11px] text-stone-500">رصد تراكمي مفتوح حسب استطاعة الطالبة بدون سقف شهري محدد</span>
                  </div>
                  <div className="w-36">
                    <label className="block font-bold text-stone-700 mb-1">إجمالي المنجز 🌟:</label>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      value={quickEditForm.actualPages}
                      onChange={e => setQuickEditForm({ ...quickEditForm, actualPages: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-[#8E5364] text-center"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">صفحات الحفظ المستهدفة:</label>
                    <input
                      type="number"
                      min="0"
                      value={quickEditForm.targetPages}
                      onChange={e => setQuickEditForm({ ...quickEditForm, targetPages: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">صفحات الحفظ المنجزة بشروط:</label>
                    <input
                      type="number"
                      min="0"
                      value={quickEditForm.actualPages}
                      onChange={e => setQuickEditForm({ ...quickEditForm, actualPages: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-[#8E5364]"
                    />
                  </div>
                </div>
              )}

              {/* Target & Done Pages for Revision */}
              <div className="grid grid-cols-2 gap-3 bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    {isSaqaaMode ? 'صفحات المراجعة التراكمية المستهدفة:' : 'صفحات المراجعة المستهدفة:'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={quickEditForm.revisionTargetPages}
                    onChange={e => setQuickEditForm({ ...quickEditForm, revisionTargetPages: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    {isSaqaaMode ? 'صفحات المراجعة التراكمية المنجزة:' : 'إجمالي صفحات المراجعة المنجزة:'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={quickEditForm.revisionActualPages}
                    onChange={e => setQuickEditForm({ ...quickEditForm, revisionActualPages: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-[#2D5A43]"
                  />
                  {!isSaqaaMode && (
                    <p className="text-[9px] text-stone-500 mt-1">للفصل بين الصغرى والتمكين، استخدمي سجل التسميع اليومي.</p>
                  )}
                </div>
              </div>

              {/* Monthly Exam Status & Score */}
              <div className="bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200 space-y-2">
                <label className="block font-bold text-stone-700">
                  {isSaqaaMode ? `حالة ودرجة الاختبار الشهري الختامي (من ${examMaxScore}):` : `حالة ودرجة الاختبار الشهري التمكيني (من ${examMaxScore}):`}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={quickEditForm.examStatus}
                    onChange={e => {
                      const nextStatus = e.target.value as ExamResultStatus;
                      setQuickEditForm(prev => ({
                        ...prev,
                        examStatus: nextStatus,
                        examScore:
                          nextStatus === 'postponed' || nextStatus === 'exempt'
                            ? null
                            : nextStatus === 'absent_unexcused'
                              ? 0
                              : (prev.examScore ?? examMaxScore)
                      }));
                    }}
                    className="w-full px-3 py-1.5 border border-stone-300 rounded-xl bg-white font-bold text-stone-900"
                  >
                    <option value="examined">مختبرة ✅</option>
                    <option value="postponed">لم تختبر / مؤجل ⏳</option>
                    <option value="exempt">معفاة / غير مطالبة 🛡️</option>
                    <option value="absent_unexcused">غائبة بدون عذر ❌</option>
                  </select>

                  {quickEditForm.examStatus === 'examined' ? (
                    <input
                      type="number"
                      min="0"
                      max={examMaxScore}
                      step="0.5"
                      value={quickEditForm.examScore ?? ''}
                      placeholder={`الدرجة من ${examMaxScore}`}
                      onChange={e =>
                        setQuickEditForm({
                          ...quickEditForm,
                          examScore: e.target.value === '' ? null : Number(e.target.value)
                        })
                      }
                      className="w-full px-3 py-1.5 border border-emerald-300 rounded-xl bg-white font-bold text-[#2D5A43] text-center"
                    />
                  ) : (
                    <input
                      type="text"
                      disabled
                      value={
                        quickEditForm.examStatus === 'absent_unexcused'
                          ? `0 / ${examMaxScore}`
                          : quickEditForm.examStatus === 'exempt'
                            ? 'معفاة (—)'
                            : 'لم تختبر / مؤجل (—)'
                      }
                      className="w-full px-3 py-1.5 border border-stone-200 rounded-xl bg-stone-100 font-bold text-stone-500 text-center cursor-not-allowed"
                    />
                  )}
                </div>
              </div>

              {/* Teacher Remarks & Recommendations */}
              <div>
                <label className="block font-bold text-stone-700 mb-1">توصيات وملاحظات المعلمة والمشرفة:</label>
                <textarea
                  rows={3}
                  value={quickEditForm.notes}
                  onChange={e => setQuickEditForm({ ...quickEditForm, notes: e.target.value })}
                  placeholder="اكتبي توصياتك للطالبة..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-xs leading-relaxed"
                />
              </div>

            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setShowQuickEditModal(false)}
                className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveQuickEdit}
                className="px-4 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold shadow-xs transition"
              >
                حفظ التعديلات والتحديث الفوري ✅
              </button>
            </div>

          </div>
        </div>
      )}
        </>
      )}

    </div>
  );
};
