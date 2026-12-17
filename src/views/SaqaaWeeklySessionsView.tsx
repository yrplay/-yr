import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Circle,
  isSaqaaTrack,
  SaqaaWeeklyAttendanceStatus,
  SaqaaWeeklySessionRecord,
  Student
} from '../types';
import {
  getTrackScopedCircles,
  getTrackScopedStudents,
  normalizeActiveTrackId
} from '../services/trackScope';
import {
  formatHijriDate,
  formatHijriShort,
  getStudyWeekInfo,
  HijriDateNavigationBar,
  shiftHijriDay
} from '../utils/hijriDate';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  History,
  MessageCircle,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle
} from 'lucide-react';
import { SaqaaWarningModal, SaqaaWarningModalTarget } from '../components/SaqaaWarningModal';

interface RecitationModalForm {
  surahOrPortion: string;
  pagesCount: string;
  evaluationGrade: string;
  notes: string;
}

const ATTENDANCE_OPTIONS: Array<{
  value: 'present' | 'absent_excused' | 'absent_unexcused';
  label: string;
  activeClass: string;
  idleClass: string;
}> = [
  {
    value: 'present',
    label: 'حضرت وسمّعت',
    activeClass: 'bg-[#2D5A43] text-white border-[#2D5A43] shadow-xs',
    idleClass: 'bg-[#FAF6F2] hover:bg-emerald-50 text-stone-700 hover:text-emerald-800 border-[#E2D5CC]'
  },
  {
    value: 'absent_excused',
    label: 'غائبة بعذر',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-xs',
    idleClass: 'bg-[#FAF6F2] hover:bg-amber-50 text-stone-700 hover:text-amber-800 border-[#E2D5CC]'
  },
  {
    value: 'absent_unexcused',
    label: 'غائبة بدون عذر',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    idleClass: 'bg-[#FAF6F2] hover:bg-rose-50 text-stone-700 hover:text-rose-700 border-[#E2D5CC]'
  }
];

const hasMeaningfulSessionContent = (rec?: SaqaaWeeklySessionRecord | null): boolean => {
  if (!rec) return false;
  const hasStatus = Boolean(rec.attendanceStatus && rec.attendanceStatus !== 'unrecorded');
  const hasPortion = Boolean((rec.surahOrPortion || '').trim());
  const hasPages = (Number(rec.pagesCount) || 0) > 0;
  const hasNotes = Boolean((rec.notes || '').trim());
  return hasStatus || hasPortion || hasPages || hasNotes;
};

const getEffectiveStatus = (
  rec?: SaqaaWeeklySessionRecord | null
): 'present' | 'absent_excused' | 'absent_unexcused' | null => {
  if (!rec || !rec.attendanceStatus || rec.attendanceStatus === 'unrecorded') return null;
  if (
    rec.attendanceStatus === 'present' ||
    rec.attendanceStatus === 'absent_excused' ||
    rec.attendanceStatus === 'absent_unexcused'
  ) {
    return rec.attendanceStatus;
  }
  return null;
};

export const SaqaaWeeklySessionsView: React.FC<{
  onSelectStudent?: (studentId: string) => void;
}> = ({ onSelectStudent }) => {
  const {
    tracks,
    circles,
    students,
    studentPlans,
    settings,
    selectedTrackId,
    selectedDate,
    setSelectedDate,
    currentUser,
    updateSettings,
    showToast,
    isPrivacyMode
  } = useApp();

  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const latestSessionsRef = useRef<SaqaaWeeklySessionRecord[]>(
    Array.isArray(settings?.saqaaWeeklySessions) ? settings!.saqaaWeeklySessions : []
  );
  useEffect(() => {
    latestSessionsRef.current = Array.isArray(settings?.saqaaWeeklySessions)
      ? settings!.saqaaWeeklySessions
      : [];
  }, [settings?.saqaaWeeklySessions]);

  const activeTrackId = useMemo(() => {
    const normalized = normalizeActiveTrackId(selectedTrackId);
    const selected = normalized ? tracks.find(t => t.id === normalized) : null;
    if (selected && isSaqaaTrack(selected)) return selected.id;
    return tracks.find(t => isSaqaaTrack(t) && !t.isArchived)?.id || tracks.find(t => isSaqaaTrack(t))?.id || normalized;
  }, [tracks, selectedTrackId]);

  const saqaaTrack = useMemo(
    () => (activeTrackId ? tracks.find(t => t.id === activeTrackId) || null : null),
    [tracks, activeTrackId]
  );

  const saqaaCircles = useMemo<Circle[]>(
    () =>
      getTrackScopedCircles({
        circles,
        tracks,
        activeTrackId,
        settings
      }),
    [circles, tracks, activeTrackId, settings]
  );

  const saqaaStudents = useMemo<Student[]>(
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

  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [recitationModalStudent, setRecitationModalStudent] = useState<Student | null>(null);
  const [recitationForm, setRecitationForm] = useState<RecitationModalForm>({
    surahOrPortion: '',
    pagesCount: '',
    evaluationGrade: '10',
    notes: ''
  });
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [warningModalTarget, setWarningModalTarget] = useState<SaqaaWarningModalTarget | null>(null);

  useEffect(() => {
    if (selectedGroupFilter !== 'all' && !saqaaCircles.some(c => c.id === selectedGroupFilter)) {
      setSelectedGroupFilter('all');
    }
  }, [saqaaCircles, selectedGroupFilter]);

  const weekInfo = useMemo(() => getStudyWeekInfo(selectedDate), [selectedDate]);
  const weekKey = weekInfo.weekStartSundayISO;

  const allSessions = useMemo<SaqaaWeeklySessionRecord[]>(() => {
    const raw = Array.isArray(settings?.saqaaWeeklySessions) ? settings!.saqaaWeeklySessions : [];
    const circleIds = new Set(saqaaCircles.map(c => c.id));
    const studentIds = new Set(saqaaStudents.map(s => s.id));
    return raw.filter(
      rec =>
        rec &&
        ((activeTrackId && rec.trackId === activeTrackId) ||
          circleIds.has(rec.circleId) ||
          studentIds.has(rec.studentId))
    );
  }, [settings?.saqaaWeeklySessions, saqaaCircles, saqaaStudents, activeTrackId]);

  const currentWeekSessionByStudent = useMemo(() => {
    const map = new Map<string, SaqaaWeeklySessionRecord>();
    allSessions.forEach(rec => {
      if (rec.weekKey === weekKey) {
        const existing = map.get(rec.studentId);
        if (!existing || (Date.parse(rec.updatedAt || '') || 0) >= (Date.parse(existing.updatedAt || '') || 0)) {
          map.set(rec.studentId, rec);
        }
      }
    });
    return map;
  }, [allSessions, weekKey]);

  const circleById = useMemo(() => new Map(saqaaCircles.map(c => [c.id, c])), [saqaaCircles]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return saqaaStudents
      .filter(st => {
        if (selectedGroupFilter !== 'all' && st.circleId !== selectedGroupFilter) return false;
        if (!q) return true;
        const circleName = circleById.get(st.circleId)?.name || '';
        return (
          st.name.toLowerCase().includes(q) ||
          (st.code || '').toLowerCase().includes(q) ||
          circleName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [saqaaStudents, selectedGroupFilter, searchQuery, circleById]);

  const upsertStudentWeekRecord = async (nextRecord: SaqaaWeeklySessionRecord) => {
    const baseList = Array.isArray(latestSessionsRef.current) ? latestSessionsRef.current : [];
    const nextList = [
      nextRecord,
      ...baseList.filter(
        item => !(item.studentId === nextRecord.studentId && item.weekKey === nextRecord.weekKey) && item.id !== nextRecord.id
      )
    ];
    latestSessionsRef.current = nextList;
    await updateSettings({ saqaaWeeklySessions: nextList }, true);
  };

  const buildBaseRecord = (
    st: Student,
    existing: SaqaaWeeklySessionRecord | undefined,
    overrides: Partial<SaqaaWeeklySessionRecord>
  ): SaqaaWeeklySessionRecord => {
    const circle = saqaaCircles.find(c => c.id === st.circleId);
    return {
      id: existing?.id || `saqaa-ws_${st.id}_${weekKey}`,
      trackId: activeTrackId || st.trackId || circle?.trackId || 't-saqaa',
      circleId: st.circleId || existing?.circleId || '',
      studentId: st.id,
      date: selectedDate,
      hijriDateLabel: formatHijriShort(selectedDate),
      weekKey,
      weekLabel: weekInfo.weekLabelArabic,
      surahOrPortion: existing?.surahOrPortion || '',
      pagesCount: existing?.pagesCount ?? 0,
      evaluationGrade: existing?.evaluationGrade ?? 0,
      attendanceStatus: existing?.attendanceStatus ?? 'unrecorded',
      notes: existing?.notes || '',
      recordedBy: currentUser?.name || 'معلمة المجموعة',
      updatedAt: new Date().toISOString(),
      ...overrides
    };
  };

  const handleToggleAttendanceStatus = async (
    st: Student,
    targetStatus: 'present' | 'absent_excused' | 'absent_unexcused'
  ) => {
    const existing = currentWeekSessionByStudent.get(st.id);
    const prevEffectiveStatus = getEffectiveStatus(existing);
    const prevSnapshot: SaqaaWeeklySessionRecord | null = existing ? { ...existing } : null;
    const isDeselecting = prevEffectiveStatus === targetStatus;
    const nextStatus: SaqaaWeeklyAttendanceStatus = isDeselecting ? 'unrecorded' : targetStatus;

    const statusLabel = isDeselecting
      ? 'غير مرصود'
      : ATTENDANCE_OPTIONS.find(o => o.value === targetStatus)?.label || targetStatus;

    setSavingStudentId(st.id);
    try {
      const nextRecord = buildBaseRecord(st, existing, {
        attendanceStatus: nextStatus,
        evaluationGrade:
          nextStatus === 'absent_unexcused' && !existing?.surahOrPortion?.trim() && !(existing?.pagesCount || 0)
            ? 0
            : existing?.evaluationGrade ?? (nextStatus === 'present' ? 10 : 0),
        updatedAt: new Date().toISOString()
      });

      await upsertStudentWeekRecord(nextRecord);

      showToast(`تم تحديث حالة ${st.name} إلى ${statusLabel}`, 'success', 5000, {
        label: 'تراجع',
        onClick: async () => {
          try {
            const restoreRecord: SaqaaWeeklySessionRecord = prevSnapshot
              ? {
                  ...prevSnapshot,
                  updatedAt: new Date().toISOString()
                }
              : buildBaseRecord(st, nextRecord, {
                  attendanceStatus: 'unrecorded',
                  surahOrPortion: '',
                  pagesCount: 0,
                  evaluationGrade: 0,
                  notes: '',
                  updatedAt: new Date().toISOString()
                });
            await upsertStudentWeekRecord(restoreRecord);
            showToast(`تم التراجع واستعادة الحالة السابقة للطالبة «${st.name}»`, 'info', 3000);
          } catch {
            showToast('تعذر التراجع عن التحديث حالياً', 'error');
          }
        }
      });
    } catch {
      showToast('تعذر تحديث حالة الجلسة الأسبوعية حالياً، يرجى المحاولة مجدداً', 'error');
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleOpenRecitationModal = (st: Student) => {
    const saved = currentWeekSessionByStudent.get(st.id);
    setRecitationForm({
      surahOrPortion: saved?.surahOrPortion || '',
      pagesCount: saved?.pagesCount !== undefined && saved.pagesCount > 0 ? String(saved.pagesCount) : '',
      evaluationGrade:
        saved?.evaluationGrade !== undefined && hasMeaningfulSessionContent(saved)
          ? String(saved.evaluationGrade)
          : '10',
      notes: saved?.notes || ''
    });
    setRecitationModalStudent(st);
  };

  const handleSaveRecitationModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recitationModalStudent) return;
    setIsSavingModal(true);
    try {
      const st = recitationModalStudent;
      const existing = currentWeekSessionByStudent.get(st.id);
      const currentStatus = getEffectiveStatus(existing);
      const parsedPages = Math.max(0, Number(recitationForm.pagesCount) || 0);
      const parsedGrade = Math.min(
        10,
        Math.max(0, Number(recitationForm.evaluationGrade === '' ? 10 : recitationForm.evaluationGrade) || 0)
      );
      const resolvedStatus: SaqaaWeeklyAttendanceStatus = currentStatus || 'present';

      const nextRecord = buildBaseRecord(st, existing, {
        surahOrPortion: recitationForm.surahOrPortion.trim(),
        pagesCount: parsedPages,
        evaluationGrade: parsedGrade,
        attendanceStatus: resolvedStatus,
        notes: recitationForm.notes.trim(),
        updatedAt: new Date().toISOString()
      });

      await upsertStudentWeekRecord(nextRecord);
      setRecitationModalStudent(null);
      showToast(`تم حفظ التسميع الأسبوعي للطالبة «${st.name}» بنجاح ✓`);
    } catch {
      showToast('تعذر حفظ التسميع الأسبوعي حالياً، يرجى المحاولة مجدداً', 'error');
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleDeleteSessionRecord = async (recordId: string) => {
    try {
      const baseList = Array.isArray(latestSessionsRef.current) ? latestSessionsRef.current : [];
      const target = baseList.find(item => item.id === recordId);
      const nextList = target
        ? baseList.map(item =>
            item.id === recordId
              ? {
                  ...item,
                  attendanceStatus: 'unrecorded' as const,
                  surahOrPortion: '',
                  pagesCount: 0,
                  evaluationGrade: 0,
                  notes: '',
                  updatedAt: new Date().toISOString()
                }
              : item
          )
        : baseList.filter(item => item.id !== recordId);
      latestSessionsRef.current = nextList;
      await updateSettings({ saqaaWeeklySessions: nextList }, true);
      setConfirmDeleteId(null);
      showToast('تم حذف سجل الجلسة الأسبوعية بنجاح');
    } catch {
      showToast('تعذر حذف السجل حالياً', 'error');
    }
  };

  // KPI metrics scoped to current filtered group + week
  const weekStats = useMemo(() => {
    let recordedCount = 0;
    let presentCount = 0;
    let totalPages = 0;
    let gradeSum = 0;
    let gradeCount = 0;

    filteredStudents.forEach(st => {
      const saved = currentWeekSessionByStudent.get(st.id);
      if (!saved || !hasMeaningfulSessionContent(saved)) return;
      recordedCount++;
      const status = getEffectiveStatus(saved);
      if (status === 'present') presentCount++;
      totalPages += Number(saved.pagesCount) || 0;
      const hasRecitationEntry =
        Boolean((saved.surahOrPortion || '').trim()) || (Number(saved.pagesCount) || 0) > 0;
      if (
        typeof saved.evaluationGrade === 'number' &&
        status !== 'absent_unexcused' &&
        (status === 'present' || status === 'absent_excused' || hasRecitationEntry)
      ) {
        gradeSum += saved.evaluationGrade;
        gradeCount++;
      }
    });

    const avgGrade = gradeCount > 0 ? Number((gradeSum / gradeCount).toFixed(1)) : 0;
    return {
      totalStudents: filteredStudents.length,
      recordedCount,
      presentCount,
      totalPages: Number(totalPages.toFixed(1)),
      avgGrade
    };
  }, [filteredStudents, currentWeekSessionByStudent]);

  const studentHistoryRecords = useMemo(() => {
    if (!historyStudent) return [];
    return allSessions
      .filter(r => r.studentId === historyStudent.id && hasMeaningfulSessionContent(r))
      .sort((a, b) => (Date.parse(b.date || b.updatedAt || '') || 0) - (Date.parse(a.date || a.updatedAt || '') || 0));
  }, [allSessions, historyStudent]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12" dir="rtl">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-[#E8DFD8] p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#F6EFEA] border border-[#E5C3B3] flex items-center justify-center shrink-0">
            <BookOpen className="w-6 h-6 text-[#9A5643]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-stone-900 font-quran">
                الجلسات الأسبوعية — {saqaaTrack?.name || 'سقاء الغيم'}
              </h1>
              <span className="text-[11px] font-bold text-[#8E5364] bg-[#FBF4F6] border border-[#E7D4DA] px-2.5 py-0.5 rounded-lg">
                {weekInfo.weekLabelArabic}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              رصد التسميع الأسبوعي وتقييم الإتقان وحضور جلسات المجموعات بنقرة واحدة أو عبر نافذة رصد التسميع.
            </p>
          </div>
        </div>
      </div>

      {/* Controls Bar: Hijri Week Navigation + Group Filter + Search */}
      <div className="bg-white rounded-3xl border border-[#E8DFD8] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftHijriDay(selectedDate, -7))}
              className="px-3 py-2 rounded-xl bg-[#FAF7F5] hover:bg-[#F1E8E2] border border-[#E2D5CC] text-xs font-bold text-stone-700 inline-flex items-center gap-1 cursor-pointer transition"
              title="الانتقال إلى الأسبوع الهجري السابق"
            >
              <ChevronRight className="w-3.5 h-3.5 text-[#8E5364]" />
              <span>الأسبوع السابق</span>
            </button>

            <div className="min-w-[260px] flex-1 sm:flex-none">
              <HijriDateNavigationBar
                selectedDate={selectedDate}
                onChangeDate={setSelectedDate}
                compact
              />
            </div>

            <button
              type="button"
              onClick={() => setSelectedDate(shiftHijriDay(selectedDate, 7))}
              className="px-3 py-2 rounded-xl bg-[#FAF7F5] hover:bg-[#F1E8E2] border border-[#E2D5CC] text-xs font-bold text-stone-700 inline-flex items-center gap-1 cursor-pointer transition"
              title="الانتقال إلى الأسبوع الهجري التالي"
            >
              <span>الأسبوع التالي</span>
              <ChevronLeft className="w-3.5 h-3.5 text-[#8E5364]" />
            </button>
          </div>

          <div className="relative min-w-[230px] flex-1 xl:max-w-xs">
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الطالبة أو الكود..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs sm:text-sm text-stone-800 focus:outline-none focus:border-[#8E5364]"
            />
          </div>
        </div>

        {/* Group Filter Buttons */}
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-[#F2EAE3]">
          <span className="text-xs font-bold text-stone-500 ml-1">تصفية المجموعة:</span>
          <button
            type="button"
            onClick={() => setSelectedGroupFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              selectedGroupFilter === 'all'
                ? 'bg-[#8E5364] text-white border-[#8E5364] shadow-2xs'
                : 'bg-[#FAF7F5] text-stone-700 border-[#E2D5CC] hover:bg-[#F1E8E2]'
            }`}
          >
            الكل (<span className={privacyBlur}>{saqaaStudents.length}</span>)
          </button>
          {saqaaCircles.map(circle => {
            const count = saqaaStudents.filter(s => s.circleId === circle.id).length;
            const active = selectedGroupFilter === circle.id;
            return (
              <button
                key={circle.id}
                type="button"
                onClick={() => setSelectedGroupFilter(circle.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  active
                    ? 'bg-[#9A5643] text-white border-[#9A5643] shadow-2xs'
                    : 'bg-[#FAF7F5] text-stone-700 border-[#E2D5CC] hover:bg-[#F1E8E2]'
                }`}
              >
                {circle.name} (<span className={privacyBlur}>{count}</span>)
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-[#E8DFD8] shadow-2xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-stone-500">طالبات المجموعة</span>
            <Users className="w-4 h-4 text-[#8E5364]" />
          </div>
          <div className={`text-2xl font-black text-stone-900 tabular-nums ${privacyBlur}`}>
            {weekStats.totalStudents}
          </div>
          <p className="text-[11px] text-stone-400 mt-0.5">
            تم رصد <span className={privacyBlur}>{weekStats.recordedCount}</span> هذا الأسبوع
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E8DFD8] shadow-2xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-stone-500">حضرت وسمّعت</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className={`text-2xl font-black text-emerald-700 tabular-nums ${privacyBlur}`}>
            {weekStats.presentCount}
          </div>
          <p className="text-[11px] text-stone-400 mt-0.5">
            من أصل <span className={privacyBlur}>{weekStats.recordedCount}</span> جلسة مرصودة
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E8DFD8] shadow-2xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-stone-500">إجمالي الأوجه المسمّعة</span>
            <Sparkles className="w-4 h-4 text-[#9A5643]" />
          </div>
          <div className={`text-2xl font-black text-[#9A5643] tabular-nums ${privacyBlur}`}>
            {weekStats.totalPages}
          </div>
          <p className="text-[11px] text-stone-400 mt-0.5">صفحة / وجه في هذا الأسبوع</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E8DFD8] shadow-2xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-stone-500">متوسط التقييم الأسبوعي</span>
            <FileText className="w-4 h-4 text-[#8E5364]" />
          </div>
          <div className={`text-2xl font-black text-[#8E5364] tabular-nums ${privacyBlur}`}>
            {weekStats.avgGrade} <span className="text-sm font-bold text-stone-400">/ 10</span>
          </div>
          <p className="text-[11px] text-stone-400 mt-0.5">{formatHijriDate(selectedDate, { includeWeekday: true })}</p>
        </div>
      </div>

      {/* Compact Student Rows (Matching Daily Card Layout) */}
      <div className="bg-white rounded-3xl border border-[#E2D5CC] overflow-hidden shadow-xs">
        <div className="p-5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-stone-800">
              قائمة طالبات الجلسات الأسبوعية — {weekInfo.weekLabelArabic}
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              انقري على حالة الحضور لاعتمادها مباشرة أو إعادة النقر لإلغائها، واستخدمي زر «رصد التسميع» لتدوين المقرر والتقييم.
            </p>
          </div>
          <div className="text-xs text-stone-500 font-bold shrink-0">
            الإجمالي: <span className={`text-[#8E5364] tabular-nums ${privacyBlur}`}>{filteredStudents.length}</span> طالبة
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Calendar className="w-10 h-10 text-stone-300 mx-auto" />
            <h3 className="font-bold text-stone-700 text-sm">لا توجد طالبات مطابقة للبحث أو التصفية الحالية</h3>
            <p className="text-xs text-stone-500">تأكدي من اختيار المجموعة أو مسح نص البحث لعرض طالبات سقاء الغيم.</p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filteredStudents.map(st => {
              const saved = currentWeekSessionByStudent.get(st.id);
              const effectiveStatus = getEffectiveStatus(saved);
              const circle = circleById.get(st.circleId);
              const isSavingRow = savingStudentId === st.id;
              const hasPlan =
                st.planApprovalStatus === 'approved' ||
                studentPlans.some(sp => sp.studentId === st.id && sp.status === 'active');
              const hasRecitationDetails = Boolean(
                saved && ((saved.surahOrPortion || '').trim().length > 0 || (Number(saved.pagesCount) || 0) > 0)
              );
              const weeklyUnexcusedCount = allSessions.filter(
                rec => rec.studentId === st.id && rec.attendanceStatus === 'absent_unexcused'
              ).length;
              const hasWeeklyDismissalAlert = weeklyUnexcusedCount >= 1;

              return (
                <div
                  key={st.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-stone-50/60 transition"
                >
                  {/* Right Side: Avatar + Name + Group/Code + Plan Status + Recitation Summary */}
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectStudent?.(st.id)}
                      className="w-10 h-10 rounded-2xl bg-[#FAF7F5] border border-[#E5D7CC] flex items-center justify-center font-bold text-sm text-[#8E5364] hover:bg-[#8E5364] hover:text-white transition shadow-2xs shrink-0 cursor-pointer"
                      title="فتح ملف الإنجاز للطالبة"
                    >
                      <span className="privacy-student-name">{st.name.charAt(0)}</span>
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectStudent?.(st.id)}
                          className="font-bold text-stone-900 text-sm hover:text-[#8E5364] transition cursor-pointer flex items-center gap-1"
                        >
                          <span className="privacy-student-name">{st.name}</span>
                          <FileText className="w-3.5 h-3.5 text-stone-400 opacity-70" />
                        </button>

                        <span className="text-[11px] font-medium text-stone-500 flex items-center gap-1">
                          <span>{circle?.name || 'سقاء الغيم'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono privacy-phone">{st.code}</span>
                        </span>

                        {st.dailyMemorizationTarget && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF6F2] text-theme-primary border border-[#E2D5CC] text-[10px] font-bold">
                            {st.dailyMemorizationTarget === 'full_page' ? 'صفحة كاملة يومياً' : 'نصف صفحة يومياً'}
                          </span>
                        )}

                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                            hasPlan
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {hasPlan ? 'الخطة محدثة' : 'بانتظار خطة الطالبة'}
                        </span>

                        {hasWeeklyDismissalAlert && (
                          <span
                            className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-300 text-[10px] font-bold inline-flex items-center gap-1"
                            title={
                              weeklyUnexcusedCount > 1
                                ? `عدد مرات الغياب بدون عذر في الجلسات الأسبوعية: ${weeklyUnexcusedCount}`
                                : 'غياب جلسة أسبوعية بدون عذر'
                            }
                          >
                            <span>🚨 تنبيه استبعاد (غياب جلسة أسبوعية بدون عذر)</span>
                          </span>
                        )}
                      </div>

                      {hasRecitationDetails && saved ? (
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-stone-600">
                          <span className="font-semibold text-[#8E5364] truncate max-w-xs">
                            {saved.surahOrPortion || 'تسميع أسبوعي'}
                          </span>
                          <span aria-hidden="true" className="text-stone-300">·</span>
                          <span className={`font-bold text-[#9A5643] tabular-nums ${privacyBlur}`}>
                            {saved.pagesCount} وجه
                          </span>
                          <span aria-hidden="true" className="text-stone-300">·</span>
                          <span className={`font-bold text-emerald-700 tabular-nums ${privacyBlur}`}>
                            التقييم {saved.evaluationGrade}/10
                          </span>
                          {saved.notes && (
                            <>
                              <span aria-hidden="true" className="text-stone-300">·</span>
                              <span className="text-stone-400 truncate max-w-[200px]">{saved.notes}</span>
                            </>
                          )}
                        </div>
                      ) : saved?.hijriDateLabel && effectiveStatus ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-stone-400 mt-1">
                          <Clock className="w-3 h-3" />
                          <span>تم الرصد بتاريخ {saved.hijriDateLabel} — بانتظار تدوين مقدار التسميع</span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Left Side: Quick Status Pills + رصد التسميع Button + رسالة تنبيه + History Icon */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ATTENDANCE_OPTIONS.map(opt => {
                        const isActive = effectiveStatus === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isSavingRow}
                            onClick={() => handleToggleAttendanceStatus(st, opt.value)}
                            title={
                              isActive
                                ? `انقري لإلغاء تحديد «${opt.label}»`
                                : `تحديد حالة الطالبة: ${opt.label}`
                            }
                            className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold border transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0 disabled:opacity-50 ${
                              isActive ? opt.activeClass : opt.idleClass
                            }`}
                          >
                            {opt.value === 'present' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : opt.value === 'absent_excused' ? (
                              <AlertCircle className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {hasWeeklyDismissalAlert && (
                      <button
                        type="button"
                        onClick={() =>
                          setWarningModalTarget({
                            studentId: st.id,
                            studentName: st.name,
                            circleName: circle?.name || 'سقاء الغيم',
                            phone: st.phone,
                            badgeText: '🚨 تنبيه استبعاد (غياب جلسة أسبوعية بدون عذر)',
                            severity: 'weekly_dismissal',
                            reasonText:
                              weeklyUnexcusedCount === 1
                                ? 'غياب جلسة التسميع الأسبوعية بدون عذر'
                                : `غياب ${weeklyUnexcusedCount} جلسات أسبوعية بدون عذر`
                          })
                        }
                        className="h-9 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>رسالة تنبيه</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenRecitationModal(st)}
                      className="h-9 px-3.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>رصد التسميع</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHistoryStudent(st)}
                      className="w-9 h-9 rounded-xl bg-[#FAF6F2] hover:bg-[#F1E8E2] text-[#8E5364] border border-[#E2D5CC] inline-flex items-center justify-center transition cursor-pointer shrink-0"
                      title="السجل السابق"
                      aria-label="السجل السابق"
                    >
                      <History className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recitation Entry Modal */}
      {recitationModalStudent && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRecitationModalStudent(null)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E8DFD8] max-w-lg w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            <div className="px-6 py-4 bg-[#FAF6F3] border-b border-[#E8DFD8] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#8E5364] text-white flex items-center justify-center font-bold text-sm shrink-0">
                  <span className="privacy-student-name">{recitationModalStudent.name.charAt(0)}</span>
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-base font-quran">
                    رصد التسميع الأسبوعي — <span className="privacy-student-name">{recitationModalStudent.name}</span>
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {circleById.get(recitationModalStudent.circleId)?.name || 'سقاء الغيم'} · {weekInfo.weekLabelArabic}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecitationModalStudent(null)}
                className="p-2 rounded-xl text-stone-500 hover:bg-stone-200/70 transition cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecitationModal} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  مقدار التسميع (السور / الأجزاء)
                </label>
                <input
                  type="text"
                  value={recitationForm.surahOrPortion}
                  onChange={e => setRecitationForm(prev => ({ ...prev, surahOrPortion: e.target.value }))}
                  placeholder="مثال: سورة آل عمران (١ - ٧٥)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs sm:text-sm text-stone-800 focus:outline-none focus:border-[#8E5364]"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    عدد الأوجه / الصفحات
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={recitationForm.pagesCount}
                    onChange={e => setRecitationForm(prev => ({ ...prev, pagesCount: e.target.value }))}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs sm:text-sm text-stone-800 focus:outline-none focus:border-[#8E5364] tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    التقييم الأسبوعي (من 10)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.5"
                    value={recitationForm.evaluationGrade}
                    onChange={e => setRecitationForm(prev => ({ ...prev, evaluationGrade: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs sm:text-sm text-stone-800 font-bold focus:outline-none focus:border-[#8E5364] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  ملاحظات المعلمة
                </label>
                <textarea
                  rows={3}
                  value={recitationForm.notes}
                  onChange={e => setRecitationForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="ملاحظة مختصرة عن الأداء والتلاوة..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs sm:text-sm text-stone-800 focus:outline-none focus:border-[#8E5364]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setRecitationModalStudent(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingModal}
                  className="px-5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744050] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingModal ? 'جارٍ الحفظ...' : 'حفظ'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Weekly History Modal */}
      {historyStudent && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            setHistoryStudent(null);
            setConfirmDeleteId(null);
          }}
        >
          <div
            className="bg-white rounded-3xl border border-[#E8DFD8] max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            <div className="px-6 py-4 bg-[#FAF6F3] border-b border-[#E8DFD8] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-stone-900 text-base font-quran">
                  سجل الجلسات الأسبوعية — {historyStudent.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {circleById.get(historyStudent.circleId)?.name || 'سقاء الغيم'} · إجمالي الجلسات: {studentHistoryRecords.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHistoryStudent(null);
                  setConfirmDeleteId(null);
                }}
                className="p-2 rounded-xl text-stone-500 hover:bg-stone-200/70 transition cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {studentHistoryRecords.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-500">
                  لا توجد جلسات أسبوعية مسجلة لهذه الطالبة حتى الآن.
                </div>
              ) : (
                studentHistoryRecords.map(rec => {
                  const status = getEffectiveStatus(rec);
                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-2xl border border-[#E8DFD8] bg-[#FCFAF8] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[#8E5364]">
                            {rec.weekLabel || rec.hijriDateLabel || rec.date}
                          </span>
                          <span className="text-[11px] text-stone-400">({rec.hijriDateLabel || formatHijriShort(rec.date)})</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                              status === 'present'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : status === 'absent_excused'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : status === 'absent_unexcused'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-stone-100 text-stone-600 border-stone-200'
                            }`}
                          >
                            {status === 'present'
                              ? 'حضرت وسمّعت'
                              : status === 'absent_excused'
                              ? 'غائبة بعذر'
                              : status === 'absent_unexcused'
                              ? 'غائبة بدون عذر'
                              : 'غير مرصود'}
                          </span>
                          {confirmDeleteId === rec.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSessionRecord(rec.id)}
                                className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded-lg bg-stone-200 text-stone-700 text-[10px] font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1 text-stone-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                              title="حذف السجل"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-stone-700">
                        <div>
                          <span className="text-stone-400">المسمّع: </span>
                          <strong className="text-stone-900">{rec.surahOrPortion || '—'}</strong>
                        </div>
                        <div>
                          <span className="text-stone-400">الأوجه: </span>
                          <strong className={`text-[#9A5643] tabular-nums ${privacyBlur}`}>{rec.pagesCount} وجه</strong>
                        </div>
                        <div>
                          <span className="text-stone-400">التقييم: </span>
                          <strong className={`text-emerald-700 tabular-nums ${privacyBlur}`}>{rec.evaluationGrade} / 10</strong>
                        </div>
                      </div>

                      {rec.notes && (
                        <p className="text-[11px] text-stone-600 bg-white px-2.5 py-1.5 rounded-xl border border-[#ECE4DD]">
                          {rec.notes}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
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
