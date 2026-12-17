import { AttendanceRecord, SaqaaWeeklySessionRecord } from '../types';

export type SaqaaDailyWarningLevel = 'none' | 'warning' | 'dismissal';
export type SaqaaWeeklyWarningLevel = 'none' | 'weekly_dismissal';
export type SaqaaComplianceLevel = 'ok' | 'warning' | 'weekly_dismissal' | 'dismissal';

export interface SaqaaStudentAbsenceSummary {
  dailyCompletedCount: number;
  dailyEarlyCount: number;
  dailyExcusedCount: number;
  dailyUnexcusedCount: number;
  dailyRecordedCount: number;
  dailyCompletionRate: number;
  dailyWarningLevel: SaqaaDailyWarningLevel;
  dailyWarningBadge: string | null;

  weeklyPresentCount: number;
  weeklyExcusedCount: number;
  weeklyUnexcusedCount: number;
  weeklyRecordedCount: number;
  weeklyAvgGrade: string;
  latestWeeklyStatus: string;
  weeklyWarningLevel: SaqaaWeeklyWarningLevel;
  weeklyWarningBadge: string | null;

  complianceLevel: SaqaaComplianceLevel;
  complianceBadge: string;
  isFlagged: boolean;
  warningReasonText: string;
}

const isIsoFriday = (isoDate?: string): boolean => {
  if (!isoDate) return false;
  const d = new Date(`${isoDate}T12:00:00`);
  return !Number.isNaN(d.getTime()) && d.getDay() === 5;
};

export const getSaqaaStudentAbsenceSummary = (
  studentId: string,
  attendanceRecords: AttendanceRecord[] = [],
  saqaaWeeklySessions: SaqaaWeeklySessionRecord[] = []
): SaqaaStudentAbsenceSummary => {
  const activeDailyRecords = attendanceRecords.filter(
    a => a && a.studentId === studentId && !a.isArchived
  );

  const dailyCompletedCount = activeDailyRecords.filter(
    a => a.status === 'present' || a.achievementCardSent === true || a.earlyPrepCardSent === true
  ).length;
  const dailyEarlyCount = activeDailyRecords.filter(a => a.earlyPrepCardSent === true).length;
  const dailyExcusedCount = activeDailyRecords.filter(a => a.status === 'absent_excused').length;
  const dailyUnexcusedCount = activeDailyRecords.filter(
    a => a.status === 'absent_unexcused' && !a.isManuallyCleared && !isIsoFriday(a.date)
  ).length;
  const dailyRecordedCount = activeDailyRecords.filter(
    a =>
      a.status === 'present' ||
      a.status === 'late' ||
      a.status === 'absent_excused' ||
      a.status === 'absent_unexcused'
  ).length;
  const dailyCompletionRate =
    dailyRecordedCount > 0
      ? Math.min(100, Math.round((dailyCompletedCount / dailyRecordedCount) * 100))
      : 0;

  let dailyWarningLevel: SaqaaDailyWarningLevel = 'none';
  let dailyWarningBadge: string | null = null;
  if (dailyUnexcusedCount > 2) {
    dailyWarningLevel = 'dismissal';
    dailyWarningBadge = '🚨 مستحقة للاستبعاد';
  } else if (dailyUnexcusedCount === 2) {
    dailyWarningLevel = 'warning';
    dailyWarningBadge = '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)';
  }

  const studentWeekly = (saqaaWeeklySessions || [])
    .filter(
      ws =>
        ws &&
        ws.studentId === studentId &&
        ((ws.attendanceStatus && ws.attendanceStatus !== 'unrecorded') ||
          (ws.surahOrPortion || '').trim().length > 0 ||
          (Number(ws.pagesCount) || 0) > 0)
    )
    .sort((a, b) => (Date.parse(b.date || b.updatedAt || '') || 0) - (Date.parse(a.date || a.updatedAt || '') || 0));

  const weeklyPresentCount = studentWeekly.filter(ws => ws.attendanceStatus === 'present').length;
  const weeklyExcusedCount = studentWeekly.filter(ws => ws.attendanceStatus === 'absent_excused').length;
  const weeklyUnexcusedCount = studentWeekly.filter(ws => ws.attendanceStatus === 'absent_unexcused').length;
  const weeklyRecordedCount = studentWeekly.length;

  const gradedWeekly = studentWeekly.filter(ws => ws.attendanceStatus !== 'absent_unexcused');
  const weeklyAvgGrade =
    gradedWeekly.length > 0
      ? (gradedWeekly.reduce((sum, ws) => sum + (Number(ws.evaluationGrade) || 0), 0) / gradedWeekly.length).toFixed(1)
      : '0';

  const latestStatus = studentWeekly[0]?.attendanceStatus;
  const latestWeeklyStatus =
    latestStatus === 'present'
      ? 'حضرت وسمّعت'
      : latestStatus === 'absent_excused'
        ? 'غائبة بعذر'
        : latestStatus === 'absent_unexcused'
          ? 'غائبة بدون عذر'
          : 'لم يُرصد';

  const weeklyWarningLevel: SaqaaWeeklyWarningLevel =
    weeklyUnexcusedCount >= 1 ? 'weekly_dismissal' : 'none';
  const weeklyWarningBadge =
    weeklyUnexcusedCount >= 1
      ? '🚨 تنبيه استبعاد (غياب جلسة أسبوعية بدون عذر)'
      : null;

  let complianceLevel: SaqaaComplianceLevel = 'ok';
  let complianceBadge = 'منتظمة';
  let warningReasonText = '';

  if (dailyWarningLevel === 'dismissal') {
    complianceLevel = 'dismissal';
    complianceBadge = '🚨 مستحقة للاستبعاد';
    warningReasonText = `تجاوزت الحد المسموح للغياب بدون عذر في البطاقة اليومية (${dailyUnexcusedCount} غياب بدون عذر)`;
  } else if (weeklyWarningLevel === 'weekly_dismissal') {
    complianceLevel = 'weekly_dismissal';
    complianceBadge = '🚨 تنبيه استبعاد (غياب جلسة أسبوعية بدون عذر)';
    warningReasonText =
      weeklyUnexcusedCount === 1
        ? 'غياب جلسة التسميع الأسبوعية بدون عذر'
        : `غياب ${weeklyUnexcusedCount} جلسات أسبوعية بدون عذر`;
  } else if (dailyWarningLevel === 'warning') {
    complianceLevel = 'warning';
    complianceBadge = '⚠️ إنذار قبل الاستبعاد (2 غياب بدون عذر)';
    warningReasonText = 'وصول الغياب بدون عذر في البطاقة اليومية إلى يومين (إنذار قبل الاستبعاد)';
  }

  return {
    dailyCompletedCount,
    dailyEarlyCount,
    dailyExcusedCount,
    dailyUnexcusedCount,
    dailyRecordedCount,
    dailyCompletionRate,
    dailyWarningLevel,
    dailyWarningBadge,

    weeklyPresentCount,
    weeklyExcusedCount,
    weeklyUnexcusedCount,
    weeklyRecordedCount,
    weeklyAvgGrade,
    latestWeeklyStatus,
    weeklyWarningLevel,
    weeklyWarningBadge,

    complianceLevel,
    complianceBadge,
    isFlagged: complianceLevel !== 'ok',
    warningReasonText
  };
};

export const buildSaqaaWarningMessage = (studentName: string, reasonText: string): string => {
  const cleanName = (studentName || '').trim() || 'الطالبة';
  const cleanReason = (reasonText || '').trim();
  if (cleanReason) {
    return `عزيزتي ${cleanName}، نُذكّركِ بتجاوز الحد المسموح للغياب بدون عذر في مسار سقاء الغيم (${cleanReason}). نأمل التواصل مع المشرفة قبل تثبيت الاستبعاد.`;
  }
  return `عزيزتي ${cleanName}، نُذكّركِ بتجاوز الحد المسموح للغياب بدون عذر في مسار سقاء الغيم. نأمل التواصل مع المشرفة قبل تثبيت الاستبعاد.`;
};

export const formatSaqaaWhatsAppDigits = (phone?: string): string | null => {
  if (!phone) return null;
  let digits = phone.replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('05') && digits.length === 10) {
    digits = `966${digits.slice(1)}`;
  } else if (digits.startsWith('5') && digits.length === 9) {
    digits = `966${digits}`;
  }
  return digits.length >= 8 ? digits : null;
};
