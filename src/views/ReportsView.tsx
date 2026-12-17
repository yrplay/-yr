import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { FileSpreadsheet, Printer, Calendar, BarChart3, MessageCircle } from 'lucide-react';
import { formatHijriDate, formatHijriShort, getHijriParts } from '../utils/hijriDate';
import { isSaqaaTrack } from '../types';
import {
  normalizeActiveTrackId,
  stripTrackThemeSuffix,
  getTrackScopedCircles,
  getTrackScopedStudents
} from '../services/trackScope';
import { SaqaaWarningModal, SaqaaWarningModalTarget } from '../components/SaqaaWarningModal';
import { getSaqaaStudentAbsenceSummary, SaqaaStudentAbsenceSummary } from '../utils/saqaaWarnings';

const REPORT_TITLES: Record<string, string> = {
  comprehensive_scores: 'التقرير الشامل للدرجات والنسب والترتيب',
  attendance: 'تقرير الحضور والغياب والتحضير المبكر',
  memorization: 'تقرير إنجاز الحفظ والمراجعة والأخطاء',
  atqini: 'تقرير واجبات التجويد «أتقني»',
  challenges: 'تقرير نقاط التحديات والمراجعة الثنائية',
  exams: 'تقرير نتائج الاختبارات الشهرية',
  outstanding: 'تقرير نجمات المقرأة المتميزات',
  at_risk: 'تقرير الطالبات بحاجة لمتابعة ورعاية'
};

const SAQAA_REPORT_TITLES: Record<string, string> = {
  comprehensive_scores: 'التقرير الشامل للدرجات والنسب والتقدير (سقاء الغيم)',
  attendance: 'تقرير البطاقة اليومية والإنجاز المبكر (5 فجراً - 5 عصراً)',
  memorization: 'تقرير الحفظ الجديد والمراجعة التراكمية والجلسات الأسبوعية',
  challenges: 'تقرير التحديات المستمرة',
  exams: 'تقرير نتائج الاختبار الختامي',
  outstanding: 'تقرير نجمات سقاء الغيم المتميزات',
  at_risk: 'تقرير الإنذارات والاستبعاد والمتابعة (سقاء الغيم)'
};

const HIJRI_WEEKS = [
  { id: 'all', label: 'جميع الأسابيع الهجرية' },
  { id: '1', label: 'الأسبوع الهجري ١ (أيام ١ - ٧)' },
  { id: '2', label: 'الأسبوع الهجري ٢ (أيام ٨ - ١٤)' },
  { id: '3', label: 'الأسبوع الهجري ٣ (أيام ١٥ - ٢١)' },
  { id: '4', label: 'الأسبوع الهجري ٤ (أيام ٢٢ - ٣٠)' },
];

export const ReportsView: React.FC = () => {
  const {
    students, circles, tracks, attendanceRecords, dailyRecords,
    studentAtqiniSubmissions, studentChallengeSubmissions,
    monthlyExams, studentExamResults, allStudentScores, settings, showToast,
    selectedTrackId: globalSelectedTrackId
  } = useApp();

  const globalTrackObj =
    globalSelectedTrackId && globalSelectedTrackId !== 'all'
      ? tracks.find(t => t.id === globalSelectedTrackId) || null
      : null;

  const [reportType, setReportType] = useState<string>('comprehensive_scores');
  const [selectedCircleId, setSelectedCircleId] = useState<string>('all');
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    globalSelectedTrackId && globalSelectedTrackId !== 'all' ? globalSelectedTrackId : 'all'
  );
  const [selectedHijriMonth, setSelectedHijriMonth] = useState<string>('all');
  const [selectedHijriWeek, setSelectedHijriWeek] = useState<string>('all');
  const [warningModalTarget, setWarningModalTarget] = useState<SaqaaWarningModalTarget | null>(null);

  useEffect(() => {
    if (globalSelectedTrackId && globalSelectedTrackId !== 'all') {
      setSelectedTrackId(globalSelectedTrackId);
    } else if (!globalSelectedTrackId || globalSelectedTrackId === 'all') {
      setSelectedTrackId('all');
    }
    setSelectedCircleId('all');
  }, [globalSelectedTrackId]);

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);
  const selectedTrackObj = activeTrackId ? tracks.find(t => t.id === activeTrackId) || null : null;
  const isSaqaaReportMode = isSaqaaTrack(selectedTrackObj);

  useEffect(() => {
    if (isSaqaaReportMode && reportType === 'atqini') {
      setReportType('comprehensive_scores');
    }
  }, [isSaqaaReportMode, reportType]);

  const visibleTracks = globalTrackObj ? [globalTrackObj] : tracks;
  const visibleCircles = useMemo(
    () => getTrackScopedCircles({ circles, tracks, activeTrackId, settings }),
    [circles, tracks, activeTrackId, settings]
  );

  const trackStudents = useMemo(
    () =>
      getTrackScopedStudents({
        students,
        circles,
        tracks,
        activeTrackId,
        settings
      }),
    [students, circles, tracks, activeTrackId, settings]
  );

  // Index all available Hijri months across records belonging to the active track's students
  const availableHijriMonths = useMemo(() => {
    const map = new Map<string, string>();
    const todayParts = getHijriParts(new Date());
    map.set(todayParts.monthKey, todayParts.monthLabel);

    const trackStudentIdSet = new Set(trackStudents.map(s => s.id));
    const addDate = (d?: string) => {
      if (!d) return;
      const p = getHijriParts(d);
      if (p.monthKey && p.monthLabel) {
        map.set(p.monthKey, p.monthLabel);
      }
    };

    attendanceRecords.forEach(r => {
      if (!activeTrackId || trackStudentIdSet.has(r.studentId)) addDate(r.date || r.recordedAt);
    });
    dailyRecords.forEach(r => {
      if (!activeTrackId || trackStudentIdSet.has(r.studentId)) addDate(r.date || r.recordedAt);
    });
    if (!isSaqaaReportMode) {
      studentAtqiniSubmissions.forEach(r => {
        if (!activeTrackId || trackStudentIdSet.has(r.studentId)) addDate(r.updatedAt || r.submittedAt);
      });
    } else {
      (settings?.saqaaWeeklySessions || []).forEach(ws => {
        if (ws && (!activeTrackId || trackStudentIdSet.has(ws.studentId))) addDate(ws.date || ws.updatedAt);
      });
    }
    studentChallengeSubmissions.forEach(r => {
      if (!activeTrackId || trackStudentIdSet.has(r.studentId)) addDate(r.updatedAt || r.evaluatedAt);
    });
    studentExamResults.forEach(r => {
      if (!activeTrackId || trackStudentIdSet.has(r.studentId)) addDate(r.evaluatedAt);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, label]) => ({ key, label }));
  }, [activeTrackId, trackStudents, attendanceRecords, dailyRecords, studentAtqiniSubmissions, studentChallengeSubmissions, studentExamResults, isSaqaaReportMode, settings?.saqaaWeeklySessions]);

  const matchesHijriFilter = (dateStr?: string): boolean => {
    if (selectedHijriMonth === 'all' && selectedHijriWeek === 'all') return true;
    if (!dateStr) return false;
    const parts = getHijriParts(dateStr);
    if (selectedHijriMonth !== 'all' && parts.monthKey !== selectedHijriMonth) return false;
    if (selectedHijriWeek !== 'all' && String(parts.weekOfMonth) !== selectedHijriWeek) return false;
    return true;
  };

  const filteredStudents = trackStudents.filter(student => {
    if (selectedCircleId !== 'all' && student.circleId !== selectedCircleId) return false;
    return student.status === 'active';
  });

  // Group records by Hijri Month & Week for visual indexing
  const hijriPeriodSummary = useMemo(() => {
    const studentIdSet = new Set(filteredStudents.map(s => s.id));
    const groups = new Map<string, {
      monthLabel: string;
      weekLabel: string;
      attendanceCount: number;
      recitationCount: number;
      homeworkCount: number;
    }>();

    const ensureGroup = (dateStr?: string) => {
      if (!dateStr || !matchesHijriFilter(dateStr)) return null;
      const p = getHijriParts(dateStr);
      const groupKey = `${p.monthKey}-W${p.weekOfMonth}`;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          monthLabel: p.monthLabel,
          weekLabel: p.weekLabel,
          attendanceCount: 0,
          recitationCount: 0,
          homeworkCount: 0,
        });
      }
      return groups.get(groupKey)!;
    };

    attendanceRecords.forEach(r => {
      if (!studentIdSet.has(r.studentId)) return;
      const g = ensureGroup(r.date || r.recordedAt);
      if (g && (r.status === 'present' || r.status === 'late')) g.attendanceCount++;
    });

    if (isSaqaaReportMode) {
      (settings?.saqaaWeeklySessions || []).forEach(ws => {
        if (!ws || !studentIdSet.has(ws.studentId)) return;
        const g = ensureGroup(ws.date || ws.updatedAt);
        if (g && ws.attendanceStatus === 'present') g.recitationCount++;
      });
    } else {
      dailyRecords.forEach(r => {
        if (!studentIdSet.has(r.studentId)) return;
        const g = ensureGroup(r.date || r.recordedAt);
        if (g) g.recitationCount++;
      });

      studentAtqiniSubmissions.forEach(r => {
        if (!studentIdSet.has(r.studentId)) return;
        const g = ensureGroup(r.updatedAt || r.submittedAt);
        if (g && (r.isCompletedCorrectly || r.status === 'completed')) g.homeworkCount++;
      });
    }

    return Array.from(groups.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, val]) => ({ key, ...val }));
  }, [filteredStudents, attendanceRecords, dailyRecords, studentAtqiniSubmissions, selectedHijriMonth, selectedHijriWeek, isSaqaaReportMode, settings?.saqaaWeeklySessions]);

  const reportTitle = isSaqaaReportMode
    ? (SAQAA_REPORT_TITLES[reportType] || SAQAA_REPORT_TITLES.comprehensive_scores)
    : (REPORT_TITLES[reportType] || REPORT_TITLES.comprehensive_scores);
  const reportHeaders: string[] = [];
  const reportRows: (string | number)[][] = [];
  const saqaaRowAlerts: Array<{
    student: (typeof students)[number];
    circleName: string;
    summary: SaqaaStudentAbsenceSummary;
  } | null> = [];
  const circleById = new Map(circles.map(circle => [circle.id, circle]));
  const studentById = new Map(students.map(student => [student.id, student]));
  const appendStudentHeader = () => reportHeaders.push('الكود', 'اسم الطالبة', 'الحلقة');
  const appendStudent = (student: (typeof students)[number]) => {
    const circle = circleById.get(student.circleId);
    return [student.code || '', student.name, circle?.name || ''];
  };

  const isDateFiltered = selectedHijriMonth !== 'all' || selectedHijriWeek !== 'all';

  if (reportType === 'attendance') {
    if (isSaqaaReportMode) {
      reportHeaders.push(
        'اسم الطالبة',
        'الحلقة',
        'أنجزت البطاقة',
        'بعذر',
        'لم تنجز (بدون عذر)',
        'نسبة إنجاز البطاقة',
        'الإنجاز المبكر (5 فجراً - 5 عصراً)',
        'حالة الالتزام / التنبيه',
        'آخر رصد (هجري)'
      );
      filteredStudents.forEach(student => {
        const circle = circleById.get(student.circleId);
        const saqaaSummary = getSaqaaStudentAbsenceSummary(
          student.id,
          attendanceRecords,
          settings?.saqaaWeeklySessions
        );
        const studentAtt = attendanceRecords.filter(
          r => r.studentId === student.id && !r.isArchived && matchesHijriFilter(r.date || r.recordedAt)
        );
        const latestRec = studentAtt[studentAtt.length - 1];
        const latestHijri = latestRec ? formatHijriShort(latestRec.date || latestRec.recordedAt) : '—';
        reportRows.push([
          student.name,
          circle?.name || '',
          saqaaSummary.dailyCompletedCount,
          saqaaSummary.dailyExcusedCount,
          saqaaSummary.dailyUnexcusedCount,
          `${saqaaSummary.dailyCompletionRate}%`,
          saqaaSummary.dailyEarlyCount,
          saqaaSummary.complianceBadge,
          latestHijri
        ]);
        saqaaRowAlerts.push({ student, circleName: circle?.name || '', summary: saqaaSummary });
      });
    } else {
      appendStudentHeader();
      reportHeaders.push('أيام الحضور', 'غياب دون عذر', 'غياب بعذر', 'نسبة الحضور', 'بطاقات التحضير المبكر', 'آخر تحضير (هجري)');
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const studentAtt = attendanceRecords.filter(
          r => r.studentId === student.id && matchesHijriFilter(r.date || r.recordedAt)
        );
        const latestRec = studentAtt[studentAtt.length - 1];
        const latestHijri = latestRec ? formatHijriShort(latestRec.date || latestRec.recordedAt) : '—';

        if (isDateFiltered) {
          const present = studentAtt.filter(r => r.status === 'present' || r.status === 'late').length;
          const unexcused = studentAtt.filter(r => r.status === 'absent_unexcused').length;
          const excused = studentAtt.filter(r => r.status === 'absent_excused').length;
          const early = studentAtt.filter(r => r.earlyPrepCardSent).length;
          const total = studentAtt.length;
          const rate = total > 0 ? Math.round(((present + excused) / total) * 100) : 0;
          reportRows.push([
            ...appendStudent(student), present, unexcused, excused, `${rate}%`, early, latestHijri
          ]);
        } else {
          reportRows.push([
            ...appendStudent(student), score?.presentCount ?? 0, score?.absentUnexcusedCount ?? 0,
            score?.absentExcusedCount ?? 0, `${score?.attendanceRate ?? 0}%`, score?.earlyPrepCount ?? 0, latestHijri
          ]);
        }
        saqaaRowAlerts.push(null);
      });
    }
  } else if (reportType === 'memorization') {
    if (isSaqaaReportMode) {
      reportHeaders.push(
        'اسم الطالبة',
        'الحلقة',
        'أيام البطاقة المنجزة',
        'حفظ جديد (ص)',
        'المراجعة التراكمية',
        'الجلسات الأسبوعية',
        'حالة الالتزام / التنبيه'
      );
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const circle = circleById.get(student.circleId);
        const saqaaSummary = getSaqaaStudentAbsenceSummary(
          student.id,
          attendanceRecords,
          settings?.saqaaWeeklySessions
        );
        const autoSyncedPages = (score?.newMemorizationPagesDone ?? 0) > 0
          ? (score?.newMemorizationPagesDone ?? 0)
          : Number((saqaaSummary.dailyCompletedCount * (student.dailyMemorizationTarget === 'full_page' ? 1 : 0.5)).toFixed(2));
        reportRows.push([
          student.name,
          circle?.name || '',
          saqaaSummary.dailyCompletedCount,
          autoSyncedPages,
          `${score?.saqaaCumulativeDaysDone ?? 0} / ${score?.saqaaCumulativeDaysEligible ?? 0} يوم (${score?.saqaaCumulativeRevScore ?? 0} / ${score?.saqaaCumulativeRevMax ?? 15})`,
          `${saqaaSummary.latestWeeklyStatus} — ${saqaaSummary.weeklyRecordedCount > 0 ? `${saqaaSummary.weeklyAvgGrade} / 10` : '—'}`,
          saqaaSummary.complianceBadge
        ]);
        saqaaRowAlerts.push({ student, circleName: circle?.name || '', summary: saqaaSummary });
      });
    } else {
      appendStudentHeader();
      reportHeaders.push('أيام التسميع المسجلة', 'الحفظ الجديد المنجز (ص)', 'المراجعة المنجزة (ص)', 'درجة التسميع', 'الأخطاء', 'التنبيهات', 'أخطاء التجويد', 'آخر تسميع (هجري)');
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const records = dailyRecords.filter(
          record => record.studentId === student.id && matchesHijriFilter(record.date || record.recordedAt)
        );
        const latestRec = records[records.length - 1];
        const latestHijri = latestRec ? formatHijriShort(latestRec.date || latestRec.recordedAt) : '—';
        reportRows.push([
          ...appendStudent(student), records.length, score?.newMemorizationPagesDone ?? 0,
          score?.revisionPagesDone ?? 0, `${score?.memorizationScore ?? 0} / ${score?.memorizationMax ?? 0}`,
          score?.memorizationMistakesTotal ?? 0, score?.hintsTotal ?? 0, score?.tajweedErrorsTotal ?? 0, latestHijri
        ]);
        saqaaRowAlerts.push(null);
      });
    }
  } else if (reportType === 'atqini' && !isSaqaaReportMode) {
    appendStudentHeader();
    reportHeaders.push('عدد الواجبات', 'المكتملة', 'قيد الإنجاز', 'لم تبدأ', 'درجة أتقني', 'التقييمات المرصودة', 'آخر تحديث (هجري)');
    filteredStudents.forEach(student => {
      const score = allStudentScores[student.id];
      const submissions = studentAtqiniSubmissions.filter(
        submission => submission.studentId === student.id && matchesHijriFilter(submission.updatedAt || submission.submittedAt)
      );
      const ratings = [...new Set(submissions.map(submission => submission.rating).filter(Boolean))].join('، ');
      const latestSub = submissions[submissions.length - 1];
      const latestHijri = latestSub ? formatHijriShort(latestSub.updatedAt || latestSub.submittedAt) : '—';
      reportRows.push([
        ...appendStudent(student), submissions.length,
        submissions.filter(submission => submission.status === 'completed' || submission.isCompletedCorrectly).length,
        submissions.filter(submission => submission.status === 'in_progress').length,
        submissions.filter(submission => submission.status === 'not_started').length,
        `${score?.atqiniScore ?? 0} / ${score?.atqiniMax ?? 0}`, ratings || '—', latestHijri
      ]);
      saqaaRowAlerts.push(null);
    });
  } else if (reportType === 'challenges') {
    appendStudentHeader();
    if (isSaqaaReportMode) {
      reportHeaders.push('عدد المشاركات', 'المهام المنجزة', 'نقاط التحديات المستمرة', 'الدرجة الموزونة', 'آخر رصد (هجري)');
    } else {
      reportHeaders.push('عدد المشاركات', 'المهام المنجزة', 'مجموع نقاط المشاركات', 'درجة التحديات', 'نقاط المراجعة الثنائية', 'آخر رصد (هجري)');
    }
    filteredStudents.forEach(student => {
      const score = allStudentScores[student.id];
      const submissions = studentChallengeSubmissions.filter(
        submission => submission.studentId === student.id && matchesHijriFilter(submission.updatedAt || submission.evaluatedAt)
      );
      const completedTasks = submissions.reduce((sum, submission) =>
        sum + (Array.isArray(submission.tasksCompleted)
          ? submission.tasksCompleted.filter((task: unknown) => !!task && typeof task === 'object' && 'completed' in task && Boolean((task as { completed?: boolean }).completed)).length
          : 0), 0);
      const totalPoints = submissions.reduce((sum, submission) => sum + (submission.totalPointsEarned || 0), 0);
      const latestSub = submissions[submissions.length - 1];
      const latestHijri = latestSub ? formatHijriShort(latestSub.updatedAt || latestSub.evaluatedAt) : '—';
      if (isSaqaaReportMode) {
        reportRows.push([
          ...appendStudent(student), submissions.length, completedTasks, totalPoints,
          `${score?.challengesScore ?? 0} / ${score?.challengesMax ?? 0}`, latestHijri
        ]);
      } else {
        reportRows.push([
          ...appendStudent(student), submissions.length, completedTasks, totalPoints,
          `${score?.challengesScore ?? 0} / ${score?.challengesMax ?? 0}`, score?.peerReviewScore ?? 0, latestHijri
        ]);
      }
      saqaaRowAlerts.push(null);
    });
  } else if (reportType === 'exams') {
    reportHeaders.push('الكود', 'اسم الطالبة', 'الحلقة', 'الاختبار', 'المقرر', 'حالة الاختبار', 'الدرجة', 'الدرجة العظمى', 'نسبة الاختبار', 'أخطاء الحفظ', 'أخطاء التجويد', 'التنبيهات', 'تاريخ التقييم (هجري)');
    const selectedStudentIds = new Set(filteredStudents.map(student => student.id));
    studentExamResults
      .filter(result => selectedStudentIds.has(result.studentId) && matchesHijriFilter(result.evaluatedAt))
      .forEach(result => {
        const student = studentById.get(result.studentId);
        if (!student) return;
        const exam = monthlyExams.find(item => item.id === result.examId);
        const maximum = exam?.maxScore ?? 100;
        const status = result.status || (result.score === null || result.score === undefined ? 'postponed' : 'examined');
        const statusText =
          status === 'examined'
            ? 'مختبرة'
            : status === 'exempt'
              ? 'معفاة / غير مطالبة'
              : status === 'absent_unexcused'
                ? 'غائبة بدون عذر'
                : 'لم تختبر / مؤجل';
        const hasNumScore = status === 'examined' && typeof result.score === 'number';
        const effectiveScoreDisplay: number | string = hasNumScore ? (result.score ?? '—') : status === 'absent_unexcused' ? 0 : '—';
        const pctDisplay = hasNumScore && maximum > 0
          ? `${Math.round(((result.score as number) / maximum) * 1000) / 10}%`
          : status === 'absent_unexcused'
            ? '0%'
            : '—';
        reportRows.push([
          ...appendStudent(student), exam?.title || '', result.customPortion || exam?.requiredPortion || '',
          statusText, effectiveScoreDisplay, maximum, pctDisplay,
          hasNumScore ? (result.memorizationMistakes ?? 0) : '—',
          hasNumScore ? (result.tajweedErrors ?? 0) : '—',
          hasNumScore ? (result.warningsCount ?? 0) : '—',
          exam?.examDateHijri || formatHijriShort(result.evaluatedAt)
        ]);
        saqaaRowAlerts.push(null);
      });
  } else if (reportType === 'outstanding') {
    appendStudentHeader();
    reportHeaders.push('النسبة النهائية', 'التقدير', 'الترتيب في الحلقة', 'النقاط المحصلة من الإجمالي');
    filteredStudents.filter(student => (allStudentScores[student.id]?.finalPercentage ?? 0) >= 90).forEach(student => {
      const score = allStudentScores[student.id];
      reportRows.push([
        ...appendStudent(student), `${score?.finalPercentage ?? 0}%`, score?.gradeLabel || '',
        score?.rankInCircle ?? '', `${score?.totalEarnedPoints ?? 0} / ${score?.totalPossiblePoints ?? 0}`
      ]);
      saqaaRowAlerts.push(null);
    });
  } else if (reportType === 'at_risk') {
    if (isSaqaaReportMode) {
      reportHeaders.push(
        'اسم الطالبة',
        'الحلقة',
        'المعلمة',
        'لم تنجز (البطاقة اليومية)',
        'غياب الجلسات الأسبوعية',
        'النسبة النهائية / التقدير',
        'حالة الالتزام / التنبيه'
      );
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const circle = circleById.get(student.circleId);
        const saqaaSummary = getSaqaaStudentAbsenceSummary(
          student.id,
          attendanceRecords,
          settings?.saqaaWeeklySessions
        );
        const hasLowScore = (score?.totalPossiblePoints ?? 0) > 0 && (score?.finalPercentage ?? 0) < 60;
        if (!saqaaSummary.isFlagged && !score?.hasUnrecordedLogs && !hasLowScore) return;
        reportRows.push([
          student.name,
          circle?.name || '',
          circle?.teacherName || '',
          saqaaSummary.dailyUnexcusedCount,
          saqaaSummary.weeklyUnexcusedCount,
          `${score?.finalPercentage ?? 0}% — ${score?.gradeLabel || 'قيد الرصد'}`,
          saqaaSummary.complianceBadge
        ]);
        saqaaRowAlerts.push({ student, circleName: circle?.name || '', summary: saqaaSummary });
      });
    } else {
      appendStudentHeader();
      reportHeaders.push('النسبة النهائية', 'التقدير', 'غياب متكرر', 'لا توجد سجلات حفظ مرصودة', 'السبب المستند إلى السجل');
      filteredStudents.filter(student => {
        const score = allStudentScores[student.id];
        return !!score?.hasFrequentAbsence || !!score?.hasUnrecordedLogs || (score?.finalPercentage ?? 0) < 60;
      }).forEach(student => {
        const score = allStudentScores[student.id];
        const reasons = [
          score?.hasFrequentAbsence ? 'غياب دون عذر متكرر' : '',
          score?.hasUnrecordedLogs ? 'لا توجد سجلات تسميع' : '',
          (score?.finalPercentage ?? 0) < 60 ? 'النسبة أقل من 60%' : ''
        ].filter(Boolean).join('، ');
        reportRows.push([
          ...appendStudent(student), `${score?.finalPercentage ?? 0}%`, score?.gradeLabel || '',
          score?.hasFrequentAbsence ? 'نعم' : 'لا', score?.hasUnrecordedLogs ? 'نعم' : 'لا', reasons
        ]);
        saqaaRowAlerts.push(null);
      });
    }
  } else {
    if (isSaqaaReportMode) {
      // Exact 12 columns aligned with Saqaa Al-Ghaym workflow & grading (no أتقني or Mishkat revision)
      reportHeaders.push(
        'اسم الطالبة',
        'الحلقة',
        'المعلمة',
        'البطاقة اليومية (٥ أيام)',
        'الإنجاز المبكر',
        'حفظ جديد (ص)',
        'المراجعة التراكمية',
        'الجلسات الأسبوعية',
        'التحديات المستمرة',
        'الاختبار الختامي',
        'النسبة النهائية / التقدير',
        'حالة الالتزام / التنبيه'
      );
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const circle = circleById.get(student.circleId);
        const saqaaSummary = getSaqaaStudentAbsenceSummary(
          student.id,
          attendanceRecords,
          settings?.saqaaWeeklySessions
        );
        const dailyCardCell = `${saqaaSummary.dailyCompletionRate}% (أنجزت ${saqaaSummary.dailyCompletedCount} / بعذر ${saqaaSummary.dailyExcusedCount} / لم تنجز ${saqaaSummary.dailyUnexcusedCount})`;
        const earlyPrepCell = `${saqaaSummary.dailyEarlyCount} بطاقة (${score?.saqaaEarlyPrepScore ?? 0} / ${score?.saqaaEarlyPrepMax ?? 10})`;
        const autoSyncedPages = (score?.newMemorizationPagesDone ?? 0) > 0
          ? (score?.newMemorizationPagesDone ?? 0)
          : Number((saqaaSummary.dailyCompletedCount * (student.dailyMemorizationTarget === 'full_page' ? 1 : 0.5)).toFixed(2));
        const cumulativeRevCell = `${score?.saqaaCumulativeDaysDone ?? 0} / ${score?.saqaaCumulativeDaysEligible ?? 0} يوم (${score?.saqaaCumulativeRevScore ?? 0} / ${score?.saqaaCumulativeRevMax ?? 15})`;
        const weeklyCell = `${saqaaSummary.latestWeeklyStatus} — ${saqaaSummary.weeklyRecordedCount > 0 ? `${saqaaSummary.weeklyAvgGrade} / 10` : '—'}`;
        const challengesCell = `${score?.saqaaChallengesEarnedRaw ?? 0} نقطة (${score?.challengesScore ?? 0} / ${score?.challengesMax ?? 10})`;
        const examCell =
          score?.examStatus === 'examined'
            ? `${score?.examScore ?? 0} / ${score?.examMax ?? 0}`
            : score?.examStatus === 'absent_unexcused'
              ? `0 / ${score?.examMax ?? 0} (غائبة)`
              : score?.examStatus === 'exempt'
                ? 'معفاة (—)'
                : 'مؤجل / لم تختبر (—)';
        const finalGradeCell = `${score?.finalPercentage ?? 0}% — ${score?.gradeLabel || 'قيد الرصد'}`;

        reportRows.push([
          student.name,
          circle?.name || '',
          circle?.teacherName || '',
          dailyCardCell,
          earlyPrepCell,
          `${autoSyncedPages} ص`,
          cumulativeRevCell,
          weeklyCell,
          challengesCell,
          examCell,
          finalGradeCell,
          saqaaSummary.complianceBadge
        ]);
        saqaaRowAlerts.push({ student, circleName: circle?.name || '', summary: saqaaSummary });
      });
    } else {
      appendStudentHeader();
      reportHeaders.push('المعلمة', 'الرفيقة', 'نسبة الحضور', 'حفظ جديد (ص)', 'مراجعة (ص)', 'أتقني', 'التحديات', 'الاختبار', 'النقاط المحصلة', 'النسبة النهائية', 'التقدير', 'الترتيب');
      filteredStudents.forEach(student => {
        const score = allStudentScores[student.id];
        const circle = circleById.get(student.circleId);
        const examCell =
          score?.examStatus === 'examined'
            ? `${score?.examScore ?? 0} / ${score?.examMax ?? 0}`
            : score?.examStatus === 'absent_unexcused'
              ? `0 / ${score?.examMax ?? 0} (غائبة)`
              : score?.examStatus === 'exempt'
                ? 'معفاة (—)'
                : 'مؤجل / لم تختبر (—)';
        reportRows.push([
          ...appendStudent(student), circle?.teacherName || '', student.partnerStudentName || '—',
          `${score?.attendanceRate ?? 0}%`, score?.newMemorizationPagesDone ?? 0, score?.revisionPagesDone ?? 0,
          `${score?.atqiniScore ?? 0} / ${score?.atqiniMax ?? 0}`,
          `${score?.challengesScore ?? 0} / ${score?.challengesMax ?? 0}`,
          examCell,
          `${score?.totalEarnedPoints ?? 0} / ${score?.totalPossiblePoints ?? 0}`,
          `${score?.finalPercentage ?? 0}%`, score?.gradeLabel || '', score?.rankInCircle ?? ''
        ]);
        saqaaRowAlerts.push(null);
      });
    }
  }

  const handleExportCSV = () => {
    const csvContent = '\uFEFF' + [
      reportHeaders.map(value => `"${value.replace(/"/g, '""')}"`).join(','),
      ...reportRows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Ghaith_Report_${reportType}_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    showToast(`جاري تجهيز ${reportTitle} للطباعة...`, 'success');
    setTimeout(() => window.print(), 250);
  };

  const selectedMonthLabel = selectedHijriMonth === 'all'
    ? 'جميع الأشهر الهجرية'
    : availableHijriMonths.find(m => m.key === selectedHijriMonth)?.label || selectedHijriMonth;

  const selectedWeekLabel = HIJRI_WEEKS.find(w => w.id === selectedHijriWeek)?.label || 'جميع الأسابيع الهجرية';

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <BarChart3 className="w-5 h-5 text-[#9A5643] shrink-0" />
            <h2 className="text-xl font-bold text-stone-900 font-quran">التقارير والإحصائيات والتحليلات (تقويم أم القرى)</h2>
          </div>
          <p className="text-xs text-stone-500">استخراج التقارير وفق الأشهر والأسابيع الهجرية المعتمدة في تقويم أم القرى.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleExportCSV} className="flex items-center gap-1.5 px-3.5 py-2 bg-[#FAF6F2] hover:bg-[#F2ECE6] text-[#744251] border border-[#E2D5CC] rounded-xl text-xs font-bold transition cursor-pointer">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>تصدير إلى Excel (CSV)</span>
          </button>
          <button onClick={handlePrint} className="flex items-center gap-1.5 px-3.5 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer">
            <Printer className="w-4 h-4" />
            <span>طباعة التقرير</span>
          </button>
        </div>
      </div>

      {/* Filters including Hijri Month and Hijri Week */}
      <div className="no-print bg-white p-4 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">نوع التقرير المطلوب:</label>
            <select value={reportType} onChange={event => setReportType(event.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-bold bg-white focus:ring-2 focus:ring-[#8E5364]">
              <option value="comprehensive_scores">التقرير الشامل للدرجات والنسب المئوية والتقدير</option>
              <option value="attendance">
                {isSaqaaReportMode ? 'تقرير البطاقة اليومية والإنجاز المبكر' : 'تقرير الحضور والغياب والتحضير المبكر'}
              </option>
              <option value="memorization">
                {isSaqaaReportMode ? 'تقرير الحفظ الجديد والمراجعة التراكمية والجلسات' : 'تقرير إنجاز الحفظ والمراجعة والأخطاء'}
              </option>
              {!isSaqaaReportMode && <option value="atqini">تقرير واجبات التجويد «أتقني»</option>}
              <option value="challenges">
                {isSaqaaReportMode ? 'تقرير التحديات المستمرة' : 'تقرير نقاط تحدي الخميس والمراجعة الثنائية'}
              </option>
              <option value="exams">
                {isSaqaaReportMode ? 'تقرير نتائج الاختبار الختامي' : 'تقرير نتائج الاختبارات الشهرية'}
              </option>
              <option value="outstanding">تقرير نجمات المقرأة المتميزات</option>
              <option value="at_risk">
                {isSaqaaReportMode ? 'تقرير الإنذارات والاستبعاد والمتابعة' : 'تقرير الطالبات بحاجة لمتابعة ورعاية'}
              </option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">الشهر الهجري (أم القرى):</label>
            <select value={selectedHijriMonth} onChange={event => setSelectedHijriMonth(event.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-bold bg-[#FAF2F4]/50 text-[#8E5364] focus:ring-2 focus:ring-[#8E5364]">
              <option value="all">جميع الأشهر الهجرية</option>
              {availableHijriMonths.map(m => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">الأسبوع الهجري:</label>
            <select value={selectedHijriWeek} onChange={event => setSelectedHijriWeek(event.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-bold bg-[#FAF2F4]/50 text-[#8E5364] focus:ring-2 focus:ring-[#8E5364]">
              {HIJRI_WEEKS.map(w => (
                <option key={w.id} value={w.id}>{w.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">تصفية بحسب الحلقة:</label>
            <select value={selectedCircleId} onChange={event => setSelectedCircleId(event.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]">
              <option value="all">جميع الحلقات ({visibleCircles.length})</option>
              {visibleCircles.map(circle => <option key={circle.id} value={circle.id}>{circle.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">تصفية بحسب المسار:</label>
            <select value={selectedTrackId} onChange={event => setSelectedTrackId(event.target.value)} className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]">
              {!globalTrackObj && <option value="all">جميع المسارات</option>}
              {visibleTracks.map(track => <option key={track.id} value={track.id}>{stripTrackThemeSuffix(track.name, track)}</option>)}
            </select>
          </div>
        </div>

        {/* Hijri Month & Week Indexed Summary Pills */}
        {hijriPeriodSummary.length > 0 && (
          <div className="pt-2 border-t border-stone-100">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-600 mb-2">
              <Calendar className="w-3.5 h-3.5 text-[#8E5364]" />
              <span>فهرس السجلات المجمّعة حسب الأشهر والأسابيع الهجرية:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {hijriPeriodSummary.slice(0, 6).map(item => (
                <div
                  key={item.key}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF6F2] border border-[#E8DFD8] text-[11px] flex items-center gap-2"
                >
                  <span className="font-bold text-[#8E5364]">{item.monthLabel}</span>
                  <span className="text-stone-400">•</span>
                  <span className="font-semibold text-stone-700">{item.weekLabel}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white border border-stone-200 text-[10px] text-stone-600">
                    {isSaqaaReportMode
                      ? `بطاقات يومية: ${item.attendanceCount} | جلسات أسبوعية: ${item.recitationCount}`
                      : `حضور: ${item.attendanceCount} | تسميع: ${item.recitationCount} | أتقني: ${item.homeworkCount}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl border border-[#E8DFD8] p-6 sm:p-8 shadow-2xs space-y-6 print:border-none print:p-0 print:shadow-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-stone-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-bold text-stone-900 font-quran">مقرأة {settings.name} — مسار {tracks.find(track => track.id === selectedTrackId)?.name || (selectedTrackId === 'all' ? 'جميع المسارات' : '')}</h3>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              إشراف قائدة المقرأة: <strong>{settings.leaderName}</strong> • الفترة الهجرية: <strong>{selectedMonthLabel} ({selectedWeekLabel})</strong>
            </p>
          </div>
          <div className="text-left">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FAF2F4] text-[#8E5364] border border-[#EBD5DC] inline-block">{reportTitle}</span>
            <div className="text-[11px] font-semibold text-stone-500 mt-1">
              عدد السجلات: {reportRows.length} • تاريخ الاستخراج: {formatHijriDate(new Date())}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-[#FAF6F2] text-stone-700 font-bold border-b border-stone-200">
                <th className="p-3">#</th>
                {reportHeaders.map((header, index) => <th key={`${header}-${index}`} className="p-3 whitespace-nowrap">{header}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {reportRows.map((row, rowIndex) => {
                const rowAlert = saqaaRowAlerts[rowIndex];
                return (
                  <tr key={`${reportType}-${rowIndex}`} className="hover:bg-[#FCF9FA] transition">
                    <td className="p-3 font-semibold text-stone-400">{rowIndex + 1}</td>
                    {row.map((value, columnIndex) => {
                      const header = reportHeaders[columnIndex] || '';
                      const isStudentName = header === 'اسم الطالبة' || header === 'الرفيقة';
                      const isCode = header === 'الكود';
                      const isTeacher = header === 'المعلمة';
                      const isStatusAlert = header === 'حالة الالتزام / التنبيه';
                      const isScoreOrMetric =
                        !isStatusAlert && (
                          header.includes('درجة') ||
                          header.includes('النسبة') ||
                          header.includes('النقاط') ||
                          header.includes('أيام') ||
                          header.includes('غياب') ||
                          header.includes('أخطاء') ||
                          header.includes('التنبيهات') ||
                          header.includes('الترتيب') ||
                          header.includes('المشاركات') ||
                          header.includes('الواجبات') ||
                          header.includes('الحفظ') ||
                          header.includes('حفظ') ||
                          header.includes('المراجعة') ||
                          header.includes('المكتملة') ||
                          header.includes('بطاقات') ||
                          header.includes('البطاقة اليومية') ||
                          header.includes('الإنجاز المبكر') ||
                          header.includes('الجلسات الأسبوعية') ||
                          header.includes('التحديات') ||
                          header.includes('الاختبار')
                        );

                      return (
                        <td key={`${rowIndex}-${columnIndex}`} className="p-3 text-stone-700">
                          {isStatusAlert && rowAlert ? (
                            <div className="flex flex-wrap items-center gap-1.5 min-w-[160px]">
                              <span
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 ${
                                  rowAlert.summary.complianceLevel === 'ok'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : rowAlert.summary.complianceLevel === 'warning'
                                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                                      : 'bg-rose-50 text-rose-700 border-rose-300'
                                }`}
                              >
                                {rowAlert.summary.complianceBadge}
                              </span>
                              {rowAlert.summary.isFlagged && rowAlert.summary.complianceLevel !== 'ok' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWarningModalTarget({
                                      studentId: rowAlert.student.id,
                                      studentName: rowAlert.student.name,
                                      circleName: rowAlert.circleName,
                                      phone: rowAlert.student.phone,
                                      badgeText: rowAlert.summary.complianceBadge,
                                      severity: rowAlert.summary.complianceLevel as Exclude<typeof rowAlert.summary.complianceLevel, 'ok'>,
                                      reasonText: rowAlert.summary.warningReasonText
                                    })
                                  }
                                  className={`no-print px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border transition cursor-pointer active:scale-95 whitespace-nowrap ${
                                    rowAlert.summary.complianceLevel === 'warning'
                                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'
                                  }`}
                                  title="فتح رسالة تنبيه الطالبة قبل الاستبعاد"
                                >
                                  <MessageCircle className="w-3 h-3 shrink-0" />
                                  <span>رسالة تنبيه</span>
                                </button>
                              )}
                            </div>
                          ) : isStudentName ? (
                            <span className="font-bold privacy-student-name">{value}</span>
                          ) : isCode ? (
                            <span className="font-mono text-[11px] privacy-phone">{value}</span>
                          ) : isTeacher ? (
                            <span className="privacy-teacher-name">{value}</span>
                          ) : isScoreOrMetric && value !== '—' && value !== '' ? (
                            <span className="privacy-score-digit">{value}</span>
                          ) : (
                            <span>{value}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {reportRows.length === 0 && <tr><td colSpan={reportHeaders.length + 1} className="p-8 text-center text-stone-400">لا توجد بيانات مسجلة لهذا التقرير ضمن المرشحات الهجرية المحددة.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="pt-6 border-t border-stone-200 flex justify-between items-center text-xs text-stone-500">
          <div>مقرأة غيث الغيم • {reportTitle} • {formatHijriShort(new Date())}</div>
          <div>اعتماد قائدة المقرأة: {settings.leaderName}</div>
        </div>
      </div>

      <SaqaaWarningModal
        target={warningModalTarget}
        onClose={() => setWarningModalTarget(null)}
        showToast={showToast}
      />
    </div>
  );
};

