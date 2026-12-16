import React, { useEffect, useMemo, useState } from 'react';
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
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';

interface RowDraft {
  surahOrPortion: string;
  pagesCount: string;
  evaluationGrade: string;
  attendanceStatus: SaqaaWeeklyAttendanceStatus;
  notes: string;
}

const ATTENDANCE_OPTIONS: Array<{
  value: SaqaaWeeklyAttendanceStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'present',
    label: 'حاضرة',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
  },
  {
    value: 'absent_unexcused',
    label: 'غائبة',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-2xs'
  },
  {
    value: 'absent_excused',
    label: 'معتذرة',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-2xs'
  }
];

export const SaqaaWeeklySessionsView: React.FC<{
  onSelectStudent?: (studentId: string) => void;
}> = ({ onSelectStudent }) => {
  const {
    tracks,
    circles,
    students,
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
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [dirtyStudentIds, setDirtyStudentIds] = useState<Record<string, boolean>>({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  // Reset unsaved drafts when switching Hijri week
  useEffect(() => {
    setDrafts({});
    setDirtyStudentIds({});
  }, [weekKey]);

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

  const getRowDraft = (st: Student): RowDraft => {
    if (drafts[st.id]) return drafts[st.id];
    const saved = currentWeekSessionByStudent.get(st.id);
    if (saved) {
      return {
        surahOrPortion: saved.surahOrPortion || '',
        pagesCount: saved.pagesCount !== undefined ? String(saved.pagesCount) : '',
        evaluationGrade: saved.evaluationGrade !== undefined ? String(saved.evaluationGrade) : '10',
        attendanceStatus: saved.attendanceStatus || 'present',
        notes: saved.notes || ''
      };
    }
    return {
      surahOrPortion: '',
      pagesCount: '',
      evaluationGrade: '10',
      attendanceStatus: 'present',
      notes: ''
    };
  };

  const updateRowDraft = (st: Student, patch: Partial<RowDraft>) => {
    const base = getRowDraft(st);
    setDrafts(prev => ({
      ...prev,
      [st.id]: { ...base, ...patch }
    }));
    setDirtyStudentIds(prev => ({ ...prev, [st.id]: true }));
  };

  const buildSessionPayload = (st: Student, draft: RowDraft, nowIso: string): SaqaaWeeklySessionRecord => {
    const existing = currentWeekSessionByStudent.get(st.id);
    const parsedPages = Math.max(0, Number(draft.pagesCount) || 0);
    const parsedGrade = Math.min(10, Math.max(0, Number(draft.evaluationGrade === '' ? 10 : draft.evaluationGrade) || 0));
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
      surahOrPortion: draft.surahOrPortion.trim(),
      pagesCount: parsedPages,
      evaluationGrade: draft.attendanceStatus === 'absent_unexcused' && draft.evaluationGrade === '' ? 0 : parsedGrade,
      attendanceStatus: draft.attendanceStatus,
      notes: draft.notes.trim(),
      recordedBy: currentUser?.name || 'معلمة المجموعة',
      updatedAt: nowIso
    };
  };

  const handleSaveSingleRow = async (st: Student) => {
    setSavingStudentId(st.id);
    try {
      const nowIso = new Date().toISOString();
      const draft = getRowDraft(st);
      const record = buildSessionPayload(st, draft, nowIso);
      const baseList = Array.isArray(settings?.saqaaWeeklySessions) ? settings!.saqaaWeeklySessions : [];
      const nextList = [
        record,
        ...baseList.filter(
          item => !(item.studentId === st.id && item.weekKey === weekKey) && item.id !== record.id
        )
      ];
      await updateSettings({ saqaaWeeklySessions: nextList }, true);
      setDirtyStudentIds(prev => {
        const copy = { ...prev };
        delete copy[st.id];
        return copy;
      });
      showToast(`تم حفظ الجلسة الأسبوعية للطالبة «${st.name}» بنجاح ✓`);
    } catch {
      showToast('تعذر حفظ الجلسة الأسبوعية حالياً، يرجى المحاولة مجدداً', 'error');
    } finally {
      setSavingStudentId(null);
    }
  };

  const dirtyIdsList = useMemo(
    () => Object.keys(dirtyStudentIds).filter(id => dirtyStudentIds[id]),
    [dirtyStudentIds]
  );

  const handleSaveAllDirty = async () => {
    if (dirtyIdsList.length === 0) return;
    setIsSavingAll(true);
    try {
      const nowIso = new Date().toISOString();
      const baseList = Array.isArray(settings?.saqaaWeeklySessions) ? settings!.saqaaWeeklySessions : [];
      const targetStudents = filteredStudents.filter(st => dirtyStudentIds[st.id]);
      const upserts = targetStudents.map(st => buildSessionPayload(st, getRowDraft(st), nowIso));
      const upsertStudentSet = new Set(upserts.map(u => u.studentId));
      const nextList = [
        ...upserts,
        ...baseList.filter(item => !(item.weekKey === weekKey && upsertStudentSet.has(item.studentId)))
      ];
      await updateSettings({ saqaaWeeklySessions: nextList }, true);
      setDirtyStudentIds({});
      showToast(`تم حفظ ${upserts.length} جلسة أسبوعية وتزامنت سحابياً ✓`);
    } catch {
      showToast('تعذر حفظ التعديلات حالياً', 'error');
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleDeleteSessionRecord = async (recordId: string) => {
    try {
      const baseList = Array.isArray(settings?.saqaaWeeklySessions) ? settings!.saqaaWeeklySessions : [];
      const nextList = baseList.filter(item => item.id !== recordId);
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
      if (!saved) return;
      recordedCount++;
      if (saved.attendanceStatus === 'present') presentCount++;
      totalPages += Number(saved.pagesCount) || 0;
      if (typeof saved.evaluationGrade === 'number' && saved.attendanceStatus !== 'absent_unexcused') {
        gradeSum += saved.evaluationGrade;
        gradeCount++;
      }
    });

    const avgGrade = gradeCount > 0 ? Number((gradeSum / gradeCount).toFixed(1)) : 0;
    return {
      totalStudents: filteredStudents.length,
      recordedCount,
      presentCount,
      totalPages,
      avgGrade
    };
  }, [filteredStudents, currentWeekSessionByStudent]);

  const studentHistoryRecords = useMemo(() => {
    if (!historyStudent) return [];
    return allSessions
      .filter(r => r.studentId === historyStudent.id)
      .sort((a, b) => (Date.parse(b.date || b.updatedAt || '') || 0) - (Date.parse(a.date || a.updatedAt || '') || 0));
  }, [allSessions, historyStudent]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300" dir="rtl">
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
              رصد التسميع الأسبوعي وتقييم الإتقان وحضور جلسات المجموعات (مجموعة السبت ومجموعة الخميس) وحفظها في سجل الطالبة.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {dirtyIdsList.length > 0 && (
            <button
              type="button"
              disabled={isSavingAll}
              onClick={handleSaveAllDirty}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744050] disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer active:scale-98"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingAll ? 'جارٍ الحفظ...' : `حفظ جميع التعديلات (${dirtyIdsList.length})`}</span>
            </button>
          )}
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
            كل المجموعات (<span className={privacyBlur}>{saqaaStudents.length}</span>)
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
            <span className="text-xs font-bold text-stone-500">حضور الجلسة الأسبوعية</span>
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

      {/* Weekly Session Entries */}
      <div className="space-y-3">
        {filteredStudents.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#E8DFD8] p-10 text-center space-y-2">
            <Calendar className="w-10 h-10 text-stone-300 mx-auto" />
            <h3 className="font-bold text-stone-700 text-sm">لا توجد طالبات مطابقة للبحث أو التصفية الحالية</h3>
            <p className="text-xs text-stone-500">تأكدي من اختيار المجموعة أو مسح نص البحث لعرض طالبات سقاء الغيم.</p>
          </div>
        ) : (
          filteredStudents.map(st => {
            const draft = getRowDraft(st);
            const saved = currentWeekSessionByStudent.get(st.id);
            const isDirty = Boolean(dirtyStudentIds[st.id]);
            const circle = circleById.get(st.circleId);
            const isSavingRow = savingStudentId === st.id;

            return (
              <div
                key={st.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 transition shadow-2xs ${
                  isDirty
                    ? 'border-[#9A5643] ring-1 ring-[#9A5643]/20'
                    : saved
                    ? 'border-emerald-200/80'
                    : 'border-[#E8DFD8]'
                }`}
              >
                {/* Row Top Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F2EAE3]">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectStudent?.(st.id)}
                      className="w-10 h-10 rounded-2xl bg-[#FAF6F3] border border-[#E5D7CC] flex items-center justify-center font-bold text-sm text-[#8E5364] hover:bg-[#8E5364] hover:text-white transition shrink-0 cursor-pointer"
                      title="عرض ملف الإنجاز للطالبة"
                    >
                      <span className="privacy-student-name">{st.name.charAt(0)}</span>
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onSelectStudent?.(st.id)}
                          className="font-bold text-sm text-stone-900 hover:text-[#8E5364] transition truncate cursor-pointer"
                        >
                          <span className="privacy-student-name">{st.name}</span>
                        </button>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#FAF5F2] text-[#9A5643] border border-[#E5C3B3]">
                          {circle?.name || 'مجموعة سقاء الغيم'}
                        </span>
                        {saved && !isDirty && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>مرصودة لهذا الأسبوع</span>
                          </span>
                        )}
                        {isDirty && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                            تعديل غير محفوظ
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-stone-400 mt-0.5">
                        <span className="font-mono">{st.code}</span>
                        {saved?.hijriDateLabel && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              آخر رصد: {saved.hijriDateLabel}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Attendance Status + History + Save */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 bg-[#FAF7F5] p-1 rounded-xl border border-[#E8DFD8]">
                      {ATTENDANCE_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateRowDraft(st, { attendanceStatus: opt.value })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            draft.attendanceStatus === opt.value
                              ? opt.activeClass
                              : 'bg-white text-stone-600 border-transparent hover:border-[#D8C8BE]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setHistoryStudent(st)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAF6F3] hover:bg-[#F0E6DF] text-stone-700 border border-[#E2D5CC] text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                      title="عرض سجل الجلسات الأسبوعية السابقة للطالبة"
                    >
                      <History className="w-3.5 h-3.5 text-[#8E5364]" />
                      <span>السجل السابق</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingRow}
                      onClick={() => handleSaveSingleRow(st)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs ${
                        isDirty
                          ? 'bg-[#9A5643] hover:bg-[#7B3F30] text-white'
                          : 'bg-[#8E5364] hover:bg-[#744050] text-white'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingRow ? 'جارٍ الحفظ...' : saved && !isDirty ? 'تحديث' : 'حفظ'}</span>
                    </button>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-3">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      مقدار التسميع (السور / الأجزاء)
                    </label>
                    <input
                      type="text"
                      value={draft.surahOrPortion}
                      onChange={e => updateRowDraft(st, { surahOrPortion: e.target.value })}
                      placeholder="مثال: سورة آل عمران (١ - ٧٥)"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs text-stone-800 focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      عدد الأوجه / الصفحات
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={draft.pagesCount}
                      onChange={e => updateRowDraft(st, { pagesCount: e.target.value })}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs text-stone-800 focus:outline-none focus:border-[#8E5364] tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      التقييم الأسبوعي (من ١٠)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      value={draft.evaluationGrade}
                      onChange={e => updateRowDraft(st, { evaluationGrade: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs text-stone-800 font-bold focus:outline-none focus:border-[#8E5364] tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      ملاحظات المعلمة
                    </label>
                    <input
                      type="text"
                      value={draft.notes}
                      onChange={e => updateRowDraft(st, { notes: e.target.value })}
                      placeholder="ملاحظة مختصرة عن الأداء..."
                      className="w-full px-3 py-2 rounded-xl border border-[#E2D5CC] bg-[#FCFAF8] text-xs text-stone-800 focus:outline-none focus:border-[#8E5364]"
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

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
                  {circleById.get(historyStudent.circleId)?.name || 'سقاء الغيم'} • إجمالي الجلسات: {studentHistoryRecords.length}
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
                studentHistoryRecords.map(rec => (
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
                            rec.attendanceStatus === 'present'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : rec.attendanceStatus === 'absent_excused'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {rec.attendanceStatus === 'present'
                            ? 'حاضرة'
                            : rec.attendanceStatus === 'absent_excused'
                            ? 'معتذرة'
                            : 'غائبة'}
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
                        <strong className={`text-[#9A5643] ${privacyBlur}`}>{rec.pagesCount} وجه</strong>
                      </div>
                      <div>
                        <span className="text-stone-400">التقييم: </span>
                        <strong className={`text-emerald-700 ${privacyBlur}`}>{rec.evaluationGrade} / 10</strong>
                      </div>
                    </div>

                    {rec.notes && (
                      <p className="text-[11px] text-stone-600 bg-white px-2.5 py-1.5 rounded-xl border border-[#ECE4DD]">
                        {rec.notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
