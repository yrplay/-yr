import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Layers, Plus, Edit, Archive, Users, Calendar, Clock,
  Sparkles, Trophy, BookOpen, ChevronLeft, CheckCircle2,
  Sliders, UserCheck, Shield, AlertCircle, Trash2, RotateCcw,
  Eye, EyeOff, AlertTriangle, X, ExternalLink, CreditCard, FolderOpen, FolderPlus, Sprout, Leaf,
  HeartHandshake, Send, Copy, Settings
} from 'lucide-react';
import { Circle, hasFullAccess, Track, defaultMasteryGuideConfig, isStudentEffectivelyArchived } from '../types';
import {
  CircleIconPicker,
  RenderEntityIcon,
  isSproutIcon,
  isLeafIcon,
  isTextLogoIcon,
  normalizeEntityIcon
} from '../components/CircleIconLibrary';
import { TrackDetailView } from './TrackDetailView';
import { cleanTelegramUsername, triggerStudentTelegramAlert } from '../utils/telegramAlert';
import { optimizeImageFile } from '../utils/imageOptimizer';
import { DEFAULT_TRACK_AUTO_PRICING, resolveTrackSubscriptionFee } from '../services/subscriptionMath';

const TRACK_EMOJIS = [
  '🪴', '🌱', '🌿', '🌴', '🌸', '📖', '🌟', '💎', '🕊️', '📜',
  '🏆', '✨', '🪔', '🌙', '🕌', '💫', '🌾',
  '🛡️', '👑', '🎯', '💡', '📿', '🕯️', '⭐️', '🌺'
];

interface TracksCirclesViewProps {
  onSelectStudent: (studentId: string) => void;
  onNavigateToSection: (section: string) => void;
  onNavigateToTrackDetail?: (trackId: string) => void;
}

export const TracksCirclesView: React.FC<TracksCirclesViewProps> = ({
  onSelectStudent,
  onNavigateToSection,
  onNavigateToTrackDetail
}) => {
  const {
    tracks, circles, students, users, allStudentScores,
    createTrack, updateTrack, archiveTrack, restoreTrack, deleteTrack,
    createCircle, updateCircle, archiveCircle, restoreCircle, deleteCircle,
    createStudent, archiveStudent, restoreStudent,
    currentUser, quickModalAction, clearQuickModal, settings, showToast,
    selectedTrackId: globalSelectedTrackId, setSelectedTrackId: setGlobalSelectedTrackId
  } = useApp();

  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    (globalSelectedTrackId && globalSelectedTrackId !== 'all') ? globalSelectedTrackId : (tracks[0]?.id || 't-1')
  );
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [circleStudentTab, setCircleStudentTab] = useState<'active' | 'archived'>('active');
  const [studentToCopy, setStudentToCopy] = useState<any>(null);
  const [copyTargetTrackId, setCopyTargetTrackId] = useState<string>('');
  const [copyTargetCircleId, setCopyTargetCircleId] = useState<string>('');

  const handleOpenCopyModal = (student: any) => {
    const activeTracks = tracks.filter(t => !t.isArchived);
    const currentCircle = circles.find(c => c.id === student.circleId);
    const sourceTrackId = student.trackId || currentCircle?.trackId || '';
    const otherTracks = activeTracks.filter(t => t.id !== sourceTrackId);
    const defaultTrack = otherTracks[0] || activeTracks[0];
    const defaultTrackId = defaultTrack?.id || '';
    const trackCircles = circles.filter(c => !c.isArchived && (!defaultTrackId || c.trackId === defaultTrackId));
    const defaultCircleId = trackCircles[0]?.id || circles.find(c => !c.isArchived)?.id || '';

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

  useEffect(() => {
    if (globalSelectedTrackId && globalSelectedTrackId !== 'all') {
      setSelectedTrackId(globalSelectedTrackId);
    }
  }, [globalSelectedTrackId]);

  // حالة فتح صفحة تفاصيل المسار المستقلة
  const [selectedTrackDetailId, setSelectedTrackDetailId] = useState<string | null>(null);

  // Modals state
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [circleModalOpen, setCircleModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editingCircle, setEditingCircle] = useState<Circle | null>(null);

  // Deletion confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean;
    type: 'circle' | 'track';
    id: string;
    name: string;
    studentsCount?: number;
  } | null>(null);

  // Form states
  const [trackForm, setTrackForm] = useState({
    name: '',
    code: '',
    description: '',
    logoUrl: '',
    textLogo: '',
    icon: '📖',
    subscriptionFee: {
      amount: 250,
      currency: 'ر.س',
      period: 'monthly' as 'monthly' | 'term' | 'annual',
      notes: '',
      customCycleSpan: '',
      autoPricing: {
        ...DEFAULT_TRACK_AUTO_PRICING,
        earlyRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.earlyRegistration },
        generalRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.generalRegistration }
      }
    },
    systemRules: {
      earlyPreparation: true,
      atqiniHomeworkRequired: true,
      thursdayChallenges: true,
      customPlansAllowed: true,
      detailedWorkflowText: '',
      masteryGuide: { ...defaultMasteryGuideConfig }
    }
  });
  const [circleForm, setCircleForm] = useState({
    name: '', trackId: '', icon: '📖', teacherId: '', supervisorId: '',
    maxStudents: 15, scheduleDays: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
    startTime: '16:00', endTime: '18:00', earlyPrepCutoffTime: '15:45'
  });

  const activeTracks = tracks.filter(t => !t.isArchived);
  const archivedTracks = tracks.filter(t => t.isArchived);

  const currentTrack = tracks.find(t => t.id === selectedTrackId) || activeTracks[0] || tracks[0];

  const trackCircles = circles.filter(c => c.trackId === currentTrack?.id && !c.isArchived);
  const archivedTrackCircles = circles.filter(c => c.trackId === currentTrack?.id && c.isArchived);
  const trackStudents = students.filter(s => s.trackId === currentTrack?.id && s.status === 'active' && !s.archived);

  const teachers = users.filter(u => u.role === 'teacher' || u.role === 'leader');
  const supervisors = users.filter(u => u.role === 'supervisor' || u.role === 'leader');

  React.useEffect(() => {
    if (quickModalAction?.type === 'circle') {
      handleOpenCircleModal();
      clearQuickModal();
    } else if (quickModalAction?.type === 'track') {
      handleOpenTrackModal();
      clearQuickModal();
    }
  }, [quickModalAction]);

  // عرض صفحة تفاصيل ونظام المسار عند اختيار مسار معين
  if (selectedTrackDetailId) {
    return (
      <TrackDetailView
        trackId={selectedTrackDetailId}
        onBack={() => setSelectedTrackDetailId(null)}
        onNavigateToSection={onNavigateToSection}
      />
    );
  }

  const handleOpenTrackModal = (track?: Track) => {
    if (track) {
      setEditingTrack(track);
      setTrackForm({
        name: track.name,
        code: track.code,
        description: track.description || '',
        logoUrl: track.logoUrl || '',
        textLogo: track.textLogo || track.logoText || '',
        icon: normalizeEntityIcon(track.icon, '📖'),
        subscriptionFee: {
          amount: track.subscriptionFee?.amount ?? 250,
          currency: track.subscriptionFee?.currency || 'ر.س',
          period: track.subscriptionFee?.period || 'monthly',
          notes: track.subscriptionFee?.notes || '',
          customCycleSpan:
            track.subscriptionFee?.customCycleSpan ||
            track.subscriptionFee?.autoPricing?.customCycleSpan ||
            '',
          autoPricing: {
            enabled: Boolean(track.subscriptionFee?.autoPricing?.enabled),
            earlyRegistration: {
              startDay: track.subscriptionFee?.autoPricing?.earlyRegistration?.startDay ?? 1,
              endDay: track.subscriptionFee?.autoPricing?.earlyRegistration?.endDay ?? 9,
              price: track.subscriptionFee?.autoPricing?.earlyRegistration?.price ?? 50
            },
            generalRegistration: {
              startDay: track.subscriptionFee?.autoPricing?.generalRegistration?.startDay ?? 10,
              endDay: track.subscriptionFee?.autoPricing?.generalRegistration?.endDay ?? 13,
              price: track.subscriptionFee?.autoPricing?.generalRegistration?.price ?? 60
            },
            customCycleSpan:
              track.subscriptionFee?.autoPricing?.customCycleSpan ||
              track.subscriptionFee?.customCycleSpan ||
              ''
          }
        },
        systemRules: {
          earlyPreparation: track.systemRules?.earlyPreparation ?? true,
          atqiniHomeworkRequired: track.systemRules?.atqiniHomeworkRequired ?? true,
          thursdayChallenges: track.systemRules?.thursdayChallenges ?? true,
          customPlansAllowed: track.systemRules?.customPlansAllowed ?? true,
          detailedWorkflowText: track.systemRules?.detailedWorkflowText || '',
          masteryGuide: track.systemRules?.masteryGuide || { ...defaultMasteryGuideConfig }
        }
      });
    } else {
      setEditingTrack(null);
      setTrackForm({
        name: '',
        code: `MG-${Date.now().toString().slice(-3)}`,
        description: '',
        logoUrl: '',
        textLogo: '',
        icon: '📖',
        subscriptionFee: {
          amount: 250,
          currency: 'ر.س',
          period: 'monthly',
          notes: '',
          customCycleSpan: '',
          autoPricing: {
            ...DEFAULT_TRACK_AUTO_PRICING,
            earlyRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.earlyRegistration },
            generalRegistration: { ...DEFAULT_TRACK_AUTO_PRICING.generalRegistration }
          }
        },
        systemRules: {
          earlyPreparation: true,
          atqiniHomeworkRequired: true,
          thursdayChallenges: true,
          customPlansAllowed: true,
          detailedWorkflowText: '',
          masteryGuide: { ...defaultMasteryGuideConfig }
        }
      });
    }
    setTrackModalOpen(true);
  };

  const handleTrackLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('حجم شعار المسار يجب أن يكون أقل من 2 ميجابايت', 'error');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await optimizeImageFile(file, 360, 360);
      setTrackForm(prev => ({ ...prev, logoUrl: dataUrl, textLogo: '' }));
    } catch {
      showToast('تعذرت معالجة صورة شعار المسار', 'error');
    }
  };

  const handleSaveTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackForm.name.trim()) return;
    const cleanedTextLogo = (trackForm.textLogo || '').trim();
    const cleanedCycleSpan = (trackForm.subscriptionFee.customCycleSpan || '').trim();
    const normalizedPayload = {
      ...trackForm,
      logoUrl: trackForm.logoUrl || '',
      textLogo: trackForm.logoUrl ? '' : cleanedTextLogo,
      logoText: trackForm.logoUrl ? '' : cleanedTextLogo,
      icon: normalizeEntityIcon(trackForm.icon, '📖'),
      subscriptionFee: {
        ...trackForm.subscriptionFee,
        customCycleSpan: cleanedCycleSpan,
        autoPricing: {
          ...trackForm.subscriptionFee.autoPricing,
          customCycleSpan: cleanedCycleSpan
        }
      }
    };
    try {
      if (editingTrack) {
        await updateTrack(editingTrack.id, normalizedPayload);
      } else {
        const created = await createTrack(normalizedPayload);
        setSelectedTrackId(created.id);
        setGlobalSelectedTrackId(created.id);
      }
      setTrackModalOpen(false);
    } catch (error: any) {
      showToast(error?.message || 'تعذر حفظ المسار. تحققي من الاتصال ثم أعيدي المحاولة.', 'error');
    }
  };

  const handleOpenCircleModal = (circle?: Circle) => {
    const defaultTrackId = currentTrack?.id || activeTracks[0]?.id || tracks[0]?.id || '';
    if (circle) {
      setEditingCircle(circle);
      setCircleForm({
        name: circle.name,
        trackId: circle.trackId || defaultTrackId,
        icon: normalizeEntityIcon(circle.icon, '📖'),
        teacherId: circle.teacherId,
        supervisorId: circle.supervisorId,
        maxStudents: circle.maxStudents || 15,
        scheduleDays: circle.scheduleDays || ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
        startTime: circle.startTime || '16:00',
        endTime: circle.endTime || '18:00',
        earlyPrepCutoffTime: circle.earlyPrepCutoffTime || '15:45'
      });
    } else {
      setEditingCircle(null);
      setCircleForm({
        name: '',
        trackId: defaultTrackId,
        icon: '📖',
        teacherId: teachers[0]?.id || '',
        supervisorId: supervisors[0]?.id || '',
        maxStudents: 15,
        scheduleDays: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'],
        startTime: '16:00',
        endTime: '18:00',
        earlyPrepCutoffTime: '15:45'
      });
    }
    setCircleModalOpen(true);
  };

  const handleSaveCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!circleForm.name.trim()) return;
    const teacher = users.find(u => u.id === circleForm.teacherId);
    const supervisor = users.find(u => u.id === circleForm.supervisorId);

    const trackId = circleForm.trackId || currentTrack?.id || activeTracks[0]?.id || tracks[0]?.id || 't-1';
    const payload = {
      ...circleForm,
      icon: normalizeEntityIcon(circleForm.icon, '📖'),
      trackId,
      teacherName: teacher ? teacher.name : 'غير محدد',
      supervisorName: supervisor ? supervisor.name : 'غير محدد'
    };

    if (editingCircle) {
      await updateCircle(editingCircle.id, payload);
    } else {
      await createCircle(payload);
    }
    setSelectedTrackId(trackId);
    setGlobalSelectedTrackId(trackId);
    setCircleModalOpen(false);
  };

  const confirmDeleteCircle = (circle: Circle, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const studentsInCircle = students.filter(s => s.circleId === circle.id && s.status === 'active').length;
    setConfirmDelete({
      open: true,
      type: 'circle',
      id: circle.id,
      name: circle.name,
      studentsCount: studentsInCircle
    });
  };

  const confirmDeleteTrack = (track: Track) => {
    const studentsInTrack = students.filter(s => s.trackId === track.id && s.status === 'active').length;
    setConfirmDelete({
      open: true,
      type: 'track',
      id: track.id,
      name: track.name,
      studentsCount: studentsInTrack
    });
  };

  const executeConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'circle') {
      await archiveCircle(confirmDelete.id);
      if (selectedCircleId === confirmDelete.id) {
        setSelectedCircleId(null);
      }
      setCircleModalOpen(false);
    } else if (confirmDelete.type === 'track') {
      await archiveTrack(confirmDelete.id);
      const remainingTracks = activeTracks.filter(t => t.id !== confirmDelete.id);
      if (remainingTracks.length > 0) {
        setSelectedTrackId(remainingTracks[0].id);
      }
      setTrackModalOpen(false);
    }
    setConfirmDelete(null);
  };

  const executePermanentDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'circle') {
      await deleteCircle(confirmDelete.id);
      if (selectedCircleId === confirmDelete.id) {
        setSelectedCircleId(null);
      }
      setCircleModalOpen(false);
    } else if (confirmDelete.type === 'track') {
      await deleteTrack(confirmDelete.id);
      const remainingTracks = activeTracks.filter(t => t.id !== confirmDelete.id);
      if (remainingTracks.length > 0) {
        setSelectedTrackId(remainingTracks[0].id);
      }
      setTrackModalOpen(false);
    }
    setConfirmDelete(null);
  };

  const activeCircle = selectedCircleId ? circles.find(c => c.id === selectedCircleId) : null;
  const activeCircleStudents = activeCircle
    ? students.filter(s => s.circleId === activeCircle.id && !isStudentEffectivelyArchived(s, circles, tracks))
    : [];
  const archivedCircleStudents = activeCircle
    ? students.filter(s => s.circleId === activeCircle.id && isStudentEffectivelyArchived(s, circles, tracks))
    : [];

  return (
    <div className="space-y-6">

      {/* Header and Track Selector Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#E8DFD8] shadow-2xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Layers className="w-5 h-5 text-[#8E5364]" />
            <h2 className="text-xl font-bold text-stone-900 font-quran">المسارات والحلقات القرآنية</h2>
          </div>
          <p className="text-xs text-stone-500">
            إدارة مسارات الحفظ المعتمدة، والحلقات الفرعية، وتوزيع الطالبات وحذف أو أرشفة واستعادة الحلقات
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {(archivedTracks.length > 0 || archivedTrackCircles.length > 0) && (
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              title={showArchived ? 'إخفاء الأرشيف' : 'عرض المحذوف والمؤرشف'}
              aria-label={showArchived ? 'إخفاء الأرشيف' : 'عرض المحذوف والمؤرشف'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition border cursor-pointer active:scale-95 shrink-0 ${
                showArchived
                  ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                  : 'bg-white hover:bg-stone-50 text-theme-primary border-stone-200'
              }`}
            >
              <Archive className="w-4 h-4" />
            </button>
          )}

          {hasFullAccess(currentUser) && (
            <button
              type="button"
              onClick={() => handleOpenTrackModal()}
              title="إضافة مسار جديد"
              aria-label="إضافة مسار جديد"
              className="w-10 h-10 bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 rounded-xl flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleOpenCircleModal()}
            title="إضافة حلقة جديدة"
            aria-label="إضافة حلقة جديدة"
            className="w-10 h-10 bg-theme-primary hover:bg-theme-primary-hover text-white border border-theme-primary rounded-xl flex items-center justify-center shadow-xs transition cursor-pointer active:scale-95 shrink-0"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Track Selection Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {activeTracks.map((track) => (
          <button
            key={track.id}
            onClick={() => { 
              setSelectedTrackId(track.id); 
              setSelectedCircleId(null); 
              setGlobalSelectedTrackId(track.id);
            }}
            className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
              selectedTrackId === track.id
                ? 'bg-[#8E5364] text-white shadow-xs'
                : 'bg-white text-stone-700 hover:bg-[#FAF6F2] border border-[#E8DFD8]'
            }`}
          >
            <RenderEntityIcon
              icon={track.icon}
              className="text-sm"
              sproutClassName={`w-4 h-4 ${selectedTrackId === track.id ? 'text-white' : 'text-[#96503E]'}`}
              inverted={selectedTrackId === track.id}
            />
            <span>{(track.name || '').replace(/[🪴🤎]/g, '').trim()}</span>
            {track.logoUrl ? (
              <img
                src={track.logoUrl}
                alt={track.name}
                className="w-5 h-5 rounded-md object-contain bg-white p-0.5 border border-stone-200 shrink-0"
              />
            ) : (track.textLogo || track.logoText)?.trim() ? (
              <RenderEntityIcon
                icon={(track.textLogo || track.logoText || '').trim()}
                inverted={selectedTrackId === track.id}
              />
            ) : null}
            <span className={`text-[10px] px-2 py-0.5 rounded-full ${
              selectedTrackId === track.id ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
            }`}>
              {circles.filter(c => c.trackId === track.id && !c.isArchived).length} حلقات
            </span>
          </button>
        ))}
      </div>

      {/* Track Overview Card */}
      {currentTrack && (
        <div className="bg-white p-6 rounded-3xl border border-[#E8DFD8] shadow-2xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div className="flex items-start gap-3">
              {currentTrack.logoUrl ? (
                <div className="w-12 h-12 rounded-2xl bg-white border border-stone-200 shadow-2xs p-1 flex items-center justify-center shrink-0">
                  <img src={currentTrack.logoUrl} alt={currentTrack.name} className="w-full h-full object-contain" />
                </div>
              ) : (currentTrack.textLogo || currentTrack.logoText)?.trim() ? (
                <div className="min-w-12 h-12 px-2.5 rounded-2xl bg-[#FAF0F3] border border-[#E8D5D8] flex items-center justify-center gap-1.5 text-xl shrink-0">
                  <RenderEntityIcon
                    icon={currentTrack.icon}
                    className="text-xl"
                    sproutClassName="w-5 h-5 text-[#96503E]"
                    fallback="lucide-book"
                  />
                  <RenderEntityIcon icon={(currentTrack.textLogo || currentTrack.logoText || '').trim()} />
                </div>
              ) : (
                <div className="min-w-12 h-12 px-2.5 rounded-2xl bg-[#FAF0F3] border border-[#E8D5D8] flex items-center justify-center text-xl shrink-0">
                  <RenderEntityIcon
                    icon={currentTrack.icon}
                    className="text-xl"
                    sproutClassName="w-6 h-6 text-[#96503E]"
                    fallback="lucide-book"
                  />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-bold text-stone-900">{(currentTrack.name || '').replace(/[🪴🤎]/g, '').trim()}</h3>
                  {(currentTrack.textLogo || currentTrack.logoText)?.trim() && (
                    <RenderEntityIcon icon={(currentTrack.textLogo || currentTrack.logoText || '').trim()} />
                  )}
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#EBF3EE] text-[#2D5A43] font-semibold">
                    {currentTrack.code}
                  </span>
                  {currentTrack.isArchived && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold">
                      مسار مؤرشف
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 mt-1 max-w-2xl leading-relaxed">
                  {currentTrack.description || 'لا يوجد وصف مضاف لهذا المسار.'}
                </p>
              </div>
            </div>

            <div className="flex flex-nowrap items-center gap-2 shrink-0 self-start sm:self-auto">
              {/* زر الانتقال إلى قسم المعلمات والمشرفات */}
              <button
                type="button"
                onClick={() => onNavigateToSection('staff')}
                title="المعلمات والمشرفات"
                aria-label="المعلمات والمشرفات"
                className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
              >
                <Users className="w-4 h-4" />
              </button>

              {/* زر الدخول لصفحة دليل الإتقان ومعايير المسار */}
              <button
                type="button"
                onClick={() => onNavigateToTrackDetail ? onNavigateToTrackDetail(currentTrack.id) : setSelectedTrackDetailId(currentTrack.id)}
                title="دليل الإتقان والمعايير"
                aria-label="دليل الإتقان والمعايير"
                className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
              >
                <BookOpen className="w-4 h-4" />
              </button>

              {hasFullAccess(currentUser) && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenTrackModal(currentTrack)}
                    title="تعديل المسار"
                    aria-label="تعديل المسار"
                    className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
                  >
                    <Edit className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => confirmDeleteTrack(currentTrack)}
                    title="حذف المسار"
                    aria-label="حذف المسار"
                    className="w-9 h-9 p-2.5 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Track Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div
              onClick={() => onNavigateToSection('students')}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF6F2] border border-[#EFE8E2] transition cursor-pointer group shadow-2xs"
              title="انقري للانتقال إلى شؤون الطالبات"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>إجمالي الطالبات</span>
                <ChevronLeft className="w-3 h-3 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-stone-900 group-hover:text-[#8E5364] transition">
                <span className="privacy-count-digit">{trackStudents.length}</span>
              </div>
            </div>
            <div
              onClick={() => setSelectedCircleId(null)}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF6F2] border border-[#EFE8E2] transition cursor-pointer group shadow-2xs"
              title="عرض كافة الحلقات النشطة"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>عدد الحلقات النشطة</span>
                <ChevronLeft className="w-3 h-3 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-[#8E5364]">
                <span className="privacy-count-digit">{trackCircles.length}</span>
              </div>
            </div>
            <div
              onClick={() => onNavigateToSection('staff')}
              className="p-3.5 rounded-2xl bg-[#FCFAF8] hover:bg-[#FAF0F3] border border-[#EFE8E2] hover:border-[#8E5364]/40 transition cursor-pointer group shadow-2xs"
              title="انقري للانتقال إلى قسم وسجل المعلمات والمشرفات 👩‍🏫"
            >
              <div className="text-xs text-stone-600 mb-1 flex items-center justify-center gap-1 group-hover:text-[#8E5364]">
                <span>الكادر التعليمي</span>
                <ChevronLeft className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#8E5364] group-hover:-translate-x-0.5 transition" />
              </div>
              <div className="text-xl font-extrabold text-stone-900 group-hover:text-[#8E5364] transition">
                <span className="privacy-count-digit">{new Set(trackCircles.map(c => c.teacherId)).size}</span> معلمات
              </div>
              <div className="text-[10px] text-[#8E5364] font-bold mt-1 group-hover:underline flex items-center justify-center gap-0.5">
                <span>سجل المعلمات والمشرفات</span>
                <span>←</span>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FCFAF8] border border-[#EFE8E2]">
              <div className="text-xs text-stone-600 mb-1">متوسط إنجاز المسار</div>
              <div className="text-xl font-extrabold text-[#2D5A43]">
                <span className="privacy-score-digit">
                  {trackStudents.length > 0
                    ? Math.round(trackStudents.reduce((acc, s) => acc + (allStudentScores[s.id]?.finalPercentage || 0), 0) / trackStudents.length)
                    : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Circles Grid Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
              <span>الحلقات التابعة للمسار ({trackCircles.length})</span>
            </h3>
            <span className="text-xs text-stone-400">
              انقري على الحلقة لعرض سجلها وتفاصيل طالباتها أو تعديلها وحذفها
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToSection('staff')}
            className="self-start sm:self-auto px-3.5 py-1.5 bg-[#FAF0F3] hover:bg-[#8E5364] text-[#8E5364] hover:text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-[#8E5364]/20 cursor-pointer shadow-2xs active:scale-95"
            title="الانتقال إلى سجل المعلمات والمشرفات"
          >
            <Users className="w-3.5 h-3.5" />
            <span>الوصول إلى قسم المعلمات والمشرفات</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {trackCircles.length === 0 ? (
          <div className="bg-white p-8 rounded-3xl border border-stone-200 text-center space-y-3">
            <div className="flex justify-center">
              <FolderOpen className="w-10 h-10 text-[#96503E]/40 stroke-[1.5]" />
            </div>
            <h4 className="font-bold text-stone-700 text-sm">لا توجد حلقات نشطة في هذا المسار</h4>
            <p className="text-xs text-stone-400 max-w-sm mx-auto">
              يمكنك إنشاء حلقة جديدة وتعيين المعلمة والمشرفة وتحديد جدول الأيام وساعة التحضير
            </p>
            <button
              onClick={() => handleOpenCircleModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#8E5364] text-white rounded-xl text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة حلقة الآن</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trackCircles.map((circle) => {
              const cStudents = students.filter(s => s.circleId === circle.id && s.status === 'active' && !s.archived);
              const isSelected = selectedCircleId === circle.id;
              const avgCircleScore = cStudents.length > 0
                ? Math.round(cStudents.reduce((acc, s) => acc + (allStudentScores[s.id]?.finalPercentage || 0), 0) / cStudents.length)
                : 0;

              return (
                <div
                  key={circle.id}
                  onClick={() => setSelectedCircleId(isSelected ? null : circle.id)}
                  className={`p-5 rounded-3xl border transition-all cursor-pointer relative ${
                    isSelected
                      ? 'bg-[#FCF7F9] border-[#D4A5B3] ring-2 ring-[#8E5364]/20 shadow-sm'
                      : 'bg-white border-[#E8DFD8] hover:border-[#CDBEB5] shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="min-w-10 h-10 px-1.5 rounded-2xl bg-[#FAF6F2] border border-[#E8DFD8] flex items-center justify-center shrink-0">
                        <RenderEntityIcon
                          icon={circle.icon}
                          className="text-2xl"
                          sproutClassName="w-5 h-5 text-[#96503E]"
                        />
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-bold text-stone-900 text-base">{(circle.name || '').replace(/[🪴🤎]/g, '').trim()}</h4>
                          {currentTrack?.logoUrl ? (
                            <img
                              src={currentTrack.logoUrl}
                              alt={currentTrack.name}
                              className="w-5 h-5 rounded-md object-contain bg-white p-0.5 border border-stone-200 shrink-0"
                            />
                          ) : (currentTrack?.textLogo || currentTrack?.logoText)?.trim() ? (
                            <RenderEntityIcon icon={(currentTrack?.textLogo || currentTrack?.logoText || '').trim()} />
                          ) : currentTrack && isTextLogoIcon(currentTrack.icon) ? (
                            <RenderEntityIcon icon={currentTrack.icon} />
                          ) : null}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          المعلمة: <strong className="text-stone-700">{circle.teacherName}</strong>
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#EBF3EE] text-[#2D5A43]">
                      <span className="privacy-score-digit">{avgCircleScore}</span>%
                    </span>
                  </div>

                  <div className="space-y-2 text-xs text-stone-600 mb-4">
                    <div className="flex justify-between text-[11px]">
                      <span>استيعاب الحلقة:</span>
                      <span className="font-semibold text-stone-800">
                        <span className="privacy-count-digit">{cStudents.length}</span> / {circle.maxStudents} طالبة
                      </span>
                    </div>
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: '#F6EFEA' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, (cStudents.length / circle.maxStudents) * 100)}%`,
                          backgroundColor: '#9A5643'
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-stone-400 pt-1">
                      <span>المشرفة: {circle.supervisorName}</span>
                      <span>{circle.scheduleDays.join('، ')}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-stone-400">
                      <span>الوقت: {circle.startTime} - {circle.endTime}</span>
                      <span className="text-amber-700 font-medium">التحضير: حتى {circle.earlyPrepCutoffTime}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-stone-100">
                    <div className="flex items-center gap-1.5 flex-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenCircleModal(circle);
                        }}
                        className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                        title="تعديل الحلقة"
                        aria-label="تعديل الحلقة"
                      >
                        <Edit className="w-3.5 h-3.5 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => confirmDeleteCircle(circle, e)}
                        className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                        title="حذف الحلقة"
                        aria-label="حذف الحلقة"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>

                    <span className="text-xs text-[#8E5364] font-bold flex items-center gap-1">
                      <span>{isSelected ? 'إغلاق التفاصيل' : 'فتح سجل الحلقة'}</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Archived Items Section (When Toggled) */}
      {showArchived && (
        <div className="bg-[#FAF7F4] p-5 rounded-3xl border border-dashed border-[#D4C4B7] space-y-4 animate-in fade-in">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-stone-800 text-sm flex items-center gap-2">
              <Archive className="w-4 h-4 text-amber-700" />
              <span>سجل الحلقات والمسارات المؤرشفة (المحذوفة بأمان)</span>
            </h4>
            <span className="text-[11px] text-stone-500">
              جميع سجلات الطالبات والدرجات محفوظة ويمكن استعادتها فوراً
            </span>
          </div>

          {archivedTrackCircles.length === 0 && archivedTracks.length === 0 ? (
            <p className="text-xs text-stone-500 text-center py-4">لا توجد عناصر مؤرشفة حالياً.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {archivedTrackCircles.map(c => (
                <div key={c.id} className="p-4 bg-white rounded-2xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <RenderEntityIcon icon={c.icon} className="text-base" sproutClassName="w-4 h-4 text-[#96503E]" />
                      <strong className="text-xs text-stone-800">{c.name}</strong>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">حلقة مؤرشفة</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1">المعلمة: {c.teacherName}</div>
                  </div>
                  <button
                    onClick={() => restoreCircle(c.id)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEDDF] text-[#2D5A43] text-xs font-bold rounded-xl transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة الحلقة</span>
                  </button>
                </div>
              ))}

              {archivedTracks.map(t => (
                <div key={t.id} className="p-4 bg-white rounded-2xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <RenderEntityIcon icon={t.icon} className="text-base" sproutClassName="w-4 h-4 text-[#96503E]" />
                      <strong className="text-xs text-stone-800">{t.name}</strong>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">مسار مؤرشف</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1">{t.code}</div>
                  </div>
                  <button
                    onClick={() => restoreTrack(t.id)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEDDF] text-[#2D5A43] text-xs font-bold rounded-xl transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة المسار</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Selected Circle Detailed Workspace */}
      {activeCircle && (
        <div className="bg-white p-6 rounded-3xl border border-[#8E5364]/30 shadow-md space-y-6 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <RenderEntityIcon icon={activeCircle.icon} className="text-2xl" sproutClassName="w-6 h-6 text-[#96503E]" />
                <h3 className="text-lg font-bold text-stone-900">
                  سجل حلقة {activeCircle.name}
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                المعلمة: <strong>{activeCircle.teacherName}</strong> • المشرفة: <strong>{activeCircle.supervisorName}</strong> • الأيام: <strong>{activeCircle.scheduleDays.join('، ')}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onNavigateToSection('attendance')}
                className="px-3 py-1.5 bg-[#EBF3EE] text-[#2D5A43] rounded-xl text-xs font-bold hover:bg-[#DCEADA] transition"
              >
                رصد الحضور
              </button>
              <button
                onClick={() => onNavigateToSection('recitation')}
                className="px-3 py-1.5 bg-[#F6EEF1] text-[#8E5364] rounded-xl text-xs font-bold hover:bg-[#EBDDE2] transition"
              >
                جلسة التسميع اليومي
              </button>
              <button
                type="button"
                onClick={() => handleOpenCircleModal(activeCircle)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="تعديل الحلقة"
                aria-label="تعديل الحلقة"
              >
                <Edit className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={(e) => confirmDeleteCircle(activeCircle, e)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 flex items-center justify-center transition cursor-pointer shadow-2xs active:scale-95 shrink-0"
                title="حذف الحلقة"
                aria-label="حذف الحلقة"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {/* Students in Circle Table + Dedicated Archive Tab */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCircleStudentTab('active')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    circleStudentTab === 'active'
                      ? 'bg-[#8E5364] text-white shadow-2xs'
                      : 'bg-[#FAF7F5] text-stone-600 hover:bg-stone-200/70 border border-stone-200'
                  }`}
                >
                  طالبات الحلقة المسجلات ({activeCircleStudents.length} / {activeCircle.maxStudents})
                </button>
                <button
                  type="button"
                  onClick={() => setCircleStudentTab('archived')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                    circleStudentTab === 'archived'
                      ? 'bg-[#7B3F30] text-white shadow-2xs'
                      : 'bg-[#F6EFEA] text-[#7B3F30] hover:bg-[#EDE0D6] border border-[#DFCEBF]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>الأرشيف / المؤرشفات ({archivedCircleStudents.length})</span>
                </button>
              </div>
              <button
                onClick={() => onNavigateToSection('students')}
                className="text-xs text-[#8E5364] font-bold hover:underline"
              >
                إدارة الطالبات وتوزيع الحلقات ←
              </button>
            </div>

            {circleStudentTab === 'archived' ? (
              archivedCircleStudents.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-[#DFCEBF] bg-[#FCFAF8]">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-[#F6EFEA] text-[#7B3F30] border-b border-[#DFCEBF]">
                        <th className="p-3">#</th>
                        <th className="p-3">كود الطالبة</th>
                        <th className="p-3">اسم الطالبة</th>
                        <th className="p-3">حالة الانقطاع / السبب</th>
                        <th className="p-3">الحفظ المحفوظ</th>
                        <th className="p-3">المعدل التراكمي</th>
                        <th className="p-3 text-center">استعادة وملف الإنجاز</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE6DE]">
                      {archivedCircleStudents.map((st, idx) => {
                        const score = allStudentScores[st.id];
                        return (
                          <tr key={st.id} className="hover:bg-[#FAF5F0] transition">
                            <td className="p-3 font-semibold text-stone-400">{idx + 1}</td>
                            <td className="p-3 font-mono text-[11px] text-stone-500">
                              <span className="privacy-phone">{st.code}</span>
                            </td>
                            <td className="p-3 font-bold text-stone-900">
                              <span className="privacy-student-name">{st.name}</span>
                            </td>
                            <td className="p-3">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[11px] font-bold">
                                <AlertTriangle className="w-3.5 h-3.5 text-[#9A5643]" />
                                <span>تجاوزت حد الغياب (منقطعة)</span>
                              </span>
                              {st.archivedReason && (
                                <div className="text-[10px] text-[#9A5643] mt-0.5">{st.archivedReason}</div>
                              )}
                            </td>
                            <td className="p-3 font-semibold text-stone-700">
                              {score?.newMemorizationPagesDone ?? 0} / {score?.newMemorizationPagesTarget ?? 0} ص
                            </td>
                            <td className="p-3 font-extrabold text-sm text-[#7B3F30]">
                              {score?.finalPercentage ?? 100}%
                            </td>
                            <td className="p-3 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerStudentTelegramAlert({
                                      studentName: st.name,
                                      circleName: activeCircle?.name || 'الحلقة القرآنية',
                                      absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                      telegramUsername: st.telegramUsername,
                                      showToast
                                    })
                                  }
                                  className="px-2.5 py-1.5 bg-[#FDF6F2] hover:bg-[#9A5643] text-[#9A5643] hover:text-white border border-[#E5C3B3] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>تنبيه تيليجرام</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => restoreStudent(st.id)}
                                  className="px-3 py-1.5 bg-[#EBF3EE] hover:bg-[#DCEADA] text-[#2D5A43] border border-[#B8D8C5] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>إلغاء الأرشفة واستعادة للحلقة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectStudent(st.id)}
                                  className="px-2.5 py-1.5 bg-[#8E5364] text-white rounded-lg text-[11px] font-semibold hover:bg-[#744251] transition cursor-pointer"
                                >
                                  ملف الإنجاز
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCopyModal(st)}
                                  className="p-1.5 text-stone-500 hover:text-[#9A5643] rounded-lg hover:bg-[#FAF6F2] transition cursor-pointer"
                                  title="نسخ الطالبة إلى مسار وحلقة أخرى"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-stone-500 bg-[#FAF7F5] rounded-2xl border border-dashed border-[#DFCEBF]">
                  لا توجد طالبات مؤرشفات في هذه الحلقة حالياً.
                </div>
              )
            ) : activeCircleStudents.length > 0 ? (
              <div className="overflow-x-auto rounded-2xl border border-stone-100">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F5] text-stone-600 border-b border-stone-200">
                      <th className="p-3">#</th>
                      <th className="p-3">كود الطالبة</th>
                      <th className="p-3">اسم الطالبة</th>
                      <th className="p-3">الرفيقة المعتمدة</th>
                      <th className="p-3">الحفظ المنجز</th>
                      <th className="p-3">نسبة الحضور</th>
                      <th className="p-3">المعدل التراكمي</th>
                      <th className="p-3">التقدير الحالي</th>
                      <th className="p-3 text-center">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {activeCircleStudents.map((st, idx) => {
                      const score = allStudentScores[st.id];
                      return (
                        <tr key={st.id} className="hover:bg-[#FAF7F9] transition">
                          <td className="p-3 font-semibold text-stone-400">{idx + 1}</td>
                          <td className="p-3 font-mono text-[11px] text-stone-500">
                            <span className="privacy-phone">{st.code}</span>
                          </td>
                          <td className="p-3 font-bold text-stone-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="privacy-student-name">{st.name}</span>
                              {(score?.absentUnexcusedCount ?? 0) >= 3 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#FDF6F2] text-[#9A5643] border border-[#E5C3B3] text-[10px] font-bold inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 text-[#9A5643]" />
                                  <span>تجاوزت حد الغياب (منقطعة)</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-stone-600">
                            {st.partnerStudentName ? (
                              <span className="inline-flex items-center gap-1 bg-[#F5ECE8] text-[#7A4B37] px-2 py-0.5 rounded-full text-[11px]">
                                <HeartHandshake className="w-3 h-3 text-[#9A5643]" />
                                <span className="privacy-student-name">{st.partnerStudentName}</span>
                              </span>
                            ) : (
                              <span className="text-stone-300 text-[11px]">غير معينة</span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="font-semibold text-stone-700">
                              {score?.newMemorizationPagesDone} / {score?.newMemorizationPagesTarget} ص
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="font-semibold text-[#2D5A43]">{score?.attendanceRate}%</span>
                          </td>
                          <td className="p-3">
                            <span className="font-extrabold text-sm text-stone-900">
                              {score?.finalPercentage}%
                            </span>
                          </td>
                          <td className="p-3">
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white inline-block"
                              style={{ backgroundColor: score?.gradeColor || '#2D5A43' }}
                            >
                              {score?.gradeLabel} (#{score?.rankInCircle})
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                              {(score?.absentUnexcusedCount ?? 0) >= 3 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerStudentTelegramAlert({
                                      studentName: st.name,
                                      circleName: activeCircle?.name || 'الحلقة القرآنية',
                                      absenceCount: Math.max(4, score?.absentUnexcusedCount ?? 4),
                                      telegramUsername: st.telegramUsername,
                                      showToast
                                    })
                                  }
                                  className="px-2.5 py-1 bg-[#FDF6F2] hover:bg-[#9A5643] text-[#9A5643] hover:text-white border border-[#E5C3B3] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>تنبيه تيليجرام</span>
                                </button>
                              )}
                              <button
                                onClick={() => onSelectStudent(st.id)}
                                className="px-3 py-1 bg-[#8E5364] text-white rounded-lg text-[11px] font-semibold hover:bg-[#744251] transition cursor-pointer"
                              >
                                ملف الإنجاز
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenCopyModal(st)}
                                className="p-1.5 text-stone-500 hover:text-[#9A5643] rounded-lg hover:bg-[#FAF6F2] transition cursor-pointer"
                                title="نسخ الطالبة إلى مسار وحلقة أخرى"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => archiveStudent(st.id, 'نقل إلى قسم المؤرشفات')}
                                className="px-2.5 py-1 bg-[#F6EFEA] hover:bg-[#7B3F30] text-[#7B3F30] hover:text-white border border-[#DFCEBF] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                                title="نقل إلى قسم المؤرشفات"
                              >
                                <Archive className="w-3 h-3" />
                                <span>نقل إلى قسم المؤرشفات</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-stone-400 bg-stone-50 rounded-2xl">
                لا توجد طالبات مسجلات في هذه الحلقة بعد.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Deletion / Archiving */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                تأكيد حذف {confirmDelete.type === 'circle' ? 'الحلقة' : 'المسار'}
              </h3>
              <p className="text-sm font-bold text-rose-700">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 font-bold mt-0.5">
                «{confirmDelete.name}»
              </p>
            </div>

            <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1.5 leading-relaxed text-center">
              <p>
                سيتم حذف {confirmDelete.type === 'circle' ? 'الحلقة' : 'المسار'} فوراً وتحديث القائمة والمزامنة سحابياً
                {confirmDelete.studentsCount ? ` (يوجد ${confirmDelete.studentsCount} طالبة مسجلة)` : ''}.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-stone-600 text-xs rounded-xl hover:bg-stone-100 font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmDelete}
                className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                title="نقل للأرشيف بدلاً من الحذف النهائي"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>أرشفة مؤقتة</span>
              </button>
              <button
                type="button"
                onClick={executePermanentDelete}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                title="حذف نهائي فوري من قاعدة البيانات السحابية"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Track Modal */}
      {trackModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3 border-b border-stone-100 pb-2">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                {editingTrack ? 'تعديل بيانات المسار' : 'إضافة مسار قرآني جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTrack} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">اسم المسار</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: مسار إتقان وضبط المتشابهات"
                  value={trackForm.name}
                  onChange={e => setTrackForm({ ...trackForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">رمز المسار الكودي</label>
                <input
                  type="text"
                  placeholder="مثال: MG-MUT"
                  value={trackForm.code}
                  onChange={e => setTrackForm({ ...trackForm, code: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                />
              </div>

              {/* خانة وصف ونبذة عن المسار المضافة والمحسنة */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-stone-700">وصف المسار وأهدافه</label>
                <textarea
                  rows={3}
                  placeholder="اكتبي هنا نبذة تعريفية عن المسار، أهدافه، والفئة المستهدفة..."
                  value={trackForm.description}
                  onChange={e => setTrackForm({ ...trackForm, description: e.target.value })}
                  className="w-full p-2.5 border border-stone-200 rounded-xl text-xs leading-relaxed focus:ring-2 focus:ring-[#8E5364] resize-none"
                />
              </div>

              {/* Track Icon & Emoji Picker */}
              <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-700">
                      أيقونة وإيموجي المسار:
                    </label>
                    <span className="text-[11px] text-stone-500">
                      تظهر في رأس المسار، وبطاقات الحلقات، وقوائم التبديل
                    </span>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#8E5364]/30 shadow-xs flex items-center justify-center text-2xl">
                    <RenderEntityIcon
                      icon={trackForm.icon || '📖'}
                      className="text-2xl"
                      sproutClassName="w-5 h-5 text-[#96503E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-8 gap-1.5 p-2 bg-white rounded-xl border border-stone-200 max-h-36 overflow-y-auto">
                  {TRACK_EMOJIS.map((emoji) => {
                    const isSelected = trackForm.icon === emoji;

                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setTrackForm(prev => ({ ...prev, icon: emoji }))}
                        className={`h-8 w-8 rounded-lg flex items-center justify-center text-lg transition cursor-pointer hover:scale-115 active:scale-90 ${
                          isSelected
                            ? 'bg-[#8E5364] text-white ring-2 ring-[#8E5364] shadow-xs'
                            : 'hover:bg-stone-100 text-stone-800'
                        }`}
                        title={emoji === '🪴' ? 'نبتة 🪴' : emoji === '🌱' ? 'فسيلة 🌱' : emoji === '🌿' ? 'ريحان 🌿' : emoji}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1 text-xs text-stone-600">
                  <span>أو اكتبي رمزاً مخصصاً:</span>
                  <input
                    type="text"
                    maxLength={8}
                    value={trackForm.icon}
                    onChange={e => setTrackForm(prev => ({ ...prev, icon: e.target.value }))}
                    placeholder="🪴"
                    className="w-20 px-2 py-1 text-center border border-stone-200 rounded-lg text-sm bg-white font-bold"
                  />
                </div>
              </div>

              {/* Track Logo Upload & Custom Text Logo */}
              <div className="p-3 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-stone-700">شعار أو صورة المسار:</label>
                  {(trackForm.logoUrl || trackForm.textLogo.trim()) && (
                    <button
                      type="button"
                      onClick={() => setTrackForm(prev => ({ ...prev, logoUrl: '', textLogo: '' }))}
                      className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                    >
                      إزالة الشعار
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <label className="px-3 py-1.5 bg-white border border-stone-300 hover:border-theme-primary rounded-xl text-xs font-bold text-stone-700 cursor-pointer flex items-center gap-1.5 shadow-2xs transition">
                    <span>رفع شعار المسار من الجهاز 🖼️</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleTrackLogoUpload}
                      className="hidden"
                    />
                  </label>

                  {trackForm.logoUrl && (
                    <img
                      src={trackForm.logoUrl}
                      alt="شعار المسار"
                      className="w-8 h-8 rounded-lg object-contain border border-stone-200 bg-white p-0.5"
                    />
                  )}

                  {!trackForm.logoUrl && trackForm.textLogo.trim() && (
                    <RenderEntityIcon icon={trackForm.textLogo.trim()} />
                  )}
                </div>

                <div className="pt-2 border-t border-stone-200/70 space-y-1.5">
                  <label className="block text-[11px] font-bold text-stone-600">
                    أو اكتبي شعاراً نصياً للمسار:
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={trackForm.textLogo}
                    onChange={e =>
                      setTrackForm(prev => ({
                        ...prev,
                        textLogo: e.target.value,
                        logoUrl: e.target.value.trim() ? '' : prev.logoUrl
                      }))
                    }
                    placeholder="مثال: مشكاة الغيم"
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-theme-primary/30 focus:border-theme-primary"
                  />
                </div>
              </div>

              {/* رسوم الاشتراك المالي المستقل للمسار */}
              <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <CreditCard className="w-4 h-4 text-[#8E5364]" />
                  <span>رسوم الاشتراك المالي الخاصة بالمسار</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">مبلغ الاشتراك (ر.س) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={trackForm.subscriptionFee.amount}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        subscriptionFee: {
                          ...prev.subscriptionFee,
                          amount: Number(e.target.value) || 0
                        }
                      }))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">دورية التحصيل</label>
                    <select
                      value={trackForm.subscriptionFee.period}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        subscriptionFee: {
                          ...prev.subscriptionFee,
                          period: e.target.value as any
                        }
                      }))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white font-bold"
                    >
                      <option value="monthly">شهرياً (لكل شهر هجري)</option>
                      <option value="term">فصلياً (لكل فصل دراسي)</option>
                      <option value="annual">سنوياً</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">ملاحظات وشروط رسوم المسار</label>
                  <input
                    type="text"
                    placeholder="مثال: يشمل الحقيبة ومتابعة التسميع اليومي والشهادة المعتمدة"
                    value={trackForm.subscriptionFee.notes || ''}
                    onChange={e => setTrackForm(prev => ({
                      ...prev,
                      subscriptionFee: {
                        ...prev.subscriptionFee,
                        notes: e.target.value
                      }
                    }))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white"
                  />
                </div>

                {/* التسعير التلقائي حسب موعد التسجيل (هجري) */}
                {(() => {
                  const autoPricing = trackForm.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING;
                  const resolvedPreview = resolveTrackSubscriptionFee(
                    { subscriptionFee: trackForm.subscriptionFee },
                    undefined,
                    trackForm.subscriptionFee.amount
                  );

                  return (
                    <div className="pt-2.5 mt-1 border-t border-stone-200/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="block text-[11px] font-bold text-stone-800">
                            التسعير التلقائي حسب موعد التسجيل (هجري)
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoPricing.enabled}
                          onClick={() =>
                            setTrackForm(prev => ({
                              ...prev,
                              subscriptionFee: {
                                ...prev.subscriptionFee,
                                autoPricing: {
                                  ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                  enabled: !autoPricing.enabled
                                }
                              }
                            }))
                          }
                          className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer shrink-0 ${
                            autoPricing.enabled
                              ? 'bg-theme-primary text-white border-theme-primary shadow-2xs'
                              : 'bg-white text-stone-700 border-stone-200 hover:border-theme-primary/50'
                          }`}
                        >
                          <span
                            className={`w-7 h-4 rounded-full p-0.5 transition flex items-center ${
                              autoPricing.enabled ? 'bg-white/30 justify-start' : 'bg-stone-200 justify-end'
                            }`}
                          >
                            <span className="w-3 h-3 rounded-full bg-white shadow-xs block" />
                          </span>
                          <span>تفعيل التسعير التلقائي (تسجيل مبكر / تسجيل عام)</span>
                        </button>
                      </div>

                      {autoPricing.enabled && (
                        <div className="space-y-2.5 p-3 bg-white rounded-2xl border border-[#E5C3B3] shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#FDF6F2] text-theme-primary border border-[#E5C3B3] text-[11px] font-bold">
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span>{resolvedPreview.statusBadge}</span>
                            </span>
                            <span className="text-[10px] text-stone-400 font-mono">
                              اليوم الهجري: {resolvedPreview.hijriDay}
                            </span>
                          </div>

                          {/* الصف الأول: التسجيل المبكر */}
                          <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                            <span className="block text-[11px] font-bold text-theme-primary">
                              التسجيل المبكر (Early Registration)
                            </span>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">من يوم</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={autoPricing.earlyRegistration.startDay}
                                  onChange={e => {
                                    const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          earlyRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                            startDay: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">إلى يوم</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={autoPricing.earlyRegistration.endDay}
                                  onChange={e => {
                                    const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          earlyRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                            endDay: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">السعر ﷼</label>
                                <input
                                  type="number"
                                  min={0}
                                  value={autoPricing.earlyRegistration.price}
                                  onChange={e => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          earlyRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.earlyRegistration || DEFAULT_TRACK_AUTO_PRICING.earlyRegistration),
                                            price: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center text-theme-primary"
                                />
                              </div>
                            </div>
                          </div>

                          {/* الصف الثاني: التسجيل العام */}
                          <div className="p-2.5 rounded-xl bg-[#FCFAF8] border border-stone-200 space-y-1.5">
                            <span className="block text-[11px] font-bold text-stone-700">
                              التسجيل العام (General Registration)
                            </span>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">من يوم</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={autoPricing.generalRegistration.startDay}
                                  onChange={e => {
                                    const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          generalRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                            startDay: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">إلى يوم</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={autoPricing.generalRegistration.endDay}
                                  onChange={e => {
                                    const val = Math.min(30, Math.max(1, Number(e.target.value) || 1));
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          generalRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                            endDay: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-stone-500 mb-0.5">السعر ﷼</label>
                                <input
                                  type="number"
                                  min={0}
                                  value={autoPricing.generalRegistration.price}
                                  onChange={e => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setTrackForm(prev => ({
                                      ...prev,
                                      subscriptionFee: {
                                        ...prev.subscriptionFee,
                                        autoPricing: {
                                          ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                          generalRegistration: {
                                            ...(prev.subscriptionFee.autoPricing?.generalRegistration || DEFAULT_TRACK_AUTO_PRICING.generalRegistration),
                                            price: val
                                          }
                                        }
                                      }
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl text-xs bg-white font-mono font-bold text-center text-theme-primary"
                                />
                              </div>
                            </div>
                          </div>

                          {/* مدة الدورة المخصصة (اختياري) */}
                          <div>
                            <label className="block text-[10px] font-bold text-stone-600 mb-1">
                              مدة الدورة المخصصة (اختياري)
                            </label>
                            <input
                              type="text"
                              placeholder="مثال: من ١٥ رجب إلى ١٥ شعبان أو منتصف الشهر إلى منتصف الشهر التالي"
                              value={trackForm.subscriptionFee.customCycleSpan || ''}
                              onChange={e =>
                                setTrackForm(prev => ({
                                  ...prev,
                                  subscriptionFee: {
                                    ...prev.subscriptionFee,
                                    customCycleSpan: e.target.value,
                                    autoPricing: {
                                      ...(prev.subscriptionFee.autoPricing || DEFAULT_TRACK_AUTO_PRICING),
                                      customCycleSpan: e.target.value
                                    }
                                  }
                                }))
                              }
                              className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-[#FCFAF8] font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-theme-primary/25 focus:border-theme-primary"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* متطلبات الواجبات ونظام وسير عمل المسار */}
              <div className="p-3.5 bg-[#FCFAF8] rounded-2xl border border-stone-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <Sliders className="w-4 h-4 text-[#8E5364]" />
                  <span>متطلبات الواجبات وسير العمل بالمسار</span>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                    <input
                      type="checkbox"
                      checked={trackForm.systemRules.atqiniHomeworkRequired}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        systemRules: {
                          ...prev.systemRules,
                          atqiniHomeworkRequired: e.target.checked
                        }
                      }))}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                    />
                    <span className="font-bold text-stone-700">اشتراط واجبات أتقني التجويدية لهذا المسار</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                    <input
                      type="checkbox"
                      checked={trackForm.systemRules.earlyPreparation}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        systemRules: {
                          ...prev.systemRules,
                          earlyPreparation: e.target.checked
                        }
                      }))}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                    />
                    <span className="font-bold text-stone-700">إلزامية بطاقة التحضير المبكر قبل بدء الحلقة</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                    <input
                      type="checkbox"
                      checked={trackForm.systemRules.thursdayChallenges}
                      onChange={e => setTrackForm(prev => ({
                        ...prev,
                        systemRules: {
                          ...prev.systemRules,
                          thursdayChallenges: e.target.checked
                        }
                      }))}
                      className="rounded text-[#8E5364] focus:ring-[#8E5364]"
                    />
                    <span className="font-bold text-stone-700">تفعيل تحديات الخميس التنافسية والمراجعة الثنائية</span>
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">تفاصيل آلية وسير العمل اليومية للمسار</label>
                  <textarea
                    rows={2}
                    placeholder="شرح الخطوات اليومية للتسميع والمراجعة والواجبات الخاصة بهذا المسار..."
                    value={trackForm.systemRules.detailedWorkflowText || ''}
                    onChange={e => setTrackForm(prev => ({
                      ...prev,
                      systemRules: {
                        ...prev.systemRules,
                        detailedWorkflowText: e.target.value
                      }
                    }))}
                    className="w-full p-2.5 border border-stone-200 rounded-xl text-xs bg-white resize-none"
                  />
                </div>
              </div>

              {/* Track Mastery Guide Shortcut */}
              {editingTrack && (
                <div className="p-3 bg-[#FAF7F5] rounded-2xl border border-[#E2D5CC] flex items-center justify-between gap-3">
                  <div className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-theme-primary" />
                    <span>معايير دليل الإتقان وضوابط التسميع</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackModalOpen(false);
                      setSelectedTrackDetailId(editingTrack.id);
                    }}
                    title="تعديل المعايير"
                    aria-label="تعديل المعايير"
                    className="w-10 h-10 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white transition flex items-center justify-center shadow-2xs shrink-0 active:scale-95 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                {editingTrack && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrackModalOpen(false);
                      confirmDeleteTrack(editingTrack);
                    }}
                    title="حذف المسار"
                    aria-label="حذف المسار"
                    className="w-10 h-10 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                  </button>
                )}
                <div className="flex items-center gap-2 mr-auto">
                  <button
                    type="button"
                    onClick={() => setTrackModalOpen(false)}
                    className="px-4 py-2.5 text-stone-600 text-xs font-bold rounded-xl hover:bg-stone-100 transition active:scale-95 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-theme-primary hover:bg-theme-primary-hover text-white text-xs font-bold rounded-xl shadow-xs transition active:scale-95 cursor-pointer touch-manipulation"
                  >
                    حفظ المسار
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Circle Modal */}
      {circleModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-stone-900 text-base font-quran">
                {editingCircle ? 'تعديل بيانات الحلقة' : 'إضافة حلقة جديدة للمسار'}
              </h3>
              <button onClick={() => setCircleModalOpen(false)} className="text-stone-400 hover:text-stone-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCircle} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">اسم الحلقة *</label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: حلقة راسخات (٤)"
                    value={circleForm.name}
                    onChange={e => setCircleForm({ ...circleForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:ring-2 focus:ring-[#8E5364]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">المسار التابعة له *</label>
                  <select
                    value={circleForm.trackId}
                    onChange={e => setCircleForm({ ...circleForm, trackId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {tracks.filter(t => !t.isArchived).map(t => (
                      <option key={t.id} value={t.id}>{(t.name || '').replace(/[🪴🤎]/g, '').trim()}</option>
                    ))}
                  </select>
                </div>
              </div>

              <CircleIconPicker
                selectedIcon={circleForm.icon || '📖'}
                onSelectIcon={(icon) => setCircleForm(prev => ({ ...prev, icon }))}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">معلمة الحلقة</label>
                  <select
                    value={circleForm.teacherId}
                    onChange={e => setCircleForm({ ...circleForm, teacherId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {teachers.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.title})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">مشرفة الحلقة</label>
                  <select
                    value={circleForm.supervisorId}
                    onChange={e => setCircleForm({ ...circleForm, supervisorId: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-[#8E5364]"
                  >
                    {supervisors.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.title})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">الحد الأقصى للطالبات</label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={circleForm.maxStudents}
                    onChange={e => setCircleForm({ ...circleForm, maxStudents: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">وقت البدء</label>
                  <input
                    type="time"
                    value={circleForm.startTime}
                    onChange={e => setCircleForm({ ...circleForm, startTime: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">وقت الانتهاء</label>
                  <input
                    type="time"
                    value={circleForm.endTime}
                    onChange={e => setCircleForm({ ...circleForm, endTime: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  آخر موعد لقبول بطاقة التحضير المبكر (ساعة التحضير المبكر ⭐)
                </label>
                <input
                  type="time"
                  value={circleForm.earlyPrepCutoffTime}
                  onChange={e => setCircleForm({ ...circleForm, earlyPrepCutoffTime: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                {editingCircle && (
                  <button
                    type="button"
                    onClick={() => {
                      setCircleModalOpen(false);
                      confirmDeleteCircle(editingCircle);
                    }}
                    className="flex items-center gap-1 text-rose-600 hover:text-rose-800 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>أرشفة / حذف الحلقة</span>
                  </button>
                )}
                <div className="flex items-center gap-2 mr-auto">
                  <button
                    type="button"
                    onClick={() => setCircleModalOpen(false)}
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
              </div>
            </form>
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
                  {tracks.filter(t => !t.isArchived).map(t => {
                    const currentCircle = circles.find(c => c.id === studentToCopy.circleId);
                    const isCurrentTrack = t.id === (studentToCopy.trackId || currentCircle?.trackId);
                    return (
                      <option key={t.id} value={t.id}>
                        {(t.name || '').replace(/[🪴🤎]/g, '').trim()}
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

    </div>
  );
};
