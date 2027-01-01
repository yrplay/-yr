import React, { createContext, useContext, useState, useEffect, useMemo, useRef, ReactNode } from 'react';
import {
  User, Track, Circle, Student, MonthlyPlan, StudentMonthlyPlan,
  DailyRecord, AttendanceRecord, AtqiniAssignment, StudentAtqiniSubmission,
  Challenge, StudentChallengeSubmission, MonthlyExam, StudentExamResult,
  TrackGradingConfig, InstitutionSettings, AuditLog, StudentSubscription,
  CertificateDefaultsConfig, MishkatBatchRecord, MishkatCycleConfig,
  MishkatBatchStudentSnapshot, MishkatBatchCircleSummary, PaymentStatus,
  UpcomingCohortRecord, UpcomingCohortStudent, SaqaaWeeklySessionRecord,
  TrackSystemRules, isTechnicalDeveloper, isStudentEffectivelyArchived, isSaqaaTrack, isMishkatTrack, isExamHistoricalOrArchived, isAbsenceArchiveReason,
  buildDefaultSaqaaGradingConfig, isLegacyMishkatClonedSaqaaConfig
} from '../types';
import initialData from '../data/initialData';
import {
  subscribeToCloudDatabase,
  pushStateToCloud,
  pushStaffUsersToCloudDirect,
  fetchCloudDatabaseOnce,
  flushPendingCloudQueue,
  getPendingSyncOperationsCount,
  CloudSyncStatus
} from '../services/cloudSync';
import {
  deepCleanForFirestore,
  pruneDeadStaffProfiles,
  sanitizeStaffUserForFirestore,
  deduplicateAtqiniSubmissions,
  deduplicateChallengeSubmissions,
  deduplicateAttendanceRecords,
  deduplicateDailyRecords,
  createOperationId
} from '../services/cloudSyncHelpers';
import {
  summarizeDailyPageProgress,
  resolveSaqaaDailyPageTarget,
  summarizeSaqaaDailyCardPages
} from '../services/recitationProgress';
import { formatHijriDate, getHijriParts, getTodayISO, parseDateInput } from '../utils/hijriDate';
import {
  CANONICAL_HIJRI_MONTHS,
  DEFAULT_MISHKAT_CYCLE_CONFIG,
  deduplicateSubscriptionsByCycle,
  extractHijriDayFromInput,
  formatHijriDateRangeLabel,
  isExplicitCustomCycleSpan,
  normalizeHijriCycleLabel,
  resolveMishkatCycleFee,
  resolveTrackSubscriptionFee,
  toWesternDigits
} from '../services/subscriptionMath';
import {
  CascadeArchiveCircleOptions,
  buildBatchCycleSnapshots,
  computeCircleCascadeTargets,
  doesDateMatchHijriMonth,
  findCycleTargetsForBatchSync,
  isJumadaBatch22Record,
  resolveHijriMonthIndex
} from '../services/circleCascadeArchive';
import {
  resolveUserWelcomeConfig,
  writeLocalWelcomeMessages,
  readLocalWelcomeMessages,
  readLocalDashboardHeroConfigs,
  writeLocalDashboardHeroConfigs,
  LOGIN_WELCOME_DURATION_MS,
  filterAndSortActiveStaffChatMessages,
  readLocalStaffChatMessages,
  writeLocalStaffChatMessages,
  readLocalDeletedStaffChatIds,
  writeLocalDeletedStaffChatIds,
  readLocalPinnedAnnouncement,
  writeLocalPinnedAnnouncement,
  readLocalStaffProfiles,
  writeLocalStaffProfiles,
  mergeStaffProfilesMap,
  extractStaffProfilesFromUsers,
  mergeStaffAttendanceMap,
  readAllStaffAttendanceRecords,
  readRawStaffAttendanceMap,
  writeLocalStaffAttendanceRecords,
  getDefaultTasksForUser,
  getDefaultWorkingHoursForRole,
  getDefaultMonthlySalaryForRole,
  isExactOwnerReefa,
  isExactFounderOmar
} from '../utils/staffHelpers';
import {
  mergeStaffContractTemplatesMap,
  mergeStaffContractsMap,
  readLocalContractTemplates,
  writeLocalContractTemplates,
  readLocalStaffContracts,
  writeLocalStaffContracts
} from '../utils/staffContracts';
import {
  mergeFinanceBudgetConfig,
  readLocalFinanceBudget,
  stripFinanceUndefinedDeep,
  writeLocalFinanceBudget
} from '../utils/financeBudget';
import {
  mergeRafiqatConfig,
  readLocalRafiqatConfig,
  stripRafiqatUndefinedDeep,
  writeLocalRafiqatConfig
} from '../utils/rafiqatAlUns';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { auth, db } from '../firebase';
import { isLocalDemoMode } from '../demoMode';
import {
  uploadImageDataUrl,
  readLocalInstitutionLogo,
  writeLocalInstitutionLogo
} from '../services/storage';

export interface StudentScoreSummary {
  studentId: string;
  attendanceScore: number;
  attendanceMax: number;
  attendanceRate: number;
  presentCount: number;
  lateCount: number;
  absentUnexcusedCount: number;
  absentExcusedCount: number;
  earlyPrepCount: number;
  perfectWeeksCount: number;
  weeklyAbsenceCount: number;
  hasWeeklyStar: boolean;
  weeklyStarsCount: number;
  totalActiveWeeksCount: number;
  hasFullWeeklyStarsHonor: boolean;
  
  memorizationScore: number;
  memorizationMax: number;
  newMemorizationPagesDone: number;
  newMemorizationPagesTarget: number;
  revisionPagesDone: number;
  revisionPagesTarget: number;
  minorRevisionPagesDone: number;
  tamkeenRevisionPagesDone: number;
  unclassifiedRevisionPagesDone: number;
  memorizationMistakesTotal: number;
  hintsTotal: number;
  tajweedErrorsTotal: number;
  
  conditionsFulfilledScore: number;
  conditionsMax: number;
  conditionsDistinctionCount: number;
  preparationAvgOutOf10: number;
  preparationRatePercent: number;
  
  atqiniScore: number;
  atqiniMax: number;
  atqiniCompletedCount: number;
  
  challengesScore: number;
  challengesMax: number;
  peerReviewScore: number;
  
  examScore: number;
  examMax: number;
  examStatus?: 'examined' | 'postponed' | 'exempt' | 'absent_unexcused' | 'unrecorded';
  examRawScore?: number | null;
  examRawMax?: number;
  
  totalEarnedPoints: number;
  totalPossiblePoints: number;
  finalPercentage: number;
  gradeLabel: string;
  gradeLetter: string;
  gradeColor: string;
  rankInCircle: number;
  rankInTrack: number;
  hasUnrecordedLogs: boolean;
  hasFrequentAbsence: boolean;
  isSaqaaScore?: boolean;
  saqaaDailyCardScore?: number;
  saqaaDailyCardMax?: number;
  saqaaEarlyPrepScore?: number;
  saqaaEarlyPrepMax?: number;
  saqaaCumulativeRevScore?: number;
  saqaaCumulativeRevMax?: number;
  saqaaCumulativeDaysDone?: number;
  saqaaCumulativeDaysEligible?: number;
  saqaaWeeklySessionScore?: number;
  saqaaWeeklySessionMax?: number;
  saqaaWeeklySessionsPresent?: number;
  saqaaWeeklySessionsExcused?: number;
  saqaaWeeklySessionsUnexcused?: number;
  saqaaWeeklySessionsTotal?: number;
  saqaaWeeklyAvgGrade?: number;
  saqaaChallengesEarnedRaw?: number;
  saqaaChallengesCount?: number;
}

interface AppContextType {
  currentUser: User | null;
  users: User[];
  tracks: Track[];
  circles: Circle[];
  students: Student[];
  monthlyPlans: MonthlyPlan[];
  studentPlans: StudentMonthlyPlan[];
  dailyRecords: DailyRecord[];
  dailyRecitations?: any[];
  attendanceRecords: AttendanceRecord[];
  atqiniAssignments: AtqiniAssignment[];
  studentAtqiniSubmissions: StudentAtqiniSubmission[];
  challenges: Challenge[];
  studentChallengeSubmissions: StudentChallengeSubmission[];
  monthlyExams: MonthlyExam[];
  studentExamResults: StudentExamResult[];
  gradingConfigs: TrackGradingConfig[];
  studentSubscriptions: StudentSubscription[];
  settings: InstitutionSettings;
  auditLogs: AuditLog[];
  loading: boolean;
  error: string | null;
  
  refreshData: () => Promise<void>;
  switchUser: (userId: string, silentRestore?: boolean) => Promise<boolean>;
  
  selectedTrackId: string | null;
  setSelectedTrackId: (id: string | null) => void;
  selectedCircleId: string;
  setSelectedCircleId: (id: string) => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  createTrack: (track: Partial<Track>) => Promise<Track>;
  updateTrack: (id: string, track: Partial<Track>) => Promise<void>;
  updateTrackSystemRules: (trackId: string, rules: Partial<TrackSystemRules>, silent?: boolean) => Promise<void>;
  archiveTrack: (id: string) => Promise<void>;
  restoreTrack: (id: string) => Promise<void>;
  deleteTrack: (id: string) => Promise<void>;
  createCircle: (circle: Partial<Circle>) => Promise<Circle>;
  updateCircle: (id: string, circle: Partial<Circle>) => Promise<void>;
  archiveCircle: (id: string) => Promise<void>;
  restoreCircle: (id: string) => Promise<void>;
  cascadeArchiveCircle: (id: string, options: CascadeArchiveCircleOptions) => Promise<void>;
  cascadeRestoreCircle: (id: string, options?: { restoreLinked?: boolean }) => Promise<void>;
  deleteCircle: (id: string) => Promise<void>;
  
  createStudent: (student: Partial<Student>) => Promise<Student>;
  updateStudent: (id: string, student: Partial<Student>) => Promise<void>;
  archiveStudent: (id: string, reason?: string) => Promise<void>;
  restoreStudent: (id: string) => Promise<void>;
  deleteStudent: (id: string) => Promise<void>;
  assignPartner: (
    studentId: string,
    partnerId: string | null,
    externalPartner?: { name: string; contact?: string } | null
  ) => Promise<void>;
  
  createMonthlyPlan: (plan: Partial<MonthlyPlan>) => Promise<MonthlyPlan>;
  updateMonthlyPlan: (id: string, plan: Partial<MonthlyPlan>) => Promise<void>;
  duplicateMonthlyPlan: (id: string) => Promise<void>;
  deleteMonthlyPlan: (id: string) => Promise<void>;
  saveStudentPlan: (plan: Partial<StudentMonthlyPlan>) => Promise<void>;
  
  saveDailyRecord: (record: Partial<DailyRecord>) => Promise<void>;
  deleteDailyRecord: (id: string) => Promise<void>;
  saveDailyRecitation?: (record: any) => Promise<void>;
  saveAttendance: (record: Partial<AttendanceRecord>) => Promise<void>;
  deleteAttendanceRecord: (id: string) => Promise<void>;
  clearStudentDayAttendance: (studentId: string, dateIso?: string) => Promise<void>;
  toggleAttendanceWeeklyStar: (studentId: string, dateIso?: string) => Promise<void>;
  saveBulkAttendance: (records: Partial<AttendanceRecord>[]) => Promise<void>;
  
  saveStudentSubscription: (sub: Partial<StudentSubscription>) => Promise<void>;

  createAtqiniAssignment: (assignment: Partial<AtqiniAssignment>) => Promise<AtqiniAssignment>;
  updateAtqiniAssignment: (id: string, assignment: Partial<AtqiniAssignment>) => Promise<void>;
  deleteAtqiniAssignment: (id: string) => Promise<void>;
  saveAtqiniSubmission: (sub: Partial<StudentAtqiniSubmission>) => Promise<void>;
  deleteStudentAtqiniSubmission: (id: string) => Promise<void>;
  
  createChallenge: (challenge: Partial<Challenge>) => Promise<Challenge>;
  updateChallenge: (id: string, challenge: Partial<Challenge>) => Promise<void>;
  archiveChallenge: (id: string) => Promise<void>;
  restoreChallenge: (id: string) => Promise<void>;
  deleteChallenge: (id: string) => Promise<void>;
  saveChallengeSubmission: (sub: Partial<StudentChallengeSubmission>) => Promise<void>;
  toggleChallengeEarlyAchievement: (challengeId: string, studentId: string) => Promise<void>;
  toggleChallengeWeeklyStar: (challengeId: string, studentId: string) => Promise<void>;
  
  createMonthlyExam: (exam: Partial<MonthlyExam>) => Promise<MonthlyExam>;
  updateMonthlyExam: (id: string, exam: Partial<MonthlyExam>) => Promise<void>;
  deleteMonthlyExam: (id: string) => Promise<void>;
  saveExamResult: (result: Partial<StudentExamResult>) => Promise<void>;
  
  updateGradingConfig: (trackId: string, config: Partial<TrackGradingConfig>) => Promise<void>;
  updateSettings: (settings: Partial<InstitutionSettings>, silent?: boolean) => Promise<{ cloudSynced: boolean; queuedOffline: boolean; error?: string }>;
  closeCurrentMishkatCycleAsBatch: (
    batch: MishkatBatchRecord,
    options?: {
      archiveWithdrawnStudents?: boolean;
      archivePlanIds?: string[];
      archiveCircleIds?: string[];
      archiveChallengeIds?: string[];
      archiveAtqiniIds?: string[];
      archiveExamIds?: string[];
      lockCycleLogs?: boolean;
      nextCycleConfig?: MishkatCycleConfig;
    }
  ) => Promise<void>;
  syncArchivedBatchCycleData: (
    batchId: string,
    batchOverride?: MishkatBatchRecord
  ) => Promise<MishkatBatchRecord | null>;
  launchUpcomingCohort: (cohortId: string) => Promise<{
    activatedCount: number;
    newCount: number;
    continuingCount: number;
  }>;
  downloadBackup: () => void;
  restoreBackup: (backupData: any) => Promise<boolean>;
  resetSampleData: () => Promise<void>;

  createUser: (user: Partial<User>) => Promise<User>;
  updateUser: (id: string, user: Partial<User>, silent?: boolean) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  changeUserPasscode: (userId: string, newPasscode: string) => Promise<boolean>;

  recordAuditLog: (
    actionType: 'create' | 'update' | 'grade' | 'archive' | 'delete' | 'login',
    entity: string,
    details: string,
    entityId?: string
  ) => void;
  deleteAuditLog: (logId: string) => Promise<void>;
  clearAuditLogs: () => Promise<void>;
  
  getStudentScoreSummary: (studentId: string) => StudentScoreSummary;
  allStudentScores: Record<string, StudentScoreSummary>;
  
  toast: {
    message: string;
    type: 'success' | 'error' | 'info';
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
  } | null;
  showToast: (
    message: string,
    type?: 'success' | 'error' | 'info',
    durationMs?: number,
    action?: { label: string; onClick: () => void | Promise<void> }
  ) => void;
  dismissToast: () => void;

  lastSynced: Date;
  cloudStatus: CloudSyncStatus;
  cloudDataReady: boolean;
  syncNow: () => Promise<void>;
  switchToLeader: () => Promise<void>;

  quickModalAction: { type: string; timestamp: number } | null;
  triggerQuickModal: (type: string) => void;
  clearQuickModal: () => void;

  theme: 'light' | 'dark';
  isDarkMode: boolean;
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;

  isPrivacyMode: boolean;
  togglePrivacyMode: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);
const STORAGE_KEY = isLocalDemoMode ? 'ghaith_demo_db_v1' : 'ghaith_alghaym_db_v1';
const CURRENT_USER_KEY = isLocalDemoMode ? 'ghaith_demo_current_user_id' : 'ghaith_current_user_id';
const GRADING_CONFIGS_KEY = isLocalDemoMode ? 'ghaith_demo_grading_configs' : 'ghaith_grading_configs';
const ATTENDANCE_LOCAL_KEY = 'ghaith_attendance_local_v1';
const DAILY_RECORDS_LOCAL_KEY = 'ghaith_daily_records_local_v1';
const CHALLENGE_SUBS_LOCAL_KEY = 'ghaith_challenge_subs_local_v1';
const TRACKS_LOCAL_KEY = 'ghaith_tracks_local_v1';
const CIRCLES_LOCAL_KEY = 'ghaith_circles_local_v1';
const STUDENTS_LOCAL_KEY = 'ghaith_students_local_v1';
const SUBSCRIPTIONS_LOCAL_KEY = 'ghaith_subscriptions_local_v1';
const STUDENT_PLANS_LOCAL_KEY = 'ghaith_student_plans_local_v1';
const CERTIFICATE_DEFAULTS_LOCAL_KEY = 'ghaith_certificate_defaults_v1';
const MISHKAT_CYCLE_LOCAL_KEY = 'ghaith_mishkat_cycle_v1';
const MISHKAT_BATCHES_LOCAL_KEY = 'ghaith_mishkat_batches_v1';
const MISHKAT_DELETED_BATCHES_LOCAL_KEY = 'ghaith_mishkat_deleted_batches_v1';
const UPCOMING_COHORTS_LOCAL_KEY = 'ghaith_upcoming_cohorts_v1';
const UPCOMING_DELETED_COHORTS_LOCAL_KEY = 'ghaith_deleted_upcoming_cohorts_v1';
const SAQAA_BATCHES_LOCAL_KEY = 'ghaith_saqaa_batches_v1';
const SAQAA_DELETED_BATCHES_LOCAL_KEY = 'ghaith_saqaa_deleted_batches_v1';
const SAQAA_WEEKLY_SESSIONS_LOCAL_KEY = 'ghaith_saqaa_weekly_sessions_v1';

const readLocalCertificateDefaults = (): CertificateDefaultsConfig | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(CERTIFICATE_DEFAULTS_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalCertificateDefaults = (cfg?: CertificateDefaultsConfig | null) => {
  if (typeof window === 'undefined' || !cfg) return;
  try {
    localStorage.setItem(CERTIFICATE_DEFAULTS_LOCAL_KEY, JSON.stringify(cfg));
  } catch {}
};

const mergeCertificateDefaultsConfig = (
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

const readLocalMishkatCycleConfig = (): MishkatCycleConfig | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(MISHKAT_CYCLE_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalMishkatCycleConfig = (cfg?: MishkatCycleConfig | null) => {
  if (typeof window === 'undefined' || !cfg) return;
  try {
    localStorage.setItem(MISHKAT_CYCLE_LOCAL_KEY, JSON.stringify(cfg));
  } catch {}
};

const mergeMishkatCycleConfig = (
  ...candidates: Array<MishkatCycleConfig | undefined | null>
): MishkatCycleConfig | undefined => {
  let winner: MishkatCycleConfig | undefined;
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

const readLocalMishkatBatches = (): MishkatBatchRecord[] | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(MISHKAT_BATCHES_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalMishkatBatches = (batches?: MishkatBatchRecord[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(batches)) return;
  try {
    localStorage.setItem(MISHKAT_BATCHES_LOCAL_KEY, JSON.stringify(batches));
  } catch {}
};

const readLocalDeletedMishkatBatchKeys = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MISHKAT_DELETED_BATCHES_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const writeLocalDeletedMishkatBatchKeys = (keys?: string[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(keys)) return;
  try {
    localStorage.setItem(MISHKAT_DELETED_BATCHES_LOCAL_KEY, JSON.stringify(Array.from(new Set(keys))));
  } catch {}
};

const mergeDeletedMishkatBatchKeys = (
  ...lists: Array<string[] | undefined | null>
): string[] => {
  const set = new Set<string>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const k of list) {
      if (typeof k === 'string' && k.trim()) set.add(k.trim());
    }
  }
  return Array.from(set);
};

const mergeMishkatBatches = (
  deletedKeys: Set<string>,
  ...lists: Array<MishkatBatchRecord[] | undefined | null>
): MishkatBatchRecord[] | undefined => {
  const byId = new Map<string, MishkatBatchRecord>();
  let sawAny = false;
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    sawAny = true;
    for (const item of list) {
      if (!item || !item.id || deletedKeys.has(item.id)) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const itemTime = Date.parse(item.updatedAt || item.createdAt || '') || 0;
        const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
        if (itemTime >= exTime) {
          byId.set(item.id, { ...existing, ...item });
        }
      }
    }
  }
  if (!sawAny) return undefined;
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
  );
};

const readLocalUpcomingCohorts = (): UpcomingCohortRecord[] | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(UPCOMING_COHORTS_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalUpcomingCohorts = (cohorts?: UpcomingCohortRecord[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(cohorts)) return;
  try {
    localStorage.setItem(UPCOMING_COHORTS_LOCAL_KEY, JSON.stringify(cohorts));
  } catch {}
};

const readLocalDeletedUpcomingCohortIds = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(UPCOMING_DELETED_COHORTS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const writeLocalDeletedUpcomingCohortIds = (ids?: string[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(ids)) return;
  try {
    localStorage.setItem(UPCOMING_DELETED_COHORTS_LOCAL_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {}
};

const mergeDeletedUpcomingCohortIds = (
  ...lists: Array<string[] | undefined | null>
): string[] => {
  const set = new Set<string>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const id of list) {
      if (typeof id === 'string' && id.trim()) set.add(id.trim());
    }
  }
  return Array.from(set);
};

const mergeUpcomingCohorts = (
  deletedIds: Set<string>,
  ...lists: Array<UpcomingCohortRecord[] | undefined | null>
): UpcomingCohortRecord[] | undefined => {
  const byId = new Map<string, UpcomingCohortRecord>();
  let sawAny = false;
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    sawAny = true;
    for (const item of list) {
      if (!item || !item.id || deletedIds.has(item.id)) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const itemTime = Date.parse(item.updatedAt || item.createdAt || '') || 0;
        const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
        if (itemTime >= exTime) {
          byId.set(item.id, { ...existing, ...item });
        }
      }
    }
  }
  if (!sawAny) return undefined;
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
  );
};

const readLocalSaqaaBatches = (): MishkatBatchRecord[] | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(SAQAA_BATCHES_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalSaqaaBatches = (batches?: MishkatBatchRecord[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(batches)) return;
  try {
    localStorage.setItem(SAQAA_BATCHES_LOCAL_KEY, JSON.stringify(batches));
  } catch {}
};

const readLocalDeletedSaqaaBatchKeys = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAQAA_DELETED_BATCHES_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const writeLocalDeletedSaqaaBatchKeys = (keys?: string[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(keys)) return;
  try {
    localStorage.setItem(SAQAA_DELETED_BATCHES_LOCAL_KEY, JSON.stringify(Array.from(new Set(keys))));
  } catch {}
};

const readLocalSaqaaWeeklySessions = (): SaqaaWeeklySessionRecord[] | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(SAQAA_WEEKLY_SESSIONS_LOCAL_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const writeLocalSaqaaWeeklySessions = (sessions?: SaqaaWeeklySessionRecord[] | null) => {
  if (typeof window === 'undefined' || !Array.isArray(sessions)) return;
  try {
    localStorage.setItem(SAQAA_WEEKLY_SESSIONS_LOCAL_KEY, JSON.stringify(sessions));
  } catch {}
};

const mergeSaqaaWeeklySessions = (
  ...lists: Array<SaqaaWeeklySessionRecord[] | undefined | null>
): SaqaaWeeklySessionRecord[] | undefined => {
  const byKey = new Map<string, SaqaaWeeklySessionRecord>();
  let sawAny = false;
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    sawAny = true;
    for (const item of list) {
      if (!item || !item.id) continue;
      const key = `${item.studentId}__${item.weekKey || item.date}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, item);
      } else {
        const itemTime = Date.parse(item.updatedAt || '') || 0;
        const exTime = Date.parse(existing.updatedAt || '') || 0;
        if (itemTime >= exTime) {
          byKey.set(key, { ...existing, ...item });
        }
      }
    }
  }
  if (!sawAny) return undefined;
  return Array.from(byKey.values()).sort(
    (a, b) => (Date.parse(b.updatedAt || b.date || '') || 0) - (Date.parse(a.updatedAt || a.date || '') || 0)
  );
};

const FAKE_DEMO_IDS = new Set(['u-1', 'u-2', 'u-3', 'u-4', 'u-5', 'u-leader']);
const FAKE_DEMO_EMAILS = new Set(['rifa@ghaym.org', 'khadija@ghaym.org', 'maryam@ghaym.org', 'fatima@ghaym.org', 'hind@ghaym.org', 'leader@ghaym.org']);
const FAKE_DEMO_NAMES = new Set(['أ. مريم الدوسري', 'أ. فاطمة الشهري', 'أ. خديجة العتيبي', 'أ. هند القحطاني']);

const isFakeDemoUser = (user: any) => {
  if (!user || typeof user !== 'object') return false;
  const email = (user.email || '').trim().toLowerCase();
  return FAKE_DEMO_IDS.has(user.id) || FAKE_DEMO_EMAILS.has(email) || user.id === 'u-leader';
};

const isFakeDemoAuditLog = (log: any) => {
  if (!log || typeof log !== 'object') return true;
  const id = String(log.id || '');
  if (id.startsWith('log-179233')) return true;
  if (FAKE_DEMO_NAMES.has((log.userName || '').trim())) return true;
  return false;
};

const sanitizeAndSortAuditLogs = (logs: any[]): AuditLog[] => {
  if (!Array.isArray(logs)) return [];
  const map = new Map<string, AuditLog>();
  for (const raw of logs) {
    if (!raw || typeof raw !== 'object' || !raw.id || isFakeDemoAuditLog(raw)) continue;
    const normalized: AuditLog = {
      id: String(raw.id),
      userId: String(raw.userId || 'u-dev'),
      userName: String(raw.userName || 'إدارة المقرأة'),
      userRole: raw.userRole || 'leader',
      action: String(raw.actionType || raw.action || 'update'),
      actionType: String(raw.actionType || raw.action || 'update'),
      entity: String(raw.entity || (raw as any).targetType || 'system'),
      entityId: String(raw.entityId || (raw as any).targetId || ''),
      details: String(raw.details || ''),
      timestamp: String(raw.timestamp || new Date().toISOString())
    };
    map.set(normalized.id, normalized);
  }
  const result = Array.from(map.values());
  result.sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
  return result.slice(0, 60);
};

const ensureDefaultTrackIntegrity = (data: any) => {
  if (!data || typeof data !== 'object') return data;

  const normalizeIconVal = (raw?: string) => {
    if (!raw || raw === '🤎') return '📖';
    const trimmed = String(raw).trim().toLowerCase();
    if (trimmed === 'sprout' || trimmed === 'plant' || trimmed === 'نبتة') {
      return 'sprout';
    }
    if (trimmed === 'leaf' || trimmed === 'ورقة') {
      return 'leaf';
    }
    return raw;
  };

  const deletedTrackIds = new Set(
    Array.isArray(data._deletedEntities?.tracks) ? data._deletedEntities.tracks.map(String) : []
  );
  const deletedStudentIds = new Set(
    Array.isArray(data._deletedEntities?.students) ? data._deletedEntities.students.map(String) : []
  );
  const deletedCircleIds = new Set(
    Array.isArray(data._deletedEntities?.circles) ? data._deletedEntities.circles.map(String) : []
  );

  // 1. Ensure track t-1 exists and clean emojis from track names while respecting deleted tracks
  if (Array.isArray(data.tracks)) {
    let tracksList = data.tracks
      .filter((t: any) => t && t.id && !deletedTrackIds.has(String(t.id)))
      .map((t: any) => {
        const cleanedName = String(t.name || '').replace(/[🪴🤎]/g, '').trim();
        const cleanedIcon = normalizeIconVal(t.icon);
        return { ...t, name: cleanedName || t.name || 'مسار مشكاة الغيم', icon: cleanedIcon };
      });
    try {
      if (typeof window !== 'undefined') {
        const localTracksRaw = localStorage.getItem('ghaith_tracks_local_v1');
        if (localTracksRaw) {
          const localTracks: any[] = JSON.parse(localTracksRaw);
          if (Array.isArray(localTracks) && localTracks.length > 0) {
            const byId = new Map<string, any>();
            tracksList.forEach((tr: any) => tr?.id && byId.set(tr.id, tr));
            localTracks.forEach((loc: any) => {
              if (!loc?.id || deletedTrackIds.has(String(loc.id))) return;
              const ex = byId.get(loc.id);
              const locTime = Date.parse(loc.updatedAt || '') || 0;
              const exTime = ex ? (Date.parse(ex.updatedAt || '') || 0) : -1;
              if (!ex || locTime >= exTime) {
                byId.set(loc.id, { ...ex, ...loc, icon: normalizeIconVal(loc.icon || ex?.icon) });
              }
            });
            tracksList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.tracks = tracksList;
  }

  // 2. Ensure all students have a valid trackId (default to t-1) and merge local saved student edits
  if (Array.isArray(data.students)) {
    let studentsList = data.students
      .filter((s: any) => s && s.id && !deletedStudentIds.has(String(s.id)))
      .map((s: any) => ({
        ...s,
        trackId: s.trackId || 't-1'
      }));
    try {
      if (typeof window !== 'undefined') {
        const localStudentsRaw = localStorage.getItem(STUDENTS_LOCAL_KEY);
        if (localStudentsRaw) {
          const localStudents: any[] = JSON.parse(localStudentsRaw);
          if (Array.isArray(localStudents) && localStudents.length > 0) {
            const byId = new Map<string, any>();
            studentsList.forEach((st: any) => st?.id && byId.set(st.id, st));
            localStudents.forEach((loc: any) => {
              if (!loc?.id || deletedStudentIds.has(String(loc.id))) return;
              const ex = byId.get(loc.id);
              const locTime = Date.parse(loc.updatedAt || '') || 0;
              const exTime = ex ? (Date.parse(ex.updatedAt || '') || 0) : -1;
              if (!ex || locTime >= exTime) {
                const mergedStudent = { ...ex, ...loc, trackId: loc.trackId || ex?.trackId || 't-1' };
                if (locTime >= exTime && loc.status === 'active' && !loc.archived) {
                  delete mergedStudent.archivedAt;
                  delete mergedStudent.archivedReason;
                  if (!loc.batchId) delete mergedStudent.batchId;
                }
                byId.set(loc.id, mergedStudent);
              }
            });
            studentsList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.students = studentsList;
  }

  // 3. Ensure all circles have a valid trackId (default to t-1) and clean emojis from circle names
  if (Array.isArray(data.circles)) {
    let circlesList = data.circles
      .filter((c: any) => c && c.id && !deletedCircleIds.has(String(c.id)))
      .map((c: any) => ({
        ...c,
        name: String(c.name || '').replace(/[🪴🤎]/g, '').trim() || c.name,
        icon: normalizeIconVal(c.icon),
        trackId: c.trackId || 't-1'
      }));
    try {
      if (typeof window !== 'undefined') {
        const localCirclesRaw = localStorage.getItem('ghaith_circles_local_v1');
        if (localCirclesRaw) {
          const localCircles: any[] = JSON.parse(localCirclesRaw);
          if (Array.isArray(localCircles) && localCircles.length > 0) {
            const byId = new Map<string, any>();
            circlesList.forEach((ci: any) => ci?.id && byId.set(ci.id, ci));
            localCircles.forEach((loc: any) => {
              if (!loc?.id || deletedCircleIds.has(String(loc.id))) return;
              const ex = byId.get(loc.id);
              const locTime = Date.parse(loc.updatedAt || '') || 0;
              const exTime = ex ? (Date.parse(ex.updatedAt || '') || 0) : -1;
              if (!ex || locTime >= exTime) {
                const mergedCircle = { ...ex, ...loc, icon: normalizeIconVal(loc.icon || ex?.icon) };
                if (locTime >= exTime && !loc.isArchived) {
                  delete mergedCircle.archivedAt;
                  delete mergedCircle.archivedCycleLabel;
                  delete mergedCircle.archivedCascadeMeta;
                  if (!loc.batchId) delete mergedCircle.batchId;
                }
                byId.set(loc.id, mergedCircle);
              }
            });
            circlesList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.circles = circlesList;
  }

  // 4. Ensure studentSubscriptions have a valid trackId and merge local saved overrides
  if (Array.isArray(data.studentSubscriptions)) {
    const studentTrackMap = new Map<string, string>();
    if (Array.isArray(data.students)) {
      data.students.forEach((s: any) => {
        if (s.id && s.trackId) studentTrackMap.set(s.id, s.trackId);
      });
    }
    let subsList = data.studentSubscriptions.map((sub: any) => ({
      ...sub,
      trackId: (sub.trackId && sub.trackId !== 'general') ? sub.trackId : (studentTrackMap.get(sub.studentId) || 't-1')
    }));
    try {
      if (typeof window !== 'undefined') {
        const localSavedRaw = localStorage.getItem('ghaith_subscriptions_local_v1');
        if (localSavedRaw) {
          const localSaved: any[] = JSON.parse(localSavedRaw);
          if (Array.isArray(localSaved) && localSaved.length > 0) {
            const byId = new Map<string, any>();
            subsList.forEach((s: any) => {
              const k = s.id || `sub_${s.studentId}_${s.cycleMonth}`;
              byId.set(k, s);
            });
            localSaved.forEach((loc: any) => {
              if (!loc || !loc.studentId) return;
              const k = loc.id || `sub_${loc.studentId}_${loc.cycleMonth}`;
              const existing = byId.get(k);
              const locTime = Date.parse(loc.updatedAt || '') || 0;
              const exTime = existing ? (Date.parse(existing.updatedAt || '') || 0) : -1;
              if (!existing || locTime >= exTime) {
                byId.set(k, {
                  ...existing,
                  ...loc,
                  trackId: (loc.trackId && loc.trackId !== 'general') ? loc.trackId : (studentTrackMap.get(loc.studentId) || 't-1')
                });
              }
            });
            subsList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.studentSubscriptions = subsList;
  }

  // 5. Ensure monthlyPlans, challenges, atqiniAssignments, monthlyExams have trackId (and filter locally deleted monthlyPlans)
  if (Array.isArray(data.monthlyPlans)) {
    const deletedPlanIds = new Set<string>(
      Array.isArray(data._deletedEntities?.monthlyPlans) ? data._deletedEntities.monthlyPlans.map(String) : []
    );
    try {
      if (typeof window !== 'undefined') {
        const localDeletedRaw = localStorage.getItem('ghaith_deleted_monthly_plans_v1');
        if (localDeletedRaw) {
          const parsedIds = JSON.parse(localDeletedRaw);
          if (Array.isArray(parsedIds)) {
            parsedIds.forEach((id: any) => deletedPlanIds.add(String(id)));
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    if (deletedPlanIds.size > 0) {
      data._deletedEntities = {
        ...(data._deletedEntities || {}),
        monthlyPlans: Array.from(deletedPlanIds)
      };
    }
    let mpList = data.monthlyPlans
      .filter((p: any) => p && !deletedPlanIds.has(String(p.id)))
      .map((p: any) => ({ ...p, trackId: p.trackId || 't-1' }));
    try {
      if (typeof window !== 'undefined') {
        const localMpRaw = localStorage.getItem('ghaith_monthly_plans_local_v1');
        if (localMpRaw) {
          const localMp: any[] = JSON.parse(localMpRaw);
          if (Array.isArray(localMp) && localMp.length > 0) {
            const byId = new Map<string, any>();
            mpList.forEach((p: any) => {
              if (p && p.id) byId.set(String(p.id), p);
            });
            localMp.forEach((loc: any) => {
              if (!loc || !loc.id || deletedPlanIds.has(String(loc.id))) return;
              const existing = byId.get(String(loc.id));
              if (!existing) {
                byId.set(String(loc.id), { ...loc, trackId: loc.trackId || 't-1' });
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  byId.set(String(loc.id), { ...existing, ...loc, trackId: loc.trackId || existing.trackId || 't-1' });
                }
              }
            });
            mpList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.monthlyPlans = mpList;
  }
  if (Array.isArray(data.challenges)) {
    data.challenges = data.challenges.map((ch: any) => ({ ...ch, trackId: ch.trackId || 't-1' }));
  }
  if (Array.isArray(data.atqiniAssignments)) {
    const deletedAtqIds = new Set<string>(
      Array.isArray(data._deletedEntities?.atqiniAssignments) ? data._deletedEntities.atqiniAssignments.map(String) : []
    );
    let atqList = data.atqiniAssignments
      .filter((a: any) => a && !deletedAtqIds.has(String(a.id)))
      .map((a: any) => ({ ...a, trackId: a.trackId || 't-1' }));
    try {
      if (typeof window !== 'undefined') {
        const localAtqRaw = localStorage.getItem('ghaith_atqini_assignments_local_v1');
        if (localAtqRaw) {
          const localAtq: any[] = JSON.parse(localAtqRaw);
          if (Array.isArray(localAtq) && localAtq.length > 0) {
            const byId = new Map<string, any>();
            atqList.forEach((a: any) => {
              if (a && a.id) byId.set(String(a.id), a);
            });
            localAtq.forEach((loc: any) => {
              if (!loc || !loc.id || deletedAtqIds.has(String(loc.id))) return;
              const existing = byId.get(String(loc.id));
              if (!existing) {
                byId.set(String(loc.id), { ...loc, trackId: loc.trackId || 't-1' });
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  byId.set(String(loc.id), { ...existing, ...loc, trackId: loc.trackId || existing.trackId || 't-1' });
                }
              }
            });
            atqList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.atqiniAssignments = atqList;
  }
  if (Array.isArray(data.monthlyExams)) {
    const deletedExamIds = new Set<string>(
      Array.isArray(data._deletedEntities?.monthlyExams) ? data._deletedEntities.monthlyExams.map(String) : []
    );
    const circlesById = new Map<string, any>();
    if (Array.isArray(data.circles)) {
      data.circles.forEach((c: any) => {
        if (c && c.id) circlesById.set(String(c.id), c);
      });
    }
    const normalizeExamArchiveFields = (e: any) => {
      const base = { ...e, trackId: e.trackId || 't-1' };
      const effectiveArchived = Boolean(base.isArchived || base.archived);
      if (!effectiveArchived) {
        delete base.archivedAt;
        delete base.archivedByCircleId;
        delete base.archivedCycleLabel;
        return base;
      }
      if (base.batchId) {
        return { ...base, isArchived: true, archived: true };
      }
      const examText = `${base.title || ''} ${base.examDateHijri || ''}`;
      const isJumadaAkhirah = /جماد[ىي]\s*[اآأ]?ل?[اآأ]خر[ةه]/.test(examText);
      const linkedCircle = base.archivedByCircleId
        ? circlesById.get(String(base.archivedByCircleId))
        : base.circleId
          ? circlesById.get(String(base.circleId))
          : undefined;
      const isLinkedCircleArchived = Boolean(linkedCircle && (linkedCircle.isArchived || linkedCircle.status === 'archived'));
      const shouldAutoRestore =
        !base.archivedManually &&
        (
          (Boolean(base.archivedByCircleId) && !isLinkedCircleArchived) ||
          (!base.archivedByCircleId && isJumadaAkhirah)
        );
      if (shouldAutoRestore) {
        const restored = { ...base, isArchived: false, archivedManually: false };
        delete restored.archivedAt;
        delete restored.archivedByCircleId;
        delete restored.archivedCycleLabel;
        return restored;
      }
      return base;
    };
    let examsList = data.monthlyExams
      .filter((e: any) => e && !deletedExamIds.has(String(e.id)))
      .map(normalizeExamArchiveFields);
    try {
      if (typeof window !== 'undefined') {
        const localExRaw = localStorage.getItem('ghaith_monthly_exams_local_v1');
        if (localExRaw) {
          const localEx: any[] = JSON.parse(localExRaw);
          if (Array.isArray(localEx) && localEx.length > 0) {
            const byId = new Map<string, any>();
            examsList.forEach((e: any) => {
              if (e && e.id) byId.set(String(e.id), e);
            });
            localEx.forEach((loc: any) => {
              if (!loc || !loc.id || deletedExamIds.has(String(loc.id))) return;
              const existing = byId.get(String(loc.id));
              if (!existing) {
                byId.set(String(loc.id), normalizeExamArchiveFields(loc));
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  byId.set(String(loc.id), normalizeExamArchiveFields({ ...existing, ...loc }));
                }
              }
            });
            examsList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.monthlyExams = examsList;
  }

  // 6. Merge local attendance, daily records, and challenge submissions from localStorage and deduplicate by composite keys
  if (Array.isArray(data.attendanceRecords)) {
    let attList = [...data.attendanceRecords];
    try {
      if (typeof window !== 'undefined') {
        const localAttRaw = localStorage.getItem('ghaith_attendance_local_v1');
        if (localAttRaw) {
          const localAtt: any[] = JSON.parse(localAttRaw);
          if (Array.isArray(localAtt) && localAtt.length > 0) {
            attList = [...attList, ...localAtt];
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.attendanceRecords = deduplicateAttendanceRecords(attList);
  }

  if (Array.isArray(data.dailyRecords)) {
    let drList = [...data.dailyRecords];
    try {
      if (typeof window !== 'undefined') {
        const localDrRaw = localStorage.getItem('ghaith_daily_records_local_v1');
        if (localDrRaw) {
          const localDr: any[] = JSON.parse(localDrRaw);
          if (Array.isArray(localDr) && localDr.length > 0) {
            drList = [...drList, ...localDr];
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.dailyRecords = deduplicateDailyRecords(drList);
  }

  if (Array.isArray(data.studentChallengeSubmissions)) {
    let chSubList = [...data.studentChallengeSubmissions];
    try {
      if (typeof window !== 'undefined') {
        const localChSubRaw = localStorage.getItem('ghaith_challenge_subs_local_v1');
        if (localChSubRaw) {
          const localChSub: any[] = JSON.parse(localChSubRaw);
          if (Array.isArray(localChSub) && localChSub.length > 0) {
            chSubList = [...chSubList, ...localChSub];
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.studentChallengeSubmissions = deduplicateChallengeSubmissions(chSubList);
  }

  if (Array.isArray(data.studentAtqiniSubmissions)) {
    let atqSubList = [...data.studentAtqiniSubmissions];
    const deletedAtqSubIds = new Set<string>(
      Array.isArray(data._deletedEntities?.studentAtqiniSubmissions)
        ? data._deletedEntities.studentAtqiniSubmissions.map(String)
        : []
    );
    try {
      if (typeof window !== 'undefined') {
        const localAtqSubRaw = localStorage.getItem('ghaith_atqini_subs_local_v1');
        if (localAtqSubRaw) {
          const localAtqSub: any[] = JSON.parse(localAtqSubRaw);
          if (Array.isArray(localAtqSub) && localAtqSub.length > 0) {
            atqSubList = [...atqSubList, ...localAtqSub];
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.studentAtqiniSubmissions = deduplicateAtqiniSubmissions(
      atqSubList.filter((s: any) => s && !deletedAtqSubIds.has(String(s.id)))
    );
  }

  if (Array.isArray(data.studentPlans)) {
    let spList = [...data.studentPlans];
    try {
      if (typeof window !== 'undefined') {
        const localSpRaw = localStorage.getItem(STUDENT_PLANS_LOCAL_KEY);
        if (localSpRaw) {
          const localSp: any[] = JSON.parse(localSpRaw);
          if (Array.isArray(localSp) && localSp.length > 0) {
            spList = [...spList, ...localSp];
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    const spMap = new Map<string, any>();
    for (const sp of spList) {
      if (!sp || !sp.studentId) continue;
      const key = `${sp.studentId}_${sp.monthlyPlanId || 'mp-1'}`;
      const existing = spMap.get(key);
      if (!existing) {
        spMap.set(key, sp);
      } else {
        const spTime = Date.parse(sp.updatedAt || sp.createdAt || '') || 0;
        const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
        spMap.set(
          key,
          spTime >= exTime
            ? { ...existing, ...sp, id: sp.id || existing.id }
            : { ...sp, ...existing, id: existing.id || sp.id }
        );
      }
    }
    data.studentPlans = Array.from(spMap.values());
  }

  // 7. Merge local staff users (teachers & supervisors) so newly created staff never disappear on refresh/sync
  if (Array.isArray(data.users)) {
    const deletedUserIds = new Set(
      Array.isArray(data._deletedEntities?.users) ? data._deletedEntities.users.map(String) : []
    );
    let usersList = data.users.filter((u: any) => u && u.id && !deletedUserIds.has(String(u.id)));
    try {
      if (typeof window !== 'undefined') {
        const localUsersRaw = localStorage.getItem('ghaith_staff_users');
        if (localUsersRaw) {
          const localUsers: any[] = JSON.parse(localUsersRaw);
          if (Array.isArray(localUsers) && localUsers.length > 0) {
            const byId = new Map<string, any>();
            usersList.forEach((u: any) => {
              if (u && u.id) byId.set(String(u.id), u);
            });
            localUsers.forEach((loc: any) => {
              if (!loc || !loc.id || deletedUserIds.has(String(loc.id))) return;
              const existing = byId.get(String(loc.id));
              if (!existing) {
                byId.set(String(loc.id), loc);
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  byId.set(String(loc.id), { ...existing, ...loc });
                }
              }
            });
            usersList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.users = usersList;
  }

  // 8. Merge local challenges (including archived status) so challenge archiving persists across reloads
  if (Array.isArray(data.challenges)) {
    const deletedChallengeIds = new Set(
      Array.isArray(data._deletedEntities?.challenges) ? data._deletedEntities.challenges.map(String) : []
    );
    let chList = data.challenges.filter((c: any) => c && c.id && !deletedChallengeIds.has(String(c.id)));
    try {
      if (typeof window !== 'undefined') {
        const localChRaw = localStorage.getItem('ghaith_challenges_local_v1');
        if (localChRaw) {
          const localCh: any[] = JSON.parse(localChRaw);
          if (Array.isArray(localCh) && localCh.length > 0) {
            const byId = new Map<string, any>();
            chList.forEach((c: any) => {
              if (c && c.id) byId.set(String(c.id), c);
            });
            localCh.forEach((loc: any) => {
              if (!loc || !loc.id || deletedChallengeIds.has(String(loc.id))) return;
              const existing = byId.get(String(loc.id));
              if (!existing) {
                byId.set(String(loc.id), loc);
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  byId.set(String(loc.id), { ...existing, ...loc });
                }
              }
            });
            chList = Array.from(byId.values());
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    data.challenges = chList;
  }

  // 9. Automatically treat any student belonging to an archived circle or archived track as archived
  if (Array.isArray(data.students) && Array.isArray(data.circles)) {
    const archivedCircleIds = new Set(
      data.circles.filter((c: any) => c && c.isArchived).map((c: any) => String(c.id))
    );
    const archivedTrackIds = new Set(
      Array.isArray(data.tracks)
        ? data.tracks.filter((t: any) => t && t.isArchived).map((t: any) => String(t.id))
        : []
    );
    if (archivedCircleIds.size > 0 || archivedTrackIds.size > 0) {
      data.students = data.students.map((s: any) => {
        if (!s) return s;
        const inArchivedCircle = s.circleId && archivedCircleIds.has(String(s.circleId));
        const inArchivedTrack = s.trackId && archivedTrackIds.has(String(s.trackId));
        if ((inArchivedCircle || inArchivedTrack) && (s.status !== 'archived' || !s.archived)) {
          return {
            ...s,
            status: 'archived',
            archived: true,
            archivedAt: s.archivedAt || new Date().toISOString(),
            archivedReason: s.archivedReason || 'أرشفة الحلقة التابعة لها'
          };
        }
        return s;
      });
    }
  }

  return data;
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const defaultDeveloper: User = {
    id: 'u-dev',
    name: 'مطور المنصة',
    role: 'developer',
    title: 'المطور التقني',
    phone: '',
    email: 'yr.play.com@gmail.com',
    circleIds: [],
    passcode: (typeof window !== 'undefined' ? (localStorage.getItem('ghaith_dev_passcode') || localStorage.getItem('ghaith_owner_passcode')) : '') || '8899',
    isActive: true,
    createdAt: new Date().toISOString()
  };

  const defaultOwner: User = {
    id: 'u-owner',
    name: 'ريفة المنصوري',
    role: 'owner',
    title: 'مالك المنصة العام',
    phone: '',
    email: 'reef@ghaym.org',
    circleIds: [],
    passcode: '2005',
    isActive: true,
    createdAt: new Date().toISOString()
  };

  const defaultFounderLeader: User = {
    id: 'u-omar',
    name: 'أ. عمر عبدالرحمن',
    role: 'leader',
    title: 'مؤسس غيث الغيم',
    phone: '',
    email: 'omar@ghaym.org',
    circleIds: [],
    passcode: '1446',
    isActive: true,
    createdAt: new Date().toISOString()
  };


  const sanitizeUsersList = (userList: any[], explicitDeletedIds?: string[]): User[] => {
    const deletedIds = new Set<string>(
      Array.isArray(explicitDeletedIds) ? explicitDeletedIds.map(String) : []
    );
    if (typeof window !== 'undefined') {
      try {
        const storedDbRaw = localStorage.getItem(STORAGE_KEY);
        if (storedDbRaw) {
          const parsedDb = JSON.parse(storedDbRaw);
          if (Array.isArray(parsedDb?._deletedEntities?.users)) {
            for (const delId of parsedDb._deletedEntities.users) {
              deletedIds.add(String(delId));
            }
          }
        }
      } catch {}
    }

    const combinedById = new Map<string, any>();
    for (const raw of userList || []) {
      if (!raw || !raw.id || isFakeDemoUser(raw) || deletedIds.has(String(raw.id))) continue;
      combinedById.set(String(raw.id), raw);
    }

    if (typeof window !== 'undefined') {
      try {
        const localSavedRaw = localStorage.getItem('ghaith_staff_users');
        if (localSavedRaw) {
          const localSaved = JSON.parse(localSavedRaw);
          if (Array.isArray(localSaved)) {
            for (const loc of localSaved) {
              if (!loc || !loc.id || isFakeDemoUser(loc) || deletedIds.has(String(loc.id))) continue;
              const existing = combinedById.get(String(loc.id));
              if (!existing) {
                combinedById.set(String(loc.id), loc);
              } else {
                const locTime = Date.parse(loc.updatedAt || loc.createdAt || '') || 0;
                const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
                if (locTime >= exTime) {
                  combinedById.set(String(loc.id), { ...existing, ...loc });
                }
              }
            }
          }
        }
      } catch {}
    }

    let list: User[] = Array.from(combinedById.values());

    // 1. Ensure yr.play.com@gmail.com is strictly role 'developer' (المطور التقني)
    let devFound = false;
    list = list.map((u: any) => {
      const email = (u.email || '').trim().toLowerCase();
      const name = (u.name || '').trim();

      if (
        email === 'yr.play.com@gmail.com' ||
        u.id === 'u-dev' ||
        (u.id === 'u-admin' && (u.role === 'developer' || !u.role))
      ) {
        devFound = true;
        const savedPass = typeof window !== 'undefined' ? localStorage.getItem('ghaith_dev_passcode') : '';
        const effectivePasscode = (u.passcode && String(u.passcode).trim()) || savedPass || '8899';
        return {
          ...u,
          id: 'u-dev',
          email: 'yr.play.com@gmail.com',
          role: 'developer' as const,
          name: (!name || name === 'إدارة المقرأة' || name === 'مالك المنصة' || name === 'أ. عمر عبدالرحمن') ? 'مطور المنصة' : name,
          title: 'المطور التقني',
          passcode: effectivePasscode,
          pin: effectivePasscode,
          status: 'active' as const,
          isActive: true
        };
      }

      // 2. Ensure ريفة المنصوري (reef@ghaym.org, PIN 2005) is role 'owner' (مالك المنصة) & title 'مالك المنصة العام'
      // Strictly never match teachers or supervisors
      if (isExactOwnerReefa(u)) {
        const currentPin = u.passcode ? String(u.passcode).trim() : '';
        const resolvedPin = (!currentPin || currentPin === '7788') ? '2005' : currentPin;
        return {
          ...u,
          name: (!name || name === 'مالك المنصة' || name === 'إدارة المقرأة') ? 'ريفة المنصوري' : name,
          email: (email === 'owner@ghaym.org' || !email) ? 'reef@ghaym.org' : u.email,
          role: 'owner' as const,
          title: 'مالك المنصة العام',
          passcode: resolvedPin,
          pin: resolvedPin,
          status: 'active' as const,
          isActive: true
        };
      }

      // 3. Ensure أ. عمر عبدالرحمن (omar@ghaym.org) is role 'leader' (قائدة المقرأة) & title 'مؤسس غيث الغيم'
      // Strictly never match teachers whose father's name is Omar Abdulrahman (e.g. صفية عمر عبدالرحمن)
      if (isExactFounderOmar(u)) {
        return {
          ...u,
          name: name || 'أ. عمر عبدالرحمن',
          email: u.email || 'omar@ghaym.org',
          role: 'leader' as const,
          title: 'مؤسس غيث الغيم',
          status: 'active' as const,
          isActive: true
        };
      }

      return u;
    });

    if (!devFound) {
      const savedPass = typeof window !== 'undefined' ? localStorage.getItem('ghaith_dev_passcode') : '';
      list.unshift({
        ...defaultDeveloper,
        passcode: savedPass || defaultDeveloper.passcode || '8899'
      });
    }

    // Ensure strictly one developer
    const devs = list.filter(u => u.role === 'developer');
    if (devs.length > 1) {
      list = list.filter((u, idx) => u.role !== 'developer' || idx === list.findIndex(d => d.role === 'developer'));
    }

    // Deduplicate Reefa owner accounts without removing any other newly added staff accounts
    const reefaAccounts = list.filter(u => isExactOwnerReefa(u));
    if (reefaAccounts.length === 0) {
      list.push(defaultOwner);
    } else if (reefaAccounts.length > 1) {
      const preferredOwner =
        reefaAccounts.find(u => (u.email || '').trim().toLowerCase() === 'reef@ghaym.org' && u.id !== 'u-owner') ||
        reefaAccounts[0];
      const mergedWelcomeTitle = reefaAccounts.map(o => o.welcomeTitle?.trim()).find(Boolean) || preferredOwner.welcomeTitle;
      const mergedOwner: User = {
        ...preferredOwner,
        ...(mergedWelcomeTitle ? { welcomeTitle: mergedWelcomeTitle } : {})
      };
      const removeReefaIds = new Set(reefaAccounts.filter(o => o.id !== preferredOwner.id).map(o => o.id));
      list = list
        .filter(u => !removeReefaIds.has(u.id))
        .map(u => (u.id === preferredOwner.id ? mergedOwner : u));
    }

    // Ensure أ. عمر عبدالرحمن (omar@ghaym.org) is present and deduplicated cleanly without touching any teacher
    const omarAccounts = list.filter(u => isExactFounderOmar(u));
    if (omarAccounts.length === 0) {
      list.push(defaultFounderLeader);
    } else if (omarAccounts.length > 1) {
      const primaryOmar = omarAccounts[0];
      const mergedOmarWelcome = omarAccounts.map(o => o.welcomeTitle?.trim()).find(Boolean) || primaryOmar.welcomeTitle;
      const mergedOmarPass = omarAccounts.map(o => o.passcode?.trim()).find(Boolean) || primaryOmar.passcode || '1446';
      const mergedOmar: User = {
        ...primaryOmar,
        passcode: mergedOmarPass,
        pin: mergedOmarPass,
        ...(mergedOmarWelcome ? { welcomeTitle: mergedOmarWelcome } : {})
      };
      const removeIds = new Set(omarAccounts.slice(1).map(o => o.id));
      list = list
        .filter(u => !removeIds.has(u.id))
        .map(u => (u.id === primaryOmar.id ? mergedOmar : u));
    }

    return list.map(u => sanitizeStaffUserForFirestore(u) as User);
  };

  const getCachedDb = () => {
    if (typeof window !== 'undefined') {
      try {
        for (const storage of [localStorage, sessionStorage]) {
          const obsoleteKeys: string[] = [];
          for (let index = 0; index < storage.length; index++) {
            const key = storage.key(index);
            if (key?.startsWith('ghaith_pin_') || key === 'ghaith_authenticated' || key === 'ghaith_gate_authorized') {
              obsoleteKeys.push(key);
            }
          }
          obsoleteKeys.forEach(key => storage.removeItem(key));
        }
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          let parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            parsed = ensureDefaultTrackIntegrity(parsed);
            if (Array.isArray(parsed.users)) {
              parsed.users = sanitizeUsersList(parsed.users);
            } else {
              parsed.users = sanitizeUsersList(initialData.users);
            }
            if (parsed.currentUser && typeof parsed.currentUser === 'object') {
              if (isFakeDemoUser(parsed.currentUser) || parsed.currentUser.email === 'yr.play.com@gmail.com') {
                parsed.currentUser = parsed.users.find((u: User) => u.role === 'developer') || defaultDeveloper;
              }
            }
            if (parsed.settings && typeof parsed.settings === 'object') delete parsed.settings.leaderPasscode;
            if (Array.isArray(parsed.auditLogs)) {
              parsed.auditLogs = sanitizeAndSortAuditLogs(parsed.auditLogs);
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
            return parsed;
          }
        } else {
          // Initialize localStorage once from initialData so localStorage is permanently bound
          const seeded = ensureDefaultTrackIntegrity({
            ...initialData,
            users: sanitizeUsersList(initialData.users),
            auditLogs: sanitizeAndSortAuditLogs(initialData.auditLogs || [])
          });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
          return seeded;
        }
      } catch {}
    }
    return null;
  };

  const initialCached = getCachedDb();

  const getCachedArray = <T,>(key: string, fallback: T[]): T[] =>
    Array.isArray(initialCached?.[key]) ? initialCached[key] as T[] : fallback;

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (isLocalDemoMode) return defaultOwner;
    if (typeof window !== 'undefined') {
      try {
        const savedId = localStorage.getItem(CURRENT_USER_KEY) || sessionStorage.getItem(CURRENT_USER_KEY);
        const userPool = Array.isArray(initialCached?.users) ? initialCached.users : sanitizeUsersList(initialData.users);
        if (savedId && Array.isArray(userPool)) {
          const found = (userPool as unknown as User[]).find(u => u.id === savedId);
          if (found) return found;
        }
      } catch {}
    }
    return (initialCached?.currentUser as User) || defaultOwner;
  });

  const [users, setUsers] = useState<User[]>(() => {
    const rawList = getCachedArray<User>('users', initialData.users as unknown as User[]);
    return sanitizeUsersList(rawList);
  });
  const [tracks, setTracks] = useState<Track[]>(() => {
    return getCachedArray<Track>('tracks', initialData.tracks as unknown as Track[]);
  });
  const [circles, setCircles] = useState<Circle[]>(() => {
    return getCachedArray<Circle>('circles', initialData.circles as unknown as Circle[]);
  });
  const [students, setStudents] = useState<Student[]>(() => {
    return getCachedArray<Student>('students', initialData.students as unknown as Student[]);
  });
  const [monthlyPlans, setMonthlyPlans] = useState<MonthlyPlan[]>(() => {
    return getCachedArray<MonthlyPlan>('monthlyPlans', initialData.monthlyPlans as unknown as MonthlyPlan[]);
  });
  const [studentPlans, setStudentPlans] = useState<StudentMonthlyPlan[]>(() => {
    return getCachedArray<StudentMonthlyPlan>('studentPlans', initialData.studentPlans as unknown as StudentMonthlyPlan[]);
  });
  const [dailyRecords, setDailyRecords] = useState<DailyRecord[]>(() => {
    return getCachedArray<DailyRecord>('dailyRecords', initialData.dailyRecords as unknown as DailyRecord[]);
  });
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() => {
    return getCachedArray<AttendanceRecord>('attendanceRecords', initialData.attendanceRecords as unknown as AttendanceRecord[]);
  });
  const [atqiniAssignments, setAtqiniAssignments] = useState<AtqiniAssignment[]>(() => {
    return getCachedArray<AtqiniAssignment>('atqiniAssignments', initialData.atqiniAssignments as unknown as AtqiniAssignment[]);
  });
  const [studentAtqiniSubmissions, setStudentAtqiniSubmissions] = useState<StudentAtqiniSubmission[]>(() => {
    return getCachedArray<StudentAtqiniSubmission>('studentAtqiniSubmissions', initialData.studentAtqiniSubmissions as unknown as StudentAtqiniSubmission[]);
  });
  const [challenges, setChallenges] = useState<Challenge[]>(() => {
    return getCachedArray<Challenge>('challenges', initialData.challenges as unknown as Challenge[]);
  });
  const [studentChallengeSubmissions, setStudentChallengeSubmissions] = useState<StudentChallengeSubmission[]>(() => {
    return getCachedArray<StudentChallengeSubmission>('studentChallengeSubmissions', initialData.studentChallengeSubmissions as unknown as StudentChallengeSubmission[]);
  });
  const [monthlyExams, setMonthlyExams] = useState<MonthlyExam[]>(() => {
    return getCachedArray<MonthlyExam>('monthlyExams', initialData.monthlyExams as unknown as MonthlyExam[]);
  });
  const [studentExamResults, setStudentExamResults] = useState<StudentExamResult[]>(() => {
    return getCachedArray<StudentExamResult>('studentExamResults', initialData.studentExamResults as unknown as StudentExamResult[]);
  });
  const [studentSubscriptions, setStudentSubscriptions] = useState<StudentSubscription[]>(() => {
    return getCachedArray<StudentSubscription>(
      'studentSubscriptions',
      (initialData.studentSubscriptions || []) as unknown as StudentSubscription[]
    );
  });
  const [gradingConfigs, setGradingConfigs] = useState<TrackGradingConfig[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(GRADING_CONFIGS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return getCachedArray<TrackGradingConfig>('gradingConfigs', initialData.gradingConfigs as unknown as TrackGradingConfig[]);
  });
  const [settings, setSettings] = useState<InstitutionSettings>(() => {
    const baseSettings: InstitutionSettings = {
      name: "غيث الغيم",
      leaderName: "قائدة المقرأة",
      subtitle: "المقرأة القرآنية النموذجية",
      motto: "غيثٌ يهمي على القلوب ليحيي بها معالم الوحي والرسوخ",
      academicYear: "١٤٤٦ - ١٤٤٧ هـ",
      currentHijriMonth: "ربيع الآخر - جمادى الأولى",
      supportEmail: "info@ghaym.org",
      supportPhone: "0500000001",
      securityEnabled: true
    };
    const localCertDefaults = readLocalCertificateDefaults();
    const mergedInitialCertDefaults = mergeCertificateDefaultsConfig(
      initialCached?.settings?.certificateDefaults,
      localCertDefaults
    );
    const mergedInitialMishkatCycle = mergeMishkatCycleConfig(
      initialCached?.settings?.mishkatCycleConfig,
      readLocalMishkatCycleConfig()
    );
    const mergedInitialDeletedBatchKeys = mergeDeletedMishkatBatchKeys(
      initialCached?.settings?.deletedMishkatBatchKeys,
      readLocalDeletedMishkatBatchKeys()
    );
    const mergedInitialMishkatBatches = mergeMishkatBatches(
      new Set(mergedInitialDeletedBatchKeys),
      initialCached?.settings?.mishkatBatches,
      readLocalMishkatBatches()
    );
    const mergedInitialDeletedUpcomingIds = mergeDeletedUpcomingCohortIds(
      initialCached?.settings?.deletedUpcomingCohortIds,
      readLocalDeletedUpcomingCohortIds()
    );
    const mergedInitialUpcomingCohorts = mergeUpcomingCohorts(
      new Set(mergedInitialDeletedUpcomingIds),
      initialCached?.settings?.upcomingCohorts,
      readLocalUpcomingCohorts()
    );
    const mergedInitialDeletedSaqaaBatchKeys = mergeDeletedMishkatBatchKeys(
      initialCached?.settings?.deletedSaqaaBatchKeys,
      readLocalDeletedSaqaaBatchKeys()
    );
    const mergedInitialSaqaaBatches = mergeMishkatBatches(
      new Set(mergedInitialDeletedSaqaaBatchKeys),
      initialCached?.settings?.saqaaBatches,
      readLocalSaqaaBatches()
    );
    const mergedInitialSaqaaWeeklySessions = mergeSaqaaWeeklySessions(
      initialCached?.settings?.saqaaWeeklySessions,
      readLocalSaqaaWeeklySessions()
    );
    const mergedInitialContractTemplates = mergeStaffContractTemplatesMap(
      readLocalContractTemplates(),
      initialCached?.settings?.staffContractTemplates
    );
    const mergedInitialStaffContracts = mergeStaffContractsMap(
      readLocalStaffContracts(),
      initialCached?.settings?.staffContracts
    );
    const mergedInitialFinanceBudget = mergeFinanceBudgetConfig(
      readLocalFinanceBudget(),
      initialCached?.settings?.financeBudget
    );
    const mergedInitialRafiqat = mergeRafiqatConfig(
      readLocalRafiqatConfig(),
      initialCached?.settings?.rafiqatAlUns
    );
    const hydrated: InstitutionSettings = initialCached?.settings
      ? { ...baseSettings, ...initialCached.settings }
      : baseSettings;
    if (mergedInitialCertDefaults) {
      hydrated.certificateDefaults = mergedInitialCertDefaults;
    }
    if (mergedInitialMishkatCycle) {
      hydrated.mishkatCycleConfig = mergedInitialMishkatCycle;
    }
    if (mergedInitialDeletedBatchKeys.length > 0) {
      hydrated.deletedMishkatBatchKeys = mergedInitialDeletedBatchKeys;
    }
    if (mergedInitialMishkatBatches) {
      hydrated.mishkatBatches = mergedInitialMishkatBatches;
    }
    if (mergedInitialDeletedUpcomingIds.length > 0) {
      hydrated.deletedUpcomingCohortIds = mergedInitialDeletedUpcomingIds;
    }
    if (mergedInitialUpcomingCohorts) {
      hydrated.upcomingCohorts = mergedInitialUpcomingCohorts;
    }
    if (mergedInitialDeletedSaqaaBatchKeys.length > 0) {
      hydrated.deletedSaqaaBatchKeys = mergedInitialDeletedSaqaaBatchKeys;
    }
    if (mergedInitialSaqaaBatches) {
      hydrated.saqaaBatches = mergedInitialSaqaaBatches;
    }
    if (mergedInitialSaqaaWeeklySessions) {
      hydrated.saqaaWeeklySessions = mergedInitialSaqaaWeeklySessions;
    }
    if (Object.keys(mergedInitialContractTemplates).length > 0) {
      hydrated.staffContractTemplates = mergedInitialContractTemplates;
    }
    if (Object.keys(mergedInitialStaffContracts).length > 0) {
      hydrated.staffContracts = mergedInitialStaffContracts;
    }
    if (mergedInitialFinanceBudget) {
      hydrated.financeBudget = mergedInitialFinanceBudget;
    }
    if (mergedInitialRafiqat) {
      hydrated.rafiqatAlUns = mergedInitialRafiqat;
    }
    const localLogo = readLocalInstitutionLogo();
    if (localLogo) {
      const cachedLogoTime = Date.parse(String(hydrated.logoUpdatedAt || '')) || 0;
      if (localLogo.updatedAt > cachedLogoTime || (!hydrated.logoUrl && localLogo.logoUrl && localLogo.updatedAt === cachedLogoTime)) {
        hydrated.logoUrl = localLogo.logoUrl;
        if (localLogo.updatedAt > 0) {
          hydrated.logoUpdatedAt = new Date(localLogo.updatedAt).toISOString();
        }
      }
    }
    return hydrated;
  });
  const [selectedTrackId, setSelectedTrackIdState] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('ghaith_selected_track_id') || null;
    }
    return null;
  });
  const setSelectedTrackId = (id: string | null) => {
    setSelectedTrackIdState(id);
    if (typeof window !== 'undefined') {
      if (id) localStorage.setItem('ghaith_selected_track_id', id);
      else localStorage.removeItem('ghaith_selected_track_id');
    }
  };

  const [selectedCircleId, setSelectedCircleIdState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ghaith_selected_circle_id');
      if (saved) return saved;
    }
    const firstCircle = (initialCached?.circles || initialData.circles || []).find((c: any) => !c.isArchived);
    return firstCircle?.id || 'c-1';
  });
  const setSelectedCircleId = (id: string) => {
    setSelectedCircleIdState(id);
    if (typeof window !== 'undefined' && id) {
      localStorage.setItem('ghaith_selected_circle_id', id);
    }
  };

  const [selectedDate, setSelectedDateState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ghaith_selected_date');
      if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) return saved;
    }
    return getTodayISO();
  });
  const setSelectedDate = (date: string) => {
    setSelectedDateState(date);
    if (typeof window !== 'undefined' && date) {
      localStorage.setItem('ghaith_selected_date', date);
    }
  };

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    return sanitizeAndSortAuditLogs(initialCached?.auditLogs || initialData.auditLogs || []);
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
  } | null>(null);
  const [lastSynced, setLastSynced] = useState<Date>(new Date());
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('offline');
  const [cloudDataReady, setCloudDataReady] = useState(isLocalDemoMode);
  const [quickModalAction, setQuickModalAction] = useState<{ type: string; timestamp: number } | null>(null);

  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastLocalMutationTimeRef = useRef<number>(0);
  const hasPendingLocalChangesRef = useRef<boolean>(false);
  const pendingChangedKeysRef = useRef<Set<string>>(new Set());

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const root = document.documentElement;
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      root.style.colorScheme = 'light';
      localStorage.setItem('ghaith_theme', 'light');
    }
    return 'light';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const root = document.documentElement;
      if (theme === 'dark') {
        root.classList.add('dark');
        root.setAttribute('data-theme', 'dark');
        root.style.colorScheme = 'dark';
      } else {
        root.classList.remove('dark');
        root.setAttribute('data-theme', 'light');
        root.style.colorScheme = 'light';
      }
      localStorage.setItem('ghaith_theme', theme);
    }
  }, [theme]);

  const toggleTheme = () => setThemeState(prev => (prev === 'light' ? 'dark' : 'light'));
  const setTheme = (newTheme: 'light' | 'dark') => setThemeState(newTheme);
  const isDarkMode = theme === 'dark';

  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('ghaith_privacy_mode') === 'true';
    }
    return false;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('ghaith_privacy_mode', String(isPrivacyMode));
      if (isPrivacyMode) {
        document.body.classList.add('privacy-mode-active');
      } else {
        document.body.classList.remove('privacy-mode-active');
      }
    }
  }, [isPrivacyMode]);

  const togglePrivacyMode = () => setIsPrivacyMode(prev => !prev);

  const triggerQuickModal = (type: string) => setQuickModalAction({ type, timestamp: Date.now() });
  const clearQuickModal = () => setQuickModalAction(null);

  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const dismissToast = () => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    setToast(null);
  };

  const showToast = (
    message: string,
    type: 'success' | 'error' | 'info' = 'success',
    durationMs?: number,
    action?: { label: string; onClick: () => void | Promise<void> }
  ) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    const effectiveDuration =
      typeof durationMs === 'number' && durationMs > 0
        ? durationMs
        : message.trim().startsWith('مرحباً') || message.trim().startsWith('أهلاً')
        ? LOGIN_WELCOME_DURATION_MS
        : 4000;
    setToast({
      message,
      type,
      ...(action ? { actionLabel: action.label, onAction: action.onClick } : {})
    });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
      toastTimeoutRef.current = null;
    }, effectiveDuration);
  };

  const masterStateRef = useRef<any>({
    currentUser: initialCached?.currentUser || defaultOwner,
    users: getCachedArray('users', initialData.users || []),
    tracks: getCachedArray('tracks', initialData.tracks || []),
    circles: getCachedArray('circles', initialData.circles || []),
    students: getCachedArray('students', initialData.students || []),
    monthlyPlans: getCachedArray('monthlyPlans', initialData.monthlyPlans || []),
    studentPlans: getCachedArray('studentPlans', initialData.studentPlans || []),
    dailyRecords: getCachedArray('dailyRecords', initialData.dailyRecords || []),
    attendanceRecords: getCachedArray('attendanceRecords', initialData.attendanceRecords || []),
    atqiniAssignments: getCachedArray('atqiniAssignments', initialData.atqiniAssignments || []),
    studentAtqiniSubmissions: getCachedArray('studentAtqiniSubmissions', initialData.studentAtqiniSubmissions || []),
    challenges: getCachedArray('challenges', initialData.challenges || []),
    studentChallengeSubmissions: getCachedArray('studentChallengeSubmissions', initialData.studentChallengeSubmissions || []),
    monthlyExams: getCachedArray('monthlyExams', initialData.monthlyExams || []),
    studentExamResults: getCachedArray('studentExamResults', initialData.studentExamResults || []),
    studentSubscriptions: getCachedArray('studentSubscriptions', (initialData.studentSubscriptions || []) as unknown as StudentSubscription[]),
    gradingConfigs: getCachedArray('gradingConfigs', initialData.gradingConfigs || []),
    _deletedEntities: initialCached?._deletedEntities || {},
    settings: initialCached?.settings ? {
      name: "غيث الغيم",
      leaderName: "قائدة المقرأة",
      subtitle: "المقرأة القرآنية النموذجية",
      motto: "غيثٌ يهمي على القلوب ليحيي بها معالم الوحي والرسوخ",
      academicYear: "١٤٤٦ - ١٤٤٧ هـ",
      currentHijriMonth: "ربيع الآخر - جمادى الأولى",
      supportEmail: "info@ghaym.org",
      supportPhone: "0500000001",
      securityEnabled: true,
      ...initialCached.settings
    } : {
      name: "غيث الغيم",
      leaderName: "قائدة المقرأة",
      subtitle: "المقرأة القرآنية النموذجية",
      motto: "غيثٌ يهمي على القلوب ليحيي بها معالم الوحي والرسوخ",
      academicYear: "١٤٤٦ - ١٤٤٧ هـ",
      currentHijriMonth: "ربيع الآخر - جمادى الأولى",
      supportEmail: "info@ghaym.org",
      supportPhone: "0500000001",
      securityEnabled: true,
    },
    auditLogs: sanitizeAndSortAuditLogs(initialCached?.auditLogs || initialData.auditLogs || [])
  });
  const restoredLegacyExamsSyncedRef = useRef(false);
  const migratedJumadaBatch22Ref = useRef(false);

  const appendAuditEntry = (
    actionType: 'create' | 'update' | 'grade' | 'archive' | 'delete' | 'login',
    entity: string,
    details: string,
    entityId?: string,
    actorOverride?: User | null
  ): AuditLog[] => {
    const actor = actorOverride || masterStateRef.current.currentUser || currentUser;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const currentLogs: AuditLog[] = sanitizeAndSortAuditLogs(
      Array.isArray(masterStateRef.current.auditLogs) ? masterStateRef.current.auditLogs : auditLogs
    );

    const latest = currentLogs[0];
    const actorId = actor?.id || 'u-dev';
    const cleanEntityId = entityId || '';

    // Coalesce rapid repeated updates on the exact same entity within 4 seconds by the same user
    if (
      latest &&
      latest.userId === actorId &&
      latest.actionType === actionType &&
      latest.entity === entity &&
      (latest.entityId || '') === cleanEntityId &&
      nowMs - (Date.parse(latest.timestamp) || 0) < 4000
    ) {
      const updatedFirst: AuditLog = {
        ...latest,
        userName: actor?.name || latest.userName,
        userRole: actor?.role || latest.userRole,
        details,
        timestamp: nowIso
      };
      const nextLogs = [updatedFirst, ...currentLogs.slice(1)];
      masterStateRef.current.auditLogs = nextLogs;
      setAuditLogs(nextLogs);
      return nextLogs;
    }

    const newLog: AuditLog = {
      id: `log-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      userId: actorId,
      userName: actor?.name || 'إدارة المقرأة',
      userRole: actor?.role || 'leader',
      action: actionType,
      actionType,
      entity,
      entityId: cleanEntityId,
      details,
      timestamp: nowIso
    };
    const nextLogs = sanitizeAndSortAuditLogs([newLog, ...currentLogs]);
    masterStateRef.current.auditLogs = nextLogs;
    setAuditLogs(nextLogs);
    return nextLogs;
  };

  const recordAuditLog = (
    actionType: 'create' | 'update' | 'grade' | 'archive' | 'delete' | 'login',
    entity: string,
    details: string,
    entityId?: string
  ) => {
    const nextLogs = appendAuditEntry(actionType, entity, details, entityId);
    persistState({ auditLogs: nextLogs });
  };

  const deleteAuditLog = async (logId: string) => {
    if (currentUser?.role !== 'developer' && !isTechnicalDeveloper(currentUser) && currentUser?.role !== 'owner') {
      showToast('حذف سجلات الرقابة متاح حصرياً للمطور التقني أو مالك المنصة ⛔', 'error');
      return;
    }
    const currentLogs: AuditLog[] = Array.isArray(masterStateRef.current.auditLogs)
      ? masterStateRef.current.auditLogs
      : auditLogs;
    const nextLogs = currentLogs.filter(l => l.id !== logId);
    masterStateRef.current.auditLogs = nextLogs;
    setAuditLogs(nextLogs);
    persistState({
      auditLogs: nextLogs,
      _deletedEntities: addDeletedEntity('auditLogs', logId)
    });
    showToast('تم حذف العملية المحددة من السجل 🗑️', 'info');
  };

  const clearAuditLogs = async () => {
    if (currentUser?.role !== 'developer' && !isTechnicalDeveloper(currentUser) && currentUser?.role !== 'owner') {
      showToast('تصفير سجل العمليات متاح حصرياً للمطور التقني أو مالك المنصة ⛔', 'error');
      return;
    }
    const currentLogs: AuditLog[] = Array.isArray(masterStateRef.current.auditLogs)
      ? masterStateRef.current.auditLogs
      : auditLogs;
    const deletedIds = currentLogs.map(l => l.id);
    const resetEntry: AuditLog = {
      id: `log-${Date.now()}-clear`,
      userId: currentUser?.id || 'u-dev',
      userName: currentUser?.name || 'مطور المنصة',
      userRole: currentUser?.role || 'developer',
      action: 'delete',
      actionType: 'delete',
      entity: 'settings',
      entityId: 'audit-logs',
      details: 'تصفير وتنظيف سجل التعديلات والعمليات الإدارية السابق',
      timestamp: new Date().toISOString()
    };
    const nextLogs = [resetEntry];
    masterStateRef.current.auditLogs = nextLogs;
    setAuditLogs(nextLogs);
    persistState({
      auditLogs: nextLogs,
      _deletedEntities: mergeDeletedEntityMaps(
        masterStateRef.current._deletedEntities,
        { auditLogs: deletedIds }
      )
    });
    showToast('تم تنظيف وتصفير سجل العمليات الإدارية بنجاح ✨', 'success');
  };

  const mergeEntities = <T extends Record<string, any>>(
    localList: T[] = [],
    incomingList: T[] = [],
    idKey: string = 'id'
  ): T[] => {
    const map = new Map<string, T>();
    for (const inc of incomingList) {
      if (inc && inc[idKey] !== undefined) map.set(String(inc[idKey]), inc);
    }
    for (const loc of localList) {
      if (!loc || loc[idKey] === undefined) continue;
      const key = String(loc[idKey]);
      const inc = map.get(key);
      if (!inc) {
        map.set(key, loc);
      } else {
        const parseTime = (item: any) => {
          if (!item) return 0;
          const val = item.updatedAt || item.submittedAt || item.recordedAt || item.evaluatedAt || item.createdAt || item.timestamp;
          if (typeof val !== 'string') return 0;
          const t = new Date(val).getTime();
          return Number.isFinite(t) ? t : 0;
        };
        const locTime = parseTime(loc);
        const incTime = parseTime(inc);
        const stripUndef = (obj: any) => {
          const res: any = {};
          if (!obj || typeof obj !== 'object') return res;
          for (const [k, v] of Object.entries(obj)) {
            if (v !== undefined) res[k] = v;
          }
          return res;
        };
        const cleanLoc = stripUndef(loc);
        const cleanInc = stripUndef(inc);
        const base = locTime >= incTime ? { ...cleanInc, ...cleanLoc } : { ...cleanLoc, ...cleanInc };
        const winnerObj = locTime >= incTime ? cleanLoc : cleanInc;
        if (!winnerObj.batchId && 'batchId' in base) {
          delete (base as any).batchId;
        }
        if (base.isArchived === false || base.isLocked === false) {
          delete (base as any).archivedAt;
          delete (base as any).archivedByCircleId;
          delete (base as any).archivedCycleLabel;
          delete (base as any).archivedCascadeMeta;
        }
        if (base.status === 'active' && !base.archived) {
          delete (base as any).archivedAt;
          delete (base as any).archivedReason;
        }
        if (base.absenceWarningHistory === false) {
          delete (base as any).absenceWarningReason;
          delete (base as any).absenceWarningRecordedAt;
        }
        if (locTime >= incTime && Array.isArray((loc as any).tasks)) {
          (base as any).tasks = (loc as any).tasks;
        } else if (incTime > locTime && Array.isArray((inc as any).tasks)) {
          (base as any).tasks = (inc as any).tasks;
        } else if (Array.isArray((inc as any).tasks)) {
          (base as any).tasks = (inc as any).tasks;
        } else if (Array.isArray((loc as any).tasks)) {
          (base as any).tasks = (loc as any).tasks;
        }
        
        // Preserve passcode on entities (users) so cloud updates never clear a set passcode
        const locPass = ((loc as any).passcode && String((loc as any).passcode).trim()) || '';
        const incPass = ((inc as any).passcode && String((inc as any).passcode).trim()) || '';
        const effectivePass = incPass || locPass;
        if (effectivePass) {
          (base as any).passcode = effectivePass;
        }
        map.set(key, base);
      }
    }
    return Array.from(map.values());
  };

  const mergeDeletedEntityMaps = (...maps: Array<Record<string, string[]> | undefined>) => {
    const merged: Record<string, string[]> = {};
    for (const source of maps) {
      if (!source || typeof source !== 'object') continue;
      for (const [collection, ids] of Object.entries(source)) {
        if (!Array.isArray(ids)) continue;
        merged[collection] = [...new Set([...(merged[collection] || []), ...ids.map(String)])];
      }
    }
    return merged;
  };

  const addDeletedEntity = (collection: string, id: string) => mergeDeletedEntityMaps(
    masterStateRef.current._deletedEntities,
    { [collection]: [id] }
  );

  const mergeDailyRecords = (localRecs: DailyRecord[] = [], incomingRecs: DailyRecord[] = []): DailyRecord[] => {
    // Put incomingRecs first and localRecs second so local session changes always win on equal/newer timestamps
    return deduplicateDailyRecords<DailyRecord>([...incomingRecs, ...localRecs]);
  };

  const mergeStudentPlans = (localPlans: StudentMonthlyPlan[] = [], incomingPlans: StudentMonthlyPlan[] = []): StudentMonthlyPlan[] => {
    const map = new Map<string, StudentMonthlyPlan>();
    for (const inc of incomingPlans) {
      if (!inc || !inc.studentId) continue;
      const key = `${inc.studentId}_${inc.monthlyPlanId || 'default'}`;
      map.set(key, inc);
    }
    for (const loc of localPlans) {
      if (!loc || !loc.studentId) continue;
      const key = `${loc.studentId}_${loc.monthlyPlanId || 'default'}`;
      const inc = map.get(key);
      if (!inc) {
        map.set(key, loc);
      } else {
        const locTime = Date.parse(loc.updatedAt || (loc as any).createdAt || '') || 0;
        const incTime = Date.parse(inc.updatedAt || (inc as any).createdAt || '') || 0;
        map.set(
          key,
          locTime >= incTime
            ? { ...inc, ...loc, id: loc.id || inc.id }
            : { ...loc, ...inc, id: inc.id || loc.id }
        );
      }
    }
    return Array.from(map.values());
  };

  const mergeAttendanceRecords = (localAtt: AttendanceRecord[] = [], incomingAtt: AttendanceRecord[] = []): AttendanceRecord[] => {
    // Put incomingAtt first and localAtt second so local session changes always win on equal/newer timestamps
    return deduplicateAttendanceRecords<AttendanceRecord>([...incomingAtt, ...localAtt]);
  };

  const mergeSubscriptions = (localSubs: StudentSubscription[] = [], incomingSubs: StudentSubscription[] = []): StudentSubscription[] => {
    const map = new Map<string, StudentSubscription>();
    for (const inc of incomingSubs) {
      if (!inc || !inc.studentId) continue;
      const key = inc.id || `sub_${inc.studentId}_${inc.cycleMonth}`;
      map.set(key, inc);
    }
    for (const loc of localSubs) {
      if (!loc || !loc.studentId) continue;
      const key = loc.id || `sub_${loc.studentId}_${loc.cycleMonth}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, loc);
      } else {
        const locTime = Date.parse(loc.updatedAt || '') || 0;
        const incTime = Date.parse(existing.updatedAt || '') || 0;
        map.set(key, locTime >= incTime ? { ...existing, ...loc } : { ...loc, ...existing });
      }
    }
    return Array.from(map.values());
  };

  const applyState = (incomingData: any, isFromCloud = false) => {
    if (!incomingData || typeof incomingData !== 'object') return;
    // Always merge additive real-time staff chat messages, pinned announcements,
    // staff workingHours/tasks/salary (staffProfiles / staffOperations), and staffAttendanceRecords
    // by timestamp even if there was a recent local mutation so cross-device updates are never dropped.
    if (isFromCloud && (incomingData.settings || incomingData.staffOperations || Array.isArray(incomingData.users))) {
      const localSettings = masterStateRef.current.settings || {};
      const incomingSettings = incomingData.settings || {};
      const incomingUsersList: User[] = Array.isArray(incomingData.users) ? incomingData.users : [];
      const localUsersList: User[] = Array.isArray(masterStateRef.current.users) ? masterStateRef.current.users : [];

      const userEmbeddedDeletedChatIds: string[] = [];
      const userEmbeddedChatMessages: any[] = [];
      let userEmbeddedPinnedAnnouncement: any = null;

      for (const u of [...localUsersList, ...incomingUsersList]) {
        if (!u || typeof u !== 'object') continue;
        if (Array.isArray(u.deletedStaffChatIds)) {
          userEmbeddedDeletedChatIds.push(...u.deletedStaffChatIds.map(String));
        }
        if (Array.isArray(u.staffChatMessages)) {
          userEmbeddedChatMessages.push(...u.staffChatMessages);
        }
        if (u.pinnedStaffAnnouncement && typeof u.pinnedStaffAnnouncement === 'object') {
          if (
            !userEmbeddedPinnedAnnouncement ||
            (u.pinnedStaffAnnouncement.updatedAt || 0) >= (userEmbeddedPinnedAnnouncement.updatedAt || 0)
          ) {
            userEmbeddedPinnedAnnouncement = u.pinnedStaffAnnouncement;
          }
        }
      }

      const mergedDeletedChatIds = [
        ...new Set([
          ...readLocalDeletedStaffChatIds(),
          ...(Array.isArray(localSettings.deletedStaffChatIds) ? localSettings.deletedStaffChatIds : []),
          ...(Array.isArray(incomingData.deletedStaffChatIds) ? incomingData.deletedStaffChatIds : []),
          ...(Array.isArray(incomingSettings.deletedStaffChatIds) ? incomingSettings.deletedStaffChatIds : []),
          ...userEmbeddedDeletedChatIds
        ].map(String))
      ];
      writeLocalDeletedStaffChatIds(mergedDeletedChatIds);

      const mergedStaffChatMessages = filterAndSortActiveStaffChatMessages(
        [
          ...readLocalStaffChatMessages(),
          ...(Array.isArray(localSettings.staffChatMessages) ? localSettings.staffChatMessages : []),
          ...(Array.isArray(incomingData.staffChatMessages) ? incomingData.staffChatMessages : []),
          ...(Array.isArray(incomingSettings.staffChatMessages) ? incomingSettings.staffChatMessages : []),
          ...userEmbeddedChatMessages
        ],
        mergedDeletedChatIds
      );
      writeLocalStaffChatMessages(mergedStaffChatMessages);

      const localPin = localSettings.pinnedStaffAnnouncement || readLocalPinnedAnnouncement();
      const incomingPin =
        incomingSettings.pinnedStaffAnnouncement ||
        incomingData.pinnedStaffAnnouncement ||
        userEmbeddedPinnedAnnouncement;
      const mergedPinnedAnnouncement =
        localPin && incomingPin
          ? (incomingPin.updatedAt || 0) >= (localPin.updatedAt || 0)
            ? incomingPin
            : localPin
          : incomingPin || localPin;
      if (mergedPinnedAnnouncement) {
        writeLocalPinnedAnnouncement(mergedPinnedAnnouncement);
      }

      const deletedUserIdsArr = [
        ...(Array.isArray(masterStateRef.current._deletedEntities?.users)
          ? masterStateRef.current._deletedEntities.users
          : []),
        ...(Array.isArray(incomingData._deletedEntities?.users)
          ? incomingData._deletedEntities.users
          : [])
      ].map(String);
      const mergedStaffProfiles = pruneDeadStaffProfiles(
        mergeStaffProfilesMap(
          readLocalStaffProfiles(),
          extractStaffProfilesFromUsers(localUsersList),
          localSettings.staffProfiles,
          localSettings.staffOperations,
          extractStaffProfilesFromUsers(incomingUsersList),
          incomingData.staffOperations,
          incomingSettings.staffProfiles,
          incomingSettings.staffOperations
        ),
        incomingUsersList.length > 0 ? incomingUsersList : localUsersList,
        deletedUserIdsArr
      );
      writeLocalStaffProfiles(mergedStaffProfiles);

      const mergedStaffAttendance = mergeStaffAttendanceMap(
        readRawStaffAttendanceMap(localSettings),
        localSettings.staffAttendanceRecords,
        incomingData.staffAttendanceRecords,
        incomingSettings.staffAttendanceRecords
      );
      writeLocalStaffAttendanceRecords(mergedStaffAttendance);

      const mergedCertDefaultsPending = mergeCertificateDefaultsConfig(
        readLocalCertificateDefaults(),
        incomingSettings.certificateDefaults,
        localSettings.certificateDefaults
      );
      if (mergedCertDefaultsPending) {
        writeLocalCertificateDefaults(mergedCertDefaultsPending);
      }

      const mergedMishkatCyclePending = mergeMishkatCycleConfig(
        readLocalMishkatCycleConfig(),
        incomingSettings.mishkatCycleConfig,
        localSettings.mishkatCycleConfig
      );
      if (mergedMishkatCyclePending) {
        writeLocalMishkatCycleConfig(mergedMishkatCyclePending);
      }

      const mergedDeletedBatchKeysPending = mergeDeletedMishkatBatchKeys(
        readLocalDeletedMishkatBatchKeys(),
        incomingSettings.deletedMishkatBatchKeys,
        localSettings.deletedMishkatBatchKeys
      );
      if (mergedDeletedBatchKeysPending.length > 0) {
        writeLocalDeletedMishkatBatchKeys(mergedDeletedBatchKeysPending);
      }

      const mergedMishkatBatchesPending = mergeMishkatBatches(
        new Set(mergedDeletedBatchKeysPending),
        readLocalMishkatBatches(),
        incomingSettings.mishkatBatches,
        localSettings.mishkatBatches
      );
      if (mergedMishkatBatchesPending) {
        writeLocalMishkatBatches(mergedMishkatBatchesPending);
      }

      const mergedDeletedUpcomingIdsPending = mergeDeletedUpcomingCohortIds(
        readLocalDeletedUpcomingCohortIds(),
        incomingSettings.deletedUpcomingCohortIds,
        localSettings.deletedUpcomingCohortIds
      );
      if (mergedDeletedUpcomingIdsPending.length > 0) {
        writeLocalDeletedUpcomingCohortIds(mergedDeletedUpcomingIdsPending);
      }

      const mergedUpcomingCohortsPending = mergeUpcomingCohorts(
        new Set(mergedDeletedUpcomingIdsPending),
        readLocalUpcomingCohorts(),
        incomingSettings.upcomingCohorts,
        localSettings.upcomingCohorts
      );
      if (mergedUpcomingCohortsPending) {
        writeLocalUpcomingCohorts(mergedUpcomingCohortsPending);
      }

      const mergedDeletedSaqaaBatchKeysPending = mergeDeletedMishkatBatchKeys(
        readLocalDeletedSaqaaBatchKeys(),
        incomingSettings.deletedSaqaaBatchKeys,
        localSettings.deletedSaqaaBatchKeys
      );
      if (mergedDeletedSaqaaBatchKeysPending.length > 0) {
        writeLocalDeletedSaqaaBatchKeys(mergedDeletedSaqaaBatchKeysPending);
      }

      const mergedSaqaaBatchesPending = mergeMishkatBatches(
        new Set(mergedDeletedSaqaaBatchKeysPending),
        readLocalSaqaaBatches(),
        incomingSettings.saqaaBatches,
        localSettings.saqaaBatches
      );
      if (mergedSaqaaBatchesPending) {
        writeLocalSaqaaBatches(mergedSaqaaBatchesPending);
      }

      const mergedSaqaaWeeklySessionsPending = mergeSaqaaWeeklySessions(
        readLocalSaqaaWeeklySessions(),
        incomingSettings.saqaaWeeklySessions,
        localSettings.saqaaWeeklySessions
      );
      if (mergedSaqaaWeeklySessionsPending) {
        writeLocalSaqaaWeeklySessions(mergedSaqaaWeeklySessionsPending);
      }
      const mergedContractTemplatesPending = mergeStaffContractTemplatesMap(
        readLocalContractTemplates(),
        incomingSettings.staffContractTemplates,
        localSettings.staffContractTemplates
      );
      if (Object.keys(mergedContractTemplatesPending).length > 0) {
        writeLocalContractTemplates(mergedContractTemplatesPending);
      }
      const mergedStaffContractsPending = mergeStaffContractsMap(
        readLocalStaffContracts(),
        incomingSettings.staffContracts,
        localSettings.staffContracts
      );
      if (Object.keys(mergedStaffContractsPending).length > 0) {
        writeLocalStaffContracts(mergedStaffContractsPending);
      }
      const mergedFinanceBudgetPending = mergeFinanceBudgetConfig(
        readLocalFinanceBudget(),
        incomingSettings.financeBudget,
        localSettings.financeBudget
      );
      if (mergedFinanceBudgetPending) {
        writeLocalFinanceBudget(mergedFinanceBudgetPending);
      }
      const mergedRafiqatPending = mergeRafiqatConfig(
        readLocalRafiqatConfig(),
        incomingSettings.rafiqatAlUns,
        localSettings.rafiqatAlUns
      );
      if (mergedRafiqatPending) {
        writeLocalRafiqatConfig(mergedRafiqatPending);
      }

      if (hasPendingLocalChangesRef.current || Date.now() - lastLocalMutationTimeRef.current < 1500) {
        const nextSettings = {
          ...localSettings,
          staffChatMessages: mergedStaffChatMessages,
          deletedStaffChatIds: mergedDeletedChatIds,
          ...(mergedPinnedAnnouncement ? { pinnedStaffAnnouncement: mergedPinnedAnnouncement } : {}),
          ...(mergedCertDefaultsPending ? { certificateDefaults: mergedCertDefaultsPending } : {}),
          ...(mergedMishkatCyclePending ? { mishkatCycleConfig: mergedMishkatCyclePending } : {}),
          ...(mergedDeletedBatchKeysPending.length > 0 ? { deletedMishkatBatchKeys: mergedDeletedBatchKeysPending } : {}),
          ...(mergedMishkatBatchesPending ? { mishkatBatches: mergedMishkatBatchesPending } : {}),
          ...(mergedDeletedUpcomingIdsPending.length > 0 ? { deletedUpcomingCohortIds: mergedDeletedUpcomingIdsPending } : {}),
          ...(mergedUpcomingCohortsPending ? { upcomingCohorts: mergedUpcomingCohortsPending } : {}),
          ...(mergedDeletedSaqaaBatchKeysPending.length > 0 ? { deletedSaqaaBatchKeys: mergedDeletedSaqaaBatchKeysPending } : {}),
          ...(mergedSaqaaBatchesPending ? { saqaaBatches: mergedSaqaaBatchesPending } : {}),
          ...(mergedSaqaaWeeklySessionsPending ? { saqaaWeeklySessions: mergedSaqaaWeeklySessionsPending } : {}),
          ...(Object.keys(mergedContractTemplatesPending).length > 0 ? { staffContractTemplates: mergedContractTemplatesPending } : {}),
          ...(Object.keys(mergedStaffContractsPending).length > 0 ? { staffContracts: mergedStaffContractsPending } : {}),
          ...(mergedFinanceBudgetPending ? { financeBudget: mergedFinanceBudgetPending } : {}),
          ...(mergedRafiqatPending ? { rafiqatAlUns: mergedRafiqatPending } : {}),
          staffProfiles: mergedStaffProfiles,
          staffAttendanceRecords: mergedStaffAttendance
        };
        delete (nextSettings as any).staffOperations;
        masterStateRef.current.settings = nextSettings;
        delete masterStateRef.current.staffOperations;
        setSettings(nextSettings);

        const deletedUserIds = new Set(
          [
            ...(Array.isArray(masterStateRef.current._deletedEntities?.users)
              ? masterStateRef.current._deletedEntities.users
              : []),
            ...(Array.isArray(incomingData._deletedEntities?.users)
              ? incomingData._deletedEntities.users
              : [])
          ].map(String)
        );
        const combinedUsersPool = mergeEntities(
          (masterStateRef.current.users || []).filter((u: any) => u && !deletedUserIds.has(String(u.id))),
          incomingUsersList.filter((u: any) => u && !deletedUserIds.has(String(u.id)))
        );

        if (Array.isArray(combinedUsersPool) && combinedUsersPool.length > 0) {
          const syncedUsers = sanitizeUsersList(combinedUsersPool, Array.from(deletedUserIds)).map((u: User) => {
            const p = mergedStaffProfiles[u.id];
            if (!p) return u;
            const pTime = Date.parse(p.updatedAt || '') || 0;
            const uTime = Date.parse(u.updatedAt || '') || 0;
            if (pTime >= uTime) {
              return sanitizeStaffUserForFirestore({
                ...u,
                ...(p.workingHours !== undefined ? { workingHours: p.workingHours } : {}),
                ...(p.monthlySalary !== undefined ? { monthlySalary: p.monthlySalary } : {}),
                ...(Array.isArray(p.tasks) ? { tasks: p.tasks } : {}),
                ...(p.leaderPrivateNotes !== undefined ? { leaderPrivateNotes: p.leaderPrivateNotes } : {}),
                updatedAt: p.updatedAt || u.updatedAt
              }) as User;
            }
            return u;
          });
          masterStateRef.current.users = syncedUsers;
          setUsers(syncedUsers);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('ghaith_staff_users', JSON.stringify(syncedUsers));
            } catch {}
          }
          setCurrentUser(prev => {
            if (!prev) return prev;
            return syncedUsers.find((u: User) => u.id === prev.id) || prev;
          });
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('ghaith-cloud-state-applied'));
        }
        return;
      }
    }

    // Never allow an asynchronous cloud echo to overwrite very recent local user actions
    if (isFromCloud && (hasPendingLocalChangesRef.current || Date.now() - lastLocalMutationTimeRef.current < 1500)) {
      return;
    }

    const sanitizedIncoming = ensureDefaultTrackIntegrity(incomingData);

    const deletedEntities = mergeDeletedEntityMaps(
      masterStateRef.current._deletedEntities,
      sanitizedIncoming._deletedEntities
    );
    const data = { ...sanitizedIncoming, _deletedEntities: deletedEntities };
    if (Array.isArray(data.users)) {
      data.users = data.users.filter((u: any) => !isFakeDemoUser(u));
      if (data.users.length === 0) data.users = [defaultDeveloper];
    }
    if (Array.isArray(masterStateRef.current.users)) {
      masterStateRef.current.users = masterStateRef.current.users.filter((u: any) => !isFakeDemoUser(u));
      if (masterStateRef.current.users.length === 0) masterStateRef.current.users = [defaultDeveloper];
    }
    if (data.currentUser) {
      data.currentUser = isFakeDemoUser(data.currentUser) ? defaultDeveloper : data.currentUser;
    }
    if (masterStateRef.current.currentUser) {
      masterStateRef.current.currentUser = isFakeDemoUser(masterStateRef.current.currentUser)
        ? defaultDeveloper
        : masterStateRef.current.currentUser;
    }
    if (data.settings && typeof data.settings === 'object') delete data.settings.leaderPasscode;
    if (masterStateRef.current.settings && typeof masterStateRef.current.settings === 'object') {
      delete masterStateRef.current.settings.leaderPasscode;
    }
    for (const [collection, deletedIds] of Object.entries(deletedEntities)) {
      const deleted = new Set(deletedIds.map(String));
      if (Array.isArray(masterStateRef.current[collection])) {
        masterStateRef.current[collection] = masterStateRef.current[collection].filter(
          (item: any) => !deleted.has(String(collection === 'gradingConfigs' ? item.trackId : item.id))
        );
      }
      if (Array.isArray(data[collection])) {
        data[collection] = data[collection].filter(
          (item: any) => !deleted.has(String(collection === 'gradingConfigs' ? item.trackId : item.id))
        );
      }
    }
    
    const {
      users: incomingUsers,
      auditLogs: incomingAuditLogs,
      dailyRecords: incomingDaily,
      studentPlans: incomingPlans,
      attendanceRecords: incomingAtt,
      studentSubscriptions: incomingSubs,
      tracks: incomingTracks,
      circles: incomingCircles,
      students: incomingStudents,
      monthlyPlans: incomingMonthlyPlans,
      atqiniAssignments: incomingAtqini,
      challenges: incomingChallenges,
      monthlyExams: incomingExams,
      studentAtqiniSubmissions: incomingAtqSubmissions,
      studentChallengeSubmissions: incomingChSubmissions,
      studentExamResults: incomingExamResults,
      gradingConfigs: incomingGrading,
      ...restData
    } = data;

    masterStateRef.current = {
      ...masterStateRef.current,
      ...restData,
      _deletedEntities: deletedEntities
    };

    const activeUserId = typeof window !== 'undefined'
      ? (localStorage.getItem(CURRENT_USER_KEY) || sessionStorage.getItem(CURRENT_USER_KEY))
      : null;

    const mergedStaffProfilesForUsers = mergeStaffProfilesMap(
      readLocalStaffProfiles(),
      extractStaffProfilesFromUsers(masterStateRef.current.users),
      masterStateRef.current.settings?.staffProfiles,
      masterStateRef.current.settings?.staffOperations,
      extractStaffProfilesFromUsers(incomingUsers),
      data.staffOperations,
      data.settings?.staffProfiles,
      data.settings?.staffOperations
    );

    const rawUserList: User[] = Array.isArray(incomingUsers) && incomingUsers.length > 0
      ? mergeEntities(masterStateRef.current.users, incomingUsers)
      : masterStateRef.current.users;
    const userList: User[] = sanitizeUsersList(rawUserList, deletedEntities.users).map((u: User) => {
      const profileCfg = mergedStaffProfilesForUsers[u.id];
      if (!profileCfg) return u;
      const pTime = Date.parse(profileCfg.updatedAt || '') || 0;
      const uTime = Date.parse(u.updatedAt || '') || 0;
      if (pTime >= uTime) {
        return sanitizeStaffUserForFirestore({
          ...u,
          ...(profileCfg.workingHours !== undefined ? { workingHours: profileCfg.workingHours } : {}),
          ...(profileCfg.monthlySalary !== undefined ? { monthlySalary: profileCfg.monthlySalary } : {}),
          ...(Array.isArray(profileCfg.tasks) ? { tasks: profileCfg.tasks } : {}),
          ...(profileCfg.leaderPrivateNotes !== undefined ? { leaderPrivateNotes: profileCfg.leaderPrivateNotes } : {}),
          updatedAt: profileCfg.updatedAt || u.updatedAt
        }) as User;
      }
      return u;
    });
    
    if (activeUserId) {
      const found = userList.find(u => u.id === activeUserId);
      if (found) setCurrentUser(found);
      else if (data.currentUser) setCurrentUser(userList.find(u => u.role === 'developer') || defaultDeveloper);
      else setCurrentUser(prev => prev || userList.find(u => u.role === 'developer') || defaultDeveloper);
    } else if (data.currentUser) {
      const found = userList.find(u => u.id === data.currentUser.id || (data.currentUser.email === 'yr.play.com@gmail.com' && u.role === 'developer'));
      setCurrentUser(found || userList.find(u => u.role === 'developer') || defaultDeveloper);
    } else {
      setCurrentUser(prev => prev || userList.find(u => u.role === 'developer') || defaultDeveloper);
    }

    if (Array.isArray(userList) && userList.length > 0) {
      masterStateRef.current.users = userList;
      setUsers(userList);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('ghaith_staff_users', JSON.stringify(userList));
        } catch {}
      }
    }

    if (Array.isArray(incomingTracks)) {
      const mergedTracks = mergeEntities(masterStateRef.current.tracks, incomingTracks);
      masterStateRef.current.tracks = mergedTracks;
      setTracks(mergedTracks);
    }

    if (Array.isArray(incomingCircles)) {
      const normalizedCircles = incomingCircles.map((c: any) => {
        const t =
          userList.find(u => u.id === c.teacherId) ||
          userList.find(u => u.role === 'teacher' && Array.isArray(u.circleIds) && u.circleIds.includes(c.id)) ||
          (c.teacherName && c.teacherName !== 'غير محدد'
            ? userList.find(u => u.role === 'teacher' && u.name.trim() === String(c.teacherName).trim())
            : undefined);
        const s =
          userList.find(u => u.id === c.supervisorId) ||
          userList.find(u => u.role === 'supervisor' && Array.isArray(u.circleIds) && u.circleIds.includes(c.id));
        return {
          ...c,
          teacherId: t ? t.id : c.teacherId,
          supervisorId: s ? s.id : c.supervisorId,
          teacherName: t ? t.name : (c.teacherName || 'غير محدد'),
          supervisorName: s ? s.name : (c.supervisorName || 'غير محدد')
        };
      });
      const mergedCircles = mergeEntities(masterStateRef.current.circles, normalizedCircles);
      masterStateRef.current.circles = mergedCircles;
      setCircles(mergedCircles);
    }

    if (Array.isArray(incomingStudents)) {
      const mergedStudents = mergeEntities(masterStateRef.current.students, incomingStudents);
      masterStateRef.current.students = mergedStudents;
      setStudents(mergedStudents);
    }

    if (Array.isArray(incomingMonthlyPlans)) {
      const mergedPlans = mergeEntities(masterStateRef.current.monthlyPlans, incomingMonthlyPlans);
      masterStateRef.current.monthlyPlans = mergedPlans;
      setMonthlyPlans(mergedPlans);
    }

    if (Array.isArray(incomingPlans)) {
      const mergedPlans = mergeStudentPlans(masterStateRef.current.studentPlans, incomingPlans);
      masterStateRef.current.studentPlans = mergedPlans;
      setStudentPlans(mergedPlans);
    }

    if (Array.isArray(incomingDaily)) {
      const mergedDaily = mergeDailyRecords(masterStateRef.current.dailyRecords, incomingDaily);
      masterStateRef.current.dailyRecords = mergedDaily;
      setDailyRecords(mergedDaily);
    }

    if (Array.isArray(incomingAtt)) {
      const mergedAtt = mergeAttendanceRecords(masterStateRef.current.attendanceRecords, incomingAtt);
      masterStateRef.current.attendanceRecords = mergedAtt;
      setAttendanceRecords(mergedAtt);
    }

    if (Array.isArray(incomingSubs)) {
      const merged = mergeSubscriptions(masterStateRef.current.studentSubscriptions, incomingSubs);
      masterStateRef.current.studentSubscriptions = merged;
      setStudentSubscriptions(merged);
    }

    if (Array.isArray(incomingAtqini)) {
      const mergedAtq = mergeEntities(masterStateRef.current.atqiniAssignments, incomingAtqini);
      masterStateRef.current.atqiniAssignments = mergedAtq;
      setAtqiniAssignments(mergedAtq);
    }

    if (Array.isArray(incomingAtqSubmissions)) {
      const cleanIncoming = deduplicateAtqiniSubmissions<StudentAtqiniSubmission>(incomingAtqSubmissions);
      const currentAtqSubs = deduplicateAtqiniSubmissions<StudentAtqiniSubmission>(masterStateRef.current.studentAtqiniSubmissions || []);
      // Put cleanIncoming first and currentAtqSubs second so local state always wins on equal/newer timestamps
      const mergedAtqSubs = deduplicateAtqiniSubmissions<StudentAtqiniSubmission>([...cleanIncoming, ...currentAtqSubs]);
      masterStateRef.current.studentAtqiniSubmissions = mergedAtqSubs;
      setStudentAtqiniSubmissions(mergedAtqSubs);
    }

    if (Array.isArray(incomingChallenges)) {
      const mergedChallenges = mergeEntities(masterStateRef.current.challenges, incomingChallenges);
      masterStateRef.current.challenges = mergedChallenges;
      setChallenges(mergedChallenges);
    }

    if (Array.isArray(incomingChSubmissions)) {
      const cleanIncoming = deduplicateChallengeSubmissions<StudentChallengeSubmission>(incomingChSubmissions);
      const currentChSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>(masterStateRef.current.studentChallengeSubmissions || []);
      // Put cleanIncoming first and currentChSubs second so local state always wins on equal/newer timestamps
      const mergedChSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>([...cleanIncoming, ...currentChSubs]);
      masterStateRef.current.studentChallengeSubmissions = mergedChSubs;
      setStudentChallengeSubmissions(mergedChSubs);
    }

    if (Array.isArray(incomingExams)) {
      const mergedExams = mergeEntities(masterStateRef.current.monthlyExams, incomingExams);
      masterStateRef.current.monthlyExams = mergedExams;
      setMonthlyExams(mergedExams);
    }

    if (Array.isArray(incomingExamResults)) {
      const mergedExamResults = mergeEntities(masterStateRef.current.studentExamResults, incomingExamResults);
      masterStateRef.current.studentExamResults = mergedExamResults;
      setStudentExamResults(mergedExamResults);
    }

    if (Array.isArray(incomingGrading)) {
      const mergedGradingRaw = mergeEntities(masterStateRef.current.gradingConfigs, incomingGrading, 'trackId');
      const activeTracksList: Track[] = masterStateRef.current.tracks || tracks || [];
      const mergedGrading = [...mergedGradingRaw];
      activeTracksList.forEach(tr => {
        if (!isSaqaaTrack(tr)) return;
        const idx = mergedGrading.findIndex(g => g.trackId === tr.id);
        const existing = idx >= 0 ? mergedGrading[idx] : undefined;
        if (!existing || isLegacyMishkatClonedSaqaaConfig(existing)) {
          const upgraded = buildDefaultSaqaaGradingConfig(tr.id, existing || mergedGrading[0]);
          if (idx >= 0) mergedGrading[idx] = upgraded;
          else mergedGrading.push(upgraded);
        }
      });
      masterStateRef.current.gradingConfigs = mergedGrading;
      setGradingConfigs(mergedGrading);
    }

    if (data.settings) {
      const localSettings = masterStateRef.current.settings || {};
      const incomingSettings = data.settings || {};

      const mergedStaffWelcomeConfigs: Record<string, any> = {
        ...(localSettings.staffWelcomeConfigs || {})
      };
      for (const [k, incCfg] of Object.entries(incomingSettings.staffWelcomeConfigs || {})) {
        if (!incCfg || typeof incCfg !== 'object') continue;
        const exCfg = mergedStaffWelcomeConfigs[k];
        const incTime = Date.parse((incCfg as any).updatedAt || '') || 0;
        const exTime = exCfg ? (Date.parse(exCfg.updatedAt || '') || 0) : -1;
        if (!exCfg || incTime >= exTime) {
          mergedStaffWelcomeConfigs[k] = { ...(exCfg || {}), ...(incCfg as any) };
        }
      }

      const mergedWelcomeMessages: Record<string, string> = {
        ...readLocalWelcomeMessages(),
        ...(localSettings.welcomeMessages || {}),
        ...(incomingSettings.welcomeMessages || {})
      };
      for (const [k, cfg] of Object.entries(mergedStaffWelcomeConfigs)) {
        if (cfg && typeof cfg.welcomeTitle === 'string' && cfg.welcomeTitle.trim()) {
          mergedWelcomeMessages[k] = cfg.welcomeTitle.trim();
        }
      }
      writeLocalWelcomeMessages(mergedWelcomeMessages);

      const mergedDashboardHeroConfigs: Record<string, any> = {
        ...readLocalDashboardHeroConfigs(),
        ...(localSettings.dashboardHeroConfigs || {})
      };
      for (const [k, incCfg] of Object.entries(incomingSettings.dashboardHeroConfigs || {})) {
        if (!incCfg || typeof incCfg !== 'object') continue;
        const exCfg = mergedDashboardHeroConfigs[k];
        const incTime = Date.parse((incCfg as any).updatedAt || '') || 0;
        const exTime = exCfg ? (Date.parse(exCfg.updatedAt || '') || 0) : -1;
        if (!exCfg || incTime >= exTime) {
          mergedDashboardHeroConfigs[k] = { ...(exCfg || {}), ...(incCfg as any) };
        }
      }
      writeLocalDashboardHeroConfigs(mergedDashboardHeroConfigs);

      const userEmbeddedDeletedChatIds: string[] = [];
      const userEmbeddedChatMessages: any[] = [];
      let userEmbeddedPinnedAnnouncement: any = null;
      for (const u of userList) {
        if (!u || typeof u !== 'object') continue;
        if (Array.isArray(u.deletedStaffChatIds)) {
          userEmbeddedDeletedChatIds.push(...u.deletedStaffChatIds.map(String));
        }
        if (Array.isArray(u.staffChatMessages)) {
          userEmbeddedChatMessages.push(...u.staffChatMessages);
        }
        if (u.pinnedStaffAnnouncement && typeof u.pinnedStaffAnnouncement === 'object') {
          if (
            !userEmbeddedPinnedAnnouncement ||
            (u.pinnedStaffAnnouncement.updatedAt || 0) >= (userEmbeddedPinnedAnnouncement.updatedAt || 0)
          ) {
            userEmbeddedPinnedAnnouncement = u.pinnedStaffAnnouncement;
          }
        }
      }

      const mergedDeletedChatIds = [
        ...new Set([
          ...readLocalDeletedStaffChatIds(),
          ...(Array.isArray(localSettings.deletedStaffChatIds) ? localSettings.deletedStaffChatIds : []),
          ...(Array.isArray(data.deletedStaffChatIds) ? data.deletedStaffChatIds : []),
          ...(Array.isArray(incomingSettings.deletedStaffChatIds) ? incomingSettings.deletedStaffChatIds : []),
          ...userEmbeddedDeletedChatIds
        ].map(String))
      ];
      writeLocalDeletedStaffChatIds(mergedDeletedChatIds);

      const mergedStaffChatMessages = filterAndSortActiveStaffChatMessages(
        [
          ...readLocalStaffChatMessages(),
          ...(Array.isArray(localSettings.staffChatMessages) ? localSettings.staffChatMessages : []),
          ...(Array.isArray(data.staffChatMessages) ? data.staffChatMessages : []),
          ...(Array.isArray(incomingSettings.staffChatMessages) ? incomingSettings.staffChatMessages : []),
          ...userEmbeddedChatMessages
        ],
        mergedDeletedChatIds
      );
      writeLocalStaffChatMessages(mergedStaffChatMessages);

      const localPin = localSettings.pinnedStaffAnnouncement || readLocalPinnedAnnouncement();
      const incomingPin =
        incomingSettings.pinnedStaffAnnouncement ||
        data.pinnedStaffAnnouncement ||
        userEmbeddedPinnedAnnouncement;
      const mergedPinnedAnnouncement =
        localPin && incomingPin
          ? (incomingPin.updatedAt || 0) >= (localPin.updatedAt || 0)
            ? incomingPin
            : localPin
          : incomingPin || localPin;
      if (mergedPinnedAnnouncement) {
        writeLocalPinnedAnnouncement(mergedPinnedAnnouncement);
      }

      const mergedStaffProfiles = pruneDeadStaffProfiles(
        mergeStaffProfilesMap(
          readLocalStaffProfiles(),
          extractStaffProfilesFromUsers(userList),
          localSettings.staffProfiles,
          localSettings.staffOperations,
          extractStaffProfilesFromUsers(data.users),
          data.staffOperations,
          incomingSettings.staffProfiles,
          incomingSettings.staffOperations
        ),
        userList,
        deletedEntities.users || []
      );
      writeLocalStaffProfiles(mergedStaffProfiles);

      const mergedStaffAttendance = mergeStaffAttendanceMap(
        readRawStaffAttendanceMap(localSettings),
        localSettings.staffAttendanceRecords,
        data.staffAttendanceRecords,
        incomingSettings.staffAttendanceRecords
      );
      writeLocalStaffAttendanceRecords(mergedStaffAttendance);

      const mergedCertificateDefaults = mergeCertificateDefaultsConfig(
        readLocalCertificateDefaults(),
        localSettings.certificateDefaults,
        incomingSettings.certificateDefaults
      );
      if (mergedCertificateDefaults) {
        writeLocalCertificateDefaults(mergedCertificateDefaults);
      }

      const mergedMishkatCycle = mergeMishkatCycleConfig(
        readLocalMishkatCycleConfig(),
        localSettings.mishkatCycleConfig,
        incomingSettings.mishkatCycleConfig
      );
      if (mergedMishkatCycle) {
        writeLocalMishkatCycleConfig(mergedMishkatCycle);
      }

      const mergedDeletedBatchKeys = mergeDeletedMishkatBatchKeys(
        readLocalDeletedMishkatBatchKeys(),
        localSettings.deletedMishkatBatchKeys,
        incomingSettings.deletedMishkatBatchKeys
      );
      if (mergedDeletedBatchKeys.length > 0) {
        writeLocalDeletedMishkatBatchKeys(mergedDeletedBatchKeys);
      }

      const mergedMishkatBatches = mergeMishkatBatches(
        new Set(mergedDeletedBatchKeys),
        readLocalMishkatBatches(),
        localSettings.mishkatBatches,
        incomingSettings.mishkatBatches
      );
      if (mergedMishkatBatches) {
        writeLocalMishkatBatches(mergedMishkatBatches);
      }

      const mergedDeletedUpcomingIds = mergeDeletedUpcomingCohortIds(
        readLocalDeletedUpcomingCohortIds(),
        localSettings.deletedUpcomingCohortIds,
        incomingSettings.deletedUpcomingCohortIds
      );
      if (mergedDeletedUpcomingIds.length > 0) {
        writeLocalDeletedUpcomingCohortIds(mergedDeletedUpcomingIds);
      }

      const mergedUpcomingCohorts = mergeUpcomingCohorts(
        new Set(mergedDeletedUpcomingIds),
        readLocalUpcomingCohorts(),
        localSettings.upcomingCohorts,
        incomingSettings.upcomingCohorts
      );
      if (mergedUpcomingCohorts) {
        writeLocalUpcomingCohorts(mergedUpcomingCohorts);
      }

      const mergedDeletedSaqaaBatchKeys = mergeDeletedMishkatBatchKeys(
        readLocalDeletedSaqaaBatchKeys(),
        localSettings.deletedSaqaaBatchKeys,
        incomingSettings.deletedSaqaaBatchKeys
      );
      if (mergedDeletedSaqaaBatchKeys.length > 0) {
        writeLocalDeletedSaqaaBatchKeys(mergedDeletedSaqaaBatchKeys);
      }

      const mergedSaqaaBatches = mergeMishkatBatches(
        new Set(mergedDeletedSaqaaBatchKeys),
        readLocalSaqaaBatches(),
        localSettings.saqaaBatches,
        incomingSettings.saqaaBatches
      );
      if (mergedSaqaaBatches) {
        writeLocalSaqaaBatches(mergedSaqaaBatches);
      }

      const mergedSaqaaWeeklySessions = mergeSaqaaWeeklySessions(
        readLocalSaqaaWeeklySessions(),
        localSettings.saqaaWeeklySessions,
        incomingSettings.saqaaWeeklySessions
      );
      if (mergedSaqaaWeeklySessions) {
        writeLocalSaqaaWeeklySessions(mergedSaqaaWeeklySessions);
      }
      const mergedContractTemplates = mergeStaffContractTemplatesMap(
        readLocalContractTemplates(),
        localSettings.staffContractTemplates,
        incomingSettings.staffContractTemplates
      );
      if (Object.keys(mergedContractTemplates).length > 0) {
        writeLocalContractTemplates(mergedContractTemplates);
      }
      const mergedStaffContracts = mergeStaffContractsMap(
        readLocalStaffContracts(),
        localSettings.staffContracts,
        incomingSettings.staffContracts
      );
      if (Object.keys(mergedStaffContracts).length > 0) {
        writeLocalStaffContracts(mergedStaffContracts);
      }
      const mergedFinanceBudget = mergeFinanceBudgetConfig(
        readLocalFinanceBudget(),
        localSettings.financeBudget,
        incomingSettings.financeBudget
      );
      if (mergedFinanceBudget) {
        writeLocalFinanceBudget(mergedFinanceBudget);
      }
      const mergedRafiqat = mergeRafiqatConfig(
        readLocalRafiqatConfig(),
        localSettings.rafiqatAlUns,
        incomingSettings.rafiqatAlUns
      );
      if (mergedRafiqat) {
        writeLocalRafiqatConfig(mergedRafiqat);
      }

      const localLogoCache = readLocalInstitutionLogo();
      const localLogoTime = Math.max(
        Date.parse(String(localSettings.logoUpdatedAt || '')) || 0,
        localLogoCache?.updatedAt || 0
      );
      const incomingLogoTime = Date.parse(String(incomingSettings.logoUpdatedAt || '')) || 0;
      const localLogoVal =
        localLogoCache && localLogoCache.updatedAt >= (Date.parse(String(localSettings.logoUpdatedAt || '')) || 0)
          ? localLogoCache.logoUrl
          : localSettings.logoUrl || '';

      let resolvedLogoUrl = incomingSettings.logoUrl !== undefined ? incomingSettings.logoUrl : localLogoVal;
      let resolvedLogoUpdatedAt = incomingSettings.logoUpdatedAt || localSettings.logoUpdatedAt;

      if (localLogoTime > incomingLogoTime) {
        resolvedLogoUrl = localLogoVal;
        resolvedLogoUpdatedAt = new Date(localLogoTime).toISOString();
      } else if (incomingLogoTime > localLogoTime) {
        resolvedLogoUrl = incomingSettings.logoUrl ?? '';
        resolvedLogoUpdatedAt = incomingSettings.logoUpdatedAt;
        writeLocalInstitutionLogo(resolvedLogoUrl || '', incomingLogoTime);
      } else if (!incomingSettings.logoUrl && localLogoVal) {
        resolvedLogoUrl = localLogoVal;
      } else if (incomingSettings.logoUrl) {
        writeLocalInstitutionLogo(incomingSettings.logoUrl, incomingLogoTime || Date.now());
      }

      const mergedSettings = {
        ...localSettings,
        ...incomingSettings,
        logoUrl: resolvedLogoUrl,
        ...(resolvedLogoUpdatedAt ? { logoUpdatedAt: resolvedLogoUpdatedAt } : {}),
        welcomeMessages: mergedWelcomeMessages,
        staffWelcomeConfigs: mergedStaffWelcomeConfigs,
        dashboardHeroConfigs: mergedDashboardHeroConfigs,
        staffChatMessages: mergedStaffChatMessages,
        deletedStaffChatIds: mergedDeletedChatIds,
        ...(mergedPinnedAnnouncement ? { pinnedStaffAnnouncement: mergedPinnedAnnouncement } : {}),
        ...(mergedCertificateDefaults ? { certificateDefaults: mergedCertificateDefaults } : {}),
        ...(mergedMishkatCycle ? { mishkatCycleConfig: mergedMishkatCycle } : {}),
        ...(mergedDeletedBatchKeys.length > 0 ? { deletedMishkatBatchKeys: mergedDeletedBatchKeys } : {}),
        ...(mergedMishkatBatches ? { mishkatBatches: mergedMishkatBatches } : {}),
        ...(mergedDeletedUpcomingIds.length > 0 ? { deletedUpcomingCohortIds: mergedDeletedUpcomingIds } : {}),
        ...(mergedUpcomingCohorts ? { upcomingCohorts: mergedUpcomingCohorts } : {}),
        ...(mergedDeletedSaqaaBatchKeys.length > 0 ? { deletedSaqaaBatchKeys: mergedDeletedSaqaaBatchKeys } : {}),
        ...(mergedSaqaaBatches ? { saqaaBatches: mergedSaqaaBatches } : {}),
        ...(mergedSaqaaWeeklySessions ? { saqaaWeeklySessions: mergedSaqaaWeeklySessions } : {}),
        ...(Object.keys(mergedContractTemplates).length > 0 ? { staffContractTemplates: mergedContractTemplates } : {}),
        ...(Object.keys(mergedStaffContracts).length > 0 ? { staffContracts: mergedStaffContracts } : {}),
        ...(mergedFinanceBudget ? { financeBudget: mergedFinanceBudget } : {}),
        ...(mergedRafiqat ? { rafiqatAlUns: mergedRafiqat } : {}),
        staffProfiles: mergedStaffProfiles,
        staffAttendanceRecords: mergedStaffAttendance
      };
      delete (mergedSettings as any).staffOperations;
      masterStateRef.current.settings = mergedSettings;
      delete masterStateRef.current.staffOperations;
      setSettings(mergedSettings);
    }

    if (Array.isArray(data.auditLogs)) {
      const mergedLogs = sanitizeAndSortAuditLogs(
        mergeEntities(masterStateRef.current.auditLogs || [], data.auditLogs, 'id')
      );
      masterStateRef.current.auditLogs = mergedLogs;
      setAuditLogs(mergedLogs);
    }

    // Re-apply local storage overrides and persist the unified state to STORAGE_KEY and entity caches
    const rawCloudExamArchivedIds = new Set<string>(
      Array.isArray(incomingData?.monthlyExams)
        ? incomingData.monthlyExams.filter((e: any) => e && e.isArchived === true).map((e: any) => String(e.id))
        : []
    );
    masterStateRef.current = ensureDefaultTrackIntegrity(masterStateRef.current);
    if (Array.isArray(masterStateRef.current.monthlyExams)) {
      setMonthlyExams(masterStateRef.current.monthlyExams);
    }
    try {
      if (typeof window !== 'undefined') {
        const safeCacheWrite = (k: string, v: any) => {
          if (v === undefined) return;
          try {
            localStorage.setItem(k, JSON.stringify(v));
          } catch {}
        };
        safeCacheWrite('ghaith_circles_local_v1', masterStateRef.current.circles);
        safeCacheWrite('ghaith_tracks_local_v1', masterStateRef.current.tracks);
        safeCacheWrite('ghaith_challenges_local_v1', masterStateRef.current.challenges);
        safeCacheWrite('ghaith_monthly_plans_local_v1', masterStateRef.current.monthlyPlans);
        safeCacheWrite('ghaith_monthly_exams_local_v1', masterStateRef.current.monthlyExams);
        safeCacheWrite(STUDENTS_LOCAL_KEY, masterStateRef.current.students);
        safeCacheWrite('ghaith_attendance_local_v1', masterStateRef.current.attendanceRecords);
        safeCacheWrite('ghaith_daily_records_local_v1', masterStateRef.current.dailyRecords);
        safeCacheWrite('ghaith_challenge_subs_local_v1', masterStateRef.current.studentChallengeSubmissions);
        safeCacheWrite('ghaith_atqini_subs_local_v1', masterStateRef.current.studentAtqiniSubmissions);
        safeCacheWrite('ghaith_atqini_assignments_local_v1', masterStateRef.current.atqiniAssignments);
        safeCacheWrite(SUBSCRIPTIONS_LOCAL_KEY, masterStateRef.current.studentSubscriptions);
        safeCacheWrite(STUDENT_PLANS_LOCAL_KEY, masterStateRef.current.studentPlans);
        if (Array.isArray(masterStateRef.current._deletedEntities?.monthlyPlans)) {
          safeCacheWrite('ghaith_deleted_monthly_plans_v1', masterStateRef.current._deletedEntities.monthlyPlans);
        }
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(masterStateRef.current));
        } catch {}
      }
    } catch {}

    // If cloud snapshot had an un-manually-archived exam (e.g. Jumada al-Akhirah) that was auto-restored, sync clean state back once
    if (isFromCloud && !restoredLegacyExamsSyncedRef.current && Array.isArray(masterStateRef.current.monthlyExams)) {
      const hasAutoRestoredCloudExam = masterStateRef.current.monthlyExams.some(
        (ex: any) => ex && !ex.isArchived && rawCloudExamArchivedIds.has(String(ex.id))
      );
      if (hasAutoRestoredCloudExam) {
        restoredLegacyExamsSyncedRef.current = true;
        const nowIso = new Date().toISOString();
        const touchedExams = masterStateRef.current.monthlyExams.map((ex: any) =>
          ex && !ex.isArchived && rawCloudExamArchivedIds.has(String(ex.id))
            ? { ...ex, updatedAt: nowIso }
            : ex
        );
        masterStateRef.current.monthlyExams = touchedExams;
        setMonthlyExams(touchedExams);
        setTimeout(() => {
          void persistState({ monthlyExams: touchedExams, _immediateSync: true });
        }, 0);
      }
    }

    // One-time migration for archived Jumada Batch 22 ("وللقرآن تبذل النفائس (22)")
    if (
      (isFromCloud || isLocalDemoMode) &&
      !migratedJumadaBatch22Ref.current &&
      !masterStateRef.current.settings?.jumadaBatch22MigratedAt
    ) {
      const baseSettings = (masterStateRef.current.settings || {}) as InstitutionSettings;
      const existingBatches = Array.isArray(baseSettings.mishkatBatches)
        ? baseSettings.mishkatBatches
        : [];
      const batch22 = existingBatches.find(
        b => b && b.status === 'archived' && isJumadaBatch22Record(b)
      );
      if (batch22) {
        migratedJumadaBatch22Ref.current = true;
        const nowIso = new Date().toISOString();
        const curTracks: Track[] = masterStateRef.current.tracks || [];
        const curCircles: Circle[] = masterStateRef.current.circles || [];
        const curStudents: Student[] = masterStateRef.current.students || [];
        const curPlans: MonthlyPlan[] = masterStateRef.current.monthlyPlans || [];
        const curChallenges: Challenge[] = masterStateRef.current.challenges || [];
        const curChallengeSubs: StudentChallengeSubmission[] =
          masterStateRef.current.studentChallengeSubmissions || [];
        const curAtqini: AtqiniAssignment[] = masterStateRef.current.atqiniAssignments || [];
        const curAtqiniSubs: StudentAtqiniSubmission[] =
          masterStateRef.current.studentAtqiniSubmissions || [];
        const curExams: MonthlyExam[] = masterStateRef.current.monthlyExams || [];
        const curExamResults: StudentExamResult[] = masterStateRef.current.studentExamResults || [];
        const curDaily: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
          masterStateRef.current.dailyRecords || []
        );
        const curAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
          masterStateRef.current.attendanceRecords || []
        );

        const mishkatTrackIdForBatch =
          curCircles.find(c => (batch22.circleIds || []).includes(c.id))?.trackId ||
          curTracks.find(t => isMishkatTrack(t))?.id ||
          't-1';

        const matched = findCycleTargetsForBatchSync(batch22, mishkatTrackIdForBatch, {
          circles: curCircles,
          students: curStudents,
          monthlyPlans: curPlans,
          challenges: curChallenges,
          studentChallengeSubmissions: curChallengeSubs,
          atqiniAssignments: curAtqini,
          studentAtqiniSubmissions: curAtqiniSubs,
          monthlyExams: curExams,
          studentExamResults: curExamResults,
          dailyRecords: curDaily,
          attendanceRecords: curAtt
        });

        const mergedChallengeIds = Array.from(
          new Set([...(batch22.challengeIds || []), ...matched.challengeIds])
        );
        const mergedAtqiniIds = Array.from(
          new Set([...(batch22.atqiniIds || []), ...matched.atqiniIds])
        );
        const mergedExamIds = Array.from(
          new Set([...(batch22.examIds || []), ...matched.examIds])
        );

        const challengeIdSet = new Set(mergedChallengeIds);
        const atqiniIdSet = new Set(mergedAtqiniIds);
        const examIdSet = new Set(mergedExamIds);
        const dailyIdSet = new Set(matched.dailyRecordIds);
        const attIdSet = new Set(matched.attendanceRecordIds);

        const nextChallenges = curChallenges.map(ch =>
          challengeIdSet.has(ch.id)
            ? {
                ...ch,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: ch.archivedAt || nowIso,
                archivedCycleLabel: ch.archivedCycleLabel || batch22.cycleLabel,
                batchId: batch22.id,
                updatedAt: nowIso
              }
            : ch
        );
        const nextAtqini = curAtqini.map(a =>
          atqiniIdSet.has(a.id)
            ? {
                ...a,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: a.archivedCycleLabel || batch22.cycleLabel,
                batchId: batch22.id,
                updatedAt: nowIso
              }
            : a
        );
        const nextExams = curExams.map(ex =>
          examIdSet.has(ex.id)
            ? {
                ...ex,
                archived: true,
                isArchived: true,
                archivedManually: true,
                archivedAt: ex.archivedAt || nowIso,
                archivedCycleLabel: ex.archivedCycleLabel || batch22.cycleLabel,
                batchId: batch22.id,
                updatedAt: nowIso
              }
            : ex
        );
        const nextDaily = curDaily.map(r =>
          dailyIdSet.has(r.id)
            ? {
                ...r,
                isArchived: true,
                isLocked: true,
                archivedAt: r.archivedAt || nowIso,
                archivedCycleLabel: r.archivedCycleLabel || batch22.cycleLabel
              }
            : r
        );
        const nextAtt = curAtt.map(a =>
          attIdSet.has(a.id)
            ? {
                ...a,
                isArchived: true,
                isLocked: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: a.archivedCycleLabel || batch22.cycleLabel
              }
            : a
        );

        const cycleSnapshots = buildBatchCycleSnapshots({
          trackId: mishkatTrackIdForBatch,
          circleIds: batch22.circleIds || [],
          studentIds: batch22.studentIds || (batch22.studentsSnapshot || []).map(s => s.studentId),
          circles: curCircles,
          students: curStudents,
          challenges: nextChallenges,
          studentChallengeSubmissions: curChallengeSubs,
          atqiniAssignments: nextAtqini,
          studentAtqiniSubmissions: curAtqiniSubs,
          monthlyExams: nextExams,
          studentExamResults: curExamResults,
          dailyRecords: nextDaily,
          attendanceRecords: nextAtt,
          targetChallengeIds: mergedChallengeIds,
          targetAtqiniIds: mergedAtqiniIds,
          targetExamIds: mergedExamIds
        });

        const updatedBatch22: MishkatBatchRecord = {
          ...batch22,
          challengeIds: cycleSnapshots.challengeIds,
          atqiniIds: cycleSnapshots.atqiniIds,
          examIds: cycleSnapshots.examIds,
          challengesSnapshot: cycleSnapshots.challengesSnapshot,
          atqiniSnapshot: cycleSnapshots.atqiniSnapshot,
          examsSnapshot: cycleSnapshots.examsSnapshot,
          archivedChallenges: cycleSnapshots.archivedChallenges,
          archivedTajweed: cycleSnapshots.archivedTajweed,
          archivedExams: cycleSnapshots.archivedExams,
          attendanceStatsSnapshot: cycleSnapshots.attendanceStatsSnapshot,
          recitationStatsSnapshot: cycleSnapshots.recitationStatsSnapshot,
          updatedAt: nowIso
        };

        const nextBatches = [
          updatedBatch22,
          ...existingBatches.filter(b => b.id !== updatedBatch22.id)
        ];
        writeLocalMishkatBatches(nextBatches);

        const nextSettings: InstitutionSettings = {
          ...baseSettings,
          mishkatBatches: nextBatches,
          jumadaBatch22MigratedAt: nowIso
        };

        masterStateRef.current = {
          ...masterStateRef.current,
          settings: nextSettings,
          challenges: nextChallenges,
          atqiniAssignments: nextAtqini,
          monthlyExams: nextExams,
          dailyRecords: nextDaily,
          attendanceRecords: nextAtt
        };

        setSettings(nextSettings);
        setChallenges(nextChallenges);
        setAtqiniAssignments(nextAtqini);
        setMonthlyExams(nextExams);
        setDailyRecords(nextDaily);
        setAttendanceRecords(nextAtt);

        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(nextChallenges));
            localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(nextAtqini));
            localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
            localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(nextDaily));
            localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
            localStorage.setItem(STORAGE_KEY, JSON.stringify(masterStateRef.current));
          }
        } catch {}

        const migrationLogs = appendAuditEntry(
          'archive',
          'batch',
          `ترحيل تلقائي لبيانات دورة «${batch22.name}» (${batch22.cycleLabel}): ${cycleSnapshots.challengesSnapshot.length} تحدي • ${cycleSnapshots.atqiniSnapshot.length} واجب تجويد • ${cycleSnapshots.examsSnapshot.length} اختبار`,
          batch22.id
        );

        setTimeout(() => {
          void persistState({
            settings: nextSettings,
            challenges: nextChallenges,
            atqiniAssignments: nextAtqini,
            monthlyExams: nextExams,
            dailyRecords: nextDaily,
            attendanceRecords: nextAtt,
            auditLogs: migrationLogs,
            _immediateSync: true
          });
        }, 0);
      }
    }

    setLastSynced(new Date());
    if (isFromCloud && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ghaith-cloud-state-applied'));
    }
  };

  const pendingPersistResolversRef = useRef<
    Array<(res: { cloudSynced: boolean; queuedOffline: boolean; opId: string; error?: string }) => void>
  >([]);
  const pendingReplaceStateRef = useRef<boolean>(false);

  const resolveAllPendingPersistWaiters = (result: {
    cloudSynced: boolean;
    queuedOffline: boolean;
    opId: string;
    error?: string;
  }) => {
    const waiters = pendingPersistResolversRef.current.splice(
      0,
      pendingPersistResolversRef.current.length
    );
    for (const waiter of waiters) {
      try {
        waiter(result);
      } catch {
        // ignore resolver callback errors
      }
    }
  };

  const resolvePersistWaiters = (
    waiters: Array<(res: { cloudSynced: boolean; queuedOffline: boolean; opId: string; error?: string }) => void>,
    result: { cloudSynced: boolean; queuedOffline: boolean; opId: string; error?: string }
  ) => {
    for (const waiter of waiters) {
      try {
        waiter(result);
      } catch {
        // ignore resolver callback errors
      }
    }
  };

  const persistState = (
    overrides?: any
  ): Promise<{ cloudSynced: boolean; queuedOffline: boolean; opId: string; error?: string }> => {
    const opId = overrides?._opId || createOperationId('state');
    try {
      lastLocalMutationTimeRef.current = Date.now();
      hasPendingLocalChangesRef.current = true;

      const replaceCloudState = Boolean(overrides?._replaceState);
      const immediateSync = Boolean(overrides?._immediateSync);
      const skipCloudPush = Boolean(overrides?._skipCloudPush);

      const mergedSettingsObj = {
        ...(masterStateRef.current.settings || settings),
        ...(overrides?.settings || {})
      };
      const baseUsers: User[] = overrides?.users || masterStateRef.current.users || users;
      const mergedDeletedUsers: string[] = Array.isArray(overrides?._deletedEntities?.users)
        ? overrides._deletedEntities.users.map(String)
        : Array.isArray(masterStateRef.current._deletedEntities?.users)
        ? masterStateRef.current._deletedEntities.users.map(String)
        : [];
      const mergedProfiles = pruneDeadStaffProfiles(
        mergeStaffProfilesMap(
          readLocalStaffProfiles(),
          extractStaffProfilesFromUsers(baseUsers),
          mergedSettingsObj.staffProfiles,
          mergedSettingsObj.staffOperations,
          overrides?.staffOperations
        ),
        baseUsers,
        mergedDeletedUsers
      );
      writeLocalStaffProfiles(mergedProfiles);
      const mergedDeletedChatIds = [
        ...new Set([
          ...readLocalDeletedStaffChatIds(),
          ...(Array.isArray(mergedSettingsObj.deletedStaffChatIds) ? mergedSettingsObj.deletedStaffChatIds : [])
        ].map(String))
      ];
      const mergedChatMessages = filterAndSortActiveStaffChatMessages(
        [
          ...readLocalStaffChatMessages(),
          ...(Array.isArray(mergedSettingsObj.staffChatMessages) ? mergedSettingsObj.staffChatMessages : [])
        ],
        mergedDeletedChatIds
      );
      const mergedPin = mergedSettingsObj.pinnedStaffAnnouncement || readLocalPinnedAnnouncement() || undefined;
      const mergedAttendanceMap = mergeStaffAttendanceMap(
        readRawStaffAttendanceMap(mergedSettingsObj),
        mergedSettingsObj.staffAttendanceRecords
      );

      mergedSettingsObj.staffProfiles = mergedProfiles;
      delete (mergedSettingsObj as any).staffOperations;
      mergedSettingsObj.staffChatMessages = mergedChatMessages;
      mergedSettingsObj.deletedStaffChatIds = mergedDeletedChatIds;
      if (mergedPin) {
        mergedSettingsObj.pinnedStaffAnnouncement = mergedPin;
      }
      mergedSettingsObj.staffAttendanceRecords = mergedAttendanceMap;

      const syncedUsersList: User[] = Array.isArray(baseUsers)
        ? baseUsers.map((u: User) => {
            const p = mergedProfiles[u.id];
            const cleanedUser = { ...u } as any;
            delete cleanedUser.staffChatMessages;
            delete cleanedUser.deletedStaffChatIds;
            delete cleanedUser.pinnedStaffAnnouncement;
            return sanitizeStaffUserForFirestore({
              ...cleanedUser,
              ...(p?.workingHours !== undefined ? { workingHours: p.workingHours } : {}),
              ...(p?.monthlySalary !== undefined ? { monthlySalary: p.monthlySalary } : {}),
              ...(Array.isArray(p?.tasks) ? { tasks: p.tasks } : {}),
              ...(p?.leaderPrivateNotes !== undefined ? { leaderPrivateNotes: p.leaderPrivateNotes } : {})
            }) as User;
          })
        : baseUsers;

      const rawPayload = {
        currentUser: masterStateRef.current.currentUser || currentUser,
        tracks: masterStateRef.current.tracks || tracks,
        circles: masterStateRef.current.circles || circles,
        students: masterStateRef.current.students || students,
        monthlyPlans: masterStateRef.current.monthlyPlans || monthlyPlans,
        studentPlans: masterStateRef.current.studentPlans || studentPlans,
        dailyRecords: deduplicateDailyRecords(overrides?.dailyRecords || masterStateRef.current.dailyRecords || dailyRecords),
        attendanceRecords: deduplicateAttendanceRecords(overrides?.attendanceRecords || masterStateRef.current.attendanceRecords || attendanceRecords),
        atqiniAssignments: masterStateRef.current.atqiniAssignments || atqiniAssignments,
        studentAtqiniSubmissions: deduplicateAtqiniSubmissions(overrides?.studentAtqiniSubmissions || masterStateRef.current.studentAtqiniSubmissions || studentAtqiniSubmissions),
        challenges: masterStateRef.current.challenges || challenges,
        studentChallengeSubmissions: deduplicateChallengeSubmissions(overrides?.studentChallengeSubmissions || masterStateRef.current.studentChallengeSubmissions || studentChallengeSubmissions),
        monthlyExams: masterStateRef.current.monthlyExams || monthlyExams,
        studentExamResults: masterStateRef.current.studentExamResults || studentExamResults,
        studentSubscriptions: masterStateRef.current.studentSubscriptions || studentSubscriptions,
        gradingConfigs: masterStateRef.current.gradingConfigs || gradingConfigs,
        _deletedEntities: masterStateRef.current._deletedEntities || {},
        auditLogs: sanitizeAndSortAuditLogs(overrides?.auditLogs || masterStateRef.current.auditLogs || auditLogs),
        ...overrides,
        users: syncedUsersList,
        settings: mergedSettingsObj
      };
      delete (rawPayload as any).staffOperations;
      delete (rawPayload as any).staffChatMessages;
      delete (rawPayload as any).deletedStaffChatIds;
      delete (rawPayload as any).pinnedStaffAnnouncement;
      delete (rawPayload as any).staffAttendanceRecords;
      delete rawPayload._replaceState;
      delete rawPayload._immediateSync;
      delete rawPayload._skipCloudPush;
      delete rawPayload._opId;

      rawPayload.attendanceRecords = deduplicateAttendanceRecords(rawPayload.attendanceRecords);
      rawPayload.dailyRecords = deduplicateDailyRecords(rawPayload.dailyRecords);
      rawPayload.studentChallengeSubmissions = deduplicateChallengeSubmissions(rawPayload.studentChallengeSubmissions);
      rawPayload.studentAtqiniSubmissions = deduplicateAtqiniSubmissions(rawPayload.studentAtqiniSubmissions);
      rawPayload.auditLogs = sanitizeAndSortAuditLogs(rawPayload.auditLogs);

      masterStateRef.current = deepCleanForFirestore(rawPayload);

      if (typeof window !== 'undefined') {
        const safeSetItem = (key: string, val: any) => {
          try {
            localStorage.setItem(key, JSON.stringify(val));
          } catch {
            try {
              localStorage.removeItem(STORAGE_KEY);
              localStorage.setItem(key, JSON.stringify(val));
            } catch {
              // ignore quota errors after fallback
            }
          }
        };
        safeSetItem('ghaith_circles_local_v1', masterStateRef.current.circles);
        safeSetItem('ghaith_tracks_local_v1', masterStateRef.current.tracks);
        safeSetItem('ghaith_staff_users', masterStateRef.current.users);
        safeSetItem('ghaith_challenges_local_v1', masterStateRef.current.challenges);
        safeSetItem('ghaith_monthly_plans_local_v1', masterStateRef.current.monthlyPlans);
        safeSetItem('ghaith_monthly_exams_local_v1', masterStateRef.current.monthlyExams);
        safeSetItem(STUDENTS_LOCAL_KEY, masterStateRef.current.students);
        safeSetItem('ghaith_attendance_local_v1', masterStateRef.current.attendanceRecords);
        safeSetItem('ghaith_daily_records_local_v1', masterStateRef.current.dailyRecords);
        safeSetItem('ghaith_challenge_subs_local_v1', masterStateRef.current.studentChallengeSubmissions);
        safeSetItem(STUDENT_PLANS_LOCAL_KEY, masterStateRef.current.studentPlans);
        if (masterStateRef.current.settings && 'logoUrl' in masterStateRef.current.settings) {
          const logoTs = Date.parse(String(masterStateRef.current.settings.logoUpdatedAt || '')) || Date.now();
          writeLocalInstitutionLogo(masterStateRef.current.settings.logoUrl || '', logoTs);
        }
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(masterStateRef.current));
        } catch {
          // If master snapshot exceeds localStorage quota, individual entity keys above already saved cleanly
        }
      }

      if (isLocalDemoMode) {
        if (syncTimeoutRef.current) {
          clearTimeout(syncTimeoutRef.current);
          syncTimeoutRef.current = null;
        }
        hasPendingLocalChangesRef.current = false;
        setCloudStatus('offline');
        const demoOutcome = { cloudSynced: false, queuedOffline: true, opId };
        resolveAllPendingPersistWaiters(demoOutcome);
        return Promise.resolve(demoOutcome);
      }
      if (skipCloudPush) {
        return Promise.resolve({ cloudSynced: false, queuedOffline: false, opId });
      }

      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }

      if (replaceCloudState) {
        pendingReplaceStateRef.current = true;
      }
      if (replaceCloudState || !overrides || typeof overrides !== 'object') {
        pendingChangedKeysRef.current.add('__FULL__');
      } else {
        for (const k of Object.keys(overrides)) {
          if (k === '_replaceState' || k === '_immediateSync' || k === '_skipCloudPush' || k === '_changedKeys' || k === '_opId') continue;
          pendingChangedKeysRef.current.add(k);
        }
        if (overrides.staffOperations) pendingChangedKeysRef.current.add('settings');
      }

      return new Promise(resolve => {
        pendingPersistResolversRef.current.push(resolve);

        const executePush = (attempt = 1) => {
          syncTimeoutRef.current = null;
          // Detach only the callers represented by this push. Mutations arriving while the
          // network request is in flight must wait for a later payload, not this older result.
          const batchWaiters = pendingPersistResolversRef.current.splice(
            0,
            pendingPersistResolversRef.current.length
          );
          const pushTimestamp = lastLocalMutationTimeRef.current;
          const keysToSync = Array.from(pendingChangedKeysRef.current);
          const isBatchReplace = pendingReplaceStateRef.current || replaceCloudState;
          const pushPayload = isBatchReplace
            ? { ...masterStateRef.current, _replaceState: true, _opId: opId }
            : { ...masterStateRef.current, _changedKeys: keysToSync, _opId: opId };

          setCloudStatus(
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'syncing'
          );

          pushStateToCloud(pushPayload)
            .then(res => {
              if (res.cloudSynced) {
                if (lastLocalMutationTimeRef.current === pushTimestamp && getPendingSyncOperationsCount() === 0) {
                  hasPendingLocalChangesRef.current = false;
                  pendingChangedKeysRef.current.clear();
                  pendingReplaceStateRef.current = false;
                }
                setCloudStatus(getPendingSyncOperationsCount() > 0 ? 'pending' : 'connected');
                setLastSynced(new Date());
                resolvePersistWaiters(batchWaiters, {
                  cloudSynced: true,
                  queuedOffline: false,
                  opId: res.opId
                });
              } else {
                const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
                hasPendingLocalChangesRef.current = true;
                setCloudStatus(isOfflineNow ? 'offline' : 'pending');
                resolvePersistWaiters(batchWaiters, {
                  cloudSynced: false,
                  queuedOffline: res.queuedOffline,
                  opId: res.opId
                });
              }
            })
            .catch(error => {
              console.warn('Cloud save failed:', error);
              const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
              if (!isOffline && attempt < 2) {
                setTimeout(() => {
                  if (lastLocalMutationTimeRef.current === pushTimestamp) {
                    // Retry the same captured batch while its payload is still current.
                    pendingPersistResolversRef.current.unshift(...batchWaiters);
                    executePush(attempt + 1);
                  } else {
                    // A newer local mutation superseded this payload. Carry its waiters into
                    // the next push so no caller is left unresolved.
                    pendingPersistResolversRef.current.unshift(...batchWaiters);
                    if (!syncTimeoutRef.current) {
                      syncTimeoutRef.current = setTimeout(() => executePush(1), 350);
                    }
                  }
                }, 2500);
                return;
              }
              const hasQueued = getPendingSyncOperationsCount() > 0;
              hasPendingLocalChangesRef.current = hasQueued;
              setCloudStatus(isOffline ? 'offline' : hasQueued ? 'pending' : 'error');
              resolvePersistWaiters(batchWaiters, {
                cloudSynced: false,
                queuedOffline: hasQueued,
                opId,
                error: error?.message || String(error)
              });
            });
        };

        if (immediateSync) {
          executePush();
        } else {
          syncTimeoutRef.current = setTimeout(executePush, 350);
        }
      });
    } catch (e: any) {
      hasPendingLocalChangesRef.current = getPendingSyncOperationsCount() > 0;
      console.error('Unable to build local/cloud state payload:', e);
      setCloudStatus('error');
      const errOutcome = {
        cloudSynced: false,
        queuedOffline: false,
        opId,
        error: e?.message || String(e)
      };
      resolveAllPendingPersistWaiters(errOutcome);
      return Promise.resolve(errOutcome);
    }
  };

  const refreshData = async () => {
    try {
      let loadedFromCache = false;
      if (typeof window !== 'undefined') {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached) {
          try {
            const data = JSON.parse(cached);
            if (data && (Array.isArray(data.students) || Array.isArray(data.tracks))) {
              applyState(data, false);
              loadedFromCache = true;
            }
          } catch {}
        }
      }
      if (!loadedFromCache) applyState(initialData, false);
      if (!isLocalDemoMode) {
        if (getPendingSyncOperationsCount() > 0) {
          const flushRes = await flushPendingCloudQueue();
          if (flushRes.remainingCount > 0) {
            hasPendingLocalChangesRef.current = true;
            setCloudStatus(
              typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'pending'
            );
            setError(null);
            return;
          }
        }
        const freshCloud = await fetchCloudDatabaseOnce(true);
        if (freshCloud && typeof freshCloud === 'object') {
          hasPendingLocalChangesRef.current = false;
          applyState(freshCloud, true);
          setCloudStatus('connected');
          setLastSynced(new Date());
        }
      }
      setError(null);
    } catch (error) {
      console.warn('Failed to initialize cached state; using bundled starter data:', error);
      try { applyState(initialData, false); } catch {}
      setError(null);
    } finally {
      setLoading(false);
    }
  };

  const syncNow = async () => {
    if (isLocalDemoMode) {
      setCloudStatus('offline');
      showToast('وضع معاينة محلي: لا توجد مزامنة مع Firebase', 'info');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setCloudStatus('offline');
      showToast(
        'الجهاز غير متصل بالإنترنت حالياً؛ جميع التعديلات محفوظة في قائمة الانتظار المحلية وستتم مزامنتها فور عودة الاتصال ⏳',
        'info'
      );
      return;
    }
    setCloudStatus('syncing');
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    try {
      if (getPendingSyncOperationsCount() > 0) {
        await flushPendingCloudQueue();
      }
      const payload = { ...masterStateRef.current };
      const pushRes = await pushStateToCloud(payload);
      if (!pushRes.cloudSynced || getPendingSyncOperationsCount() > 0) {
        hasPendingLocalChangesRef.current = true;
        setCloudStatus('pending');
        showToast(
          'تم حفظ التعديلات محلياً في قائمة الانتظار، وستكتمل المزامنة السحابية عند استقرار الاتصال ⏳',
          'info'
        );
        return;
      }
      hasPendingLocalChangesRef.current = false;
      const freshServerState = await fetchCloudDatabaseOnce(true);
      if (freshServerState && typeof freshServerState === 'object') {
        applyState(freshServerState, true);
      }
      setCloudStatus('connected');
      setLastSynced(new Date());
      showToast('تمت المزامنة السحابية وتأكيد الحفظ من الخادم بنجاح ✅', 'success');
    } catch (error: any) {
      hasPendingLocalChangesRef.current = getPendingSyncOperationsCount() > 0;
      console.error('Manual cloud sync failed:', error);
      setCloudStatus(getPendingSyncOperationsCount() > 0 ? 'pending' : 'error');
      showToast('تعذرت المزامنة السحابية: ' + (error?.message || 'تحققي من الاتصال والصلاحيات'), 'error');
    }
  };

  useEffect(() => {
    void refreshData();
    if (isLocalDemoMode) {
      setCloudStatus('offline');
      return () => {
        if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      };
    }

    let isPullingCloud = false;
    const pullFreshCloudStateNow = async () => {
      if (isPullingCloud) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCloudStatus('offline');
        return;
      }
      isPullingCloud = true;
      try {
        if (getPendingSyncOperationsCount() > 0) {
          setCloudStatus('syncing');
          const flushRes = await flushPendingCloudQueue();
          if (flushRes.remainingCount > 0) {
            hasPendingLocalChangesRef.current = true;
            setCloudStatus('pending');
            return;
          }
          hasPendingLocalChangesRef.current = false;
        }
        if (hasPendingLocalChangesRef.current) return;
        const cloudData = await fetchCloudDatabaseOnce(true);
        if (cloudData && typeof cloudData === 'object') {
          applyState(cloudData, true);
          setCloudStatus('connected');
          setCloudDataReady(true);
          setLastSynced(new Date());
        }
      } catch {
        // ignore transient network error during background poll
      } finally {
        isPullingCloud = false;
      }
    };

    // 1. Immediately fetch latest cloud database from server to hydrate devices upon opening
    void pullFreshCloudStateNow();

    let unsubscribeCloud: (() => void) | null = null;
    const startCloudSubscription = () => {
      if (unsubscribeCloud) return;
      unsubscribeCloud = subscribeToCloudDatabase(
        (cloudData) => {
          if (cloudData && typeof cloudData === 'object') {
            applyState(cloudData, true);
            setCloudStatus(getPendingSyncOperationsCount() > 0 ? 'pending' : 'connected');
            setLastSynced(new Date());
          }
          setCloudDataReady(true);
        },
        (status) => {
          setCloudStatus(status);
          if (status === 'error') setCloudDataReady(false);
        }
      );
    };

    // Always connect to cloud database immediately for real-time synchronization
    startCloudSubscription();

    // 2. Auto-Sync on Phone Unlock / Tab Return (`visibilitychange`, `focus`, `online`)
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void pullFreshCloudStateNow();
    };
    const handleOfflineEvent = () => {
      setCloudStatus('offline');
    };

    // 3. Fallback Periodic Polling (Every 20 Seconds) while active/visible without saturating mobile connections
    const fastPollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void pullFreshCloudStateNow();
    }, 20000);

    const handleStorageSync = (e: StorageEvent) => {
      if (
        e.key === 'ghaith_staff_chat_messages_v1' ||
        e.key === 'ghaith_deleted_staff_chat_ids_v1' ||
        e.key === 'ghaith_pinned_staff_announcement_v1' ||
        e.key === 'ghaith_staff_profiles_local_v1' ||
        e.key === 'ghaith_staff_attendance_local_v1' ||
        e.key === STORAGE_KEY
      ) {
        const localSettings = masterStateRef.current.settings || {};
        const mergedDeleted = readLocalDeletedStaffChatIds();
        const mergedChat = filterAndSortActiveStaffChatMessages(
          readLocalStaffChatMessages(),
          mergedDeleted
        );
        const localPin = readLocalPinnedAnnouncement() || localSettings.pinnedStaffAnnouncement;
        const mergedProfiles = mergeStaffProfilesMap(
          readLocalStaffProfiles(),
          localSettings.staffProfiles,
          localSettings.staffOperations
        );
        const nextSettings = {
          ...localSettings,
          staffChatMessages: mergedChat,
          deletedStaffChatIds: mergedDeleted,
          staffProfiles: mergedProfiles,
          ...(localPin ? { pinnedStaffAnnouncement: localPin } : {})
        };
        delete (nextSettings as any).staffOperations;
        masterStateRef.current.settings = nextSettings;
        delete masterStateRef.current.staffOperations;
        setSettings(nextSettings);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorageSync);
      window.addEventListener('focus', handleVisibilityOrFocus);
      window.addEventListener('online', handleVisibilityOrFocus);
      window.addEventListener('offline', handleOfflineEvent);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    }

    return () => {
      if (unsubscribeCloud) unsubscribeCloud();
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      clearInterval(fastPollInterval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageSync);
        window.removeEventListener('focus', handleVisibilityOrFocus);
        window.removeEventListener('online', handleVisibilityOrFocus);
        window.removeEventListener('offline', handleOfflineEvent);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      }
    };
  }, []);

  const switchToLeader = async () => {
    showToast('تبديل الأدوار داخل الجلسة غير مسموح؛ سجّلي الخروج ثم ادخلي بحساب الإدارة', 'info');
  };

  const switchUser = async (userId: string, silentRestore?: boolean) => {
    try {
      const allStaff = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
      let targetUser = allStaff.find((user: User) => user.id === userId);
      if (!targetUser && (userId === 'u-dev' || userId === defaultDeveloper.id)) {
        targetUser = allStaff.find((u: User) => u.role === 'developer') || defaultDeveloper;
      }
      if (!targetUser && (userId === 'u-admin' || userId === 'u-owner' || userId === defaultOwner.id)) {
        targetUser = allStaff.find((u: User) => u.role === 'owner') || defaultOwner;
      }
      if (!targetUser && allStaff.length > 0) {
        targetUser = allStaff[0];
      }
      if (!targetUser) throw new Error('ملف الموظفة غير موجود');
      
      setCurrentUser(targetUser);
      masterStateRef.current.currentUser = targetUser;
      if (typeof window !== 'undefined') {
        localStorage.setItem(CURRENT_USER_KEY, targetUser.id);
        sessionStorage.setItem(CURRENT_USER_KEY, targetUser.id);
        localStorage.setItem('ghaith_active_user_id', targetUser.id);
        localStorage.setItem('ghaith_is_authenticated', 'true');
        localStorage.removeItem('ghaith_is_locked');
      }
      const customWelcome = resolveUserWelcomeConfig(
        targetUser,
        masterStateRef.current.settings || settings
      ).welcomeTitle;

      if (!silentRestore) {
        const nextLogs = appendAuditEntry(
          'login',
          'auth',
          `تسجيل الدخول إلى المنصة بحساب: ${targetUser.name} (${targetUser.title || targetUser.role})`,
          targetUser.id,
          targetUser
        );
        persistState({ currentUser: targetUser, auditLogs: nextLogs });
        showToast(customWelcome, 'success', LOGIN_WELCOME_DURATION_MS);
      } else {
        persistState({ currentUser: targetUser });
        showToast(customWelcome, 'success', LOGIN_WELCOME_DURATION_MS);
      }
      return true;
    } catch (err: any) {
      console.warn('switchUser error:', err);
      showToast(err.message || 'تعذر تبديل الحساب', 'error');
      return false;
    }
  };

  const createTrack = async (track: Partial<Track>) => {
    const defaultMastery = {
      listenToReciterTimes: 3,
      reciteLookingTimes: 5,
      masteryRepetitionTimes: 20,
      minorRevisionAmount: 'آخر ٣ أوجه',
      tamkeenRevisionAmount: 'ربع حزب',
      pointsPerCondition: 2
    };

    const trackLogoUrl =
      !isLocalDemoMode && track.logoUrl?.startsWith('data:image/')
        ? await uploadImageDataUrl(track.logoUrl, 'track-logo')
        : track.logoUrl;

    const newTrack: Track = {
      id: track.id || `t-${Date.now()}`,
      name: track.name || 'مسار جديد',
      code: track.code || `TRK-${Date.now().toString().slice(-4)}`,
      description: track.description || '',
      logoUrl: trackLogoUrl,
      icon: track.icon || '📖',
      isArchived: false,
      subscriptionFee: track.subscriptionFee || {
        amount: 150,
        currency: 'ر.س',
        period: 'monthly'
      },
      systemRules: track.systemRules || {
        earlyPreparation: true,
        atqiniHomeworkRequired: true,
        thursdayChallenges: true,
        customPlansAllowed: false,
        detailedWorkflowText: 'نظام الحفظ والتمكين اليومي مع التحضير المسبق وتسميع الواجبات.',
        masteryGuide: defaultMastery
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...track
    };
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const next = [...currentTracks.filter((t: Track) => t.id !== newTrack.id), newTrack];
    masterStateRef.current.tracks = next;
    setTracks(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_tracks_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
    const nextLogs = appendAuditEntry('create', 'track', `إنشاء مسار قرآني جديد: ${newTrack.name}`, newTrack.id);
    persistState({ tracks: next, auditLogs: nextLogs });
    showToast(`تمت إضافة المسار "${newTrack.name}" بنجاح`);
    return newTrack;
  };

  const updateTrack = async (id: string, track: Partial<Track>) => {
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const targetTrack = currentTracks.find((t: Track) => t.id === id);
    const trackLogoUrl =
      !isLocalDemoMode && track.logoUrl?.startsWith('data:image/')
        ? await uploadImageDataUrl(track.logoUrl, 'track-logo')
        : track.logoUrl;
    const trackUpdates = trackLogoUrl !== undefined ? { ...track, logoUrl: trackLogoUrl } : track;
    const next = currentTracks.map((t: Track) => t.id === id ? { ...t, ...trackUpdates, updatedAt: new Date().toISOString() } : t);
    masterStateRef.current.tracks = next;
    setTracks(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_tracks_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
    const nextLogs = appendAuditEntry('update', 'track', `تحديث بيانات المسار: ${track.name || targetTrack?.name || id}`, id);
    persistState({ tracks: next, auditLogs: nextLogs });
    showToast('تم تحديث المسار بنجاح');
  };

  const updateTrackSystemRules = async (trackId: string, rules: Partial<TrackSystemRules>, silent?: boolean) => {
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const targetTrack = currentTracks.find((t: Track) => t.id === trackId);
    const next = currentTracks.map((t: Track) => {
      if (t.id !== trackId) return t;
      const currentRules = t.systemRules || {
        earlyPreparation: true,
        atqiniHomeworkRequired: true,
        thursdayChallenges: true,
        customPlansAllowed: false,
        detailedWorkflowText: '',
        masteryGuide: {
          listenToReciterTimes: 3,
          reciteLookingTimes: 5,
          masteryRepetitionTimes: 20,
          minorRevisionAmount: 'آخر ٣ أوجه',
          tamkeenRevisionAmount: 'ربع حزب',
          pointsPerCondition: 2
        }
      };
      return {
        ...t,
        systemRules: {
          ...currentRules,
          ...rules,
          masteryGuide: {
            ...currentRules.masteryGuide,
            ...(rules.masteryGuide || {})
          }
        },
        updatedAt: new Date().toISOString()
      };
    });
    masterStateRef.current.tracks = next;
    setTracks(next);
    if (!silent) {
      const nextLogs = appendAuditEntry('update', 'track', `تحديث معايير ونظام العمل للمسار: ${targetTrack?.name || trackId}`, trackId);
      persistState({ tracks: next, auditLogs: nextLogs });
      showToast('تم تحديث نظام ومعايير المسار بنجاح ⚙️');
    } else {
      persistState({ tracks: next });
    }
  };

  const archiveTrack = async (id: string) => {
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const targetTrack = currentTracks.find((t: Track) => t.id === id);
    const next = currentTracks.map((t: Track) => t.id === id ? { ...t, isArchived: true, updatedAt: new Date().toISOString() } : t);
    masterStateRef.current.tracks = next;
    setTracks(next);
    const nextLogs = appendAuditEntry('archive', 'track', `أرشفة المسار: ${targetTrack?.name || id}`, id);
    persistState({ tracks: next, auditLogs: nextLogs });
    showToast('تمت أرشفة المسار بنجاح');
  };

  const restoreTrack = async (id: string) => {
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const targetTrack = currentTracks.find((t: Track) => t.id === id);
    const next = currentTracks.map((t: Track) => t.id === id ? { ...t, isArchived: false, updatedAt: new Date().toISOString() } : t);
    masterStateRef.current.tracks = next;
    setTracks(next);
    const nextLogs = appendAuditEntry('update', 'track', `استعادة المسار من الأرشيف: ${targetTrack?.name || id}`, id);
    persistState({ tracks: next, auditLogs: nextLogs });
    showToast('تمت استعادة المسار بنجاح');
  };

  const deleteTrack = async (id: string) => {
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const targetTrack = currentTracks.find((t: Track) => t.id === id);
    const next = currentTracks.filter((t: Track) => t.id !== id);
    masterStateRef.current.tracks = next;
    setTracks(next);
    const nextLogs = appendAuditEntry('delete', 'track', `حذف المسار نهائياً: ${targetTrack?.name || id}`, id);
    persistState({ tracks: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('tracks', id) });
    showToast(`تم حذف المسار "${targetTrack?.name || ''}" نهائياً من المقرأة بنجاح`);
  };

  const createCircle = async (circle: Partial<Circle>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentUsers = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
    const teacherObj = currentUsers.find((u: User) => u.id === circle.teacherId);
    const supervisorObj = currentUsers.find((u: User) => u.id === circle.supervisorId);
    const newCircle: Circle = {
      ...circle,
      id: circle.id || `c-${Date.now()}`,
      trackId: circle.trackId || (tracks[0]?.id ?? 't-1'),
      name: (circle.name || '').trim() || 'حلقة جديدة',
      icon: circle.icon || '📖',
      teacherId: circle.teacherId || '',
      teacherName: teacherObj ? teacherObj.name : (circle.teacherName || 'غير محدد'),
      supervisorId: circle.supervisorId || '',
      supervisorName: supervisorObj ? supervisorObj.name : (circle.supervisorName || 'غير محدد'),
      maxStudents: Number(circle.maxStudents) || 15,
      scheduleDays: Array.isArray(circle.scheduleDays) && circle.scheduleDays.length > 0
        ? circle.scheduleDays
        : ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
      startTime: circle.startTime || '16:00',
      endTime: circle.endTime || '18:00',
      earlyPrepCutoffTime: circle.earlyPrepCutoffTime || '15:45',
      isArchived: Boolean(circle.isArchived),
      createdAt: circle.createdAt || nowIso,
      updatedAt: nowIso
    };
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const next = [...currentCircles.filter((c: Circle) => c.id !== newCircle.id), newCircle];
    masterStateRef.current.circles = next;
    setCircles(next);

    // Sync assigned teacher/supervisor circleIds so the circle is linked bidirectionally
    let nextUsers = currentUsers;
    if (newCircle.teacherId || newCircle.supervisorId) {
      nextUsers = currentUsers.map((u: User) => {
        if (u.id === newCircle.teacherId || u.id === newCircle.supervisorId) {
          const updatedIds = Array.from(new Set([...(u.circleIds || []), newCircle.id]));
          return sanitizeStaffUserForFirestore({
            ...u,
            circleIds: updatedIds,
            assignedCircles: updatedIds,
            updatedAt: nowIso
          }) as User;
        }
        return u;
      });
      masterStateRef.current.users = nextUsers;
      setUsers(nextUsers);
    }

    // Ensure the circle is never in _deletedEntities.circles
    const nextDeleted = { ...(masterStateRef.current._deletedEntities || {}) };
    if (Array.isArray(nextDeleted.circles)) {
      nextDeleted.circles = nextDeleted.circles.filter((cid: string) => String(cid) !== String(newCircle.id));
    }
    masterStateRef.current._deletedEntities = nextDeleted;

    const nextLogs = appendAuditEntry('create', 'circle', `إضافة حلقة قرآنية جديدة: ${newCircle.name} (المعلمة: ${newCircle.teacherName})`, newCircle.id);
    persistState({
      circles: next,
      users: nextUsers,
      _deletedEntities: nextDeleted,
      auditLogs: nextLogs,
      _skipCloudPush: true
    });

    if (!isLocalDemoMode) {
      setCloudStatus('syncing');
      try {
        await pushStateToCloud({
          ...masterStateRef.current,
          _changedKeys: ['circles', 'users', '_deletedEntities', 'auditLogs']
        });
        hasPendingLocalChangesRef.current = false;
        setCloudStatus('connected');
        setLastSynced(new Date());
      } catch (err) {
        console.warn('Direct Firestore sync on createCircle notice:', err);
        setCloudStatus('error');
        setTimeout(() => {
          hasPendingLocalChangesRef.current = false;
        }, 2000);
      }
    } else {
      hasPendingLocalChangesRef.current = false;
    }
    showToast(`تمت إضافة الحلقة "${newCircle.name}" بنجاح`);
    return newCircle;
  };

  const updateCircle = async (id: string, circle: Partial<Circle>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentUsers = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
    const teacherObj = currentUsers.find((u: User) => u.id === circle.teacherId);
    const supervisorObj = currentUsers.find((u: User) => u.id === circle.supervisorId);
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const existingCircle = currentCircles.find((c: Circle) => c.id === id);
    const next = currentCircles.map((c: Circle) => {
      if (c.id !== id) return c;
      return {
        ...c,
        ...circle,
        teacherName: teacherObj ? teacherObj.name : (circle.teacherName || c.teacherName),
        supervisorName: supervisorObj ? supervisorObj.name : (circle.supervisorName || c.supervisorName),
        updatedAt: nowIso
      };
    });
    masterStateRef.current.circles = next;
    setCircles(next);

    let nextUsers = currentUsers;
    if (circle.teacherId !== undefined || circle.supervisorId !== undefined) {
      const updatedCircleObj = next.find((c: Circle) => c.id === id);
      nextUsers = currentUsers.map((u: User) => {
        const isAssignedTeacher = updatedCircleObj?.teacherId === u.id;
        const isAssignedSupervisor = updatedCircleObj?.supervisorId === u.id;
        const wasPreviousTeacher = existingCircle?.teacherId === u.id && !isAssignedTeacher;
        const wasPreviousSupervisor = existingCircle?.supervisorId === u.id && !isAssignedSupervisor;
        if (isAssignedTeacher || isAssignedSupervisor) {
          const updatedIds = Array.from(new Set([...(u.circleIds || []), id]));
          return sanitizeStaffUserForFirestore({
            ...u,
            circleIds: updatedIds,
            assignedCircles: updatedIds,
            updatedAt: nowIso
          }) as User;
        }
        if (wasPreviousTeacher || wasPreviousSupervisor) {
          const updatedIds = (u.circleIds || []).filter((cid: string) => cid !== id);
          return sanitizeStaffUserForFirestore({
            ...u,
            circleIds: updatedIds,
            assignedCircles: updatedIds,
            updatedAt: nowIso
          }) as User;
        }
        return u;
      });
      masterStateRef.current.users = nextUsers;
      setUsers(nextUsers);
    }

    const nextLogs = appendAuditEntry('update', 'circle', `تحديث بيانات الحلقة: ${circle.name || existingCircle?.name || id}`, id);
    persistState({
      circles: next,
      users: nextUsers,
      auditLogs: nextLogs,
      _skipCloudPush: true
    });

    if (!isLocalDemoMode) {
      setCloudStatus('syncing');
      try {
        await pushStateToCloud({
          ...masterStateRef.current,
          _changedKeys: ['circles', 'users', 'auditLogs']
        });
        hasPendingLocalChangesRef.current = false;
        setCloudStatus('connected');
        setLastSynced(new Date());
      } catch (err) {
        console.warn('Direct Firestore sync on updateCircle notice:', err);
        setCloudStatus('error');
        setTimeout(() => {
          hasPendingLocalChangesRef.current = false;
        }, 2000);
      }
    } else {
      hasPendingLocalChangesRef.current = false;
    }
    showToast('تم تحديث بيانات الحلقة بنجاح');
  };

  const archiveCircle = async (id: string) => {
    const nowIso = new Date().toISOString();
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const existingCircle = currentCircles.find((c: Circle) => c.id === id);
    const next = currentCircles.map((c: Circle) => c.id === id ? { ...c, isArchived: true, updatedAt: nowIso } : c);
    masterStateRef.current.circles = next;
    setCircles(next);

    // Automatically mark all students in this archived circle as archived
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const nextStudents = currentStudents.map((s: Student) =>
      s.circleId === id
        ? {
            ...s,
            status: 'archived' as const,
            archived: true,
            archivedAt: s.archivedAt || nowIso,
            archivedReason: s.archivedReason || `أرشفة حلقة (${existingCircle?.name || ''})`,
            updatedAt: nowIso
          }
        : s
    );
    masterStateRef.current.students = nextStudents;
    setStudents(nextStudents);

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_circles_local_v1', JSON.stringify(next));
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
      }
    } catch {}

    const nextLogs = appendAuditEntry('archive', 'circle', `أرشفة الحلقة وطالباتها: ${existingCircle?.name || id}`, id);
    persistState({ circles: next, students: nextStudents, auditLogs: nextLogs, _immediateSync: true });
    showToast('تمت أرشفة الحلقة ونقل طالباتها تلقائياً إلى قسم الطالبات المؤرشفات');
  };

  const cascadeArchiveCircle = async (id: string, options: CascadeArchiveCircleOptions) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const cascadeAll = options.cascadeAll !== false;

    const currentCircles: Circle[] = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const existingCircle = currentCircles.find(c => c.id === id);
    if (!existingCircle) return;

    const currentStudents: Student[] = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentPlans: MonthlyPlan[] = masterStateRef.current.monthlyPlans?.length ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const currentExams: MonthlyExam[] = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const currentAtqini: AtqiniAssignment[] = masterStateRef.current.atqiniAssignments?.length ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const currentChallenges: Challenge[] = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const currentDaily: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
      masterStateRef.current.dailyRecords || dailyRecords || []
    );
    const currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    const currentTracks: Track[] = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const currentSubs: StudentSubscription[] = masterStateRef.current.studentSubscriptions?.length
      ? masterStateRef.current.studentSubscriptions
      : studentSubscriptions;
    const currentStudentPlans: StudentMonthlyPlan[] = masterStateRef.current.studentPlans?.length
      ? masterStateRef.current.studentPlans
      : studentPlans;
    const currentUsers: User[] = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;

    const batchStartDateHijri = (options.batchArchive?.startDateHijri || options.startDateHijri || '').trim() || undefined;
    const batchEndDateHijri = (options.batchArchive?.endDateHijri || options.endDateHijri || '').trim() || undefined;
    const explicitCycleLabel = (
      options.batchArchive?.cycleLabel ||
      options.cycleLabel ||
      formatHijriDateRangeLabel(batchStartDateHijri, batchEndDateHijri) ||
      ''
    ).trim();

    const circleTrack = currentTracks.find(t => t.id === existingCircle.trackId);
    const isMishkatCircle = isMishkatTrack(circleTrack);
    const isSaqaaCircle = isSaqaaTrack(circleTrack);
    const shouldCreateBatch = options.batchArchive?.createBatchRecord ?? isMishkatCircle;

    const targets = computeCircleCascadeTargets(
      existingCircle,
      {
        ...options,
        cycleLabel: explicitCycleLabel || undefined,
        startDateHijri: batchStartDateHijri,
        endDateHijri: batchEndDateHijri,
        isMishkatCircle,
        isSaqaaCircle
      },
      {
        students: currentStudents,
        monthlyPlans: currentPlans,
        monthlyExams: currentExams,
        atqiniAssignments: currentAtqini,
        challenges: currentChallenges,
        dailyRecords: currentDaily,
        attendanceRecords: currentAtt
      }
    );

    const existingBatches = Array.isArray(baseSettings.mishkatBatches) ? baseSettings.mishkatBatches : [];
    const targetBatchName = (
      options.batchArchive?.batchName ||
      `دفعة ${targets.cycleLabel}`
    ).trim();
    const existingBatchMatch = shouldCreateBatch
      ? existingBatches.find(
          b =>
            b.status === 'archived' &&
            ((options.batchArchive?.batchName && b.name.trim() === targetBatchName) ||
              (!options.batchArchive?.batchName && b.cycleLabel.trim() === targets.cycleLabel.trim()))
        )
      : undefined;
    const resolvedBatchId = shouldCreateBatch
      ? (existingBatchMatch?.id || `batch-${Date.now()}`)
      : existingCircle.batchId;

    const studentIdsToArchive = new Set(targets.studentsToArchive.map(s => s.id));
    const planIdsToArchive = new Set(cascadeAll ? targets.plansToArchive.map(p => p.id) : []);
    const examIdsToArchive = new Set(cascadeAll ? targets.examsToArchive.map(e => e.id) : []);
    const atqiniIdsToArchive = new Set(cascadeAll ? targets.atqiniToArchive.map(a => a.id) : []);
    const challengeIdsToArchive = new Set(cascadeAll ? targets.challengesToArchive.map(ch => ch.id) : []);
    const dailyIdsToLock = new Set(cascadeAll ? targets.dailyRecordsToLock.map(r => r.id) : []);
    const attIdsToLock = new Set(cascadeAll ? targets.attendanceRecordsToLock.map(a => a.id) : []);

    const nextCircles = currentCircles.map(c =>
      c.id === id
        ? {
            ...c,
            isArchived: true,
            archivedAt: nowIso,
            archivedCycleLabel: targets.cycleLabel,
            ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
            archivedCascadeMeta: {
              hijriMonthName: targets.canonicalMonthName,
              hijriYear: String(targets.yearNum),
              cycleLabel: targets.cycleLabel,
              studentIds: Array.from(studentIdsToArchive),
              planIds: Array.from(planIdsToArchive),
              examIds: Array.from(examIdsToArchive),
              atqiniIds: Array.from(atqiniIdsToArchive),
              challengeIds: Array.from(challengeIdsToArchive),
              dailyRecordIds: Array.from(dailyIdsToLock),
              attendanceRecordIds: Array.from(attIdsToLock),
              archivedAt: nowIso
            },
            updatedAt: nowIso
          }
        : c
    );

    const nextStudents = currentStudents.map(s => {
      if (s.circleId !== id) return s;
      const needsArchive = studentIdsToArchive.has(s.id) || (s.status !== 'archived' && !s.archived);
      if (!needsArchive && !resolvedBatchId) return s;
      return {
        ...s,
        ...(needsArchive
          ? {
              status: 'archived' as const,
              archived: true,
              archivedAt: s.archivedAt || nowIso,
              archivedReason: s.archivedReason || `أرشفة حلقة (${existingCircle.name}) — ${targets.cycleLabel}`
            }
          : {}),
        ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
        updatedAt: nowIso
      };
    });

    const nextPlans = cascadeAll
      ? currentPlans.map(p =>
          planIdsToArchive.has(p.id)
            ? {
                ...p,
                status: 'archived' as const,
                isArchived: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel,
                ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
                updatedAt: nowIso
              }
            : p
        )
      : currentPlans;

    const nextExams = cascadeAll
      ? currentExams.map(ex =>
          examIdsToArchive.has(ex.id)
            ? {
                ...ex,
                archived: true,
                isArchived: true,
                archivedManually: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel,
                ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
                updatedAt: nowIso
              }
            : ex
        )
      : currentExams;

    const nextAtqini = cascadeAll
      ? currentAtqini.map(a =>
          atqiniIdsToArchive.has(a.id)
            ? {
                ...a,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel,
                ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
                updatedAt: nowIso
              }
            : a
        )
      : currentAtqini;

    const nextChallenges = cascadeAll
      ? currentChallenges.map(ch =>
          challengeIdsToArchive.has(ch.id)
            ? {
                ...ch,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel,
                ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
                updatedAt: nowIso
              }
            : ch
        )
      : currentChallenges;

    const nextDaily = cascadeAll
      ? currentDaily.map(r =>
          dailyIdsToLock.has(r.id)
            ? {
                ...r,
                isArchived: true,
                isLocked: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel
              }
            : r
        )
      : currentDaily;

    const nextAtt = cascadeAll
      ? currentAtt.map(a =>
          attIdsToLock.has(a.id)
            ? {
                ...a,
                isArchived: true,
                isLocked: true,
                archivedAt: nowIso,
                archivedByCircleId: id,
                archivedCycleLabel: targets.cycleLabel
              }
            : a
        )
      : currentAtt;

    let nextSettings: InstitutionSettings | undefined;
    if (shouldCreateBatch && resolvedBatchId) {
      const mergedCircleIds = Array.from(new Set([...(existingBatchMatch?.circleIds || []), id]));
      const mergedCircleIdSet = new Set(mergedCircleIds);
      const batchStudentsList = nextStudents.filter(s => mergedCircleIdSet.has(s.circleId));
      const knownCustom = isExplicitCustomCycleSpan(targets.cycleLabel) ? [targets.cycleLabel] : undefined;
      const cycleCfg = { ...DEFAULT_MISHKAT_CYCLE_CONFIG, ...(baseSettings.mishkatCycleConfig || {}) };
      const existingSnapMap = new Map<string, MishkatBatchStudentSnapshot>();
      (existingBatchMatch?.studentsSnapshot || []).forEach(ss => existingSnapMap.set(ss.studentId, ss));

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
      let withdrawnCount = 0;
      let scoreSum = 0;
      let scoreCount = 0;
      let attSum = 0;
      let attCount = 0;
      let planSum = 0;
      let planCount = 0;

      const studentsSnapshot: MishkatBatchStudentSnapshot[] = batchStudentsList.map(st => {
        const prevSnap = existingSnapMap.get(st.id);
        const manualCat = existingBatchMatch?.manualStudentCategories?.[st.id];
        const wasIndividuallyArchivedBeforeCircle = Boolean(
          st.archivedReason && !st.archivedReason.includes('أرشفة حلقة')
        );
        const category =
          manualCat ||
          prevSnap?.batchCategory ||
          (wasIndividuallyArchivedBeforeCircle ? 'withdrawn' : 'continuing');
        const isWithdrawn = category === 'withdrawn';
        if (category === 'withdrawn') withdrawnCount++;
        else if (category === 'new') newCount++;
        else continuingCount++;

        const score = allStudentScores[st.id];
        const finalPercentage = Math.round(score?.finalPercentage ?? prevSnap?.finalPercentage ?? 0);
        const attendanceRate = Math.round(score?.attendanceRate ?? prevSnap?.attendanceRate ?? 0);
        const sp = currentStudentPlans.find(p => p.studentId === st.id);
        const targetPages =
          (sp?.newMemorization?.targetPages || 0) +
          (sp?.minorRevision?.enabled !== false ? (sp?.minorRevision?.targetPages || 0) : 0) +
          (sp?.tamkeenRevision?.enabled !== false ? (sp?.tamkeenRevision?.targetPages || 0) : 0);
        const donePages = (score?.newMemorizationPagesDone || 0) + (score?.revisionPagesDone || 0);
        const planCompletionPercent =
          targetPages > 0
            ? Math.min(100, Math.round((donePages / targetPages) * 100))
            : prevSnap?.planCompletionPercent ?? finalPercentage;

        if (finalPercentage > 0) {
          scoreSum += finalPercentage;
          scoreCount++;
        }
        if (attendanceRate > 0) {
          attSum += attendanceRate;
          attCount++;
        }
        planSum += planCompletionPercent;
        planCount++;

        const manualPay = existingBatchMatch?.manualStudentPayments?.[st.id];
        const sub = deduplicateSubscriptionsByCycle(
          currentSubs.filter(s => s.studentId === st.id),
          targets.cycleLabel,
          targets.cycleLabel,
          targets.yearNum,
          knownCustom
        )[0];
        const defaultFee = existingBatchMatch?.customDefaultFee ?? resolveMishkatCycleFee(st.joinDate || st.createdAt, cycleCfg, 50).amount;
        const paymentStatus: PaymentStatus =
          manualPay?.paymentStatus || sub?.status || prevSnap?.paymentStatus || 'pending';
        const isExempt = paymentStatus === 'exempt' || (!manualPay && sub?.paymentMethod === 'exempt');
        const isCancelled = paymentStatus === 'cancelled_before_start';
        const requiredAmount = isCancelled
          ? 0
          : manualPay?.requiredAmount ?? sub?.requiredAmount ?? prevSnap?.requiredAmount ?? defaultFee;
        const paidAmount =
          isExempt || isCancelled
            ? 0
            : manualPay?.paidAmount ?? sub?.paidAmount ?? prevSnap?.paidAmount ?? 0;

        if (isWithdrawn) withdrawnCollectedAmount += paidAmount;
        if (isExempt) {
          exemptCount++;
        } else if (!isCancelled) {
          const isWithdrawnUnpaid = paymentStatus === 'withdrawn_unpaid';
          const isPaid = !isWithdrawnUnpaid && (paymentStatus === 'paid' || (paidAmount >= requiredAmount && requiredAmount > 0));
          const remaining = isPaid ? 0 : Math.max(0, requiredAmount - paidAmount);
          totalExpected += requiredAmount;
          totalCollected += paidAmount;
          totalRemaining += remaining;
          if (isPaid) paidCount++;
          else {
            pendingCount++;
            if (!isWithdrawnUnpaid && (paymentStatus === 'partial' || (paidAmount > 0 && paidAmount < requiredAmount))) {
              partialCount++;
            }
          }
        }

        const cObj = nextCircles.find(cc => cc.id === st.circleId);
        return {
          studentId: st.id,
          name: st.name,
          code: st.code,
          circleId: st.circleId,
          circleName: cObj?.name || existingCircle.name,
          status: st.status,
          withdrawnMidCycle: isWithdrawn,
          batchCategory: category,
          finalPercentage,
          attendanceRate,
          planCompletionPercent,
          requiredAmount,
          paidAmount,
          paymentStatus
        };
      });

      const circlesSummary: MishkatBatchCircleSummary[] = mergedCircleIds
        .map((cid): MishkatBatchCircleSummary | null => {
          const cObj = nextCircles.find(cc => cc.id === cid);
          if (!cObj) return null;
          const cStuds = studentsSnapshot.filter(s => s.circleId === cid);
          const teacherName = currentUsers.find(u => u.id === cObj.teacherId)?.name || cObj.teacherName || '';
          const scored = cStuds.filter(s => s.finalPercentage > 0);
          const atted = cStuds.filter(s => s.attendanceRate > 0);
          return {
            circleId: cid,
            circleName: cObj.name,
            teacherName,
            studentCount: cStuds.length,
            withdrawnCount: cStuds.filter(s => s.batchCategory === 'withdrawn' || s.withdrawnMidCycle).length,
            avgScorePercent: scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b.finalPercentage, 0) / scored.length) : 0,
            avgAttendanceRate: atted.length > 0 ? Math.round(atted.reduce((a, b) => a + b.attendanceRate, 0) / atted.length) : 0
          };
        })
        .filter((x): x is MishkatBatchCircleSummary => x !== null);

      const currentChallengeSubs: StudentChallengeSubmission[] =
        masterStateRef.current.studentChallengeSubmissions?.length
          ? masterStateRef.current.studentChallengeSubmissions
          : studentChallengeSubmissions;
      const currentAtqiniSubs: StudentAtqiniSubmission[] =
        masterStateRef.current.studentAtqiniSubmissions?.length
          ? masterStateRef.current.studentAtqiniSubmissions
          : studentAtqiniSubmissions;
      const currentExamResults: StudentExamResult[] =
        masterStateRef.current.studentExamResults?.length
          ? masterStateRef.current.studentExamResults
          : studentExamResults;

      const mergedChallengeIds = Array.from(
        new Set([...(existingBatchMatch?.challengeIds || []), ...Array.from(challengeIdsToArchive)])
      );
      const mergedAtqiniIds = Array.from(
        new Set([...(existingBatchMatch?.atqiniIds || []), ...Array.from(atqiniIdsToArchive)])
      );
      const mergedExamIds = Array.from(
        new Set([...(existingBatchMatch?.examIds || []), ...Array.from(examIdsToArchive)])
      );

      const cycleSnapshots = buildBatchCycleSnapshots({
        trackId: existingCircle.trackId,
        circleIds: mergedCircleIds,
        studentIds: studentsSnapshot.map(s => s.studentId),
        circles: nextCircles,
        students: nextStudents,
        challenges: nextChallenges,
        studentChallengeSubmissions: currentChallengeSubs,
        atqiniAssignments: nextAtqini,
        studentAtqiniSubmissions: currentAtqiniSubs,
        monthlyExams: nextExams,
        studentExamResults: currentExamResults,
        dailyRecords: nextDaily,
        attendanceRecords: nextAtt,
        ...(mergedChallengeIds.length > 0 ? { targetChallengeIds: mergedChallengeIds } : {}),
        ...(mergedAtqiniIds.length > 0 ? { targetAtqiniIds: mergedAtqiniIds } : {}),
        ...(mergedExamIds.length > 0 ? { targetExamIds: mergedExamIds } : {})
      });

      const newBatchRecord: MishkatBatchRecord = {
        ...(existingBatchMatch || {}),
        id: resolvedBatchId,
        name: targetBatchName,
        themeIcon: options.batchArchive?.themeIcon || existingBatchMatch?.themeIcon || '🌙',
        accentColor: options.batchArchive?.accentColor || existingBatchMatch?.accentColor || '#6D4C41',
        cycleLabel: targets.cycleLabel,
        ...(batchStartDateHijri || existingBatchMatch?.startDateHijri
          ? { startDateHijri: batchStartDateHijri || existingBatchMatch?.startDateHijri }
          : {}),
        ...(batchEndDateHijri || existingBatchMatch?.endDateHijri
          ? { endDateHijri: batchEndDateHijri || existingBatchMatch?.endDateHijri }
          : {}),
        status: 'archived',
        isAutoDerived: false,
        hasExplicitCircleSelection: true,
        initialStudentCount: studentsSnapshot.length,
        activeStudentCount: continuingCount + newCount,
        continuingStudentCount: continuingCount,
        newStudentCount: newCount,
        withdrawnCount,
        circleIds: mergedCircleIds,
        studentIds: studentsSnapshot.map(s => s.studentId),
        planIds: Array.from(new Set([...(existingBatchMatch?.planIds || []), ...Array.from(planIdsToArchive)])),
        challengeIds: cycleSnapshots.challengeIds,
        atqiniIds: cycleSnapshots.atqiniIds,
        examIds: cycleSnapshots.examIds,
        circlesSummary,
        studentsSnapshot,
        challengesSnapshot: cycleSnapshots.challengesSnapshot,
        atqiniSnapshot: cycleSnapshots.atqiniSnapshot,
        examsSnapshot: cycleSnapshots.examsSnapshot,
        archivedChallenges: cycleSnapshots.archivedChallenges,
        archivedTajweed: cycleSnapshots.archivedTajweed,
        archivedExams: cycleSnapshots.archivedExams,
        attendanceStatsSnapshot: cycleSnapshots.attendanceStatsSnapshot,
        recitationStatsSnapshot: cycleSnapshots.recitationStatsSnapshot,
        financialSummary: {
          totalExpected,
          totalCollected,
          totalRemaining,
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
        createdAt: existingBatchMatch?.createdAt || nowIso,
        closedAt: existingBatchMatch?.closedAt || nowIso,
        updatedAt: nowIso
      };

      const nextBatches = [
        newBatchRecord,
        ...existingBatches.filter(b => b.id !== resolvedBatchId)
      ];
      writeLocalMishkatBatches(nextBatches);
      nextSettings = {
        ...baseSettings,
        mishkatBatches: nextBatches
      };
      masterStateRef.current.settings = nextSettings;
      setSettings(nextSettings);
    }

    masterStateRef.current.circles = nextCircles;
    masterStateRef.current.students = nextStudents;
    setCircles(nextCircles);
    setStudents(nextStudents);

    if (cascadeAll) {
      masterStateRef.current.monthlyPlans = nextPlans;
      masterStateRef.current.monthlyExams = nextExams;
      masterStateRef.current.atqiniAssignments = nextAtqini;
      masterStateRef.current.challenges = nextChallenges;
      masterStateRef.current.dailyRecords = nextDaily;
      masterStateRef.current.attendanceRecords = nextAtt;
      setMonthlyPlans(nextPlans);
      setMonthlyExams(nextExams);
      setAtqiniAssignments(nextAtqini);
      setChallenges(nextChallenges);
      setDailyRecords(nextDaily);
      setAttendanceRecords(nextAtt);
    }

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_circles_local_v1', JSON.stringify(nextCircles));
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
        if (cascadeAll) {
          localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(nextPlans));
          localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
          localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(nextAtqini));
          localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(nextChallenges));
          localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(nextDaily));
          localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
        }
      }
    } catch {}

    const summaryParts = [
      `طالبات: ${studentIdsToArchive.size}`,
      ...(cascadeAll
        ? [
            `خطط: ${planIdsToArchive.size}`,
            `اختبارات: ${examIdsToArchive.size}`,
            `أتقني: ${atqiniIdsToArchive.size}`,
            `تحديات: ${challengeIdsToArchive.size}`,
            `سجلات مقفلة: ${dailyIdsToLock.size + attIdsToLock.size}`
          ]
        : [])
    ].join(' • ');

    const nextLogs = appendAuditEntry(
      'archive',
      'circle',
      cascadeAll
        ? `أرشفة شاملة للحلقة (${existingCircle.name}) وإغلاق دورة ${targets.cycleLabel} (${summaryParts})`
        : `أرشفة الحلقة وطالباتها: ${existingCircle.name}`,
      id
    );

    persistState({
      circles: nextCircles,
      students: nextStudents,
      ...(nextSettings ? { settings: nextSettings } : {}),
      ...(cascadeAll
        ? {
            monthlyPlans: nextPlans,
            monthlyExams: nextExams,
            atqiniAssignments: nextAtqini,
            challenges: nextChallenges,
            dailyRecords: nextDaily,
            attendanceRecords: nextAtt
          }
        : {}),
      auditLogs: nextLogs,
      _immediateSync: true
    });

    showToast(
      shouldCreateBatch
        ? `تمت أرشفة حلقة «${existingCircle.name}» وحفظها في قسم «الدفعات» (${targetBatchName}) مع إخفائها من القوائم النشطة ✅`
        : cascadeAll
        ? `تمت الأرشفة الشاملة لحلقة «${existingCircle.name}» وإغلاق ${targets.cycleLabel} مع حفظ كافة السجلات والدرجات`
        : 'تمت أرشفة الحلقة ونقل طالباتها تلقائياً إلى قسم الطالبات المؤرشفات'
    );
  };

  const cascadeRestoreCircle = async (id: string, options?: { restoreLinked?: boolean }) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const restoreLinked = options?.restoreLinked !== false;

    const currentCircles: Circle[] = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const existingCircle = currentCircles.find(c => c.id === id);
    if (!existingCircle) return;
    const meta = existingCircle.archivedCascadeMeta;
    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;
    const existingBatches = Array.isArray(baseSettings.mishkatBatches) ? baseSettings.mishkatBatches : [];
    const archivedBatchIds = new Set(
      existingBatches.filter(b => b.status === 'archived').map(b => b.id)
    );
    const circlePrevBatchId = existingCircle.batchId;

    const nextCircles = currentCircles.map(c => {
      if (c.id !== id) return c;
      const restoredCircle: Circle = {
        ...c,
        isArchived: false,
        updatedAt: nowIso
      };
      delete restoredCircle.archivedAt;
      delete restoredCircle.archivedCycleLabel;
      delete restoredCircle.archivedCascadeMeta;
      delete restoredCircle.batchId;
      return restoredCircle;
    });

    const currentStudents: Student[] = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const metaStudentIds = new Set(meta?.studentIds || []);
    const shouldUseMetaStudents = metaStudentIds.size > 0;
    const circleStudentIds = new Set(
      currentStudents.filter(s => s.circleId === id).map(s => s.id)
    );

    const nextStudents = currentStudents.map(s => {
      if (s.circleId !== id) return s;
      const reason = s.archivedReason || '';
      const wasArchivedByCircleOrBatch =
        !shouldUseMetaStudents ||
        metaStudentIds.has(s.id) ||
        reason.includes('أرشفة حلقة') ||
        reason.includes('أرشفة الحلقة') ||
        reason.includes('أرشفة') ||
        !reason ||
        Boolean(circlePrevBatchId && s.batchId === circlePrevBatchId && !isAbsenceArchiveReason(reason));

      if (!wasArchivedByCircleOrBatch && s.status !== 'active') {
        return s;
      }

      const restoredStudent: Student = {
        ...s,
        status: 'active' as const,
        archived: false,
        updatedAt: nowIso
      };
      delete restoredStudent.archivedAt;
      delete restoredStudent.archivedReason;
      if (
        restoredStudent.batchId &&
        (restoredStudent.batchId === circlePrevBatchId || archivedBatchIds.has(restoredStudent.batchId))
      ) {
        delete restoredStudent.batchId;
      }
      return restoredStudent;
    });

    const currentPlans: MonthlyPlan[] = masterStateRef.current.monthlyPlans?.length ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const currentExams: MonthlyExam[] = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const currentAtqini: AtqiniAssignment[] = masterStateRef.current.atqiniAssignments?.length ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const currentChallenges: Challenge[] = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const currentDaily: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
      masterStateRef.current.dailyRecords || dailyRecords || []
    );
    const currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    const metaPlanIds = new Set(meta?.planIds || []);
    const metaExamIds = new Set(meta?.examIds || []);
    const metaAtqiniIds = new Set(meta?.atqiniIds || []);
    const metaChallengeIds = new Set(meta?.challengeIds || []);
    const metaDailyIds = new Set(meta?.dailyRecordIds || []);
    const metaAttIds = new Set(meta?.attendanceRecordIds || []);

    const nextPlans = restoreLinked
      ? currentPlans.map(p => {
          const matchesBatchPlan = Boolean(
            circlePrevBatchId &&
              p.batchId === circlePrevBatchId &&
              (!p.circleId || p.circleId === id)
          );
          if (!metaPlanIds.has(p.id) && p.archivedByCircleId !== id && !matchesBatchPlan) {
            return p;
          }
          const restoredPlan: MonthlyPlan = {
            ...p,
            status: 'active' as const,
            isArchived: false,
            updatedAt: nowIso
          };
          delete restoredPlan.archivedAt;
          delete restoredPlan.archivedByCircleId;
          delete restoredPlan.archivedCycleLabel;
          if (
            restoredPlan.batchId &&
            (restoredPlan.batchId === circlePrevBatchId || archivedBatchIds.has(restoredPlan.batchId))
          ) {
            delete restoredPlan.batchId;
          }
          return restoredPlan;
        })
      : currentPlans;

    const nextExams = restoreLinked
      ? currentExams.map(ex => {
          const matchesBatchExam = Boolean(circlePrevBatchId && ex.batchId === circlePrevBatchId);
          if (!metaExamIds.has(ex.id) && ex.archivedByCircleId !== id && !matchesBatchExam) return ex;
          const restoredExam: MonthlyExam = {
            ...ex,
            isArchived: false,
            updatedAt: nowIso
          };
          delete restoredExam.archivedAt;
          delete restoredExam.archivedByCircleId;
          delete restoredExam.archivedCycleLabel;
          if (
            restoredExam.batchId &&
            (restoredExam.batchId === circlePrevBatchId || archivedBatchIds.has(restoredExam.batchId))
          ) {
            delete restoredExam.batchId;
          }
          return restoredExam;
        })
      : currentExams;

    const nextAtqini = restoreLinked
      ? currentAtqini.map(a => {
          const matchesBatchAtqini = Boolean(circlePrevBatchId && a.batchId === circlePrevBatchId);
          if (!metaAtqiniIds.has(a.id) && a.archivedByCircleId !== id && !matchesBatchAtqini) return a;
          const restoredAtqini: AtqiniAssignment = {
            ...a,
            status: 'active' as const,
            archived: false,
            isArchived: false,
            updatedAt: nowIso
          };
          delete restoredAtqini.archivedAt;
          delete restoredAtqini.archivedByCircleId;
          delete restoredAtqini.archivedCycleLabel;
          if (
            restoredAtqini.batchId &&
            (restoredAtqini.batchId === circlePrevBatchId || archivedBatchIds.has(restoredAtqini.batchId))
          ) {
            delete restoredAtqini.batchId;
          }
          return restoredAtqini;
        })
      : currentAtqini;

    const nextChallenges = restoreLinked
      ? currentChallenges.map(ch => {
          const matchesBatchChallenge = Boolean(circlePrevBatchId && ch.batchId === circlePrevBatchId);
          if (!metaChallengeIds.has(ch.id) && ch.archivedByCircleId !== id && !matchesBatchChallenge) return ch;
          const restoredChallenge: Challenge = {
            ...ch,
            status: 'active' as const,
            isArchived: false,
            updatedAt: nowIso
          };
          delete restoredChallenge.archivedAt;
          delete restoredChallenge.archivedByCircleId;
          delete restoredChallenge.archivedCycleLabel;
          if (
            restoredChallenge.batchId &&
            (restoredChallenge.batchId === circlePrevBatchId || archivedBatchIds.has(restoredChallenge.batchId))
          ) {
            delete restoredChallenge.batchId;
          }
          return restoredChallenge;
        })
      : currentChallenges;

    const nextDaily = restoreLinked
      ? currentDaily.map(r => {
          const matchesCycleLog = Boolean(
            existingCircle.archivedCycleLabel &&
              r.archivedCycleLabel === existingCircle.archivedCycleLabel &&
              (r.circleId === id || circleStudentIds.has(r.studentId))
          );
          if (!metaDailyIds.has(r.id) && r.archivedByCircleId !== id && !matchesCycleLog) {
            return r;
          }
          const restoredRec: DailyRecord = {
            ...r,
            isArchived: false,
            isLocked: false
          };
          delete restoredRec.archivedAt;
          delete restoredRec.archivedByCircleId;
          delete restoredRec.archivedCycleLabel;
          return restoredRec;
        })
      : currentDaily;

    const nextAtt = restoreLinked
      ? currentAtt.map(a => {
          const matchesCycleAtt = Boolean(
            existingCircle.archivedCycleLabel &&
              a.archivedCycleLabel === existingCircle.archivedCycleLabel &&
              (a.circleId === id || circleStudentIds.has(a.studentId))
          );
          if (!metaAttIds.has(a.id) && a.archivedByCircleId !== id && !matchesCycleAtt) {
            return a;
          }
          const restoredAtt: AttendanceRecord = {
            ...a,
            isArchived: false,
            isLocked: false
          };
          delete restoredAtt.archivedAt;
          delete restoredAtt.archivedByCircleId;
          delete restoredAtt.archivedCycleLabel;
          return restoredAtt;
        })
      : currentAtt;

    // If an active batch uses explicit circle selection, include the restored circle without touching archived batch snapshots
    let nextSettings: InstitutionSettings | undefined;
    const explicitActiveBatch = existingBatches.find(
      b => b.status === 'active' && b.hasExplicitCircleSelection
    );
    if (explicitActiveBatch && !(explicitActiveBatch.circleIds || []).includes(id)) {
      const updatedBatches = existingBatches.map(b =>
        b.id === explicitActiveBatch.id
          ? {
              ...b,
              circleIds: Array.from(new Set([...(b.circleIds || []), id])),
              updatedAt: nowIso
            }
          : b
      );
      writeLocalMishkatBatches(updatedBatches);
      nextSettings = {
        ...baseSettings,
        mishkatBatches: updatedBatches
      };
      masterStateRef.current.settings = nextSettings;
      setSettings(nextSettings);
    }

    masterStateRef.current.circles = nextCircles;
    masterStateRef.current.students = nextStudents;
    setCircles(nextCircles);
    setStudents(nextStudents);

    if (restoreLinked) {
      masterStateRef.current.monthlyPlans = nextPlans;
      masterStateRef.current.monthlyExams = nextExams;
      masterStateRef.current.atqiniAssignments = nextAtqini;
      masterStateRef.current.challenges = nextChallenges;
      masterStateRef.current.dailyRecords = nextDaily;
      masterStateRef.current.attendanceRecords = nextAtt;
      setMonthlyPlans(nextPlans);
      setMonthlyExams(nextExams);
      setAtqiniAssignments(nextAtqini);
      setChallenges(nextChallenges);
      setDailyRecords(nextDaily);
      setAttendanceRecords(nextAtt);
    }

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_circles_local_v1', JSON.stringify(nextCircles));
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
        if (restoreLinked) {
          localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(nextPlans));
          localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
          localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(nextAtqini));
          localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(nextChallenges));
          localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(nextDaily));
          localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
        }
      }
    } catch {}

    const nextLogs = appendAuditEntry(
      'update',
      'circle',
      restoreLinked
        ? `استعادة شاملة للحلقة وطالباتها وكافة سجلاتها وخططها: ${existingCircle.name}`
        : `استعادة الحلقة وطالباتها من الأرشيف: ${existingCircle.name}`,
      id
    );

    persistState({
      circles: nextCircles,
      students: nextStudents,
      ...(nextSettings ? { settings: nextSettings } : {}),
      ...(restoreLinked
        ? {
            monthlyPlans: nextPlans,
            monthlyExams: nextExams,
            atqiniAssignments: nextAtqini,
            challenges: nextChallenges,
            dailyRecords: nextDaily,
            attendanceRecords: nextAtt
          }
        : {}),
      auditLogs: nextLogs,
      _immediateSync: true
    });

    showToast(
      restoreLinked
        ? `تمت الاستعادة الشاملة لحلقة «${existingCircle.name}» وطالباتها وخططها وسجلاتها بنجاح ✅`
        : `تمت استعادة حلقة «${existingCircle.name}» وطالباتها إلى القائمة النشطة بنجاح ✅`
    );
  };

  const restoreCircle = async (id: string) => {
    await cascadeRestoreCircle(id, { restoreLinked: true });
  };

  const deleteCircle = async (id: string) => {
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const circleToDelete = currentCircles.find((c: Circle) => c.id === id);
    const next = currentCircles.filter((c: Circle) => c.id !== id);
    masterStateRef.current.circles = next;
    setCircles(next);
    const nextLogs = appendAuditEntry('delete', 'circle', `حذف الحلقة نهائياً: ${circleToDelete?.name || id}`, id);
    persistState({ circles: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('circles', id) });
    showToast(`تم حذف الحلقة "${circleToDelete?.name || ''}" نهائياً من المقرأة بنجاح`);
  };

  const createStudent = async (student: Partial<Student>) => {
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const currentTracks: Track[] = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const circle = currentCircles.find((c: Circle) => c.id === student.circleId);
    const currentHijri = getHijriParts();
    const defaultJoinHijri = `${currentHijri.year}-${String(currentHijri.month).padStart(2, '0')}-${String(currentHijri.day).padStart(2, '0')}`;
    const newStudent: Student = {
      id: student.id || `s-${Date.now()}`,
      code: student.code || `GH-${Math.floor(100 + Math.random() * 900)}`,
      name: student.name || 'طالبة جديدة',
      phone: student.phone || '',
      email: student.email || '',
      joinDate: student.joinDate || defaultJoinHijri,
      status: student.status || 'active',
      trackId: student.trackId || circle?.trackId || (currentTracks[0]?.id ?? 't-1'),
      circleId: student.circleId || circles[0]?.id || '',
      partnerStudentId: student.partnerStudentId,
      partnerStudentName: student.partnerStudentName,
      notes: student.notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...student
    };
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const next = [...currentStudents.filter((s: Student) => s.id !== newStudent.id), newStudent];
    masterStateRef.current.students = next;
    setStudents(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(next));
      }
    } catch {}

    // إذا كان التسعير التلقائي مفعلاً على مسار سقاء الغيم / الدفعات المرنة، يتم اعتماد رسوم التسجيل تلقائياً حسب اليوم الهجري
    let updatedSubsPayload: StudentSubscription[] | undefined;
    const targetTrack = currentTracks.find((t: Track) => t.id === newStudent.trackId);
    if (isSaqaaTrack(targetTrack) && targetTrack?.subscriptionFee?.autoPricing?.enabled) {
      const regHijriDay = extractHijriDayFromInput(student.joinDate || currentHijri.day);
      const resolvedFee = resolveTrackSubscriptionFee(
        targetTrack,
        regHijriDay,
        settings?.defaultSubscriptionFee ?? 150
      );
      const activeYear = currentHijri.year >= 1448 ? currentHijri.year : 1448;
      const activeMonthIdx = currentHijri.month >= 1 && currentHijri.month <= 12 ? currentHijri.month : 6;
      const fallbackMonth = `${CANONICAL_HIJRI_MONTHS[activeMonthIdx - 1]} ${activeYear}هـ`;
      const customSpan = (
        targetTrack.subscriptionFee?.customCycleSpan ||
        targetTrack.subscriptionFee?.autoPricing?.customCycleSpan ||
        ''
      ).trim();
      const cycleMonth =
        customSpan ||
        (settings?.currentHijriMonth
          ? normalizeHijriCycleLabel(settings.currentHijriMonth, activeYear)
          : fallbackMonth);

      const currentSubs: StudentSubscription[] =
        masterStateRef.current.studentSubscriptions || studentSubscriptions || [];
      const alreadyExists = currentSubs.some(
        s => s.studentId === newStudent.id && s.cycleMonth === cycleMonth
      );
      if (!alreadyExists) {
        const autoSub: StudentSubscription = {
          id: `sub_${newStudent.id}_${cycleMonth.replace(/\s+/g, '_')}`,
          studentId: newStudent.id,
          trackId: newStudent.trackId,
          cycleMonth,
          requiredAmount: resolvedFee.amount,
          paidAmount: 0,
          status: 'pending',
          paymentMethod: 'bank_transfer',
          paymentDate: getTodayISO(),
          receiptNumber: '',
          signatureUrl: '',
          notes: `تسعير تلقائي (${resolvedFee.label})`,
          updatedAt: new Date().toISOString()
        };
        const nextSubs = [...currentSubs, autoSub];
        masterStateRef.current.studentSubscriptions = nextSubs;
        setStudentSubscriptions(nextSubs);
        updatedSubsPayload = nextSubs;
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('ghaith_subscriptions_local_v1', JSON.stringify(nextSubs));
          }
        } catch {}
      }
    }

    const nextLogs = appendAuditEntry(
      'create',
      'student',
      `تسجيل طالبة جديدة: ${newStudent.name}${circle ? ` في ${circle.name}` : ''}`,
      newStudent.id
    );
    persistState({
      students: next,
      ...(updatedSubsPayload ? { studentSubscriptions: updatedSubsPayload } : {}),
      auditLogs: nextLogs,
      _immediateSync: true
    });
    showToast(`تم تسجيل الطالبة "${newStudent.name}" بنجاح`);
    return newStudent;
  };

  const updateStudent = async (id: string, student: Partial<Student>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const existingStudent = currentStudents.find((s: Student) => s.id === id);
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const archivedBatchIds = new Set(
      (masterStateRef.current.settings?.mishkatBatches || settings?.mishkatBatches || [])
        .filter((b: MishkatBatchRecord) => b.status === 'archived')
        .map((b: MishkatBatchRecord) => b.id)
    );
    const next = currentStudents.map((s: Student) => {
      if (s.id !== id) return s;
      const merged = { ...s, ...student, updatedAt: nowIso };
      const targetCircle = currentCircles.find((c: Circle) => c.id === merged.circleId);
      if (merged.status === 'active' && !merged.archived && targetCircle && !targetCircle.isArchived && merged.batchId && archivedBatchIds.has(merged.batchId)) {
        delete merged.batchId;
      }
      return merged;
    });
    masterStateRef.current.students = next;
    setStudents(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry(
      'update',
      'student',
      `تحديث بيانات وملف الطالبة: ${student.name || existingStudent?.name || id}`,
      id
    );
    persistState({ students: next, auditLogs: nextLogs, _immediateSync: true });
    showToast('تم تحديث ملف الطالبة بنجاح');
  };

  const archiveStudent = async (id: string, reason?: string) => {
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const existingStudent = currentStudents.find((s: Student) => s.id === id);
    const nowIso = new Date().toISOString();
    const archiveNote = reason || 'تجاوزت حد الغياب بدون عذر (منقطعة)';
    const isAbsenceArchive = isAbsenceArchiveReason(archiveNote);
    const next = currentStudents.map((s: Student) =>
      s.id === id
        ? {
            ...s,
            status: 'archived' as const,
            archived: true,
            archivedAt: nowIso,
            archivedReason: archiveNote,
            ...(isAbsenceArchive
              ? {
                  absenceWarningHistory: true,
                  absenceWarningReason: s.absenceWarningReason || archiveNote,
                  absenceWarningRecordedAt: s.absenceWarningRecordedAt || nowIso
                }
              : {}),
            updatedAt: nowIso
          }
        : s
    );
    masterStateRef.current.students = next;
    setStudents(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry(
      'archive',
      'student',
      `نقل الطالبة إلى قسم المؤرشفات: ${existingStudent?.name || id} (${archiveNote})`,
      id
    );
    persistState({ students: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تم نقل الطالبة "${existingStudent?.name || ''}" إلى قسم المؤرشفات مع حفظ كامل سجلاتها 📁`);
  };

  const restoreStudent = async (id: string) => {
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const existingStudent = currentStudents.find((s: Student) => s.id === id);
    const nowIso = new Date().toISOString();

    // If the student's current circle is archived, place her in an active circle of the same track (or any active circle)
    const studentCircle = currentCircles.find((c: Circle) => c.id === existingStudent?.circleId);
    let targetCircleId = existingStudent?.circleId || '';
    let targetTrackId = existingStudent?.trackId || '';
    if (studentCircle?.isArchived) {
      const activeCircleInTrack = currentCircles.find(
        (c: Circle) => !c.isArchived && c.trackId === existingStudent?.trackId
      );
      const anyActiveCircle = currentCircles.find((c: Circle) => !c.isArchived);
      const fallbackActive = activeCircleInTrack || anyActiveCircle;
      if (fallbackActive) {
        targetCircleId = fallbackActive.id;
        targetTrackId = fallbackActive.trackId || targetTrackId;
      }
    }

    // Check historical absence counts WITHOUT modifying or clearing any attendance records
    const currentAtt = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );
    const isFridayDate = (iso?: string): boolean => {
      if (!iso) return false;
      const dt = new Date(`${iso}T12:00:00`);
      return !isNaN(dt.getTime()) && dt.getDay() === 5;
    };
    const studentTrackObj = currentTracks.find(
      (t: Track) => t.id === (targetTrackId || existingStudent?.trackId || studentCircle?.trackId)
    );
    const isSaqaaStudent = isSaqaaTrack(studentTrackObj);
    const studentUnexcusedCount = currentAtt.filter(
      (a: AttendanceRecord) => a.studentId === id && a.status === 'absent_unexcused'
    ).length;
    const studentMissedCardsCount = currentAtt.filter(
      (a: AttendanceRecord) =>
        a.studentId === id &&
        a.status === 'absent_unexcused' &&
        !a.isManuallyCleared &&
        !isFridayDate(a.date)
    ).length;

    const archivedBatchIds = new Set(
      (masterStateRef.current.settings?.mishkatBatches || settings?.mishkatBatches || [])
        .filter((b: MishkatBatchRecord) => b.status === 'archived')
        .map((b: MishkatBatchRecord) => b.id)
    );
    const nextStudents = currentStudents.map((s: Student) => {
      if (s.id !== id) return s;
      const hadAbsenceArchiveWarning =
        Boolean(s.absenceWarningHistory) ||
        isAbsenceArchiveReason(s.archivedReason) ||
        isAbsenceArchiveReason(s.absenceWarningReason) ||
        (isSaqaaStudent ? studentMissedCardsCount >= 2 : studentUnexcusedCount >= 3);
      const updated: Student = {
        ...s,
        circleId: targetCircleId || s.circleId,
        trackId: targetTrackId || s.trackId,
        status: 'active' as const,
        archived: false,
        archivedAt: undefined,
        archivedReason: undefined,
        restoredAt: nowIso,
        ...(hadAbsenceArchiveWarning
          ? {
              absenceWarningHistory: true,
              absenceWarningReason:
                s.absenceWarningReason ||
                (isAbsenceArchiveReason(s.archivedReason) ? s.archivedReason : undefined) ||
                'سبق أرشفتها لتجاوز حد الغياب',
              absenceWarningRecordedAt: s.absenceWarningRecordedAt || s.archivedAt || nowIso
            }
          : {}),
        updatedAt: nowIso
      };
      if (updated.batchId && archivedBatchIds.has(updated.batchId)) {
        delete updated.batchId;
      }
      return updated;
    });
    masterStateRef.current.students = nextStudents;
    setStudents(nextStudents);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
      }
    } catch {}

    const nextLogs = appendAuditEntry(
      'update',
      'student',
      `إلغاء أرشفة واستعادة الطالبة للحلقة مع الاحتفاظ بسجلات الغياب والتنبيهات: ${existingStudent?.name || id}`,
      id
    );
    persistState({ students: nextStudents, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تم إلغاء الأرشفة واستعادة الطالبة "${existingStudent?.name || ''}" للحلقة النشطة مع حفظ كافة سجلات الغياب`);
  };

  const deleteStudent = async (id: string) => {
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentToDelete = currentStudents.find((s: Student) => s.id === id);
    const next = currentStudents.filter((s: Student) => s.id !== id);
    masterStateRef.current.students = next;
    setStudents(next);
    const nextLogs = appendAuditEntry('delete', 'student', `حذف سجل الطالبة نهائياً: ${studentToDelete?.name || id}`, id);
    persistState({ students: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('students', id) });
    showToast(`تم حذف سجل الطالبة "${studentToDelete?.name || ''}" نهائياً من المقرأة بنجاح`);
  };

  const assignPartner = async (
    studentId: string,
    partnerId: string | null,
    externalPartner?: { name: string; contact?: string } | null
  ) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const s1 = currentStudents.find((s: Student) => s.id === studentId);
    const extName = externalPartner?.name?.trim() || '';
    const extContact = externalPartner?.contact?.trim() || '';
    const s2 = !extName && partnerId ? currentStudents.find((s: Student) => s.id === partnerId) : null;

    const next = currentStudents.map((s: Student) => {
      if (s.id === studentId) {
        if (extName) {
          return {
            ...s,
            partnerStudentId: undefined,
            partnerStudentName: undefined,
            externalPartnerName: extName,
            externalPartnerContact: extContact || undefined,
            updatedAt: nowIso
          };
        }
        return {
          ...s,
          partnerStudentId: partnerId || undefined,
          partnerStudentName: s2 ? s2.name : undefined,
          externalPartnerName: undefined,
          externalPartnerContact: undefined,
          updatedAt: nowIso
        };
      }
      if (!extName && partnerId && s.id === partnerId) {
        return {
          ...s,
          partnerStudentId: studentId,
          partnerStudentName: s1 ? s1.name : undefined,
          externalPartnerName: undefined,
          externalPartnerContact: undefined,
          updatedAt: nowIso
        };
      }
      return s;
    });
    masterStateRef.current.students = next;
    setStudents(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry(
      'update',
      'student',
      extName
        ? `تعيين رفيقة من خارج الدورة للطالبة ${s1?.name || ''}: ${extName}`
        : partnerId
        ? `تعيين رفيقة المراجعة الثنائية: ${s1?.name || ''} ↔ ${s2?.name || ''}`
        : `إلغاء اقتران المراجعة الثنائية للطالبة: ${s1?.name || ''}`,
      studentId
    );
    persistState({ students: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(
      extName
        ? `تم تعيين الرفيقة الخارجية (${extName}) للطالبة ${s1?.name || ''}`
        : partnerId
        ? `تم تعيين الثنائي: ${s1?.name || ''} ↔ ${s2?.name || ''}`
        : 'تم إلغاء اقتران الثنائي'
    );
  };

  const saveStudentSubscription = async (sub: Partial<StudentSubscription>) => {
    const studentId = sub.studentId || '';
    const currentSubs: StudentSubscription[] = masterStateRef.current.studentSubscriptions || studentSubscriptions || [];
    const existingForStudent = currentSubs.find(
      s => (sub.id && s.id === sub.id) || (s.studentId === studentId && (!sub.cycleMonth || s.cycleMonth === sub.cycleMonth))
    );

    const cycleMonth = sub.cycleMonth || existingForStudent?.cycleMonth || settings.currentHijriMonth || 'جمادى الأولى';
    const cleanId = sub.id || existingForStudent?.id || `sub_${studentId}_${cycleMonth.replace(/\s+/g, '_')}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);
    const resolvedTrackId = (sub.trackId && sub.trackId !== 'general')
      ? sub.trackId
      : (studentObj?.trackId || (selectedTrackId && selectedTrackId !== 'all' ? selectedTrackId : (tracks[0]?.id || 't-1')));

    const isExempt = sub.status === 'exempt' || sub.paymentMethod === 'exempt';
    const isCancelled = sub.status === 'cancelled_before_start';
    const reqAmount = isCancelled ? 0 : Number(sub.requiredAmount ?? existingForStudent?.requiredAmount ?? 150);
    const paidAmount = isExempt || isCancelled ? 0 : Number(sub.paidAmount ?? 0);
    const resolvedStatus: PaymentStatus = isCancelled
      ? 'cancelled_before_start'
      : isExempt
      ? 'exempt'
      : (sub.status || (paidAmount >= reqAmount && reqAmount > 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'pending'));

    const newSub: StudentSubscription = {
      ...existingForStudent,
      ...sub,
      id: cleanId,
      studentId,
      trackId: resolvedTrackId,
      cycleMonth,
      requiredAmount: reqAmount,
      paidAmount,
      status: resolvedStatus,
      paymentMethod: isExempt ? 'exempt' : (sub.paymentMethod || existingForStudent?.paymentMethod || 'bank_transfer'),
      paymentDate: sub.paymentDate || new Date().toISOString().split('T')[0],
      receiptNumber: sub.receiptNumber ?? existingForStudent?.receiptNumber ?? '',
      signatureUrl: sub.signatureUrl ?? existingForStudent?.signatureUrl ?? '',
      notes: sub.notes ?? existingForStudent?.notes ?? '',
      updatedAt: new Date().toISOString()
    };

    const existingIdx = currentSubs.findIndex(
      s => s.id === cleanId || (s.studentId === studentId && s.cycleMonth === cycleMonth)
    );

    let next: StudentSubscription[];
    if (existingIdx >= 0) {
      next = [...currentSubs];
      next[existingIdx] = { ...next[existingIdx], ...newSub };
    } else {
      next = [...currentSubs, newSub];
    }

    masterStateRef.current.studentSubscriptions = next;
    setStudentSubscriptions(next);

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_subscriptions_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage write errors
    }

    const statusAr =
      newSub.status === 'paid'
        ? 'مدفوع بالكامل'
        : newSub.status === 'partial'
        ? 'مدفوع جزئياً'
        : newSub.status === 'exempt'
        ? 'معفاة / منحة دراسية'
        : newSub.status === 'withdrawn_unpaid'
        ? 'منسحبة (غير مسددة)'
        : newSub.status === 'cancelled_before_start'
        ? 'انسحبت قبل البدء (ملغاة)'
        : newSub.status === 'overdue'
        ? 'متأخر عن السداد'
        : 'غير مدفوع / معلق';

    const nextLogs = appendAuditEntry(
      existingIdx >= 0 ? 'update' : 'create',
      'subscription',
      `توثيق سند اشتراك للطالبة ${studentObj?.name || studentId} (${cycleMonth}) — الحالة: ${statusAr} (${newSub.paidAmount} ر.س)`,
      cleanId
    );
    persistState({ studentSubscriptions: next, auditLogs: nextLogs, _immediateSync: true });
    showToast('تم حفظ التعديلات واعتماد سند الاشتراك المالي بنجاح 💳');
  };

  const createMonthlyPlan = async (plan: Partial<MonthlyPlan>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const resolvedTrackId = plan.trackId || (selectedTrackId && selectedTrackId !== 'all' ? selectedTrackId : (tracks[0]?.id ?? 't-1'));
    const newPlan: MonthlyPlan = {
      id: plan.id || `mp-${Date.now()}`,
      title: plan.title || 'خطة شهرية جديدة',
      hijriMonth: plan.hijriMonth || 'جمادى الأولى',
      hijriYear: plan.hijriYear || '1446',
      startDateHijri: plan.startDateHijri || '١ جمادى الأولى',
      endDateHijri: plan.endDateHijri || '٣٠ جمادى الأولى',
      examDateHijri: plan.examDateHijri || '٢٥ جمادى الأولى',
      scheduleDays: plan.scheduleDays || ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
      thursdayFocus: plan.thursdayFocus || 'مخصص للتحديات والمراجعة الثنائية',
      status: plan.status || 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      ...plan,
      trackId: resolvedTrackId
    };
    const currentPlans = Array.isArray(masterStateRef.current.monthlyPlans) ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const next = [...currentPlans.filter((p: MonthlyPlan) => p.id !== newPlan.id), newPlan];
    masterStateRef.current.monthlyPlans = next;
    setMonthlyPlans(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('create', 'monthlyPlan', `إنشاء خطة شهرية جديدة: ${newPlan.title} (${newPlan.hijriMonth})`, newPlan.id);
    persistState({ monthlyPlans: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تم إنشاء الخطة الشهرية: ${newPlan.title}`);
    return newPlan;
  };

  const updateMonthlyPlan = async (id: string, plan: Partial<MonthlyPlan>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentPlans = Array.isArray(masterStateRef.current.monthlyPlans) ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const existingPlan = currentPlans.find((p: MonthlyPlan) => p.id === id);
    const isArchiveToggle = plan.isArchived !== undefined || plan.status !== undefined;
    const nextArchived = plan.isArchived !== undefined
      ? Boolean(plan.isArchived)
      : plan.status !== undefined
        ? plan.status === 'archived'
        : Boolean(existingPlan?.isArchived || existingPlan?.status === 'archived');
    const next = currentPlans.map((p: MonthlyPlan) => {
      if (p.id !== id) return p;
      const merged: MonthlyPlan = { ...p, ...plan, updatedAt: nowIso };
      if (isArchiveToggle) {
        if (nextArchived) {
          merged.status = 'archived';
          merged.isArchived = true;
          merged.archivedAt = plan.archivedAt || p.archivedAt || nowIso;
          merged.archivedManually = plan.archivedManually ?? (!merged.archivedByCircleId);
        } else {
          merged.status = 'active';
          merged.isArchived = false;
          merged.archivedManually = false;
          delete merged.archivedAt;
          delete merged.archivedByCircleId;
          delete merged.archivedCycleLabel;
        }
      }
      return merged;
    });
    masterStateRef.current.monthlyPlans = next;
    setMonthlyPlans(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('update', 'monthlyPlan', `تعديل الخطة الشهرية: ${plan.title || existingPlan?.title || id}`, id);
    persistState({ monthlyPlans: next, auditLogs: nextLogs, _immediateSync: true });
    showToast('تم تعديل الخطة الشهرية');
  };

  const duplicateMonthlyPlan = async (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const currentPlans = Array.isArray(masterStateRef.current.monthlyPlans) ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const orig = currentPlans.find((p: MonthlyPlan) => p.id === id);
    if (!orig) return;
    const duplicated: MonthlyPlan = {
      ...orig,
      id: `mp-${Date.now()}`,
      title: `نسخة من: ${orig.title}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const next = [...currentPlans, duplicated];
    masterStateRef.current.monthlyPlans = next;
    setMonthlyPlans(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('create', 'monthlyPlan', `نسخ الخطة الشهرية: ${duplicated.title}`, duplicated.id);
    persistState({ monthlyPlans: next, auditLogs: nextLogs, _immediateSync: true });
    showToast('تم نسخ الخطة الشهرية بنجاح');
  };

  const deleteMonthlyPlan = async (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const currentPlans = Array.isArray(masterStateRef.current.monthlyPlans) ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const existingPlan = currentPlans.find((p: MonthlyPlan) => p.id === id);
    const nextPlans = currentPlans.filter((p: MonthlyPlan) => p.id !== id);
    const currentStudentPlans = Array.isArray(masterStateRef.current.studentPlans) ? masterStateRef.current.studentPlans : studentPlans;
    const nextStudentPlans = currentStudentPlans.filter((sp: StudentMonthlyPlan) => sp.monthlyPlanId !== id);
    const removedStudentPlans = currentStudentPlans.filter((sp: StudentMonthlyPlan) => sp.monthlyPlanId === id);

    masterStateRef.current.monthlyPlans = nextPlans;
    masterStateRef.current.studentPlans = nextStudentPlans;
    setMonthlyPlans(nextPlans);
    setStudentPlans(nextStudentPlans);

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(nextPlans));
        const localDeletedRaw = localStorage.getItem('ghaith_deleted_monthly_plans_v1');
        const prevDeleted: string[] = localDeletedRaw ? JSON.parse(localDeletedRaw) : [];
        const updatedDeleted = Array.from(new Set([...(Array.isArray(prevDeleted) ? prevDeleted : []), String(id)]));
        localStorage.setItem('ghaith_deleted_monthly_plans_v1', JSON.stringify(updatedDeleted));
      }
    } catch {
      // ignore storage write errors
    }

    const nextLogs = appendAuditEntry('delete', 'monthlyPlan', `حذف الخطة الشهرية نهائياً: ${existingPlan?.title || id}`, id);
    persistState({
      monthlyPlans: nextPlans,
      studentPlans: nextStudentPlans,
      auditLogs: nextLogs,
      _deletedEntities: mergeDeletedEntityMaps(
        addDeletedEntity('monthlyPlans', id),
        { studentPlans: removedStudentPlans.map((sp: StudentMonthlyPlan) => sp.id) }
      ),
      _immediateSync: true
    });
    showToast('تم حذف الخطة الشهرية نهائياً من السحابة بنجاح 🗑️');
  };

  const saveStudentPlan = async (plan: Partial<StudentMonthlyPlan>) => {
    const studentId = plan.studentId || '';
    const monthlyPlanId = plan.monthlyPlanId || monthlyPlans[0]?.id || 'mp-1';
    const cleanId = plan.id || `sp_${studentId}_${monthlyPlanId}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);

    const currentPlans: StudentMonthlyPlan[] = masterStateRef.current.studentPlans?.length
      ? masterStateRef.current.studentPlans
      : studentPlans;
    const existingIdx = currentPlans.findIndex(
      p => p.id === cleanId || (p.studentId === studentId && p.monthlyPlanId === monthlyPlanId)
    );
    const existingPlan = existingIdx >= 0 ? currentPlans[existingIdx] : undefined;

    const newPlan: StudentMonthlyPlan = {
      ...(existingPlan || {}),
      id: existingPlan?.id || cleanId,
      studentId,
      monthlyPlanId,
      status: plan.status || existingPlan?.status || 'active',
      newMemorization: plan.newMemorization || existingPlan?.newMemorization || {
        enabled: true,
        fromSurah: 2,
        fromAyah: 1,
        toSurah: 2,
        toAyah: 50,
        targetPages: 8,
        actualPages: 0,
        dailyAmountPages: 0.5,
        targetDailyAmount: '0.5 (نصف وجه)'
      },
      minorRevision: plan.minorRevision || existingPlan?.minorRevision || {
        enabled: true,
        fromSurah: 2,
        fromAyah: 1,
        toSurah: 2,
        toAyah: 25,
        targetPages: 4,
        actualPages: 0,
        dailyAmountPages: 1.0,
        targetDailyAmount: '1.0 (وجه)',
        revisionType: 'صغرى',
        status: 'in_progress'
      },
      tamkeenRevision: plan.tamkeenRevision || existingPlan?.tamkeenRevision || {
        enabled: true,
        fromSurah: 1,
        fromAyah: 1,
        toSurah: 2,
        toAyah: 25,
        targetPages: 4,
        actualPages: 0,
        dailyAmountPages: 1.0,
        targetDailyAmount: '1.0 (وجه)',
        revisionType: 'تمكين',
        status: 'in_progress'
      },
      revision: plan.revision || existingPlan?.revision || {
        enabled: true,
        fromSurah: 2,
        fromAyah: 1,
        toSurah: 2,
        toAyah: 25,
        targetPages: 4,
        actualPages: 0,
        dailyAmountPages: 1.0,
        targetDailyAmount: '1.0 (وجه)',
        revisionType: 'تمكين',
        status: 'in_progress'
      },
      ...plan,
      updatedAt: new Date().toISOString()
    };

    let next: StudentMonthlyPlan[];
    if (existingIdx >= 0) {
      next = [...currentPlans];
      next[existingIdx] = { ...next[existingIdx], ...newPlan };
    } else {
      next = [...currentPlans, newPlan];
    }

    masterStateRef.current.studentPlans = next;
    setStudentPlans(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STUDENT_PLANS_LOCAL_KEY, JSON.stringify(next));
      } catch {}
    }
    const nextLogs = appendAuditEntry(
      existingIdx >= 0 ? 'update' : 'create',
      'studentPlan',
      `تحديث مقرر وخطة الطالبة: ${studentObj?.name || studentId} (${newPlan.newMemorization.targetPages} أوجه حفظ / ${newPlan.revision.targetPages} أوجه مراجعة)`,
      cleanId
    );
    persistState({ studentPlans: next, auditLogs: nextLogs });
  };

  const getThisWeekThursdayISO = (baseDateIso?: string): string => {
    const cleanBase = baseDateIso || getTodayISO();
    const parts = cleanBase.split('-').map(Number);
    const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
    if (Number.isNaN(d.getTime())) return getTodayISO();
    const day = d.getDay(); // 0=Sun ... 4=Thu
    const diffToThursday = 4 - day;
    d.setDate(d.getDate() + diffToThursday);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dayNum = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dayNum}`;
  };

  const getWeekSundayISO = (baseDateIso?: string): string => {
    const cleanBase = baseDateIso || getTodayISO();
    const parts = cleanBase.split('-').map(Number);
    const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
    if (Number.isNaN(d.getTime())) return getTodayISO();
    const day = d.getDay(); // 0=Sun ... 6=Sat
    d.setDate(d.getDate() - day);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dayNum = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dayNum}`;
  };

  const isSunThroughWed = (dateIso?: string): boolean => {
    if (!dateIso) return true;
    const parts = dateIso.split('-').map(Number);
    if (parts.length !== 3) return true;
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    if (Number.isNaN(d.getTime())) return true;
    const day = d.getDay();
    return day >= 0 && day <= 4; // Sunday (0) through Thursday (4)
  };

  const upsertAttendanceForDates = (
    studentId: string,
    dates: string[],
    circleIdFallback?: string,
    earlyPrepOverride?: boolean,
    forcePresent: boolean = true,
    statusOverride?: AttendanceRecord['status'],
    syncMeta?: {
      trackId?: string;
      autoMarkedByChallenge?: boolean;
      challengeId?: string;
      recordedByOverride?: string;
    }
  ): AttendanceRecord[] => {
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);
    const circleId = circleIdFallback || studentObj?.circleId || '';
    const circleObj = currentCircles.find((c: Circle) => c.id === circleId);
    const resolvedTrackId = syncMeta?.trackId || studentObj?.trackId || circleObj?.trackId || '';
    const uniqueDates = Array.from(new Set(dates.filter(Boolean)));
    let nextAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    uniqueDates.forEach(targetDate => {
      const cleanAttId = `att_${studentId}_${targetDate}`;
      const existingAtt = nextAtt.find(
        (a: AttendanceRecord) => a.studentId === studentId && a.date === targetDate
      );

      if (existingAtt?.isLocked && existingAtt?.isArchived) {
        return;
      }

      const resolvedStatus = statusOverride
        ? statusOverride
        : forcePresent
          ? 'present'
          : (existingAtt?.status && existingAtt.status !== 'unrecorded' ? existingAtt.status : 'present');

      const isAbsent = resolvedStatus === 'absent_unexcused' || resolvedStatus === 'absent_excused';

      const updatedRecord: AttendanceRecord = {
        ...(existingAtt || {}),
        id: existingAtt?.id || cleanAttId,
        studentId,
        ...(resolvedTrackId ? { trackId: resolvedTrackId } : {}),
        circleId: circleId || existingAtt?.circleId || '',
        date: targetDate,
        status: resolvedStatus,
        isManuallyCleared: false,
        autoMarkedByChallenge: syncMeta?.autoMarkedByChallenge !== undefined
          ? syncMeta.autoMarkedByChallenge
          : (resolvedStatus === 'present' ? false : existingAtt?.autoMarkedByChallenge),
        ...(syncMeta?.challengeId !== undefined ? { challengeId: syncMeta.challengeId } : {}),
        earlyPrepCardSent: isAbsent
          ? false
          : earlyPrepOverride !== undefined
            ? earlyPrepOverride
            : !!(existingAtt?.earlyPrepCardSent),
        reason: resolvedStatus === 'present' ? undefined : existingAtt?.reason,
        recordedBy: syncMeta?.recordedByOverride || currentUser?.name || existingAtt?.recordedBy || 'معلمة الحلقة',
        recordedAt: new Date().toISOString()
      };

      // Strictly remove any previous records for this studentId + targetDate regardless of ID
      nextAtt = [
        ...nextAtt.filter(a => !(a.studentId === studentId && a.date === targetDate) && a.id !== cleanAttId),
        updatedRecord
      ];
    });

    nextAtt = deduplicateAttendanceRecords(nextAtt);
    masterStateRef.current.attendanceRecords = nextAtt;
    setAttendanceRecords(nextAtt);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
      }
    } catch {
      // ignore storage errors
    }
    return nextAtt;
  };

  const saveDailyRecord = async (record: Partial<DailyRecord>) => {
    const studentId = record.studentId || '';
    const recDate = record.date || selectedDate || getTodayISO();
    const cleanId = record.id || `dr_${studentId}_${recDate}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);

    const newRecord: DailyRecord = {
      id: cleanId,
      studentId,
      circleId: record.circleId || studentObj?.circleId || '',
      date: recDate,
      dayName: record.dayName || 'الأحد',
      requiredPortionText: record.requiredPortionText || '',
      newMemorizationCompleted: !!record.newMemorizationCompleted,
      newMemorizationPages: record.newMemorizationPages || 0,
      revisionCompleted: !!record.revisionCompleted,
      revisionPages: record.revisionPages || 0,
      memorizationMistakes: record.memorizationMistakes || 0,
      hintsCount: record.hintsCount || 0,
      tajweedErrorsCount: record.tajweedErrorsCount || 0,
      recitationScore: record.recitationScore ?? 10,
      minorRevisionPortion: record.minorRevisionPortion,
      tamkeenRevisionPortion: record.tamkeenRevisionPortion,
      signatureUrl: record.signatureUrl,
      conditions: record.conditions || {
        listenedToReader: false,
        recitedLooking: false,
        masteryRepetition: false,
        minorRevision: false,
        tamkeenRevision: false,
        achievedDistinction: false
      },
      status: record.status || 'completed',
      notes: record.notes || '',
      recordedBy: currentUser?.name || 'معلمة الحلقة',
      recordedAt: new Date().toISOString(),
      ...record
    };

    const currentRecords: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
      masterStateRef.current.dailyRecords || dailyRecords || []
    );
    const existingRecord = currentRecords.find(
      d => (d.studentId === newRecord.studentId && d.date === newRecord.date) || d.id === cleanId
    );
    if (existingRecord?.isLocked && existingRecord?.isArchived) {
      showToast('هذا السجل مؤرشف ومقفل ضمن إغلاق الشهر الهجري للحلقة — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    // Strictly replace any record for this studentId + recDate regardless of ID
    const filtered = currentRecords.filter(
      d => !(d.studentId === newRecord.studentId && d.date === newRecord.date) && d.id !== cleanId
    );
    const next: DailyRecord[] = deduplicateDailyRecords<DailyRecord>([...filtered, newRecord]);

    masterStateRef.current.dailyRecords = next;
    setDailyRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }

    // Auto-Attendance on Recitation: automatically sync student attendance status for recDate
    const mappedAttStatus: AttendanceRecord['status'] =
      newRecord.status === 'absent'
        ? 'absent_unexcused'
        : newRecord.status === 'excused'
          ? 'absent_excused'
          : 'present';
    const nextAtt = studentId
      ? upsertAttendanceForDates(studentId, [recDate], newRecord.circleId, undefined, true, mappedAttStatus)
      : (masterStateRef.current.attendanceRecords || attendanceRecords);

    const nextLogs = appendAuditEntry(
      'grade',
      'dailyRecord',
      `رصد تسميع يومي للطالبة ${studentObj?.name || studentId} بتاريخ ${recDate} (الدرجة: ${newRecord.recitationScore}/10) + مزامنة الحضور تلقائياً ✅`,
      cleanId
    );
    persistState({ dailyRecords: next, attendanceRecords: nextAtt, auditLogs: nextLogs });
    showToast(
      mappedAttStatus === 'present'
        ? 'تم رصد التسميع وتسجيل حضور الطالبة تلقائياً 📖✅'
        : 'تم حفظ حالة الطالبة ومزامنتها في سجل الحضور تلقائياً ✅'
    );
  };

  const deleteDailyRecord = async (id: string) => {
    const currentRecords: DailyRecord[] = masterStateRef.current.dailyRecords || dailyRecords || [];
    const recToDelete = currentRecords.find(d => d.id === id);
    if (recToDelete?.isLocked && recToDelete?.isArchived) {
      showToast('هذا السجل مؤرشف ومقفل ضمن إغلاق الشهر الهجري — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === recToDelete?.studentId);
    const next = currentRecords.filter(d => {
      if (d.id === id) return false;
      if (recToDelete && d.studentId === recToDelete.studentId && d.date === recToDelete.date) return false;
      return true;
    });
    masterStateRef.current.dailyRecords = next;
    setDailyRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
    const nextLogs = appendAuditEntry(
      'delete',
      'dailyRecord',
      `حذف سجل تسميع الطالبة ${studentObj?.name || recToDelete?.studentId || ''} بتاريخ ${recToDelete?.date || ''}`,
      id
    );
    persistState({ dailyRecords: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('dailyRecords', id) });
    showToast('تم حذف سجل التسميع بنجاح 🗑️');
  };

  const saveAttendance = async (record: Partial<AttendanceRecord>) => {
    const recDate = record.date || selectedDate || getTodayISO();
    const cleanId = record.id || `att_${record.studentId}_${recDate}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === record.studentId);

    const finalStatus = record.status || 'present';
    const isAbsentOrUnrecorded =
      finalStatus === 'absent_unexcused' ||
      finalStatus === 'absent_excused' ||
      finalStatus === 'unrecorded';

    const currentAtt = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );
    const existingAtt = currentAtt.find(
      (a: AttendanceRecord) => a.studentId === record.studentId && a.date === recDate
    );
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast('سجل الحضور لهذا اليوم مؤرشف ومقفل ضمن إغلاق الشهر الهجري — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }

    const newRecord: AttendanceRecord = {
      ...(existingAtt || {}),
      ...record,
      id: cleanId,
      studentId: record.studentId || '',
      circleId: record.circleId || existingAtt?.circleId || studentObj?.circleId || '',
      date: recDate,
      status: finalStatus,
      isManuallyCleared: record.isManuallyCleared ?? false,
      autoMarkedByChallenge: record.autoMarkedByChallenge ?? false,
      autoMarkedByDailyCard: record.autoMarkedByDailyCard ?? false,
      weeklyStarOverride: record.weeklyStarOverride !== undefined ? record.weeklyStarOverride : existingAtt?.weeklyStarOverride,
      earlyPrepCardSent: isAbsentOrUnrecorded ? false : !!record.earlyPrepCardSent,
      achievementCardSent: isAbsentOrUnrecorded
        ? false
        : (record.achievementCardSent !== undefined ? !!record.achievementCardSent : existingAtt?.achievementCardSent),
      reason: record.reason ?? existingAtt?.reason ?? '',
      recordedBy: currentUser?.name || 'معلمة الحلقة',
      recordedAt: new Date().toISOString()
    };

    // Strictly replace any record for this studentId + recDate regardless of ID
    const filtered = currentAtt.filter(
      (a: AttendanceRecord) => !(a.studentId === newRecord.studentId && a.date === newRecord.date) && a.id !== cleanId
    );
    const next: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>([...filtered, newRecord]);

    masterStateRef.current.attendanceRecords = next;
    setAttendanceRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
    const statusMap: Record<string, string> = {
      present: 'حاضرة',
      late: 'متأخرة',
      absent_excused: 'غائبة بعذر',
      absent_unexcused: 'غائبة بدون عذر',
      unrecorded: 'غير مرصود'
    };

    // Check if admin manually edited a previously recorded absence/restored-absence entry
    const wasRecordedAbsenceEdit =
      !!existingAtt &&
      (existingAtt.status === 'absent_unexcused' || (existingAtt.reason || '').includes('تمت الاستعادة للحلقة')) &&
      finalStatus !== 'absent_unexcused';

    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const studentCircleObj = currentCircles.find((c: Circle) => c.id === studentObj?.circleId);
    const studentTrackObj = currentTracks.find(
      (t: Track) => t.id === (studentObj?.trackId || studentCircleObj?.trackId)
    );
    const isSaqaaStudent = isSaqaaTrack(studentTrackObj);
    const isFridayDate = (iso?: string): boolean => {
      if (!iso) return false;
      const dt = new Date(`${iso}T12:00:00`);
      return !isNaN(dt.getTime()) && dt.getDay() === 5;
    };

    const studentUnexcusedCount = next.filter(
      (a: AttendanceRecord) => a.studentId === newRecord.studentId && a.status === 'absent_unexcused'
    ).length;
    const studentMissedCardsCount = next.filter(
      (a: AttendanceRecord) =>
        a.studentId === newRecord.studentId &&
        a.status === 'absent_unexcused' &&
        !a.isManuallyCleared &&
        !isFridayDate(a.date)
    ).length;

    let updatedStudentsForPersist: Student[] | null = null;
    if (wasRecordedAbsenceEdit && studentObj?.absenceWarningHistory) {
      const hasRemainingLegacyRestored = next.some(
        (a: AttendanceRecord) =>
          a.studentId === newRecord.studentId && (a.reason || '').includes('تمت الاستعادة للحلقة')
      );
      const belowWarningThreshold = isSaqaaStudent
        ? studentMissedCardsCount < 2
        : studentUnexcusedCount < 3;
      if (belowWarningThreshold && !hasRemainingLegacyRestored) {
        const nowIso = new Date().toISOString();
        const nextStudentsList: Student[] = currentStudents.map((s: Student) => {
          if (s.id !== studentObj.id) return s;
          const cleaned: Student = {
            ...s,
            absenceWarningHistory: false,
            updatedAt: nowIso
          };
          delete cleaned.absenceWarningReason;
          delete cleaned.absenceWarningRecordedAt;
          return cleaned;
        });
        updatedStudentsForPersist = nextStudentsList;
        masterStateRef.current.students = nextStudentsList;
        setStudents(nextStudentsList);
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudentsList));
          }
        } catch {}
      }
    }

    // Check if student exceeded 3 unexcused absences (> 3 بدون عذر) -> Auto-archive
    // If the student was previously restored, count unexcused absences from restore date onward so restored history does not immediately re-archive her on the first day back
    const restoreIsoDate = studentObj?.restoredAt ? studentObj.restoredAt.slice(0, 10) : '';
    const unexcusedCountForAutoArchive = restoreIsoDate
      ? next.filter(
          (a: AttendanceRecord) =>
            a.studentId === newRecord.studentId &&
            a.status === 'absent_unexcused' &&
            a.date >= restoreIsoDate
        ).length
      : studentUnexcusedCount;

    // Saqaa Al-Ghaym: do NOT auto-archive/delete students at 2+ or 3+ unexcused absences;
    // instead flag them visually (⚠️ / 🚨) in the views for admin/supervisor review.
    if (
      !isSaqaaStudent &&
      finalStatus === 'absent_unexcused' &&
      unexcusedCountForAutoArchive > 3 &&
      studentObj &&
      studentObj.status !== 'archived' &&
      !studentObj.archived
    ) {
      const nowIso = new Date().toISOString();
      const autoReason = `تجاوزت حد الغياب (${studentUnexcusedCount} أيام بدون عذر) — منقطعة`;
      const nextStudents = currentStudents.map((s: Student) =>
        s.id === studentObj.id
          ? {
              ...s,
              status: 'archived' as const,
              archived: true,
              archivedAt: nowIso,
              archivedReason: autoReason,
              absenceWarningHistory: true,
              absenceWarningReason: s.absenceWarningReason || autoReason,
              absenceWarningRecordedAt: s.absenceWarningRecordedAt || nowIso,
              updatedAt: nowIso
            }
          : s
      );
      masterStateRef.current.students = nextStudents;
      setStudents(nextStudents);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
        }
      } catch {}
      const nextLogs = appendAuditEntry(
        'archive',
        'student',
        `أرشفة تلقائية للطالبة ${studentObj.name} لتجاوزها حد الغياب بدون عذر (${studentUnexcusedCount} أيام)`,
        studentObj.id
      );
      persistState({ attendanceRecords: next, students: nextStudents, auditLogs: nextLogs });
      showToast(
        `⚠️ تجاوزت الطالبة "${studentObj.name}" حد الغياب (${studentUnexcusedCount} بدون عذر) — تم نقلها تلقائياً إلى قسم المؤرشفات`
      );
      return;
    }

    const nextLogs = appendAuditEntry(
      'update',
      'attendance',
      `تسجيل حضور/تحضير للطالبة ${studentObj?.name || newRecord.studentId} بتاريخ ${recDate} (${statusMap[newRecord.status] || newRecord.status}${newRecord.earlyPrepCardSent ? ' + تحضير مبكر ⭐' : ''})`,
      cleanId
    );
    persistState(
      updatedStudentsForPersist
        ? { attendanceRecords: next, students: updatedStudentsForPersist, auditLogs: nextLogs }
        : { attendanceRecords: next, auditLogs: nextLogs }
    );
    showToast(
      record.earlyPrepCardSent === false && existingAtt?.earlyPrepCardSent
        ? 'تم إلغاء التحضير المبكر وتحديث الإحصائية فوراً ⚡'
        : 'تم حفظ وتحديث الحضور والتحضير المبكر فوراً ✅'
    );
  };

  const clearStudentDayAttendance = async (studentId: string, dateIso?: string) => {
    const targetDate = dateIso || selectedDate || getTodayISO();
    const cleanId = `att_${studentId}_${targetDate}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);
    const currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );
    const existingAtt = currentAtt.find(a => a.studentId === studentId && a.date === targetDate);
    if (existingAtt?.isLocked && existingAtt?.isArchived) {
      showToast('سجل الحضور لهذا اليوم مؤرشف ومقفل ضمن إغلاق الشهر الهجري — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }

    // Mark as unrecorded + isManuallyCleared: true so passive auto-sync does NOT re-populate this day
    const clearedRecord: AttendanceRecord = {
      id: cleanId,
      studentId,
      circleId: existingAtt?.circleId || studentObj?.circleId || '',
      date: targetDate,
      status: 'unrecorded',
      earlyPrepCardSent: false,
      isManuallyCleared: true,
      weeklyStarOverride: existingAtt?.weeklyStarOverride,
      reason: undefined,
      recordedBy: '',
      recordedAt: new Date().toISOString()
    };

    const next = deduplicateAttendanceRecords<AttendanceRecord>([
      ...currentAtt.filter(a => !(a.studentId === studentId && a.date === targetDate) && a.id !== cleanId),
      clearedRecord
    ]);

    masterStateRef.current.attendanceRecords = next;
    setAttendanceRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }

    let updatedStudentsForClear: Student[] | null = null;
    if (
      existingAtt &&
      (existingAtt.status === 'absent_unexcused' || (existingAtt.reason || '').includes('تمت الاستعادة للحلقة')) &&
      studentObj?.absenceWarningHistory
    ) {
      const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
      const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
      const studentCircleObj = currentCircles.find((c: Circle) => c.id === studentObj.circleId);
      const studentTrackObj = currentTracks.find(
        (t: Track) => t.id === (studentObj.trackId || studentCircleObj?.trackId)
      );
      const isSaqaaStudent = isSaqaaTrack(studentTrackObj);
      const isFridayDate = (iso?: string): boolean => {
        if (!iso) return false;
        const dt = new Date(`${iso}T12:00:00`);
        return !isNaN(dt.getTime()) && dt.getDay() === 5;
      };
      const remUnexcused = next.filter(a => a.studentId === studentId && a.status === 'absent_unexcused').length;
      const remMissed = next.filter(
        a => a.studentId === studentId && a.status === 'absent_unexcused' && !a.isManuallyCleared && !isFridayDate(a.date)
      ).length;
      const hasRemLegacy = next.some(
        a => a.studentId === studentId && (a.reason || '').includes('تمت الاستعادة للحلقة')
      );
      if ((isSaqaaStudent ? remMissed < 2 : remUnexcused < 3) && !hasRemLegacy) {
        const nowIso = new Date().toISOString();
        const nextStudentsList: Student[] = currentStudents.map((s: Student) => {
          if (s.id !== studentObj.id) return s;
          const cleaned: Student = { ...s, absenceWarningHistory: false, updatedAt: nowIso };
          delete cleaned.absenceWarningReason;
          delete cleaned.absenceWarningRecordedAt;
          return cleaned;
        });
        updatedStudentsForClear = nextStudentsList;
        masterStateRef.current.students = nextStudentsList;
        setStudents(nextStudentsList);
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudentsList));
          }
        } catch {}
      }
    }

    const nextLogs = appendAuditEntry(
      'delete',
      'attendance',
      `حذف وإعادة ضبط سجل حضور الطالبة ${studentObj?.name || studentId} بتاريخ ${targetDate}`,
      cleanId
    );
    persistState(
      updatedStudentsForClear
        ? { attendanceRecords: next, students: updatedStudentsForClear, auditLogs: nextLogs }
        : { attendanceRecords: next, auditLogs: nextLogs }
    );
    showToast(`تم حذف سجل الحضور والتمهيد المبكر لـ ${studentObj?.name || 'الطالبة'} وتحديث الإحصائية فوراً 🗑️`);
  };

  const deleteAttendanceRecord = async (id: string) => {
    const currentAtt: AttendanceRecord[] = masterStateRef.current.attendanceRecords || attendanceRecords || [];
    const attToDelete = currentAtt.find(a => a.id === id);
    if (attToDelete?.studentId && attToDelete?.date) {
      await clearStudentDayAttendance(attToDelete.studentId, attToDelete.date);
      return;
    }
    // Parse att_<studentId>_<date> if id matches pattern
    if (id.startsWith('att_')) {
      const parts = id.split('_');
      if (parts.length >= 3) {
        const datePart = parts[parts.length - 1];
        const stId = parts.slice(1, parts.length - 1).join('_');
        if (stId && datePart) {
          await clearStudentDayAttendance(stId, datePart);
          return;
        }
      }
    }
    const next = currentAtt.filter(a => a.id !== id);
    masterStateRef.current.attendanceRecords = next;
    setAttendanceRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(next));
      }
    } catch {}
    persistState({ attendanceRecords: next, _deletedEntities: addDeletedEntity('attendanceRecords', id) });
    showToast('تم حذف سجل الحضور بنجاح 🗑️');
  };

  const toggleAttendanceWeeklyStar = async (studentId: string, dateIso?: string) => {
    const targetDate = dateIso || selectedDate || getTodayISO();
    const targetWeekSun = getWeekSundayISO(targetDate);
    const cleanId = `att_${studentId}_${targetDate}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);
    const currentScore = allStudentScores[studentId];
    const currentHasStar = currentScore ? currentScore.hasWeeklyStar : true;
    const nextStar = !currentHasStar;
    const nowIso = new Date().toISOString();

    let currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    const existingOnDate = currentAtt.find(a => a.studentId === studentId && a.date === targetDate);
    const updatedTargetRecord: AttendanceRecord = {
      ...(existingOnDate || {}),
      id: existingOnDate?.id || cleanId,
      studentId,
      circleId: existingOnDate?.circleId || studentObj?.circleId || '',
      date: targetDate,
      status: existingOnDate?.status || 'unrecorded',
      earlyPrepCardSent: existingOnDate?.earlyPrepCardSent ?? false,
      isManuallyCleared: existingOnDate?.isManuallyCleared,
      weeklyStarOverride: nextStar,
      recordedBy: existingOnDate?.recordedBy || currentUser?.name || 'معلمة الحلقة',
      recordedAt: nowIso
    };

    currentAtt = currentAtt.map(a => {
      if (a.studentId === studentId && getWeekSundayISO(a.date) === targetWeekSun) {
        return { ...a, weeklyStarOverride: nextStar, recordedAt: nowIso };
      }
      return a;
    });

    const nextAtt = deduplicateAttendanceRecords<AttendanceRecord>([
      ...currentAtt.filter(a => !(a.studentId === studentId && a.date === targetDate) && a.id !== cleanId),
      updatedTargetRecord
    ]);

    masterStateRef.current.attendanceRecords = nextAtt;
    setAttendanceRecords(nextAtt);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
      }
    } catch {}

    // Also sync with any challenge submissions for this student so there is no mismatch
    const currentSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>(
      Array.isArray(masterStateRef.current.studentChallengeSubmissions)
        ? masterStateRef.current.studentChallengeSubmissions
        : (Array.isArray(studentChallengeSubmissions) ? studentChallengeSubmissions : [])
    );
    let subsChanged = false;
    const nextSubs = currentSubs.map(sub => {
      if (sub.studentId === studentId && sub.weeklyStarAwarded !== undefined) {
        subsChanged = true;
        return { ...sub, weeklyStarAwarded: nextStar, updatedAt: nowIso };
      }
      return sub;
    });
    if (subsChanged) {
      masterStateRef.current.studentChallengeSubmissions = nextSubs;
      setStudentChallengeSubmissions(nextSubs);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem(CHALLENGE_SUBS_LOCAL_KEY, JSON.stringify(nextSubs));
        }
      } catch {}
    }

    const studentName = studentObj?.name || 'الطالبة';
    const nextLogs = appendAuditEntry(
      'update',
      'attendance',
      nextStar
        ? `منح واعتماد «🌟 متألقة الأسبوع (نجمة الالتزام)» للطالبة ${studentName}`
        : `إلغاء «🌟 نجمة الالتزام الأسبوعي» للطالبة ${studentName}`,
      cleanId
    );
    persistState({
      attendanceRecords: nextAtt,
      ...(subsChanged ? { studentChallengeSubmissions: nextSubs } : {}),
      auditLogs: nextLogs
    });
    showToast(
      nextStar
        ? `تم منح «🌟 متألقة الأسبوع» للطالبة ${studentName} ومزامنتها مع ملف الإنجاز`
        : `تم إلغاء نجمة الالتزام الأسبوعي للطالبة ${studentName}`
    );
  };

  const saveBulkAttendance = async (records: Partial<AttendanceRecord>[]) => {
    let next = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );
    let skippedLockedCount = 0;
    records.forEach(rec => {
      const recDate = rec.date || selectedDate || getTodayISO();
      const cleanId = rec.id || `att_${rec.studentId}_${recDate}`;
      const existingAtt = next.find(
        a => (a.studentId === rec.studentId && a.date === recDate) || a.id === cleanId
      );
      if (existingAtt?.isLocked && existingAtt?.isArchived) {
        skippedLockedCount++;
        return;
      }
      const finalStatus = rec.status || 'present';
      const isAbsent = finalStatus === 'absent_unexcused' || finalStatus === 'absent_excused';
      const newRecord: AttendanceRecord = {
        ...rec,
        id: cleanId,
        studentId: rec.studentId || '',
        circleId: rec.circleId || '',
        date: recDate,
        status: finalStatus,
        isManuallyCleared: false,
        earlyPrepCardSent: isAbsent ? false : !!rec.earlyPrepCardSent,
        reason: rec.reason,
        recordedBy: currentUser?.name || 'معلمة الحلقة',
        recordedAt: new Date().toISOString()
      };
      next = [
        ...next.filter(a => !(a.studentId === newRecord.studentId && a.date === newRecord.date) && a.id !== cleanId),
        newRecord
      ];
    });
    if (skippedLockedCount > 0 && skippedLockedCount === records.length) {
      showToast('جميع السجلات المحددة مؤرشفة ومقفلة ضمن إغلاق الشهر الهجري — استعد الحلقة أولاً للتعديل', 'error');
      return;
    }
    next = deduplicateAttendanceRecords(next);
    masterStateRef.current.attendanceRecords = next;
    setAttendanceRecords(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
    const batchDate = records[0]?.date || selectedDate || getTodayISO();
    const nextLogs = appendAuditEntry(
      'update',
      'attendance',
      `رصد الحضور الجماعي لعدد (${records.length}) طالبة بتاريخ ${batchDate}`,
      `bulk-att-${batchDate}`
    );
    persistState({ attendanceRecords: next, auditLogs: nextLogs });
    showToast(`تم رصد الحضور لـ ${records.length} طالبة بنجاح ✅`);
  };

  const createAtqiniAssignment = async (assignment: Partial<AtqiniAssignment>) => {
    const newAss: AtqiniAssignment = {
      id: assignment.id || `atq-${Date.now()}`,
      trackId: assignment.trackId || (tracks[0]?.id ?? 't-1'),
      title: assignment.title || 'واجب تجويد جديد',
      tajweedRule: assignment.tajweedRule || '',
      description: assignment.description || '',
      sheikhVideoUrl: assignment.sheikhVideoUrl || '',
      lessonImageUrl: assignment.lessonImageUrl || '',
      publishedDate: assignment.publishedDate || new Date().toISOString().split('T')[0],
      dueDate: assignment.dueDate || '',
      requiredInstructions: assignment.requiredInstructions || '',
      examplesRequirement: assignment.examplesRequirement || '',
      recitationRuleApplication: assignment.recitationRuleApplication || '',
      maxScore: assignment.maxScore || 10,
      status: assignment.status || 'active',
      archived: Boolean(assignment.archived || assignment.isArchived),
      isArchived: Boolean(assignment.archived || assignment.isArchived),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...assignment
    };
    const currentAtq = Array.isArray(masterStateRef.current.atqiniAssignments) ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const next = [...currentAtq.filter((a: AtqiniAssignment) => a.id !== newAss.id), newAss];
    masterStateRef.current.atqiniAssignments = next;
    setAtqiniAssignments(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('create', 'atqini', `نشر واجب تجويد «أتقني» جديد: ${newAss.title}`, newAss.id);
    persistState({ atqiniAssignments: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تم نشر واجب التجويد: ${newAss.title}`);
    return newAss;
  };

  const updateAtqiniAssignment = async (id: string, assignment: Partial<AtqiniAssignment>) => {
    const currentAtq = Array.isArray(masterStateRef.current.atqiniAssignments) ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const existingAss = currentAtq.find((a: AtqiniAssignment) => a.id === id);
    const next = currentAtq.map((a: AtqiniAssignment) => a.id === id ? { ...a, ...assignment, updatedAt: new Date().toISOString() } : a);
    masterStateRef.current.atqiniAssignments = next;
    setAtqiniAssignments(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(next));
      }
    } catch {}
    const isArchiveToggle = assignment.archived !== undefined || assignment.isArchived !== undefined || assignment.status !== undefined;
    const isNowArchived = Boolean(assignment.archived ?? assignment.isArchived ?? (assignment.status === 'archived'));
    const nextLogs = appendAuditEntry(
      isArchiveToggle ? 'archive' : 'update',
      'atqini',
      isArchiveToggle
        ? `${isNowArchived ? 'أرشفة' : 'استعادة'} واجب التجويد «أتقني»: ${existingAss?.title || id}`
        : `تعديل واجب التجويد «أتقني»: ${assignment.title || existingAss?.title || id}`,
      id
    );
    persistState({ atqiniAssignments: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(
      isArchiveToggle
        ? (isNowArchived ? 'تم أرشفة واجب «أتقني» ونقله إلى الواجبات المؤرشفة 📦' : 'تم إلغاء أرشفة الواجب واستعادته إلى الواجبات النشطة ✅')
        : 'تم تعديل واجب التجويد'
    );
  };

  const deleteAtqiniAssignment = async (id: string) => {
    const currentAtq = Array.isArray(masterStateRef.current.atqiniAssignments) ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const existingAss = currentAtq.find((a: AtqiniAssignment) => a.id === id);
    const next = currentAtq.filter((a: AtqiniAssignment) => a.id !== id);
    masterStateRef.current.atqiniAssignments = next;
    setAtqiniAssignments(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('delete', 'atqini', `حذف واجب التجويد «أتقني»: ${existingAss?.title || id}`, id);
    persistState({ atqiniAssignments: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('atqiniAssignments', id), _immediateSync: true });
    showToast('تم حذف واجب التجويد');
  };

  const saveAtqiniSubmission = async (sub: Partial<StudentAtqiniSubmission>) => {
    const currentSubs = deduplicateAtqiniSubmissions<StudentAtqiniSubmission>(
      Array.isArray(masterStateRef.current.studentAtqiniSubmissions)
        ? masterStateRef.current.studentAtqiniSubmissions
        : (Array.isArray(studentAtqiniSubmissions) ? studentAtqiniSubmissions : [])
    );

    const targetHijriDate = sub.hijriDate ? String(sub.hijriDate).trim() : '';

    // Locate existing submission by id OR by (assignmentId + studentId + hijriDate)
    const existingSub = currentSubs.find((s: StudentAtqiniSubmission) => {
      if (sub.id && s.id === sub.id) return true;
      if (s.assignmentId !== sub.assignmentId || s.studentId !== sub.studentId) return false;
      const sDate = s.hijriDate ? String(s.hijriDate).trim() : '';
      if (targetHijriDate && sDate) {
        return sDate === targetHijriDate;
      }
      if (!targetHijriDate && !sDate) {
        return true;
      }
      return false;
    });

    const resolvedHijriDate = targetHijriDate || (existingSub?.hijriDate ? String(existingSub.hijriDate).trim() : '');
    const stableId =
      existingSub?.id ||
      sub.id ||
      (resolvedHijriDate
        ? `atqs_${sub.assignmentId}_${sub.studentId}_${resolvedHijriDate}`
        : `atqs_${sub.assignmentId}_${sub.studentId}`);
    const nowIso = new Date().toISOString();

    const c1 = sub.isCompletedCorrectly !== undefined
      ? !!sub.isCompletedCorrectly
      : (existingSub?.isCompletedCorrectly ?? false);
    const c2 = sub.extractedExamplesDone !== undefined
      ? !!sub.extractedExamplesDone
      : (existingSub?.extractedExamplesDone ?? false);
    const c3 = sub.appliedDuringRecitation !== undefined
      ? !!sub.appliedDuringRecitation
      : (existingSub?.appliedDuringRecitation ?? false);

    const anyChecked = c1 || c2 || c3;
    const statusVal: 'completed' | 'not_started' | 'in_progress' | 'late' | 'pending' =
      sub.status || (anyChecked ? 'completed' : 'not_started');
    const scoreVal = sub.score !== undefined ? Number(sub.score) : (anyChecked ? 10 : 0);
    const ratingVal = sub.rating || (anyChecked ? 'ممتاز' : 'لم يُنجز');

    const finalizedSub: StudentAtqiniSubmission = {
      ...existingSub,
      ...sub,
      id: stableId,
      assignmentId: sub.assignmentId || existingSub?.assignmentId || '',
      studentId: sub.studentId || existingSub?.studentId || '',
      ...(resolvedHijriDate ? { hijriDate: resolvedHijriDate } : {}),
      ...(sub.hijriDateLabel || existingSub?.hijriDateLabel
        ? { hijriDateLabel: sub.hijriDateLabel || existingSub?.hijriDateLabel }
        : {}),
      status: statusVal,
      isCompletedCorrectly: c1,
      extractedExamplesDone: c2,
      appliedDuringRecitation: c3,
      rating: ratingVal,
      score: scoreVal,
      teacherNotes: sub.teacherNotes !== undefined ? sub.teacherNotes : (existingSub?.teacherNotes || ''),
      submittedAt: existingSub?.submittedAt || nowIso,
      evaluatedBy: currentUser?.name || existingSub?.evaluatedBy || 'معلمة الحلقة',
      updatedAt: nowIso
    };

    // Immutably remove any old/duplicate versions of this specific daily slot
    const filtered = currentSubs.filter((s: StudentAtqiniSubmission) => {
      if (s.id === stableId) return false;
      if (s.assignmentId === finalizedSub.assignmentId && s.studentId === finalizedSub.studentId) {
        const sDate = s.hijriDate ? String(s.hijriDate).trim() : '';
        if (resolvedHijriDate && sDate === resolvedHijriDate) return false;
        if (!resolvedHijriDate && !sDate) return false;
      }
      return true;
    });

    const next: StudentAtqiniSubmission[] = [...filtered, finalizedSub];
    masterStateRef.current.studentAtqiniSubmissions = next;
    setStudentAtqiniSubmissions(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_atqini_subs_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage write errors
    }

    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === finalizedSub.studentId);

    const nextLogs = appendAuditEntry(
      'grade',
      'atqiniSubmission',
      `تحديث واجب «أتقني» للطالبة ${studentObj?.name || finalizedSub.studentId}: ${anyChecked ? `الدرجة اليومية ${finalizedSub.score} (${finalizedSub.rating})` : 'لم يُنجز ❌'}`,
      stableId
    );

    persistState({ studentAtqiniSubmissions: next, auditLogs: nextLogs });
    showToast(anyChecked ? `تم حفظ الدرجة اليومية (${finalizedSub.score}) بنجاح ✅` : 'تم تحديث حالة الواجب: لم يُنجز');
  };

  const deleteStudentAtqiniSubmission = async (id: string) => {
    const currentSubs = masterStateRef.current.studentAtqiniSubmissions || studentAtqiniSubmissions;
    const subToDelete = currentSubs.find((s: StudentAtqiniSubmission) => s.id === id);
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === subToDelete?.studentId);
    const targetDate = subToDelete?.hijriDate ? String(subToDelete.hijriDate).trim() : '';
    const next = currentSubs.filter((s: StudentAtqiniSubmission) => {
      if (s.id === id) return false;
      if (
        subToDelete &&
        s.assignmentId === subToDelete.assignmentId &&
        s.studentId === subToDelete.studentId
      ) {
        const sDate = s.hijriDate ? String(s.hijriDate).trim() : '';
        if (targetDate && sDate === targetDate) return false;
        if (!targetDate && !sDate) return false;
      }
      return true;
    });
    masterStateRef.current.studentAtqiniSubmissions = next;
    setStudentAtqiniSubmissions(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_atqini_subs_local_v1', JSON.stringify(next));
      }
    } catch {
      // ignore storage write errors
    }
    const nextLogs = appendAuditEntry(
      'delete',
      'atqiniSubmission',
      `حذف تقييم واجب «أتقني» للطالبة ${studentObj?.name || subToDelete?.studentId || ''}`,
      id
    );
    persistState({ studentAtqiniSubmissions: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('studentAtqiniSubmissions', id) });
    showToast('تم حذف تقييم واجب التجويد بنجاح 🗑️');
  };

  const createChallenge = async (challenge: Partial<Challenge>) => {
    const newCh: Challenge = {
      id: challenge.id || `ch-${Date.now()}`,
      trackId: challenge.trackId || (tracks[0]?.id ?? 't-1'),
      circleId: challenge.circleId,
      title: challenge.title || 'تحدٍ قرآني جديد',
      type: challenge.type || 'thursday_challenge',
      description: challenge.description || '',
      startDate: challenge.startDate || new Date().toISOString().split('T')[0],
      endDate: challenge.endDate || new Date().toISOString().split('T')[0],
      requiredSurahs: challenge.requiredSurahs || '',
      repetitionRequirements: challenge.repetitionRequirements || '',
      completionConditions: challenge.completionConditions || '',
      dueDateDescription: challenge.dueDateDescription || '',
      maxTotalPoints: challenge.maxTotalPoints || 10,
      earlyPrepPoints: challenge.earlyPrepPoints || 2,
      includesPeerReview: challenge.includesPeerReview ?? true,
      tasks: challenge.tasks || [],
      status: challenge.status || 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...challenge
    };
    const currentCh = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const next = [...currentCh.filter((c: Challenge) => c.id !== newCh.id), newCh];
    masterStateRef.current.challenges = next;
    setChallenges(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('create', 'challenge', `إطلاق تحدٍ قرآني جديد: ${newCh.title}`, newCh.id);
    persistState({ challenges: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تم إطلاق التحدي القرآني: ${newCh.title}`);
    return newCh;
  };

  const updateChallenge = async (id: string, challenge: Partial<Challenge>) => {
    const currentCh = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const existingCh = currentCh.find((c: Challenge) => c.id === id);
    const next = currentCh.map((c: Challenge) => c.id === id ? { ...c, ...challenge, updatedAt: new Date().toISOString() } : c);
    masterStateRef.current.challenges = next;
    setChallenges(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('update', 'challenge', `تحديث بيانات التحدي القرآني: ${challenge.title || existingCh?.title || id}`, id);
    persistState({ challenges: next, auditLogs: nextLogs, _immediateSync: true });
    showToast('تم تحديث التحدي القرآني');
  };

  const archiveChallenge = async (id: string) => {
    const nowIso = new Date().toISOString();
    const currentCh = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const existingCh = currentCh.find((c: Challenge) => c.id === id);
    const next = currentCh.map((c: Challenge) =>
      c.id === id
        ? { ...c, isArchived: true, status: 'archived' as const, archivedAt: nowIso, updatedAt: nowIso }
        : c
    );
    masterStateRef.current.challenges = next;
    setChallenges(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('archive', 'challenge', `أرشفة التحدي القرآني مع حفظ سجلاته ونقاطه: ${existingCh?.title || id}`, id);
    persistState({ challenges: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تمت أرشفة التحدي «${existingCh?.title || ''}» مع الاحتفاظ بكامل نقاطه وسجلات الطالبات`);
  };

  const restoreChallenge = async (id: string) => {
    const nowIso = new Date().toISOString();
    const currentCh = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const existingCh = currentCh.find((c: Challenge) => c.id === id);
    const next = currentCh.map((c: Challenge) =>
      c.id === id
        ? { ...c, isArchived: false, status: 'active' as const, archivedAt: undefined, updatedAt: nowIso }
        : c
    );
    masterStateRef.current.challenges = next;
    setChallenges(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('update', 'challenge', `استعادة التحدي القرآني من الأرشيف: ${existingCh?.title || id}`, id);
    persistState({ challenges: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تمت استعادة التحدي «${existingCh?.title || ''}» إلى التحديات النشطة`);
  };

  const deleteChallenge = async (id: string) => {
    const currentCh = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const existingCh = currentCh.find((c: Challenge) => c.id === id);
    const next = currentCh.filter((c: Challenge) => c.id !== id);
    masterStateRef.current.challenges = next;
    setChallenges(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('delete', 'challenge', `حذف التحدي القرآني: ${existingCh?.title || id}`, id);
    persistState({ challenges: next, auditLogs: nextLogs, _deletedEntities: addDeletedEntity('challenges', id), _immediateSync: true });
    showToast('تم حذف التحدي');
  };

  const saveChallengeSubmission = async (sub: Partial<StudentChallengeSubmission>) => {
    const currentSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>(
      Array.isArray(masterStateRef.current.studentChallengeSubmissions)
        ? masterStateRef.current.studentChallengeSubmissions
        : (Array.isArray(studentChallengeSubmissions) ? studentChallengeSubmissions : [])
    );

    const existingSub = currentSubs.find(
      (s: StudentChallengeSubmission) =>
        (sub.id && s.id === sub.id) ||
        (s.challengeId === sub.challengeId && s.studentId === sub.studentId)
    );

    const cleanId = existingSub?.id || sub.id || `cs_${sub.challengeId}_${sub.studentId}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const currentChallenges = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const studentObj = currentStudents.find((s: Student) => s.id === sub.studentId);
    const circleObj = currentCircles.find((c: Circle) => c.id === studentObj?.circleId);
    const targetChallenge = currentChallenges.find((c: Challenge) => c.id === (sub.challengeId || existingSub?.challengeId));
    const resolvedTrackId = sub.trackId || studentObj?.trackId || circleObj?.trackId || targetChallenge?.trackId || '';
    const nowIso = new Date().toISOString();

    const todayIso = getTodayISO();
    const thursdayIso = getThisWeekThursdayISO(todayIso);
    const selectedParsed = selectedDate ? parseDateInput(selectedDate) : null;
    const defaultChallengeDateKey = selectedParsed && selectedParsed.getDay() === 4
      ? selectedDate
      : getThisWeekThursdayISO(selectedDate || todayIso);
    const resolvedDateKey = sub.hijriDate || existingSub?.hijriDate || defaultChallengeDateKey;
    const resolvedHijriLabel = sub.hijriDateLabel || existingSub?.hijriDateLabel || formatHijriDate(resolvedDateKey, { includeWeekday: true });

    const isNotCompleted = sub.status === 'not_completed';
    const wasNotCompleted = existingSub?.status === 'not_completed';

    const earlyPoints = isNotCompleted
      ? 0
      : (sub.earlyPrepPointsEarned !== undefined
          ? Number(sub.earlyPrepPointsEarned)
          : (existingSub?.earlyPrepPointsEarned || 0));

    const isEarlyCompleted = isNotCompleted
      ? false
      : (sub.earlyAchievementCompleted !== undefined
          ? !!sub.earlyAchievementCompleted
          : (earlyPoints > 0));

    const normalizedTasksCompleted = isNotCompleted
      ? (Array.isArray(sub.tasksCompleted)
          ? sub.tasksCompleted.map((t: any) =>
              typeof t === 'object' && t !== null
                ? { ...t, completed: false, earnedPoints: 0 }
                : t
            )
          : [])
      : (sub.tasksCompleted ?? existingSub?.tasksCompleted ?? []);

    const normalizedPeerReview = isNotCompleted
      ? {
          ...(existingSub?.peerReviewEvaluation || {}),
          ...(sub.peerReviewEvaluation || {}),
          jointRevisionCompleted: false,
          commitmentScore: 0,
          detectedErrorsScore: 0,
          correctionScore: 0,
          collaborationScore: 0,
          onTimeScore: 0,
          totalEarned: 0
        }
      : (sub.peerReviewEvaluation ?? existingSub?.peerReviewEvaluation);

    const newSub: StudentChallengeSubmission = {
      ...existingSub,
      ...sub,
      id: cleanId,
      challengeId: sub.challengeId || existingSub?.challengeId || '',
      studentId: sub.studentId || existingSub?.studentId || '',
      ...(resolvedTrackId ? { trackId: resolvedTrackId } : {}),
      status: isNotCompleted ? 'not_completed' : 'completed',
      hijriDate: resolvedDateKey,
      hijriDateLabel: resolvedHijriLabel,
      partnerStudentId: sub.partnerStudentId ?? existingSub?.partnerStudentId,
      partnerStudentName: sub.partnerStudentName ?? existingSub?.partnerStudentName,
      tasksCompleted: normalizedTasksCompleted,
      earlyPrepPointsEarned: earlyPoints,
      earlyAchievementCompleted: isEarlyCompleted,
      peerReviewEvaluation: normalizedPeerReview,
      totalPointsEarned: isNotCompleted
        ? 0
        : (sub.totalPointsEarned !== undefined ? Number(sub.totalPointsEarned) : (existingSub?.totalPointsEarned || 0)),
      teacherNotes: sub.teacherNotes !== undefined ? sub.teacherNotes : (existingSub?.teacherNotes || ''),
      evaluatedBy: currentUser?.name || existingSub?.evaluatedBy || 'معلمة الحلقة',
      evaluatedAt: existingSub?.evaluatedAt || nowIso,
      updatedAt: nowIso
    };

    const filtered = currentSubs.filter(
      (s: StudentChallengeSubmission) =>
        s.id !== cleanId &&
        !(s.challengeId === newSub.challengeId && s.studentId === newSub.studentId)
    );
    const next: StudentChallengeSubmission[] = [...filtered, newSub];

    masterStateRef.current.studentChallengeSubmissions = next;
    setStudentChallengeSubmissions(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CHALLENGE_SUBS_LOCAL_KEY, JSON.stringify(next));
      } catch {}
    }

    const currentAtt = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );
    const existingAttOnDate = currentAtt.find(
      (a: AttendanceRecord) => a.studentId === newSub.studentId && a.date === resolvedDateKey
    );

    let nextAtt: AttendanceRecord[] = currentAtt;
    let rolledBackFromAutoAbsence = false;
    let syncedAbsenceStatus: AttendanceRecord['status'] | null = null;

    if (newSub.studentId) {
      if (isNotCompleted) {
        if (existingAttOnDate?.isLocked && existingAttOnDate?.isArchived) {
          showToast('سجل الحضور لهذا اليوم مؤرشف ومقفل — تم حفظ عدم الإنجاز دون تعديل سجل الحضور المؤرشف', 'info');
        } else {
          // Default to unexcused absence unless already marked absent_excused
          const targetAbsenceStatus: AttendanceRecord['status'] =
            existingAttOnDate?.status === 'absent_excused' ? 'absent_excused' : 'absent_unexcused';
          const autoFlag = existingAttOnDate?.status === 'absent_excused'
            ? !!existingAttOnDate.autoMarkedByChallenge
            : true;
          syncedAbsenceStatus = targetAbsenceStatus;
          nextAtt = upsertAttendanceForDates(
            newSub.studentId,
            [resolvedDateKey],
            studentObj?.circleId,
            false,
            false,
            targetAbsenceStatus,
            {
              trackId: resolvedTrackId,
              autoMarkedByChallenge: autoFlag,
              challengeId: newSub.challengeId,
              recordedByOverride: targetAbsenceStatus === 'absent_excused'
                ? (existingAttOnDate?.recordedBy || 'معلمة الحلقة')
                : 'تلقائي (عدم إنجاز التحدي)'
            }
          );
        }
      } else if (wasNotCompleted) {
        const wasAutoMarkedAbsent =
          !existingAttOnDate ||
          existingAttOnDate.status === 'unrecorded' ||
          existingAttOnDate.status === 'present' ||
          existingAttOnDate.autoMarkedByChallenge === true ||
          (existingAttOnDate.recordedBy || '').includes('تحديات') ||
          (existingAttOnDate.recordedBy || '').includes('عدم إنجاز التحدي');

        if (wasAutoMarkedAbsent && !(existingAttOnDate?.isLocked && existingAttOnDate?.isArchived)) {
          rolledBackFromAutoAbsence =
            existingAttOnDate?.status === 'absent_unexcused' || existingAttOnDate?.status === 'absent_excused';
          nextAtt = upsertAttendanceForDates(
            newSub.studentId,
            [resolvedDateKey],
            studentObj?.circleId,
            isEarlyCompleted ? true : undefined,
            true,
            'present',
            {
              trackId: resolvedTrackId,
              autoMarkedByChallenge: false,
              challengeId: newSub.challengeId,
              recordedByOverride: 'تلقائي (تحديات الخميس)'
            }
          );
        }
      } else {
        // Challenge-Driven Attendance: automatically mark student as "حاضرة" (Present) for challenge date, today, Thursday, and selectedDate
        const datesToSync = Array.from(new Set([resolvedDateKey, todayIso, thursdayIso, selectedDate].filter(Boolean)));
        nextAtt = upsertAttendanceForDates(
          newSub.studentId,
          datesToSync,
          studentObj?.circleId,
          isEarlyCompleted ? true : undefined,
          true,
          undefined,
          {
            trackId: resolvedTrackId,
            autoMarkedByChallenge: false,
            challengeId: newSub.challengeId
          }
        );
      }
    }

    const logDescription = isNotCompleted
      ? `رصد عدم إنجاز التحدي (${resolvedHijriLabel}) للطالبة ${studentObj?.name || newSub.studentId} وتسجيلها (${syncedAbsenceStatus === 'absent_excused' ? 'غائبة بعذر' : 'غائبة بدون عذر'}) في الحضور تلقائياً`
      : rolledBackFromAutoAbsence
        ? `تعديل نتيجة التحدي للطالبة ${studentObj?.name || newSub.studentId} إلى (تمت بنجاح) واستعادة حضورها ليوم ${resolvedHijriLabel} تلقائياً ✅`
        : `رصد نتيجة التحدي والمراجعة الثنائية للطالبة ${studentObj?.name || newSub.studentId} (${newSub.totalPointsEarned} نقطة) + تسجيل حضور الخميس تلقائياً ✅`;

    const nextLogs = appendAuditEntry('grade', 'challenge', logDescription, cleanId);
    persistState({ studentChallengeSubmissions: next, attendanceRecords: nextAtt, auditLogs: nextLogs });

    if (isNotCompleted) {
      showToast('تم رصد عدم الإنجاز وتسجيل الطالبة (غائبة) في الحضور تلقائياً');
    } else if (rolledBackFromAutoAbsence) {
      showToast('تم تعديل حالة التحدي إلى (تمت بنجاح) واستعادة حضور الطالبة ليوم الخميس تلقائياً ✅');
    } else {
      showToast('تم رصد نتيجة التحدي وتسجيل حضور الطالبة ليوم الخميس تلقائياً ✅');
    }
  };

  const toggleChallengeEarlyAchievement = async (challengeId: string, studentId: string) => {
    const currentSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>(
      Array.isArray(masterStateRef.current.studentChallengeSubmissions)
        ? masterStateRef.current.studentChallengeSubmissions
        : (Array.isArray(studentChallengeSubmissions) ? studentChallengeSubmissions : [])
    );

    const targetChallenge = (masterStateRef.current.challenges || challenges).find((c: Challenge) => c.id === challengeId);
    const maxPoints = targetChallenge?.maxTotalPoints || 10;
    const earlyBonus = targetChallenge?.earlyPrepPoints || 2;

    const existingSub = currentSubs.find(
      (s: StudentChallengeSubmission) =>
        s.challengeId === challengeId && s.studentId === studentId
    );

    const stableId = existingSub?.id || `cs_${challengeId}_${studentId}`;
    const nowIso = new Date().toISOString();

    const isCurrentlyAwarded = (existingSub?.earlyPrepPointsEarned ?? 0) > 0 || !!existingSub?.earlyAchievementCompleted;
    const nextAwarded = !isCurrentlyAwarded;
    const nextEarlyPoints = nextAwarded ? earlyBonus : 0;

    let updatedTasks = existingSub?.tasksCompleted ? [...existingSub.tasksCompleted] : [];
    if (targetChallenge?.tasks && targetChallenge.tasks.length > 0) {
      if (updatedTasks.length === 0) {
        updatedTasks = targetChallenge.tasks.map((t: any) => ({
          taskId: t.id,
          completed: false,
          earnedPoints: 0
        }));
      }
      const earlyTaskIndex = updatedTasks.findIndex((t: any) => {
        const def = targetChallenge.tasks.find((ct: any) => ct.id === t.taskId);
        return def && (def.name?.includes('المبكر') || def.name?.includes('الإنجاز') || def.name?.includes('التحضير'));
      });
      if (earlyTaskIndex >= 0) {
        const taskDef = targetChallenge.tasks.find((ct: any) => ct.id === updatedTasks[earlyTaskIndex].taskId);
        const taskMax = taskDef?.maxPoints ?? earlyBonus;
        updatedTasks[earlyTaskIndex] = {
          ...updatedTasks[earlyTaskIndex],
          completed: nextAwarded,
          earnedPoints: nextAwarded ? taskMax : 0
        };
      }
    }

    let nextTotalPoints = 0;
    if (existingSub) {
      if (nextAwarded) {
        nextTotalPoints = Math.min(maxPoints, (existingSub.totalPointsEarned || 0) + earlyBonus);
      } else {
        nextTotalPoints = Math.max(0, (existingSub.totalPointsEarned || earlyBonus) - earlyBonus);
      }
    } else {
      nextTotalPoints = nextAwarded ? earlyBonus : 0;
    }

    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);

    const finalizedSub: StudentChallengeSubmission = {
      ...existingSub,
      id: stableId,
      challengeId,
      studentId,
      ...(nextAwarded ? { status: 'completed' as const } : {}),
      partnerStudentId: studentObj?.partnerStudentId || existingSub?.partnerStudentId,
      partnerStudentName: studentObj?.partnerStudentName || existingSub?.partnerStudentName,
      tasksCompleted: updatedTasks,
      earlyPrepPointsEarned: nextEarlyPoints,
      earlyAchievementCompleted: nextAwarded,
      peerReviewEvaluation: existingSub?.peerReviewEvaluation,
      totalPointsEarned: Number(nextTotalPoints.toFixed(1)),
      teacherNotes: existingSub?.teacherNotes || '',
      evaluatedBy: currentUser?.name || existingSub?.evaluatedBy || 'معلمة الحلقة',
      evaluatedAt: existingSub?.evaluatedAt || nowIso,
      updatedAt: nowIso
    };

    const filtered = currentSubs.filter(
      (s: StudentChallengeSubmission) =>
        s.id !== stableId &&
        !(s.challengeId === challengeId && s.studentId === studentId)
    );

    const next: StudentChallengeSubmission[] = [...filtered, finalizedSub];
    masterStateRef.current.studentChallengeSubmissions = next;
    setStudentChallengeSubmissions(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CHALLENGE_SUBS_LOCAL_KEY, JSON.stringify(next));
      } catch {}
    }

    // Sync Challenge Early Achievement with Thursday/Today/SelectedDate Attendance & Early Prep sheet
    const todayIso = getTodayISO();
    const thursdayIso = getThisWeekThursdayISO(todayIso);
    const datesToSync = Array.from(new Set([existingSub?.hijriDate, todayIso, thursdayIso, selectedDate].filter(Boolean) as string[]));
    const nextAtt = upsertAttendanceForDates(
      studentId,
      datesToSync,
      studentObj?.circleId,
      nextAwarded,
      nextAwarded,
      undefined,
      nextAwarded ? { autoMarkedByChallenge: false, challengeId } : undefined
    );

    const studentName = studentObj?.name || studentId;
    const nextLogs = appendAuditEntry(
      'grade',
      'challenge',
      nextAwarded
        ? `منح نقطتي (+2) الإنجاز المبكر في التحدي للطالبة ${studentName} + تسجيل حضور وتحضير مبكر تلقائياً ✅`
        : `إلغاء نقطتي الإنجاز المبكر في التحدي للطالبة ${studentName}`,
      stableId
    );

    persistState({ studentChallengeSubmissions: next, attendanceRecords: nextAtt, auditLogs: nextLogs });
    showToast(
      nextAwarded
        ? `تم منح ${studentName} (+2 نقاط) وتسجيل حضورها وتحضيرها المبكر تلقائياً ⭐✅`
        : `تم إلغاء نقطتي الإنجاز المبكر لـ ${studentName} بنجاح`
    );
  };

  const toggleChallengeWeeklyStar = async (challengeId: string, studentId: string) => {
    const currentSubs = deduplicateChallengeSubmissions<StudentChallengeSubmission>(
      Array.isArray(masterStateRef.current.studentChallengeSubmissions)
        ? masterStateRef.current.studentChallengeSubmissions
        : (Array.isArray(studentChallengeSubmissions) ? studentChallengeSubmissions : [])
    );

    const existingSub = currentSubs.find(
      (s: StudentChallengeSubmission) =>
        s.challengeId === challengeId && s.studentId === studentId
    );

    const stableId = existingSub?.id || `cs_${challengeId}_${studentId}`;
    const nowIso = new Date().toISOString();

    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === studentId);
    const studentScore = allStudentScores[studentId];
    const autoQualified = studentScore ? studentScore.hasWeeklyStar : true;

    const currentlyAwarded = existingSub?.weeklyStarAwarded !== undefined
      ? existingSub.weeklyStarAwarded
      : autoQualified;
    const nextStarAwarded = !currentlyAwarded;

    const finalizedSub: StudentChallengeSubmission = {
      ...existingSub,
      id: stableId,
      challengeId,
      studentId,
      partnerStudentId: studentObj?.partnerStudentId || existingSub?.partnerStudentId,
      partnerStudentName: studentObj?.partnerStudentName || existingSub?.partnerStudentName,
      tasksCompleted: existingSub?.tasksCompleted || [],
      earlyPrepPointsEarned: existingSub?.earlyPrepPointsEarned ?? 0,
      earlyAchievementCompleted: existingSub?.earlyAchievementCompleted ?? false,
      weeklyStarAwarded: nextStarAwarded,
      peerReviewEvaluation: existingSub?.peerReviewEvaluation,
      totalPointsEarned: existingSub?.totalPointsEarned ?? 0,
      teacherNotes: existingSub?.teacherNotes || '',
      evaluatedBy: currentUser?.name || existingSub?.evaluatedBy || 'معلمة الحلقة',
      evaluatedAt: existingSub?.evaluatedAt || nowIso,
      updatedAt: nowIso
    };

    const filtered = currentSubs.filter(
      (s: StudentChallengeSubmission) =>
        s.id !== stableId &&
        !(s.challengeId === challengeId && s.studentId === studentId)
    );

    const next: StudentChallengeSubmission[] = [...filtered, finalizedSub];
    masterStateRef.current.studentChallengeSubmissions = next;
    setStudentChallengeSubmissions(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CHALLENGE_SUBS_LOCAL_KEY, JSON.stringify(next));
      } catch {}
    }

    const studentName = studentObj?.name || studentId;
    const nextLogs = appendAuditEntry(
      'grade',
      'challenge',
      nextStarAwarded
        ? `اعتماد ومنح «🌟 نجمة الانضباط الأسبوعي» للطالبة ${studentName}`
        : `إلغاء «🌟 نجمة الانضباط الأسبوعي» للطالبة ${studentName}`,
      stableId
    );

    persistState({ studentChallengeSubmissions: next, auditLogs: nextLogs });
    showToast(
      nextStarAwarded
        ? `تم اعتماد ومنح «🌟 نجمة الانضباط الأسبوعي» للطالبة ${studentName}`
        : `تم إلغاء نجمة الانضباط الأسبوعي لـ ${studentName}`
    );
  };

  const createMonthlyExam = async (exam: Partial<MonthlyExam>) => {
    const newExam: MonthlyExam = {
      id: exam.id || `ex-${Date.now()}`,
      trackId: exam.trackId || (tracks[0]?.id ?? 't-1'),
      circleId: exam.circleId,
      monthlyPlanId: exam.monthlyPlanId || 'mp-1',
      title: exam.title || 'اختبار شهري تمكيني',
      examDateHijri: exam.examDateHijri || '٢٥ جمادى الأولى',
      examDateGregorian: exam.examDateGregorian || new Date().toISOString().split('T')[0],
      requiredPortion: exam.requiredPortion || '',
      maxScore: exam.maxScore || 100,
      notes: exam.notes || '',
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...exam
    };
    const currentExams = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const next = [...currentExams.filter((e: MonthlyExam) => e.id !== newExam.id), newExam];
    masterStateRef.current.monthlyExams = next;
    setMonthlyExams(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(next));
      }
    } catch {}
    const nextLogs = appendAuditEntry('create', 'exam', `جدولة اختبار شهري جديد: ${newExam.title} (${newExam.examDateHijri})`, newExam.id);
    persistState({ monthlyExams: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(`تمت جدولة الاختبار الشهري: ${newExam.title}`);
    return newExam;
  };

  const updateMonthlyExam = async (id: string, exam: Partial<MonthlyExam>) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const currentExams = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const existingExam = currentExams.find((e: MonthlyExam) => e.id === id);
    const isArchiveToggle = exam.isArchived !== undefined;
    const nextArchived = exam.isArchived !== undefined ? Boolean(exam.isArchived) : Boolean(existingExam?.isArchived);
    const next = currentExams.map((e: MonthlyExam) => {
      if (e.id !== id) return e;
      const merged: MonthlyExam = {
        ...e,
        ...exam,
        updatedAt: nowIso
      };
      if (isArchiveToggle) {
        if (nextArchived) {
          merged.isArchived = true;
          merged.archivedAt = exam.archivedAt || e.archivedAt || nowIso;
          merged.archivedManually = exam.archivedManually ?? (!merged.archivedByCircleId);
        } else {
          merged.isArchived = false;
          merged.archivedManually = false;
          delete merged.archivedAt;
          delete merged.archivedByCircleId;
          delete merged.archivedCycleLabel;
        }
      }
      return merged;
    });
    masterStateRef.current.monthlyExams = next;
    setMonthlyExams(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(next));
      }
    } catch {}
    const targetTitle = exam.title || existingExam?.title || id;
    const nextLogs = appendAuditEntry(
      isArchiveToggle ? 'archive' : 'update',
      'exam',
      isArchiveToggle
        ? `${nextArchived ? 'أرشفة' : 'استعادة'} الاختبار الشهري: ${targetTitle}`
        : `تعديل بيانات الاختبار الشهري: ${targetTitle}`,
      id
    );
    persistState({ monthlyExams: next, auditLogs: nextLogs, _immediateSync: true });
    showToast(
      isArchiveToggle
        ? (nextArchived
            ? 'تمت أرشفة الاختبار الشهري ونقله إلى المؤرشفة'
            : 'تمت استعادة الاختبار الشهري إلى القائمة النشطة')
        : 'تم تعديل بيانات الاختبار الشهري'
    );
  };

  const deleteMonthlyExam = async (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const currentExams = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const existingExam = currentExams.find((e: MonthlyExam) => e.id === id);
    const nextExams = currentExams.filter((e: MonthlyExam) => e.id !== id);
    const currentResults = masterStateRef.current.studentExamResults || studentExamResults;
    const nextResults = currentResults.filter((r: StudentExamResult) => r.examId !== id);
    const removedResults = currentResults.filter((r: StudentExamResult) => r.examId === id);
    masterStateRef.current.monthlyExams = nextExams;
    masterStateRef.current.studentExamResults = nextResults;
    setMonthlyExams(nextExams);
    setStudentExamResults(nextResults);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
      }
    } catch {}
    const nextLogs = appendAuditEntry('delete', 'exam', `حذف الاختبار الشهري: ${existingExam?.title || id}`, id);
    persistState({
      monthlyExams: nextExams,
      studentExamResults: nextResults,
      auditLogs: nextLogs,
      _deletedEntities: mergeDeletedEntityMaps(
        addDeletedEntity('monthlyExams', id),
        { studentExamResults: removedResults.map((result: StudentExamResult) => result.id) }
      ),
      _immediateSync: true
    });
    showToast('تم حذف الاختبار الشهري بنجاح 🗑️');
  };

  const saveExamResult = async (result: Partial<StudentExamResult>) => {
    const cleanId = result.id || `er_${result.examId}_${result.studentId}`;
    const currentStudents = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const studentObj = currentStudents.find((s: Student) => s.id === result.studentId);
    const currentResults = masterStateRef.current.studentExamResults || studentExamResults;
    const existingIdx = currentResults.findIndex(
      (r: StudentExamResult) => r.id === cleanId || (r.examId === result.examId && r.studentId === result.studentId)
    );

    const resolvedStatus = result.status ?? (
      existingIdx >= 0
        ? (currentResults[existingIdx].status ?? (typeof currentResults[existingIdx].score === 'number' ? 'examined' : 'postponed'))
        : (typeof result.score === 'number' ? 'examined' : 'postponed')
    );

    const resolveNormalizedScore = (fallbackScore: number | null): number | null => {
      if (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') {
        return null;
      }
      if (resolvedStatus === 'absent_unexcused') {
        return 0;
      }
      if (result.score === null) {
        return null;
      }
      if (typeof result.score === 'number' && Number.isFinite(result.score)) {
        return result.score;
      }
      return fallbackScore;
    };

    let next: StudentExamResult[];
    if (existingIdx >= 0) {
      next = [...currentResults];
      const prev = next[existingIdx];
      next[existingIdx] = {
        ...prev,
        ...result,
        status: resolvedStatus,
        score: resolveNormalizedScore(prev.score ?? null),
        memorizationMistakes: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.memorizationMistakes ?? prev.memorizationMistakes ?? 0),
        tajweedErrors: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.tajweedErrors ?? prev.tajweedErrors ?? 0),
        warningsCount: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.warningsCount ?? prev.warningsCount ?? 0),
        notes: result.notes ?? prev.notes,
        examinerName: currentUser?.name || result.examinerName || prev.examinerName,
        evaluatedAt: new Date().toISOString()
      };
    } else {
      const newResult: StudentExamResult = {
        id: cleanId,
        examId: result.examId || '',
        studentId: result.studentId || '',
        status: resolvedStatus,
        score: resolveNormalizedScore(null),
        memorizationMistakes: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.memorizationMistakes ?? 0),
        tajweedErrors: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.tajweedErrors ?? 0),
        warningsCount: (resolvedStatus === 'postponed' || resolvedStatus === 'exempt') ? 0 : (result.warningsCount ?? 0),
        notes: result.notes || '',
        examinerName: currentUser?.name || result.examinerName || 'لجنة الاختبارات',
        evaluatedAt: new Date().toISOString(),
        customPortion: result.customPortion || '',
        signatureUrl: result.signatureUrl
      };
      next = [...currentResults, newResult];
    }
    masterStateRef.current.studentExamResults = next;
    setStudentExamResults(next);
    const savedEntry = existingIdx >= 0 ? next[existingIdx] : next[next.length - 1];
    const statusLabelMap: Record<string, string> = {
      examined: `الدرجة: ${savedEntry.score ?? '—'}`,
      postponed: 'لم تختبر / مؤجل',
      exempt: 'معفاة / غير مطالبة',
      absent_unexcused: 'غائبة بدون عذر (0)'
    };
    const nextLogs = appendAuditEntry(
      'grade',
      'exam',
      `رصد حالة الاختبار الشهري للطالبة ${studentObj?.name || result.studentId} (${statusLabelMap[resolvedStatus] || resolvedStatus})`,
      cleanId
    );
    persistState({ studentExamResults: next, auditLogs: nextLogs });
    showToast('تم حفظ حالة ونتيجة الاختبار الشهري بنجاح ✅');
  };

  const updateGradingConfig = async (trackId: string, config: Partial<TrackGradingConfig>) => {
    const current: TrackGradingConfig[] = masterStateRef.current.gradingConfigs || gradingConfigs || [];
    const currentTracks = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const trackObj = currentTracks.find((t: Track) => t.id === trackId);
    const existingIdx = current.findIndex((g: TrackGradingConfig) => g.trackId === trackId);
    let next: TrackGradingConfig[];
    if (existingIdx >= 0) {
      next = [...current];
      next[existingIdx] = {
        ...next[existingIdx],
        ...config,
        trackId
      };
    } else {
      const template = current[0] || (initialData as any).gradingConfigs?.[0];
      const newConfig: TrackGradingConfig = {
        ...template,
        id: `gc-${Date.now()}`,
        trackId,
        ...config
      };
      next = [...current, newConfig];
    }
    masterStateRef.current.gradingConfigs = next;
    setGradingConfigs(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(GRADING_CONFIGS_KEY, JSON.stringify(next));
      } catch {}
    }
    const nextLogs = appendAuditEntry('update', 'gradingConfig', `تحديث أوزان ومعايير نظام الدرجات للمسار: ${trackObj?.name || trackId}`, trackId);
    persistState({ gradingConfigs: next, auditLogs: nextLogs });
    showToast('تم حفظ وتحديث أوزان ومعايير نظام الدرجات بنجاح ⚖️');
  };

  const updateSettings = async (
    newSettings: Partial<InstitutionSettings>,
    silent?: boolean
  ): Promise<{ cloudSynced: boolean; queuedOffline: boolean; error?: string }> => {
    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;
    const next: InstitutionSettings = { ...baseSettings, ...newSettings };
    if ('logoUrl' in newSettings && (newSettings.logoUrl !== baseSettings.logoUrl || newSettings.logoUpdatedAt)) {
      const logoTimestamp = newSettings.logoUpdatedAt || new Date().toISOString();
      next.logoUpdatedAt = logoTimestamp;
      writeLocalInstitutionLogo(next.logoUrl || '', Date.parse(String(logoTimestamp)) || Date.now());
    }
    if (newSettings.staffProfiles || newSettings.staffOperations) {
      const mergedOps = mergeStaffProfilesMap(
        mergeStaffProfilesMap(baseSettings.staffProfiles, baseSettings.staffOperations),
        mergeStaffProfilesMap(newSettings.staffProfiles, newSettings.staffOperations)
      );
      next.staffProfiles = mergedOps;
    }
    delete (next as any).staffOperations;
    if (newSettings.certificateDefaults) {
      writeLocalCertificateDefaults(newSettings.certificateDefaults);
    }
    if (newSettings.mishkatCycleConfig) {
      writeLocalMishkatCycleConfig(newSettings.mishkatCycleConfig);
    }
    if (Array.isArray(newSettings.deletedMishkatBatchKeys)) {
      writeLocalDeletedMishkatBatchKeys(newSettings.deletedMishkatBatchKeys);
      next.deletedMishkatBatchKeys = Array.from(new Set(newSettings.deletedMishkatBatchKeys));
    }
    if (Array.isArray(newSettings.mishkatBatches)) {
      writeLocalMishkatBatches(newSettings.mishkatBatches);
    }
    if (Array.isArray(newSettings.deletedUpcomingCohortIds)) {
      writeLocalDeletedUpcomingCohortIds(newSettings.deletedUpcomingCohortIds);
      next.deletedUpcomingCohortIds = Array.from(new Set(newSettings.deletedUpcomingCohortIds));
    }
    if (Array.isArray(newSettings.upcomingCohorts)) {
      writeLocalUpcomingCohorts(newSettings.upcomingCohorts);
    }
    if (Array.isArray(newSettings.deletedSaqaaBatchKeys)) {
      writeLocalDeletedSaqaaBatchKeys(newSettings.deletedSaqaaBatchKeys);
      next.deletedSaqaaBatchKeys = Array.from(new Set(newSettings.deletedSaqaaBatchKeys));
    }
    if (Array.isArray(newSettings.saqaaBatches)) {
      writeLocalSaqaaBatches(newSettings.saqaaBatches);
    }
    if (Array.isArray(newSettings.saqaaWeeklySessions)) {
      writeLocalSaqaaWeeklySessions(newSettings.saqaaWeeklySessions);
    }
    if (newSettings.staffContractTemplates) {
      const mergedTpls = mergeStaffContractTemplatesMap(
        baseSettings.staffContractTemplates,
        newSettings.staffContractTemplates
      );
      next.staffContractTemplates = mergedTpls;
      writeLocalContractTemplates(mergedTpls);
    }
    if (newSettings.staffContracts) {
      const mergedCons = mergeStaffContractsMap(
        baseSettings.staffContracts,
        newSettings.staffContracts
      );
      next.staffContracts = mergedCons;
      writeLocalStaffContracts(mergedCons);
    }
    if (newSettings.financeBudget) {
      const cleanedBudget = stripFinanceUndefinedDeep(newSettings.financeBudget);
      next.financeBudget = cleanedBudget;
      writeLocalFinanceBudget(cleanedBudget);
    }
    if (newSettings.rafiqatAlUns) {
      lastLocalMutationTimeRef.current = Date.now();
      const baseRafiqat = baseSettings.rafiqatAlUns;
      const incomingRafiqat = newSettings.rafiqatAlUns;
      const mergedPeriodCards = {
        ...(baseRafiqat?.honorCardConfigsByPeriod || {}),
        ...(incomingRafiqat.honorCardConfigsByPeriod || {})
      };
      const cleanedRafiqat = stripRafiqatUndefinedDeep({
        ...incomingRafiqat,
        ...(incomingRafiqat.honorCardConfig
          ? { honorCardConfig: incomingRafiqat.honorCardConfig }
          : baseRafiqat?.honorCardConfig
            ? { honorCardConfig: baseRafiqat.honorCardConfig }
            : {}),
        ...(Object.keys(mergedPeriodCards).length > 0
          ? { honorCardConfigsByPeriod: mergedPeriodCards }
          : {})
      });
      next.rafiqatAlUns = cleanedRafiqat;
      writeLocalRafiqatConfig(cleanedRafiqat);
    }
    masterStateRef.current.settings = next;
    setSettings(next);
    if (!silent) {
      const changedKeys = Object.keys(newSettings);
      let summary = 'تحديث الإعدادات العامة والهوية البصرية للمقرأة';
      if (changedKeys.length === 1 && changedKeys[0] === 'logoUrl') {
        summary = newSettings.logoUrl ? 'تحديث شعار المقرأة الرسمي' : 'إزالة شعار المقرأة المرفوع';
      } else if (changedKeys.length === 1 && changedKeys[0] === 'sealImageUrl') {
        summary = newSettings.sealImageUrl ? 'رفع وتحديث صورة الختم الرسمي للمقرأة' : 'إزالة صورة الختم المرفوعة';
      } else if (changedKeys.length === 1 && changedKeys[0] === 'leaderSignatureUrl') {
        summary = newSettings.leaderSignatureUrl ? 'تحديث توقيع قائدة المقرأة المعتمد' : 'إزالة توقيع قائدة المقرأة';
      } else if (changedKeys.length === 1 && changedKeys[0] === 'showOfficialSeal') {
        summary = newSettings.showOfficialSeal ? 'تفعيل إظهار الختم الرسمي على الشهادات والتقارير' : 'إخفاء الختم الرسمي من الشهادات والتقارير';
      } else if (newSettings.certificateDefaults) {
        summary = 'حفظ الإعدادات الافتراضية الموحدة لشهادات الإنجاز';
      } else if (newSettings.mishkatCycleConfig) {
        summary = 'تحديث دورة الاشتراك والتسعير التلقائي لمسار مشكاة الغيم';
      } else if (newSettings.mishkatBatches) {
        summary = 'تحديث سجل دفعات مسار مشكاة الغيم';
      } else if (newSettings.saqaaBatches) {
        summary = 'تحديث سجل دفعات مسار سقاء الغيم';
      } else if (newSettings.saqaaWeeklySessions) {
        summary = 'تسجيل وتحديث الجلسات الأسبوعية لمسار سقاء الغيم';
      } else if (newSettings.staffContractTemplates) {
        summary = 'تحديث قوالب عقود التكليف والتعهد للكادر';
      } else if (newSettings.staffContracts) {
        summary = 'تحديث وتوقيع عقد تكليف وتعهد للكادر';
      } else if (newSettings.financeBudget) {
        summary = 'تحديث بيانات الإدارة المالية والميزانية الشهرية';
      } else if (newSettings.rafiqatAlUns) {
        summary = 'تحديث تحدي رفيقتا الأُنس ومزامنة الحضور';
      } else if (newSettings.upcomingCohorts) {
        summary = 'تحديث سجلات الدورات القادمة وتجهيز المسجلات';
      }
      const nextLogs = appendAuditEntry('update', 'settings', summary, 'settings-main');
      const res = await persistState({
        settings: next,
        auditLogs: nextLogs,
        _immediateSync: true
      });
      if (res.cloudSynced) {
        showToast('تم حفظ الإعدادات العامة للمقرأة ومزامنتها سحابياً ✅');
      } else if (res.queuedOffline) {
        showToast('تم حفظ الإعدادات محلياً في قائمة الانتظار، وستتم مزامنتها فور عودة الاتصال بالإنترنت ⏳', 'info');
      } else {
        showToast('تعذرت المزامنة السحابية للإعدادات، تم الاحتفاظ بنسخة محلية ⚠️', 'error');
      }
      return { cloudSynced: res.cloudSynced, queuedOffline: res.queuedOffline, error: res.error };
    } else {
      const res = await persistState({
        settings: next,
        _immediateSync: true
      });
      return { cloudSynced: res.cloudSynced, queuedOffline: res.queuedOffline, error: res.error };
    }
  };

  const closeCurrentMishkatCycleAsBatch = async (
    batch: MishkatBatchRecord,
    options?: {
      archiveWithdrawnStudents?: boolean;
      archivePlanIds?: string[];
      archiveCircleIds?: string[];
      archiveChallengeIds?: string[];
      archiveAtqiniIds?: string[];
      archiveExamIds?: string[];
      lockCycleLogs?: boolean;
      nextCycleConfig?: MishkatCycleConfig;
    }
  ) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();

    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;
    const allTracksList: Track[] = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const allCirclesList: Circle[] = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const batchTrackObj =
      allTracksList.find(t => t.id === batch.trackId) ||
      allTracksList.find(t => t.id === allCirclesList.find(c => (batch.circleIds || []).includes(c.id))?.trackId);
    const isSaqaaBatchTarget = Boolean(batchTrackObj && isSaqaaTrack(batchTrackObj));
    const existingBatches = isSaqaaBatchTarget
      ? (Array.isArray(baseSettings.saqaaBatches) ? baseSettings.saqaaBatches : [])
      : (Array.isArray(baseSettings.mishkatBatches) ? baseSettings.mishkatBatches : []);

    const currentPlans: MonthlyPlan[] = masterStateRef.current.monthlyPlans?.length
      ? masterStateRef.current.monthlyPlans
      : monthlyPlans;
    const planIdsToArchive = new Set(options?.archivePlanIds || []);
    const nextPlans = planIdsToArchive.size > 0
      ? currentPlans.map(p =>
          planIdsToArchive.has(p.id)
            ? {
                ...p,
                status: 'archived' as const,
                isArchived: true,
                archivedAt: p.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel,
                batchId: batch.id,
                updatedAt: nowIso
              }
            : p
        )
      : currentPlans;

    const currentCircles: Circle[] = masterStateRef.current.circles?.length
      ? masterStateRef.current.circles
      : circles;
    const circleIdsToArchive = new Set(options?.archiveCircleIds || []);
    const nextCircles = circleIdsToArchive.size > 0
      ? currentCircles.map(c =>
          circleIdsToArchive.has(c.id)
            ? {
                ...c,
                isArchived: true,
                archivedAt: c.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel,
                batchId: batch.id,
                updatedAt: nowIso
              }
            : c
        )
      : currentCircles;

    const currentStudents: Student[] = masterStateRef.current.students?.length
      ? masterStateRef.current.students
      : students;
    const withdrawnIdsToTag = new Set(batch.studentIds || []);
    const nextStudents = options?.archiveWithdrawnStudents
      ? currentStudents.map(s => {
          if (
            withdrawnIdsToTag.has(s.id) &&
            (s.status === 'archived' || Boolean(s.archived)) &&
            !s.batchId
          ) {
            return {
              ...s,
              batchId: batch.id,
              updatedAt: nowIso
            };
          }
          return s;
        })
      : currentStudents;

    const currentChallenges: Challenge[] = masterStateRef.current.challenges?.length
      ? masterStateRef.current.challenges
      : challenges;
    const challengeIdsToArchive = new Set(options?.archiveChallengeIds || []);
    const nextChallenges = challengeIdsToArchive.size > 0
      ? currentChallenges.map(ch =>
          challengeIdsToArchive.has(ch.id)
            ? {
                ...ch,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: ch.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel,
                batchId: batch.id,
                updatedAt: nowIso
              }
            : ch
        )
      : currentChallenges;

    const currentAtqini: AtqiniAssignment[] = masterStateRef.current.atqiniAssignments?.length
      ? masterStateRef.current.atqiniAssignments
      : atqiniAssignments;
    const atqiniIdsToArchive = new Set(options?.archiveAtqiniIds || []);
    const nextAtqini = atqiniIdsToArchive.size > 0
      ? currentAtqini.map(a =>
          atqiniIdsToArchive.has(a.id)
            ? {
                ...a,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel,
                batchId: batch.id,
                updatedAt: nowIso
              }
            : a
        )
      : currentAtqini;

    const currentExams: MonthlyExam[] = masterStateRef.current.monthlyExams?.length
      ? masterStateRef.current.monthlyExams
      : monthlyExams;
    const examIdsToArchive = new Set(options?.archiveExamIds || []);
    const nextExams = examIdsToArchive.size > 0
      ? currentExams.map(ex =>
          examIdsToArchive.has(ex.id)
            ? {
                ...ex,
                archived: true,
                isArchived: true,
                archivedManually: true,
                archivedAt: ex.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel,
                batchId: batch.id,
                updatedAt: nowIso
              }
            : ex
        )
      : currentExams;

    const currentDaily: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
      masterStateRef.current.dailyRecords || dailyRecords || []
    );
    const currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    const shouldLockCycleLogs = Boolean(options?.lockCycleLogs);
    const batchCircleSet = new Set(batch.circleIds || []);
    const batchStudentSet = new Set(batch.studentIds || []);
    const targetMonthIndex = resolveHijriMonthIndex(batch.cycleLabel || batch.startDateHijri || batch.name);
    const yearDigits = Number(toWesternDigits(batch.cycleLabel || batch.name || '').match(/\b(1[345]\d{2})\b/)?.[1] || getHijriParts().year);

    const isCycleRecordTarget = (rec: { circleId: string; studentId: string; date: string; isArchived?: boolean; isLocked?: boolean }): boolean => {
      if (rec.isArchived && rec.isLocked) return false;
      if (!batchCircleSet.has(rec.circleId) && !batchStudentSet.has(rec.studentId)) return false;
      if (circleIdsToArchive.has(rec.circleId)) return true;
      if (targetMonthIndex > 0) {
        return doesDateMatchHijriMonth(rec.date, targetMonthIndex, yearDigits);
      }
      return false;
    };

    const nextDaily = shouldLockCycleLogs
      ? currentDaily.map(r =>
          isCycleRecordTarget(r)
            ? {
                ...r,
                isArchived: true,
                isLocked: true,
                archivedAt: r.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel
              }
            : r
        )
      : currentDaily;

    const nextAtt = shouldLockCycleLogs
      ? currentAtt.map(a =>
          isCycleRecordTarget(a)
            ? {
                ...a,
                isArchived: true,
                isLocked: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: batch.cycleLabel
              }
            : a
        )
      : currentAtt;

    const currentChallengeSubs: StudentChallengeSubmission[] =
      masterStateRef.current.studentChallengeSubmissions?.length
        ? masterStateRef.current.studentChallengeSubmissions
        : studentChallengeSubmissions;
    const currentAtqiniSubs: StudentAtqiniSubmission[] =
      masterStateRef.current.studentAtqiniSubmissions?.length
        ? masterStateRef.current.studentAtqiniSubmissions
        : studentAtqiniSubmissions;
    const currentExamResults: StudentExamResult[] =
      masterStateRef.current.studentExamResults?.length
        ? masterStateRef.current.studentExamResults
        : studentExamResults;

    const targetTrackIdForSnap =
      batch.trackId ||
      nextCircles.find(c => batchCircleSet.has(c.id))?.trackId ||
      (masterStateRef.current.tracks || tracks).find((t: Track) => (isSaqaaBatchTarget ? isSaqaaTrack(t) : isMishkatTrack(t)))?.id ||
      't-1';

    const autoSnapshots =
      batch.challengesSnapshot && batch.atqiniSnapshot && batch.examsSnapshot
        ? null
        : buildBatchCycleSnapshots({
            trackId: targetTrackIdForSnap,
            circleIds: batch.circleIds || [],
            studentIds: batch.studentIds || [],
            circles: nextCircles,
            students: nextStudents,
            challenges: nextChallenges,
            studentChallengeSubmissions: currentChallengeSubs,
            atqiniAssignments: nextAtqini,
            studentAtqiniSubmissions: currentAtqiniSubs,
            monthlyExams: nextExams,
            studentExamResults: currentExamResults,
            dailyRecords: nextDaily,
            attendanceRecords: nextAtt,
            ...(challengeIdsToArchive.size > 0 ? { targetChallengeIds: Array.from(challengeIdsToArchive) } : {}),
            ...(atqiniIdsToArchive.size > 0 ? { targetAtqiniIds: Array.from(atqiniIdsToArchive) } : {}),
            ...(examIdsToArchive.size > 0 ? { targetExamIds: Array.from(examIdsToArchive) } : {})
          });

    const normalizedBatch: MishkatBatchRecord = {
      ...batch,
      ...(isSaqaaBatchTarget ? { trackId: targetTrackIdForSnap } : {}),
      ...(autoSnapshots
        ? {
            challengeIds: batch.challengeIds || autoSnapshots.challengeIds,
            atqiniIds: batch.atqiniIds || autoSnapshots.atqiniIds,
            examIds: batch.examIds || autoSnapshots.examIds,
            challengesSnapshot: batch.challengesSnapshot || autoSnapshots.challengesSnapshot,
            atqiniSnapshot: batch.atqiniSnapshot || autoSnapshots.atqiniSnapshot,
            examsSnapshot: batch.examsSnapshot || autoSnapshots.examsSnapshot,
            archivedChallenges: batch.archivedChallenges || batch.challengesSnapshot || autoSnapshots.archivedChallenges,
            archivedTajweed: batch.archivedTajweed || batch.atqiniSnapshot || autoSnapshots.archivedTajweed,
            archivedExams: batch.archivedExams || batch.examsSnapshot || autoSnapshots.archivedExams,
            attendanceStatsSnapshot: batch.attendanceStatsSnapshot || autoSnapshots.attendanceStatsSnapshot,
            recitationStatsSnapshot: batch.recitationStatsSnapshot || autoSnapshots.recitationStatsSnapshot
          }
        : {
            archivedChallenges: batch.archivedChallenges || batch.challengesSnapshot,
            archivedTajweed: batch.archivedTajweed || batch.atqiniSnapshot,
            archivedExams: batch.archivedExams || batch.examsSnapshot
          }),
      updatedAt: nowIso
    };
    const nextBatches = [
      normalizedBatch,
      ...existingBatches.filter(b => b.id !== normalizedBatch.id)
    ];
    if (isSaqaaBatchTarget) {
      writeLocalSaqaaBatches(nextBatches);
    } else {
      writeLocalMishkatBatches(nextBatches);
    }

    const nextCycleCfg = !isSaqaaBatchTarget && options?.nextCycleConfig
      ? { ...options.nextCycleConfig, updatedAt: nowIso }
      : baseSettings.mishkatCycleConfig;
    if (!isSaqaaBatchTarget && nextCycleCfg) {
      writeLocalMishkatCycleConfig(nextCycleCfg);
    }

    const nextSettings: InstitutionSettings = {
      ...baseSettings,
      ...(isSaqaaBatchTarget ? { saqaaBatches: nextBatches } : { mishkatBatches: nextBatches }),
      ...(!isSaqaaBatchTarget && nextCycleCfg ? { mishkatCycleConfig: nextCycleCfg } : {})
    };

    masterStateRef.current.settings = nextSettings;
    setSettings(nextSettings);

    if (planIdsToArchive.size > 0) {
      masterStateRef.current.monthlyPlans = nextPlans;
      setMonthlyPlans(nextPlans);
    }
    if (circleIdsToArchive.size > 0) {
      masterStateRef.current.circles = nextCircles;
      setCircles(nextCircles);
    }
    if (options?.archiveWithdrawnStudents) {
      masterStateRef.current.students = nextStudents;
      setStudents(nextStudents);
    }
    if (challengeIdsToArchive.size > 0) {
      masterStateRef.current.challenges = nextChallenges;
      setChallenges(nextChallenges);
    }
    if (atqiniIdsToArchive.size > 0) {
      masterStateRef.current.atqiniAssignments = nextAtqini;
      setAtqiniAssignments(nextAtqini);
    }
    if (examIdsToArchive.size > 0) {
      masterStateRef.current.monthlyExams = nextExams;
      setMonthlyExams(nextExams);
    }
    if (shouldLockCycleLogs) {
      masterStateRef.current.dailyRecords = nextDaily;
      masterStateRef.current.attendanceRecords = nextAtt;
      setDailyRecords(nextDaily);
      setAttendanceRecords(nextAtt);
    }

    try {
      if (typeof window !== 'undefined') {
        if (planIdsToArchive.size > 0) {
          localStorage.setItem('ghaith_monthly_plans_local_v1', JSON.stringify(nextPlans));
        }
        if (circleIdsToArchive.size > 0) {
          localStorage.setItem(CIRCLES_LOCAL_KEY, JSON.stringify(nextCircles));
        }
        if (options?.archiveWithdrawnStudents) {
          localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
        }
        if (challengeIdsToArchive.size > 0) {
          localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(nextChallenges));
        }
        if (atqiniIdsToArchive.size > 0) {
          localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(nextAtqini));
        }
        if (examIdsToArchive.size > 0) {
          localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
        }
        if (shouldLockCycleLogs) {
          localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(nextDaily));
          localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
        }
      }
    } catch {}

    const nextLogs = appendAuditEntry(
      'archive',
      'batch',
      `أرشفة شاملة لدفعة ${isSaqaaBatchTarget ? 'سقاء الغيم' : 'مشكاة الغيم'}: ${batch.name} (${batch.cycleLabel}) — طالبات: ${batch.initialStudentCount} • تحديات: ${challengeIdsToArchive.size} • تجويد: ${atqiniIdsToArchive.size} • اختبارات: ${examIdsToArchive.size}`,
      batch.id
    );

    await persistState({
      settings: nextSettings,
      ...(planIdsToArchive.size > 0 ? { monthlyPlans: nextPlans } : {}),
      ...(circleIdsToArchive.size > 0 ? { circles: nextCircles } : {}),
      ...(options?.archiveWithdrawnStudents ? { students: nextStudents } : {}),
      ...(challengeIdsToArchive.size > 0 ? { challenges: nextChallenges } : {}),
      ...(atqiniIdsToArchive.size > 0 ? { atqiniAssignments: nextAtqini } : {}),
      ...(examIdsToArchive.size > 0 ? { monthlyExams: nextExams } : {}),
      ...(shouldLockCycleLogs ? { dailyRecords: nextDaily, attendanceRecords: nextAtt } : {}),
      auditLogs: nextLogs,
      _immediateSync: true
    });

    showToast(`تمت الأرشفة الشاملة واعتماد «${batch.name}» في سجل الدفعات بنجاح ✅`);
  };

  const syncArchivedBatchCycleData = async (
    batchId: string,
    batchOverride?: MishkatBatchRecord
  ): Promise<MishkatBatchRecord | null> => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();

    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;
    const currentTracks: Track[] = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const currentCircles: Circle[] = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const existingMishkatBatches = Array.isArray(baseSettings.mishkatBatches) ? baseSettings.mishkatBatches : [];
    const existingSaqaaBatches = Array.isArray(baseSettings.saqaaBatches) ? baseSettings.saqaaBatches : [];
    const foundInSaqaa = existingSaqaaBatches.some(b => b.id === batchId);
    const inferredTrackObj =
      currentTracks.find(t => t.id === batchOverride?.trackId) ||
      currentTracks.find(t => t.id === currentCircles.find(c => (batchOverride?.circleIds || []).includes(c.id))?.trackId);
    const isSaqaaBatchTarget = foundInSaqaa || Boolean(inferredTrackObj && isSaqaaTrack(inferredTrackObj));
    const existingBatches = isSaqaaBatchTarget ? existingSaqaaBatches : existingMishkatBatches;
    const targetBatch = batchOverride || existingBatches.find(b => b.id === batchId);
    if (!targetBatch) return null;

    const currentStudents: Student[] = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentPlans: MonthlyPlan[] = masterStateRef.current.monthlyPlans?.length ? masterStateRef.current.monthlyPlans : monthlyPlans;
    const currentChallenges: Challenge[] = masterStateRef.current.challenges?.length ? masterStateRef.current.challenges : challenges;
    const currentChallengeSubs: StudentChallengeSubmission[] =
      masterStateRef.current.studentChallengeSubmissions?.length
        ? masterStateRef.current.studentChallengeSubmissions
        : studentChallengeSubmissions;
    const currentAtqini: AtqiniAssignment[] = masterStateRef.current.atqiniAssignments?.length ? masterStateRef.current.atqiniAssignments : atqiniAssignments;
    const currentAtqiniSubs: StudentAtqiniSubmission[] =
      masterStateRef.current.studentAtqiniSubmissions?.length
        ? masterStateRef.current.studentAtqiniSubmissions
        : studentAtqiniSubmissions;
    const currentExams: MonthlyExam[] = masterStateRef.current.monthlyExams?.length ? masterStateRef.current.monthlyExams : monthlyExams;
    const currentExamResults: StudentExamResult[] =
      masterStateRef.current.studentExamResults?.length
        ? masterStateRef.current.studentExamResults
        : studentExamResults;
    const currentDaily: DailyRecord[] = deduplicateDailyRecords<DailyRecord>(
      masterStateRef.current.dailyRecords || dailyRecords || []
    );
    const currentAtt: AttendanceRecord[] = deduplicateAttendanceRecords<AttendanceRecord>(
      masterStateRef.current.attendanceRecords || attendanceRecords || []
    );

    const targetTrackIdForBatch =
      targetBatch.trackId ||
      currentCircles.find(c => (targetBatch.circleIds || []).includes(c.id))?.trackId ||
      currentTracks.find(t => (isSaqaaBatchTarget ? isSaqaaTrack(t) : isMishkatTrack(t)))?.id ||
      't-1';

    const matched = findCycleTargetsForBatchSync(targetBatch, targetTrackIdForBatch, {
      circles: currentCircles,
      students: currentStudents,
      monthlyPlans: currentPlans,
      challenges: currentChallenges,
      studentChallengeSubmissions: currentChallengeSubs,
      atqiniAssignments: currentAtqini,
      studentAtqiniSubmissions: currentAtqiniSubs,
      monthlyExams: currentExams,
      studentExamResults: currentExamResults,
      dailyRecords: currentDaily,
      attendanceRecords: currentAtt
    });

    const mergedChallengeIds = Array.from(
      new Set([...(targetBatch.challengeIds || []), ...matched.challengeIds])
    );
    const mergedAtqiniIds = Array.from(
      new Set([...(targetBatch.atqiniIds || []), ...matched.atqiniIds])
    );
    const mergedExamIds = Array.from(
      new Set([...(targetBatch.examIds || []), ...matched.examIds])
    );

    const isArchivedTarget = targetBatch.status === 'archived';
    const challengeIdSet = new Set(mergedChallengeIds);
    const atqiniIdSet = new Set(mergedAtqiniIds);
    const examIdSet = new Set(mergedExamIds);
    const dailyIdSet = new Set(matched.dailyRecordIds);
    const attIdSet = new Set(matched.attendanceRecordIds);

    const nextChallenges = isArchivedTarget
      ? currentChallenges.map(ch =>
          challengeIdSet.has(ch.id)
            ? {
                ...ch,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: ch.archivedAt || nowIso,
                archivedCycleLabel: ch.archivedCycleLabel || targetBatch.cycleLabel,
                batchId: targetBatch.id,
                updatedAt: nowIso
              }
            : ch
        )
      : currentChallenges;

    const nextAtqini = isArchivedTarget
      ? currentAtqini.map(a =>
          atqiniIdSet.has(a.id)
            ? {
                ...a,
                status: 'archived' as const,
                archived: true,
                isArchived: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: a.archivedCycleLabel || targetBatch.cycleLabel,
                batchId: targetBatch.id,
                updatedAt: nowIso
              }
            : a
        )
      : currentAtqini;

    const nextExams = isArchivedTarget
      ? currentExams.map(ex =>
          examIdSet.has(ex.id)
            ? {
                ...ex,
                archived: true,
                isArchived: true,
                archivedManually: true,
                archivedAt: ex.archivedAt || nowIso,
                archivedCycleLabel: ex.archivedCycleLabel || targetBatch.cycleLabel,
                batchId: targetBatch.id,
                updatedAt: nowIso
              }
            : ex
        )
      : currentExams;

    const nextDaily = isArchivedTarget
      ? currentDaily.map(r =>
          dailyIdSet.has(r.id)
            ? {
                ...r,
                isArchived: true,
                isLocked: true,
                archivedAt: r.archivedAt || nowIso,
                archivedCycleLabel: r.archivedCycleLabel || targetBatch.cycleLabel
              }
            : r
        )
      : currentDaily;

    const nextAtt = isArchivedTarget
      ? currentAtt.map(a =>
          attIdSet.has(a.id)
            ? {
                ...a,
                isArchived: true,
                isLocked: true,
                archivedAt: a.archivedAt || nowIso,
                archivedCycleLabel: a.archivedCycleLabel || targetBatch.cycleLabel
              }
            : a
        )
      : currentAtt;

    const cycleSnapshots = buildBatchCycleSnapshots({
      trackId: targetTrackIdForBatch,
      circleIds: targetBatch.circleIds || [],
      studentIds: targetBatch.studentIds || (targetBatch.studentsSnapshot || []).map(s => s.studentId),
      circles: currentCircles,
      students: currentStudents,
      challenges: nextChallenges,
      studentChallengeSubmissions: currentChallengeSubs,
      atqiniAssignments: nextAtqini,
      studentAtqiniSubmissions: currentAtqiniSubs,
      monthlyExams: nextExams,
      studentExamResults: currentExamResults,
      dailyRecords: nextDaily,
      attendanceRecords: nextAtt,
      targetChallengeIds: mergedChallengeIds,
      targetAtqiniIds: mergedAtqiniIds,
      targetExamIds: mergedExamIds
    });

    const syncedBatch: MishkatBatchRecord = {
      ...targetBatch,
      ...(isSaqaaBatchTarget ? { trackId: targetTrackIdForBatch } : {}),
      isAutoDerived: false,
      challengeIds: cycleSnapshots.challengeIds,
      atqiniIds: cycleSnapshots.atqiniIds,
      examIds: cycleSnapshots.examIds,
      challengesSnapshot: cycleSnapshots.challengesSnapshot,
      atqiniSnapshot: cycleSnapshots.atqiniSnapshot,
      examsSnapshot: cycleSnapshots.examsSnapshot,
      archivedChallenges: cycleSnapshots.archivedChallenges,
      archivedTajweed: cycleSnapshots.archivedTajweed,
      archivedExams: cycleSnapshots.archivedExams,
      attendanceStatsSnapshot: cycleSnapshots.attendanceStatsSnapshot,
      recitationStatsSnapshot: cycleSnapshots.recitationStatsSnapshot,
      updatedAt: nowIso
    };

    const nextBatches = [
      syncedBatch,
      ...existingBatches.filter(b => b.id !== syncedBatch.id)
    ];
    if (isSaqaaBatchTarget) {
      writeLocalSaqaaBatches(nextBatches);
    } else {
      writeLocalMishkatBatches(nextBatches);
    }

    const nextSettings: InstitutionSettings = {
      ...baseSettings,
      ...(isSaqaaBatchTarget ? { saqaaBatches: nextBatches } : { mishkatBatches: nextBatches }),
      ...(!isSaqaaBatchTarget && isArchivedTarget && isJumadaBatch22Record(syncedBatch)
        ? { jumadaBatch22MigratedAt: baseSettings.jumadaBatch22MigratedAt || nowIso }
        : {})
    };

    masterStateRef.current.settings = nextSettings;
    setSettings(nextSettings);

    if (isArchivedTarget) {
      masterStateRef.current.challenges = nextChallenges;
      masterStateRef.current.atqiniAssignments = nextAtqini;
      masterStateRef.current.monthlyExams = nextExams;
      masterStateRef.current.dailyRecords = nextDaily;
      masterStateRef.current.attendanceRecords = nextAtt;
      setChallenges(nextChallenges);
      setAtqiniAssignments(nextAtqini);
      setMonthlyExams(nextExams);
      setDailyRecords(nextDaily);
      setAttendanceRecords(nextAtt);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ghaith_challenges_local_v1', JSON.stringify(nextChallenges));
          localStorage.setItem('ghaith_atqini_assignments_local_v1', JSON.stringify(nextAtqini));
          localStorage.setItem('ghaith_monthly_exams_local_v1', JSON.stringify(nextExams));
          localStorage.setItem('ghaith_daily_records_local_v1', JSON.stringify(nextDaily));
          localStorage.setItem('ghaith_attendance_local_v1', JSON.stringify(nextAtt));
        }
      } catch {}
    }

    const nextLogs = appendAuditEntry(
      'archive',
      'batch',
      `مزامنة بيانات الدورة والأرشيف للدفعة: ${syncedBatch.name} (${cycleSnapshots.challengesSnapshot.length} تحدي • ${cycleSnapshots.atqiniSnapshot.length} تجويد • ${cycleSnapshots.examsSnapshot.length} اختبار)`,
      syncedBatch.id
    );

    await persistState({
      settings: nextSettings,
      ...(isArchivedTarget
        ? {
            challenges: nextChallenges,
            atqiniAssignments: nextAtqini,
            monthlyExams: nextExams,
            dailyRecords: nextDaily,
            attendanceRecords: nextAtt
          }
        : {}),
      auditLogs: nextLogs,
      _immediateSync: true
    });

    return syncedBatch;
  };

  const launchUpcomingCohort = async (cohortId: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;
    const nowIso = new Date().toISOString();
    const todayIso = getTodayISO();
    const currentHijri = getHijriParts();
    const defaultJoinHijri = `${currentHijri.year}-${String(currentHijri.month).padStart(2, '0')}-${String(currentHijri.day).padStart(2, '0')}`;

    const baseSettings = (masterStateRef.current.settings || settings) as InstitutionSettings;
    const existingCohorts = Array.isArray(baseSettings.upcomingCohorts) ? baseSettings.upcomingCohorts : [];
    const targetCohort = existingCohorts.find(c => c.id === cohortId);
    if (!targetCohort) {
      throw new Error('الدورة القادمة غير موجودة');
    }
    if (targetCohort.status === 'activated') {
      return { activatedCount: 0, newCount: 0, continuingCount: 0 };
    }

    const currentTracks: Track[] = masterStateRef.current.tracks?.length ? masterStateRef.current.tracks : tracks;
    const currentCircles: Circle[] = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    const currentStudents: Student[] = masterStateRef.current.students?.length ? masterStateRef.current.students : students;
    const currentSubs: StudentSubscription[] = masterStateRef.current.studentSubscriptions?.length
      ? masterStateRef.current.studentSubscriptions
      : studentSubscriptions;

    const targetTrack = currentTracks.find(t => t.id === targetCohort.trackId);
    const isMishkat = isMishkatTrack(targetTrack);
    const trackActiveCircles = currentCircles.filter(
      c => c.trackId === targetCohort.trackId && !c.isArchived && (c as any).status !== 'archived'
    );
    const fallbackCircleId = trackActiveCircles[0]?.id || currentCircles.find(c => c.trackId === targetCohort.trackId)?.id || '';

    const cycleRangeLabel = formatHijriDateRangeLabel(targetCohort.startDateHijri, targetCohort.endDateHijri);
    const cycleLabel = cycleRangeLabel || targetCohort.name;
    const subscriptionCycleMonth = cycleRangeLabel
      ? `${targetCohort.name} (${cycleRangeLabel})`
      : targetCohort.name;
    const newBatchId = isMishkat ? `batch-${Date.now()}` : undefined;

    const launchablePreStudents = (targetCohort.students || []).filter(
      st => st && st.paymentStatus !== 'cancelled_before_start'
    );

    const nextStudentsMap = new Map<string, Student>();
    for (const s of currentStudents) {
      if (s && s.id) nextStudentsMap.set(s.id, s);
    }

    const usedCodes = new Set(currentStudents.map(s => String(s.code || '').trim()).filter(Boolean));
    const genUniqueCode = () => {
      for (let attempt = 0; attempt < 25; attempt++) {
        const candidate = `GH-${Math.floor(100 + Math.random() * 900)}`;
        if (!usedCodes.has(candidate)) {
          usedCodes.add(candidate);
          return candidate;
        }
      }
      const fallback = `GH-${String(Date.now()).slice(-4)}`;
      usedCodes.add(fallback);
      return fallback;
    };

    const nextSubsMap = new Map<string, StudentSubscription>();
    for (const sub of currentSubs) {
      if (sub && sub.id) nextSubsMap.set(sub.id, sub);
    }

    const activatedStudentIds: string[] = [];
    const batchCircleIdsSet = new Set<string>();
    const manualStudentOrigins: Record<string, 'continuing' | 'new'> = {};
    const batchCircleCounts = new Map<string, { circleName: string; teacherName?: string; count: number }>();

    let newCount = 0;
    let continuingCount = 0;
    let totalExpected = 0;
    let totalCollected = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let exemptCount = 0;

    launchablePreStudents.forEach((pre: UpcomingCohortStudent, idx: number) => {
      const targetCircleId = pre.targetCircleId || fallbackCircleId;
      const targetCircle = currentCircles.find(c => c.id === targetCircleId);
      const resolvedTrackId = targetCircle?.trackId || targetCohort.trackId;
      if (targetCircleId) {
        batchCircleIdsSet.add(targetCircleId);
        const existingCC = batchCircleCounts.get(targetCircleId);
        batchCircleCounts.set(targetCircleId, {
          circleName: targetCircle?.name || existingCC?.circleName || 'حلقة غير محددة',
          teacherName: targetCircle?.teacherName || existingCC?.teacherName,
          count: (existingCC?.count || 0) + 1
        });
      }

      const trimmedName = (pre.name || '').trim();
      const trimmedPhone = (pre.phone || '').trim();
      const trimmedPartner = (pre.partnerName || '').trim();
      const trimmedNotes = (pre.notes || '').trim();

      let resolvedStudentId = '';

      if (pre.enrollmentType === 'continuing') {
        continuingCount++;
        const sourceStudent =
          (pre.sourceStudentId ? nextStudentsMap.get(pre.sourceStudentId) : undefined) ||
          Array.from(nextStudentsMap.values()).find(
            s =>
              s.trackId === resolvedTrackId &&
              s.name.trim().replace(/\s+/g, ' ') === trimmedName.replace(/\s+/g, ' ')
          );

        if (sourceStudent) {
          resolvedStudentId = sourceStudent.id;
          const updated: Student = {
            ...sourceStudent,
            name: trimmedName || sourceStudent.name,
            phone: trimmedPhone || sourceStudent.phone || '',
            circleId: targetCircleId || sourceStudent.circleId,
            trackId: resolvedTrackId || sourceStudent.trackId,
            status: 'active',
            archived: false,
            ...(trimmedPartner ? { externalPartnerName: trimmedPartner } : {}),
            ...(trimmedNotes ? { notes: trimmedNotes } : {}),
            ...(newBatchId ? { batchId: newBatchId } : {}),
            restoredAt: nowIso,
            updatedAt: nowIso
          };
          delete updated.archivedAt;
          delete updated.archivedReason;
          nextStudentsMap.set(resolvedStudentId, updated);
        }
      } else {
        newCount++;
      }

      if (!resolvedStudentId) {
        resolvedStudentId = `s-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        const created: Student = {
          id: resolvedStudentId,
          code: genUniqueCode(),
          name: trimmedName || 'طالبة مسجلة',
          phone: trimmedPhone,
          joinDate: defaultJoinHijri,
          status: 'active',
          archived: false,
          trackId: resolvedTrackId,
          circleId: targetCircleId,
          ...(trimmedPartner ? { externalPartnerName: trimmedPartner } : {}),
          notes: trimmedNotes,
          ...(newBatchId ? { batchId: newBatchId } : {}),
          createdAt: nowIso,
          updatedAt: nowIso
        };
        nextStudentsMap.set(resolvedStudentId, created);
      }

      activatedStudentIds.push(resolvedStudentId);
      manualStudentOrigins[resolvedStudentId] = pre.enrollmentType === 'continuing' ? 'continuing' : 'new';

      const regPrice = Math.max(0, Number(targetCohort.registrationPrice) || 0);
      let subStatus: PaymentStatus = 'pending';
      let requiredAmount = regPrice;
      let paidAmount = 0;

      if (pre.paymentStatus === 'paid') {
        subStatus = 'paid';
        paidAmount = regPrice;
        totalExpected += regPrice;
        totalCollected += regPrice;
        paidCount++;
      } else if (pre.paymentStatus === 'exempt') {
        subStatus = 'exempt';
        requiredAmount = 0;
        paidAmount = 0;
        exemptCount++;
      } else {
        subStatus = 'pending';
        totalExpected += regPrice;
        pendingCount++;
      }

      const subId = `sub_${resolvedStudentId}_${targetCohort.id}`;
      const newSub: StudentSubscription = {
        id: subId,
        studentId: resolvedStudentId,
        trackId: resolvedTrackId,
        cycleMonth: subscriptionCycleMonth,
        requiredAmount,
        paidAmount,
        status: subStatus,
        paymentMethod: subStatus === 'exempt' ? 'exempt' : 'bank_transfer',
        paymentDate: todayIso,
        receiptNumber: '',
        signatureUrl: '',
        ...(newBatchId ? { batchId: newBatchId } : {}),
        notes: `تسجيل ${targetCohort.name}`,
        updatedAt: nowIso
      };
      nextSubsMap.set(subId, newSub);
    });

    const nextStudents = Array.from(nextStudentsMap.values());
    const nextSubs = Array.from(nextSubsMap.values());

    const nextCohorts = existingCohorts.map(c =>
      c.id === cohortId
        ? {
            ...c,
            status: 'activated' as const,
            activatedAt: nowIso,
            ...(newBatchId ? { activatedBatchId: newBatchId } : {}),
            updatedAt: nowIso
          }
        : c
    );
    writeLocalUpcomingCohorts(nextCohorts);

    let nextBatches = Array.isArray(baseSettings.mishkatBatches) ? [...baseSettings.mishkatBatches] : [];
    let nextCycleCfg = baseSettings.mishkatCycleConfig;

    if (isMishkat && newBatchId) {
      const circlesSummary: MishkatBatchCircleSummary[] = Array.from(batchCircleCounts.entries()).map(
        ([circleId, info]) => ({
          circleId,
          circleName: info.circleName,
          teacherName: info.teacherName,
          studentCount: info.count,
          withdrawnCount: 0,
          avgScorePercent: 0,
          avgAttendanceRate: 0
        })
      );

      const newActiveBatch: MishkatBatchRecord = {
        id: newBatchId,
        name: targetCohort.name,
        themeIcon: targetCohort.themeIcon || '🌙',
        accentColor: targetCohort.accentColor || '#8E5364',
        cycleLabel,
        startDateHijri: targetCohort.startDateHijri,
        endDateHijri: targetCohort.endDateHijri,
        status: 'active',
        initialStudentCount: launchablePreStudents.length,
        activeStudentCount: launchablePreStudents.length,
        continuingStudentCount: continuingCount,
        newStudentCount: newCount,
        withdrawnCount: 0,
        manualStudentOrigins,
        hasExplicitCircleSelection: true,
        customDefaultFee: Math.max(0, Number(targetCohort.registrationPrice) || 0),
        circleIds: Array.from(batchCircleIdsSet),
        studentIds: activatedStudentIds,
        planIds: [],
        circlesSummary,
        financialSummary: {
          totalExpected,
          totalCollected,
          totalRemaining: Math.max(0, totalExpected - totalCollected),
          paidCount,
          partialCount: 0,
          pendingCount,
          exemptCount
        },
        statsSummary: {
          successRatePercent: 0,
          attendanceRatePercent: 0,
          planCompletionPercent: 0
        },
        notes: targetCohort.notes || '',
        createdAt: nowIso,
        updatedAt: nowIso
      };

      nextBatches = [newActiveBatch, ...nextBatches.filter(b => b.id !== newBatchId)];
      writeLocalMishkatBatches(nextBatches);

      const baseCfg = {
        ...DEFAULT_MISHKAT_CYCLE_CONFIG,
        ...(baseSettings.mishkatCycleConfig || {})
      };
      nextCycleCfg = {
        ...baseCfg,
        cycleLabel,
        activeBatchId: newBatchId,
        activeBatchName: targetCohort.name,
        generalPrice: Math.max(0, Number(targetCohort.registrationPrice) || baseCfg.generalPrice),
        updatedAt: nowIso
      };
      writeLocalMishkatCycleConfig(nextCycleCfg);
    }

    const nextSettings: InstitutionSettings = {
      ...baseSettings,
      upcomingCohorts: nextCohorts,
      ...(isMishkat && newBatchId
        ? {
            mishkatBatches: nextBatches,
            mishkatCycleConfig: nextCycleCfg
          }
        : {})
    };

    masterStateRef.current.students = nextStudents;
    masterStateRef.current.studentSubscriptions = nextSubs;
    masterStateRef.current.settings = nextSettings;
    setStudents(nextStudents);
    setStudentSubscriptions(nextSubs);
    setSettings(nextSettings);

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_LOCAL_KEY, JSON.stringify(nextStudents));
        localStorage.setItem(SUBSCRIPTIONS_LOCAL_KEY, JSON.stringify(nextSubs));
      }
    } catch {}

    const nextLogs = appendAuditEntry(
      'create',
      'upcoming_cohort',
      `تفعيل وانطلاق الدورة: ${targetCohort.name} — إجمالي الطالبات: ${launchablePreStudents.length} (مستجدات: ${newCount}، مستمرات: ${continuingCount})`,
      targetCohort.id
    );

    await persistState({
      students: nextStudents,
      studentSubscriptions: nextSubs,
      settings: nextSettings,
      auditLogs: nextLogs,
      _immediateSync: true
    });

    showToast(`تم تفعيل وانطلاق «${targetCohort.name}» بنجاح! (${launchablePreStudents.length} طالبة) 🎉`);
    return {
      activatedCount: launchablePreStudents.length,
      newCount,
      continuingCount
    };
  };

  const downloadBackup = async () => {
    try {
      const currentData = {
        ...masterStateRef.current,
        currentUser,
        users,
        tracks,
        circles,
        students,
        monthlyPlans,
        studentPlans,
        dailyRecords,
        attendanceRecords,
        atqiniAssignments,
        studentAtqiniSubmissions,
        challenges,
        studentChallengeSubmissions,
        monthlyExams,
        studentExamResults,
        studentSubscriptions,
        gradingConfigs,
        settings,
        auditLogs,
        _deletedEntities: masterStateRef.current._deletedEntities || {},
        backupVersion: 1,
        exportedAt: new Date().toISOString()
      } as Record<string, any>;
      delete currentData._changedKeys;
      delete currentData._skipCloudPush;
      delete currentData._immediateSync;
      const jsonStr = JSON.stringify(currentData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GhaithAlGhaym_backup_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('تم تحميل ملف النسخة الاحتياطية بنجاح 📁');
    } catch (err: any) {
      showToast('تعذر تنزيل النسخة: ' + err.message, 'error');
    }
  };

  const restoreBackup = async (backupData: any) => {
    try {
      if (!backupData || !backupData.tracks || !backupData.students) {
        throw new Error('صيغة النسخة الاحتياطية غير صالحة');
      }
      const arrayFields = [
        'users', 'tracks', 'circles', 'students', 'monthlyPlans', 'studentPlans',
        'dailyRecords', 'attendanceRecords', 'atqiniAssignments', 'studentAtqiniSubmissions',
        'challenges', 'studentChallengeSubmissions', 'monthlyExams', 'studentExamResults',
        'studentSubscriptions', 'gradingConfigs', 'auditLogs'
      ];
      const normalizedBackup = { ...backupData, settings: backupData.settings || initialData.settings };
      delete normalizedBackup.backupVersion;
      delete normalizedBackup.exportedAt;
      delete normalizedBackup._changedKeys;
      delete normalizedBackup._skipCloudPush;
      delete normalizedBackup._immediateSync;
      arrayFields.forEach(field => {
        if (!Array.isArray(normalizedBackup[field])) normalizedBackup[field] = [];
      });
      if (!normalizedBackup._deletedEntities || typeof normalizedBackup._deletedEntities !== 'object') {
        normalizedBackup._deletedEntities = {};
      }
      masterStateRef.current = {};
      applyState(normalizedBackup);
      const nextLogs = appendAuditEntry('update', 'settings', 'استعادة قاعدة البيانات بالكامل من ملف نسخة احتياطية', 'backup-restore');
      persistState({ ...normalizedBackup, auditLogs: nextLogs, _replaceState: true });
      showToast('تمت استعادة قاعدة البيانات بالكامل بنجاح');
      return true;
    } catch (err: any) {
      showToast(err.message, 'error');
      return false;
    }
  };

  const resetSampleData = async () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(ATTENDANCE_LOCAL_KEY);
        localStorage.removeItem(DAILY_RECORDS_LOCAL_KEY);
        localStorage.removeItem(CHALLENGE_SUBS_LOCAL_KEY);
        localStorage.removeItem(TRACKS_LOCAL_KEY);
        localStorage.removeItem(CIRCLES_LOCAL_KEY);
        localStorage.removeItem(SUBSCRIPTIONS_LOCAL_KEY);
        localStorage.removeItem(STUDENT_PLANS_LOCAL_KEY);
      } catch {}
    }
    masterStateRef.current = {};
    applyState({ ...initialData, _deletedEntities: {} });
    const nextLogs = appendAuditEntry('update', 'settings', 'إعادة ضبط النظام إلى البيانات النموذجية الأصلية', 'system-reset');
    persistState({ ...initialData, auditLogs: nextLogs, _deletedEntities: {}, _replaceState: true });
    showToast('تمت إعادة ضبط البيانات النموذجية بنجاح');
  };

  const createUser = async (user: Partial<User>) => {
    // 1. Developer is a fixed account, cannot create another developer
    if (user.role === 'developer') {
      showToast('حساب المطور التقني حساب ثابت ولا يمكن إضافة مطور آخر ⛔', 'error');
      throw new Error('حساب المطور ثابت');
    }

    // 2. Owner or Leader can be created by Developer or Owner
    if (user.role === 'owner' || user.role === 'leader') {
      if (
        currentUser?.role !== 'developer' &&
        currentUser?.role !== 'owner' &&
        currentUser?.role !== 'leader' &&
        !isTechnicalDeveloper(currentUser)
      ) {
        showToast('تعيين مالك المنصة أو قائدة المقرأة متاح حصرياً للمطور أو مالك المنصة ⛔', 'error');
        throw new Error('غير مصرح بإنشاء هذا الحساب');
      }
    }

    // Lock pending local changes BEFORE any async work so background cloud polling never overwrites the new teacher
    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;

    const newId = String(user.id || 'u-' + Date.now()).trim();
    const newRole = user.role || 'teacher';
    const isStaffRole = newRole === 'supervisor' || newRole === 'teacher';
    const nowIso = new Date().toISOString();
    const cleanCircleIds = Array.isArray(user.circleIds)
      ? user.circleIds.filter(Boolean).map(String)
      : Array.isArray(user.assignedCircles)
      ? user.assignedCircles.filter(Boolean).map(String)
      : [];
    const cleanPasscode = String(user.passcode ?? user.pin ?? '').trim();
    const defaultTitle =
      newRole === 'owner'
        ? 'مالك المنصة العام'
        : newRole === 'leader'
        ? 'قائدة مقرأة غيث الغيم'
        : newRole === 'supervisor'
        ? 'مشرفة حلقات'
        : 'معلمة حلقة';

    const rawNewUser: User = {
      ...deepCleanForFirestore(user),
      id: newId,
      name: String(user.name || 'عضوة جديدة').trim(),
      role: newRole,
      title: String(user.title || defaultTitle).trim(),
      email: typeof user.email === 'string' ? user.email.trim() : '',
      phone: typeof user.phone === 'string' ? user.phone.trim() : '',
      circleIds: cleanCircleIds,
      assignedCircles: cleanCircleIds,
      icon: String(user.icon || user.avatarIcon || 'mushaf'),
      avatarIcon: String(user.avatarIcon || user.icon || 'mushaf'),
      avatarColor: String(user.avatarColor || '#ad4e00'),
      signatureUrl: typeof user.signatureUrl === 'string' ? user.signatureUrl : '',
      passcode: cleanPasscode,
      pin: cleanPasscode,
      status: 'active',
      isActive: true,
      ...(isStaffRole
        ? {
            workingHours: String(user.workingHours || getDefaultWorkingHoursForRole(newRole)),
            monthlySalary:
              typeof user.monthlySalary === 'number' && Number.isFinite(user.monthlySalary)
                ? user.monthlySalary
                : getDefaultMonthlySalaryForRole(newRole),
            tasks:
              Array.isArray(user.tasks) && user.tasks.length > 0
                ? user.tasks.map(t => ({
                    id: String(t.id || `${newId}-t-${Date.now()}`),
                    title: String(t.title || ''),
                    completed: Boolean(t.completed),
                    createdAt: String(t.createdAt || nowIso),
                    ...(t.completedAt ? { completedAt: String(t.completedAt) } : {})
                  }))
                : getDefaultTasksForUser({ id: newId, role: newRole }),
            leaderPrivateNotes: typeof user.leaderPrivateNotes === 'string' ? user.leaderPrivateNotes : ''
          }
        : {}),
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const newUser: User = sanitizeStaffUserForFirestore(rawNewUser) as User;

    if (isStaffRole) {
      const mergedProfiles = mergeStaffProfilesMap(
        readLocalStaffProfiles(),
        masterStateRef.current.settings?.staffProfiles,
        {
          [newUser.id]: {
            workingHours: newUser.workingHours || '',
            monthlySalary: newUser.monthlySalary ?? 0,
            tasks: Array.isArray(newUser.tasks) ? newUser.tasks : [],
            leaderPrivateNotes: newUser.leaderPrivateNotes || '',
            updatedAt: nowIso
          }
        }
      );
      writeLocalStaffProfiles(mergedProfiles);
    }

    const baseUsersList: User[] = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
    const next = sanitizeUsersList([
      ...baseUsersList.filter(existing => existing.id !== newUser.id),
      newUser
    ]);
    masterStateRef.current.users = next;
    setUsers(next);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('ghaith_staff_users', JSON.stringify(next));
      } catch {}
    }

    // Sync assigned circleIds onto circles (teacherId/teacherName or supervisorId/supervisorName)
    let nextCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    if (Array.isArray(newUser.circleIds) && newUser.circleIds.length > 0) {
      const assignedSet = new Set(newUser.circleIds);
      nextCircles = nextCircles.map((c: Circle) => {
        if (!assignedSet.has(c.id)) return c;
        if (newUser.role === 'teacher') {
          return { ...c, teacherId: newUser.id, teacherName: newUser.name, updatedAt: nowIso };
        }
        if (newUser.role === 'supervisor') {
          return { ...c, supervisorId: newUser.id, supervisorName: newUser.name, updatedAt: nowIso };
        }
        return c;
      });
      masterStateRef.current.circles = nextCircles;
      setCircles(nextCircles);
    }

    const nextLogs = appendAuditEntry(
      'create',
      'auth',
      `إضافة حساب جديد في الكادر: ${newUser.name} (${newUser.title || newUser.role})`,
      newUser.id
    );

    // Prepare unified state in masterStateRef and localStorage first
    persistState({
      users: next,
      circles: nextCircles,
      auditLogs: nextLogs,
      _skipCloudPush: true
    });

    // Write directly to the exact same Firestore document (institution_database/master_state) monitored by onSnapshot
    if (!isLocalDemoMode) {
      setCloudStatus('syncing');
      try {
        await pushStaffUsersToCloudDirect(
          next,
          nextCircles,
          masterStateRef.current._deletedEntities
        );
        hasPendingLocalChangesRef.current = false;
        setCloudStatus('connected');
        setLastSynced(new Date());
        // Synchronize auditLogs shard cleanly in the background without pushing heavy shards unnecessarily
        pushStateToCloud({
          ...masterStateRef.current,
          _changedKeys: ['auditLogs']
        }).catch(() => {});
        showToast(`تمت إضافة وحفظ ${newUser.name} بالمنصب (${newUser.title || newUser.role}) في السحابة بنجاح ✅`);
      } catch (cloudErr: any) {
        hasPendingLocalChangesRef.current = false;
        setCloudStatus('error');
        const errMsg =
          cloudErr?.message ||
          cloudErr?.code ||
          String(cloudErr || 'خطأ في الصلاحيات أو الاتصال بقاعدة البيانات');
        console.error('Firestore save error in createUser:', cloudErr);
        showToast(`تعذر الحفظ في سحابة Firebase: ${errMsg}`, 'error', 8000);
        throw new Error(`Firebase: ${errMsg}`);
      }

      // Non-blocking sync to authorized_staff collection for direct email login lookup
      if (newUser.email) {
        const cleanEmail = newUser.email.trim().toLowerCase();
        setDoc(doc(db, 'authorized_staff', cleanEmail), {
          email: cleanEmail,
          staffId: newUser.id,
          role: newUser.role,
          name: newUser.name,
          passcode: newUser.passcode || '',
          pin: newUser.passcode || '',
          status: 'active',
          active: true,
          updatedAt: nowIso
        }).catch(e => {
          console.warn('authorized_staff write notice:', e);
        });
      }
    } else {
      hasPendingLocalChangesRef.current = false;
      showToast(`تمت إضافة وحفظ ${newUser.name} بالمنصب (${newUser.title || newUser.role}) بنجاح ✅`);
    }

    return newUser;
  };

  const updateUser = async (id: string, user: Partial<User>, silent?: boolean) => {
    const baseUsers: User[] = masterStateRef.current.users?.length ? masterStateRef.current.users : users;
    const target =
      baseUsers.find(u => u.id === id) ||
      (id === 'u-omar' || id === 'u-founder-omar' ? baseUsers.find(u => isExactFounderOmar(u)) : undefined) ||
      (id === 'u-owner' ? baseUsers.find(u => isExactOwnerReefa(u)) : undefined);
    if (!target) return;
    const effectiveTargetId = target.id;

    const isCurrentFullAdmin =
      currentUser?.role === 'developer' ||
      currentUser?.role === 'owner' ||
      currentUser?.role === 'leader' ||
      isTechnicalDeveloper(currentUser);
    if (!isCurrentFullAdmin && currentUser?.id !== effectiveTargetId && currentUser?.id !== id) {
      showToast('تعديل بيانات الحسابات متاح لإدارة المنصة فقط', 'error');
      return;
    }

    lastLocalMutationTimeRef.current = Date.now();
    hasPendingLocalChangesRef.current = true;

    const nowIso = new Date().toISOString();
    const cleanedUpdates = deepCleanForFirestore(user) || {};
    const isTargetOmar = isExactFounderOmar(target);
    const isTargetReefa = isExactOwnerReefa(target);

    const nextUsers = sanitizeUsersList(
      baseUsers.map(u => {
        const matchesUser =
          u.id === effectiveTargetId ||
          u.id === id ||
          (isTargetOmar && isExactFounderOmar(u)) ||
          (isTargetReefa && isExactOwnerReefa(u));
        if (!matchesUser) return u;
        const merged = {
          ...u,
          ...cleanedUpdates,
          id: u.id,
          updatedAt: nowIso
        };
        return sanitizeStaffUserForFirestore(merged) as User;
      })
    );
    masterStateRef.current.users = nextUsers;
    setUsers(nextUsers);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('ghaith_staff_users', JSON.stringify(nextUsers));
      } catch {}
    }
    const updated =
      nextUsers.find(u => u.id === effectiveTargetId) ||
      (isTargetOmar ? nextUsers.find(u => isExactFounderOmar(u)) : undefined) ||
      (isTargetReefa ? nextUsers.find(u => isExactOwnerReefa(u)) : undefined);
    if (
      updated &&
      (currentUser?.id === effectiveTargetId ||
        currentUser?.id === id ||
        (isTargetOmar && isExactFounderOmar(currentUser)) ||
        (isTargetReefa && isExactOwnerReefa(currentUser)))
    ) {
      setCurrentUser(updated);
    }

    if (effectiveTargetId === 'u-dev' || target.role === 'developer' || target.email?.trim().toLowerCase() === 'yr.play.com@gmail.com') {
      if (user.passcode && typeof window !== 'undefined') {
        localStorage.setItem('ghaith_dev_passcode', user.passcode.trim());
      }
    } else if (effectiveTargetId === 'u-owner' || target.role === 'owner' || user.role === 'owner') {
      if (user.passcode && typeof window !== 'undefined') {
        localStorage.setItem('ghaith_owner_passcode', user.passcode.trim());
      }
    }

    let nextCircles = masterStateRef.current.circles?.length ? masterStateRef.current.circles : circles;
    if (user.name || Array.isArray(user.circleIds)) {
      const assignedSet = Array.isArray(user.circleIds) ? new Set(user.circleIds) : null;
      const effectiveRole = updated?.role || target.role;
      const effectiveName = updated?.name || target.name;
      nextCircles = nextCircles.map((c: Circle) => {
        let changed = false;
        let tId = c.teacherId;
        let tName = c.teacherName;
        let sId = c.supervisorId;
        let sName = c.supervisorName;

        if (assignedSet) {
          if (effectiveRole === 'teacher') {
            if (assignedSet.has(c.id)) {
              tId = effectiveTargetId;
              tName = effectiveName;
              changed = true;
            } else if (c.teacherId === effectiveTargetId) {
              tId = '';
              tName = 'غير محدد';
              changed = true;
            }
          } else if (effectiveRole === 'supervisor') {
            if (assignedSet.has(c.id)) {
              sId = effectiveTargetId;
              sName = effectiveName;
              changed = true;
            } else if (c.supervisorId === effectiveTargetId) {
              sId = '';
              sName = 'غير محدد';
              changed = true;
            }
          }
        }
        if (tId === effectiveTargetId && user.name) {
          tName = user.name;
          changed = true;
        }
        if (sId === effectiveTargetId && user.name) {
          sName = user.name;
          changed = true;
        }
        return changed
          ? { ...c, teacherId: tId, teacherName: tName, supervisorId: sId, supervisorName: sName, updatedAt: nowIso }
          : c;
      });
      masterStateRef.current.circles = nextCircles;
      setCircles(nextCircles);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ghaith_circles_local_v1', JSON.stringify(nextCircles));
        }
      } catch {}
    }

    if (!silent) {
      const isPermissionsOnly = Object.keys(user).length === 1 && 'permissions' in user;
      const isPasscodeOnly = Object.keys(user).length === 1 && 'passcode' in user;
      const logDetail = isPermissionsOnly
        ? `تحديث صلاحيات الوصول لحساب الكادر: ${updated?.name || target.name}`
        : isPasscodeOnly
        ? `تحديث الرمز السري للدخول لحساب: ${updated?.name || target.name}`
        : `تعديل بيانات/منصب حساب الكادر: ${updated?.name || target.name} (${updated?.title || updated?.role || target.role})`;
      const nextLogs = appendAuditEntry('update', 'auth', logDetail, effectiveTargetId);
      persistState({ users: nextUsers, circles: nextCircles, auditLogs: nextLogs, _skipCloudPush: true });
    } else {
      persistState({ users: nextUsers, circles: nextCircles, _skipCloudPush: true });
    }

    if (!isLocalDemoMode) {
      const syncTask = async () => {
        setCloudStatus('syncing');
        hasPendingLocalChangesRef.current = true;
        try {
          await pushStaffUsersToCloudDirect(
            nextUsers,
            nextCircles,
            masterStateRef.current._deletedEntities,
            masterStateRef.current.settings
          );

          if (updated?.email) {
            const cleanEmail = updated.email.trim().toLowerCase();
            await setDoc(
              doc(db, 'authorized_staff', cleanEmail),
              {
                email: cleanEmail,
                staffId: updated.id,
                role: updated.role,
                name: updated.name,
                passcode: updated.passcode || '',
                pin: updated.passcode || '',
                ...(updated.welcomeTitle ? { welcomeTitle: updated.welcomeTitle } : {}),
                status: 'active',
                active: true,
                updatedAt: nowIso
              },
              { merge: true }
            );
          }

          if (!silent) {
            await pushStateToCloud({
              ...masterStateRef.current,
              _changedKeys: ['auditLogs']
            });
          }
          hasPendingLocalChangesRef.current = false;
          setCloudStatus('connected');
          setLastSynced(new Date());
        } catch (cloudErr: any) {
          setCloudStatus('error');
          setTimeout(() => {
            hasPendingLocalChangesRef.current = false;
          }, 2000);
          const errMsg =
            cloudErr?.message ||
            cloudErr?.code ||
            String(cloudErr || 'تعذر الاتصال بقاعدة البيانات');
          console.error('Firestore save error in updateUser:', cloudErr);
          showToast(`تعذر حفظ التعديلات في السحابة: ${errMsg}`, 'error', 8000);
          throw cloudErr;
        }
      };

      // Await the staff-user write even for silent profile updates. Callers such as
      // saveStaffProfileFields immediately persist the matching settings snapshot next;
      // allowing this write to run in the background creates competing whole-document
      // writes on mobile connections and can leave the desktop with stale task data.
      if (silent) {
        await syncTask();
      } else {
        await syncTask();
        showToast('تم حفظ التعديلات وتحديث المنصب والبيانات في السحابة بنجاح ✨');
      }
    } else {
      hasPendingLocalChangesRef.current = false;
      if (!silent) {
        showToast('تم حفظ التعديلات وتحديث المنصب والبيانات بنجاح ✨');
      }
    }
  };

  const deleteUser = async (id: string) => {
    const target = users.find(u => u.id === id);
    if (!target) return;

    // 1. Platform Developer can NEVER be deleted by anyone!
    if (target.role === 'developer' || target.id === 'u-dev' || target.email?.trim().toLowerCase() === 'yr.play.com@gmail.com') {
      showToast('حساب المطور التقني حساب ثابت لا يمكن حذفه نهائياً ⛔', 'error');
      return;
    }

    // 2. Platform Owner can only be deleted/managed by Developer
    if (target.role === 'owner' || target.id === 'u-owner') {
      if (currentUser?.role !== 'developer') {
        showToast('حذف حساب مالك المنصة متاح حصرياً للمطور التقني ⛔', 'error');
        return;
      }
    }

    // 3. Leaders can be deleted by Developer or Owner
    if (target.role === 'leader') {
      if (currentUser?.role !== 'developer' && currentUser?.role !== 'owner') {
        showToast('حذف حساب قائدة المقرأة متاح حصرياً لمالك المنصة أو المطور التقني ⛔', 'error');
        return;
      }
    }

    const nextUsers = users.filter(u => u.id !== id);
    masterStateRef.current.users = nextUsers;
    setUsers(nextUsers);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('ghaith_staff_users', JSON.stringify(nextUsers));
      } catch {}
    }

    // Unassign circles assigned to this teacher or supervisor
    const nextCircles = circles.map(c => {
      let changed = false;
      let tId = c.teacherId;
      let tName = c.teacherName;
      let sId = c.supervisorId;
      let sName = c.supervisorName;
      if (c.teacherId === id) {
        tId = '';
        tName = 'غير مسندة';
        changed = true;
      }
      if (c.supervisorId === id) {
        sId = '';
        sName = 'غير مسندة';
        changed = true;
      }
      return changed ? { ...c, teacherId: tId, teacherName: tName, supervisorId: sId, supervisorName: sName } : c;
    });
    setCircles(nextCircles);

    if (target.email) {
      const cleanEmail = target.email.trim().toLowerCase();
      setDoc(
        doc(db, 'authorized_staff', cleanEmail),
        {
          email: cleanEmail,
          staffId: target.id,
          role: target.role || 'teacher',
          active: false,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      ).catch((e) => {
        console.warn('authorized_staff deactivate notice:', e);
      });
    }

    const nextLogs = appendAuditEntry(
      'delete',
      'auth',
      `حذف حساب الكادر وإلغاء صلاحية الدخول: ${target.name} (${target.title || target.role})`,
      id
    );
    persistState({
      users: nextUsers,
      circles: nextCircles,
      auditLogs: nextLogs,
      _deletedEntities: mergeDeletedEntityMaps(
        masterStateRef.current._deletedEntities,
        { users: [id] }
      )
    });
    showToast(`تم حذف حساب ${target.name} (${target.title || target.role}) وإلغاء صلاحية دخوله بنجاح 🗑️`);
  };

  const changeUserPasscode = async (userId: string, newPasscode: string): Promise<boolean> => {
    try {
      const cleanPasscode = newPasscode.trim();
      if (!cleanPasscode) {
        showToast('الرمز السري لا يمكن أن يكون فارغاً', 'error');
        return false;
      }
      await updateUser(userId, { passcode: cleanPasscode });
      showToast('تم تغيير وتحديث الرمز السري بنجاح 🔒', 'success');
      return true;
    } catch (err: any) {
      showToast(err.message || 'تعذر تغيير الرمز السري', 'error');
      return false;
    }
  };

  // Automatically upgrade legacy Mishkat-cloned grading configs on Saqaa tracks without touching Mishkat
  useEffect(() => {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    const needsSaqaaUpgrade = tracks.some(
      t =>
        isSaqaaTrack(t) &&
        isLegacyMishkatClonedSaqaaConfig(gradingConfigs.find(g => g.trackId === t.id))
    );
    if (!needsSaqaaUpgrade) return;

    const current = masterStateRef.current.gradingConfigs || gradingConfigs || [];
    const next = [...current];
    let changed = false;
    tracks.forEach(t => {
      if (!isSaqaaTrack(t)) return;
      const idx = next.findIndex(g => g.trackId === t.id);
      const existing = idx >= 0 ? next[idx] : undefined;
      if (!existing || isLegacyMishkatClonedSaqaaConfig(existing)) {
        const upgraded = buildDefaultSaqaaGradingConfig(t.id, existing || next[0]);
        if (idx >= 0) next[idx] = upgraded;
        else next.push(upgraded);
        changed = true;
      }
    });
    if (!changed) return;

    masterStateRef.current.gradingConfigs = next;
    setGradingConfigs(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(GRADING_CONFIGS_KEY, JSON.stringify(next));
      } catch {}
    }
    persistState({ gradingConfigs: next });
  }, [tracks, gradingConfigs]);

  const computeStudentScoreFast = (
    studentId: string,
    sAttendance: AttendanceRecord[],
    sDaily: DailyRecord[],
    sPlan: StudentMonthlyPlan | undefined,
    sAtqini: StudentAtqiniSubmission[],
    sChallenges: StudentChallengeSubmission[],
    sExam: StudentExamResult | undefined,
    examDefinition: MonthlyExam | undefined,
    atqiniAssignmentList: AtqiniAssignment[],
    gradingConfig: TrackGradingConfig | undefined,
    sWeeklySessions: SaqaaWeeklySessionRecord[] = [],
    challengeMaxMap: Map<string, number> = new Map()
  ): StudentScoreSummary => {
    const resolvedStudent = students.find(st => st.id === studentId);
    const resolvedCircle = resolvedStudent ? circles.find(c => c.id === resolvedStudent.circleId) : undefined;
    const resolvedTrack = tracks.find(t => t.id === (resolvedStudent?.trackId || resolvedCircle?.trackId)) || null;
    const isSaqaaStudent = isSaqaaTrack(resolvedTrack);

    // Unify attendance records with completed DailyRecitations (Sun-Wed) and evaluated Challenges (Thu)
    const attendanceByDate = new Map<string, AttendanceRecord>();
    sAttendance.forEach(a => {
      if (a.date) attendanceByDate.set(a.date, a);
    });
    sDaily.forEach(dr => {
      if (!dr.date) return;
      const existing = attendanceByDate.get(dr.date);
      // Do NOT auto-populate if the record was manually cleared/deleted by the teacher
      if (existing?.isManuallyCleared) return;

      if (dr.status === 'completed' || (dr.recitationScore ?? 0) > 0) {
        if (!existing || existing.status === 'unrecorded') {
          attendanceByDate.set(dr.date, {
            id: existing?.id || `att_${studentId}_${dr.date}`,
            studentId,
            circleId: dr.circleId || existing?.circleId || '',
            date: dr.date,
            status: 'present',
            earlyPrepCardSent: existing?.earlyPrepCardSent ?? false,
            weeklyStarOverride: existing?.weeklyStarOverride,
            recordedBy: existing?.recordedBy || dr.recordedBy || 'تلقائي (التسميع)',
            recordedAt: existing?.recordedAt || dr.recordedAt || new Date().toISOString()
          });
        }
      } else if (dr.status === 'absent' && !existing) {
        attendanceByDate.set(dr.date, {
          id: `att_${studentId}_${dr.date}`,
          studentId,
          circleId: dr.circleId || '',
          date: dr.date,
          status: 'absent_unexcused',
          earlyPrepCardSent: false,
          recordedBy: dr.recordedBy || 'تلقائي (التسميع)',
          recordedAt: dr.recordedAt || new Date().toISOString()
        });
      } else if (dr.status === 'excused' && !existing) {
        attendanceByDate.set(dr.date, {
          id: `att_${studentId}_${dr.date}`,
          studentId,
          circleId: dr.circleId || '',
          date: dr.date,
          status: 'absent_excused',
          earlyPrepCardSent: false,
          recordedBy: dr.recordedBy || 'تلقائي (التسميع)',
          recordedAt: dr.recordedAt || new Date().toISOString()
        });
      }
    });
    if (!isSaqaaStudent) {
      sChallenges.forEach(sub => {
        if (sub.status === 'not_completed') return;
        const hasActivity = (sub.totalPointsEarned ?? 0) > 0 || (sub.earlyPrepPointsEarned ?? 0) > 0 || !!sub.earlyAchievementCompleted || !!sub.peerReviewEvaluation?.jointRevisionCompleted;
        if (!hasActivity) return;
        const rawDate = sub.hijriDate || (sub.evaluatedAt || sub.updatedAt || '').split('T')[0] || new Date().toISOString().split('T')[0];
        const thursdayDate = sub.hijriDate || getThisWeekThursdayISO(rawDate);
        const existing = attendanceByDate.get(thursdayDate);
        // Do NOT auto-populate if the record was manually cleared/deleted by the teacher
        if (existing?.isManuallyCleared) return;

        const isEarly = (sub.earlyPrepPointsEarned ?? 0) > 0 || !!sub.earlyAchievementCompleted;
        if (!existing) {
          attendanceByDate.set(thursdayDate, {
            id: `att_${studentId}_${thursdayDate}`,
            studentId,
            circleId: '',
            date: thursdayDate,
            status: 'present',
            earlyPrepCardSent: isEarly,
            recordedBy: 'تلقائي (تحديات الخميس)',
            recordedAt: sub.updatedAt || new Date().toISOString()
          });
        } else if (existing.status === 'unrecorded') {
          attendanceByDate.set(thursdayDate, {
            ...existing,
            status: 'present',
            earlyPrepCardSent: existing.earlyPrepCardSent ?? isEarly,
            recordedBy: existing.recordedBy || 'تلقائي (تحديات الخميس)'
          });
        }
      });
    }

    const effectiveAttendance = Array.from(attendanceByDate.values());
    const presentCount = effectiveAttendance.filter(a => a.status === 'present').length;
    const lateCount = effectiveAttendance.filter(a => a.status === 'late').length;
    const absentUnexcusedCount = effectiveAttendance.filter(a => a.status === 'absent_unexcused').length;
    const absentExcusedCount = effectiveAttendance.filter(a => a.status === 'absent_excused').length;
    const earlyPrepCount = effectiveAttendance.filter(a => a.earlyPrepCardSent && (a.status === 'present' || a.status === 'late')).length;
    const totalRecordedDays = presentCount + lateCount + absentUnexcusedCount + absentExcusedCount;
    const rules = gradingConfig?.attendanceRules || {
      presentScore: 5,
      absentUnexcusedScore: 0,
      absentExcusedScore: 2.5
    };
    const maxDayPoints = rules.presentScore ?? rules.pointsPerPresent ?? 5;
    const excusedDayPoints = rules.absentExcusedScore ?? rules.pointsPerExcusedAbsent ?? 2.5;
    const unexcusedDayPoints = rules.absentUnexcusedScore ?? rules.pointsPerUnexcusedAbsent ?? 0;
    const lateDayPoints = maxDayPoints * 0.5;
    const earlyPrepBonus = isSaqaaStudent ? 0 : (rules.earlyPrepBonus ?? rules.earlyPrepBonusPoints ?? 0);
    const earnedDayPoints = (presentCount * maxDayPoints) + (lateCount * lateDayPoints)
      + (absentExcusedCount * excusedDayPoints) + (absentUnexcusedCount * unexcusedDayPoints)
      + (earlyPrepCount * earlyPrepBonus);
    const totalPossibleDayPoints = totalRecordedDays * maxDayPoints;
    const attendanceRatio = totalPossibleDayPoints > 0 ? Math.min(1, earnedDayPoints / totalPossibleDayPoints) : 1;
    const attendanceRate = totalRecordedDays > 0
      ? Math.min(100, Math.round(((presentCount + lateCount * 0.5 + absentExcusedCount * 0.5) / totalRecordedDays) * 1000) / 10)
      : 0;
    
    const maxAttendanceItem = gradingConfig?.items.find(i => i.category === 'attendance');
    const attendanceMax = maxAttendanceItem?.maxScore ?? 10;
    const attendanceScore = totalRecordedDays > 0
      ? Math.min(attendanceMax, Math.round(attendanceRatio * attendanceMax * 10) / 10)
      : 0;

    let memorizationScoreSum = 0;
    let memorizationMistakesTotal = 0;
    let hintsTotal = 0;
    let tajweedErrorsTotal = 0;
    let conditionsDistinctionCount = 0;
    let conditionsSum = 0;
    const completedDailyRecords = sDaily.filter(dr => dr.status === 'completed');
    const pageProgress = summarizeDailyPageProgress(completedDailyRecords);
    let newPagesDone = pageProgress.newMemorizationPagesDone;
    if (isSaqaaStudent) {
      const saqaaDailyTarget = resolveSaqaaDailyPageTarget(resolvedStudent, sPlan);
      const saqaaCardPages = summarizeSaqaaDailyCardPages(sAttendance, completedDailyRecords, saqaaDailyTarget);
      newPagesDone = Math.round((newPagesDone + saqaaCardPages) * 100) / 100;
    }
    let revisionPagesDone = pageProgress.revisionPagesDone;
    let unclassifiedRevisionPagesDone = pageProgress.unclassifiedRevisionPagesDone;

    for (let i = 0; i < sDaily.length; i++) {
      const dr = sDaily[i];
      if (dr.status !== 'completed') continue;
      memorizationMistakesTotal += (dr.memorizationMistakes || 0);
      hintsTotal += (dr.hintsCount || 0);
      tajweedErrorsTotal += (dr.tajweedErrorsCount || 0);

      memorizationScoreSum += Math.min(10, Math.max(0, dr.recitationScore || 0));
      
      // حساب درجة التحضير اليومي من 10:
      // الاستماع للمقرئ (الهدف: 5 مرات) -> 3 درجات
      // التلاوة نظراً من المصحف (الهدف: 5 مرات) -> 3 درجات
      // التكرار المتقن للوجه (الهدف: 10 مرات) -> 4 درجات
      let dayPrepScore = 0;
      if (typeof dr.preparationScore === 'number' && Number.isFinite(dr.preparationScore)) {
        dayPrepScore = Math.min(10, Math.max(0, dr.preparationScore));
      } else if (
        typeof dr.criteriaListenCount === 'number' ||
        typeof dr.criteriaReciteCount === 'number' ||
        typeof dr.criteriaRepeatCount === 'number'
      ) {
        const listenRatio = Math.min(1, Math.max(0, (dr.criteriaListenCount ?? 0) / 5));
        const reciteRatio = Math.min(1, Math.max(0, (dr.criteriaReciteCount ?? 0) / 5));
        const repeatRatio = Math.min(1, Math.max(0, (dr.criteriaRepeatCount ?? 0) / 10));
        dayPrepScore = Math.round(((listenRatio * 3) + (reciteRatio * 3) + (repeatRatio * 4)) * 100) / 100;
      } else if (dr.conditions) {
        const cond = dr.conditions;
        const listenPts = cond.listenedToReader ? 3 : 0;
        const recitePts = cond.recitedLooking ? 3 : 0;
        const repeatPts = cond.masteryRepetition ? 4 : 0;
        dayPrepScore = listenPts + recitePts + repeatPts;
      }
      if (dr.conditions?.achievedDistinction || dayPrepScore >= 9.9) {
        conditionsDistinctionCount++;
      }
      conditionsSum += dayPrepScore;
    }

    // سجل اليوم هو مصدر المنجز. نستخدم الأرقام القديمة بالخطة فقط عندما لا توجد سجلات يومية.
    if (completedDailyRecords.length === 0 && newPagesDone === 0) {
      const planNewActual = sPlan?.newMemorization?.actualPages;
      if (typeof planNewActual === 'number' && Number.isFinite(planNewActual) && planNewActual > 0) {
        newPagesDone = planNewActual;
      }
      const planRevActual = sPlan?.revision?.actualPages;
      if (typeof planRevActual === 'number' && Number.isFinite(planRevActual) && planRevActual > 0) {
        revisionPagesDone = planRevActual;
        unclassifiedRevisionPagesDone = planRevActual;
      }
    }

    const isNewMemEnabled = sPlan ? sPlan.newMemorization?.enabled !== false : true;
    const isFreeMemorization = Boolean(sPlan?.newMemorization?.isFreeMemorization);

    const memorizationItem = gradingConfig?.items.find(i => i.category === 'memorization');
    const memorizationMax = memorizationItem?.maxScore ?? 25;
    const hasMemorizationData = completedDailyRecords.length > 0;
    const avgRecitationOutOf10 = hasMemorizationData ? (memorizationScoreSum / completedDailyRecords.length) : 0;
    const memorizationScore = hasMemorizationData ? (avgRecitationOutOf10 / 10) * memorizationMax : 0;

    const conditionsItem = gradingConfig?.items.find(i => i.category === 'conditions');
    const conditionsMax = conditionsItem?.maxScore ?? 10;
    const hasConditionsData = isNewMemEnabled && completedDailyRecords.length > 0;
    const avgConditionsOutOf10 = hasConditionsData ? (conditionsSum / completedDailyRecords.length) : 0;
    const preparationAvgOutOf10 = isNewMemEnabled ? Number(avgConditionsOutOf10.toFixed(1)) : 10;
    const preparationRatePercent = isNewMemEnabled ? Math.min(100, Math.max(0, Math.round(avgConditionsOutOf10 * 10))) : 100;
    const conditionsFulfilledScore = hasConditionsData ? (avgConditionsOutOf10 / 10) * conditionsMax : 0;

    const newMemorizationPagesTarget = !isNewMemEnabled || isFreeMemorization
      ? 0
      : (typeof sPlan?.newMemorization?.targetPages === 'number' && sPlan.newMemorization.targetPages > 0)
        ? sPlan.newMemorization.targetPages
        : 8;
    const revisionPagesTarget = (typeof sPlan?.revision?.targetPages === 'number' && sPlan.revision.targetPages > 0) ? sPlan.revision.targetPages : 4;

    const atqiniItem = gradingConfig?.items.find(i => i.category === 'atqini');
    const atqiniMax = atqiniItem?.maxScore ?? 10;
    const assignmentById = new Map<string, AtqiniAssignment>();
    const excludedByAssignmentId = new Map<string, Set<string>>();
    atqiniAssignmentList.forEach(assignment => {
      assignmentById.set(assignment.id, assignment);
      if (Array.isArray(assignment.excludedSessionDates) && assignment.excludedSessionDates.length > 0) {
        excludedByAssignmentId.set(assignment.id, new Set(assignment.excludedSessionDates));
      }
    });
    const activeSAtqini = sAtqini.filter(sub => {
      const excludedSet = excludedByAssignmentId.get(sub.assignmentId);
      if (!excludedSet || excludedSet.size === 0) return true;
      const ass = assignmentById.get(sub.assignmentId);
      const subDayKey =
        (sub.hijriDate && String(sub.hijriDate).trim()) ||
        (sub.submittedAt && /^\d{4}-\d{2}-\d{2}/.test(sub.submittedAt) ? sub.submittedAt.slice(0, 10) : '') ||
        ass?.publishedDate ||
        '';
      return !subDayKey || !excludedSet.has(subDayKey);
    });
    const atqiniCompletedCount = activeSAtqini.filter(
      a =>
        a.status === 'completed' ||
        a.isCompletedCorrectly ||
        a.extractedExamplesDone ||
        a.appliedDuringRecitation ||
        (typeof a.score === 'number' && a.score > 0)
    ).length;
    const assignmentMaxById = new Map(atqiniAssignmentList.map(assignment => [assignment.id, assignment.maxScore ?? 10]));
    const atqiniRatioSum = activeSAtqini.reduce((sum, submission) => {
      const maxScore = assignmentMaxById.get(submission.assignmentId) ?? 10;
      const score = Math.min(maxScore, Math.max(0, submission.score || 0));
      return sum + (maxScore > 0 ? score / maxScore : 0);
    }, 0);
    const hasAtqiniData = !isSaqaaStudent && activeSAtqini.length > 0;
    const atqiniScore = hasAtqiniData ? (atqiniRatioSum / activeSAtqini.length) * atqiniMax : 0;

    const challengeItem = gradingConfig?.items.find(i =>
      isSaqaaStudent
        ? (i.category === 'continuous_challenges' || i.category === 'thursday_challenge' || i.code === 'continuous_challenges')
        : i.category === 'thursday_challenge'
    );
    const challengesMax = challengeItem?.maxScore ?? 10;
    let challengeEarned = 0;
    let challengeRatioSum = 0;
    let peerReviewEarned = 0;
    for (let i = 0; i < sChallenges.length; i++) {
      const c = sChallenges[i];
      const earnedPts = c.totalPointsEarned || 0;
      const chMaxPts = challengeMaxMap.get(c.challengeId) || 10;
      challengeEarned += earnedPts;
      challengeRatioSum += chMaxPts > 0 ? Math.min(1, Math.max(0, earnedPts / chMaxPts)) : 0;
      if (c.peerReviewEvaluation) {
        peerReviewEarned += (c.peerReviewEvaluation.totalEarned || 0);
      }
    }
    const hasChallengeData = sChallenges.length > 0;
    const challengesScore = hasChallengeData
      ? (isSaqaaStudent
          ? Math.round((challengeRatioSum / sChallenges.length) * challengesMax * 10) / 10
          : Math.min(challengesMax, challengeEarned / sChallenges.length))
      : 0;

    const examItem = gradingConfig?.items.find(i => i.category === 'exam');
    const examMax = examItem?.maxScore ?? 15;
    const examBaseMax = examDefinition?.maxScore ?? 100;
    const examStatus: 'examined' | 'postponed' | 'exempt' | 'absent_unexcused' | 'unrecorded' = !sExam
      ? 'unrecorded'
      : sExam.status
        ? sExam.status
        : (sExam.score === null || sExam.score === undefined)
          ? 'postponed'
          : 'examined';

    // Only include exam in cumulative GPA if the student actually took the exam ('examined' with numeric score)
    // or was absent without excuse ('absent_unexcused' -> 0).
    // If 'postponed' (لم تختبر / مؤجل), 'exempt' (معفاة), or 'unrecorded' (null), exclude exam from GPA denominator!
    const hasExam =
      (examStatus === 'examined' && typeof sExam?.score === 'number' && Number.isFinite(sExam.score)) ||
      examStatus === 'absent_unexcused';

    const examRawScore: number | null =
      examStatus === 'absent_unexcused'
        ? 0
        : (examStatus === 'examined' && typeof sExam?.score === 'number' && Number.isFinite(sExam.score))
          ? sExam.score
          : null;

    const examScore = hasExam && examBaseMax > 0 && examRawScore !== null
      ? Math.round((Math.min(examBaseMax, Math.max(0, examRawScore)) / examBaseMax) * examMax * 10) / 10
      : 0;

    const method = gradingConfig?.calculationMethod || 'weighted_percentage';
    let finalPercentage = 0;

    // Saqaa-specific metrics (6 categories summing to 100%)
    const saqaaDailyCardItem = gradingConfig?.items.find(i => i.category === 'daily_card' || i.code === 'daily_card');
    const saqaaDailyCardMax = saqaaDailyCardItem?.maxScore ?? 25;
    const saqaaHasDailyCardData = isSaqaaStudent && totalRecordedDays > 0;
    const saqaaDailyCardScore = saqaaHasDailyCardData
      ? Math.min(saqaaDailyCardMax, Math.round(attendanceRatio * saqaaDailyCardMax * 10) / 10)
      : 0;

    const saqaaEarlyPrepItem = gradingConfig?.items.find(i => i.category === 'early_prep' || i.code === 'early_prep');
    const saqaaEarlyPrepMax = saqaaEarlyPrepItem?.maxScore ?? 10;
    const saqaaHasEarlyPrepData = isSaqaaStudent && totalRecordedDays > 0;
    const saqaaEarlyPrepRatio = totalRecordedDays > 0 ? Math.min(1, earlyPrepCount / totalRecordedDays) : 0;
    const saqaaEarlyPrepScore = saqaaHasEarlyPrepData
      ? Math.round(saqaaEarlyPrepRatio * saqaaEarlyPrepMax * 10) / 10
      : 0;

    const saqaaCumulativeRevItem = gradingConfig?.items.find(i => i.category === 'cumulative_revision' || i.code === 'cumulative_revision');
    const saqaaCumulativeRevMax = saqaaCumulativeRevItem?.maxScore ?? 15;
    const recordedDailyCardDaysSorted = effectiveAttendance
      .filter(a => a.status === 'present' || a.status === 'late' || a.status === 'absent_excused' || a.status === 'absent_unexcused')
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const day2PlusRecords = recordedDailyCardDaysSorted.slice(1);
    const saqaaCumulativeDaysEligible = day2PlusRecords.length;
    const saqaaCumulativeDaysDone = day2PlusRecords.filter(
      a => a.status === 'present' || a.achievementCardSent || a.earlyPrepCardSent
    ).length;
    const day2PlusExcused = day2PlusRecords.filter(a => a.status === 'absent_excused').length;
    const day2PlusLate = day2PlusRecords.filter(a => a.status === 'late').length;
    const saqaaHasCumulativeRevData = isSaqaaStudent && (saqaaCumulativeDaysEligible > 0 || revisionPagesDone > 0);
    const saqaaCumulativeRevRatio = saqaaCumulativeDaysEligible > 0
      ? Math.min(1, (saqaaCumulativeDaysDone + (day2PlusExcused + day2PlusLate) * 0.5) / saqaaCumulativeDaysEligible)
      : revisionPagesDone > 0
        ? (revisionPagesTarget > 0 ? Math.min(1, revisionPagesDone / revisionPagesTarget) : 1)
        : 0;
    const saqaaCumulativeRevScore = saqaaHasCumulativeRevData
      ? Math.round(saqaaCumulativeRevRatio * saqaaCumulativeRevMax * 10) / 10
      : 0;

    const saqaaWeeklySessionItem = gradingConfig?.items.find(i => i.category === 'weekly_session' || i.code === 'weekly_session');
    const saqaaWeeklySessionMax = saqaaWeeklySessionItem?.maxScore ?? 25;
    const meaningfulSaqaaWeeklySessions = isSaqaaStudent
      ? sWeeklySessions.filter(
          ws =>
            ws &&
            ((ws.attendanceStatus && ws.attendanceStatus !== 'unrecorded') ||
              (ws.surahOrPortion || '').trim().length > 0 ||
              (Number(ws.pagesCount) || 0) > 0)
        )
      : [];
    const saqaaWeeklySessionsPresent = meaningfulSaqaaWeeklySessions.filter(ws => ws.attendanceStatus === 'present').length;
    const saqaaWeeklySessionsExcused = meaningfulSaqaaWeeklySessions.filter(ws => ws.attendanceStatus === 'absent_excused').length;
    const saqaaWeeklySessionsUnexcused = meaningfulSaqaaWeeklySessions.filter(ws => ws.attendanceStatus === 'absent_unexcused').length;
    const saqaaHasWeeklySessionData = isSaqaaStudent && meaningfulSaqaaWeeklySessions.length > 0;
    const weeklyRatios = meaningfulSaqaaWeeklySessions.map(ws => {
      if (ws.attendanceStatus === 'absent_unexcused') return 0;
      if (ws.attendanceStatus === 'absent_excused') {
        const g = Number(ws.evaluationGrade) || 0;
        return g > 0 ? Math.max(0.5, Math.min(1, g / 10)) : 0.5;
      }
      const g = typeof ws.evaluationGrade === 'number' && Number.isFinite(ws.evaluationGrade) ? ws.evaluationGrade : 10;
      return Math.min(1, Math.max(0, g / 10));
    });
    const saqaaWeeklySessionRatio = weeklyRatios.length > 0
      ? weeklyRatios.reduce((acc, v) => acc + v, 0) / weeklyRatios.length
      : 0;
    const saqaaWeeklySessionScore = saqaaHasWeeklySessionData
      ? Math.round(saqaaWeeklySessionRatio * saqaaWeeklySessionMax * 10) / 10
      : 0;
    const gradedSaqaaWeeklySessions = meaningfulSaqaaWeeklySessions.filter(ws => ws.attendanceStatus !== 'absent_unexcused');
    const saqaaWeeklyAvgGrade = gradedSaqaaWeeklySessions.length > 0
      ? Number((gradedSaqaaWeeklySessions.reduce((s, ws) => s + (Number(ws.evaluationGrade) || 0), 0) / gradedSaqaaWeeklySessions.length).toFixed(1))
      : 0;

    let totalEarnedPoints = 0;
    let totalPossiblePoints = 0;

    if (isSaqaaStudent) {
      const saqaaAssessedScores: Array<[number, number]> = [
        ...(saqaaHasDailyCardData && saqaaDailyCardItem?.includesInFinalGrade !== false ? [[saqaaDailyCardScore, saqaaDailyCardMax] as [number, number]] : []),
        ...(saqaaHasEarlyPrepData && saqaaEarlyPrepItem?.includesInFinalGrade !== false ? [[saqaaEarlyPrepScore, saqaaEarlyPrepMax] as [number, number]] : []),
        ...(saqaaHasCumulativeRevData && saqaaCumulativeRevItem?.includesInFinalGrade !== false ? [[saqaaCumulativeRevScore, saqaaCumulativeRevMax] as [number, number]] : []),
        ...(saqaaHasWeeklySessionData && saqaaWeeklySessionItem?.includesInFinalGrade !== false ? [[saqaaWeeklySessionScore, saqaaWeeklySessionMax] as [number, number]] : []),
        ...(hasChallengeData && challengeItem?.includesInFinalGrade !== false ? [[challengesScore, challengesMax] as [number, number]] : []),
        ...(hasExam && examItem?.includesInFinalGrade !== false ? [[examScore, examMax] as [number, number]] : [])
      ];
      totalEarnedPoints = saqaaAssessedScores.reduce((sum, [earned]) => sum + earned, 0);
      totalPossiblePoints = saqaaAssessedScores.reduce((sum, [, possible]) => sum + possible, 0);

      if (totalPossiblePoints <= 0) {
        finalPercentage = 0;
      } else if (method === 'weighted_percentage') {
        let earnedWeighted = 0;
        let totalWeights = 0;
        (gradingConfig?.items || []).forEach(item => {
          if (!item.includesInFinalGrade) return;
          if (item.category === 'custom') return;
          const cat = item.category;
          const code = item.code;
          if ((cat === 'daily_card' || code === 'daily_card') && !saqaaHasDailyCardData) return;
          if ((cat === 'early_prep' || code === 'early_prep') && !saqaaHasEarlyPrepData) return;
          if ((cat === 'cumulative_revision' || code === 'cumulative_revision') && !saqaaHasCumulativeRevData) return;
          if ((cat === 'weekly_session' || code === 'weekly_session') && !saqaaHasWeeklySessionData) return;
          if ((cat === 'continuous_challenges' || cat === 'thursday_challenge' || code === 'continuous_challenges') && !hasChallengeData) return;
          if (cat === 'exam' && !hasExam) return;
          // Ignore any leftover non-Saqaa categories safely
          if (cat === 'attendance' || cat === 'memorization' || cat === 'conditions' || cat === 'atqini' || cat === 'revision') return;

          totalWeights += item.weightPercentage;
          let scoreRatio = 0;
          if (cat === 'daily_card' || code === 'daily_card') scoreRatio = saqaaDailyCardMax > 0 ? saqaaDailyCardScore / saqaaDailyCardMax : 0;
          else if (cat === 'early_prep' || code === 'early_prep') scoreRatio = saqaaEarlyPrepMax > 0 ? saqaaEarlyPrepScore / saqaaEarlyPrepMax : 0;
          else if (cat === 'cumulative_revision' || code === 'cumulative_revision') scoreRatio = saqaaCumulativeRevMax > 0 ? saqaaCumulativeRevScore / saqaaCumulativeRevMax : 0;
          else if (cat === 'weekly_session' || code === 'weekly_session') scoreRatio = saqaaWeeklySessionMax > 0 ? saqaaWeeklySessionScore / saqaaWeeklySessionMax : 0;
          else if (cat === 'continuous_challenges' || cat === 'thursday_challenge' || code === 'continuous_challenges') scoreRatio = challengesMax > 0 ? challengesScore / challengesMax : 0;
          else if (cat === 'exam') scoreRatio = examMax > 0 ? examScore / examMax : 0;
          earnedWeighted += scoreRatio * item.weightPercentage;
        });
        finalPercentage = totalWeights > 0 ? Math.min(100, Math.max(0, (earnedWeighted / totalWeights) * 100)) : 0;
      } else {
        finalPercentage = totalPossiblePoints > 0 ? (totalEarnedPoints / totalPossiblePoints) * 100 : 0;
      }
    } else {
      const assessedScores = [
        ...(totalRecordedDays > 0 ? [[attendanceScore, attendanceMax]] : []),
        ...(hasMemorizationData ? [[memorizationScore, memorizationMax]] : []),
        ...(hasConditionsData ? [[conditionsFulfilledScore, conditionsMax]] : []),
        ...(hasAtqiniData ? [[atqiniScore, atqiniMax]] : []),
        ...(hasChallengeData ? [[challengesScore, challengesMax]] : []),
        ...(hasExam ? [[examScore, examMax]] : [])
      ];
      totalEarnedPoints = assessedScores.reduce((sum, [earned]) => sum + earned, 0);
      totalPossiblePoints = assessedScores.reduce((sum, [, possible]) => sum + possible, 0);

      if (totalPossiblePoints <= 0) {
        finalPercentage = 0;
      } else if (method === 'weighted_percentage') {
        let earnedWeighted = 0;
        let totalWeights = 0;
        (gradingConfig?.items || []).forEach(item => {
          if (!item.includesInFinalGrade) return;
          if (item.category === 'custom') return;
          if (item.category === 'exam' && !hasExam) return;
          if (item.category === 'attendance' && totalRecordedDays === 0) return;
          if (item.category === 'memorization' && !hasMemorizationData) return;
          if (item.category === 'conditions' && !hasConditionsData) return;
          if (item.category === 'atqini' && !hasAtqiniData) return;
          if (item.category === 'thursday_challenge' && !hasChallengeData) return;
          totalWeights += item.weightPercentage;
          let scoreRatio = 1;
          if (item.category === 'attendance') scoreRatio = attendanceMax > 0 ? attendanceScore / attendanceMax : 1;
          else if (item.category === 'memorization') scoreRatio = memorizationMax > 0 ? memorizationScore / memorizationMax : 1;
          else if (item.category === 'conditions') scoreRatio = conditionsMax > 0 ? conditionsFulfilledScore / conditionsMax : 1;
          else if (item.category === 'atqini') scoreRatio = atqiniMax > 0 ? atqiniScore / atqiniMax : 1;
          else if (item.category === 'thursday_challenge') scoreRatio = challengesMax > 0 ? challengesScore / challengesMax : 1;
          else if (item.category === 'exam') scoreRatio = examMax > 0 ? examScore / examMax : 1;
          earnedWeighted += scoreRatio * item.weightPercentage;
        });
        finalPercentage = totalWeights > 0 ? Math.min(100, Math.max(0, (earnedWeighted / totalWeights) * 100)) : 0;
      } else {
        finalPercentage = totalPossiblePoints > 0 ? (totalEarnedPoints / totalPossiblePoints) * 100 : 0;
      }
    }

    const scale = gradingConfig?.gradeScale || [
      { minPercentage: 95, label: "ممتاز مرتفع", letter: "أ+", color: "#2D5A43" },
      { minPercentage: 90, label: "ممتاز", letter: "أ", color: "#3E6B48" },
      { minPercentage: 85, label: "جيد جداً مرتفع", letter: "ب+", color: "#4A6E5D" },
      { minPercentage: 80, label: "جيد جداً", letter: "ب", color: "#6A7B68" },
      { minPercentage: 75, label: "جيد مرتفع", letter: "ج+", color: "#8E7D5B" },
      { minPercentage: 70, label: "جيد", letter: "ج", color: "#A88450" },
      { minPercentage: 60, label: "مقبول", letter: "د", color: "#B8624E" },
      { minPercentage: 0, label: "يحتاج لمتابعة", letter: "هـ", color: "#9E3C3C" }
    ];

    const hasNoScoresRecorded = totalPossiblePoints <= 0;
    const matchedScale = hasNoScoresRecorded
      ? { minPercentage: 0, label: "قيد الرصد", letter: "—", color: "#2D5A43" }
      : (scale.find(s => finalPercentage >= s.minPercentage) || scale[scale.length - 1]);

    // حساب الغياب الأسبوعي (من الأحد إلى الخميس) وتأهيل الطالبة للقب متألقة الأسبوع 🌟 (صفر غياب فقط)
    const weekMap = new Map<string, AttendanceRecord[]>();
    effectiveAttendance.forEach(rec => {
      if (!rec.date) return;
      const wkSun = getWeekSundayISO(rec.date);
      const list = weekMap.get(wkSun) || [];
      list.push(rec);
      weekMap.set(wkSun, list);
    });

    const targetWeekSun = getWeekSundayISO(selectedDate || getTodayISO());
    const activeWeekRecords = (weekMap.get(targetWeekSun) || []).filter(r => isSunThroughWed(r.date));

    const activeWeekAbsences = activeWeekRecords.filter(
      r => r.status === 'absent_unexcused' || r.status === 'absent_excused'
    ).length;

    const weeklyAbsenceCount = activeWeekAbsences;

    // معيار الانضباط الكامل فقط: متألقة الأسبوع = صفر غياب (بدون عذر أو بعذر) خلال الأسبوع المحدد
    const autoQualifiesWeeklyStar = weeklyAbsenceCount === 0;
    const hasWeeklyStar = autoQualifiesWeeklyStar;

    // حساب إجمالي نجوم الانضباط الأسبوعية خلال الشهر (٤ أسابيع دراسية في الخطة الشهرية)
    const totalActiveWeeksCount = 4;
    let weeksWithSunWedAbsence = 0;
    weekMap.forEach(records => {
      const sunWedAbs = records.filter(
        r => isSunThroughWed(r.date) && (r.status === 'absent_unexcused' || r.status === 'absent_excused')
      ).length;
      if (sunWedAbs > 0) {
        weeksWithSunWedAbsence += 1;
      }
    });
    const totalAbsencesMonth = absentUnexcusedCount + absentExcusedCount;
    if (totalAbsencesMonth > 0 && weeksWithSunWedAbsence === 0) {
      weeksWithSunWedAbsence = Math.min(totalActiveWeeksCount, totalAbsencesMonth);
    }

    const weeklyStarsCount = Math.max(0, totalActiveWeeksCount - weeksWithSunWedAbsence);
    const hasFullWeeklyStarsHonor = weeklyStarsCount >= totalActiveWeeksCount && totalAbsencesMonth === 0 && hasWeeklyStar;

    return {
      studentId,
      attendanceScore: Number((isSaqaaStudent ? saqaaDailyCardScore : attendanceScore).toFixed(1)),
      attendanceMax: isSaqaaStudent ? saqaaDailyCardMax : attendanceMax,
      attendanceRate: Number(attendanceRate.toFixed(1)),
      presentCount,
      lateCount,
      absentUnexcusedCount,
      absentExcusedCount,
      earlyPrepCount,
      perfectWeeksCount: weeklyStarsCount,
      weeklyAbsenceCount,
      hasWeeklyStar,
      weeklyStarsCount,
      totalActiveWeeksCount,
      hasFullWeeklyStarsHonor,
      memorizationScore: Number(memorizationScore.toFixed(1)),
      memorizationMax,
      newMemorizationPagesDone: newPagesDone,
      newMemorizationPagesTarget,
      revisionPagesDone,
      revisionPagesTarget,
      minorRevisionPagesDone: pageProgress.minorRevisionPagesDone,
      tamkeenRevisionPagesDone: pageProgress.tamkeenRevisionPagesDone,
      unclassifiedRevisionPagesDone,
      memorizationMistakesTotal,
      hintsTotal,
      tajweedErrorsTotal,
      conditionsFulfilledScore: Number(conditionsFulfilledScore.toFixed(1)),
      conditionsMax,
      conditionsDistinctionCount,
      preparationAvgOutOf10,
      preparationRatePercent,
      atqiniScore: Number(atqiniScore.toFixed(1)),
      atqiniMax,
      atqiniCompletedCount,
      challengesScore: Number(challengesScore.toFixed(1)),
      challengesMax,
      peerReviewScore: Number(peerReviewEarned.toFixed(1)),
      examScore: Number(examScore.toFixed(1)),
      examMax,
      examStatus,
      examRawScore,
      examRawMax: examBaseMax,
      totalEarnedPoints: Number(totalEarnedPoints.toFixed(1)),
      totalPossiblePoints,
      finalPercentage: hasNoScoresRecorded ? 0 : Number(finalPercentage.toFixed(1)),
      gradeLabel: matchedScale.label,
      gradeLetter: matchedScale.letter,
      gradeColor: matchedScale.color,
      rankInCircle: 1,
      rankInTrack: 1,
      hasUnrecordedLogs: isSaqaaStudent ? totalRecordedDays === 0 && meaningfulSaqaaWeeklySessions.length === 0 : completedDailyRecords.length === 0,
      hasFrequentAbsence: absentUnexcusedCount >= 2,
      ...(isSaqaaStudent
        ? {
            isSaqaaScore: true,
            saqaaDailyCardScore: Number(saqaaDailyCardScore.toFixed(1)),
            saqaaDailyCardMax,
            saqaaEarlyPrepScore: Number(saqaaEarlyPrepScore.toFixed(1)),
            saqaaEarlyPrepMax,
            saqaaCumulativeRevScore: Number(saqaaCumulativeRevScore.toFixed(1)),
            saqaaCumulativeRevMax,
            saqaaCumulativeDaysDone,
            saqaaCumulativeDaysEligible,
            saqaaWeeklySessionScore: Number(saqaaWeeklySessionScore.toFixed(1)),
            saqaaWeeklySessionMax,
            saqaaWeeklySessionsPresent,
            saqaaWeeklySessionsExcused,
            saqaaWeeklySessionsUnexcused,
            saqaaWeeklySessionsTotal: meaningfulSaqaaWeeklySessions.length,
            saqaaWeeklyAvgGrade,
            saqaaChallengesEarnedRaw: Number(challengeEarned.toFixed(1)),
            saqaaChallengesCount: sChallenges.length
          }
        : {})
    };
  };

  const allStudentScores = useMemo(() => {
    const scoresMap: Record<string, StudentScoreSummary> = {};

    const attByStudent = new Map<string, AttendanceRecord[]>();
    attendanceRecords.forEach(a => {
      const arr = attByStudent.get(a.studentId) || [];
      arr.push(a);
      attByStudent.set(a.studentId, arr);
    });

    const dailyByStudent = new Map<string, DailyRecord[]>();
    dailyRecords.forEach(d => {
      const arr = dailyByStudent.get(d.studentId) || [];
      arr.push(d);
      dailyByStudent.set(d.studentId, arr);
    });

    const plansByStudent = new Map<string, StudentMonthlyPlan>();
    studentPlans.forEach(p => {
      const existing = plansByStudent.get(p.studentId);
      if (!existing || p.status === 'active') {
        plansByStudent.set(p.studentId, p);
      }
    });

    const atqiniByStudent = new Map<string, StudentAtqiniSubmission[]>();
    studentAtqiniSubmissions.forEach(sub => {
      const arr = atqiniByStudent.get(sub.studentId) || [];
      arr.push(sub);
      atqiniByStudent.set(sub.studentId, arr);
    });

    const chByStudent = new Map<string, StudentChallengeSubmission[]>();
    studentChallengeSubmissions.forEach(sub => {
      const arr = chByStudent.get(sub.studentId) || [];
      arr.push(sub);
      chByStudent.set(sub.studentId, arr);
    });

    const weeklyByStudent = new Map<string, SaqaaWeeklySessionRecord[]>();
    (settings?.saqaaWeeklySessions || []).forEach(ws => {
      if (!ws?.studentId) return;
      const arr = weeklyByStudent.get(ws.studentId) || [];
      arr.push(ws);
      weeklyByStudent.set(ws.studentId, arr);
    });

    const challengeMaxMap = new Map<string, number>();
    challenges.forEach(ch => {
      challengeMaxMap.set(ch.id, ch.maxTotalPoints || 10);
    });

    const resultsByStudent = new Map<string, StudentExamResult[]>();
    studentExamResults.forEach(result => {
      const items = resultsByStudent.get(result.studentId) || [];
      items.push(result);
      resultsByStudent.set(result.studentId, items);
    });
    const examById = new Map(monthlyExams.map(exam => [exam.id, exam]));

    const gradingByTrack = new Map<string, TrackGradingConfig>();
    gradingConfigs.forEach(g => gradingByTrack.set(g.trackId, g));
    const fallbackGrading = gradingConfigs[0];

    students.forEach(st => {
      const circleObj = circles.find(c => c.id === st.circleId);
      const trackId = st.trackId || circleObj?.trackId || tracks[0]?.id;
      const trackObj = tracks.find(t => t.id === trackId) || null;
      const rawConfig = gradingByTrack.get(trackId);
      const gConfig = isSaqaaTrack(trackObj)
        ? (!rawConfig || isLegacyMishkatClonedSaqaaConfig(rawConfig)
            ? buildDefaultSaqaaGradingConfig(trackObj!.id, rawConfig || fallbackGrading)
            : rawConfig)
        : (rawConfig || fallbackGrading);
      const studentPlan = plansByStudent.get(st.id);
      const allResults = resultsByStudent.get(st.id) || [];
      const trackResults = allResults.filter(result => {
        const ex = examById.get(result.examId);
        return !ex?.trackId || ex.trackId === trackId;
      });
      const planResults = studentPlan?.status === 'active'
        ? trackResults.filter(result => examById.get(result.examId)?.monthlyPlanId === studentPlan.monthlyPlanId)
        : [];
      const activeTrackResults = trackResults.filter(result => {
        const ex = examById.get(result.examId);
        return !isExamHistoricalOrArchived(ex, monthlyExams, monthlyPlans);
      });
      const candidateResults = planResults.length > 0
        ? planResults
        : activeTrackResults.length > 0
          ? activeTrackResults
          : trackResults.length > 0
            ? trackResults
            : allResults;
      const isGradedResult = (r: StudentExamResult) =>
        (r.status === 'examined' || (!r.status && typeof r.score === 'number')) &&
        typeof r.score === 'number' &&
        Number.isFinite(r.score);
      const latestResult = [...candidateResults].sort((a, b) => {
        const gradedDiff = (isGradedResult(b) ? 1 : 0) - (isGradedResult(a) ? 1 : 0);
        if (gradedDiff !== 0) return gradedDiff;
        const aTime = Date.parse(a.evaluatedAt || '') || 0;
        const bTime = Date.parse(b.evaluatedAt || '') || 0;
        return bTime - aTime;
      })[0];

      scoresMap[st.id] = computeStudentScoreFast(
        st.id,
        attByStudent.get(st.id) || [],
        dailyByStudent.get(st.id) || [],
        studentPlan,
        atqiniByStudent.get(st.id) || [],
        chByStudent.get(st.id) || [],
        latestResult,
        latestResult ? examById.get(latestResult.examId) : undefined,
        atqiniAssignments,
        gConfig,
        weeklyByStudent.get(st.id) || [],
        challengeMaxMap
      );
    });

    circles.forEach(circle => {
      const circleStudents = students
        .filter(s => s.circleId === circle.id && !isStudentEffectivelyArchived(s, circles, tracks))
        .sort((a, b) => (scoresMap[b.id]?.finalPercentage || 0) - (scoresMap[a.id]?.finalPercentage || 0));
      circleStudents.forEach((st, idx) => {
        if (scoresMap[st.id]) scoresMap[st.id].rankInCircle = idx + 1;
      });
    });

    tracks.forEach(track => {
      const trackStudents = students
        .filter(s => s.trackId === track.id && !isStudentEffectivelyArchived(s, circles, tracks))
        .sort((a, b) => (scoresMap[b.id]?.finalPercentage || 0) - (scoresMap[a.id]?.finalPercentage || 0));
      trackStudents.forEach((st, idx) => {
        if (scoresMap[st.id]) scoresMap[st.id].rankInTrack = idx + 1;
      });
    });

    return scoresMap;
  }, [students, circles, tracks, attendanceRecords, dailyRecords, studentPlans, studentAtqiniSubmissions, studentChallengeSubmissions, studentExamResults, monthlyExams, monthlyPlans, atqiniAssignments, gradingConfigs, selectedDate, settings?.saqaaWeeklySessions, challenges]);

  const getStudentScoreSummary = (studentId: string): StudentScoreSummary => {
    return allStudentScores[studentId] || {
      studentId,
      attendanceScore: 0,
      attendanceMax: 10,
      attendanceRate: 0,
      presentCount: 0,
      lateCount: 0,
      absentUnexcusedCount: 0,
      absentExcusedCount: 0,
      earlyPrepCount: 0,
      perfectWeeksCount: 0,
      weeklyAbsenceCount: 0,
      hasWeeklyStar: true,
      weeklyStarsCount: 4,
      totalActiveWeeksCount: 4,
      hasFullWeeklyStarsHonor: true,
      memorizationScore: 0,
      memorizationMax: 25,
      newMemorizationPagesDone: 0,
      newMemorizationPagesTarget: 8,
      revisionPagesDone: 0,
      revisionPagesTarget: 6,
      minorRevisionPagesDone: 0,
      tamkeenRevisionPagesDone: 0,
      unclassifiedRevisionPagesDone: 0,
      memorizationMistakesTotal: 0,
      hintsTotal: 0,
      tajweedErrorsTotal: 0,
      conditionsFulfilledScore: 0,
      conditionsMax: 10,
      conditionsDistinctionCount: 0,
      preparationAvgOutOf10: 0,
      preparationRatePercent: 0,
      atqiniScore: 0,
      atqiniMax: 10,
      atqiniCompletedCount: 0,
      challengesScore: 0,
      challengesMax: 10,
      peerReviewScore: 0,
      examScore: 0,
      examMax: 15,
      examStatus: 'unrecorded',
      examRawScore: null,
      examRawMax: 100,
      totalEarnedPoints: 0,
      totalPossiblePoints: 0,
      finalPercentage: 0,
      gradeLabel: "لا توجد سجلات",
      gradeLetter: "—",
      gradeColor: "#78716c",
      rankInCircle: 1,
      rankInTrack: 1,
      hasUnrecordedLogs: true,
      hasFrequentAbsence: false
    };
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        users,
        tracks,
        circles,
        students,
        monthlyPlans,
        studentPlans,
        dailyRecords,
        dailyRecitations: dailyRecords,
        attendanceRecords,
        atqiniAssignments,
        studentAtqiniSubmissions,
        challenges,
        studentChallengeSubmissions,
        monthlyExams,
        studentExamResults,
        studentSubscriptions,
        gradingConfigs,
        settings,
        auditLogs,
        loading,
        error,
        refreshData,
        switchUser,
        createTrack,
        updateTrack,
        updateTrackSystemRules,
        archiveTrack,
        restoreTrack,
        deleteTrack,
        createCircle,
        updateCircle,
        archiveCircle,
        restoreCircle,
        cascadeArchiveCircle,
        cascadeRestoreCircle,
        deleteCircle,
        createStudent,
        updateStudent,
        archiveStudent,
        restoreStudent,
        deleteStudent,
        assignPartner,
        createMonthlyPlan,
        updateMonthlyPlan,
        duplicateMonthlyPlan,
        deleteMonthlyPlan,
        saveStudentPlan,
        saveDailyRecord,
        deleteDailyRecord,
        saveDailyRecitation: saveDailyRecord,
        saveAttendance,
        deleteAttendanceRecord,
        clearStudentDayAttendance,
        toggleAttendanceWeeklyStar,
        saveBulkAttendance,
        saveStudentSubscription,
        createAtqiniAssignment,
        updateAtqiniAssignment,
        deleteAtqiniAssignment,
        saveAtqiniSubmission,
        deleteStudentAtqiniSubmission,
        createChallenge,
        updateChallenge,
        archiveChallenge,
        restoreChallenge,
        deleteChallenge,
        saveChallengeSubmission,
        toggleChallengeEarlyAchievement,
        toggleChallengeWeeklyStar,
        selectedTrackId,
        setSelectedTrackId,
        selectedCircleId,
        setSelectedCircleId,
        selectedDate,
        setSelectedDate,
        createMonthlyExam,
        updateMonthlyExam,
        deleteMonthlyExam,
        saveExamResult,
        updateGradingConfig,
        updateSettings,
        closeCurrentMishkatCycleAsBatch,
        syncArchivedBatchCycleData,
        launchUpcomingCohort,
        downloadBackup,
        restoreBackup,
        resetSampleData,
        createUser,
        updateUser,
        deleteUser,
        changeUserPasscode,
        recordAuditLog,
        deleteAuditLog,
        clearAuditLogs,
        getStudentScoreSummary,
        allStudentScores,
        toast,
        showToast,
        dismissToast,
        lastSynced,
        cloudStatus,
        cloudDataReady,
        syncNow,
        switchToLeader,
        quickModalAction,
        triggerQuickModal,
        clearQuickModal,
        theme,
        isDarkMode,
        toggleTheme,
        setTheme,
        isPrivacyMode,
        togglePrivacyMode
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
