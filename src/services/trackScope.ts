import {
  Track,
  Circle,
  Student,
  MonthlyPlan,
  AtqiniAssignment,
  Challenge,
  MonthlyExam,
  User,
  InstitutionSettings,
  hasFullAccess,
  isMishkatTrack,
  isStudentEffectivelyArchived,
  isMishkatBatchArchivedStudent,
  deduplicateStudentsByName
} from '../types';

export const normalizeActiveTrackId = (selectedTrackId?: string | null): string | null => {
  if (!selectedTrackId || selectedTrackId === 'all') return null;
  const trimmed = String(selectedTrackId).trim();
  return trimmed ? trimmed : null;
};

export const stripTrackThemeSuffix = (
  rawName?: string | null,
  track?: Pick<Track, 'textLogo' | 'logoText'> | null
): string => {
  let clean = (rawName || '').replace(/[🪴🤎]/g, '').trim();
  const explicitTheme = (track?.textLogo || track?.logoText || '').trim();
  if (explicitTheme) {
    const escaped = explicitTheme.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`\\s*[\\(\\[]?\\s*${escaped}\\s*[\\)\\]]?`, 'g'), '').trim();
  }
  // Strip any seasonal slogan/theme parenthetical such as (شتاؤنا أنس بالقرآن)
  clean = clean.replace(/\s*\([^)]*(?:شتاؤنا|ربيعنا|صيفنا|خريفنا|أنس بالقرآن|شعار)[^)]*\)/g, '').trim();
  return clean;
};

export const getArchivedMishkatBatchIds = (
  settings?: Pick<InstitutionSettings, 'mishkatBatches'> | null
): Set<string> =>
  new Set(
    (settings?.mishkatBatches || [])
      .filter(b => b && b.status === 'archived')
      .map(b => b.id)
  );

export const circleBelongsToTrack = (
  circle: Pick<Circle, 'trackId'> | null | undefined,
  activeTrackId: string | null
): boolean => {
  if (!circle) return false;
  if (!activeTrackId) return true;
  return circle.trackId === activeTrackId;
};

/**
 * Resolves the authoritative track ID for a student.
 * If the student's circleId maps to an existing circle, that circle's trackId takes precedence
 * so stale student.trackId values never leak across tracks.
 */
export const resolveStudentTrackId = (
  student: Pick<Student, 'trackId' | 'circleId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[] = []
): string | undefined => {
  if (!student) return undefined;
  if (student.circleId) {
    const circle = circles.find(c => c.id === student.circleId);
    if (circle?.trackId) return circle.trackId;
  }
  return student.trackId || undefined;
};

export const studentBelongsToTrack = (
  student: Pick<Student, 'trackId' | 'circleId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[],
  activeTrackId: string | null
): boolean => {
  if (!student) return false;
  if (!activeTrackId) return true;
  return resolveStudentTrackId(student, circles) === activeTrackId;
};

export const getTrackScopedCircles = (params: {
  circles: Circle[];
  tracks: Track[];
  activeTrackId: string | null;
  settings?: Pick<InstitutionSettings, 'mishkatBatches'> | null;
  includeArchived?: boolean;
}): Circle[] => {
  const { circles, tracks, activeTrackId, settings, includeArchived = false } = params;
  const archivedBatchIds = getArchivedMishkatBatchIds(settings);
  const trackById = new Map(tracks.map(t => [t.id, t]));

  return (circles || []).filter(c => {
    if (!c) return false;
    if (!circleBelongsToTrack(c, activeTrackId)) return false;
    if (includeArchived) return true;
    if (c.isArchived || (c as any).status === 'archived') return false;
    const parentTrack = c.trackId ? trackById.get(c.trackId) : undefined;
    if (parentTrack?.isArchived) return false;
    const isMishkatCircle = parentTrack ? isMishkatTrack(parentTrack) : false;
    if (isMishkatCircle && c.batchId && archivedBatchIds.has(c.batchId)) return false;
    return true;
  });
};

export const getTrackScopedStudents = (params: {
  students: Student[];
  circles: Circle[];
  tracks: Track[];
  activeTrackId: string | null;
  settings?: Pick<InstitutionSettings, 'mishkatBatches'> | null;
  includeArchived?: boolean;
  deduplicate?: boolean;
}): Student[] => {
  const {
    students,
    circles,
    tracks,
    activeTrackId,
    settings,
    includeArchived = false,
    deduplicate = false
  } = params;
  const trackById = new Map(tracks.map(t => [t.id, t]));

  const filtered = (students || []).filter(s => {
    if (!s) return false;
    if (!studentBelongsToTrack(s, circles, activeTrackId)) return false;
    if (includeArchived) return true;
    const stTrackId = resolveStudentTrackId(s, circles);
    const stTrack = stTrackId ? trackById.get(stTrackId) : undefined;
    if (stTrack && isMishkatTrack(stTrack)) {
      return !isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches);
    }
    return !isStudentEffectivelyArchived(s, circles, tracks);
  });

  const activeTrackObj = activeTrackId ? trackById.get(activeTrackId) : undefined;
  const shouldDedup = deduplicate || isMishkatTrack(activeTrackObj);
  return shouldDedup ? deduplicateStudentsByName(filtered) : filtered;
};

export const planBelongsToTrack = (
  plan: Pick<MonthlyPlan, 'trackId' | 'circleId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[],
  activeTrackId: string | null
): boolean => {
  if (!plan) return false;
  if (!activeTrackId) return true;
  if (plan.trackId) return plan.trackId === activeTrackId;
  if (plan.circleId) {
    const circle = circles.find(c => c.id === plan.circleId);
    return circle?.trackId === activeTrackId;
  }
  return false;
};

export const getTrackScopedPlans = (params: {
  plans: MonthlyPlan[];
  circles: Circle[];
  activeTrackId: string | null;
}): MonthlyPlan[] => {
  const { plans, circles, activeTrackId } = params;
  if (!activeTrackId) return plans || [];
  return (plans || []).filter(p => planBelongsToTrack(p, circles, activeTrackId));
};

export const atqiniBelongsToTrack = (
  assignment: Pick<AtqiniAssignment, 'trackId' | 'circleId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[],
  activeTrackId: string | null
): boolean => {
  if (!assignment) return false;
  if (!activeTrackId) return true;
  const resolvedTrackId =
    assignment.trackId ||
    (assignment.circleId ? circles.find(c => c.id === assignment.circleId)?.trackId : undefined);
  return resolvedTrackId === activeTrackId;
};

export const getTrackScopedAtqini = (params: {
  assignments: AtqiniAssignment[];
  circles: Circle[];
  activeTrackId: string | null;
}): AtqiniAssignment[] => {
  const { assignments, circles, activeTrackId } = params;
  if (!activeTrackId) return assignments || [];
  return (assignments || []).filter(a => atqiniBelongsToTrack(a, circles, activeTrackId));
};

export const challengeBelongsToTrack = (
  challenge: Pick<Challenge, 'trackId' | 'circleId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[],
  activeTrackId: string | null
): boolean => {
  if (!challenge) return false;
  if (!activeTrackId) return true;
  const resolvedTrackId =
    challenge.trackId ||
    (challenge.circleId ? circles.find(c => c.id === challenge.circleId)?.trackId : undefined);
  return resolvedTrackId === activeTrackId;
};

export const getTrackScopedChallenges = (params: {
  challenges: Challenge[];
  circles: Circle[];
  activeTrackId: string | null;
}): Challenge[] => {
  const { challenges, circles, activeTrackId } = params;
  if (!activeTrackId) return challenges || [];
  return (challenges || []).filter(ch => challengeBelongsToTrack(ch, circles, activeTrackId));
};

export const examBelongsToTrack = (
  exam: Pick<MonthlyExam, 'trackId' | 'circleId' | 'monthlyPlanId'> | null | undefined,
  circles: Pick<Circle, 'id' | 'trackId'>[],
  plans: Pick<MonthlyPlan, 'id' | 'trackId'>[],
  activeTrackId: string | null
): boolean => {
  if (!exam) return false;
  if (!activeTrackId) return true;
  const resolvedTrackId =
    exam.trackId ||
    (exam.circleId ? circles.find(c => c.id === exam.circleId)?.trackId : undefined) ||
    (exam.monthlyPlanId ? plans.find(p => p.id === exam.monthlyPlanId)?.trackId : undefined);
  return resolvedTrackId === activeTrackId;
};

export const getTrackScopedExams = (params: {
  exams: MonthlyExam[];
  circles: Circle[];
  plans: MonthlyPlan[];
  activeTrackId: string | null;
}): MonthlyExam[] => {
  const { exams, circles, plans, activeTrackId } = params;
  if (!activeTrackId) return exams || [];
  return (exams || []).filter(ex => examBelongsToTrack(ex, circles, plans, activeTrackId));
};

const normalizeStaffDisplayName = (value?: string | null): string =>
  (value || '')
    .replace(/^(?:أ\.|أستاذة|الأستاذة|الاستاذة|مشرفة|معلمة)\s+/g, '')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const getCombinedUserCircleIds = (
  user: Pick<User, 'circleIds' | 'assignedCircles'>
): Set<string> => {
  const ids = new Set<string>();
  (user.circleIds || []).filter(Boolean).forEach(id => ids.add(String(id)));
  (user.assignedCircles || []).filter(Boolean).forEach(id => ids.add(String(id)));
  return ids;
};

export const userMatchesCircle = (
  user: Pick<User, 'id' | 'name' | 'role' | 'circleIds' | 'assignedCircles'>,
  circle: Circle,
  userCircleIdSet?: Set<string>
): boolean => {
  if (!circle || !user) return false;
  const ids = userCircleIdSet || getCombinedUserCircleIds(user);
  if (ids.has(circle.id)) return true;
  if (user.role === 'supervisor') {
    if (circle.supervisorId && circle.supervisorId === user.id) return true;
    // Preserve legacy supervisor records linked by name when supervisorId is missing
    if (!circle.supervisorId && circle.supervisorName && user.name) {
      const nUser = normalizeStaffDisplayName(user.name);
      const nSup = normalizeStaffDisplayName(circle.supervisorName);
      if (nUser && nSup && nUser === nSup) return true;
    }
    return false;
  }
  if (circle.teacherId && circle.teacherId === user.id) return true;
  if (!circle.teacherId && circle.teacherName && user.name) {
    const nUser = normalizeStaffDisplayName(user.name);
    const nTeacher = normalizeStaffDisplayName(circle.teacherName);
    if (nUser && nTeacher && nUser === nTeacher) return true;
  }
  return false;
};

export const getStaffCirclesInTrack = (
  user: Pick<User, 'id' | 'name' | 'role' | 'circleIds' | 'assignedCircles'>,
  scopedCircles: Circle[]
): Circle[] => {
  const ids = getCombinedUserCircleIds(user);
  return scopedCircles.filter(c => userMatchesCircle(user, c, ids));
};

export const getTrackScopedStaff = (params: {
  users: User[];
  scopedCircles: Circle[];
  allCircles: Circle[];
  activeTrackId: string | null;
  includeFullAccessAdmins?: boolean;
}): User[] => {
  const { users, scopedCircles, allCircles, activeTrackId, includeFullAccessAdmins = false } = params;
  if (!activeTrackId) return users || [];

  const trackCirclesIncludingLegacy = (allCircles || []).filter(
    c => c && circleBelongsToTrack(c, activeTrackId)
  );

  return (users || []).filter(u => {
    if (!u) return false;
    if (hasFullAccess(u)) return includeFullAccessAdmins;

    const ids = getCombinedUserCircleIds(u);
    // 1. Active circles in the current track
    const assigned = scopedCircles.filter(c => userMatchesCircle(u, c, ids));
    if (assigned.length > 0) return true;

    // 2. Explicit trackIds array (multi-track safe)
    if (Array.isArray(u.trackIds) && u.trackIds.includes(activeTrackId)) {
      return true;
    }

    // 3. Explicit single trackId matching active track
    const explicitTrackId = u.trackId;
    if (explicitTrackId && explicitTrackId === activeTrackId) {
      return true;
    }

    // 4. Legacy records linked via any circle (including archived circles) belonging to this track
    return trackCirclesIncludingLegacy.some(c => userMatchesCircle(u, c, ids));
  });
};

