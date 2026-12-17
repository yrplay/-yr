import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Users, Search, Filter, Plus, Edit, Archive, HeartHandshake,
  UserCheck, Shield, Phone, Mail, Award, ArrowUpDown, ChevronLeft,
  Calendar, CheckCircle2, AlertCircle, AlertTriangle, Trash2, RotateCcw, Send, Star, Copy, X, ClipboardCheck, MessageCircle
} from 'lucide-react';
import {
  hasFullAccess,
  StudentStatus,
  isStudentEffectivelyArchived,
  isSaqaaTrack,
  isMishkatTrack,
  hasStudentAbsenceWarningHistory,
  deduplicateStudentsByName
} from '../types';
import { formatHijriShort, getHijriParts, HijriJoinDateSelector } from '../utils/hijriDate';
import { cleanTelegramUsername, triggerStudentTelegramAlert } from '../utils/telegramAlert';
import {
  normalizeActiveTrackId,
  stripTrackThemeSuffix,
  getTrackScopedCircles,
  resolveStudentTrackId,
  studentBelongsToTrack
} from '../services/trackScope';
import { SaqaaWarningModal, SaqaaWarningModalTarget } from '../components/SaqaaWarningModal';
import { getSaqaaStudentAbsenceSummary } from '../utils/saqaaWarnings';

interface StudentsViewProps {
  onSelectStudent: (studentId: string) => void;
  onOpenQuickModal: (type: string) => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  onSelectStudent,
  onOpenQuickModal
}) => {
  const {
    students, circles, tracks, allStudentScores, attendanceRecords,
    createStudent, updateStudent, archiveStudent, restoreStudent, deleteStudent, assignPartner,
    currentUser, quickModalAction, clearQuickModal, settings,
    selectedTrackId, showToast, isPrivacyMode
  } = useApp();
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [selectedCircleId, setSelectedCircleId] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('active');
  const [sortBy, setSortBy] = useState<'name' | 'score' | 'code'>('score');

  // Modals state
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [studentToDelete, setStudentToDelete] = useState<any>(null);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [selectedStudentForPartner, setSelectedStudentForPartner] = useState<any>(null);
  const [targetPartnerId, setTargetPartnerId] = useState<string>('');
  const [studentToCopy, setStudentToCopy] = useState<any>(null);
  const [copyTargetTrackId, setCopyTargetTrackId] = useState<string>('');
  const [copyTargetCircleId, setCopyTargetCircleId] = useState<string>('');
  const [archiveModalStudent, setArchiveModalStudent] = useState<{ id: string; name: string } | null>(null);
  const [warningModalTarget, setWarningModalTarget] = useState<SaqaaWarningModalTarget | null>(null);

  const [partnerChoiceMode, setPartnerChoiceMode] = useState<'internal' | 'external'>('internal');
  const [externalPartnerName, setExternalPartnerName] = useState('');
  const [externalPartnerContact, setExternalPartnerContact] = useState('');
  const [multiTrackConfirm, setMultiTrackConfirm] = useState<{
    payload: any;
    editingId?: string;
    targetTrackStatus: StudentStatus;
    matches: any[];
    matchStatuses: Record<string, StudentStatus>;
  } | null>(null);

  // Form state
  const [studentForm, setStudentForm] = useState({
    name: '',
    code: '',
    phone: '',
    telegramUsername: '',
    email: '',
    residence: '',
    age: '',
    referralSource: '',
    trackId: '',
    circleId: '',
    status: 'active' as StudentStatus,
    notes: '',
    joinDate: '1448-01-01',
    dailyMemorizationTarget: 'half_page' as 'half_page' | 'full_page',
    planApprovalStatus: 'pending' as 'approved' | 'pending'
  });

  // Automatically open modal when quickModalAction is triggered
  React.useEffect(() => {
    if (quickModalAction?.type === 'student') {
      handleOpenStudentModal();
      clearQuickModal();
    }
  }, [quickModalAction]);

  const isStudentArchived = (st: any) => isStudentEffectivelyArchived(st, circles, tracks);

  const selectedTrackObj = React.useMemo(
    () => (selectedTrackId && selectedTrackId !== 'all' ? tracks.find(t => t.id === selectedTrackId) || null : null),
    [tracks, selectedTrackId]
  );
  const isMishkatMode = isMishkatTrack(selectedTrackObj);
  const mishkatArchivedBatchIds = React.useMemo(
    () => new Set((settings?.mishkatBatches || []).filter(b => b.status === 'archived').map(b => b.id)),
    [settings?.mishkatBatches]
  );
  const mishkatArchivedBatchStudentIds = React.useMemo(() => {
    const ids = new Set<string>();
    (settings?.mishkatBatches || [])
      .filter(b => b.status === 'archived')
      .forEach(b => (b.studentIds || []).forEach(id => ids.add(id)));
    return ids;
  }, [settings?.mishkatBatches]);

  const isHistoricalMishkatStudent = (st: any) => {
    if (!isMishkatMode) return false;
    if (st.batchId && mishkatArchivedBatchIds.has(st.batchId)) return true;
    const circle = circles.find(c => c.id === st.circleId);
    if (circle?.isArchived) return true;
    if (circle?.batchId && mishkatArchivedBatchIds.has(circle.batchId)) return true;
    if (st.archivedReason?.includes('أرشفة حلقة')) return true;
    if (mishkatArchivedBatchStudentIds.has(st.id) && isStudentArchived(st)) return true;
    if (isStudentArchived(st)) {
      const activeCycle = (settings?.mishkatCycleConfig?.cycleLabel || '').trim();
      if (circle?.archivedCycleLabel && activeCycle && circle.archivedCycleLabel !== activeCycle) {
        return true;
      }
      if (st.archivedAt) {
        const archivedMs = Date.parse(st.archivedAt);
        const restoredMs = st.restoredAt ? Date.parse(st.restoredAt) : 0;
        if (Number.isFinite(archivedMs) && archivedMs > restoredMs && Date.now() - archivedMs > 35 * 86400000) {
          return true;
        }
      }
    }
    return false;
  };

  const activeTrackId = normalizeActiveTrackId(selectedTrackId);

  React.useEffect(() => {
    if (selectedCircleId !== 'all' && activeTrackId) {
      const c = circles.find(item => item.id === selectedCircleId);
      if (c && c.trackId !== activeTrackId) {
        setSelectedCircleId('all');
      }
    }
  }, [activeTrackId, circles, selectedCircleId]);

  const scopedStudents = students.filter(st => {
    if (!studentBelongsToTrack(st, circles, activeTrackId)) return false;
    if (isHistoricalMishkatStudent(st)) return false;
    if (selectedCircleId !== 'all' && st.circleId !== selectedCircleId) return false;
    return true;
  });
  const baseTrackStudentsCount = activeTrackId
    ? students.filter(st => studentBelongsToTrack(st, circles, activeTrackId) && !isHistoricalMishkatStudent(st)).length
    : students.length;
  const activeScopedCount = deduplicateStudentsByName(
    scopedStudents.filter(st => !isStudentArchived(st))
  ).length;
  const archivedScopedCount = scopedStudents.filter(st => isStudentArchived(st)).length;

  // Filtered & sorted students
  const filteredBaseStudents = scopedStudents.filter(st => {
    const isArchivedSt = isStudentArchived(st);
    if (selectedStatus === 'active' && isArchivedSt) return false;
    if (selectedStatus === 'archived' && !isArchivedSt) return false;
    if (selectedStatus !== 'all' && selectedStatus !== 'active' && selectedStatus !== 'archived' && st.status !== selectedStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = st.name.toLowerCase().includes(q);
      const matchCode = st.code.toLowerCase().includes(q);
      const matchPhone = st.phone?.includes(q);
      if (!matchName && !matchCode && !matchPhone) return false;
    }
    return true;
  });

  const filteredStudents = (selectedStatus === 'active'
    ? deduplicateStudentsByName(filteredBaseStudents)
    : filteredBaseStudents
  ).sort((a, b) => {
    if (sortBy === 'score') {
      const scoreA = allStudentScores[a.id]?.finalPercentage || 0;
      const scoreB = allStudentScores[b.id]?.finalPercentage || 0;
      return scoreB - scoreA;
    }
    if (sortBy === 'name') return a.name.localeCompare(b.name, 'ar');
    return a.code.localeCompare(b.code);
  });

  const handleOpenStudentModal = (student?: any) => {
    if (student) {
      const currentTrackId = resolveStudentTrackId(student, circles) || activeTrackId || tracks[0]?.id || 't-1';
      setEditingStudent(student);
      setStudentForm({
        name: student.name,
        code: student.code,
        phone: student.phone || '',
        telegramUsername: cleanTelegramUsername(student.telegramUsername || ''),
        email: student.email || '',
        residence: student.residence || '',
        age: student.age !== undefined && student.age !== null ? String(student.age) : '',
        referralSource: student.referralSource || '',
        trackId: currentTrackId,
        circleId: student.circleId,
        status: student.status,
        notes: student.notes || '',
        joinDate: student.joinDate || '1448-01-01',
        dailyMemorizationTarget: student.dailyMemorizationTarget || 'half_page',
        planApprovalStatus: student.planApprovalStatus || 'pending'
      });
    } else {
      const defaultTrackId = activeTrackId || tracks[0]?.id || 't-1';
      const availableCirclesInTrack = getTrackScopedCircles({
        circles,
        tracks,
        activeTrackId: defaultTrackId,
        settings
      });
      const todayHijri = getHijriParts();
      const todayHijriIso = `${todayHijri.year}-${String(todayHijri.month).padStart(2, '0')}-${String(todayHijri.day).padStart(2, '0')}`;
      setEditingStudent(null);
      setStudentForm({
        name: '',
        code: `GH-${Math.floor(100 + Math.random() * 900)}`,
        phone: '05',
        telegramUsername: '',
        email: '',
        residence: '',
        age: '',
        referralSource: '',
        trackId: defaultTrackId,
        circleId: availableCirclesInTrack[0]?.id || '',
        status: 'active',
        notes: '',
        joinDate: todayHijriIso,
        dailyMemorizationTarget: 'half_page',
        planApprovalStatus: 'pending'
      });
    }
    setStudentModalOpen(true);
  };

  const normalizeNameMatch = (v?: string) => (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const normalizePhoneMatch = (v?: string) => {
    const digits = (v || '').replace(/\D/g, '');
    return digits.length >= 7 ? digits.slice(-9) : '';
  };
  const normalizeTgMatch = (v?: string) => cleanTelegramUsername(v || '').replace(/^@/, '').toLowerCase();

  const finalizeStudentSave = async (payload: any, editingId?: string) => {
    if (editingId) {
      await updateStudent(editingId, payload);
      if (selectedCircleId !== 'all' && payload.circleId && payload.circleId !== selectedCircleId) {
        setSelectedCircleId('all');
      }
    } else {
      await createStudent(payload);
    }
    setStudentModalOpen(false);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentForm.name.trim()) return;
    const circle = circles.find(c => c.id === studentForm.circleId);
    const trackId = studentForm.trackId || circle?.trackId || activeTrackId || tracks[0]?.id;
    const targetTrack = tracks.find(t => t.id === trackId);
    const isTargetSaqaa = isSaqaaTrack(targetTrack);

    const { dailyMemorizationTarget, planApprovalStatus, age, ...baseForm } = studentForm;
    const cleanedTelegram = cleanTelegramUsername(studentForm.telegramUsername);
    const payload = {
      ...baseForm,
      age: age.trim() ? Number(age) || age.trim() : undefined,
      residence: studentForm.residence.trim() || undefined,
      referralSource: studentForm.referralSource.trim() || undefined,
      telegramUsername: cleanedTelegram,
      trackId,
      ...(isTargetSaqaa ? { dailyMemorizationTarget, planApprovalStatus } : {})
    };

    const nameKey = normalizeNameMatch(payload.name);
    const phoneKey = normalizePhoneMatch(payload.phone);
    const tgKey = normalizeTgMatch(cleanedTelegram);

    const otherTrackMatches = students.filter(s => {
      if (editingStudent && s.id === editingStudent.id) return false;
      const stCircle = circles.find(c => c.id === s.circleId);
      const stTrackId = s.trackId || stCircle?.trackId;
      if (stTrackId === trackId) return false;
      const sameName = Boolean(nameKey && normalizeNameMatch(s.name) === nameKey);
      const samePhone = Boolean(phoneKey && normalizePhoneMatch(s.phone) === phoneKey);
      const sameTg = Boolean(tgKey && normalizeTgMatch(s.telegramUsername) === tgKey);
      return sameName || samePhone || sameTg;
    });

    if (otherTrackMatches.length > 0) {
      const initialMatchStatuses: Record<string, StudentStatus> = {};
      otherTrackMatches.forEach(m => {
        initialMatchStatuses[m.id] = m.status;
      });
      setMultiTrackConfirm({
        payload,
        editingId: editingStudent?.id,
        targetTrackStatus: payload.status,
        matches: otherTrackMatches,
        matchStatuses: initialMatchStatuses
      });
      return;
    }

    await finalizeStudentSave(payload, editingStudent?.id);
  };

  const handleConfirmMultiTrackSave = async () => {
    if (!multiTrackConfirm) return;
    const { payload, editingId, targetTrackStatus, matches, matchStatuses } = multiTrackConfirm;
    for (const m of matches) {
      const nextStatus = matchStatuses[m.id] || m.status;
      if (nextStatus !== m.status) {
        await updateStudent(m.id, {
          status: nextStatus,
          archived: nextStatus === 'archived',
          archivedReason: nextStatus === 'archived' ? 'تعديل حالة القيد من نافذة تعدد المسارات' : undefined
        });
      }
    }
    const finalPayload = {
      ...payload,
      status: targetTrackStatus,
      archived: targetTrackStatus === 'archived'
    };
    setMultiTrackConfirm(null);
    await finalizeStudentSave(finalPayload, editingId);
  };

  const handleOpenPartnerModal = (student: any) => {
    setSelectedStudentForPartner(student);
    setTargetPartnerId(student.partnerStudentId || '');
    const stCircle = circles.find(c => c.id === student.circleId);
    const stTrack = tracks.find(t => t.id === (student.trackId || stCircle?.trackId));
    const isSaqaaPartner = isSaqaaTrack(stTrack);
    const partnerMode = stTrack?.partnerMode || 'flexible';
    if (isSaqaaPartner && partnerMode === 'flexible' && student.externalPartnerName && !student.partnerStudentId) {
      setPartnerChoiceMode('external');
      setExternalPartnerName(student.externalPartnerName || '');
      setExternalPartnerContact(student.externalPartnerContact || '');
    } else {
      setPartnerChoiceMode('internal');
      setExternalPartnerName(student.externalPartnerName || '');
      setExternalPartnerContact(student.externalPartnerContact || '');
    }
    setPartnerModalOpen(true);
  };

  const handleSavePartner = async () => {
    if (!selectedStudentForPartner) return;
    const stCircle = circles.find(c => c.id === selectedStudentForPartner.circleId);
    const stTrack = tracks.find(t => t.id === (selectedStudentForPartner.trackId || stCircle?.trackId));
    const isSaqaaPartner = isSaqaaTrack(stTrack);
    const partnerMode = stTrack?.partnerMode || 'flexible';

    if (isSaqaaPartner && partnerMode === 'flexible' && partnerChoiceMode === 'external') {
      if (!externalPartnerName.trim()) return;
      await assignPartner(selectedStudentForPartner.id, null, {
        name: externalPartnerName.trim(),
        contact: externalPartnerContact.trim() || undefined
      });
      setPartnerModalOpen(false);
      return;
    }

    if (!targetPartnerId) return;
    await assignPartner(selectedStudentForPartner.id, targetPartnerId);
    setPartnerModalOpen(false);
  };

  const handleOpenCopyModal = (student: any) => {
    const activeTracks = selectedTrackObj ? [selectedTrackObj] : tracks.filter(t => !t.isArchived);
    const sourceTrackId = resolveStudentTrackId(student, circles) || '';
    const isStArchived = isStudentArchived(student);
    const otherTracks = activeTracks.filter(t => t.id !== sourceTrackId);
    const defaultTrack = isStArchived
      ? (activeTracks.find(t => t.id === sourceTrackId) || activeTracks[0])
      : (otherTracks[0] || activeTracks[0]);
    const defaultTrackId = defaultTrack?.id || '';
    const trackCircles = getTrackScopedCircles({
      circles,
      tracks,
      activeTrackId: defaultTrackId || null,
      settings
    });
    const defaultCircleId = trackCircles[0]?.id || '';

    setStudentToCopy(student);
    setCopyTargetTrackId(defaultTrackId);
    setCopyTargetCircleId(defaultCircleId);
  };

  const handleConfirmCopyStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentToCopy || !copyTargetTrackId || !copyTargetCircleId) {
      showToast('يرجى اختيار المسار والحلقة أولاً', 'error');
      return;
    }
    const targetTrack = tracks.find(t => t.id === copyTargetTrackId);
    const targetCircle = circles.find(c => c.id === copyTargetCircleId);

    await createStudent({
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: `GH-${Math.floor(100 + Math.random() * 900)}`,
      name: studentToCopy.name,
      phone: studentToCopy.phone || '',
      telegramUsername: cleanTelegramUsername(studentToCopy.telegramUsername || ''),
      email: studentToCopy.email || '',
      notes: studentToCopy.notes || '',
      joinDate: studentToCopy.joinDate || '1448-01-01',
      trackId: copyTargetTrackId,
      circleId: copyTargetCircleId,
      status: 'active',
      archived: false,
      partnerStudentId: undefined,
      partnerStudentName: undefined
    });

    const cleanTrackName = (targetTrack?.name || 'المسار المختار').replace(/[🪴🤎]/g, '').trim();
    setStudentToCopy(null);
    showToast(
      `تم نسخ الطالبة «${studentToCopy.name}» إلى ${cleanTrackName} (${targetCircle?.name || 'الحلقة'}) بتصفير الدرجات والحضور وحفظها سحابياً`,
      'success'
    );
  };

  return (
    <div className="space-y-6">

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-5 h-5 text-theme-primary" />
            <h2 className="text-xl font-bold text-stone-900 font-quran">شؤون وسجلات الطالبات</h2>
          </div>
          <p className="text-xs text-stone-500">
            ملفات الطالبات، ربط الرفيقات للمراجعة الثنائية، متابعة الحفظ والنسب المئوية التراكمية
          </p>
        </div>

        {/* All 4 Action Icons Grouped on a Single Horizontal Row */}
        <div className="flex items-center gap-2 flex-nowrap self-start sm:self-auto shrink-0">
          {/* 1. Expandable Search Icon Button */}
          <div className="flex items-center gap-1.5 flex-nowrap">
            <button
              type="button"
              onClick={() => setIsSearchExpanded(prev => !prev)}
              title="بحث بالاسم أو الكود أو الجوال"
              aria-label="بحث بالاسم أو الكود أو الجوال"
              className={`w-10 h-10 rounded-xl border transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 shrink-0 ${
                isSearchExpanded || searchQuery
                  ? 'bg-theme-primary hover:bg-theme-primary-hover text-white border-theme-primary'
                  : 'bg-white hover:bg-stone-50 text-theme-primary border-stone-200'
              }`}
            >
              <Search className="w-4 h-4 shrink-0" />
            </button>

            {(isSearchExpanded || searchQuery) && (
              <div className="relative w-44 sm:w-56 animate-in fade-in duration-150">
                <input
                  type="text"
                  autoFocus
                  placeholder="ابحثي بالاسم أو الكود أو الجوال..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full h-10 bg-white border border-stone-200 rounded-xl pr-3 pl-8 text-xs text-stone-800 outline-hidden focus:ring-2 focus:ring-theme-primary focus:border-theme-primary"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setIsSearchExpanded(false);
                    }}
                    title="مسح البحث"
                    aria-label="مسح البحث"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-theme-primary cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2 & 3. Active & Archived Students Icon Toggle Buttons */}
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white border border-stone-200 shrink-0 shadow-2xs">
            <button
              type="button"
              onClick={() => setSelectedStatus('active')}
              title="الطالبات النشطات"
              aria-label="الطالبات النشطات"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 ${
                selectedStatus === 'active'
                  ? 'bg-theme-primary text-white shadow-2xs'
                  : 'bg-white text-stone-600 hover:bg-stone-50 hover:text-theme-primary'
              }`}
            >
              <Users className={`w-4 h-4 shrink-0 ${selectedStatus === 'active' ? 'text-white' : 'text-theme-primary'}`} />
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                selectedStatus === 'active'
                  ? 'bg-white/20 text-white'
                  : 'bg-stone-100 text-stone-600'
              }`}>
                <span className={privacyBlur}>{activeScopedCount}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('archived')}
              title="قسم الطالبات المؤرشفات"
              aria-label="قسم الطالبات المؤرشفات"
              className={`h-9 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 ${
                selectedStatus === 'archived'
                  ? 'bg-theme-primary text-white shadow-2xs'
                  : 'bg-white text-stone-600 hover:bg-stone-50 hover:text-theme-primary'
              }`}
            >
              <Archive className={`w-4 h-4 shrink-0 ${selectedStatus === 'archived' ? 'text-white' : 'text-theme-primary'}`} />
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                selectedStatus === 'archived'
                  ? 'bg-white/20 text-white'
                  : 'bg-stone-100 text-stone-600'
              }`}>
                <span className={privacyBlur}>{archivedScopedCount}</span>
              </span>
            </button>
          </div>

          {/* 4. Add New Student ("+") Icon Button */}
          <button
            type="button"
            onClick={() => handleOpenStudentModal()}
            title="تسجيل طالبة جديدة"
            aria-label="تسجيل طالبة جديدة"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl font-bold shadow-xs transition flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
          >
            <Plus className="w-5 h-5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-3">
        {selectedStatus === 'archived' && (
          <div className="pb-2 border-b border-stone-100">
            <span className="text-[11px] font-bold text-theme-primary bg-stone-50 px-3 py-1 rounded-full border border-stone-200 inline-flex items-center gap-1.5">
              <Archive className="w-3.5 h-3.5 text-theme-primary" />
              <span>
                {isMishkatMode
                  ? 'يعرض هذا القسم طالبات الدورة الحالية المؤرشفات أو المنسحبات هذا الشهر فقط — جميع الدفعات المغلقة السابقة محفوظة في قسم «الدفعات».'
                  : 'جميع سجلات التسميع والدرجات وملف الإنجاز محفوظة 100% ويمكن استعادة الطالبة بضغطة واحدة'}
              </span>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Circle filter */}
          <div>
            <select
              value={selectedCircleId}
              onChange={e => setSelectedCircleId(e.target.value)}
              className={`w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-theme-primary ${privacyBlur}`}
            >
              <option value="all">
                {activeTrackId
                  ? `حلقات المسار (${circles.filter(c => {
                      const cTrack = tracks.find(t => t.id === c.trackId);
                      const isMishkatC = isMishkatTrack(cTrack);
                      const isOpen = (selectedStatus === 'archived' && !isMishkatC)
                        ? true
                        : (!c.isArchived && !(isMishkatC && c.batchId && mishkatArchivedBatchIds.has(c.batchId)));
                      return isOpen && c.trackId === activeTrackId;
                    }).length})`
                  : `جميع الحلقات (${circles.filter(c => (selectedStatus === 'archived' ? true : !c.isArchived)).length})`
                }
              </option>
              {circles
                .filter(c => {
                  const cTrack = tracks.find(t => t.id === c.trackId);
                  const isMishkatC = isMishkatTrack(cTrack);
                  const isOpen = ((selectedStatus === 'archived' || selectedStatus === 'all') && !isMishkatC)
                    ? true
                    : (!c.isArchived && !(isMishkatC && c.batchId && mishkatArchivedBatchIds.has(c.batchId)));
                  return isOpen && (!activeTrackId || c.trackId === activeTrackId);
                })
                .map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.isArchived ? ' (مؤرشفة)' : ''}</option>
                ))}
            </select>
          </div>

          {/* Status filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={e => setSelectedStatus(e.target.value)}
              className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-theme-primary"
            >
              <option value="all">جميع الحالات</option>
              <option value="active">نشطة (منتظمة)</option>
              <option value="suspended">موقوفة مؤقتاً</option>
              <option value="withdrawn">منسحبة</option>
              <option value="archived">مؤرشفة</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-theme-primary"
            >
              <option value="score">ترتيب بحسب النسبة والدرجات (الأعلى أولاً)</option>
              <option value="name">ترتيب أبجدي بالاسم</option>
              <option value="code">ترتيب بحسب كود الطالبة</option>
            </select>
          </div>
        </div>

        {/* Counter Summary */}
        <div className="flex items-center justify-between text-xs text-stone-500 pt-1 border-t border-stone-100">
          <span>يتم عرض <span className={privacyBlur}>{filteredStudents.length}</span> من أصل <span className={privacyBlur}>{baseTrackStudentsCount}</span> طالبة</span>
          <span className="font-semibold text-theme-primary inline-flex items-center gap-1">
            <HeartHandshake className="w-3.5 h-3.5 text-theme-primary" />
            <span><span className={privacyBlur}>{filteredStudents.filter(s => s.partnerStudentId).length}</span> طالبة لديها رفيقة معينة</span>
          </span>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-[#FAF6F2] text-stone-600 font-bold border-b border-stone-200">
                <th className="p-3.5">الكود</th>
                <th className="p-3.5">اسم الطالبة</th>
                <th className="p-3.5">الحلقة والمعلمة</th>
                <th className="p-3.5">الرفيقة (المراجعة الثنائية)</th>
                <th className="p-3.5">إنجاز الحفظ</th>
                <th className="p-3.5">الحضور</th>
                <th className="p-3.5">النسبة المئوية</th>
                <th className="p-3.5">التقدير والترتيب</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredStudents.map((student) => {
                const score = allStudentScores[student.id];
                const circle = circles.find(c => c.id === student.circleId);
                const studentTrack = tracks.find(t => t.id === (student.trackId || circle?.trackId));
                const isSaqaaStudent = isSaqaaTrack(studentTrack);
                const isArchivedRow = isStudentArchived(student);
                const isSardDhatiArchived = isSaqaaStudent && isArchivedRow && (student.archivedReason || '').includes('سرد ذاتي');
                const saqaaWarning = isSaqaaStudent
                  ? getSaqaaStudentAbsenceSummary(student.id, attendanceRecords, settings?.saqaaWeeklySessions)
                  : null;
                const displayNewPagesDone = isSaqaaStudent
                  ? (score?.newMemorizationPagesDone ?? 0) > 0
                    ? (score?.newMemorizationPagesDone ?? 0)
                    : Number(((saqaaWarning?.dailyCompletedCount ?? 0) * (student.dailyMemorizationTarget === 'full_page' ? 1 : 0.5)).toFixed(2))
                  : (score?.newMemorizationPagesDone ?? 0);
                const hasLegacyRestoredAbsences = attendanceRecords.some(
                  a => a.studentId === student.id && (a.reason || '').includes('تمت الاستعادة للحلقة')
                );
                const hasAbsenceWarningHistory = hasStudentAbsenceWarningHistory(
                  student,
                  score?.absentUnexcusedCount ?? 0,
                  isSaqaaStudent,
                  score?.absentUnexcusedCount ?? 0,
                  hasLegacyRestoredAbsences
                );

                return (
                  <tr key={student.id} className="hover:bg-[#FCF9FA] transition group">
                    <td className="p-3.5 font-mono text-[11px] font-bold text-stone-500">
                      <span className={`privacy-phone ${privacyBlur}`}>{student.code}</span>
                    </td>

                    <td className="p-3.5">
                      <div className="font-bold text-stone-900 text-sm group-hover:text-[#8E5364] transition flex flex-wrap items-center gap-1.5">
                        <span className={`privacy-student-name ${privacyBlur}`}>{student.name}</span>
                        {((!isSaqaaStudent && (score?.absentUnexcusedCount ?? 0) >= 3) || isArchivedRow) && (
                          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${
                            isSardDhatiArchived
                              ? 'bg-[#FAF6F2] text-theme-primary border-[#E2D5CC]'
                              : 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]'
                          }`}>
                            {isSardDhatiArchived ? (
                              <ClipboardCheck className="w-3 h-3 text-theme-primary" />
                            ) : (
                              <AlertTriangle className="w-3 h-3 text-[#9A5643]" />
                            )}
                            <span>
                              {isSardDhatiArchived
                                ? 'سرد ذاتي'
                                : circle?.isArchived
                                ? 'حلقة مؤرشفة'
                                : 'مؤرشفة / منقطعة'}
                            </span>
                          </span>
                        )}
                        {isSaqaaStudent && !isArchivedRow && saqaaWarning?.isFlagged && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${
                              saqaaWarning.complianceLevel === 'warning'
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : 'bg-rose-50 text-rose-700 border-rose-300'
                            }`}
                            title={saqaaWarning.warningReasonText}
                          >
                            <span>{saqaaWarning.complianceBadge}</span>
                          </span>
                        )}
                        {!isArchivedRow && hasAbsenceWarningHistory && (
                          <span
                            className="px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1"
                            title={student.absenceWarningReason || 'سبق أرشفتها لتجاوز الغياب'}
                          >
                            <AlertTriangle className="w-3 h-3 text-[#9A5643] shrink-0" />
                            <span>تنبيه: سبق أرشفتها لتجاوز الغياب</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-stone-400 flex flex-wrap items-center gap-1.5">
                        <span className={`privacy-phone ${privacyBlur}`}>{student.phone}</span>
                        {student.telegramUsername && (
                          <span className={`font-mono text-[10px] text-[#7B3F30] bg-[#F6EFEA] px-1.5 py-0.2 rounded-md border border-[#E5C3B3] ${privacyBlur}`}>
                            @{cleanTelegramUsername(student.telegramUsername)}
                          </span>
                        )}
                        {student.joinDate ? <span>• انضمت: {formatHijriShort(student.joinDate)}</span> : null}
                      </div>
                      {isSaqaaStudent && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] text-[10px] font-bold">
                            {student.dailyMemorizationTarget === 'full_page' ? 'صفحة كاملة يومياً' : 'نصف صفحة يومياً'}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                            student.planApprovalStatus === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}>
                            {student.planApprovalStatus === 'approved' ? 'الخطة معتمدة' : 'بانتظار خطة الطالبة'}
                          </span>
                        </div>
                      )}
                      {isArchivedRow && (student.archivedReason || circle?.isArchived) && (
                        <div className="text-[10px] text-[#A14A2A] font-semibold mt-0.5">
                          سبب الأرشفة: {student.archivedReason || 'أرشفة الحلقة التابعة لها'}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5">
                      <div className={`font-semibold text-stone-800 ${privacyBlur}`}>
                        {circle?.name || 'غير محدد'}
                        {circle?.isArchived ? <span className="text-[10px] text-[#9A5643] mr-1">(مؤرشفة)</span> : null}
                      </div>
                      <div className={`text-[11px] text-stone-400 ${privacyBlur}`}>أ. {circle?.teacherName}</div>
                    </td>

                    <td className="p-3.5">
                      {student.partnerStudentName || student.externalPartnerName ? (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 bg-[#F5ECE8] text-[#7A4B37] px-2.5 py-1 rounded-full text-[11px] font-medium">
                            <HeartHandshake className="w-3 h-3 text-[#9A5643]" />
                            <span className={`privacy-student-name ${privacyBlur}`}>{student.partnerStudentName || student.externalPartnerName}</span>
                            {!student.partnerStudentName && student.externalPartnerName && (
                              <span className="text-[9px] text-[#9A5643] font-bold">(خارج الدورة)</span>
                            )}
                          </span>
                          <button
                            onClick={() => handleOpenPartnerModal(student)}
                            className="text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
                            title="تغيير الرفيقة"
                          >
                            <Edit className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleOpenPartnerModal(student)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 hover:bg-[#F5ECE8] text-stone-600 hover:text-[#7A4B37] text-[11px] font-medium transition cursor-pointer"
                        >
                          <HeartHandshake className="w-3.5 h-3.5 text-[#9A5643]" />
                          <span>تعيين رفيقة</span>
                        </button>
                      )}
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-stone-800">
                        <span className={`privacy-score-digit ${privacyBlur}`}>{displayNewPagesDone} / {score?.newMemorizationPagesTarget}</span> ص
                      </div>
                      <div className="text-[10px] text-stone-400">
                        مراجعة: <span className={`privacy-score-digit ${privacyBlur}`}>{score?.revisionPagesDone}</span> ص
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-bold text-[#2D5A43]">
                        <span className={`privacy-score-digit ${privacyBlur}`}>{score?.attendanceRate}%</span>
                      </div>
                      <div className="text-[10px] text-stone-400 inline-flex items-center gap-1">
                        <span className={`privacy-score-digit ${privacyBlur}`}>{score?.earlyPrepCount}</span>
                        <span>مبكر</span>
                        <Star className="w-3 h-3 text-[#9A5643]" />
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-extrabold text-stone-900 text-sm">
                        <span className={`privacy-score-digit ${privacyBlur}`}>{score?.finalPercentage}%</span>
                      </div>
                      <div className="text-[10px] text-stone-400">
                        <span className={`privacy-score-digit ${privacyBlur}`}>{score?.totalEarnedPoints} / {score?.totalPossiblePoints}</span> نقطة
                      </div>
                    </td>

                    <td className="p-3.5">
                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold text-white inline-block shadow-2xs transition-colors"
                        style={{ backgroundColor: settings.primaryColor || score?.gradeColor || '#8E5364' }}
                      >
                        {score?.gradeLabel}
                      </span>
                      <div className="text-[10px] text-stone-400 mt-0.5">
                        الترتيب: <span className={privacyBlur}>#{score?.rankInCircle}</span> في الحلقة
                      </div>
                    </td>

                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                        !isArchivedRow && student.status === 'active'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : !isArchivedRow && student.status === 'suspended'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : isSardDhatiArchived
                          ? 'bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC]'
                          : 'bg-[#F6EFEA] text-[#7B3F30] border border-[#DFCEBF]'
                      }`}>
                        {!isArchivedRow && student.status === 'active'
                          ? 'نشطة'
                          : !isArchivedRow && student.status === 'suspended'
                          ? 'موقوفة'
                          : isSardDhatiArchived
                          ? 'سرد ذاتي'
                          : 'مؤرشفة'}
                      </span>
                    </td>

                    <td className="p-3.5 text-center">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <div className="flex items-center justify-center gap-1.5 flex-nowrap">
                          {isSaqaaStudent && !isArchivedRow && saqaaWarning?.isFlagged && saqaaWarning.complianceLevel !== 'ok' && (
                            <button
                              type="button"
                              onClick={() =>
                                setWarningModalTarget({
                                  studentId: student.id,
                                  studentName: student.name,
                                  circleName: circle?.name,
                                  phone: student.phone,
                                  badgeText: saqaaWarning.complianceBadge,
                                  severity: saqaaWarning.complianceLevel as Exclude<typeof saqaaWarning.complianceLevel, 'ok'>,
                                  reasonText: saqaaWarning.warningReasonText
                                })
                              }
                              className={`px-2.5 h-8 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition shadow-2xs cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
                                saqaaWarning.complianceLevel === 'warning'
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'
                              }`}
                              title="فتح رسالة تنبيه الطالبة قبل الاستبعاد"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>رسالة تنبيه</span>
                            </button>
                          )}
                          {((!isSaqaaStudent && (score?.absentUnexcusedCount ?? 0) >= 3) || isArchivedRow) && (
                            <button
                              type="button"
                              onClick={() =>
                                triggerStudentTelegramAlert({
                                  studentName: student.name,
                                  circleName: circle?.name || 'الحلقة القرآنية',
                                  absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                  telegramUsername: student.telegramUsername,
                                  showToast
                                })
                              }
                              className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              title="نسخ رسالة التنبيه وفتح محادثة تيليجرام الطالبة مباشرة"
                              aria-label="نسخ رسالة التنبيه وفتح محادثة تيليجرام الطالبة مباشرة"
                            >
                              <Send className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          )}
                          {isArchivedRow ? (
                            <button
                              type="button"
                              onClick={() => restoreStudent(student.id)}
                              className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              title="استعادة الطالبة"
                              aria-label="استعادة الطالبة"
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (isSaqaaStudent) {
                                  setArchiveModalStudent({ id: student.id, name: student.name });
                                } else {
                                  archiveStudent(student.id, 'نقل إلى قسم المؤرشفات (تجاوز حد الغياب)');
                                }
                              }}
                              className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                              title="نقل إلى قسم المؤرشفات"
                              aria-label="نقل إلى قسم المؤرشفات"
                            >
                              <Archive className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectStudent(student.id)}
                            className="px-2.5 h-8 bg-theme-primary hover:bg-theme-primary-hover text-white rounded-lg text-[11px] font-bold transition shadow-2xs cursor-pointer active:scale-95 whitespace-nowrap inline-flex items-center justify-center shrink-0"
                            title="عرض ملف الإنجاز والشهادة"
                            aria-label="عرض ملف الإنجاز والشهادة"
                          >
                            ملف الإنجاز
                          </button>
                        </div>

                        <div className="flex items-center justify-center gap-1.5 flex-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenStudentModal(student)}
                            className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            title="تعديل"
                            aria-label="تعديل"
                          >
                            <Edit className="w-3.5 h-3.5 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenCopyModal(student)}
                            className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            title="نسخ لحلقة جديدة"
                            aria-label="نسخ لحلقة جديدة"
                          >
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudentToDelete(student)}
                            className="w-8 h-8 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-lg inline-flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                            title="حذف"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {studentModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-stone-900 text-base font-quran mb-3">
              {editingStudent ? 'تعديل بيانات الطالبة' : 'تسجيل طالبة جديدة في المقرأة'}
            </h3>
            {editingStudent && Boolean(editingStudent.absenceWarningHistory) && (
              <div className="mb-3 p-2.5 rounded-xl bg-[#FDF6F2] border border-[#E5C3B3] text-[11px] font-bold text-[#9A5643] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  تنبيه: سبق أرشفتها لتجاوز الغياب
                  {editingStudent.absenceWarningReason ? ` (${editingStudent.absenceWarningReason})` : ''}
                </span>
              </div>
            )}
            <form onSubmit={handleSaveStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">اسم الطالبة الرباعي *</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: منيرة بنت عبد الله الشمري"
                  value={studentForm.name}
                  onChange={e => setStudentForm({ ...studentForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>

              {/* Track and Halaqah Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">المسار القرآني *</label>
                  <select
                    value={studentForm.trackId}
                    onChange={e => {
                      const newTrackId = e.target.value;
                      const circlesInTrack = circles.filter(c => c.trackId === newTrackId && !c.isArchived);
                      setStudentForm({
                        ...studentForm,
                        trackId: newTrackId,
                        circleId: circlesInTrack[0]?.id || studentForm.circleId
                      });
                    }}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {(selectedTrackObj ? [selectedTrackObj] : tracks.filter(t => !t.isArchived)).map(t => (
                      <option key={t.id} value={t.id}>{stripTrackThemeSuffix(t.name, t)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">الحلقة المخصصة *</label>
                  <select
                    value={studentForm.circleId}
                    onChange={e => {
                      const selectedC = circles.find(c => c.id === e.target.value);
                      setStudentForm({
                        ...studentForm,
                        circleId: e.target.value,
                        trackId: selectedC?.trackId || studentForm.trackId
                      });
                    }}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {getTrackScopedCircles({
                      circles,
                      tracks,
                      activeTrackId: studentForm.trackId || activeTrackId,
                      settings
                    }).map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.teacherName})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">كود الطالبة</label>
                  <input
                    type="text"
                    required
                    value={studentForm.code}
                    onChange={e => setStudentForm({ ...studentForm, code: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">رقم الجوال للتواصل</label>
                  <input
                    type="tel"
                    placeholder="05xxxxxxxx"
                    value={studentForm.phone}
                    onChange={e => setStudentForm({ ...studentForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">معرّف تيليجرام الطالبة (@username)</label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="@username أو رابط t.me"
                    value={studentForm.telegramUsername}
                    onChange={e => setStudentForm({ ...studentForm, telegramUsername: cleanTelegramUsername(e.target.value) })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs font-mono text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">مقر السكن (المدينة / البلد)</label>
                  <input
                    type="text"
                    placeholder="مثال: الرياض / السعودية"
                    value={studentForm.residence}
                    onChange={e => setStudentForm({ ...studentForm, residence: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">العمر</label>
                  <input
                    type="text"
                    placeholder="مثال: ٢٤"
                    value={studentForm.age}
                    onChange={e => setStudentForm({ ...studentForm, age: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">من أين عرفت حلقتنا؟</label>
                  <input
                    type="text"
                    placeholder="مثال: تيليجرام / صديقة / تويتر"
                    value={studentForm.referralSource}
                    onChange={e => setStudentForm({ ...studentForm, referralSource: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">حالة القيد</label>
                  <select
                    value={studentForm.status}
                    onChange={e => setStudentForm({ ...studentForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white"
                  >
                    <option value="active">نشطة (منتظمة)</option>
                    <option value="suspended">موقوفة مؤقتاً</option>
                    <option value="withdrawn">منسحبة</option>
                    <option value="archived">مؤرشفة</option>
                  </select>
                </div>
                <div>
                  <HijriJoinDateSelector
                    label="تاريخ الانضمام (تقويم أم القرى)"
                    value={studentForm.joinDate}
                    onChange={date => setStudentForm({ ...studentForm, joinDate: date })}
                  />
                </div>
              </div>

              {/* Conditional Saqaa Al-Ghaym Plan Selectors */}
              {isSaqaaTrack(tracks.find(t => t.id === studentForm.trackId)) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[#FAF6F2] border border-[#E2D5CC]">
                  <div>
                    <label className="block text-xs font-bold text-theme-primary mb-1">مقدار الحفظ اليومي</label>
                    <select
                      value={studentForm.dailyMemorizationTarget}
                      onChange={e =>
                        setStudentForm({
                          ...studentForm,
                          dailyMemorizationTarget: e.target.value as 'half_page' | 'full_page'
                        })
                      }
                      className="w-full px-3 py-2 border border-[#E2D5CC] rounded-xl text-xs bg-white font-bold text-stone-800"
                    >
                      <option value="half_page">نصف صفحة يومياً</option>
                      <option value="full_page">صفحة كاملة يومياً</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-theme-primary mb-1">حالة اعتماد الخطة</label>
                    <select
                      value={studentForm.planApprovalStatus}
                      onChange={e =>
                        setStudentForm({
                          ...studentForm,
                          planApprovalStatus: e.target.value as 'approved' | 'pending'
                        })
                      }
                      className="w-full px-3 py-2 border border-[#E2D5CC] rounded-xl text-xs bg-white font-bold text-stone-800"
                    >
                      <option value="approved">الخطة معتمدة</option>
                      <option value="pending">بانتظار خطة الطالبة</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">ملاحظات المعلمة والمشرفة</label>
                <textarea
                  rows={2}
                  placeholder="مستوى المحفوظ، الالتزام، التوجيهات الخاصة..."
                  value={studentForm.notes}
                  onChange={e => setStudentForm({ ...studentForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-stone-100 mt-2">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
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

      {/* Delete Confirmation Alert Modal */}
      {studentToDelete && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 text-right space-y-4" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                تأكيد حذف الطالبة
              </h3>
              <p className="text-sm font-bold text-rose-700">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 font-semibold mt-1">
                «{studentToDelete.name}» ({studentToDelete.code})
              </p>
            </div>

            <p className="text-xs text-stone-500 leading-relaxed bg-[#FCFAF8] p-3 rounded-2xl border border-stone-200 text-center">
              سيتم حذف الطالبة وكافة بياناتها نهائياً ومزامنة ذلك عبر السحابة فوراً.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setStudentToDelete(null)}
                className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={async () => {
                  const sid = studentToDelete.id;
                  setStudentToDelete(null);
                  await deleteStudent(sid);
                }}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Partner Assignment Modal */}
      {partnerModalOpen && selectedStudentForPartner && (() => {
        const stCircle = circles.find(c => c.id === selectedStudentForPartner.circleId);
        const stTrack = tracks.find(t => t.id === (selectedStudentForPartner.trackId || stCircle?.trackId));
        const isSaqaaPartnerTrack = isSaqaaTrack(stTrack);
        const trackPartnerMode = stTrack?.partnerMode || 'flexible';
        const isFlexibleSaqaa = isSaqaaPartnerTrack && trackPartnerMode === 'flexible';
        const isMandatorySaqaa = isSaqaaPartnerTrack && trackPartnerMode === 'mandatory';
        const allowedCircles = getTrackScopedCircles({
          circles,
          tracks,
          activeTrackId: activeTrackId || (isMandatorySaqaa && stTrack ? stTrack.id : null),
          settings
        });

        return (
          <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-2xl">🤝</span>
                <div>
                  <h3 className="font-bold text-stone-900 text-base font-quran">
                    تعيين الرفيقة القرآنية
                  </h3>
                  <p className="text-xs text-stone-500">
                    للطالبة: <strong>{selectedStudentForPartner.name}</strong>
                  </p>
                </div>
              </div>

              <p className="text-xs text-stone-600 mb-4 leading-relaxed bg-[#FAF6F2] p-3 rounded-2xl border border-[#EFE8E2]">
                {isMandatorySaqaa
                  ? 'نمط الرفيقة لهذا المسار إلزامي (من داخل الدورة فقط): يتم اختيار الرفيقة من طالبات المسار نفسه.'
                  : isFlexibleSaqaa
                  ? 'نمط الرفيقة لهذا المسار مرن: يمكنك اختيار رفيقة من داخل الدورة أو تدوين اسم وبيانات رفيقة من خارج الدورة.'
                  : 'يتم ربط الطالبة برفيقتها للتعاون في تحدي الخميس، والمراجعة الثنائية المتبادلة، واكتشاف الأخطاء، وحفظ السجلات المشتركة.'}
              </p>

              <div className="space-y-4">
                {isFlexibleSaqaa && (
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#FAF6F2] border border-[#E2D5CC]">
                    <button
                      type="button"
                      onClick={() => setPartnerChoiceMode('internal')}
                      className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                        partnerChoiceMode === 'internal'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      من داخل الدورة / المقرأة
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartnerChoiceMode('external')}
                      className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                        partnerChoiceMode === 'external'
                          ? 'bg-theme-primary text-white shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      من خارج الدورة
                    </button>
                  </div>
                )}

                {isFlexibleSaqaa && partnerChoiceMode === 'external' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">اسم الرفيقة (من خارج الدورة) *</label>
                      <input
                        type="text"
                        placeholder="مثال: أم عبد الرحمن (رفيقة خارجية)"
                        value={externalPartnerName}
                        onChange={e => setExternalPartnerName(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">رقم التواصل أو معرّف تيليجرام (اختياري)</label>
                      <input
                        type="text"
                        placeholder="مثال: @partner أو 05xxxxxxxx"
                        value={externalPartnerContact}
                        onChange={e => setExternalPartnerContact(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {activeTrackId || isMandatorySaqaa
                        ? 'اختاري الرفيقة (من طالبات المسار نفسه فقط):'
                        : 'اختاري الرفيقة (من أي حلقة في غيث الغيم):'}
                    </label>
                    <select
                      value={targetPartnerId}
                      onChange={e => setTargetPartnerId(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                    >
                      <option value="">-- اختاري طالبة --</option>
                      {allowedCircles.map(c => {
                        const cStudents = students.filter(
                          s => s.circleId === c.id && s.id !== selectedStudentForPartner.id && !isStudentArchived(s)
                        );
                        if (cStudents.length === 0) return null;
                        return (
                          <optgroup key={c.id} label={`حلقة: ${c.name} (${c.teacherName})`}>
                            {cStudents.map(s => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.code}) {s.partnerStudentId ? `[مقترنة مع: ${s.partnerStudentName}]` : '[متاحة]'}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                    </select>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(false)}
                    className="px-4 py-2.5 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition active:scale-95 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePartner}
                    disabled={
                      isFlexibleSaqaa && partnerChoiceMode === 'external'
                        ? !externalPartnerName.trim()
                        : !targetPartnerId
                    }
                    style={{ backgroundColor: settings.primaryColor || '#8E5364' }}
                    className="px-6 py-2.5 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition hover:brightness-105 active:scale-95 cursor-pointer touch-manipulation"
                  >
                    تأكيد تعيين الرفيقة
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Multi-Track Enrollment Confirmation Modal */}
      {multiTrackConfirm && (
        <div className="fixed inset-0 bg-stone-900/55 backdrop-blur-xs z-[60] flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-[#E2D5CC] space-y-4 text-right">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#FAF6F2] border border-[#E2D5CC] text-theme-primary flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm font-quran">
                    رصد تسجيل الطالبة في أكثر من مسار
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    تم العثور على سجل مطابق للطالبة «{multiTrackConfirm.payload.name}» في مسار آخر. تحكمي بحالة القيد لكل مسار:
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {/* Target Track Row */}
              {(() => {
                const targetTrack = tracks.find(t => t.id === multiTrackConfirm.payload.trackId);
                const targetCircle = circles.find(c => c.id === multiTrackConfirm.payload.circleId);
                const isTargetActive = multiTrackConfirm.targetTrackStatus === 'active';
                return (
                  <div className="p-3 rounded-2xl bg-[#FAF6F2] border border-[#E2D5CC] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-stone-900">
                        {targetTrack?.name || 'المسار المحدد'} <span className="text-[10px] text-theme-primary">(الحفظ الحالي)</span>
                      </div>
                      <div className="text-[11px] text-stone-500">{targetCircle?.name || 'الحلقة المحددة'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setMultiTrackConfirm(prev =>
                          prev
                            ? {
                                ...prev,
                                targetTrackStatus: isTargetActive ? 'suspended' : 'active'
                              }
                            : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isTargetActive
                          ? 'bg-theme-primary text-white border-theme-primary'
                          : 'bg-white text-stone-600 border-stone-300'
                      }`}
                    >
                      {isTargetActive ? 'نشطة ✓' : 'غير نشطة'}
                    </button>
                  </div>
                );
              })()}

              {/* Existing Other-Track Matches */}
              {multiTrackConfirm.matches.map(m => {
                const mCircle = circles.find(c => c.id === m.circleId);
                const mTrack = tracks.find(t => t.id === (m.trackId || mCircle?.trackId));
                const currentStatus = multiTrackConfirm.matchStatuses[m.id] || m.status;
                const isMatchActive = currentStatus === 'active';
                return (
                  <div key={m.id} className="p-3 rounded-2xl bg-white border border-stone-200 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-stone-900">{mTrack?.name || 'مسار آخر'}</div>
                      <div className="text-[11px] text-stone-500">{mCircle?.name || 'حلقة سابقة'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setMultiTrackConfirm(prev =>
                          prev
                            ? {
                                ...prev,
                                matchStatuses: {
                                  ...prev.matchStatuses,
                                  [m.id]: isMatchActive ? 'archived' : 'active'
                                }
                              }
                            : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isMatchActive
                          ? 'bg-theme-primary text-white border-theme-primary'
                          : 'bg-stone-100 text-stone-600 border-stone-300'
                      }`}
                    >
                      {isMatchActive ? 'نشطة ✓' : 'غير نشطة'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setMultiTrackConfirm(null)}
                className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
              >
                رجوع
              </button>
              <button
                type="button"
                onClick={handleConfirmMultiTrackSave}
                className="px-5 py-2 bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
              >
                تأكيد وحفظ الحالات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mini Modal: Copy Student to Another Track & Circle */}
      {studentToCopy && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-xl border border-[#E8DFD8] space-y-4 text-right" dir="rtl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FAF6F2] border border-[#E5C3B3] text-[#9A5643] flex items-center justify-center">
                  <Copy className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm font-quran">
                    نسخ الطالبة إلى مسار آخر
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {studentToCopy.name} {studentToCopy.phone ? `• ${studentToCopy.phone}` : ''}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmCopyStudent} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  المسار الآخر المستهدف *
                </label>
                <select
                  value={copyTargetTrackId}
                  onChange={e => {
                    const nextTrackId = e.target.value;
                    const circlesInTrack = circles.filter(c => !c.isArchived && c.trackId === nextTrackId);
                    setCopyTargetTrackId(nextTrackId);
                    setCopyTargetCircleId(circlesInTrack[0]?.id || '');
                  }}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                >
                  {(selectedTrackObj ? [selectedTrackObj] : tracks.filter(t => !t.isArchived)).map(t => {
                    const isCurrentTrack = t.id === resolveStudentTrackId(studentToCopy, circles);
                    return (
                      <option key={t.id} value={t.id}>
                        {stripTrackThemeSuffix(t.name, t)}
                        {isCurrentTrack ? ' (المسار الحالي)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  الحلقة في المسار المستهدف *
                </label>
                <select
                  value={copyTargetCircleId}
                  onChange={e => setCopyTargetCircleId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                >
                  {circles
                    .filter(c => !c.isArchived && (!copyTargetTrackId || c.trackId === copyTargetTrackId))
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.teacherName})
                      </option>
                    ))}
                  {circles.filter(c => !c.isArchived && (!copyTargetTrackId || c.trackId === copyTargetTrackId)).length === 0 && (
                    <option value="">لا توجد حلقات نشطة في هذا المسار</option>
                  )}
                </select>
              </div>

              <div className="p-3 rounded-2xl bg-[#FAF6F2] border border-[#E8DFD8] text-[11px] text-stone-600 leading-relaxed">
                سيتم نسخ <strong>الاسم ورقم الجوال والملاحظات</strong> إلى المسار والحلقة المختارة مع <strong>تصفير الدرجات والحضور (0%)</strong> في المسار الجديد، وحفظها في السحابة مباشرة دون التأثير على سجلها الحالي.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setStudentToCopy(null)}
                  className="px-4 py-2 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={!copyTargetTrackId || !copyTargetCircleId}
                  style={{ backgroundColor: settings.primaryColor || '#8E5364' }}
                  className="px-5 py-2 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition hover:brightness-105 cursor-pointer flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ وحفظ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Saqaa Al-Ghaym Archive Reason Modal ("سرد ذاتي" vs "منقطعة") */}
      {archiveModalStudent && (
        <div className="fixed inset-0 bg-stone-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in" dir="rtl">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-[#E2D5CC] space-y-4 text-right">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#FAF6F2] border border-[#E2D5CC] text-theme-primary flex items-center justify-center">
                  <Archive className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm font-quran">نقل الطالبة للأرشيف (سقاء الغيم)</h3>
                  <p className="text-[11px] text-stone-500">{archiveModalStudent.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArchiveModalStudent(null)}
                className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              اختاري تصنيف الطالبة عند الأرشفة مع الاحتفاظ بـ 100% من سجلاتها التاريخية وملف إنجازها:
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  const target = archiveModalStudent;
                  setArchiveModalStudent(null);
                  await archiveStudent(target.id, 'سرد ذاتي (سقاء الغيم) — متابعة ذاتية مع حفظ كامل السجلات');
                }}
                className="w-full p-3.5 rounded-2xl bg-theme-primary hover:bg-theme-primary-hover text-white text-right transition shadow-xs cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-xs">سرد ذاتي</div>
                  <div className="text-[11px] text-white/85 mt-0.5">حفظ كامل السجلات مع تمييز حالتها عن الطالبات المنقطعات</div>
                </div>
                <ClipboardCheck className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  const target = archiveModalStudent;
                  setArchiveModalStudent(null);
                  await archiveStudent(target.id, 'منقطعة (سقاء الغيم) — فقد بطاقتين بدون عذر');
                }}
                className="w-full p-3.5 rounded-2xl bg-[#FDF6F2] hover:bg-[#F5E7DF] text-theme-primary border border-[#E5C3B3] text-right transition cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-xs">منقطعة</div>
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
