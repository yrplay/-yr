import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Circle,
  isMishkatTrack,
  Student,
  UpcomingCohortEnrollmentType,
  UpcomingCohortPaymentStatus,
  UpcomingCohortRecord,
  UpcomingCohortStudent
} from '../types';
import {
  getTrackScopedCircles,
  getTrackScopedStudents,
  normalizeActiveTrackId
} from '../services/trackScope';
import { formatHijriDateRangeLabel, toArabicDigits } from '../services/subscriptionMath';
import {
  ArrowLeftRight,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

const COHORT_ICONS = ['🌙', '✨', '📖', '⭐️', '🌿', '💎', '🏆', '🌸'];
const COHORT_ACCENTS = [
  { label: 'بني غيث الدافئ', color: '#8E5364' },
  { label: 'تيراكوتا دافئ', color: '#9A5643' },
  { label: 'خشبي معتق', color: '#6D4C41' },
  { label: 'أخضر زمردي', color: '#3F6B58' },
  { label: 'أزرق حبري', color: '#3D5A73' },
  { label: 'أرجواني داكن', color: '#6E4968' }
];

const PAYMENT_STATUS_META: Record<
  UpcomingCohortPaymentStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  paid: {
    label: 'مسددة',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200'
  },
  pending: {
    label: 'غير مسددة',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200'
  },
  exempt: {
    label: 'معفاة',
    bg: 'bg-sky-50',
    text: 'text-sky-800',
    border: 'border-sky-200'
  },
  cancelled_before_start: {
    label: 'ملغاة قبل البدء',
    bg: 'bg-rose-50',
    text: 'text-rose-800',
    border: 'border-rose-200'
  }
};

export const UpcomingCohortsView: React.FC = () => {
  const {
    tracks,
    circles,
    students,
    settings,
    selectedTrackId,
    updateSettings,
    launchUpcomingCohort,
    isPrivacyMode,
    showToast
  } = useApp();
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const normalizedSelectedTrackId = normalizeActiveTrackId(selectedTrackId);

  const resolvedTrack = useMemo(() => {
    if (normalizedSelectedTrackId) {
      return tracks.find(t => t.id === normalizedSelectedTrackId) || null;
    }
    const mishkat = tracks.find(t => isMishkatTrack(t) && !t.isArchived);
    if (mishkat) return mishkat;
    return tracks.find(t => !t.isArchived) || tracks[0] || null;
  }, [tracks, normalizedSelectedTrackId]);

  const activeTrackId = resolvedTrack?.id || 't-1';

  const trackActiveCircles = useMemo(
    () =>
      getTrackScopedCircles({
        circles,
        tracks,
        activeTrackId,
        settings
      }),
    [circles, tracks, activeTrackId, settings]
  );

  const trackActiveStudents = useMemo(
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

  const circleMap = useMemo(() => {
    const map = new Map<string, Circle>();
    for (const c of trackActiveCircles) {
      map.set(c.id, c);
    }
    return map;
  }, [trackActiveCircles]);

  const allCohorts = useMemo(() => {
    const raw = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const deletedSet = new Set(settings?.deletedUpcomingCohortIds || []);
    return raw
      .filter(c => c && !deletedSet.has(c.id) && c.trackId === activeTrackId)
      .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
  }, [settings?.upcomingCohorts, settings?.deletedUpcomingCohortIds, activeTrackId]);

  const [statusTab, setStatusTab] = useState<'upcoming' | 'activated'>('upcoming');
  const visibleCohorts = useMemo(
    () => allCohorts.filter(c => c.status === statusTab),
    [allCohorts, statusTab]
  );

  const [selectedCohortId, setSelectedCohortId] = useState<string>('');
  useEffect(() => {
    if (visibleCohorts.length === 0) {
      setSelectedCohortId('');
      return;
    }
    if (!visibleCohorts.some(c => c.id === selectedCohortId)) {
      setSelectedCohortId(visibleCohorts[0].id);
    }
  }, [visibleCohorts, selectedCohortId]);

  const selectedCohort = useMemo(
    () => visibleCohorts.find(c => c.id === selectedCohortId) || null,
    [visibleCohorts, selectedCohortId]
  );

  // Filters inside selected cohort
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | UpcomingCohortEnrollmentType>('all');
  const [filterPayment, setFilterPayment] = useState<'all' | UpcomingCohortPaymentStatus>('all');
  const [filterCircleId, setFilterCircleId] = useState<string>('all');

  // Create / Edit cohort modal
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [editingCohortId, setEditingCohortId] = useState<string | null>(null);
  const [cohortName, setCohortName] = useState('');
  const [cohortIcon, setCohortIcon] = useState('🌙');
  const [cohortColor, setCohortColor] = useState('#8E5364');
  const [cohortStartHijri, setCohortStartHijri] = useState('');
  const [cohortEndHijri, setCohortEndHijri] = useState('');
  const [cohortPrice, setCohortPrice] = useState('50');
  const [cohortNotes, setCohortNotes] = useState('');

  // Add / Edit New Student modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [stName, setStName] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stPartner, setStPartner] = useState('');
  const [stCircleId, setStCircleId] = useState('');
  const [stPaymentStatus, setStPaymentStatus] = useState<UpcomingCohortPaymentStatus>('pending');
  const [stNotes, setStNotes] = useState('');

  // Roll-over Continuing Students modal
  const [rolloverModalOpen, setRolloverModalOpen] = useState(false);
  const [rolloverSearch, setRolloverSearch] = useState('');
  const [rolloverCircleFilter, setRolloverCircleFilter] = useState('all');
  const [rolloverSelectedIds, setRolloverSelectedIds] = useState<Set<string>>(new Set());
  const [rolloverTargetCircleOverride, setRolloverTargetCircleOverride] = useState<string>('keep');
  const [rolloverPaymentStatus, setRolloverPaymentStatus] = useState<UpcomingCohortPaymentStatus>('pending');

  // Confirm Launch & Confirm Delete modals (no window.confirm)
  const [launchConfirmOpen, setLaunchConfirmOpen] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [deleteCohortTarget, setDeleteCohortTarget] = useState<UpcomingCohortRecord | null>(null);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<UpcomingCohortStudent | null>(null);

  const persistUpcomingCohortsList = async (
    nextTrackOrGlobalCohorts: UpcomingCohortRecord[],
    extraDeletedId?: string
  ) => {
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const existingDeleted = Array.isArray(settings?.deletedUpcomingCohortIds)
      ? settings.deletedUpcomingCohortIds
      : [];
    const nextDeleted = extraDeletedId
      ? Array.from(new Set([...existingDeleted, extraDeletedId]))
      : existingDeleted;
    await updateSettings(
      {
        upcomingCohorts: nextTrackOrGlobalCohorts,
        deletedUpcomingCohortIds: nextDeleted
      },
      true
    );
    return existingAll;
  };

  const openCreateCohortModal = () => {
    setEditingCohortId(null);
    setCohortName('');
    setCohortIcon('🌙');
    setCohortColor('#8E5364');
    setCohortStartHijri('١ رمضان ١٤٤٨هـ');
    setCohortEndHijri('٢٩ رمضان ١٤٤٨هـ');
    setCohortPrice(String(settings?.mishkatCycleConfig?.generalPrice ?? settings?.defaultSubscriptionFee ?? 50));
    setCohortNotes('');
    setCohortModalOpen(true);
  };

  const openEditCohortModal = (cohort: UpcomingCohortRecord) => {
    setEditingCohortId(cohort.id);
    setCohortName(cohort.name);
    setCohortIcon(cohort.themeIcon || '🌙');
    setCohortColor(cohort.accentColor || '#8E5364');
    setCohortStartHijri(cohort.startDateHijri || '');
    setCohortEndHijri(cohort.endDateHijri || '');
    setCohortPrice(String(cohort.registrationPrice ?? 0));
    setCohortNotes(cohort.notes || '');
    setCohortModalOpen(true);
  };

  const handleSaveCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = cohortName.trim();
    if (!trimmedName) {
      showToast('يرجى إدخال اسم الدورة القادمة', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const parsedPrice = Math.max(0, Number(cohortPrice) || 0);

    if (editingCohortId) {
      const nextAll = existingAll.map(c =>
        c.id === editingCohortId
          ? {
              ...c,
              name: trimmedName,
              themeIcon: cohortIcon,
              accentColor: cohortColor,
              startDateHijri: cohortStartHijri.trim(),
              endDateHijri: cohortEndHijri.trim(),
              registrationPrice: parsedPrice,
              notes: cohortNotes.trim(),
              updatedAt: nowIso
            }
          : c
      );
      await persistUpcomingCohortsList(nextAll);
      showToast(`تم تحديث بيانات «${trimmedName}» بنجاح ✅`);
    } else {
      const newCohort: UpcomingCohortRecord = {
        id: `upcohort-${Date.now()}`,
        trackId: activeTrackId,
        name: trimmedName,
        themeIcon: cohortIcon,
        accentColor: cohortColor,
        startDateHijri: cohortStartHijri.trim(),
        endDateHijri: cohortEndHijri.trim(),
        registrationPrice: parsedPrice,
        notes: cohortNotes.trim(),
        status: 'upcoming',
        students: [],
        createdAt: nowIso,
        updatedAt: nowIso
      };
      const nextAll = [newCohort, ...existingAll];
      await persistUpcomingCohortsList(nextAll);
      setStatusTab('upcoming');
      setSelectedCohortId(newCohort.id);
      showToast(`تم فتح «${trimmedName}» في مسودة الدورات القادمة بنجاح 🌙`);
    }
    setCohortModalOpen(false);
  };

  const handleDeleteCohort = async () => {
    if (!deleteCohortTarget) return;
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const nextAll = existingAll.filter(c => c.id !== deleteCohortTarget.id);
    await persistUpcomingCohortsList(nextAll, deleteCohortTarget.id);
    showToast(`تم حذف «${deleteCohortTarget.name}» من الدورات القادمة 🗑️`, 'info');
    setDeleteCohortTarget(null);
  };

  const openAddNewStudentModal = () => {
    if (!selectedCohort) return;
    setEditingStudentId(null);
    setStName('');
    setStPhone('');
    setStPartner('');
    setStCircleId(trackActiveCircles[0]?.id || '');
    setStPaymentStatus('pending');
    setStNotes('');
    setStudentModalOpen(true);
  };

  const openEditPreStudentModal = (student: UpcomingCohortStudent) => {
    setEditingStudentId(student.id);
    setStName(student.name);
    setStPhone(student.phone || '');
    setStPartner(student.partnerName || '');
    setStCircleId(student.targetCircleId || trackActiveCircles[0]?.id || '');
    setStPaymentStatus(student.paymentStatus);
    setStNotes(student.notes || '');
    setStudentModalOpen(true);
  };

  const handleSavePreStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCohort) return;
    const trimmedName = stName.trim();
    if (!trimmedName) {
      showToast('يرجى إدخال اسم الطالبة', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];

    const nextAll = existingAll.map(c => {
      if (c.id !== selectedCohort.id) return c;
      const list = Array.isArray(c.students) ? c.students : [];
      let nextStudents: UpcomingCohortStudent[];
      if (editingStudentId) {
        nextStudents = list.map(st =>
          st.id === editingStudentId
            ? {
                ...st,
                name: trimmedName,
                phone: stPhone.trim(),
                partnerName: stPartner.trim(),
                targetCircleId: stCircleId,
                paymentStatus: stPaymentStatus,
                notes: stNotes.trim(),
                updatedAt: nowIso
              }
            : st
        );
      } else {
        const newPreStudent: UpcomingCohortStudent = {
          id: `upst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          enrollmentType: 'new',
          name: trimmedName,
          phone: stPhone.trim(),
          partnerName: stPartner.trim(),
          targetCircleId: stCircleId,
          paymentStatus: stPaymentStatus,
          notes: stNotes.trim(),
          createdAt: nowIso,
          updatedAt: nowIso
        };
        nextStudents = [newPreStudent, ...list];
      }
      return {
        ...c,
        students: nextStudents,
        updatedAt: nowIso
      };
    });

    await persistUpcomingCohortsList(nextAll);
    showToast(
      editingStudentId
        ? `تم تحديث بيانات «${trimmedName}» ✅`
        : `تم تسجيل الطالبة المستجدة «${trimmedName}» في الدورة القادمة ✅`
    );
    setStudentModalOpen(false);
  };

  const updatePreStudentInline = async (
    studentId: string,
    patch: Partial<Pick<UpcomingCohortStudent, 'paymentStatus' | 'targetCircleId'>>
  ) => {
    if (!selectedCohort) return;
    const nowIso = new Date().toISOString();
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const nextAll = existingAll.map(c => {
      if (c.id !== selectedCohort.id) return c;
      return {
        ...c,
        students: (c.students || []).map(st =>
          st.id === studentId ? { ...st, ...patch, updatedAt: nowIso } : st
        ),
        updatedAt: nowIso
      };
    });
    await persistUpcomingCohortsList(nextAll);
    showToast('تم تحديث الحالة مباشرة ✅');
  };

  const handleRemovePreStudent = async () => {
    if (!selectedCohort || !deleteStudentTarget) return;
    const nowIso = new Date().toISOString();
    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const nextAll = existingAll.map(c => {
      if (c.id !== selectedCohort.id) return c;
      return {
        ...c,
        students: (c.students || []).filter(st => st.id !== deleteStudentTarget.id),
        updatedAt: nowIso
      };
    });
    await persistUpcomingCohortsList(nextAll);
    showToast(`تمت إزالة «${deleteStudentTarget.name}» من قائمة التسجيل المبكر 🗑️`, 'info');
    setDeleteStudentTarget(null);
  };

  // Already enrolled continuing student IDs/names in selectedCohort
  const alreadyEnrolledSourceIds = useMemo(() => {
    const ids = new Set<string>();
    const names = new Set<string>();
    if (!selectedCohort) return { ids, names };
    for (const st of selectedCohort.students || []) {
      if (st.sourceStudentId) ids.add(st.sourceStudentId);
      names.add(st.name.trim().replace(/\s+/g, ' '));
    }
    return { ids, names };
  }, [selectedCohort]);

  const isStudentAlreadyInCohort = (s: Student) =>
    alreadyEnrolledSourceIds.ids.has(s.id) ||
    alreadyEnrolledSourceIds.names.has(s.name.trim().replace(/\s+/g, ' '));

  const rolloverCandidates = useMemo(() => {
    const q = rolloverSearch.trim().toLowerCase();
    return trackActiveStudents.filter(s => {
      if (rolloverCircleFilter !== 'all' && s.circleId !== rolloverCircleFilter) return false;
      if (q) {
        const hay = `${s.name} ${s.phone || ''} ${s.code || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trackActiveStudents, rolloverCircleFilter, rolloverSearch]);

  const openRolloverModal = () => {
    setRolloverSearch('');
    setRolloverCircleFilter('all');
    setRolloverSelectedIds(new Set());
    setRolloverTargetCircleOverride('keep');
    setRolloverPaymentStatus('pending');
    setRolloverModalOpen(true);
  };

  const toggleRolloverStudent = (student: Student) => {
    if (isStudentAlreadyInCohort(student)) return;
    setRolloverSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(student.id)) next.delete(student.id);
      else next.add(student.id);
      return next;
    });
  };

  const selectAllAvailableRollover = () => {
    const next = new Set(rolloverSelectedIds);
    for (const s of rolloverCandidates) {
      if (!isStudentAlreadyInCohort(s)) next.add(s.id);
    }
    setRolloverSelectedIds(next);
  };

  const handleConfirmRollover = async () => {
    if (!selectedCohort || rolloverSelectedIds.size === 0) return;
    const nowIso = new Date().toISOString();
    const picked = trackActiveStudents.filter(
      s => rolloverSelectedIds.has(s.id) && !isStudentAlreadyInCohort(s)
    );
    if (picked.length === 0) {
      setRolloverModalOpen(false);
      return;
    }

    const newContinuingEntries: UpcomingCohortStudent[] = picked.map((s, idx) => {
      const resolvedCircleId =
        rolloverTargetCircleOverride !== 'keep'
          ? rolloverTargetCircleOverride
          : circleMap.has(s.circleId)
          ? s.circleId
          : trackActiveCircles[0]?.id || s.circleId || '';
      return {
        id: `upst-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        enrollmentType: 'continuing',
        sourceStudentId: s.id,
        name: s.name,
        phone: s.phone || '',
        partnerName: s.partnerStudentName || s.externalPartnerName || '',
        targetCircleId: resolvedCircleId,
        paymentStatus: rolloverPaymentStatus,
        notes: '',
        createdAt: nowIso,
        updatedAt: nowIso
      };
    });

    const existingAll = Array.isArray(settings?.upcomingCohorts) ? settings.upcomingCohorts : [];
    const nextAll = existingAll.map(c =>
      c.id === selectedCohort.id
        ? {
            ...c,
            students: [...newContinuingEntries, ...(c.students || [])],
            updatedAt: nowIso
          }
        : c
    );
    await persistUpcomingCohortsList(nextAll);
    setRolloverModalOpen(false);
    showToast(`تم ترحيل ${newContinuingEntries.length} طالبة مستمرة إلى «${selectedCohort.name}» بنجاح ✨`);
  };

  const handleCopyWhatsappWelcome = async (student: UpcomingCohortStudent) => {
    if (!selectedCohort) return;
    const circleName = circleMap.get(student.targetCircleId)?.name || 'ستُحدد لاحقاً';
    const rangeLabel = formatHijriDateRangeLabel(
      selectedCohort.startDateHijri,
      selectedCohort.endDateHijri
    );
    const payLabel = PAYMENT_STATUS_META[student.paymentStatus]?.label || 'غير مسددة';
    const priceText =
      student.paymentStatus === 'exempt'
        ? 'معفاة'
        : `${toArabicDigits(selectedCohort.registrationPrice || 0)} ﷼ (${payLabel})`;

    const msg = [
      `السلام عليكم ورحمة الله وبركاته 🌸`,
      `حياكِ الله أختنا الفاضلة *${student.name}* في *${settings?.name || 'مقرأة غيث الغيم'}*.`,
      `يسعدنا تأكيد تسجيلكِ في *${selectedCohort.name}* (${student.enrollmentType === 'continuing' ? 'طالبة مستمرة' : 'طالبة مستجدة'}).`,
      rangeLabel ? `📅 موعد الدورة: *${rangeLabel}*` : '',
      `📖 الحلقة المرشحة: *${circleName}*`,
      student.partnerName ? `🤝 الرفيقة: *${student.partnerName}*` : '',
      `💳 حالة الاشتراك: *${priceText}*`,
      `بارك الله في همتكِ ووفقكِ لحفظ كتابه الكريم 🌿`
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(msg);
      showToast(`تم نسخ رسالة الترحيب لـ «${student.name}» جاهزة للإرسال عبر واتساب 📋`);
    } catch {
      showToast('تعذر النسخ التلقائي للحافظة', 'error');
    }
  };

  const handleExportCsv = () => {
    if (!selectedCohort) return;
    const headers = [
      'الاسم',
      'التصنيف',
      'الجوال',
      'الحلقة المستهدفة',
      'الرفيقة',
      'حالة السداد',
      'الملاحظات'
    ];
    const rows = (selectedCohort.students || []).map(st => [
      st.name,
      st.enrollmentType === 'continuing' ? 'مستمرة' : 'مستجدة',
      st.phone || '',
      circleMap.get(st.targetCircleId)?.name || '',
      st.partnerName || '',
      PAYMENT_STATUS_META[st.paymentStatus]?.label || st.paymentStatus,
      st.notes || ''
    ]);
    const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const csvContent =
      '\uFEFF' + [headers, ...rows].map(r => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedCohort.name.replace(/\s+/g, '_')}_المسجلات.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('تم تصدير قائمة المسجلات بصيغة CSV بنجاح 📥');
  };

  const handleLaunchCohort = async () => {
    if (!selectedCohort) return;
    setIsLaunching(true);
    try {
      await launchUpcomingCohort(selectedCohort.id);
      setLaunchConfirmOpen(false);
      setStatusTab('activated');
    } catch (err: any) {
      showToast(err?.message || 'تعذر تفعيل الدورة', 'error');
    } finally {
      setIsLaunching(false);
    }
  };

  const cohortStats = useMemo(() => {
    const list = selectedCohort?.students || [];
    const activePre = list.filter(s => s.paymentStatus !== 'cancelled_before_start');
    const cancelledCount = list.length - activePre.length;
    const newCount = activePre.filter(s => s.enrollmentType === 'new').length;
    const continuingCount = activePre.filter(s => s.enrollmentType === 'continuing').length;
    const paidCount = activePre.filter(s => s.paymentStatus === 'paid').length;
    const exemptCount = activePre.filter(s => s.paymentStatus === 'exempt').length;
    const pendingCount = activePre.filter(s => s.paymentStatus === 'pending').length;
    const price = Math.max(0, Number(selectedCohort?.registrationPrice) || 0);
    const collectedAmount = paidCount * price;
    const pendingAmount = pendingCount * price;
    return {
      total: activePre.length,
      cancelledCount,
      newCount,
      continuingCount,
      paidCount,
      exemptCount,
      pendingCount,
      collectedAmount,
      pendingAmount
    };
  }, [selectedCohort]);

  const filteredStudents = useMemo(() => {
    const list = selectedCohort?.students || [];
    const q = searchTerm.trim().toLowerCase();
    return list.filter(st => {
      if (filterType !== 'all' && st.enrollmentType !== filterType) return false;
      if (filterPayment !== 'all' && st.paymentStatus !== filterPayment) return false;
      if (filterCircleId !== 'all' && st.targetCircleId !== filterCircleId) return false;
      if (q) {
        const circleName = circleMap.get(st.targetCircleId)?.name || '';
        const hay = `${st.name} ${st.phone || ''} ${st.partnerName || ''} ${circleName} ${st.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedCohort, filterType, filterPayment, filterCircleId, searchTerm, circleMap]);

  const upcomingCount = allCohorts.filter(c => c.status === 'upcoming').length;
  const activatedCount = allCohorts.filter(c => c.status === 'activated').length;
  const activeAccent = selectedCohort?.accentColor || '#8E5364';

  return (
    <div className="space-y-6 animate-in fade-in duration-300" dir="rtl">
      {/* Header Banner */}
      <div className="bg-[#FCF9F6] rounded-3xl border border-[#E8DFD8] p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#8E5364]/10 border border-[#8E5364]/20 text-[#8E5364] flex items-center justify-center shrink-0">
              <CalendarPlus className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-stone-900 font-quran">
                  الدورات القادمة والتسجيل المبكر
                </h1>
                {resolvedTrack && (
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-[#F3ECE6] text-[#7B3F30] border border-[#E3D3C8]">
                    {resolvedTrack.name}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-stone-600 mt-1 leading-relaxed">
                مساحة تجهيز معزولة بالكامل للدورة القادمة (تسجيل المستجدات وترحيل المستمرات ومتابعة السداد) دون التأثير على سجل الحضور والحفظ للدورة الجارية.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={openCreateCohortModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] text-white text-xs sm:text-sm font-bold shadow-xs transition active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ فتح دورة قادمة جديدة</span>
            </button>
          </div>
        </div>

        {/* Status Tabs + Cycle Selector Pills */}
        <div className="mt-5 pt-4 border-t border-[#EBE3DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-[#F2ECE6] border border-[#E6DDD4] self-start">
            <button
              type="button"
              onClick={() => setStatusTab('upcoming')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                statusTab === 'upcoming'
                  ? 'bg-white text-[#8E5364] shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              قيد التجهيز (<span className={privacyBlur}>{toArabicDigits(upcomingCount)}</span>)
            </button>
            <button
              type="button"
              onClick={() => setStatusTab('activated')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                statusTab === 'activated'
                  ? 'bg-white text-[#3F6B58] shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              دورات منطلقة سابقاً (<span className={privacyBlur}>{toArabicDigits(activatedCount)}</span>)
            </button>
          </div>

          {visibleCohorts.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              {visibleCohorts.map(cohort => {
                const isSelected = cohort.id === selectedCohort?.id;
                const accent = cohort.accentColor || '#8E5364';
                const count = (cohort.students || []).filter(
                  s => s.paymentStatus !== 'cancelled_before_start'
                ).length;
                return (
                  <button
                    key={cohort.id}
                    type="button"
                    onClick={() => setSelectedCohortId(cohort.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      isSelected
                        ? 'text-white shadow-xs'
                        : 'bg-white text-stone-700 border-[#E5DAD1] hover:bg-[#FAF5F2]'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: accent, borderColor: accent }
                        : undefined
                    }
                  >
                    <span>{cohort.themeIcon || '🌙'}</span>
                    <span className={privacyBlur}>{cohort.name}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-[#F3ECE6] text-stone-700'
                      }`}
                    >
                      <span className={privacyBlur}>{toArabicDigits(count)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Empty State */}
      {visibleCohorts.length === 0 ? (
        <div className="bg-[#FCF9F6] rounded-3xl border border-dashed border-[#D8CAC0] p-10 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#F3ECE6] text-[#8E5364] flex items-center justify-center mx-auto mb-4 text-2xl">
            {statusTab === 'upcoming' ? '🌙' : '🚀'}
          </div>
          <h3 className="text-base sm:text-lg font-bold text-stone-800">
            {statusTab === 'upcoming'
              ? 'لا توجد دورات قادمة قيد التجهيز حالياً'
              : 'لا توجد دورات منطلقة من التسجيل المبكر بعد'}
          </h3>
          <p className="text-xs sm:text-sm text-stone-500 max-w-md mx-auto mt-1.5 leading-relaxed">
            {statusTab === 'upcoming'
              ? 'ابدئي بفتح مسودة دورة قادمة (مثل: دورة رمضان ١٤٤٨هـ) لتسجيل الطالبات المستجدات وترحيل المستمرات بكل أريحية قبل بدء الدراسة.'
              : 'عند الضغط على «تفعيل الدورة وانطلاق الدراسة» لأي دورة قادمة، ستظهر هنا مع تاريخ تفعيلها.'}
          </p>
          {statusTab === 'upcoming' && (
            <button
              type="button"
              onClick={openCreateCohortModal}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>فتح دورة قادمة جديدة</span>
            </button>
          )}
        </div>
      ) : selectedCohort ? (
        <>
          {/* Selected Cycle Summary & Actions Card */}
          <div className="bg-white rounded-3xl border border-[#E8DFD8] p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#F1E9E2]">
              <div className="flex items-start gap-3.5">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 border"
                  style={{
                    backgroundColor: `${activeAccent}15`,
                    borderColor: `${activeAccent}35`
                  }}
                >
                  {selectedCohort.themeIcon || '🌙'}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className={`text-lg sm:text-xl font-black text-stone-900 ${privacyBlur}`}>
                      {selectedCohort.name}
                    </h2>
                    {selectedCohort.status === 'activated' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مفعّلة ومنطلقة</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>مسودة تحضير معزولة</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 mt-1.5">
                    {(selectedCohort.startDateHijri || selectedCohort.endDateHijri) && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#9A5643]" />
                        <span>
                          {formatHijriDateRangeLabel(
                            selectedCohort.startDateHijri,
                            selectedCohort.endDateHijri
                          )}
                        </span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-700">
                      <CreditCard className="w-3.5 h-3.5 text-[#8E5364]" />
                      <span>
                        رسوم التسجيل:{' '}
                        <span className={privacyBlur}>
                          {toArabicDigits(selectedCohort.registrationPrice || 0)} ﷼
                        </span>
                      </span>
                    </span>
                  </div>
                  {selectedCohort.notes && (
                    <p className="text-xs text-stone-500 mt-1.5">{selectedCohort.notes}</p>
                  )}
                </div>
              </div>

              {/* Cycle Header Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => openEditCohortModal(selectedCohort)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF5F2] hover:bg-[#F2ECE6] text-stone-700 border border-[#E5DAD1] text-xs font-bold transition cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل الدورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteCohortTarget(selectedCohort)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
                {selectedCohort.status === 'upcoming' && (
                  <button
                    type="button"
                    onClick={() => setLaunchConfirmOpen(true)}
                    disabled={cohortStats.total === 0}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#9A5643] hover:bg-[#7B3F30] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold shadow-xs transition active:scale-95 cursor-pointer"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>تفعيل الدورة وانطلاق الدراسة</span>
                  </button>
                )}
              </div>
            </div>

            {/* Top 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-600">إجمالي المسجلات</span>
                  <Users className="w-4 h-4 text-[#8E5364]" />
                </div>
                <p className={`text-2xl font-black text-stone-900 mt-1.5 tabular-nums ${privacyBlur}`}>
                  {toArabicDigits(cohortStats.total)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {cohortStats.cancelledCount > 0
                    ? <>بالإضافة إلى <span className={privacyBlur}>{toArabicDigits(cohortStats.cancelledCount)}</span> ملغاة قبل البدء</>
                    : 'جاهزات للانطلاق الفوري'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-600">المستجدات</span>
                  <UserPlus className="w-4 h-4 text-[#9A5643]" />
                </div>
                <p className={`text-2xl font-black text-[#9A5643] mt-1.5 tabular-nums ${privacyBlur}`}>
                  {toArabicDigits(cohortStats.newCount)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  سيُنشأ لهن ملف طالبة عند التفعيل
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-600">المستمرات المرحّلات</span>
                  <UserCheck className="w-4 h-4 text-[#3F6B58]" />
                </div>
                <p className={`text-2xl font-black text-[#3F6B58] mt-1.5 tabular-nums ${privacyBlur}`}>
                  {toArabicDigits(cohortStats.continuingCount)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  من طالبات الدورة الحالية دون أي تعطيل
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF9F6] border border-[#E8DFD8]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-600">السداد (مسددة / غير مسددة)</span>
                  <CreditCard className="w-4 h-4 text-[#8E5364]" />
                </div>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className={`text-2xl font-black text-emerald-700 tabular-nums ${privacyBlur}`}>
                    {toArabicDigits(cohortStats.paidCount + cohortStats.exemptCount)}
                  </span>
                  <span className="text-xs text-stone-400">/</span>
                  <span className="text-lg font-bold text-amber-700 tabular-nums">
                    <span className={privacyBlur}>{toArabicDigits(cohortStats.pendingCount)}</span> غير مسددة
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                  المحصّل: <span className={privacyBlur}>{toArabicDigits(cohortStats.collectedAmount)} ﷼</span> • المتبقي: <span className={privacyBlur}>{toArabicDigits(cohortStats.pendingAmount)} ﷼</span>
                </p>
              </div>
            </div>

            {/* Action Bar for Students */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 flex-wrap">
                {selectedCohort.status === 'upcoming' && (
                  <>
                    <button
                      type="button"
                      onClick={openAddNewStudentModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] text-white text-xs font-bold shadow-2xs transition active:scale-95 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>+ تسجيل طالبة مستجدة</span>
                    </button>
                    <button
                      type="button"
                      onClick={openRolloverModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FAF5F2] hover:bg-[#EFE6DE] text-[#7B3F30] border border-[#DFCFC4] text-xs font-bold transition active:scale-95 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>ترحيل طالبات مستمرات من الدورة الحالية</span>
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={(selectedCohort.students || []).length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF5F2] disabled:opacity-50 text-stone-700 border border-[#E5DAD1] text-xs font-bold transition cursor-pointer self-start md:self-auto"
              >
                <Download className="w-4 h-4 text-[#8E5364]" />
                <span>تصدير قائمة المسجلات</span>
              </button>
            </div>

            {/* Filter Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#FAF5F2] p-3 rounded-2xl border border-[#EAE0D8]">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="بحث بالاسم، الجوال، الرفيقة..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl bg-white border border-[#E3D8CE] text-xs focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                />
              </div>

              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-white border border-[#E3D8CE] text-xs font-semibold text-stone-700 focus:outline-none"
              >
                <option value="all">جميع التصنيفات (مستجدة ومستمرة)</option>
                <option value="new">مستجدة فقط</option>
                <option value="continuing">مستمرة فقط</option>
              </select>

              <select
                value={filterCircleId}
                onChange={e => setFilterCircleId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white border border-[#E3D8CE] text-xs font-semibold text-stone-700 focus:outline-none"
              >
                <option value="all">جميع الحلقات المستهدفة</option>
                {trackActiveCircles.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={filterPayment}
                onChange={e => setFilterPayment(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-white border border-[#E3D8CE] text-xs font-semibold text-stone-700 focus:outline-none"
              >
                <option value="all">جميع حالات السداد</option>
                <option value="paid">مسددة</option>
                <option value="pending">غير مسددة</option>
                <option value="exempt">معفاة</option>
                <option value="cancelled_before_start">ملغاة قبل البدء</option>
              </select>
            </div>

            {/* Students Table */}
            {filteredStudents.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#FCF9F6] border border-dashed border-[#E2D6CC] text-center">
                <p className="text-sm font-bold text-stone-700">
                  {(selectedCohort.students || []).length === 0
                    ? 'لم تُسجَّل أي طالبة في هذه الدورة بعد'
                    : 'لا توجد نتائج مطابقة للبحث أو التصفية الحالية'}
                </p>
                <p className="text-xs text-stone-500 mt-1">
                  استخدمي «+ تسجيل طالبة مستجدة» أو «ترحيل طالبات مستمرات» لتجهيز قائمة الدورة.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#EAE0D8]">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-[#FAF5F2] text-stone-600 text-[11px] font-bold border-b border-[#EAE0D8]">
                      <th className="py-3 px-3.5">#</th>
                      <th className="py-3 px-3.5">اسم الطالبة</th>
                      <th className="py-3 px-3.5">التصنيف</th>
                      <th className="py-3 px-3.5">الجوال والرفيقة</th>
                      <th className="py-3 px-3.5">الحلقة المستهدفة</th>
                      <th className="py-3 px-3.5">حالة السداد</th>
                      <th className="py-3 px-3.5">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1E9E2] text-xs">
                    {filteredStudents.map((st, idx) => {
                      const payMeta = PAYMENT_STATUS_META[st.paymentStatus] || PAYMENT_STATUS_META.pending;
                      const isCancelled = st.paymentStatus === 'cancelled_before_start';
                      const isLocked = selectedCohort.status === 'activated';

                      return (
                        <tr
                          key={st.id}
                          className={`hover:bg-[#FCF9F6] transition ${
                            isCancelled ? 'opacity-65 bg-rose-50/30' : 'bg-white'
                          }`}
                        >
                          <td className="py-3 px-3.5 text-stone-400 font-bold tabular-nums">
                            {toArabicDigits(idx + 1)}
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="font-bold text-stone-900 privacy-student-name">
                              {st.name}
                            </div>
                            {st.notes && (
                              <div className="text-[11px] text-stone-500 mt-0.5 max-w-xs truncate">
                                {st.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5">
                            {st.enrollmentType === 'continuing' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[#3F6B58]/10 text-[#3F6B58] border border-[#3F6B58]/25">
                                مستمرة
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[#8E5364]/10 text-[#8E5364] border border-[#8E5364]/25">
                                مستجدة
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 space-y-0.5">
                            {st.phone ? (
                              <div className={`flex items-center gap-1 text-stone-700 font-medium tabular-nums ${privacyBlur}`}>
                                <Phone className="w-3 h-3 text-stone-400 shrink-0" />
                                <span dir="ltr">{st.phone}</span>
                              </div>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                            {st.partnerName && (
                              <div className="text-[11px] text-stone-500">
                                الرفيقة: <span className={`font-semibold text-stone-700 ${privacyBlur}`}>{st.partnerName}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5">
                            <select
                              disabled={isLocked}
                              value={st.targetCircleId}
                              onChange={e =>
                                updatePreStudentInline(st.id, { targetCircleId: e.target.value })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#FCF9F6] border border-[#E2D6CC] text-xs font-semibold text-stone-800 focus:outline-none disabled:opacity-70"
                            >
                              {!circleMap.has(st.targetCircleId) && st.targetCircleId && (
                                <option value={st.targetCircleId}>حلقة محفوظة</option>
                              )}
                              {trackActiveCircles.map(c => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-3.5">
                            <select
                              disabled={isLocked}
                              value={st.paymentStatus}
                              onChange={e =>
                                updatePreStudentInline(st.id, {
                                  paymentStatus: e.target.value as UpcomingCohortPaymentStatus
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold focus:outline-none disabled:opacity-75 ${payMeta.bg} ${payMeta.text} ${payMeta.border}`}
                            >
                              <option value="paid">مسددة</option>
                              <option value="pending">غير مسددة</option>
                              <option value="exempt">معفاة</option>
                              <option value="cancelled_before_start">ملغاة قبل البدء</option>
                            </select>
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyWhatsappWelcome(st)}
                                title="نسخ رسالة ترحيب واتساب"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">ترحيب واتساب</span>
                                <Copy className="w-3 h-3 xl:hidden" />
                              </button>
                              {!isLocked && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditPreStudentModal(st)}
                                    title="تعديل بيانات الطالبة"
                                    className="p-1.5 rounded-lg bg-[#FAF5F2] hover:bg-[#EFE5DD] text-stone-700 border border-[#E5DAD1] transition cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteStudentTarget(st)}
                                    title="إزالة من الدورة القادمة"
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Modal 1: Create / Edit Upcoming Cohort */}
      {cohortModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-[#FCF9F6] border-b border-[#EBE3DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-5 h-5 text-[#8E5364]" />
                <h3 className="font-bold text-stone-900 text-sm sm:text-base">
                  {editingCohortId ? 'تعديل بيانات الدورة القادمة' : 'فتح دورة قادمة جديدة'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCohortModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCohort} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  اسم الدورة القادمة *
                </label>
                <input
                  type="text"
                  required
                  value={cohortName}
                  onChange={e => setCohortName(e.target.value)}
                  placeholder="مثال: دورة رمضان ١٤٤٨هـ"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD3C9] text-sm focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    تاريخ البداية (هجري)
                  </label>
                  <input
                    type="text"
                    value={cohortStartHijri}
                    onChange={e => setCohortStartHijri(e.target.value)}
                    placeholder="١ رمضان ١٤٤٨هـ"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    تاريخ النهاية (هجري)
                  </label>
                  <input
                    type="text"
                    value={cohortEndHijri}
                    onChange={e => setCohortEndHijri(e.target.value)}
                    placeholder="٢٩ رمضان ١٤٤٨هـ"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  رسوم التسجيل المعتمدة (﷼)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cohortPrice}
                  onChange={e => setCohortPrice(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#DFD3C9] text-sm focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    أيقونة الدورة
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {COHORT_ICONS.map(ic => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setCohortIcon(ic)}
                        className={`w-8 h-8 rounded-lg border text-base flex items-center justify-center transition cursor-pointer ${
                          cohortIcon === ic
                            ? 'bg-[#8E5364]/15 border-[#8E5364] scale-105'
                            : 'bg-[#FCF9F6] border-[#E8DFD8] hover:bg-stone-100'
                        }`}
                      >
                        {ic}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    اللون المميز
                  </label>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    {COHORT_ACCENTS.map(acc => (
                      <button
                        key={acc.color}
                        type="button"
                        title={acc.label}
                        onClick={() => setCohortColor(acc.color)}
                        className={`w-7 h-7 rounded-full border-2 transition cursor-pointer ${
                          cohortColor === acc.color
                            ? 'border-stone-900 scale-110 shadow-xs'
                            : 'border-white shadow-2xs'
                        }`}
                        style={{ backgroundColor: acc.color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  ملاحظات تحضيرية (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={cohortNotes}
                  onChange={e => setCohortNotes(e.target.value)}
                  placeholder="أي تفاصيل أو ضوابط تخص التسجيل المبكر لهذه الدورة..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1E9E2]">
                <button
                  type="button"
                  onClick={() => setCohortModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {editingCohortId ? 'حفظ التعديلات' : 'إنشاء الدورة القادمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add / Edit Pre-Registered Student */}
      {studentModalOpen && selectedCohort && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-[#FCF9F6] border-b border-[#EBE3DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#8E5364]" />
                <h3 className="font-bold text-stone-900 text-sm sm:text-base">
                  {editingStudentId ? 'تعديل بيانات المسجلة' : 'تسجيل طالبة مستجدة'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePreStudent} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  اسم الطالبة *
                </label>
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={e => setStName(e.target.value)}
                  placeholder="الاسم الثلاثي"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#DFD3C9] text-sm focus:outline-none focus:ring-2 focus:ring-[#8E5364]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    رقم الجوال
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={stPhone}
                    onChange={e => setStPhone(e.target.value)}
                    placeholder="05XXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    الرفيقة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={stPartner}
                    onChange={e => setStPartner(e.target.value)}
                    placeholder="اسم الرفيقة"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    الحلقة المستهدفة
                  </label>
                  <select
                    value={stCircleId}
                    onChange={e => setStCircleId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs font-semibold bg-white focus:outline-none"
                  >
                    {trackActiveCircles.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    حالة السداد
                  </label>
                  <select
                    value={stPaymentStatus}
                    onChange={e =>
                      setStPaymentStatus(e.target.value as UpcomingCohortPaymentStatus)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs font-semibold bg-white focus:outline-none"
                  >
                    <option value="paid">مسددة</option>
                    <option value="pending">غير مسددة</option>
                    <option value="exempt">معفاة</option>
                    <option value="cancelled_before_start">ملغاة قبل البدء</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  ملاحظات
                </label>
                <textarea
                  rows={2}
                  value={stNotes}
                  onChange={e => setStNotes(e.target.value)}
                  placeholder="ملاحظات إضافية عن الطالبة..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DFD3C9] text-xs focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1E9E2]">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {editingStudentId ? 'حفظ التغييرات' : 'تسجيل الطالبة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Roll Over Continuing Students */}
      {rolloverModalOpen && selectedCohort && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-[#FCF9F6] border-b border-[#EBE3DC] flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-stone-900 text-sm sm:text-base">
                  ترحيل طالبات مستمرات من الدورة الحالية
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  تبقى الطالبات نشطات في حلقاتهن الحالية وتُنسخ أسماؤهن إلى «{selectedCohort.name}» بصفة مستمرة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRolloverModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[#F1E9E2] space-y-3 bg-[#FAF8F6] shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={rolloverSearch}
                    onChange={e => setRolloverSearch(e.target.value)}
                    placeholder="ابحثي باسم الطالبة أو جوالها..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl bg-white border border-[#DFD3C9] text-xs focus:outline-none"
                  />
                </div>
                <select
                  value={rolloverCircleFilter}
                  onChange={e => setRolloverCircleFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white border border-[#DFD3C9] text-xs font-semibold text-stone-700 focus:outline-none"
                >
                  <option value="all">جميع حلقات المسار الحالية</option>
                  {trackActiveCircles.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">
                    الحلقة المستهدفة في الدورة القادمة
                  </label>
                  <select
                    value={rolloverTargetCircleOverride}
                    onChange={e => setRolloverTargetCircleOverride(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD3C9] text-xs font-semibold text-stone-700 focus:outline-none"
                  >
                    <option value="keep">إبقاء كل طالبة على حلقتها الحالية</option>
                    {trackActiveCircles.map(c => (
                      <option key={c.id} value={c.id}>
                        نقل المختارات إلى: {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">
                    حالة السداد الافتراضية للمرحّلات
                  </label>
                  <select
                    value={rolloverPaymentStatus}
                    onChange={e =>
                      setRolloverPaymentStatus(e.target.value as UpcomingCohortPaymentStatus)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD3C9] text-xs font-semibold text-stone-700 focus:outline-none"
                  >
                    <option value="pending">غير مسددة (افتراضي)</option>
                    <option value="paid">مسددة</option>
                    <option value="exempt">معفاة</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="font-bold text-stone-700">
                  تم تحديد {toArabicDigits(rolloverSelectedIds.size)} طالبة
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllAvailableRollover}
                    className="text-[#8E5364] hover:underline font-bold cursor-pointer"
                  >
                    تحديد الكل المتاح
                  </button>
                  <span className="text-stone-300">|</span>
                  <button
                    type="button"
                    onClick={() => setRolloverSelectedIds(new Set())}
                    className="text-stone-500 hover:underline font-bold cursor-pointer"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {rolloverCandidates.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-500">
                  لا توجد طالبات نشطات مطابِقات في هذا المسار.
                </div>
              ) : (
                rolloverCandidates.map(s => {
                  const alreadyIn = isStudentAlreadyInCohort(s);
                  const checked = rolloverSelectedIds.has(s.id);
                  const currentCircleName = circleMap.get(s.circleId)?.name || 'حلقة غير محددة';
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
                        alreadyIn
                          ? 'bg-stone-50 border-stone-200 opacity-65 cursor-not-allowed'
                          : checked
                          ? 'bg-[#8E5364]/8 border-[#8E5364]/40 cursor-pointer'
                          : 'bg-white border-[#EAE0D8] hover:bg-[#FCF9F6] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={alreadyIn}
                          checked={alreadyIn || checked}
                          onChange={() => toggleRolloverStudent(s)}
                          className="w-4 h-4 accent-[#8E5364] rounded"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-900 truncate privacy-student-name">
                            {s.name}
                          </div>
                          <div className="text-[11px] text-stone-500 flex items-center gap-2 mt-0.5">
                            <span>{currentCircleName}</span>
                            {s.phone && <span dir="ltr">{s.phone}</span>}
                          </div>
                        </div>
                      </div>

                      {alreadyIn ? (
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          مسجلة مسبقاً
                        </span>
                      ) : checked ? (
                        <Check className="w-4 h-4 text-[#8E5364] shrink-0" />
                      ) : null}
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 bg-[#FCF9F6] border-t border-[#EBE3DC] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRolloverModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={rolloverSelectedIds.size === 0}
                onClick={handleConfirmRollover}
                className="px-5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#7A4453] disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                ترحيل ({toArabicDigits(rolloverSelectedIds.size)}) طالبة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Launch Confirmation */}
      {launchConfirmOpen && selectedCohort && (
        <div className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-[#FAF5F2] border-b border-[#EBE3DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Rocket className="w-5 h-5 text-[#9A5643]" />
                <h3 className="font-bold text-stone-900 text-sm sm:text-base">
                  تأكيد تفعيل الدورة وانطلاق الدراسة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !isLaunching && setLaunchConfirmOpen(false)}
                className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs sm:text-sm text-stone-700">
              <p className="leading-relaxed">
                هل أنتِ متأكدة من اعتماد وانطلاق <strong className="text-stone-900">«{selectedCohort.name}»</strong>؟ عند التفعيل سيتم الآتي بشكل آلي ومنظم:
              </p>
              <div className="bg-[#FCF9F6] border border-[#E8DFD8] rounded-2xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>إنشاء ملفات للطالبات المستجدات:</span>
                  <strong className="text-[#8E5364] tabular-nums">
                    {toArabicDigits(cohortStats.newCount)} طالبة
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>تفعيل وتوجيه الطالبات المستمرات:</span>
                  <strong className="text-[#3F6B58] tabular-nums">
                    {toArabicDigits(cohortStats.continuingCount)} طالبة
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>إصدار سجلات اشتراك بحالات السداد المسجلة:</span>
                  <strong className="text-stone-900 tabular-nums">
                    {toArabicDigits(cohortStats.total)} سجل
                  </strong>
                </div>
                {cohortStats.cancelledCount > 0 && (
                  <div className="flex items-center justify-between text-rose-700">
                    <span>مستبعدات (ملغاة قبل البدء):</span>
                    <strong className="tabular-nums">
                      {toArabicDigits(cohortStats.cancelledCount)}
                    </strong>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-stone-500 leading-relaxed">
                تبقى كافة الدفعات المؤرشفة والسجلات التاريخية السابقة محفوظة دون أي مساس، وتبدأ الطالبات بالظهور في سجل الحضور والحفظ فوراً.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1E9E2]">
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={() => setLaunchConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={handleLaunchCohort}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#9A5643] hover:bg-[#7B3F30] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>{isLaunching ? 'جاري التفعيل...' : 'اعتماد وانطلاق الدورة'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Delete Cohort Confirmation */}
      {deleteCohortTarget && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-bold text-stone-900 text-sm">حذف الدورة القادمة</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              هل تريدين حذف مسودة <strong>«{deleteCohortTarget.name}»</strong>؟ لن تتأثر أي بيانات نشطة أو مؤرشفة حالية.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteCohortTarget(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteCohort}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Delete Pre-Registered Student Confirmation */}
      {deleteStudentTarget && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#E8DFD8] shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-bold text-stone-900 text-sm">إزالة طالبة من الدورة القادمة</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              سيتم إزالة <strong>«{deleteStudentTarget.name}»</strong> من قائمة التسجيل المبكر لهذه الدورة فقط دون مساس بملفها الحالي.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteStudentTarget(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleRemovePreStudent}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                إزالة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
