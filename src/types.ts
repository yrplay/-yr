export type UserRole = 'owner' | 'developer' | 'leader' | 'supervisor' | 'teacher';

export type StudentStatus = 'active' | 'archived' | 'suspended';

export interface UserPermissions {
  canRecordAttendance?: boolean;
  canRecordRecitation?: boolean;
  canGradeAtqini?: boolean;
  canManageChallenges?: boolean;
  canGradeExams?: boolean;
  canEditStudents?: boolean;
  canViewReports?: boolean;
  canManagePlans?: boolean;
  canManageFinances?: boolean;
  canEditTrackCriteria?: boolean;
  canAccessStaff?: boolean;
  canManageSettings?: boolean;
  canManageUsers?: boolean;
  canManageTracks?: boolean;
  canManageCircles?: boolean;
  canEditScores?: boolean;
  canExportReports?: boolean;
  canEditOwnWelcome?: boolean;
  [key: string]: boolean | undefined;
}

export interface StaffWelcomeConfig {
  welcomeTitle: string;
  personalGoal: string;
  animatedEmojis: string[];
  canEditOwnWelcome?: boolean;
  updatedAt?: string;
}

export interface DashboardHeroConfig {
  workspaceLine?: string;
  greetingHeading?: string;
  subtitle?: string;
  updatedAt?: string;
}

export interface StaffTaskItem {
  id: string;
  title: string;
  completed: boolean;
  createdAt?: string;
  completedAt?: string;
}

export type StaffAttendanceStatus = 'present' | 'absent_excused' | 'absent_unexcused';

export interface StaffAttendanceRecord {
  id: string;
  userId: string;
  userName?: string;
  userRole?: UserRole;
  date: string; // YYYY-MM-DD synchronized with Umm al-Qura Hijri calendar
  hijriDateFormatted?: string;
  status: StaffAttendanceStatus;
  checkInTime?: string; // e.g. "04:02 م"
  excuseText?: string;
  recordedBy?: string;
  _deleted?: boolean;
  updatedAt: string;
}

export interface StaffProfileConfig {
  workingHours?: string;
  monthlySalary?: number;
  tasks?: StaffTaskItem[];
  leaderPrivateNotes?: string;
  updatedAt?: string;
}

export interface StaffChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  senderTitle?: string;
  text: string;
  createdAt: number; // ms timestamp
  createdAtIso?: string;
  hijriTimeLabel?: string;
  editedAt?: number;
  editedBy?: string;
}

export interface PinnedStaffAnnouncement {
  text: string;
  updatedAt: number;
  updatedBy?: string;
}

export interface User {
  id: string;
  name: string;
  role: UserRole;
  title: string;
  email?: string;
  phone?: string;
  circleIds: string[];
  assignedCircles?: string[];
  trackId?: string;
  trackIds?: string[];
  icon?: string;
  avatarIcon?: string;
  avatarColor?: string;
  status?: 'active' | 'inactive' | 'archived';
  isActive?: boolean;
  permissions?: UserPermissions;
  signatureUrl?: string;
  passcode?: string;
  pin?: string;
  welcomeTitle?: string;
  personalGoal?: string;
  animatedEmojis?: string[];
  canEditOwnWelcome?: boolean;
  workingHours?: string;
  monthlySalary?: number;
  tasks?: StaffTaskItem[];
  leaderPrivateNotes?: string;
  staffChatMessages?: StaffChatMessage[];
  deletedStaffChatIds?: string[];
  pinnedStaffAnnouncement?: PinnedStaffAnnouncement;
  createdAt?: string;
  updatedAt?: string;
}

export const hasFullAccess = (user: Pick<User, 'role'> | null | undefined): boolean =>
  user?.role === 'owner' || user?.role === 'developer' || user?.role === 'leader';

export const isPlatformOwner = (user: Pick<User, 'role'> | null | undefined): boolean =>
  user?.role === 'owner';

export const isTechnicalDeveloper = (user: Pick<User, 'role' | 'email'> | null | undefined): boolean =>
  user?.role === 'developer' || user?.email?.trim().toLowerCase() === 'yr.play.com@gmail.com';

// 1. معايير دليل الإتقان (مشكاة الغيم) الموحدة القابلة للتعديل
export interface CriterionItem {
  id: string;
  title: string;
  count: number;
  unit: string;
  description?: string;
}

export interface CustomMasteryCriterion {
  id: string;
  title: string;
  count?: number;
  unit?: string;
  description?: string;
}

export interface MasteryGuideConfig {
  listenToReciterTimes: number;    // عدد مرات الاستماع للقارئ (مثلاً 3)
  reciteLookingTimes: number;       // عدد مرات التلاوة نظراً من المصحف (مثلاً 5)
  masteryRepetitionTimes: number;   // عدد مرات التكرار المتقن (مثلاً 20)
  minorRevisionAmount: string;      // مقدار المراجعة الصغرى (مثلاً: آخر 3 أوجه)
  tamkeenRevisionAmount: string;    // مقدار مراجعة التمكين (مثلاً: ربع حزب)
  pointsPerCondition: number;       // وزن كل شرط في النقاط
  customCriteria?: CustomMasteryCriterion[]; // معايير إضافية مخصصة
  unifiedCriteria?: CriterionItem[]; // كافة المعايير موحدة (كلها زي بعض)
}

export interface TrackCustomRequirement {
  id: string;
  title: string;
  description?: string;
  badgeText?: string;
  enabled: boolean;
  systemKey?: 'earlyPreparation' | 'thursdayChallenges' | 'atqiniHomeworkRequired';
}

// 2. نظام العمل ورسوم الاشتراك التابعة للمسار
export interface TrackSystemRules {
  earlyPreparation: boolean;        // اشتراط التحضير المبكر
  atqiniHomeworkRequired: boolean;  // اشتراط واجبات أتقني للتجويد
  thursdayChallenges: boolean;      // تفعيل تحديات الخميس والمراجعة الثنائية
  customPlansAllowed: boolean;      // السماح بالخطط الفردية المرنة
  detailedWorkflowText: string;     // نص يشرح آلية ونظام المسار
  masteryGuide: MasteryGuideConfig; // معايير الدليل الخاصة بالمسار
  customRequirements?: TrackCustomRequirement[];
  workflowRulesInitialized?: boolean;
  saqaaMethodCardsInitialized?: boolean;
  dailyCumulativeRevision?: string;
  weeklyExamRuleText?: string;
}

export interface TrackSubscriptionPricingTier {
  startDay: number;
  endDay: number;
  price: number;
}

export interface TrackAutoPricingConfig {
  enabled: boolean;
  earlyRegistration: TrackSubscriptionPricingTier;
  generalRegistration: TrackSubscriptionPricingTier;
  customCycleSpan?: string;
}

export interface TrackSubscriptionFee {
  amount: number;                   // مبلغ الاشتراك
  currency: string;                 // العملة (ر.س)
  period: 'monthly' | 'term' | 'annual'; // دورية الدفع
  notes?: string;                   // ملاحظات أو شروط الرسوم
  autoPricing?: TrackAutoPricingConfig; // التسعير التلقائي حسب موعد التسجيل الهجري
  customCycleSpan?: string;         // مدة الدورة المخصصة (مثلاً: من ١٥ رجب إلى ١٥ شعبان)
}

export type CohortStatus = 'active' | 'previous' | 'archived';

export interface TrackCohortItem {
  id: string;
  name: string;
  status: CohortStatus;
  startDay: number;
  startMonth: number;
  startYear?: number;
  endDay: number;
  endMonth: number;
  endYear?: number;
  weeksCount?: number;
  customCycleSpan?: string;
  earlyPrice?: number;
  generalPrice?: number;
}

export interface TrackCohortSettings {
  cohortName?: string;
  status?: CohortStatus;
  startDay?: number;
  startMonth?: number;
  startYear?: number;
  endDay?: number;
  endMonth?: number;
  endYear?: number;
  weeksCount?: number;
  cohorts?: TrackCohortItem[];
}

// 3. واجهة المسار المحدثة
export interface Track {
  id: string;
  name: string;
  code: string;
  description: string;              // نبذة ووصف المسار
  icon?: string;
  logoUrl?: string;
  textLogo?: string;
  logoText?: string;
  subscriptionFee?: TrackSubscriptionFee;
  systemRules?: TrackSystemRules;
  isCohortMode?: boolean;
  cohortSettings?: TrackCohortSettings;
  partnerMode?: 'flexible' | 'mandatory';
  isArchived: boolean;
  createdAt: string;
  updatedAt?: string;
}

export const isSaqaaTrack = (
  track?: Pick<Track, 'name' | 'isCohortMode'> | null
): boolean => {
  if (!track) return false;
  return Boolean(track.isCohortMode === true || (track.name || '').includes('سقاء الغيم'));
};

export const isMishkatTrack = (
  track?: Pick<Track, 'id' | 'code' | 'name' | 'isCohortMode'> | null
): boolean => {
  if (!track || isSaqaaTrack(track)) return false;
  const name = (track.name || '').trim();
  const code = (track.code || '').trim().toUpperCase();
  return name.includes('مشكاة الغيم') || track.id === 't-1' || code === 'MG-MEM';
};

export type WeeklyExamDayPreset =
  | 'saturday'
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday';

export const WEEKLY_EXAM_DAY_OPTIONS: Array<{
  key: WeeklyExamDayPreset;
  label: string;
  buttonLabel: string;
  dayIndex: number;
}> = [
  { key: 'saturday', label: 'السبت', buttonLabel: 'يوم السبت', dayIndex: 6 },
  { key: 'sunday', label: 'الأحد', buttonLabel: 'يوم الأحد', dayIndex: 0 },
  { key: 'monday', label: 'الاثنين', buttonLabel: 'يوم الاثنين', dayIndex: 1 },
  { key: 'tuesday', label: 'الثلاثاء', buttonLabel: 'يوم الثلاثاء', dayIndex: 2 },
  { key: 'wednesday', label: 'الأربعاء', buttonLabel: 'يوم الأربعاء', dayIndex: 3 },
  { key: 'thursday', label: 'الخميس', buttonLabel: 'يوم الخميس', dayIndex: 4 }
];

export const resolveWeeklyExamDayLabel = (weeklyExamDay?: string): string => {
  const raw = (weeklyExamDay || '').trim();
  if (!raw) return 'السبت';
  const preset = WEEKLY_EXAM_DAY_OPTIONS.find(d => d.key === raw);
  if (preset) return preset.label;
  if (raw === 'friday') return 'الجمعة';
  return raw.replace(/^يوم\s+/, '').trim() || raw;
};

export const resolveWeeklyExamDayIndex = (weeklyExamDay?: string): number => {
  const raw = (weeklyExamDay || '').trim();
  if (!raw) return 6;
  const preset = WEEKLY_EXAM_DAY_OPTIONS.find(d => d.key === raw);
  if (preset) return preset.dayIndex;
  if (raw === 'friday') return 5;
  if (raw.includes('الأحد') || raw.includes('الاحد') || raw.includes('أحد')) return 0;
  if (raw.includes('الاثنين') || raw.includes('الإثنين') || raw.includes('اثنين')) return 1;
  if (raw.includes('الثلاثاء') || raw.includes('ثلاثاء')) return 2;
  if (raw.includes('الأربعاء') || raw.includes('الاربعاء') || raw.includes('أربعاء')) return 3;
  if (raw.includes('الخميس') || raw.includes('خميس')) return 4;
  if (raw.includes('الجمعة') || raw.includes('جمعة')) return 5;
  if (raw.includes('السبت') || raw.includes('سبت')) return 6;
  return -1;
};

// 4. الحلقات القرآنية
export interface Circle {
  id: string;
  trackId: string;
  name: string;
  icon?: string;
  teacherId: string;
  teacherName?: string;
  supervisorId: string;
  supervisorName?: string;
  maxStudents: number;
  scheduleDays: string[];
  weeklyExamDay?: WeeklyExamDayPreset | string;
  cohortId?: string;
  cohortStatus?: CohortStatus;
  cohortLabel?: string;
  batchId?: string;
  startTime: string;
  endTime: string;
  earlyPrepCutoffTime: string;
  isArchived: boolean;
  archivedAt?: string;
  archivedCycleLabel?: string;
  archivedCascadeMeta?: {
    hijriMonthName?: string;
    hijriYear?: string;
    cycleLabel?: string;
    planIds?: string[];
    examIds?: string[];
    atqiniIds?: string[];
    challengeIds?: string[];
    dailyRecordIds?: string[];
    attendanceRecordIds?: string[];
    studentIds?: string[];
    archivedAt?: string;
  };
  createdAt: string;
  updatedAt?: string;
}

// 5. الطالبات
export interface Student {
  id: string;
  code: string;
  name: string;
  phone?: string;
  telegramUsername?: string;
  email?: string;
  joinDate: string;
  status: 'active' | 'archived' | 'suspended';
  archived?: boolean;
  archivedAt?: string;
  archivedReason?: string;
  absenceWarningHistory?: boolean;
  absenceWarningReason?: string;
  absenceWarningRecordedAt?: string;
  restoredAt?: string;
  trackId: string;
  circleId: string;
  partnerStudentId?: string;
  partnerStudentName?: string;
  externalPartnerName?: string;
  externalPartnerContact?: string;
  residence?: string;
  age?: string;
  referralSource?: string;
  dailyMemorizationTarget?: 'half_page' | 'full_page';
  planApprovalStatus?: 'approved' | 'pending';
  batchId?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

// 6. سجلات اشتراكات ودفع الطالبات
export type PaymentStatus =
  | 'paid'
  | 'partial'
  | 'pending'
  | 'exempt'
  | 'overdue'
  | 'withdrawn_unpaid'
  | 'cancelled_before_start'; // مدفوع بالكامل، مدفوع جزئياً، غير مدفوع/معلق، معفاة/منحة، متأخر عن السداد، منسحبة (غير مسددة)، انسحبت قبل البدء (ملغاة)
export type PaymentMethod = 'bank_transfer' | 'cash' | 'pos' | 'exempt' | 'other';

export interface StudentSubscription {
  id: string;
  studentId: string;
  trackId: string;
  cycleMonth: string;               // الشهر/الفصل الدراسي
  requiredAmount: number;           // المبلغ المطلوب
  paidAmount: number;               // المبلغ المدفوع
  status: PaymentStatus;
  paymentMethod?: PaymentMethod;
  paymentDate?: string;
  receiptNumber?: string;
  signatureUrl?: string;            // التوقيع اليدوي للاعتماد
  batchId?: string;
  notes?: string;
  updatedAt: string;
}

// 7. الخطط والمقررات الشهرية
export interface MonthlyPlan {
  id: string;
  title: string;
  trackId: string;
  circleId?: string;
  hijriMonth: string;
  hijriYear: string;
  startDateHijri: string;
  endDateHijri: string;
  examDateHijri: string;
  scheduleDays: string[];
  thursdayFocus: string;
  weeklyScheduleMode?: 'saqaa_5_days' | 'standard';
  weeklyExamDays?: string[];
  thursdayChallengeOptional?: boolean;
  thursdayChallengeEnabled?: boolean;
  planChallengeRules?: Array<{ id: string; title: string; enabled: boolean }>;
  status: 'active' | 'archived';
  isArchived?: boolean;
  archivedManually?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  batchId?: string;
  createdAt: string;
  updatedAt?: string;
}

export const isStudentEffectivelyArchived = (
  student: Pick<Student, 'status' | 'archived' | 'circleId' | 'trackId'> | null | undefined,
  circles?: Pick<Circle, 'id' | 'isArchived' | 'trackId'>[],
  tracks?: Pick<Track, 'id' | 'isArchived'>[]
): boolean => {
  if (!student) return true;
  if (student.status === 'archived' || Boolean(student.archived)) return true;
  if (Array.isArray(circles) && student.circleId) {
    const circle = circles.find(c => c.id === student.circleId);
    if (circle?.isArchived) return true;
    if (Array.isArray(tracks) && circle?.trackId) {
      const circleTrack = tracks.find(t => t.id === circle.trackId);
      if (circleTrack?.isArchived) return true;
    }
  }
  if (Array.isArray(tracks) && student.trackId) {
    const track = tracks.find(t => t.id === student.trackId);
    if (track?.isArchived) return true;
  }
  return false;
};

export const isMishkatBatchArchivedStudent = (
  student: Pick<Student, 'id' | 'status' | 'archived' | 'circleId' | 'trackId' | 'batchId'> | null | undefined,
  circles?: Pick<Circle, 'id' | 'isArchived' | 'trackId' | 'batchId'>[],
  tracks?: Pick<Track, 'id' | 'isArchived'>[],
  mishkatBatches?: Array<Pick<MishkatBatchRecord, 'id' | 'status' | 'circleIds'>>
): boolean => {
  if (!student) return true;
  const archivedBatchIds = new Set(
    (mishkatBatches || []).filter(b => b.status === 'archived').map(b => b.id)
  );
  if (student.batchId && archivedBatchIds.has(student.batchId)) return true;
  if (Array.isArray(circles) && student.circleId) {
    const circle = circles.find(c => c.id === student.circleId);
    if (circle?.isArchived) return true;
    if (circle?.batchId && archivedBatchIds.has(circle.batchId)) return true;
  }
  return isStudentEffectivelyArchived(student, circles, tracks);
};

export const isAbsenceArchiveReason = (reason?: string): boolean => {
  if (!reason) return false;
  if (
    reason.includes('سرد ذاتي') ||
    reason.includes('أرشفة حلقة') ||
    reason.includes('أرشفة الحلقة')
  ) {
    return false;
  }
  return reason.includes('غياب') || reason.includes('منقطعة') || reason.includes('فقد');
};

export const hasStudentAbsenceWarningHistory = (
  student: Pick<Student, 'status' | 'archived' | 'archivedReason' | 'absenceWarningHistory' | 'absenceWarningReason'> | null | undefined,
  absentUnexcusedCount: number = 0,
  isSaqaa: boolean = false,
  missedCardsCount: number = 0,
  hasLegacyRestoredAbsences: boolean = false
): boolean => {
  if (!student) return false;
  if (Boolean(student.absenceWarningHistory)) return true;
  if (hasLegacyRestoredAbsences) return true;
  const reason = student.archivedReason || student.absenceWarningReason || '';
  if (isAbsenceArchiveReason(reason)) return true;
  if (isSaqaa ? missedCardsCount >= 2 : absentUnexcusedCount >= 3) {
    return !reason.includes('سرد ذاتي');
  }
  return false;
};

export const isPlanHistoricalOrArchived = (
  plan: MonthlyPlan | null | undefined,
  _allPlans: MonthlyPlan[] = []
): boolean => {
  if (!plan) return false;
  return plan.status === 'archived' || Boolean(plan.isArchived);
};

export const isExamHistoricalOrArchived = (
  exam: MonthlyExam | null | undefined,
  _allExams: MonthlyExam[] = [],
  _allPlans: MonthlyPlan[] = []
): boolean => {
  if (!exam) return false;
  return Boolean(exam.isArchived || exam.archived);
};

export const deduplicateStudentsByName = <T extends Pick<Student, 'id' | 'name' | 'createdAt' | 'updatedAt' | 'status' | 'archived'>>(
  list: T[] = []
): T[] => {
  const byName = new Map<string, T>();
  for (const st of list) {
    if (!st || !st.name) continue;
    const key = st.name.trim().replace(/\s+/g, ' ');
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, st);
    } else {
      const exArchived = existing.status === 'archived' || Boolean(existing.archived);
      const stArchived = st.status === 'archived' || Boolean(st.archived);
      if (exArchived && !stArchived) {
        byName.set(key, st);
      } else if (exArchived === stArchived) {
        const exTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
        const stTime = Date.parse(st.updatedAt || st.createdAt || '') || 0;
        if (stTime >= exTime) {
          byName.set(key, st);
        }
      }
    }
  }
  return Array.from(byName.values());
};

export interface PlanBranchConfig {
  enabled?: boolean;
  isFreeMemorization?: boolean;
  isNoorania?: boolean;
  fromLesson?: number;
  toLesson?: number;
  customLessonText?: string;
  fromSurah: number;
  fromAyah: number;
  toSurah: number;
  toAyah: number;
  targetPages: number;
  actualPages?: number;
  dailyAmountPages?: number;
  targetDailyAmount: string;
  actualDailyAmount?: string;
  revisionType?: 'صغرى' | 'تمكين' | 'نورانية' | string;
  status?: 'completed' | 'in_progress' | 'pending' | string;
  teacherNotes?: string;
}

export interface StudentMonthlyPlan {
  id: string;
  studentId: string;
  monthlyPlanId: string;
  status: 'active' | 'completed' | 'paused' | 'on_hold';
  createdAt?: string;
  updatedAt?: string;
  newMemorization: PlanBranchConfig;
  minorRevision?: PlanBranchConfig;
  tamkeenRevision?: PlanBranchConfig;
  revision: PlanBranchConfig & {
    revisionType: string;
    status: string;
  };
}

// 8. تفاصيل أجزاء المراجعة الصغرى والتمكين
export interface RevisionPortion {
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  pagesCount?: number;
  isNoorania?: boolean;
  nooraniaLessonText?: string;
  status: 'excellent' | 'acceptable' | 'needs_repetition' | 'unrecited';
}

// 9. السجل اليومي للتسميع المحدث
export interface DailyRecord {
  id: string;
  studentId: string;
  circleId: string;
  date: string;
  dayName: string;
  requiredPortionText?: string;
  newMemorizationCompleted: boolean;
  newMemorizationWithConditions?: boolean; // هل رُصد كمنجز بشروط
  newMemorizationPages: number;
  revisionCompleted: boolean;
  revisionPages: number;
  memorizationMistakes: number;
  hintsCount: number;
  tajweedErrorsCount: number;
  recitationScore: number;
  
  // الخانات المستقلة للمراجعة الصغرى والتمكين
  minorRevisionPortion?: RevisionPortion;
  tamkeenRevisionPortion?: RevisionPortion;

  conditions: {
    listenedToReader: boolean;
    recitedLooking: boolean;
    masteryRepetition: boolean;
    minorRevision: boolean;
    tamkeenRevision: boolean;
    achievedDistinction: boolean;
  };
  criteriaCounts?: Record<string, number>; // أعداد المرات المنجزة يدويًا لكل معيار
  criteriaListenCount?: number;
  criteriaReciteCount?: number;
  criteriaRepeatCount?: number;
  preparationScore?: number; // درجة التحضير اليومي من 10
  newOutcome?: 'mastered' | 'redo' | 'excused';
  minorOutcome?: 'mastered' | 'redo' | 'excused';
  majorOutcome?: 'mastered' | 'redo' | 'excused';
  isRedoSession?: boolean;
  attemptedNewPages?: number;
  newFromSurah?: number;
  newFromAyah?: number;
  newToSurah?: number;
  newToAyah?: number;
  minorFromSurah?: number;
  minorFromAyah?: number;
  minorToSurah?: number;
  minorToAyah?: number;
  minorPages?: number;
  majorFromSurah?: number;
  majorFromAyah?: number;
  majorToSurah?: number;
  majorToAyah?: number;
  majorPages?: number;
  status: 'completed' | 'absent' | 'excused' | 'pending' | 'partial' | 'incomplete' | 'unrecorded';
  signatureUrl?: string; // التوقيع اليدوي للمعلمة
  notes?: string;
  isArchived?: boolean;
  isLocked?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  recordedBy: string;
  recordedAt: string;
}

// 10. الحضور والغياب
export interface AttendanceRecord {
  id: string;
  studentId: string;
  trackId?: string;
  circleId: string;
  date: string;
  status: 'present' | 'absent_unexcused' | 'absent_excused' | 'late' | 'unrecorded';
  earlyPrepCardSent: boolean;
  achievementCardSent?: boolean;
  isManuallyCleared?: boolean;
  weeklyStarOverride?: boolean;
  autoMarkedByChallenge?: boolean;
  autoMarkedByDailyCard?: boolean;
  challengeId?: string;
  reason?: string;
  isArchived?: boolean;
  isLocked?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  recordedBy: string;
  recordedAt: string;
}

export type AtqiniRating = 'ممتاز' | 'جيد جداً' | 'جيد' | 'يحتاج إعادة' | string;

// 11. واجبات التجويد «أتقني»
export interface AtqiniAssignment {
  id: string;
  trackId: string;
  circleId?: string;
  title: string;
  tajweedRule: string;
  description: string;
  sheikhVideoUrl?: string;
  lessonImageUrl?: string;
  publishedDate: string;
  dueDate: string;
  requiredInstructions: string;
  examplesRequirement: string;
  recitationRuleApplication: string;
  maxScore: number;
  customSessionDates?: string[];
  excludedSessionDates?: string[];
  status?: 'active' | 'archived';
  archived?: boolean;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  batchId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const isAtqiniAssignmentArchived = (assignment?: AtqiniAssignment | null): boolean => {
  if (!assignment) return false;
  return Boolean(assignment.archived || assignment.isArchived || assignment.status === 'archived');
};

export interface StudentAtqiniSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  hijriDate?: string;
  hijriDateLabel?: string;
  status: 'completed' | 'pending' | 'late' | 'in_progress' | 'not_started';
  isCompletedCorrectly: boolean;
  extractedExamplesDone: boolean;
  appliedDuringRecitation: boolean;
  rating: string;
  score: number;
  teacherNotes?: string;
  submittedAt: string;
  evaluatedBy: string;
  updatedAt?: string;
}

// 12. التحديات والمراجعة الثنائية
export interface ChallengeTask {
  id: string;
  title: string;
  name?: string;
  description: string;
  targetCount: number;
  points: number;
  maxPoints?: number;
  syncSource?: 'none' | 'attendance_early_prep' | 'attendance_present_only';
}

export type ChallengeType =
  | 'daily'
  | 'group_competitive'
  | 'individual_competitive'
  | 'thursday_challenge'
  | 'peer_review'
  | 'ramadan_competition'
  | string;

export interface Challenge {
  id: string;
  trackId: string;
  circleId?: string;
  targetGroupNames?: string[];
  title: string;
  type: ChallengeType;
  description: string;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  requiredSurahs: string;
  repetitionRequirements: string;
  completionConditions: string;
  dueDateDescription: string;
  maxTotalPoints: number;
  earlyPrepPoints: number;
  includesPeerReview: boolean;
  tasks: ChallengeTask[] | any[];
  status: 'active' | 'completed' | 'archived';
  archived?: boolean;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  batchId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StudentChallengeSubmission {
  id: string;
  challengeId: string;
  studentId: string;
  trackId?: string;
  status?: 'completed' | 'not_completed';
  hijriDate?: string;
  hijriDateLabel?: string;
  partnerStudentId?: string;
  partnerStudentName?: string;
  tasksCompleted: string[] | any;
  earlyPrepPointsEarned: number;
  earlyAchievementCompleted?: boolean;
  weeklyStarAwarded?: boolean; // نجمة الانضباط الأسبوعي 🌟
  totalPointsEarned: number;
  peerReviewEvaluation?: any;
  peerReviewDetails?: any;
  teacherNotes?: string;
  evaluatedBy: string;
  evaluatedAt: string;
  updatedAt?: string;
}

// 13. الاختبارات الشهرية
export interface MonthlyExam {
  id: string;
  trackId: string;
  circleId?: string;
  monthlyPlanId: string;
  title: string;
  examDateHijri: string;
  examDateGregorian: string;
  requiredPortion: string;
  maxScore: number;
  notes?: string;
  archived?: boolean;
  isArchived?: boolean;
  archivedManually?: boolean;
  archivedAt?: string;
  archivedByCircleId?: string;
  archivedCycleLabel?: string;
  batchId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type ExamResultStatus = 'examined' | 'postponed' | 'exempt' | 'absent_unexcused';

export interface StudentExamResult {
  id: string;
  examId: string;
  studentId: string;
  status?: ExamResultStatus; // 'examined' (مختبرة) | 'postponed' (لم تختبر / مؤجل) | 'exempt' (معفاة / غير مطالبة) | 'absent_unexcused' (غائبة بدون عذر)
  score: number | null;
  memorizationMistakes: number;
  tajweedErrors: number;
  warningsCount: number;
  notes?: string;
  examinerName: string;
  evaluatedAt: string;
  customPortion?: string;
  signatureUrl?: string; // توقيع لجنة الاختبار
}

// 14. إعدادات نظام الدرجات والمعايير
export type GradingCategoryType =
  | 'attendance'
  | 'early_prep'
  | 'memorization'
  | 'revision'
  | 'conditions'
  | 'atqini'
  | 'thursday_challenge'
  | 'daily_card'
  | 'cumulative_revision'
  | 'weekly_session'
  | 'continuous_challenges'
  | 'exam'
  | 'custom';

export interface GradingCategoryItem {
  id: string;
  category: GradingCategoryType;
  name: string;
  weightPercentage: number;
  maxScore: number;
  includesInFinalGrade: boolean;
  description?: string;
  isMandatory?: boolean;
  code?: string;
}

export interface GradeScaleItem {
  minPercentage: number;
  label: string;
  letter: string;
  color: string;
}

export type GradingItemConfig = GradingCategoryItem;

export interface TrackGradingConfig {
  id: string;
  trackId: string;
  saqaaSchemaVersion?: number;
  calculationMethod: 'weighted_percentage' | 'total_points' | 'points_ratio';
  recitationFormula: {
    baseScore?: number;
    baseGrade?: number;
    memorizationMistakeDeduction?: number;
    deductionPerMistake?: number;
    hintDeduction?: number;
    deductionPerHint?: number;
    tajweedErrorDeduction?: number;
    deductionPerTajweedError?: number;
    maxDeduction?: number;
    minGrade?: number;
    newMemorizationWeight?: number;
    revisionWeight?: number;
  };
  attendanceRules: {
    pointsPerPresent?: number;
    presentScore?: number;
    pointsPerExcusedAbsent?: number;
    absentExcusedScore?: number;
    pointsPerUnexcusedAbsent?: number;
    absentUnexcusedScore?: number;
    earlyPrepBonusPoints?: number;
    earlyPrepBonus?: number;
    perfectWeekBonus?: number;
  };
  items: GradingCategoryItem[];
  gradeScale: GradeScaleItem[];
}

export const DEFAULT_GRADE_SCALE: GradeScaleItem[] = [
  { minPercentage: 95, label: 'ممتاز مرتفع', letter: 'أ+', color: '#2D5A43' },
  { minPercentage: 90, label: 'ممتاز', letter: 'أ', color: '#3E6B48' },
  { minPercentage: 85, label: 'جيد جداً مرتفع', letter: 'ب+', color: '#4A6E5D' },
  { minPercentage: 80, label: 'جيد جداً', letter: 'ب', color: '#6A7B68' },
  { minPercentage: 75, label: 'جيد مرتفع', letter: 'ج+', color: '#8E7D5B' },
  { minPercentage: 70, label: 'جيد', letter: 'ج', color: '#A88450' },
  { minPercentage: 60, label: 'مقبول', letter: 'د', color: '#B8624E' },
  { minPercentage: 0, label: 'يحتاج لمتابعة', letter: 'هـ', color: '#9E3C3C' }
];

export const isLegacyMishkatClonedSaqaaConfig = (
  cfg?: Partial<TrackGradingConfig> | null
): boolean => {
  if (!cfg || !Array.isArray(cfg.items) || cfg.items.length === 0) return true;
  if ((cfg.saqaaSchemaVersion ?? 0) >= 2) return false;
  return cfg.items.some(item => {
    const cat = String(item.category || '');
    const code = String(item.code || '');
    const name = String(item.name || '');
    return (
      cat === 'conditions' ||
      cat === 'atqini' ||
      cat === 'thursday_challenge' ||
      cat === 'revision' ||
      code === 'conditions' ||
      code === 'atqini' ||
      code === 'thursday_challenge' ||
      code === 'revision' ||
      name.includes('استيفاء شروط الحفظ') ||
      name.includes('أتقني') ||
      name.includes('تحدي الخميس') ||
      name.includes('المراجعة اليومية والتمكين')
    );
  });
};

export const buildDefaultSaqaaGradingConfig = (
  trackId: string,
  baseTemplate?: Partial<TrackGradingConfig> | null
): TrackGradingConfig => ({
  id: baseTemplate?.id && baseTemplate.trackId === trackId ? baseTemplate.id : `gc-${trackId}`,
  trackId,
  saqaaSchemaVersion: 2,
  calculationMethod: baseTemplate?.calculationMethod || 'weighted_percentage',
  items: [
    {
      id: 'saqaa-gi-daily-card',
      code: 'daily_card',
      name: 'البطاقة اليومية (الحفظ الذاتي ٥ أيام)',
      category: 'daily_card',
      maxScore: 25,
      weightPercentage: 25,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'إنجاز الورد اليومي والمهام (الاستماع للقارئ، السرد الذاتي نظراً وغيباً وفي الصلاة ومع الرفيقة).'
    },
    {
      id: 'saqaa-gi-early-prep',
      code: 'early_prep',
      name: 'الإنجاز المبكر',
      category: 'early_prep',
      maxScore: 10,
      weightPercentage: 10,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'إنجاز البطاقة اليومية خلال أيام الحفظ الذاتي الخمسة (من ٥ فجراً إلى ٥ عصراً).'
    },
    {
      id: 'saqaa-gi-cumulative-rev',
      code: 'cumulative_revision',
      name: 'المراجعة التراكمية اليومية',
      category: 'cumulative_revision',
      maxScore: 15,
      weightPercentage: 15,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'سحب المحفوظ السابق يوماً بيوم بدءاً من اليوم الثاني في الدورة.'
    },
    {
      id: 'saqaa-gi-weekly-session',
      code: 'weekly_session',
      name: 'الجلسات الأسبوعية (التسميع والحضور)',
      category: 'weekly_session',
      maxScore: 25,
      weightPercentage: 25,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'حضور جلسة التسميع الأسبوعية (السبت أو الخميس) وإتقان التسميع عند المعلمة.'
    },
    {
      id: 'saqaa-gi-continuous-challenges',
      code: 'continuous_challenges',
      name: 'التحديات المستمرة',
      category: 'continuous_challenges',
      maxScore: 10,
      weightPercentage: 10,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'التحديات المتنوعة (يومية، تنافسية بين المجموعات، أو فردية بين الطالبات).'
    },
    {
      id: 'saqaa-gi-exam',
      code: 'exam',
      name: 'الاختبار الشهري الختامي',
      category: 'exam',
      maxScore: 15,
      weightPercentage: 15,
      isMandatory: true,
      includesInFinalGrade: true,
      description: 'درجة الاختبار الختامي في نهاية الدورة.'
    }
  ],
  recitationFormula: baseTemplate?.recitationFormula || {
    baseGrade: 10,
    deductionPerMistake: 0.5,
    deductionPerHint: 0.25,
    deductionPerTajweedError: 0.25,
    maxDeduction: 10,
    minGrade: 0,
    newMemorizationWeight: 60,
    revisionWeight: 40
  },
  attendanceRules: baseTemplate?.attendanceRules || {
    presentScore: 5,
    absentUnexcusedScore: 0,
    absentExcusedScore: 2.5,
    earlyPrepBonus: 1,
    perfectWeekBonus: 5
  },
  gradeScale:
    Array.isArray(baseTemplate?.gradeScale) && baseTemplate!.gradeScale!.length > 0
      ? baseTemplate!.gradeScale!
      : DEFAULT_GRADE_SCALE
});

export interface CertificateDefaultsConfig {
  primaryColor?: string;
  secondaryColor?: string;
  customCertDate?: string;
  showOfficialSeal?: boolean;
  showTeacherSig?: boolean;
  showLeaderSig?: boolean;
  sealImageUrl?: string;
  updatedAt?: string;
}

export interface MishkatCycleConfig {
  cycleLabel: string; // e.g. "من ١٥ رجب إلى ١٥ شعبان ١٤٤٨هـ"
  activeBatchId?: string;
  activeBatchName?: string;
  startDay: number;
  startMonth: number;
  startYear: number;
  endDay: number;
  endMonth: number;
  endYear: number;
  earlyPrice: number;
  earlyStartDay: number;
  earlyStartMonth: number;
  earlyEndDay: number;
  earlyEndMonth: number;
  generalPrice: number;
  generalStartDay: number;
  generalStartMonth: number;
  generalEndDay: number;
  generalEndMonth: number;
  updatedAt?: string;
}

export interface MishkatBatchCircleSummary {
  circleId: string;
  circleName: string;
  teacherName?: string;
  studentCount: number;
  withdrawnCount: number;
  avgScorePercent: number;
  avgAttendanceRate: number;
}

export type MishkatBatchStudentCategory = 'continuing' | 'new' | 'withdrawn';

export interface MishkatBatchStudentSnapshot {
  studentId: string;
  name: string;
  code?: string;
  circleId: string;
  circleName: string;
  status: 'active' | 'archived' | 'suspended';
  withdrawnMidCycle?: boolean;
  enrollmentOrigin?: 'continuing' | 'new';
  batchCategory?: MishkatBatchStudentCategory;
  finalPercentage: number;
  attendanceRate: number;
  planCompletionPercent: number;
  requiredAmount: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
}

export interface MishkatBatchChallengeSubmissionSnapshot {
  studentId: string;
  studentName: string;
  circleName: string;
  status: 'completed' | 'not_completed';
  totalPointsEarned: number;
  earlyPrepPointsEarned: number;
  earlyAchievementCompleted: boolean;
  weeklyStarAwarded: boolean;
  partnerStudentName?: string;
  teacherNotes?: string;
}

export interface MishkatBatchChallengeSnapshot {
  challengeId: string;
  title: string;
  type: ChallengeType;
  description: string;
  startDate: string;
  endDate: string;
  requiredSurahs: string;
  repetitionRequirements: string;
  completionConditions: string;
  dueDateDescription: string;
  maxTotalPoints: number;
  earlyPrepPoints: number;
  includesPeerReview: boolean;
  tasks: ChallengeTask[];
  circleId?: string;
  submissions: MishkatBatchChallengeSubmissionSnapshot[];
}

export interface MishkatBatchAtqiniSubmissionSnapshot {
  studentId: string;
  studentName: string;
  circleName: string;
  status: StudentAtqiniSubmission['status'];
  score: number;
  rating: string;
  isCompletedCorrectly: boolean;
  extractedExamplesDone: boolean;
  appliedDuringRecitation: boolean;
  teacherNotes?: string;
}

export interface MishkatBatchAtqiniSnapshot {
  assignmentId: string;
  title: string;
  tajweedRule: string;
  description: string;
  sheikhVideoUrl?: string;
  publishedDate: string;
  dueDate: string;
  requiredInstructions: string;
  examplesRequirement: string;
  recitationRuleApplication: string;
  maxScore: number;
  circleId?: string;
  submissions: MishkatBatchAtqiniSubmissionSnapshot[];
}

export interface MishkatBatchExamResultSnapshot {
  studentId: string;
  studentName: string;
  circleName: string;
  status: ExamResultStatus;
  score: number | null;
  memorizationMistakes: number;
  tajweedErrors: number;
  warningsCount: number;
  notes?: string;
  examinerName?: string;
}

export interface MishkatBatchExamSnapshot {
  examId: string;
  title: string;
  examDateHijri: string;
  examDateGregorian: string;
  requiredPortion: string;
  maxScore: number;
  notes?: string;
  circleId?: string;
  monthlyPlanId?: string;
  results: MishkatBatchExamResultSnapshot[];
}

export interface MishkatBatchRecord {
  id: string;
  trackId?: string;
  name: string; // e.g. "دفعة (٢٢) - مشكاة الغيم ⭐️"
  themeIcon?: string;
  accentColor?: string;
  cycleLabel: string;
  startDateHijri?: string;
  endDateHijri?: string;
  status: 'active' | 'archived';
  isAutoDerived?: boolean;
  initialStudentCount: number;
  activeStudentCount: number;
  continuingStudentCount?: number;
  newStudentCount?: number;
  continuingCompletedCount?: number;
  continuingWithdrawnCount?: number;
  newCompletedCount?: number;
  newWithdrawnCount?: number;
  completedCount?: number;
  withdrawnCount: number;
  manualStudentCategories?: Record<string, MishkatBatchStudentCategory>;
  manualStudentOrigins?: Record<string, 'continuing' | 'new'>;
  manualStudentWithdrawn?: Record<string, boolean>;
  manualStudentPayments?: Record<
    string,
    {
      requiredAmount: number;
      paidAmount: number;
      paymentStatus: PaymentStatus;
    }
  >;
  excludedStudentIds?: string[];
  hasExplicitCircleSelection?: boolean;
  customDefaultFee?: number;
  financialOverrides?: {
    totalExpected?: number;
    totalCollected?: number;
    totalRemaining?: number;
  };
  circleIds: string[];
  studentIds: string[];
  planIds: string[];
  challengeIds?: string[];
  atqiniIds?: string[];
  examIds?: string[];
  circlesSummary?: MishkatBatchCircleSummary[];
  studentsSnapshot?: MishkatBatchStudentSnapshot[];
  challengesSnapshot?: MishkatBatchChallengeSnapshot[];
  atqiniSnapshot?: MishkatBatchAtqiniSnapshot[];
  examsSnapshot?: MishkatBatchExamSnapshot[];
  archivedChallenges?: MishkatBatchChallengeSnapshot[];
  archivedTajweed?: MishkatBatchAtqiniSnapshot[];
  archivedExams?: MishkatBatchExamSnapshot[];
  attendanceStatsSnapshot?: {
    totalRecords: number;
    presentCount: number;
    excusedCount: number;
    unexcusedCount: number;
    lateCount: number;
    earlyPrepCount: number;
  };
  recitationStatsSnapshot?: {
    totalRecords: number;
    completedCount: number;
    totalNewPages: number;
    totalRevisionPages: number;
    avgScore: number;
  };
  financialSummary: {
    totalExpected: number;
    totalCollected: number;
    totalRemaining: number;
    withdrawnCollectedAmount?: number;
    paidCount: number;
    partialCount: number;
    pendingCount: number;
    exemptCount: number;
  };
  statsSummary: {
    successRatePercent: number;
    attendanceRatePercent: number;
    planCompletionPercent: number;
  };
  notes?: string;
  createdAt: string;
  closedAt?: string;
  updatedAt: string;
}

export type UpcomingCohortEnrollmentType = 'new' | 'continuing';

export type UpcomingCohortPaymentStatus =
  | 'paid'
  | 'pending'
  | 'exempt'
  | 'cancelled_before_start';

export interface UpcomingCohortStudent {
  id: string;
  enrollmentType: UpcomingCohortEnrollmentType;
  sourceStudentId?: string;
  name: string;
  phone?: string;
  partnerName?: string;
  targetCircleId: string;
  paymentStatus: UpcomingCohortPaymentStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpcomingCohortRecord {
  id: string;
  trackId: string;
  name: string;
  themeIcon?: string;
  accentColor?: string;
  startDateHijri: string;
  endDateHijri: string;
  registrationPrice: number;
  notes?: string;
  status: 'upcoming' | 'activated';
  students: UpcomingCohortStudent[];
  activatedAt?: string;
  activatedBatchId?: string;
  createdAt: string;
  updatedAt: string;
}

export type SaqaaWeeklyAttendanceStatus = 'present' | 'absent_unexcused' | 'absent_excused' | 'unrecorded';

export interface SaqaaWeeklySessionRecord {
  id: string;
  trackId: string;
  circleId: string;
  studentId: string;
  date: string;
  hijriDateLabel?: string;
  weekKey: string;
  weekLabel?: string;
  surahOrPortion: string;
  pagesCount: number;
  evaluationGrade: number;
  attendanceStatus?: SaqaaWeeklyAttendanceStatus | null;
  notes?: string;
  recordedBy?: string;
  updatedAt: string;
}

export type StaffContractTrackKey = 'mishkat' | 'saqaa';
export type StaffContractRoleKey = 'supervisor' | 'teacher';
export type StaffContractTemplateKey =
  | 'mishkat_supervisor'
  | 'saqaa_supervisor'
  | 'mishkat_teacher'
  | 'saqaa_teacher';

export interface StaffContractTemplate {
  id: string;
  key: StaffContractTemplateKey;
  trackKey: StaffContractTrackKey;
  roleKey: StaffContractRoleKey;
  title: string;
  body: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface StaffContractRecord {
  id: string;
  staffId: string;
  staffName: string;
  staffRole: StaffContractRoleKey;
  trackKey: StaffContractTrackKey;
  trackName: string;
  templateKey: StaffContractTemplateKey;
  startDate: string;
  endDate: string;
  signDate: string;
  adminName: string;
  adminApproved: boolean;
  adminApprovedAt?: string;
  staffAcknowledged: boolean;
  staffSignatureText: string;
  staffSigned: boolean;
  staffSignedAt?: string;
  customBody?: string;
  attachedFileName?: string;
  attachedFileDataUrl?: string;
  attachedFileRef?: string;
  attachedFileUrl?: string;
  attachedFileType?: string;
  attachedAt?: string;
  status: 'signed' | 'pending';
  notes?: string;
  updatedAt: string;
}

export type FinanceBudgetValueType = 'amount' | 'percent';

export type FinanceBudgetCategory =
  | 'supervisor'
  | 'teacher'
  | 'designer'
  | 'emergency'
  | 'personal'
  | 'custom';

export interface FinanceBudgetLine {
  id: string;
  label: string;
  category: FinanceBudgetCategory;
  trackKey: string; // 'mishkat' | 'saqaa' | track.id
  valueType: FinanceBudgetValueType; // 'amount' (SAR) | 'percent' (% of track collected subscriptions)
  value: number;
  notes?: string;
  isDefault?: boolean;
  updatedAt: string;
}

export interface FinanceBudgetMonthEntry {
  monthKey: string; // e.g., "1448-07"
  monthLabel: string; // e.g., "رجب 1448هـ"
  revenueOverrides?: Record<string, number>;
  lines?: FinanceBudgetLine[];
  notes?: string;
  updatedAt: string;
}

export interface FinanceBudgetConfig {
  defaultLines: FinanceBudgetLine[];
  months: Record<string, FinanceBudgetMonthEntry>;
  fiscalYear?: number;
  updatedAt: string;
}

export type RafiqatRuleKey =
  | 'self_recitation_3'
  | 'partner_recitation_2'
  | 'prayer_recitation_1'
  | 'early_achievement'
  | 'attach_card_image'
  | 'att_early_prep'
  | 'att_present_only'
  | 'daily_self_recitation'
  | 'partner_recitation'
  | 'prayer_recitation'
  | 'achievement_card'
  | string;

export interface RafiqatCriterion {
  id: string;
  ruleKey: RafiqatRuleKey;
  label: string;
  maxPoints: number;
  syncSource?: 'none' | 'attendance_early_prep' | 'attendance_present_only';
  archived?: boolean;
  isDefault?: boolean;
  updatedAt: string;
}

export type RafiqatPhaseKey = 'phase1_thursday' | 'phase2_week2' | 'phase2_week3' | 'phase2_week4';

export interface RafiqatStudentRuleScore {
  ruleKey: RafiqatRuleKey;
  points: number;
  completed: boolean;
  source: 'manual' | 'attendance_sync';
  manualOverride?: boolean;
  syncedAttendanceId?: string;
  syncedDate?: string;
  updatedAt: string;
}

export type RafiqatCardElementKey =
  | 'logo'
  | 'academy'
  | 'banner'
  | 'meta'
  | 'period'
  | 'studentA'
  | 'heart'
  | 'studentB'
  | 'combinedScore'
  | 'weeklyScore'
  | 'quote'
  | 'notes'
  | 'signoff';

export interface RafiqatCardElementTransform {
  x: number;
  y: number;
  scale?: number;
  fontSize?: number;
}

export interface RafiqatCardCustomText {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  bold?: boolean;
  bgColor?: string;
}

export interface RafiqatCardColors {
  outerBg: string;
  innerBg: string;
  outerBorder: string;
  innerBorder: string;
  bannerBg: string;
  bannerText: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  studentBg: string;
  studentBorder: string;
  studentText: string;
  scoreBg: string;
  scoreBorder: string;
  scoreText: string;
  dividerColor: string;
  academyText: string;
  footerText: string;
  signoffText: string;
  cornerColor: string;
}

export interface RafiqatHonorCardConfig {
  theme: 'classic_warm' | 'burgundy_royal' | 'sage_serenity';
  fontFamily: 'thmanyah' | 'quran' | 'naskh' | 'modern';
  scale: number; // 0.8 to 1.25
  headerTitle: string;
  footerQuote: string;
  showIndividualScores: boolean;
  showCombinedScore: boolean;
  showWeeklyPairScore?: boolean;
  supervisorOverride?: string;
  teacherOverride?: string;
  // Extended manual text controls
  academyName?: string;
  metaTextOverride?: string;
  periodTextOverride?: string;
  studentALabel?: string;
  studentBLabel?: string;
  soloLabel?: string;
  combinedScoreLabel?: string;
  soloScoreLabel?: string;
  weeklyScoreLabel?: string;
  teacherLabel?: string;
  supervisorLabel?: string;
  notesText?: string;
  // Full color freedom
  colors?: Partial<RafiqatCardColors>;
  // Freeform drag/resize/fontSize transforms
  transforms?: Partial<Record<RafiqatCardElementKey, RafiqatCardElementTransform>>;
  // User-added custom text layers
  customTexts?: RafiqatCardCustomText[];
  // Hidden / removed core card elements (non-destructive visual override)
  hiddenElementKeys?: RafiqatCardElementKey[];
  // Visual-only per-pair display name overrides (never modifies student docs)
  pairNameOverrides?: Record<string, { nameA?: string; nameB?: string }>;
  // Canonical global preset key (when saved globally)
  presetId?: string;
  updatedAt?: string;
}

export interface RafiqatPeriodRecord {
  periodId: string; // e.g., "1448-07::phase1_thursday" or "1448-07::phase1_thursday::2027-01-07"
  monthKey: string; // e.g., "1448-07"
  phaseKey: RafiqatPhaseKey;
  label: string;
  /** Optional independent Thursday title & idea */
  title?: string;
  idea?: string;
  thursdayDate?: string; // ISO YYYY-MM-DD for independent Thursday sessions
  startDate: string; // ISO YYYY-MM-DD
  endDate: string;   // ISO YYYY-MM-DD
  finalized?: boolean;
  finalizedAt?: string;
  /** Immutable snapshot of criteria used for this period (protects locked/past weeks from future edits) */
  criteriaSnapshot: RafiqatCriterion[];
  /** Student scores indexed by studentId -> ruleKey -> entry */
  studentScores: Record<string, Record<string, RafiqatStudentRuleScore>>;
  /** Idempotency registry keyed by `${trackId}::${periodId}::${studentId}::${ruleKey}` */
  syncRegistry: Record<string, { attendanceId: string; date: string; status: string; syncedAt: string }>;
  updatedAt: string;
}

export interface RafiqatReplacementPair {
  id: string;
  studentAId: string;
  studentBId: string;
  label?: string;
  isPrimary?: boolean;
  createdAt: string;
}

export interface RafiqatAlUnsConfig {
  /** Active/future editable criteria templates */
  phase1Criteria: RafiqatCriterion[];
  phase2Criteria: RafiqatCriterion[];
  /** Saved period records keyed by periodId */
  periods: Record<string, RafiqatPeriodRecord>;
  /** Temporary / replacement pairs applicable generically to any eligible Mishkat students */
  replacementPairs?: RafiqatReplacementPair[];
  /** Saved Honor Card Studio global default customization */
  honorCardConfig?: RafiqatHonorCardConfig;
  /** Optional per-period/week saved Honor Card Studio layouts */
  honorCardConfigsByPeriod?: Record<string, RafiqatHonorCardConfig>;
  updatedAt: string;
}

// 15. الإعدادات وسجل الرقابة
export interface InstitutionSettings {
  name: string;
  leaderName: string;
  subtitle: string;
  motto: string;
  academicYear: string;
  currentHijriMonth: string;
  supportEmail: string;
  supportPhone: string;
  securityEnabled: boolean;
  logoUrl?: string;
  logoUpdatedAt?: string;
  primaryColor?: string;
  secondaryColor?: string;
  buttonRadius?: string;
  fontFamily?: string;
  welcomeTitle?: string;
  welcomeSubtext?: string;
  personalGoal?: string;
  animatedEmojis?: string[];
  welcomeMessages?: Record<string, string>;
  staffWelcomeConfigs?: Record<string, StaffWelcomeConfig>;
  dashboardHeroConfigs?: Record<string, DashboardHeroConfig>;
  staffProfiles?: Record<string, StaffProfileConfig>;
  staffOperations?: Record<string, StaffProfileConfig>;
  staffAttendanceRecords?: Record<string, StaffAttendanceRecord>;
  staffContractTemplates?: Partial<Record<StaffContractTemplateKey, StaffContractTemplate>>;
  staffContracts?: Record<string, StaffContractRecord>;
  financeBudget?: FinanceBudgetConfig;
  rafiqatAlUns?: RafiqatAlUnsConfig;
  staffChatMessages?: StaffChatMessage[];
  deletedStaffChatIds?: string[];
  pinnedStaffAnnouncement?: PinnedStaffAnnouncement;
  activeTrackName?: string;
  sealText?: string;
  sealSubtitle?: string;
  sealImageUrl?: string;
  showOfficialSeal?: boolean; // خيار تفعيل أو إخفاء الختم بالكامل من الشهادات والتقارير
  leaderSignatureUrl?: string;
  certificateDefaults?: CertificateDefaultsConfig;
  mishkatCycleConfig?: MishkatCycleConfig;
  mishkatBatches?: MishkatBatchRecord[];
  deletedMishkatBatchKeys?: string[];
  saqaaBatches?: MishkatBatchRecord[];
  deletedSaqaaBatchKeys?: string[];
  saqaaWeeklySessions?: SaqaaWeeklySessionRecord[];
  jumadaBatch22MigratedAt?: string;
  upcomingCohorts?: UpcomingCohortRecord[];
  deletedUpcomingCohortIds?: string[];
  defaultMasteryGuide?: MasteryGuideConfig;
  defaultSubscriptionFee?: number;
  currency?: string;
  gradingRules?: {
    recitationBaseScore?: number;
    hifzErrorDeduction?: number;
    alertDeduction?: number;
    tajweedErrorDeduction?: number;
  };
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole?: string;
  action: string;
  actionType?: string;
  entity?: string;
  entityId?: string;
  details: string;
  timestamp: string;
}

// معايير دليل الإتقان الافتراضية
export const defaultMasteryGuideConfig: MasteryGuideConfig = {
  listenToReciterTimes: 5,
  reciteLookingTimes: 5,
  masteryRepetitionTimes: 10,
  minorRevisionAmount: 'آخر ٣ أوجه',
  tamkeenRevisionAmount: 'ربع حزب',
  pointsPerCondition: 2,
  customCriteria: []
};

// صلاحيات الأدوار الافتراضية
export const defaultPermissionsByRole: Record<string, UserPermissions> = {
  developer: {
    canRecordAttendance: true,
    canRecordRecitation: true,
    canGradeAtqini: true,
    canManageChallenges: true,
    canGradeExams: true,
    canEditStudents: true,
    canViewReports: true,
    canManagePlans: true,
    canManageFinances: true,
    canEditTrackCriteria: true,
    canAccessStaff: true,
    canManageSettings: true,
    canManageUsers: true,
    canManageTracks: true,
    canManageCircles: true,
    canEditScores: true,
    canExportReports: true
  },
  owner: {
    canRecordAttendance: true,
    canRecordRecitation: true,
    canGradeAtqini: true,
    canManageChallenges: true,
    canGradeExams: true,
    canEditStudents: true,
    canViewReports: true,
    canManagePlans: true,
    canManageFinances: true,
    canEditTrackCriteria: true,
    canAccessStaff: true,
    canManageSettings: true,
    canManageUsers: true,
    canManageTracks: true,
    canManageCircles: true,
    canEditScores: true,
    canExportReports: true
  },
  leader: {
    canRecordAttendance: true,
    canRecordRecitation: true,
    canGradeAtqini: true,
    canManageChallenges: true,
    canGradeExams: true,
    canEditStudents: true,
    canViewReports: true,
    canManagePlans: true,
    canManageFinances: true,
    canEditTrackCriteria: true,
    canAccessStaff: true,
    canManageSettings: true,
    canManageUsers: true,
    canManageTracks: true,
    canManageCircles: true,
    canEditScores: true,
    canExportReports: true
  },
  supervisor: {
    canRecordAttendance: true,
    canRecordRecitation: true,
    canGradeAtqini: true,
    canManageChallenges: true,
    canGradeExams: true,
    canEditStudents: true,
    canViewReports: true,
    canManagePlans: true,
    canManageFinances: false, // محصورة على الإدارة العليا فقط
    canEditTrackCriteria: false, // محصورة على الإدارة العليا فقط ما لم تمنح يدوياً
    canAccessStaff: false, // محصورة على الإدارة العليا ما لم تمنح يدوياً
    canManageSettings: false,
    canManageUsers: false,
    canManageTracks: false,
    canManageCircles: true,
    canEditScores: true,
    canExportReports: true,
    canEditOwnWelcome: false
  },
  teacher: {
    canRecordAttendance: true,
    canRecordRecitation: true,
    canGradeAtqini: true,
    canManageChallenges: true,
    canGradeExams: true,
    canEditStudents: false,
    canViewReports: false,
    canManagePlans: false,
    canManageFinances: false, // محصورة على الإدارة العليا فقط
    canEditTrackCriteria: false, // محصورة على الإدارة العليا فقط
    canAccessStaff: false,
    canManageSettings: false,
    canManageUsers: false,
    canManageTracks: false,
    canManageCircles: false,
    canEditScores: true,
    canExportReports: false,
    canEditOwnWelcome: false
  }
};
