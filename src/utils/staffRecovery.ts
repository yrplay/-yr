import {
  Circle,
  InstitutionSettings,
  Track,
  User,
  isMishkatTrack,
  isSaqaaTrack
} from '../types';
import { userMatchesCircle } from '../services/trackScope';
import { getStaffContractRecord, isStaffContractSigned } from './staffContracts';

export interface StaffAssignedTrackInfo {
  trackId: string;
  trackName: string;
  circles: Circle[];
  hasSignedContract: boolean;
  hasAnyContract: boolean;
  sourceReasons: string[];
}

export interface SupervisorRecoveryCandidate {
  user: User;
  existingCircleIds: string[];
  mergedCircleIds: string[];
  recoveredCircleIds: string[];
  recoveredCircles: Circle[];
  circlesNeedingBacklink: Circle[];
  existingTrackIds: string[];
  mergedTrackIds: string[];
  recoveredTrackIds: string[];
  recoveredTrackNames: string[];
  reasons: string[];
  isCompletelyUnlinked: boolean;
  hasSignedContract: boolean;
  hasPrivateNotes: boolean;
  needsSync: boolean;
}

const getContractKeyForTrack = (track?: Track | null): 'mishkat' | 'saqaa' | null => {
  if (!track) return null;
  if (isSaqaaTrack(track)) return 'saqaa';
  if (isMishkatTrack(track)) return 'mishkat';
  return null;
};

export const getUserAllCircleIds = (user: Pick<User, 'circleIds' | 'assignedCircles'>): string[] => {
  const set = new Set<string>();
  (user.circleIds || []).filter(Boolean).forEach(id => set.add(String(id)));
  (user.assignedCircles || []).filter(Boolean).forEach(id => set.add(String(id)));
  return Array.from(set);
};

export const resolveAllAssignedTracksForUser = (
  user: User,
  allCircles: Circle[],
  tracks: Track[],
  settings?: InstitutionSettings | null
): StaffAssignedTrackInfo[] => {
  const trackMap = new Map<string, Track>();
  (tracks || []).forEach(t => {
    if (t?.id) trackMap.set(t.id, t);
  });

  const infoMap = new Map<string, StaffAssignedTrackInfo>();
  const ensureTrack = (trackId: string): StaffAssignedTrackInfo | null => {
    const t = trackMap.get(trackId);
    if (!t) return null;
    let entry = infoMap.get(trackId);
    if (!entry) {
      const ck = getContractKeyForTrack(t);
      const contract = ck ? getStaffContractRecord(user.id, ck, settings) : null;
      entry = {
        trackId,
        trackName: (t.name || trackId).replace(/[🪴🤎]/g, '').trim(),
        circles: [],
        hasSignedContract: isStaffContractSigned(contract),
        hasAnyContract: Boolean(contract),
        sourceReasons: []
      };
      infoMap.set(trackId, entry);
    }
    return entry;
  };

  const userCircleSet = new Set(getUserAllCircleIds(user));

  // 1. Check all circles (active + archived)
  (allCircles || []).forEach(c => {
    if (!c || !c.trackId) return;
    if (userMatchesCircle(user, c, userCircleSet)) {
      const entry = ensureTrack(c.trackId);
      if (entry && !entry.circles.some(existing => existing.id === c.id)) {
        entry.circles.push(c);
        if (!entry.sourceReasons.includes('حلقات مسندة')) {
          entry.sourceReasons.push('حلقات مسندة');
        }
      }
    }
  });

  // 2. Explicit trackIds array
  if (Array.isArray(user.trackIds)) {
    user.trackIds.filter(Boolean).forEach(tId => {
      const entry = ensureTrack(String(tId));
      if (entry && !entry.sourceReasons.includes('ربط مباشر بالمسار')) {
        entry.sourceReasons.push('ربط مباشر بالمسار');
      }
    });
  }

  // 3. Explicit single trackId
  if (user.trackId) {
    const entry = ensureTrack(String(user.trackId));
    if (entry && !entry.sourceReasons.includes('المسار الأساسي للحساب')) {
      entry.sourceReasons.push('المسار الأساسي للحساب');
    }
  }

  // 4. Existing contract records (safe signal — never overwrites contracts)
  (tracks || []).forEach(t => {
    if (!t?.id) return;
    const ck = getContractKeyForTrack(t);
    if (!ck) return;
    const contract = getStaffContractRecord(user.id, ck, settings);
    if (contract) {
      const entry = ensureTrack(t.id);
      if (entry && !entry.sourceReasons.includes('عقد محفوظ للمسار')) {
        entry.sourceReasons.push('عقد محفوظ للمسار');
      }
    }
  });

  return Array.from(infoMap.values());
};

export const scanSupervisorsForRecovery = (params: {
  users: User[];
  circles: Circle[];
  tracks: Track[];
  settings?: InstitutionSettings | null;
}): SupervisorRecoveryCandidate[] => {
  const { users, circles, tracks, settings } = params;
  const supervisors = (users || []).filter(u => u && u.role === 'supervisor');
  const trackById = new Map((tracks || []).map(t => [t.id, t]));
  const circleById = new Map((circles || []).map(c => [c.id, c]));

  const results: SupervisorRecoveryCandidate[] = [];

  for (const sup of supervisors) {
    const existingCircleIdSet = new Set(getUserAllCircleIds(sup));
    const existingTrackIdSet = new Set<string>();
    if (sup.trackId) existingTrackIdSet.add(String(sup.trackId));
    if (Array.isArray(sup.trackIds)) {
      sup.trackIds.filter(Boolean).forEach(tId => existingTrackIdSet.add(String(tId)));
    }

    const mergedCircleIdSet = new Set(existingCircleIdSet);
    const mergedTrackIdSet = new Set(existingTrackIdSet);
    const recoveredCircleIds: string[] = [];
    const recoveredCircles: Circle[] = [];
    const circlesNeedingBacklink: Circle[] = [];
    const reasons: string[] = [];

    // Check legacy array mismatch (circleIds vs assignedCircles)
    const rawCircleIdsCount = Array.isArray(sup.circleIds) ? sup.circleIds.filter(Boolean).length : 0;
    const rawAssignedCount = Array.isArray(sup.assignedCircles) ? sup.assignedCircles.filter(Boolean).length : 0;
    if (rawCircleIdsCount !== rawAssignedCount) {
      reasons.push('مزامنة قائمة الحلقات المفقودة بين الحقول القديمة والحديثة');
    }

    // 1. Scan all circles (active + archived) for supervisorId or normalized supervisorName matches
    for (const c of circles || []) {
      if (!c) continue;
      const matchesByLink = userMatchesCircle(sup, c, existingCircleIdSet);
      if (!matchesByLink) continue;

      if (!existingCircleIdSet.has(c.id)) {
        mergedCircleIdSet.add(c.id);
        recoveredCircleIds.push(c.id);
        recoveredCircles.push(c);
        if (c.supervisorId === sup.id) {
          reasons.push(`استعادة ربط حلقة «${(c.name || '').replace(/[🪴🤎]/g, '').trim()}» من مرجع الحلقة`);
        } else {
          reasons.push(`استعادة ربط حلقة «${(c.name || '').replace(/[🪴🤎]/g, '').trim()}» بمطابقة اسم المشرفة`);
        }
      }

      if (!c.supervisorId || c.supervisorId !== sup.id) {
        if (!c.supervisorId) {
          circlesNeedingBacklink.push(c);
        }
      }

      if (c.trackId && trackById.has(c.trackId) && !mergedTrackIdSet.has(c.trackId)) {
        mergedTrackIdSet.add(c.trackId);
      }
    }

    // 2. Also infer tracks from existing circleIds that still exist in circles[]
    existingCircleIdSet.forEach(cId => {
      const c = circleById.get(cId);
      if (c?.trackId && trackById.has(c.trackId) && !mergedTrackIdSet.has(c.trackId)) {
        mergedTrackIdSet.add(c.trackId);
      }
    });

    // 3. Check saved/signed contracts as non-destructive evidence of track affiliation
    let hasSignedContract = false;
    for (const t of tracks || []) {
      const ck = getContractKeyForTrack(t);
      if (!ck || !t?.id) continue;
      const contract = getStaffContractRecord(sup.id, ck, settings);
      if (contract) {
        if (isStaffContractSigned(contract)) hasSignedContract = true;
        if (!mergedTrackIdSet.has(t.id)) {
          mergedTrackIdSet.add(t.id);
          const cleanTName = (t.name || '').replace(/[🪴🤎]/g, '').trim();
          reasons.push(`استعادة مسار «${cleanTName}» استناداً إلى سجل العقد المحفوظ`);
        }
      }
    }

    const recoveredTrackIds = Array.from(mergedTrackIdSet).filter(id => !existingTrackIdSet.has(id));
    if (recoveredTrackIds.length > 0 && reasons.every(r => !r.includes('مسار'))) {
      const names = recoveredTrackIds
        .map(id => (trackById.get(id)?.name || id).replace(/[🪴🤎]/g, '').trim())
        .join('، ');
      reasons.push(`إعادة ربط المسار: ${names}`);
    }

    // Check if trackId is missing while trackIds has entries
    if (!sup.trackId && mergedTrackIdSet.size > 0) {
      reasons.push('استعادة المسار الأساسي المفقود في سجل المشرفة');
    }

    const uniqueReasons = Array.from(new Set(reasons));
    const isCompletelyUnlinked = mergedCircleIdSet.size === 0 && mergedTrackIdSet.size === 0;
    const needsSync =
      recoveredCircleIds.length > 0 ||
      recoveredTrackIds.length > 0 ||
      circlesNeedingBacklink.length > 0 ||
      rawCircleIdsCount !== rawAssignedCount ||
      (!sup.trackId && mergedTrackIdSet.size > 0);

    if (needsSync || isCompletelyUnlinked) {
      results.push({
        user: sup,
        existingCircleIds: Array.from(existingCircleIdSet),
        mergedCircleIds: Array.from(mergedCircleIdSet),
        recoveredCircleIds,
        recoveredCircles,
        circlesNeedingBacklink,
        existingTrackIds: Array.from(existingTrackIdSet),
        mergedTrackIds: Array.from(mergedTrackIdSet),
        recoveredTrackIds,
        recoveredTrackNames: recoveredTrackIds.map(id =>
          (trackById.get(id)?.name || id).replace(/[🪴🤎]/g, '').trim()
        ),
        reasons:
          uniqueReasons.length > 0
            ? uniqueReasons
            : ['مشرفة مسجلة بدون ربط بحلقة أو مسار حالياً — يمكن إعادة ربطها يدوياً'],
        isCompletelyUnlinked,
        hasSignedContract,
        hasPrivateNotes: Boolean(sup.leaderPrivateNotes && sup.leaderPrivateNotes.trim()),
        needsSync
      });
    }
  }

  return results;
};

export const buildSafeUnassignFromTrackPayload = (params: {
  user: User;
  activeTrackId: string;
  allCircles: Circle[];
  tracks: Track[];
}) => {
  const { user, activeTrackId, allCircles, tracks } = params;
  const currentIds = new Set(getUserAllCircleIds(user));

  // Include circles where she's linked via supervisorId/teacherId/name so we capture everything accurately
  const allTrackCircles = (allCircles || []).filter(c => c && c.trackId === activeTrackId);
  const removedCircles = allTrackCircles.filter(c => userMatchesCircle(user, c, currentIds));
  const removedCircleIdSet = new Set(allTrackCircles.map(c => c.id));

  // Keep every circle that does NOT belong to activeTrackId (including other tracks!)
  const preservedCircleIds = new Set<string>();
  currentIds.forEach(cId => {
    if (!removedCircleIdSet.has(cId)) {
      preservedCircleIds.add(cId);
    }
  });
  (allCircles || []).forEach(c => {
    if (!c || c.trackId === activeTrackId) return;
    if (userMatchesCircle(user, c, currentIds)) {
      preservedCircleIds.add(c.id);
    }
  });

  // Update trackIds and trackId cleanly without affecting any other track
  const nextTrackIdSet = new Set<string>();
  if (Array.isArray(user.trackIds)) {
    user.trackIds.filter(Boolean).forEach(tId => {
      if (String(tId) !== activeTrackId) nextTrackIdSet.add(String(tId));
    });
  }
  if (user.trackId && String(user.trackId) !== activeTrackId) {
    nextTrackIdSet.add(String(user.trackId));
  }
  (allCircles || []).forEach(c => {
    if (c?.trackId && c.trackId !== activeTrackId && preservedCircleIds.has(c.id)) {
      nextTrackIdSet.add(c.trackId);
    }
  });

  const nextTrackIds = Array.from(nextTrackIdSet);
  const nextTrackId = nextTrackIds[0] || '';
  const remainingTracks = (tracks || []).filter(t => nextTrackIdSet.has(t.id));

  return {
    nextCircleIds: Array.from(preservedCircleIds),
    nextTrackIds,
    nextTrackId,
    removedCircles,
    remainingTracks
  };
};
