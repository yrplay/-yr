import type { AttendanceRecord, DailyRecord, Student, StudentMonthlyPlan } from '../types';

export interface DailyPageProgress {
  newMemorizationPagesDone: number;
  revisionPagesDone: number;
  minorRevisionPagesDone: number;
  tamkeenRevisionPagesDone: number;
  unclassifiedRevisionPagesDone: number;
}

const nonNegativeNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export function resolveSaqaaDailyPageTarget(
  student?: Pick<Student, 'dailyMemorizationTarget'> | null,
  studentPlan?: Pick<StudentMonthlyPlan, 'newMemorization'> | null
): number {
  if (student?.dailyMemorizationTarget === 'full_page') return 1.0;
  if (student?.dailyMemorizationTarget === 'half_page') return 0.5;
  const planStep = studentPlan?.newMemorization?.dailyAmountPages;
  if (typeof planStep === 'number' && Number.isFinite(planStep) && planStep > 0) {
    return Math.round(planStep * 100) / 100;
  }
  return 0.5;
}

export function summarizeSaqaaDailyCardPages(
  attendanceRecords: readonly AttendanceRecord[],
  existingDailyRecords: readonly DailyRecord[],
  dailyTargetPages: number
): number {
  const step =
    typeof dailyTargetPages === 'number' && Number.isFinite(dailyTargetPages) && dailyTargetPages > 0
      ? dailyTargetPages
      : 0.5;
  const recordedDailyDates = new Set(
    existingDailyRecords
      .filter(r => r.status === 'completed' && (r.newMemorizationPages || 0) > 0)
      .map(r => r.date)
  );
  const completedCardDates = new Set<string>();
  attendanceRecords.forEach(att => {
    if (!att || !att.date) return;
    const isCompletedCard =
      Boolean(att.achievementCardSent || att.earlyPrepCardSent) &&
      att.status !== 'absent_excused' &&
      att.status !== 'absent_unexcused';
    if (isCompletedCard && !recordedDailyDates.has(att.date)) {
      completedCardDates.add(att.date);
    }
  });
  return Math.round(completedCardDates.size * step * 100) / 100;
}

export function summarizeDailyPageProgress(records: readonly DailyRecord[]): DailyPageProgress {
  return records.reduce<DailyPageProgress>((totals, record) => {
    if (record.status !== 'completed') return totals;

    const newOutcome = record.newOutcome;
    const minorOutcome = record.minorOutcome;
    const majorOutcome = record.majorOutcome;

    const newPages =
      newOutcome === 'redo' ||
      newOutcome === 'excused' ||
      record.isRedoSession ||
      record.newMemorizationWithConditions === false
        ? 0
        : nonNegativeNumber(record.newMemorizationPages);

    const minorPages =
      minorOutcome === 'redo' || minorOutcome === 'excused'
        ? 0
        : nonNegativeNumber(
            record.minorRevisionPortion?.pagesCount ?? (record as any).minorPages
          );

    const tamkeenPages =
      majorOutcome === 'redo' || majorOutcome === 'excused'
        ? 0
        : nonNegativeNumber(
            record.tamkeenRevisionPortion?.pagesCount ?? (record as any).majorPages
          );

    const recordedRevisionPages =
      (minorOutcome === 'redo' || minorOutcome === 'excused') &&
      (majorOutcome === 'redo' || majorOutcome === 'excused')
        ? 0
        : nonNegativeNumber(record.revisionPages);

    const revisionTotal = Math.max(recordedRevisionPages, minorPages + tamkeenPages);

    return {
      newMemorizationPagesDone: Math.round((totals.newMemorizationPagesDone + newPages) * 100) / 100,
      revisionPagesDone: Math.round((totals.revisionPagesDone + revisionTotal) * 100) / 100,
      minorRevisionPagesDone: Math.round((totals.minorRevisionPagesDone + minorPages) * 100) / 100,
      tamkeenRevisionPagesDone: Math.round((totals.tamkeenRevisionPagesDone + tamkeenPages) * 100) / 100,
      unclassifiedRevisionPagesDone: Math.round(
        (totals.unclassifiedRevisionPagesDone + Math.max(0, revisionTotal - minorPages - tamkeenPages)) * 100
      ) / 100
    };
  }, {
    newMemorizationPagesDone: 0,
    revisionPagesDone: 0,
    minorRevisionPagesDone: 0,
    tamkeenRevisionPagesDone: 0,
    unclassifiedRevisionPagesDone: 0
  });
}
