import React, { useState, useMemo } from 'react';
import { 
  ArrowRight, Settings, Users, BookOpen, Layers, 
  CheckCircle2, Clock, AlertCircle, Edit3, Plus, 
  Sparkles, Trash2, X, Check, ShieldCheck, BookmarkCheck,
  Award, Calendar, MessageSquareQuote
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { hasFullAccess, Track, CustomMasteryCriterion, Circle, Student, isStudentEffectivelyArchived, isSaqaaTrack, TrackCustomRequirement } from '../types';
import { RenderEntityIcon } from '../components/CircleIconLibrary';
import { HijriJoinDateSelector, formatHijriShort } from '../utils/hijriDate';

interface TrackDetailViewProps {
  trackId: string;
  onBack?: () => void;
  onNavigateToSection?: (section: string) => void;
}

export const TrackDetailView: React.FC<TrackDetailViewProps> = ({ 
  trackId, 
  onBack, 
  onNavigateToSection 
}) => {
  const { 
    tracks, circles, students, users, currentUser,
    updateTrack, updateTrackSystemRules,
    updateCircle, deleteCircle,
    updateStudent, deleteStudent
  } = useApp();

  const [showEditModal, setShowEditModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'mastery' | 'rules' | 'circles' | 'students'>('mastery');

  // إدارة تعديل وحذف الحلقات والطالبات داخل تفاصيل المسار
  const [editingCircle, setEditingCircle] = useState<Circle | null>(null);
  const [circleForm, setCircleForm] = useState({
    name: '',
    trackId: '',
    teacherId: '',
    teacherName: '',
    supervisorId: '',
    supervisorName: '',
    maxStudents: 15,
    scheduleDays: [] as string[]
  });
  const [circleToDelete, setCircleToDelete] = useState<Circle | null>(null);

  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [studentForm, setStudentForm] = useState({
    name: '',
    trackId: '',
    circleId: '',
    phone: '',
    joinDate: '1448-01-01'
  });
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);

  // صلاحية تعديل معايير المسار
  const canEditCriteria = hasFullAccess(currentUser) || !!currentUser?.permissions?.canEditTrackCriteria;

  // حالة إضافة معيار جديد مخصص داخل النافذة
  const [newCriterionTitle, setNewCriterionTitle] = useState('');
  const [newCriterionCount, setNewCriterionCount] = useState<number>(3);
  const [newCriterionUnit, setNewCriterionUnit] = useState('مرات');

  const track = tracks.find(t => t.id === trackId) || tracks[0];
  const isSaqaa = isSaqaaTrack(track);

  const handleBackNavigation = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (onBack) {
      onBack();
    }
    if (onNavigateToSection) {
      onNavigateToSection('tracks_circles');
    }
  };

  const trackCircles = useMemo(() => {
    if (!track) return [];
    return circles.filter(c => c.trackId === track.id && !c.isArchived);
  }, [circles, track]);

  const trackStudents = useMemo(() => {
    if (!track) return [];
    return students.filter(s => s.trackId === track.id && !isStudentEffectivelyArchived(s, circles, tracks));
  }, [students, circles, tracks, track]);

  // المعايير الموحدة للمسار (كلها زي بعض)
  const unifiedCriteriaList = useMemo(() => {
    const mg = track?.systemRules?.masteryGuide;
    if (mg?.unifiedCriteria && mg.unifiedCriteria.length > 0) {
      return mg.unifiedCriteria;
    }
    const list: Array<{ id: string; title: string; count: number; unit: string; description?: string }> = [
      { id: 'crit-listen', title: 'الاستماع للمقرئ', count: mg?.listenToReciterTimes || 5, unit: 'مرات تكرار', description: 'الاستماع المتقن لمصحف الترتيل بصوت أحد مشاهير القراء المعتمدين لضبط الأداء والتجويد (3 درجات).' },
      { id: 'crit-recite', title: 'التلاوة نظراً من المصحف', count: mg?.reciteLookingTimes || 5, unit: 'مرات تلاوة', description: 'القراءة البصرية من المصحف مع مطابقة مخارج الحروف والوقف والابتداء ورسم المصحف (3 درجات).' },
      { id: 'crit-repeat', title: 'التكرار المتقن غيباً', count: mg?.masteryRepetitionTimes || 10, unit: 'مرة غيباً', description: 'التكرار الغيبي المركز للآيات حتى بلوغ درجة الانسيابية التامة ورسوخ الحفظ في الصدر (4 درجات).' }
    ];
    if (mg?.customCriteria && Array.isArray(mg.customCriteria)) {
      mg.customCriteria.forEach((c, idx) => {
        list.push({
          id: c.id || `crit-custom-${idx}`,
          title: c.title,
          count: c.count || 1,
          unit: c.unit || 'مرات',
          description: c.description || 'معيار معتمد لتعزيز جودة الأداء والإتقان القرآني.'
        });
      });
    }
    return list;
  }, [track]);

  // إعدادات المسار المنهجية
  const [editFormData, setEditFormData] = useState({
    name: track?.name || '',
    description: track?.description || '',
    earlyPrep: track?.systemRules?.earlyPreparation ?? true,
    atqiniReq: track?.systemRules?.atqiniHomeworkRequired ?? true,
    thursdayChallenges: track?.systemRules?.thursdayChallenges ?? true,
    customPlans: track?.systemRules?.customPlansAllowed ?? false,
    workflowText: track?.systemRules?.detailedWorkflowText || '',
    minorRevAmount: track?.systemRules?.masteryGuide?.minorRevisionAmount || 'آخر ٣ أوجه',
    tamkeenRevAmount: track?.systemRules?.masteryGuide?.tamkeenRevisionAmount || 'ربع حزب',
    dailyCumulativeRevision: track?.systemRules?.dailyCumulativeRevision || 'المراجعة التراكمية اليومية المستمرة طوال ٥ أيام الحفظ الذاتي',
    weeklyExamRuleText: track?.systemRules?.weeklyExamRuleText || 'التسميع والاختبار الأسبوعي يوم السبت أو الأحد (صفر حفظ جديد)',
    customRequirements: (track?.systemRules?.customRequirements || []) as TrackCustomRequirement[],
    criteriaList: [] as Array<{ id: string; title: string; count: number; unit: string; description?: string }>
  });
  const [newRequirementTitle, setNewRequirementTitle] = useState('');

  const buildSaqaaDefaultMethodCards = (trackObj?: Track | null): TrackCustomRequirement[] => [
    {
      id: 'saqaa-method-daily-self',
      title: 'آلية الحفظ الذاتي والمهام اليومية (٥ أيام أسبوعياً)',
      badgeText: '٥ أيام أسبوعياً',
      description:
        'تسميع السبت: حفظ ذاتي من الأحد إلى الخميس | تسميع الخميس: حفظ ذاتي من السبت إلى الأربعاء (المهام: الاستماع للقارئ، السرد الذاتي نظراً، السرد غيباً، السرد في الصلاة، السرد مع الرفيقة، والمراجعة التراكمية).',
      enabled: true
    },
    {
      id: 'saqaa-method-cumulative-rev',
      title: 'المراجعة التراكمية اليومية',
      badgeText: 'أساسي يومياً',
      description:
        'تبدأ يومياً من اليوم الثاني في الدورة حتى نهاية الأسبوع الرابع، بسحب المحفوظ السابق يوماً بيوم (مثلاً: يوم الأربعاء تحفظ جديدها وتراجع الأحد والاثنين والثلاثاء).',
      enabled: true
    },
    {
      id: 'saqaa-method-weekly-recitation',
      title: 'التسميع الأسبوعي (جلسة واحدة)',
      badgeText: 'جلسة أسبوعية',
      description:
        'التحضير بالملصق في يوم التسميع (السبت أو الخميس) بدون أي مهام يومية (لا استماع ولا سرد ولا حفظ جديد) — تسميع مباشر عند المعلمة فقط.',
      enabled: true
    },
    {
      id: 'saqaa-method-early-achievement',
      title: 'الإنجاز المبكر',
      badgeText: trackObj?.systemRules?.earlyPreparation !== false ? 'مفعلة وإلزامية' : 'اختيارية',
      description: 'خلال أيام الحفظ الذاتي الخمسة فقط (للإنجاز من ٥ فجراً إلى ٥ عصراً).',
      enabled: trackObj?.systemRules?.earlyPreparation ?? true,
      systemKey: 'earlyPreparation'
    },
    {
      id: 'saqaa-method-continuous-challenges',
      title: 'التحديات المستمرة',
      badgeText: 'مستمرة ومرنة',
      description:
        'تحديات متنوعة ومستمرة (يومية، تنافسية بين المجموعات، وفردية بين الطالبات) بدون تقييدها بيوم الخميس.',
      enabled: trackObj?.systemRules?.thursdayChallenges ?? true,
      systemKey: 'thursdayChallenges'
    }
  ];

  const saqaaMethodCards = useMemo<TrackCustomRequirement[]>(() => {
    if (!isSaqaa || !track) return [];
    const saved = Array.isArray(track.systemRules?.customRequirements)
      ? track.systemRules.customRequirements
      : [];
    if (track.systemRules?.saqaaMethodCardsInitialized) {
      return saved;
    }
    const defaults = buildSaqaaDefaultMethodCards(track);
    const legacyDefaultIds = new Set(['rule-early-prep', 'rule-thursday-challenges']);
    const extraSaved = saved.filter(
      item => !legacyDefaultIds.has(item.id) && !defaults.some(d => d.id === item.id)
    );
    return [...defaults, ...extraSaved];
  }, [isSaqaa, track]);

  const [editingMethodCardId, setEditingMethodCardId] = useState<string | null>(null);
  const [methodCardDraft, setMethodCardDraft] = useState<{
    title: string;
    badgeText: string;
    description: string;
    enabled: boolean;
  }>({ title: '', badgeText: '', description: '', enabled: true });
  const [addingMethodCard, setAddingMethodCard] = useState(false);
  const [newMethodCardDraft, setNewMethodCardDraft] = useState<{
    title: string;
    badgeText: string;
    description: string;
    enabled: boolean;
  }>({ title: '', badgeText: 'مفعّل', description: '', enabled: true });

  const sanitizeCustomRequirementsForSave = (list: TrackCustomRequirement[]): TrackCustomRequirement[] =>
    list
      .map(item => {
        const clean: TrackCustomRequirement = {
          id: item.id || `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: (item.title || '').trim(),
          description: (item.description || '').trim(),
          badgeText: (item.badgeText || '').trim(),
          enabled: item.enabled !== false
        };
        if (item.systemKey) {
          clean.systemKey = item.systemKey;
        }
        return clean;
      })
      .filter(item => item.title.length > 0);

  const persistSaqaaMethodCards = async (nextCards: TrackCustomRequirement[]) => {
    if (!track) return;
    const cleaned = sanitizeCustomRequirementsForSave(nextCards);
    const earlyCard = cleaned.find(
      r => r.systemKey === 'earlyPreparation' || r.id === 'saqaa-method-early-achievement' || r.id === 'rule-early-prep'
    );
    const challengeCard = cleaned.find(
      r => r.systemKey === 'thursdayChallenges' || r.id === 'saqaa-method-continuous-challenges' || r.id === 'rule-thursday-challenges'
    );
    await updateTrackSystemRules(track.id, {
      ...(earlyCard ? { earlyPreparation: earlyCard.enabled } : {}),
      ...(challengeCard ? { thursdayChallenges: challengeCard.enabled } : {}),
      customRequirements: cleaned,
      workflowRulesInitialized: true,
      saqaaMethodCardsInitialized: true
    });
  };

  const handleOpenEditModal = () => {
    if (track) {
      const resolvedReqs: TrackCustomRequirement[] = isSaqaa
        ? saqaaMethodCards.map(r => ({ ...r }))
        : Array.isArray(track.systemRules?.customRequirements)
        ? track.systemRules.customRequirements.map(r => ({ ...r }))
        : [];
      setEditFormData({
        name: track.name || '',
        description: track.description || '',
        earlyPrep: track.systemRules?.earlyPreparation ?? true,
        atqiniReq: track.systemRules?.atqiniHomeworkRequired ?? true,
        thursdayChallenges: track.systemRules?.thursdayChallenges ?? true,
        customPlans: track.systemRules?.customPlansAllowed ?? false,
        workflowText: track.systemRules?.detailedWorkflowText || '',
        minorRevAmount: track.systemRules?.masteryGuide?.minorRevisionAmount || 'آخر ٣ أوجه',
        tamkeenRevAmount: track.systemRules?.masteryGuide?.tamkeenRevisionAmount || 'ربع حزب',
        dailyCumulativeRevision: track.systemRules?.dailyCumulativeRevision || 'المراجعة التراكمية اليومية المستمرة طوال ٥ أيام الحفظ الذاتي',
        weeklyExamRuleText: track.systemRules?.weeklyExamRuleText || 'التسميع والاختبار الأسبوعي يوم السبت أو الخميس (صفر حفظ جديد)',
        customRequirements: resolvedReqs,
        criteriaList: unifiedCriteriaList.map(c => ({ ...c }))
      });
    }
    setNewRequirementTitle('');
    setShowEditModal(true);
  };

  const handleAddCriterionToForm = () => {
    if (!newCriterionTitle.trim()) return;
    const newCrit = {
      id: `crit-${Date.now()}`,
      title: newCriterionTitle.trim(),
      count: Number(newCriterionCount) || 1,
      unit: newCriterionUnit || 'مرات',
      description: 'معيار معتمد لتعزيز جودة الأداء والإتقان القرآني.'
    };
    setEditFormData(prev => ({
      ...prev,
      criteriaList: [...prev.criteriaList, newCrit]
    }));
    setNewCriterionTitle('');
  };

  const handleRemoveCriterionFromForm = (id: string) => {
    setEditFormData(prev => ({
      ...prev,
      criteriaList: prev.criteriaList.filter(c => c.id !== id)
    }));
  };

  const handleDirectDeleteCriterion = async (id: string) => {
    if (!track) return;
    const updatedList = unifiedCriteriaList.filter(c => c.id !== id);
    const listenItem = updatedList.find(c => c.id === 'crit-listen' || c.title.includes('استماع'));
    const reciteItem = updatedList.find(c => c.id === 'crit-recite' || c.title.includes('نظراً'));
    const repeatItem = updatedList.find(c => c.id === 'crit-repeat' || c.title.includes('تكرار'));

    await updateTrackSystemRules(track.id, {
      masteryGuide: {
        ...(track.systemRules?.masteryGuide || {
          minorRevisionAmount: 'آخر ٣ أوجه',
          tamkeenRevisionAmount: 'ربع حزب',
          pointsPerCondition: 2
        }),
        unifiedCriteria: updatedList,
        listenToReciterTimes: listenItem?.count || 3,
        reciteLookingTimes: reciteItem?.count || 5,
        masteryRepetitionTimes: repeatItem?.count || 20,
        customCriteria: updatedList.filter(c => c.id !== 'crit-listen' && c.id !== 'crit-recite' && c.id !== 'crit-repeat')
      }
    });
  };

  const handleSaveTrackRules = async () => {
    if (!track) return;

    const listenItem = editFormData.criteriaList.find(c => c.id === 'crit-listen' || c.title.includes('استماع'));
    const reciteItem = editFormData.criteriaList.find(c => c.id === 'crit-recite' || c.title.includes('نظراً'));
    const repeatItem = editFormData.criteriaList.find(c => c.id === 'crit-repeat' || c.title.includes('تكرار'));

    const cleanedCustomReqs = sanitizeCustomRequirementsForSave(editFormData.customRequirements);
    const earlyRule = cleanedCustomReqs.find(
      r => r.systemKey === 'earlyPreparation' || r.id === 'saqaa-method-early-achievement' || r.id === 'rule-early-prep'
    );
    const thursdayRule = cleanedCustomReqs.find(
      r => r.systemKey === 'thursdayChallenges' || r.id === 'saqaa-method-continuous-challenges' || r.id === 'rule-thursday-challenges'
    );

    await updateTrack(track.id, {
      name: editFormData.name,
      description: editFormData.description,
      systemRules: {
        earlyPreparation: isSaqaa ? (earlyRule ? earlyRule.enabled : false) : editFormData.earlyPrep,
        atqiniHomeworkRequired: isSaqaa ? false : editFormData.atqiniReq,
        thursdayChallenges: isSaqaa ? (thursdayRule ? thursdayRule.enabled : false) : editFormData.thursdayChallenges,
        customPlansAllowed: editFormData.customPlans,
        detailedWorkflowText: editFormData.workflowText,
        ...(isSaqaa
          ? {
              dailyCumulativeRevision: editFormData.dailyCumulativeRevision,
              weeklyExamRuleText: editFormData.weeklyExamRuleText,
              customRequirements: cleanedCustomReqs,
              workflowRulesInitialized: true,
              saqaaMethodCardsInitialized: true
            }
          : {}),
        masteryGuide: {
          unifiedCriteria: editFormData.criteriaList,
          listenToReciterTimes: listenItem?.count || 3,
          reciteLookingTimes: reciteItem?.count || 5,
          masteryRepetitionTimes: repeatItem?.count || 20,
          minorRevisionAmount: editFormData.minorRevAmount,
          tamkeenRevisionAmount: editFormData.tamkeenRevAmount,
          pointsPerCondition: 2,
          customCriteria: editFormData.criteriaList.filter(c => c.id !== 'crit-listen' && c.id !== 'crit-recite' && c.id !== 'crit-repeat')
        }
      }
    });

    setShowEditModal(false);
  };

  const handleOpenEditCircle = (c: Circle) => {
    setEditingCircle(c);
    setCircleForm({
      name: c.name || '',
      trackId: c.trackId || track?.id || '',
      teacherId: c.teacherId || '',
      teacherName: c.teacherName || '',
      supervisorId: c.supervisorId || '',
      supervisorName: c.supervisorName || '',
      maxStudents: c.maxStudents || 15,
      scheduleDays: c.scheduleDays ? [...c.scheduleDays] : ['الأحد', 'الثلاثاء', 'الخميس']
    });
  };

  const handleSaveCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCircle || !circleForm.name.trim()) return;
    await updateCircle(editingCircle.id, {
      name: circleForm.name.trim(),
      trackId: circleForm.trackId || editingCircle.trackId,
      teacherId: circleForm.teacherId || editingCircle.teacherId,
      teacherName: circleForm.teacherName.trim(),
      supervisorId: circleForm.supervisorId || editingCircle.supervisorId,
      supervisorName: circleForm.supervisorName.trim(),
      maxStudents: Number(circleForm.maxStudents) || 15,
      scheduleDays: circleForm.scheduleDays
    });
    setEditingCircle(null);
  };

  const handleDeleteCircle = async () => {
    if (!circleToDelete) return;
    const cid = circleToDelete.id;
    setCircleToDelete(null);
    await deleteCircle(cid);
  };

  const handleOpenEditStudent = (s: Student) => {
    setEditingStudent(s);
    setStudentForm({
      name: s.name || '',
      trackId: s.trackId || track?.id || '',
      circleId: s.circleId || '',
      phone: s.phone || '',
      joinDate: s.joinDate || '1448-01-01'
    });
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !studentForm.name.trim()) return;
    await updateStudent(editingStudent.id, {
      name: studentForm.name.trim(),
      trackId: studentForm.trackId,
      circleId: studentForm.circleId,
      phone: studentForm.phone.trim(),
      joinDate: studentForm.joinDate || '1448-01-01'
    });
    setEditingStudent(null);
  };

  const handleDeleteStudent = async () => {
    if (!studentToDelete) return;
    const sid = studentToDelete.id;
    setStudentToDelete(null);
    await deleteStudent(sid);
  };

  if (!track) {
    return (
      <div className="bg-white dark:bg-stone-900 p-8 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 text-center space-y-4" dir="rtl">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-base font-bold text-stone-800 dark:text-stone-100">المسار المطلوب غير موجود</h3>
        <button
          type="button"
          onClick={handleBackNavigation}
          className="px-4 py-2 bg-[#8E5364] text-white rounded-xl text-xs font-bold"
        >
          العودة للمسارات والحلقات
        </button>
      </div>
    );
  }

  const customCriteriaList = track.systemRules?.masteryGuide?.customCriteria || [];

  return (
    <div className="space-y-6 text-right pb-12" dir="rtl">
      {/* رأس الصفحة المنهجية */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-stone-900 p-6 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs">
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={handleBackNavigation}
            className="w-10 h-10 rounded-xl bg-white hover:bg-stone-50 text-theme-primary border border-stone-200 transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 shrink-0"
            title="رجوع"
            aria-label="رجوع"
          >
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <RenderEntityIcon icon={track.icon} className="text-2xl" sproutClassName="w-6 h-6 text-[#96503E]" />
              <h1 className="text-xl font-bold text-stone-800 dark:text-stone-100 font-quran">
                معايير دليل الإتقان — مسار {track.name}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200/60 dark:border-emerald-800/40">
                {track.code}
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-xl">
              {track.description || 'المنهجية القرآنية المعتمدة، معايير التكرار والاستماع، وضوابط التسميع والمراجعة اليومية'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onNavigateToSection && (
            <button
              type="button"
              onClick={() => onNavigateToSection('staff')}
              className="px-4 py-2.5 bg-[#FAF0F3] hover:bg-[#8E5364] text-[#8E5364] hover:text-white rounded-2xl text-xs font-bold transition flex items-center gap-1.5 border border-[#8E5364]/30 shadow-xs cursor-pointer active:scale-95"
              title="الوصول إلى قسم وسجل المعلمات والمشرفات"
            >
              <Users className="w-4 h-4" />
              <span>قسم المعلمات والمشرفات</span>
            </button>
          )}

          {canEditCriteria && (
            <button
              type="button"
              onClick={handleOpenEditModal}
              className="w-10 h-10 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
              title="تعديل معايير دليل الإتقان"
              aria-label="تعديل معايير دليل الإتقان"
            >
              <Settings className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* المؤشرات التعليمية والتربوية للمسار */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <BookOpen className="w-3.5 h-3.5 text-[#8E5364]" />
            إجمالي معايير المسار
          </span>
          <p className="text-xl font-bold text-[#8E5364] dark:text-[#E8BDC8] mt-1">
            {unifiedCriteriaList.length} <span className="text-xs font-normal text-stone-400">معايير إتقان معتمدة</span>
          </p>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            الدرجة المستهدفة
          </span>
          <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1">
            ١٠ / ١٠ <span className="text-xs font-normal text-stone-400">نقاط كاملة</span>
          </p>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            الحلقات التابعة للمسار
          </span>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {trackCircles.length} <span className="text-xs font-normal text-stone-400">حلقات</span>
          </p>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-bold">
            <Users className="w-3.5 h-3.5 text-[#8E5364]" />
            الطالبات المنتظمات
          </span>
          <p className="text-xl font-bold text-[#8E5364] dark:text-[#E8BDC8] mt-1">
            {trackStudents.length} <span className="text-xs font-normal text-stone-400">طالبة</span>
          </p>
        </div>
      </div>

      {/* شريط التبويبات التعليمية */}
      <div className="flex border-b border-[#E2D5CC] dark:border-stone-800 gap-6 text-sm font-bold">
        <button
          type="button"
          onClick={() => setActiveTab('mastery')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'mastery' 
              ? 'border-b-2 border-[#8E5364] text-[#8E5364] dark:text-[#E8BDC8]' 
              : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
          }`}
        >
          <Award className="w-4 h-4" />
          معايير دليل الإتقان ({unifiedCriteriaList.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'rules' 
              ? 'border-b-2 border-[#8E5364] text-[#8E5364] dark:text-[#E8BDC8]' 
              : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          الضوابط والآلية المنهجية
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('circles')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'circles' 
              ? 'border-b-2 border-[#8E5364] text-[#8E5364] dark:text-[#E8BDC8]' 
              : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          الحلقات القرآنية ({trackCircles.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'students' 
              ? 'border-b-2 border-[#8E5364] text-[#8E5364] dark:text-[#E8BDC8]' 
              : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
          }`}
        >
          <Users className="w-4 h-4" />
          طالبات المسار ({trackStudents.length})
        </button>
      </div>

      {/* تبويب معايير دليل الإتقان الموحدة (كلها زي بعض) */}
      {activeTab === 'mastery' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-stone-900 p-6 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2">
                  <span>📖</span>
                  <span>معايير دليل الإتقان المعتمدة لمسار {track.name}</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  المعايير المنهجية المعتمدة لتحضير وتثبيت الأوجه القرآنية (كل المعايير متساوية وموحدة وقابلة للتعديل والإضافة)
                </p>
              </div>

              {canEditCriteria && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenEditModal}
                    className="w-10 h-10 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95 shrink-0"
                    title="إضافة أو تعديل معيار"
                    aria-label="إضافة أو تعديل معيار"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* شبكة بطاقات المعايير الموحدة */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-1">
              {unifiedCriteriaList.map((crit, idx) => (
                <div 
                  key={crit.id} 
                  className="p-5 rounded-2xl bg-gradient-to-br from-[#FAF7F5] to-white dark:from-stone-800/60 dark:to-stone-900 border border-[#E2D5CC] dark:border-stone-700 flex flex-col justify-between hover:shadow-xs transition relative group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-8 h-8 rounded-xl bg-[#FAF0F3] text-[#8E5364] dark:bg-stone-800 dark:text-[#E8BDC8] flex items-center justify-center font-bold text-xs">
                        #{idx + 1}
                      </div>
                      
                      {canEditCriteria && (
                        <button
                          type="button"
                          onClick={() => handleDirectDeleteCriterion(crit.id)}
                          className="opacity-0 group-hover:opacity-100 p-1.5 text-stone-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                          title="حذف هذا المعيار من المسار"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <h4 className="text-xs font-bold text-stone-800 dark:text-stone-200 block mb-1">
                      {crit.title}
                    </h4>

                    <div className="flex items-baseline gap-1.5 my-2">
                      <span className="text-2xl font-extrabold text-[#8E5364] dark:text-[#E8BDC8]">
                        {crit.count}
                      </span>
                      <span className="text-xs text-stone-500 font-bold">{crit.unit}</span>
                    </div>

                    <p className="text-[11px] text-stone-400 leading-relaxed">
                      {crit.description || 'معيار معتمد لتعزيز جودة الأداء والإتقان القرآني.'}
                    </p>
                  </div>

                  <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-[11px]">
                    <span className="text-stone-400 font-bold">معيار إتقان</span>
                    {canEditCriteria && (
                      <button
                        type="button"
                        onClick={handleOpenEditModal}
                        className="text-[#8E5364] dark:text-[#E8BDC8] font-bold hover:underline cursor-pointer"
                      >
                        تعديل
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* تبويب الضوابط والآلية المنهجية */}
      {activeTab === 'rules' && (
        <div className="bg-white dark:bg-stone-900 p-6 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#8E5364]" />
              <span>الضوابط التعليمية والمنهجية المعتمدة للمسار</span>
            </h3>
            <div className="flex items-center gap-2">
              {isSaqaa && canEditCriteria && (
                <button
                  type="button"
                  onClick={() => {
                    setAddingMethodCard(true);
                    setNewMethodCardDraft({ title: '', badgeText: 'مفعّل', description: '', enabled: true });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF6F2] hover:bg-[#F2ECE6] text-[#8E5364] border border-[#E2D5CC] text-xs font-bold flex items-center gap-1 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة بطاقة ضابط</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenEditModal}
                className="text-xs font-bold text-[#8E5364] dark:text-[#E8BDC8] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>تعديل الضوابط</span>
              </button>
            </div>
          </div>

          {isSaqaa && addingMethodCard && (
            <div className="p-4 rounded-2xl bg-[#FCFAF8] border border-[#E5C3B3] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#7B3F30]">إضافة بطاقة ضابط منهجي جديدة</span>
                <button
                  type="button"
                  onClick={() => setAddingMethodCard(false)}
                  className="text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="عنوان البطاقة..."
                  value={newMethodCardDraft.title}
                  onChange={e => setNewMethodCardDraft(prev => ({ ...prev, title: e.target.value }))}
                  className="sm:col-span-2 px-3 py-2 bg-white border border-stone-200 rounded-xl font-bold outline-hidden"
                />
                <input
                  type="text"
                  placeholder="الوسم (مثلاً: مفعّل)"
                  value={newMethodCardDraft.badgeText}
                  onChange={e => setNewMethodCardDraft(prev => ({ ...prev, badgeText: e.target.value }))}
                  className="px-3 py-2 bg-white border border-stone-200 rounded-xl font-bold outline-hidden"
                />
              </div>
              <textarea
                rows={2}
                placeholder="شرح الضابط والآلية المعتمدة..."
                value={newMethodCardDraft.description}
                onChange={e => setNewMethodCardDraft(prev => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl outline-hidden"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-stone-700">
                  <input
                    type="checkbox"
                    checked={newMethodCardDraft.enabled}
                    onChange={e => setNewMethodCardDraft(prev => ({ ...prev, enabled: e.target.checked }))}
                    className="accent-[#8E5364] rounded"
                  />
                  <span>مفعّل</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingMethodCard(false)}
                    className="px-3 py-1.5 rounded-xl bg-stone-100 text-stone-600 font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newMethodCardDraft.title.trim()) return;
                      const createdCard: TrackCustomRequirement = {
                        id: `saqaa-method-${Date.now()}`,
                        title: newMethodCardDraft.title.trim(),
                        badgeText: newMethodCardDraft.badgeText.trim() || (newMethodCardDraft.enabled ? 'مفعّل' : 'اختياري'),
                        description: newMethodCardDraft.description.trim(),
                        enabled: newMethodCardDraft.enabled
                      };
                      await persistSaqaaMethodCards([...saqaaMethodCards, createdCard]);
                      setAddingMethodCard(false);
                    }}
                    className="px-4 py-1.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white font-bold cursor-pointer"
                  >
                    حفظ البطاقة
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!isSaqaa && (
              <div className="p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#8E5364]" />
                    ساعة التحضير المبكر
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    track.systemRules?.earlyPreparation 
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' 
                      : 'bg-stone-200 text-stone-600'
                  }`}>
                    {track.systemRules?.earlyPreparation ? 'مفعلة وإلزامية' : 'اختيارية'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 leading-relaxed">
                  إرسال بطاقة التحضير المسبق وتوثيق التكرار والاستماع قبل انطلاق الحلقة بربع ساعة لنيل نقاط التميز.
                </p>
              </div>
            )}

            {isSaqaa ? (
              <>
                {saqaaMethodCards.map((card, cardIdx) => {
                  const isEditingThis = editingMethodCardId === card.id;
                  const resolvedBadge =
                    (card.badgeText || '').trim() || (card.enabled ? 'مفعّل' : 'اختياري');
                  return (
                    <div
                      key={card.id}
                      className={`p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/50 border transition space-y-2.5 ${
                        isEditingThis
                          ? 'border-[#8E5364] ring-1 ring-[#8E5364]/20 sm:col-span-2'
                          : 'border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {isEditingThis ? (
                        <div className="space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={methodCardDraft.title}
                              onChange={e =>
                                setMethodCardDraft(prev => ({ ...prev, title: e.target.value }))
                              }
                              placeholder="عنوان البطاقة"
                              className="sm:col-span-2 px-3 py-1.5 bg-white border border-stone-200 rounded-xl font-bold outline-hidden"
                            />
                            <input
                              type="text"
                              value={methodCardDraft.badgeText}
                              onChange={e =>
                                setMethodCardDraft(prev => ({ ...prev, badgeText: e.target.value }))
                              }
                              placeholder="حالة / وسم البطاقة"
                              className="px-3 py-1.5 bg-white border border-stone-200 rounded-xl font-bold outline-hidden"
                            />
                          </div>
                          <textarea
                            rows={3}
                            value={methodCardDraft.description}
                            onChange={e =>
                              setMethodCardDraft(prev => ({ ...prev, description: e.target.value }))
                            }
                            placeholder="تفصيل وشرح الضابط..."
                            className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl leading-relaxed outline-hidden"
                          />
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-stone-700">
                              <input
                                type="checkbox"
                                checked={methodCardDraft.enabled}
                                onChange={e =>
                                  setMethodCardDraft(prev => ({ ...prev, enabled: e.target.checked }))
                                }
                                className="accent-[#8E5364] rounded"
                              />
                              <span>مفعّل</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMethodCardId(null)}
                                className="px-3 py-1.5 bg-stone-200/70 hover:bg-stone-200 text-stone-700 rounded-xl font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!methodCardDraft.title.trim()) return;
                                  const nextList = saqaaMethodCards.map(item =>
                                    item.id === card.id
                                      ? {
                                          ...item,
                                          title: methodCardDraft.title.trim(),
                                          badgeText: methodCardDraft.badgeText.trim(),
                                          description: methodCardDraft.description.trim(),
                                          enabled: methodCardDraft.enabled
                                        }
                                      : item
                                  );
                                  await persistSaqaaMethodCards(nextList);
                                  setEditingMethodCardId(null);
                                }}
                                className="px-4 py-1.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl font-bold cursor-pointer flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>حفظ</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-xs text-stone-800 dark:text-stone-100 flex items-center gap-1.5 leading-snug">
                              {cardIdx === 0 ? (
                                <BookOpen className="w-3.5 h-3.5 text-[#9A5643] shrink-0" />
                              ) : cardIdx === 1 ? (
                                <Layers className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
                              ) : cardIdx === 2 ? (
                                <Calendar className="w-3.5 h-3.5 text-[#2D5A43] shrink-0" />
                              ) : cardIdx === 3 ? (
                                <Clock className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
                              ) : (
                                <Award className="w-3.5 h-3.5 text-[#9A5643] shrink-0" />
                              )}
                              <span>{card.title}</span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  card.enabled
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-stone-200 text-stone-600'
                                }`}
                              >
                                {resolvedBadge}
                              </span>
                              {canEditCriteria && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMethodCardId(card.id);
                                      setMethodCardDraft({
                                        title: card.title || '',
                                        badgeText: card.badgeText || resolvedBadge,
                                        description: card.description || '',
                                        enabled: card.enabled !== false
                                      });
                                    }}
                                    title={`تعديل ${card.title}`}
                                    aria-label={`تعديل ${card.title}`}
                                    className="p-1 text-[#8E5364] hover:bg-white rounded-lg cursor-pointer transition"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      persistSaqaaMethodCards(
                                        saqaaMethodCards.filter(item => item.id !== card.id)
                                      )
                                    }
                                    title={`حذف ${card.title}`}
                                    aria-label={`حذف ${card.title}`}
                                    className="p-1 text-stone-400 hover:text-rose-600 hover:bg-white rounded-lg cursor-pointer transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {card.description && (
                            <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                              {card.description}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {saqaaMethodCards.length === 0 && (
                  <div className="sm:col-span-2 p-6 text-center rounded-2xl bg-[#FAF7F5] border border-dashed border-[#E2D5CC] text-xs text-stone-500">
                    لا توجد بطاقات ضوابط حالياً — اضغطي على «إضافة بطاقة ضابط» لإضافة ضابط جديد.
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                      واجب «أتقني» للتجويد
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      track.systemRules?.atqiniHomeworkRequired 
                        ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300' 
                        : 'bg-stone-200 text-stone-600'
                    }`}>
                      {track.systemRules?.atqiniHomeworkRequired ? 'إلزامي يومياً' : 'غير ملزم'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    تسجيل مقطع صوتي تطبيقي لأحكام التجويد والوقف والابتداء وإرساله للمعلمة للتقييم والتصويب.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-600" />
                      تحديات يوم الخميس والمراجعة الثنائية
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      track.systemRules?.thursdayChallenges 
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' 
                        : 'bg-stone-200 text-stone-600'
                    }`}>
                      {track.systemRules?.thursdayChallenges ? 'مفعلة أسبوعياً' : 'معطلة'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    تخصيص يوم الخميس للمسابقات التمكينية وتحدي الرفيقات في مراجعة ما تم حفظه خلال الأسبوع.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                      <BookmarkCheck className="w-3.5 h-3.5 text-blue-600" />
                      مقادير المراجعة المقررة
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-bold pt-1">
                    <div>
                      <span className="text-[10px] text-stone-400 block font-normal">المراجعة الصغرى:</span>
                      <span className="text-[#8E5364] dark:text-[#E8BDC8]">
                        {track.systemRules?.masteryGuide?.minorRevisionAmount || 'آخر ٣ أوجه'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block font-normal">مراجعة التمكين:</span>
                      <span className="text-[#8E5364] dark:text-[#E8BDC8]">
                        {track.systemRules?.masteryGuide?.tamkeenRevisionAmount || 'ربع حزب'}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {track.systemRules?.detailedWorkflowText && (
            <div className="p-4 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800/40 border border-stone-200 dark:border-stone-700 space-y-2">
              <span className="font-bold text-xs text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                <MessageSquareQuote className="w-3.5 h-3.5 text-[#8E5364]" />
                سير العمل القرآني المفصل للمسار:
              </span>
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                {track.systemRules.detailedWorkflowText}
              </p>
            </div>
          )}
        </div>
      )}

      {/* تبويب الحلقات التابعة للمسار */}
      {activeTab === 'circles' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-stone-800 dark:text-stone-100">
              الحلقات التابعة لمسار {track.name} ({trackCircles.length})
            </h3>
            <span className="text-xs text-stone-500">
              جميع هذه الحلقات تطبق نفس دليل ومعايير الإتقان
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {trackCircles.map(c => {
              const count = students.filter(s => s.circleId === c.id && s.status === 'active').length;
              return (
                <div key={c.id} className="bg-white dark:bg-stone-900 p-5 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <RenderEntityIcon icon={c.icon} className="text-2xl" sproutClassName="w-5 h-5 text-[#96503E]" />
                      <strong className="text-sm font-bold text-stone-800 dark:text-stone-100">{(c.name || '').replace(/[🪴🤎]/g, '').trim()}</strong>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {count} / {c.maxStudents} طالبة
                    </span>
                  </div>

                  <div className="text-xs text-stone-500 space-y-1">
                    <div>المعلمة: <strong className="text-stone-700 dark:text-stone-300">{c.teacherName}</strong></div>
                    <div>المشرفة: <strong className="text-stone-700 dark:text-stone-300">{c.supervisorName}</strong></div>
                    <div>الأيام: {c.scheduleDays.join('، ')}</div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-stone-100 dark:border-stone-800">
                    <span className="text-[11px] text-stone-400 font-medium">إجراءات الحلقة:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditCircle(c)}
                        title="تعديل الحلقة"
                        className="p-1.5 text-stone-500 hover:text-[#8E5364] hover:bg-[#FAF6F2] dark:hover:bg-stone-800 rounded-lg transition cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCircleToDelete(c)}
                        title="حذف الحلقة"
                        className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {trackCircles.length === 0 && (
              <div className="col-span-full p-8 text-center text-xs text-stone-400 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800">
                لا توجد حلقات نشطة مسجلة في هذا المسار حالياً.
              </div>
            )}
          </div>
        </div>
      )}

      {/* تبويب طالبات المسار */}
      {activeTab === 'students' && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 overflow-hidden shadow-xs">
          <div className="p-5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
            <h3 className="font-bold text-sm text-stone-800 dark:text-stone-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#8E5364]" />
              <span>الطالبات المسجلات في هذا المسار ({trackStudents.length} طالبة)</span>
            </h3>
            <span className="text-xs text-stone-400">
              مرتبطة بحلقات ومعايير هذا المسار
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#FAF7F5] dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold">
                <tr>
                  <th className="p-3.5">#</th>
                  <th className="p-3.5">كود الطالبة</th>
                  <th className="p-3.5">اسم الطالبة</th>
                  <th className="p-3.5">الحلقة القرآنية</th>
                  <th className="p-3.5">المعلمة</th>
                  <th className="p-3.5">رقم التواصل</th>
                  <th className="p-3.5 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-200">
                {trackStudents.map((st, idx) => {
                  const circle = circles.find(c => c.id === st.circleId);
                  return (
                    <tr key={st.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-800/30 transition">
                      <td className="p-3.5 text-stone-400 font-mono">{idx + 1}</td>
                      <td className="p-3.5 font-mono text-stone-400">{st.code}</td>
                      <td className="p-3.5 font-bold text-stone-900 dark:text-stone-100">{st.name}</td>
                      <td className="p-3.5 text-stone-600 dark:text-stone-300">{circle?.name || 'غير محدد'}</td>
                      <td className="p-3.5 text-stone-500">{circle?.teacherName || '—'}</td>
                      <td className="p-3.5 font-mono text-stone-500">{st.phone || '—'}</td>
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditStudent(st)}
                            title="تعديل بيانات الطالبة"
                            className="p-1.5 text-stone-500 hover:text-[#8E5364] hover:bg-[#FAF6F2] dark:hover:bg-stone-800 rounded-lg transition cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudentToDelete(st)}
                            title="حذف الطالبة"
                            className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {trackStudents.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-stone-400 text-xs">
                      لا توجد طالبات مسجلات في هذا المسار حالياً.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* نافذة تعديل معايير دليل الإتقان والضوابط المنهجية (خالية 100% من المالية) */}
      {showEditModal && track && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-stone-900 border border-[#E2D5CC] dark:border-stone-800 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl text-right max-h-[90vh] overflow-y-auto animate-in fade-in" dir="rtl">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
              <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#8E5364]" />
                <span>ضبط معايير دليل الإتقان لمسار ({track.name})</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-stone-400 hover:text-stone-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* بيانات المسار الأساسية */}
              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1 font-bold">اسم المسار</label>
                  <input
                    type="text"
                    value={editFormData.name}
                    onChange={e => setEditFormData({ ...editFormData, name: e.target.value })}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1 font-bold">وصف المسار والمنهج</label>
                  <textarea
                    rows={2}
                    value={editFormData.description}
                    onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                    className="w-full bg-[#FAF7F5] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl p-2"
                  />
                </div>
              </div>

              {/* معايير دليل الإتقان الموحدة (كلها زي بعض) */}
              <div className="p-3.5 bg-[#FAF7F5] dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-[#8E5364]" />
                    <span>معايير دليل الإتقان للمسار:</span>
                  </h4>
                  <span className="text-[10px] text-stone-400 font-bold">
                    {editFormData.criteriaList.length} معايير معتمدة (موحدة بالكامل)
                  </span>
                </div>

                {/* قائمة المعايير الموحدة الحالية */}
                <div className="space-y-2">
                  {editFormData.criteriaList.map((crit, idx) => (
                    <div 
                      key={crit.id} 
                      className="p-2.5 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                    >
                      <div className="flex-1">
                        <input
                          type="text"
                          value={crit.title}
                          onChange={e => {
                            const val = e.target.value;
                            setEditFormData(prev => ({
                              ...prev,
                              criteriaList: prev.criteriaList.map((c, i) => i === idx ? { ...c, title: val } : c)
                            }));
                          }}
                          className="w-full text-xs font-bold text-stone-800 dark:text-stone-100 bg-transparent outline-hidden"
                          placeholder="اسم المعيار"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-stone-400">المستهدف:</span>
                        <input
                          type="number"
                          min="1"
                          value={crit.count}
                          onChange={e => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            setEditFormData(prev => ({
                              ...prev,
                              criteriaList: prev.criteriaList.map((c, i) => i === idx ? { ...c, count: val } : c)
                            }));
                          }}
                          className="w-12 text-center text-xs font-extrabold text-[#8E5364] dark:text-[#E8BDC8] bg-stone-50 dark:bg-stone-800 rounded-lg py-1 border border-stone-200 dark:border-stone-700 outline-hidden font-mono"
                        />
                        <input
                          type="text"
                          value={crit.unit}
                          onChange={e => {
                            const val = e.target.value;
                            setEditFormData(prev => ({
                              ...prev,
                              criteriaList: prev.criteriaList.map((c, i) => i === idx ? { ...c, unit: val } : c)
                            }));
                          }}
                          className="w-14 text-center text-[11px] font-bold text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-800 rounded-lg py-1 border border-stone-200 dark:border-stone-700 outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveCriterionFromForm(crit.id)}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer transition"
                          title="حذف هذا المعيار"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* حقول إضافة معيار جديد إلى القائمة الموحدة */}
                <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-stone-200 dark:border-stone-700">
                  <input
                    type="text"
                    placeholder="اسم معيار جديد (مثال: حفظ المعاني، التسميع للرفيقة...)"
                    value={newCriterionTitle}
                    onChange={e => setNewCriterionTitle(e.target.value)}
                    className="flex-1 w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-2.5 py-1.5 text-xs outline-hidden"
                  />
                  <div className="flex items-center gap-1 w-full sm:w-auto">
                    <input
                      type="number"
                      min="1"
                      value={newCriterionCount}
                      onChange={e => setNewCriterionCount(Number(e.target.value))}
                      className="w-14 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-2 py-1.5 text-xs text-center font-bold"
                      title="عدد المرات المستهدفة"
                    />
                    <select
                      value={newCriterionUnit}
                      onChange={e => setNewCriterionUnit(e.target.value)}
                      className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl px-2 py-1.5 text-xs font-bold"
                    >
                      <option value="مرات">مرات</option>
                      <option value="مرة">مرة</option>
                      <option value="أوجه">أوجه</option>
                      <option value="أسطر">أسطر</option>
                      <option value="دقائق">دقائق</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCriterionToForm}
                      className="px-3 py-1.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-2xs active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* الضوابط المنهجية */}
              <div className="p-3.5 bg-[#FAF7F5] dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2.5">
                <h4 className="font-bold text-stone-800 dark:text-stone-200 mb-1">الضوابط المقررة:</h4>
                {isSaqaa ? (
                  <>
                    <div className="space-y-2.5 pt-1">
                      <span className="block text-[11px] font-bold text-stone-600">بطاقات الضوابط التعليمية والمنهجية (تعديل / إضافة / حذف)</span>
                      {editFormData.customRequirements.map((req, idx) => (
                        <div key={req.id} className="space-y-2 bg-white dark:bg-stone-900 p-3 rounded-xl border border-stone-200">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={req.enabled}
                              onChange={e =>
                                setEditFormData(prev => ({
                                  ...prev,
                                  customRequirements: prev.customRequirements.map((r, i) =>
                                    i === idx ? { ...r, enabled: e.target.checked } : r
                                  )
                                }))
                              }
                              className="accent-[#8E5364] rounded"
                            />
                            <input
                              type="text"
                              value={req.title}
                              onChange={e =>
                                setEditFormData(prev => ({
                                  ...prev,
                                  customRequirements: prev.customRequirements.map((r, i) =>
                                    i === idx ? { ...r, title: e.target.value } : r
                                  )
                                }))
                              }
                              placeholder="عنوان الضابط..."
                              className="flex-1 text-xs font-bold bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 outline-hidden"
                            />
                            <input
                              type="text"
                              value={req.badgeText || ''}
                              onChange={e =>
                                setEditFormData(prev => ({
                                  ...prev,
                                  customRequirements: prev.customRequirements.map((r, i) =>
                                    i === idx ? { ...r, badgeText: e.target.value } : r
                                  )
                                }))
                              }
                              placeholder="الوسم..."
                              className="w-24 text-[11px] font-bold bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 outline-hidden"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditFormData(prev => ({
                                  ...prev,
                                  customRequirements: prev.customRequirements.filter((_, i) => i !== idx)
                                }))
                              }
                              title="حذف الضابط"
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <textarea
                            rows={2}
                            value={req.description || ''}
                            onChange={e =>
                              setEditFormData(prev => ({
                                ...prev,
                                customRequirements: prev.customRequirements.map((r, i) =>
                                  i === idx ? { ...r, description: e.target.value } : r
                                )
                              }))
                            }
                            placeholder="شرح الضابط والآلية..."
                            className="w-full text-[11px] text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 outline-hidden"
                          />
                        </div>
                      ))}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newRequirementTitle}
                          onChange={e => setNewRequirementTitle(e.target.value)}
                          placeholder="أضيفي ضابطاً أو بطاقة جديدة..."
                          className="flex-1 bg-white dark:bg-stone-900 border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newRequirementTitle.trim()) return;
                            setEditFormData(prev => ({
                              ...prev,
                              customRequirements: [
                                ...prev.customRequirements,
                                {
                                  id: `saqaa-method-${Date.now()}`,
                                  title: newRequirementTitle.trim(),
                                  badgeText: 'مفعّل',
                                  description: '',
                                  enabled: true
                                }
                              ]
                            }));
                            setNewRequirementTitle('');
                          }}
                          title="إضافة ضابط جديد"
                          className="w-8 h-8 rounded-xl bg-theme-primary hover:bg-theme-primary-hover text-white flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">مقدار المراجعة الصغرى</label>
                      <input
                        type="text"
                        value={editFormData.minorRevAmount}
                        onChange={e => setEditFormData({ ...editFormData, minorRevAmount: e.target.value })}
                        className="w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl p-2 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">مقدار مراجعة التمكين</label>
                      <input
                        type="text"
                        value={editFormData.tamkeenRevAmount}
                        onChange={e => setEditFormData({ ...editFormData, tamkeenRevAmount: e.target.value })}
                        className="w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl p-2 font-bold"
                      />
                    </div>
                  </div>
                )}

                {!isSaqaa && (
                  <div className="space-y-1.5 pt-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.earlyPrep}
                        onChange={e => setEditFormData({ ...editFormData, earlyPrep: e.target.checked })}
                        className="accent-[#8E5364] rounded"
                      />
                      <span className="text-[11px] text-stone-700 dark:text-stone-300 font-bold">تفعيل التحضير المبكر وإلزامية إرسال البطاقة</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.atqiniReq}
                        onChange={e => setEditFormData({ ...editFormData, atqiniReq: e.target.checked })}
                        className="accent-[#8E5364] rounded"
                      />
                      <span className="text-[11px] text-stone-700 dark:text-stone-300 font-bold">إلزامية واجب «أتقني» للتجويد الصوتي</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editFormData.thursdayChallenges}
                        onChange={e => setEditFormData({ ...editFormData, thursdayChallenges: e.target.checked })}
                        className="accent-[#8E5364] rounded"
                      />
                      <span className="text-[11px] text-stone-700 dark:text-stone-300 font-bold">
                        تفعيل تحديات يوم الخميس والمراجعة الثنائية
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={handleSaveTrackRules}
                className="flex-1 py-2.5 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>حفظ التعديلات والمعايير</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2.5 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تعديل بيانات الحلقة */}
      {editingCircle && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4" dir="rtl">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base font-quran flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#8E5364]" />
                <span>تعديل بيانات الحلقة القرآنية</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingCircle(null)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCircle} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">اسم الحلقة</label>
                <input
                  type="text"
                  required
                  value={circleForm.name}
                  onChange={e => setCircleForm({ ...circleForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">المسار التابع له</label>
                <select
                  value={circleForm.trackId}
                  onChange={e => setCircleForm({ ...circleForm, trackId: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden"
                >
                  {tracks.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">المعلمة</label>
                  <select
                    value={circleForm.teacherId}
                    onChange={e => {
                      const tUser = users.find(u => u.id === e.target.value);
                      setCircleForm({
                        ...circleForm,
                        teacherId: e.target.value,
                        teacherName: tUser?.name || circleForm.teacherName
                      });
                    }}
                    className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden mb-1"
                  >
                    <option value="">-- اختاري المعلمة --</option>
                    {users.filter(u => u.role === 'teacher').map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="أو اكتبي اسم المعلمة..."
                    value={circleForm.teacherName}
                    onChange={e => setCircleForm({ ...circleForm, teacherName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">المشرفة</label>
                  <select
                    value={circleForm.supervisorId}
                    onChange={e => {
                      const sUser = users.find(u => u.id === e.target.value);
                      setCircleForm({
                        ...circleForm,
                        supervisorId: e.target.value,
                        supervisorName: sUser?.name || circleForm.supervisorName
                      });
                    }}
                    className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden mb-1"
                  >
                    <option value="">-- اختاري المشرفة --</option>
                    {users.filter(u => u.role === 'supervisor' || u.role === 'leader').map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="أو اكتبي اسم المشرفة..."
                    value={circleForm.supervisorName}
                    onChange={e => setCircleForm({ ...circleForm, supervisorName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden text-[11px]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">الحد الأقصى للطالبات</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={circleForm.maxStudents}
                  onChange={e => setCircleForm({ ...circleForm, maxStudents: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden font-bold"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setEditingCircle(null)}
                  className="px-4 py-2 text-stone-600 dark:text-stone-300 text-xs font-bold rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  حفظ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تأكيد حذف الحلقة */}
      {circleToDelete && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 dark:border-rose-950 space-y-4 text-right" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base font-quran">
                تأكيد حذف الحلقة القرآنية
              </h3>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-300 font-bold mt-1">
                «{circleToDelete.name}»
              </p>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed bg-[#FAF7F5] dark:bg-stone-800/60 p-3 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
              سيتم حذف الحلقة سحابياً بصورة فورية ومزامنة التغيير في الوقت الفعلي عبر كافة الأجهزة.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setCircleToDelete(null)}
                className="px-4 py-2 text-stone-600 dark:text-stone-300 text-xs font-bold rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteCircle}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تعديل بيانات الطالبة */}
      {editingStudent && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4" dir="rtl">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base font-quran flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#8E5364]" />
                <span>تعديل بيانات الطالبة</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">اسم الطالبة</label>
                <input
                  type="text"
                  required
                  value={studentForm.name}
                  onChange={e => setStudentForm({ ...studentForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">المسار</label>
                <select
                  value={studentForm.trackId}
                  onChange={e => {
                    const newTrackId = e.target.value;
                    const matchingCircle = circles.find(c => c.trackId === newTrackId);
                    setStudentForm({ 
                      ...studentForm, 
                      trackId: newTrackId, 
                      circleId: matchingCircle ? matchingCircle.id : '' 
                    });
                  }}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden"
                >
                  {tracks.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">الحلقة القرآنية</label>
                <select
                  value={studentForm.circleId}
                  onChange={e => setStudentForm({ ...studentForm, circleId: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden"
                >
                  <option value="">— اختيار الحلقة —</option>
                  {circles
                    .filter(c => !studentForm.trackId || c.trackId === studentForm.trackId)
                    .map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.teacherName})</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-700 dark:text-stone-300 mb-1">رقم الهاتف / التواصل</label>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="05xxxxxxxx"
                  value={studentForm.phone}
                  onChange={e => setStudentForm({ ...studentForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-stone-200 dark:border-stone-700 rounded-xl bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-hidden font-mono text-right"
                />
              </div>

              <div>
                <HijriJoinDateSelector
                  label="تاريخ الانضمام (تقويم أم القرى)"
                  value={studentForm.joinDate}
                  onChange={date => setStudentForm({ ...studentForm, joinDate: date })}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 text-stone-600 dark:text-stone-300 text-xs font-bold rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  حفظ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تأكيد حذف الطالبة */}
      {studentToDelete && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 dark:border-rose-950 space-y-4 text-right" dir="rtl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-stone-900 dark:text-stone-100 text-base font-quran">
                تأكيد حذف الطالبة
              </h3>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                هل أنت متأكد من حذف هذا السجل؟
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-300 font-bold mt-1">
                «{studentToDelete.name}»
              </p>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed bg-[#FAF7F5] dark:bg-stone-800/60 p-3 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
              سيتم حذف سجل الطالبة وجميع بياناتها سحابياً ومزامنة المنصة في الوقت الفعلي.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setStudentToDelete(null)}
                className="px-4 py-2 text-stone-600 dark:text-stone-300 text-xs font-bold rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteStudent}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
