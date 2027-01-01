import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  HeartHandshake,
  Loader2,
  Move,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  X
} from 'lucide-react';
import {
  Circle,
  InstitutionSettings,
  RafiqatCardColors,
  RafiqatCardCustomText,
  RafiqatCardElementKey,
  RafiqatCardElementTransform,
  RafiqatHonorCardConfig,
  User
} from '../types';
import {
  DEFAULT_HONOR_CARD_CONFIG,
  RafiqatPairGroup,
  buildHonorCardGlobalPresetKey,
  buildHonorCardPeriodKey
} from '../utils/rafiqatAlUns';

interface PairScoreSummary {
  totalA: number;
  totalB: number;
  combined: number;
  maxCombined: number;
  maxEach: number;
  weeklyTotal?: number;
  weeklyMax?: number;
  thursdayTotal?: number;
  thursdayMax?: number;
  sunWedTotal?: number;
  sunWedMax?: number;
}

interface RafiqatHonorCardStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPairKey?: string | null;
  pairs: RafiqatPairGroup[];
  circles: Circle[];
  staffUsers?: User[];
  trackId?: string;
  trackName: string;
  periodId: string;
  canonicalPeriodKey?: string;
  presetId?: string;
  periodLabel: string;
  hijriDateLabel: string;
  hijriMonthLabel: string;
  getPairScores: (pair: RafiqatPairGroup) => PairScoreSummary;
  settings: InstitutionSettings;
  savedConfig?: RafiqatHonorCardConfig;
  savedPeriodConfig?: RafiqatHonorCardConfig;
  onSaveConfig: (
    config: RafiqatHonorCardConfig,
    scope: 'global' | 'period',
    targetKey?: string
  ) => Promise<void>;
  isPrivacyMode: boolean;
}

type ThemeKey = RafiqatHonorCardConfig['theme'];
type InspectorTab = 'texts' | 'colors' | 'layout';
type SelectionTarget = { kind: 'core'; key: RafiqatCardElementKey } | { kind: 'custom'; id: string } | null;

const THEME_PRESETS: Record<ThemeKey, { label: string; swatch: string; colors: RafiqatCardColors }> = {
  classic_warm: {
    label: 'كلاسيك دافئ',
    swatch: 'bg-gradient-to-br from-[#FAF4EE] to-[#9A5643]',
    colors: {
      outerBg: '#FAF4EE',
      innerBg: '#FCFAF8',
      outerBorder: '#D6BEAA',
      innerBorder: '#E5D6C7',
      bannerBg: '#8E5364',
      bannerText: '#FFFFFF',
      pillBg: '#FFFFFF',
      pillBorder: '#E2D0BE',
      pillText: '#6F4A3A',
      studentBg: '#FFFFFF',
      studentBorder: '#E2C8B4',
      studentText: '#4A2E24',
      scoreBg: '#FDF6F2',
      scoreBorder: '#E5C3B3',
      scoreText: '#8E5364',
      dividerColor: '#9A5643',
      academyText: '#6F4A3A',
      footerText: '#6F4A3A',
      signoffText: '#6F4A3A',
      cornerColor: '#9A5643'
    }
  },
  burgundy_royal: {
    label: 'عنابي ملكي',
    swatch: 'bg-gradient-to-br from-[#722F37] to-[#C7A68C]',
    colors: {
      outerBg: '#FFFDFB',
      innerBg: '#FBF5F6',
      outerBorder: '#8E5364',
      innerBorder: '#D6B8BE',
      bannerBg: '#722F37',
      bannerText: '#FFF8F0',
      pillBg: '#FFFFFF',
      pillBorder: '#DFC5CB',
      pillText: '#5E2A32',
      studentBg: '#FFFFFF',
      studentBorder: '#DFC5CB',
      studentText: '#472027',
      scoreBg: '#FAF0F3',
      scoreBorder: '#8E5364',
      scoreText: '#722F37',
      dividerColor: '#8E5364',
      academyText: '#5E2A32',
      footerText: '#5E2A32',
      signoffText: '#5E2A32',
      cornerColor: '#8E5364'
    }
  },
  sage_serenity: {
    label: 'سكينة الغيم',
    swatch: 'bg-gradient-to-br from-[#EFF6F2] to-[#2D5A43]',
    colors: {
      outerBg: '#F6FAF7',
      innerBg: '#FCFAF8',
      outerBorder: '#B7CFC1',
      innerBorder: '#D0E2D7',
      bannerBg: '#2D5A43',
      bannerText: '#FFFFFF',
      pillBg: '#FFFFFF',
      pillBorder: '#C6DFD2',
      pillText: '#3A5244',
      studentBg: '#FFFFFF',
      studentBorder: '#C6DFD2',
      studentText: '#243B2E',
      scoreBg: '#EFF6F2',
      scoreBorder: '#9EC2AE',
      scoreText: '#2D5A43',
      dividerColor: '#9A5643',
      academyText: '#3A5244',
      footerText: '#3A5244',
      signoffText: '#3A5244',
      cornerColor: '#2D5A43'
    }
  }
};

const FONT_OPTIONS: Record<RafiqatHonorCardConfig['fontFamily'], { label: string; cssFont: string }> = {
  thmanyah: { label: 'خط الثمانية', cssFont: "'Thmanyah Sans', 'Tajawal', sans-serif" },
  quran: { label: 'خط القرآن', cssFont: "'Amiri', 'Traditional Arabic', serif" },
  naskh: { label: 'خط النسخ', cssFont: "'Cairo', 'Tajawal', sans-serif" },
  modern: { label: 'خط عصري', cssFont: "'Tajawal', 'IBM Plex Sans Arabic', sans-serif" }
};

const CORE_ELEMENT_LABELS: Record<RafiqatCardElementKey, string> = {
  logo: 'شعار غيث الغيم',
  academy: 'اسم المقرأة',
  banner: 'شريط العنوان',
  meta: 'شريط الحلقة والمسار',
  period: 'عنوان الخميس / الأسبوع',
  studentA: 'صندوق الرفيقة الأولى',
  heart: 'أيقونة الربط',
  studentB: 'صندوق الرفيقة الثانية',
  combinedScore: 'شارة المجموع الكلي',
  weeklyScore: 'شارة المجموع الأسبوعي للثنائية',
  quote: 'العبارة التحفيزية',
  notes: 'الملاحظة الإضافية',
  signoff: 'توقيع المعلمة والمشرفة'
};

const COLOR_FIELDS: Array<{ key: keyof RafiqatCardColors; label: string }> = [
  { key: 'outerBg', label: 'الخلفية الخارجية' },
  { key: 'innerBg', label: 'الخلفية الداخلية' },
  { key: 'outerBorder', label: 'الإطار الخارجي' },
  { key: 'innerBorder', label: 'الإطار الداخلي' },
  { key: 'cornerColor', label: 'زخرفة الزوايا' },
  { key: 'academyText', label: 'لون اسم المقرأة' },
  { key: 'bannerBg', label: 'خلفية العنوان' },
  { key: 'bannerText', label: 'نص العنوان' },
  { key: 'pillBg', label: 'خلفية شريط الحلقة' },
  { key: 'pillBorder', label: 'حدود شريط الحلقة' },
  { key: 'pillText', label: 'نص شريط الحلقة' },
  { key: 'studentBg', label: 'خلفية بطاقة الطالبة' },
  { key: 'studentBorder', label: 'حدود بطاقة الطالبة' },
  { key: 'studentText', label: 'اسم الطالبة' },
  { key: 'scoreBg', label: 'خلفية شارة النقاط' },
  { key: 'scoreBorder', label: 'حدود شارة النقاط' },
  { key: 'scoreText', label: 'رقم النقاط' },
  { key: 'dividerColor', label: 'أيقونة القلب والفواصل' },
  { key: 'footerText', label: 'العبارة التحفيزية' },
  { key: 'signoffText', label: 'نص التوقيعات' }
];

const DEFAULT_TRANSFORM: RafiqatCardElementTransform = { x: 0, y: 0, scale: 1 };

const hydrateDesignDraft = (base?: Partial<RafiqatHonorCardConfig>): RafiqatHonorCardConfig => {
  const src = base || {};
  return {
    ...DEFAULT_HONOR_CARD_CONFIG,
    ...src,
    colors: { ...(src.colors || {}) },
    transforms: Object.fromEntries(
      Object.entries(src.transforms || {}).map(([k, v]) => [k, v ? { ...v } : v])
    ) as RafiqatHonorCardConfig['transforms'],
    customTexts: Array.isArray(src.customTexts) ? src.customTexts.map(ct => ({ ...ct })) : [],
    hiddenElementKeys: Array.isArray(src.hiddenElementKeys) ? [...src.hiddenElementKeys] : [],
    pairNameOverrides: src.pairNameOverrides
      ? Object.fromEntries(
          Object.entries(src.pairNameOverrides).map(([k, v]) => [k, { ...(v || {}) }])
        )
      : {}
  };
};

const resolveCardColors = (draft: RafiqatHonorCardConfig): RafiqatCardColors => {
  const preset = THEME_PRESETS[draft.theme] || THEME_PRESETS.classic_warm;
  return {
    ...preset.colors,
    ...(draft.colors || {})
  };
};

export const RafiqatHonorCardStudioModal: React.FC<RafiqatHonorCardStudioModalProps> = ({
  isOpen,
  onClose,
  initialPairKey,
  pairs,
  circles,
  staffUsers = [],
  trackId = 'mishkat',
  trackName,
  periodId,
  canonicalPeriodKey,
  presetId,
  periodLabel,
  hijriDateLabel,
  hijriMonthLabel,
  getPairScores,
  settings,
  savedConfig,
  savedPeriodConfig,
  onSaveConfig,
  isPrivacyMode
}) => {
  const effectiveCanonicalWeekKey = useMemo(
    () => canonicalPeriodKey || buildHonorCardPeriodKey(trackId, periodId),
    [canonicalPeriodKey, trackId, periodId]
  );
  const effectivePresetId = useMemo(
    () => presetId || buildHonorCardGlobalPresetKey(trackId),
    [presetId, trackId]
  );

  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    target: SelectionTarget;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Decoupled visual design state — never overwritten by live score/attendance syncs or snapshots
  const [designDraft, setDesignDraft] = useState<RafiqatHonorCardConfig>(() =>
    hydrateDesignDraft(savedPeriodConfig || savedConfig)
  );
  const designDraftRef = useRef<RafiqatHonorCardConfig>(designDraft);
  const wasOpenRef = useRef<boolean>(false);
  const loadedWeekKeyRef = useRef<string | null>(null);
  const loadedInitialPairRef = useRef<string | null>(null);
  const isDirtyRef = useRef<boolean>(false);
  const isEditingRef = useRef<boolean>(false);
  const editingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedSnapshotRef = useRef<{
    savedConfig?: RafiqatHonorCardConfig;
    savedPeriodConfig?: RafiqatHonorCardConfig;
  }>({ savedConfig, savedPeriodConfig });
  const pairsRef = useRef<RafiqatPairGroup[]>(pairs);

  savedSnapshotRef.current = { savedConfig, savedPeriodConfig };
  pairsRef.current = pairs;

  const config = designDraft;

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('texts');
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [snapGuideX, setSnapGuideX] = useState<boolean>(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [isSavingCfg, setIsSavingCfg] = useState<'global' | 'period' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const markEditingActive = useCallback((ms = 1200) => {
    isEditingRef.current = true;
    if (editingTimerRef.current) clearTimeout(editingTimerRef.current);
    editingTimerRef.current = setTimeout(() => {
      isEditingRef.current = false;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (editingTimerRef.current) clearTimeout(editingTimerRef.current);
    };
  }, []);

  const updateDesignDraft = useCallback(
    (
      updater: (prev: RafiqatHonorCardConfig) => RafiqatHonorCardConfig,
      options?: { markDirty?: boolean; markEditing?: boolean }
    ) => {
      const markDirty = options?.markDirty ?? true;
      const markEditing = options?.markEditing ?? true;
      if (markDirty) isDirtyRef.current = true;
      if (markEditing) markEditingActive(1200);
      setDesignDraft(prev => {
        const next = updater(prev);
        designDraftRef.current = next;
        return next;
      });
    },
    [markEditingActive]
  );

  // Guarded loader: NEVER includes pairs, savedConfig, or savedPeriodConfig in deps,
  // so parent re-renders, live score syncs, and Firestore snapshots never revert active edits.
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      loadedWeekKeyRef.current = null;
      loadedInitialPairRef.current = null;
      isDirtyRef.current = false;
      isEditingRef.current = false;
      return;
    }

    const openingNow = !wasOpenRef.current;
    const nextInitialPair = initialPairKey || null;
    const weekChanged = loadedWeekKeyRef.current !== effectiveCanonicalWeekKey;
    const pairChangedOnOpen =
      openingNow ||
      (nextInitialPair !== null &&
        nextInitialPair !== loadedInitialPairRef.current &&
        !isDirtyRef.current &&
        !isEditingRef.current);

    if (openingNow || (weekChanged && !isDirtyRef.current && !isEditingRef.current)) {
      const { savedPeriodConfig: latestPeriod, savedConfig: latestGlobal } = savedSnapshotRef.current;
      const nextDraft = hydrateDesignDraft(latestPeriod || latestGlobal);
      designDraftRef.current = nextDraft;
      setDesignDraft(nextDraft);
      loadedWeekKeyRef.current = effectiveCanonicalWeekKey;
      isDirtyRef.current = false;
      setSelection(null);
      setNotice(null);
      setLogoFailed(false);
    }

    if (pairChangedOnOpen) {
      loadedInitialPairRef.current = nextInitialPair;
      const list = pairsRef.current;
      if (nextInitialPair) {
        const idx = list.findIndex(p => p.pairKey === nextInitialPair);
        setCurrentIndex(idx >= 0 ? idx : 0);
      } else if (openingNow) {
        setCurrentIndex(0);
      }
    }

    wasOpenRef.current = true;
  }, [isOpen, effectiveCanonicalWeekKey, initialPairKey]);

  const colors: RafiqatCardColors = useMemo(() => resolveCardColors(config), [config]);

  const fontMeta = FONT_OPTIONS[config.fontFamily] || FONT_OPTIONS.thmanyah;

  const logoUrl = useMemo(() => {
    if (logoFailed) return '';
    try {
      return settings?.logoUrl || localStorage.getItem('ghaith_honors_custom_logo_v1') || '';
    } catch {
      return settings?.logoUrl || '';
    }
  }, [settings?.logoUrl, logoFailed]);

  const safeIndex = pairs.length > 0 ? Math.min(currentIndex, pairs.length - 1) : 0;
  const activePair = pairs[safeIndex] || null;

  const activeCircle = useMemo(() => {
    if (!activePair) return null;
    return (
      circles.find(c => c.id === activePair.studentA.circleId) ||
      (activePair.studentB ? circles.find(c => c.id === activePair.studentB!.circleId) : null) ||
      null
    );
  }, [activePair, circles]);

  const autoTeacherName = useMemo(() => {
    if (!activeCircle) return '';
    if (activeCircle.teacherName?.trim()) return activeCircle.teacherName.trim();
    return staffUsers.find(x => x.id === activeCircle.teacherId)?.name || '';
  }, [activeCircle, staffUsers]);

  const autoSupervisorName = useMemo(() => {
    if (!activeCircle) return '';
    if (activeCircle.supervisorName?.trim()) return activeCircle.supervisorName.trim();
    return staffUsers.find(x => x.id === activeCircle.supervisorId)?.name || '';
  }, [activeCircle, staffUsers]);

  const effectiveTeacherName = (config.teacherOverride || '').trim() || autoTeacherName || '....................';
  const effectiveSupervisorName = (config.supervisorOverride || '').trim() || autoSupervisorName || '....................';
  const effectiveAcademyName = (config.academyName || '').trim() || settings?.name || 'مقرأة غيث الغيم لتعليم القرآن الكريم';
  const effectiveMetaText =
    (config.metaTextOverride || '').trim() ||
    `${activePair?.circleName || ''} • ${trackName} • ${hijriDateLabel || hijriMonthLabel}`;
  const effectivePeriodText = (config.periodTextOverride || '').trim() || periodLabel;

  const activePairKey = activePair?.pairKey || '';
  const pairNameOverrides = config.pairNameOverrides || {};
  const displayStudentAName =
    (pairNameOverrides[activePairKey]?.nameA ?? '').trim() || activePair?.studentA.name || '';
  const displayStudentBName =
    (pairNameOverrides[activePairKey]?.nameB ?? '').trim() || activePair?.studentB?.name || '';

  const isElementHidden = useCallback(
    (key: RafiqatCardElementKey) => (config.hiddenElementKeys || []).includes(key),
    [config.hiddenElementKeys]
  );

  const pairScores = useMemo(
    () =>
      activePair
        ? getPairScores(activePair)
        : { totalA: 0, totalB: 0, combined: 0, maxCombined: 0, maxEach: 0 },
    [activePair, getPairScores]
  );

  const maskName = (name: string) => (isPrivacyMode ? '•••••• ••••••' : name);
  const maskScore = (val: string | number) => (isPrivacyMode ? '••' : String(val));

  const getTransform = useCallback(
    (key: RafiqatCardElementKey): RafiqatCardElementTransform => {
      const t = config.transforms?.[key];
      return {
        x: Number(t?.x) || 0,
        y: Number(t?.y) || 0,
        scale: Number(t?.scale) || 1,
        fontSize: t?.fontSize
      };
    },
    [config.transforms]
  );

  const updateTransform = (
    key: RafiqatCardElementKey,
    patch: Partial<RafiqatCardElementTransform>
  ) => {
    updateDesignDraft(prev => {
      const cur = prev.transforms?.[key] || DEFAULT_TRANSFORM;
      return {
        ...prev,
        transforms: {
          ...(prev.transforms || {}),
          [key]: { ...cur, ...patch }
        }
      };
    });
  };

  const resetElement = (key: RafiqatCardElementKey) => {
    updateDesignDraft(prev => {
      const nextTransforms = { ...(prev.transforms || {}) };
      delete nextTransforms[key];
      return { ...prev, transforms: nextTransforms };
    });
  };

  const hideCoreElement = (key: RafiqatCardElementKey) => {
    updateDesignDraft(prev => ({
      ...prev,
      hiddenElementKeys: Array.from(new Set([...(prev.hiddenElementKeys || []), key]))
    }));
    if (selection?.kind === 'core' && selection.key === key) {
      setSelection(null);
    }
  };

  const restoreCoreElement = (key: RafiqatCardElementKey) => {
    updateDesignDraft(prev => ({
      ...prev,
      hiddenElementKeys: (prev.hiddenElementKeys || []).filter(k => k !== key)
    }));
  };

  const updatePairNameOverride = (pairKey: string, side: 'nameA' | 'nameB', value: string) => {
    updateDesignDraft(prev => ({
      ...prev,
      pairNameOverrides: {
        ...(prev.pairNameOverrides || {}),
        [pairKey]: {
          ...(prev.pairNameOverrides?.[pairKey] || {}),
          [side]: value
        }
      }
    }));
  };

  const updateCustomText = (id: string, patch: Partial<RafiqatCardCustomText>) => {
    updateDesignDraft(prev => ({
      ...prev,
      customTexts: (prev.customTexts || []).map(ct => (ct.id === id ? { ...ct, ...patch } : ct))
    }));
  };

  const addCustomText = () => {
    const newItem: RafiqatCardCustomText = {
      id: `ct-${Date.now()}`,
      text: 'نص مخصص جديد',
      x: 0,
      y: 0,
      fontSize: 13,
      color: resolveCardColors(designDraftRef.current).footerText,
      bold: true,
      bgColor: ''
    };
    updateDesignDraft(prev => ({
      ...prev,
      customTexts: [...(prev.customTexts || []), newItem]
    }));
    setSelection({ kind: 'custom', id: newItem.id });
    setInspectorTab('texts');
  };

  const deleteCustomText = (id: string) => {
    updateDesignDraft(prev => ({
      ...prev,
      customTexts: (prev.customTexts || []).filter(ct => ct.id !== id)
    }));
    if (selection?.kind === 'custom' && selection.id === id) {
      setSelection(null);
    }
  };

  const handleApplyThemePreset = (themeKey: ThemeKey) => {
    const preset = THEME_PRESETS[themeKey];
    updateDesignDraft(prev => ({
      ...prev,
      theme: themeKey,
      colors: { ...preset.colors }
    }));
  };

  const handleUpdateColor = (key: keyof RafiqatCardColors, value: string) => {
    updateDesignDraft(prev => ({
      ...prev,
      colors: {
        ...resolveCardColors(prev),
        ...(prev.colors || {}),
        [key]: value
      }
    }));
  };

  const handleResetAllDesign = () => {
    const fresh = hydrateDesignDraft(DEFAULT_HONOR_CARD_CONFIG);
    designDraftRef.current = fresh;
    isDirtyRef.current = true;
    markEditingActive(800);
    setDesignDraft(fresh);
    setSelection(null);
    setNotice('تمت إعادة ضبط التصميم إلى الإعداد الافتراضي — اضغطي حفظ لتثبيته');
  };

  // Pointer Drag Handling (works on mouse + touch!)
  const startDrag = (target: SelectionTarget, e: React.PointerEvent) => {
    if (!target || isExporting) return;
    e.stopPropagation();
    markEditingActive(2000);
    setSelection(target);
    let origX = 0;
    let origY = 0;
    const live = designDraftRef.current;
    if (target.kind === 'core') {
      const t = live.transforms?.[target.key] || DEFAULT_TRANSFORM;
      origX = Number(t.x) || 0;
      origY = Number(t.y) || 0;
    } else {
      const ct = (live.customTexts || []).find(c => c.id === target.id);
      origX = ct?.x || 0;
      origY = ct?.y || 0;
    }
    dragStateRef.current = {
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st || !st.target) return;
    markEditingActive(1500);
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    const globalScale = designDraftRef.current.scale || 1;
    let nextX = Math.round((st.origX + dx / globalScale) * 2) / 2;
    const nextY = Math.round((st.origY + dy / globalScale) * 2) / 2;
    if (Math.abs(nextX) <= 6) {
      nextX = 0;
      setSnapGuideX(true);
    } else {
      setSnapGuideX(false);
    }

    if (st.target.kind === 'core') {
      updateTransform(st.target.key, { x: nextX, y: nextY });
    } else {
      updateCustomText(st.target.id, { x: nextX, y: nextY });
    }
  };

  const stopDrag = () => {
    dragStateRef.current = null;
    setSnapGuideX(false);
    markEditingActive(800);
  };

  const captureActiveCardPng = async (filename: string) => {
    const el = cardRef.current;
    if (!el) return;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const imgs = Array.from(el.querySelectorAll('img'));
    await Promise.all(
      imgs.map(img =>
        img.complete
          ? Promise.resolve()
          : new Promise(res => {
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
              setTimeout(res, 1200);
            })
      )
    );

    // Always read the exact live designDraftRef so exported PNGs never revert
    const liveDraft = designDraftRef.current;
    const liveColors = resolveCardColors(liveDraft);
    const exportOptions = {
      cacheBust: true,
      pixelRatio: 2.5,
      backgroundColor: liveColors.outerBg,
      filter: (node: HTMLElement) => node?.dataset?.exportIgnore !== 'true'
    };

    let dataUrl: string;
    try {
      dataUrl = await toPng(el, exportOptions);
    } catch {
      dataUrl = await toPng(el, { ...exportOptions, skipFonts: true });
    }

    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.click();
  };

  const buildFilename = (pair: RafiqatPairGroup, idx: number) => {
    if (isPrivacyMode) return `rafiqat-honor-card-${idx + 1}.png`;
    const clean = (s: string) => s.replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
    const a = clean(pair.studentA.name);
    const b = pair.studentB ? `_${clean(pair.studentB.name)}` : '';
    return `تكريم-رفيقتا-الأنس-${a}${b}.png`;
  };

  const handleExportCurrent = async () => {
    if (!activePair) return;
    const prevSel = selection;
    markEditingActive(2000);
    setSelection(null);
    setIsExporting(true);
    setNotice(null);
    try {
      await new Promise(res => setTimeout(res, 80));
      await captureActiveCardPng(buildFilename(activePair, safeIndex));
      setNotice('تم حفظ بطاقة التكريم بصيغة PNG بدقة عالية');
    } catch {
      setNotice('تعذّر تصدير البطاقة — حاولي مجدداً');
    } finally {
      setIsExporting(false);
      setSelection(prevSel);
    }
  };

  const handleBulkExport = async () => {
    if (pairs.length === 0) return;
    markEditingActive(5000);
    setSelection(null);
    setIsExporting(true);
    setNotice(null);
    const originalIdx = safeIndex;
    try {
      for (let i = 0; i < pairs.length; i++) {
        markEditingActive(3000);
        setCurrentIndex(i);
        setBulkProgress({ done: i + 1, total: pairs.length });
        await new Promise(res => setTimeout(res, 220));
        await captureActiveCardPng(buildFilename(pairs[i], i));
        await new Promise(res => setTimeout(res, 250));
      }
      setNotice(`تم تصدير ${pairs.length} بطاقة تكريم بنجاح`);
    } catch {
      setNotice('توقّف التصدير الجماعي — تأكدي من السماح بتنزيل عدة ملفات');
    } finally {
      setCurrentIndex(originalIdx);
      setBulkProgress(null);
      setIsExporting(false);
    }
  };

  const handleSaveSettings = async (scope: 'global' | 'period') => {
    setIsSavingCfg(scope);
    setNotice(null);
    markEditingActive(2500);
    const liveDraft = designDraftRef.current;
    const payload = hydrateDesignDraft({
      ...liveDraft,
      colors: { ...resolveCardColors(liveDraft) },
      presetId: scope === 'global' ? effectivePresetId : liveDraft.presetId,
      updatedAt: new Date().toISOString()
    });
    const targetKey = scope === 'period' ? effectiveCanonicalWeekKey : effectivePresetId;
    try {
      await onSaveConfig(payload, scope, targetKey);
      designDraftRef.current = payload;
      setDesignDraft(payload);
      isDirtyRef.current = false;
      setNotice(
        scope === 'period'
          ? 'تم حفظ التصميم لهذا الأسبوع / الخميس فقط ✓'
          : 'تم حفظ التصميم كقالب عام لبطاقات رفيقتا الأُنس ✓'
      );
    } catch (err: any) {
      setNotice(err?.message ? `تعذّر حفظ التصميم: ${err.message}` : 'تعذّر حفظ إعدادات البطاقة حالياً');
    } finally {
      setIsSavingCfg(null);
    }
  };

  const elStyle = (key: RafiqatCardElementKey, defaultFontSize?: number): React.CSSProperties => {
    const t = getTransform(key);
    return {
      transform: `translate(${t.x}px, ${t.y}px) scale(${t.scale || 1})`,
      transformOrigin: 'center center',
      ...(t.fontSize || defaultFontSize ? { fontSize: `${t.fontSize || defaultFontSize}px` } : {}),
      touchAction: 'none'
    };
  };

  const selClass = (key: RafiqatCardElementKey) => {
    if (isExporting) return '';
    return selection?.kind === 'core' && selection.key === key
      ? 'ring-2 ring-[#8E5364] ring-dashed ring-offset-2 cursor-grabbing rounded-xl'
      : 'hover:ring-1 hover:ring-[#8E5364]/45 hover:ring-dashed cursor-grab rounded-xl';
  };

  const selectedCoreTransform = selection?.kind === 'core' ? getTransform(selection.key) : null;
  const selectedCustomObj =
    selection?.kind === 'custom'
      ? (config.customTexts || []).find(ct => ct.id === selection.id) || null
      : null;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
      dir="rtl"
      onClick={e => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div className="bg-[#FAF7F5] border-2 border-[#E2D0BE] rounded-3xl w-full max-w-[1280px] max-h-[95vh] flex flex-col shadow-2xl overflow-hidden">
        {/* رأس النافذة وشريط التصدير والحفظ */}
        <div className="bg-white border-b border-[#E5D6C7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FAF2F4] border border-[#E5C9D0] flex items-center justify-center text-[#8E5364] shrink-0">
              <Award className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-stone-900 font-thmanyah truncate">
                استوديو بطاقات تكريم رفيقتا الأُنس
              </h3>
              <p className="text-[11px] text-stone-500 truncate">
                {trackName} • {periodLabel} • السقف: <span dir="ltr" style={{ direction: 'ltr', unicodeBidi: 'isolate' }} className="inline-block font-mono font-bold">{pairScores.maxEach}</span> / طالبة (<span dir="ltr" style={{ direction: 'ltr', unicodeBidi: 'isolate' }} className="inline-block font-mono font-bold">{pairScores.maxEach * 2}</span> / ثنائية)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsInspectorOpen(v => !v)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                isInspectorOpen
                  ? 'bg-[#8E5364] text-white border-[#8E5364]'
                  : 'bg-[#FAF2F4] text-[#8E5364] border-[#E5C9D0] hover:bg-[#F3E2E7]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>أدوات التعديل</span>
            </button>

            <button
              type="button"
              disabled={Boolean(isSavingCfg) || isExporting}
              onClick={() => void handleSaveSettings('period')}
              className="h-9 px-3 rounded-xl bg-white hover:bg-[#FDF6F2] border border-[#E5C3B3] text-[#9A5643] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isSavingCfg === 'period' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ لهذا الأسبوع</span>
            </button>

            <button
              type="button"
              disabled={Boolean(isSavingCfg) || isExporting}
              onClick={() => void handleSaveSettings('global')}
              className="h-9 px-3 rounded-xl bg-white hover:bg-[#FBF3EE] border border-[#E2D5CC] text-[#8E5364] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isSavingCfg === 'global' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ كقالب عام</span>
            </button>

            <button
              type="button"
              disabled={!activePair || isExporting}
              onClick={() => void handleExportCurrent()}
              className="h-9 px-3.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {isExporting && !bulkProgress ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>حفظ PNG</span>
            </button>

            {pairs.length > 1 && (
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleBulkExport()}
                className="h-9 px-3 rounded-xl bg-[#9A5643] hover:bg-[#824635] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
              >
                {bulkProgress ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{bulkProgress.done} / {bulkProgress.total}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>تصدير الكل ({pairs.length})</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* شريط التنبيهات */}
        {(notice || isPrivacyMode) && (
          <div className="px-4 py-2 bg-[#FCFAF8] border-b border-[#EFE8E2] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            {isPrivacyMode ? (
              <span className="inline-flex items-center gap-1.5 text-amber-800 font-bold">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>وضع الخصوصية مفعّل: الأسماء والنقاط مخفية في المعاينة والتصدير</span>
              </span>
            ) : <span />}
            {notice && (
              <span className="inline-flex items-center gap-1.5 text-[#2D5A43] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{notice}</span>
              </span>
            )}
          </div>
        )}

        {/* المحتوى الرئيسي: اللوحة الحرة القابلة للتحريك + لوحة أدوات التعديل المثبتة جانبياً */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* مساحة اللوحة القابلة للسحب */}
          <div className="flex-1 min-w-0 overflow-y-auto flex flex-col items-center gap-3 p-4">
            {/* تنقل بين الثنائيات */}
            {pairs.length > 0 && (
              <div className="w-full max-w-[580px] flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-2xl border border-[#E2D5CC] shrink-0">
                <button
                  type="button"
                  disabled={isExporting || safeIndex <= 0}
                  onClick={() => setCurrentIndex(i => Math.max(0, i - 1))}
                  className="h-8 px-2.5 rounded-lg bg-[#FAF7F5] border border-[#E2D5CC] text-stone-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>السابق</span>
                </button>

                <select
                  value={activePair?.pairKey || ''}
                  onChange={e => {
                    const idx = pairs.findIndex(p => p.pairKey === e.target.value);
                    if (idx >= 0) setCurrentIndex(idx);
                  }}
                  disabled={isExporting}
                  className={`flex-1 min-w-[140px] bg-transparent text-xs font-bold text-[#8E5364] text-center outline-hidden cursor-pointer truncate ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                >
                  {pairs.map((p, idx) => (
                    <option key={p.pairKey} value={p.pairKey} className="text-stone-800 bg-white">
                      #{idx + 1} — {isPrivacyMode ? `ثنائية ${idx + 1}` : p.studentB ? `${p.studentA.name} & ${p.studentB.name}` : p.studentA.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={isExporting || safeIndex >= pairs.length - 1}
                  onClick={() => setCurrentIndex(i => Math.min(pairs.length - 1, i + 1))}
                  className="h-8 px-2.5 rounded-lg bg-[#FAF7F5] border border-[#E2D5CC] text-stone-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={addCustomText}
                  className="h-8 px-2.5 rounded-lg bg-[#FBF3EE] border border-[#E5C9D0] text-[#8E5364] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة نص</span>
                </button>
              </div>
            )}

            {/* شريط إجراءات سريع للعنصر المحدد */}
            {selection && !isExporting && (
              <div
                data-export-ignore="true"
                className="w-full max-w-[580px] flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FAF2F4] border border-[#E5C9D0] text-[11px] shrink-0"
              >
                <span className="font-bold text-[#8E5364] inline-flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5" />
                  <span>
                    {selection.kind === 'core'
                      ? CORE_ELEMENT_LABELS[selection.key]
                      : 'نص مخصص'}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsInspectorOpen(true);
                      setInspectorTab('layout');
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-[#E5C9D0] text-[#8E5364] font-bold cursor-pointer"
                  >
                    الحجم والموضع
                  </button>
                  {selection.kind === 'core' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => resetElement(selection.key)}
                        className="px-2 py-1 rounded-lg bg-white border border-stone-200 text-stone-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>إعادة تعيين الموضع</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => hideCoreElement(selection.key)}
                        className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>حذف العنصر</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => deleteCustomText(selection.id)}
                      className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف العنصر</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {activePair ? (
              <div className="w-full flex justify-center overflow-x-auto pb-2">
                {/* بطاقة التكريم القابلة للسحب والتصدير */}
                <div
                  ref={cardRef}
                  dir="rtl"
                  onClick={() => setSelection(null)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={stopDrag}
                  onPointerCancel={stopDrag}
                  style={{
                    width: '560px',
                    maxWidth: '100%',
                    backgroundColor: colors.outerBg,
                    border: `3px solid ${colors.outerBorder}`,
                    fontFamily: fontMeta.cssFont
                  }}
                  className="relative rounded-[2rem] p-4 sm:p-5 shadow-md shrink-0 select-none"
                >
                  {/* خط محاذاة المنتصف عند السحب */}
                  {snapGuideX && !isExporting && (
                    <div
                      data-export-ignore="true"
                      className="absolute inset-y-4 left-1/2 -translate-x-1/2 w-px bg-[#8E5364]/70 border-l border-dashed border-[#8E5364] pointer-events-none z-30"
                    />
                  )}

                  <div
                    style={{
                      backgroundColor: colors.innerBg,
                      border: `1.5px dashed ${colors.innerBorder}`
                    }}
                    className="relative rounded-[1.5rem] px-5 py-6 sm:px-7 sm:py-7 flex flex-col items-center text-center min-h-[540px]"
                  >
                    {/* زخارف الزوايا */}
                    <span style={{ borderColor: colors.cornerColor }} className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 rounded-tr-lg opacity-65 pointer-events-none" />
                    <span style={{ borderColor: colors.cornerColor }} className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 rounded-tl-lg opacity-65 pointer-events-none" />
                    <span style={{ borderColor: colors.cornerColor }} className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 rounded-br-lg opacity-65 pointer-events-none" />
                    <span style={{ borderColor: colors.cornerColor }} className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 rounded-bl-lg opacity-65 pointer-events-none" />

                    <div
                      style={{
                        transform: `scale(${config.scale || 1})`,
                        transformOrigin: 'top center'
                      }}
                      className="w-full flex flex-col items-center gap-3"
                    >
                      {/* الشعار */}
                      {!isElementHidden('logo') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'logo' }, e)}
                          style={elStyle('logo')}
                          className={`p-1 transition-shadow ${selClass('logo')}`}
                        >
                          {logoUrl ? (
                            <img
                              src={logoUrl}
                              alt="شعار مقرأة غيث الغيم"
                              onError={() => setLogoFailed(true)}
                              crossOrigin="anonymous"
                              draggable={false}
                              className="w-16 h-16 object-contain rounded-2xl bg-white/95 p-1 border shadow-2xs pointer-events-none"
                              style={{ borderColor: colors.innerBorder }}
                            />
                          ) : (
                            <div
                              style={{ backgroundColor: colors.bannerBg, color: colors.bannerText }}
                              className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-2xs font-bold text-xl pointer-events-none"
                            >
                              غ
                            </div>
                          )}
                        </div>
                      )}

                      {/* اسم المقرأة */}
                      {!isElementHidden('academy') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'academy' }, e)}
                          style={{ ...elStyle('academy', 12), color: colors.academyText }}
                          className={`px-2 py-0.5 font-bold tracking-wide ${selClass('academy')}`}
                        >
                          {effectiveAcademyName}
                        </div>
                      )}

                      {/* شريط العنوان الرئيسي */}
                      {!isElementHidden('banner') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'banner' }, e)}
                          style={{
                            ...elStyle('banner', 18),
                            backgroundColor: colors.bannerBg,
                            color: colors.bannerText
                          }}
                          className={`inline-flex items-center gap-2 px-6 py-2 rounded-full shadow-xs font-bold ${selClass('banner')}`}
                        >
                          <Sparkles className="w-4 h-4 opacity-90 shrink-0 pointer-events-none" />
                          <span>{config.headerTitle || DEFAULT_HONOR_CARD_CONFIG.headerTitle}</span>
                          <Sparkles className="w-4 h-4 opacity-90 shrink-0 pointer-events-none" />
                        </div>
                      )}

                      {/* شريط الحلقة + المسار + التاريخ الهجري */}
                      {!isElementHidden('meta') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'meta' }, e)}
                          style={{
                            ...elStyle('meta', 11),
                            backgroundColor: colors.pillBg,
                            borderColor: colors.pillBorder,
                            color: colors.pillText
                          }}
                          className={`inline-flex flex-wrap items-center justify-center gap-1.5 px-4 py-1.5 rounded-full border font-bold shadow-2xs ${selClass('meta')}`}
                        >
                          <span>{effectiveMetaText}</span>
                        </div>
                      )}

                      {/* عنوان الأسبوع / الخميس + شارة البديلة */}
                      {effectivePeriodText && !isElementHidden('period') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'period' }, e)}
                          style={{ ...elStyle('period', 12), color: colors.dividerColor }}
                          className={`px-2.5 py-0.5 font-bold inline-flex flex-wrap items-center justify-center gap-1.5 ${selClass('period')}`}
                        >
                          <span>{effectivePeriodText}</span>
                          {activePair.isReplacement && (
                            <span
                              style={{
                                backgroundColor: colors.scoreBg,
                                borderColor: colors.scoreBorder,
                                color: colors.scoreText
                              }}
                              className="px-2 py-0.5 rounded-full border text-[10px] font-bold"
                            >
                              {activePair.replacementLabel || 'ثنائية بديلة'}
                            </span>
                          )}
                        </div>
                      )}

                      {/* صناديق الرفيقتين */}
                      <div
                        className={`w-full grid gap-2.5 mt-1 ${
                          activePair.studentB && !isElementHidden('studentA') && !isElementHidden('studentB')
                            ? isElementHidden('heart')
                              ? 'grid-cols-1 sm:grid-cols-2'
                              : 'grid-cols-1 sm:grid-cols-[1fr_auto_1fr]'
                            : 'grid-cols-1 max-w-xs mx-auto'
                        } items-center`}
                      >
                        {/* الطالبة الأولى */}
                        {!isElementHidden('studentA') && (
                          <div
                            onPointerDown={e => startDrag({ kind: 'core', key: 'studentA' }, e)}
                            style={{
                              ...elStyle('studentA', 15),
                              backgroundColor: colors.studentBg,
                              borderColor: colors.studentBorder
                            }}
                            className={`rounded-2xl border-2 px-4 py-3.5 shadow-2xs flex flex-col items-center gap-1 ${selClass('studentA')}`}
                          >
                            <span style={{ color: colors.dividerColor }} className="text-[10px] font-bold">
                              {activePair.studentB ? (config.studentALabel || 'الرفيقة الأولى') : (config.soloLabel || 'الطالبة المتميّزة')}
                            </span>
                            <span
                              style={{ color: colors.studentText }}
                              className={`font-bold leading-snug privacy-student-name ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                            >
                              {maskName(displayStudentAName)}
                            </span>
                            {config.showIndividualScores && (
                              <span
                                dir="ltr"
                                style={{
                                  direction: 'ltr',
                                  unicodeBidi: 'isolate',
                                  backgroundColor: colors.scoreBg,
                                  borderColor: colors.scoreBorder,
                                  color: colors.scoreText
                                }}
                                className={`mt-1 inline-block px-3 py-0.5 rounded-full border font-mono text-xs font-bold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                              >
                                {maskScore(pairScores.totalA)} / {maskScore(pairScores.maxEach)}
                              </span>
                            )}
                          </div>
                        )}

                        {/* أيقونة القلب / الربط */}
                        {activePair.studentB && !isElementHidden('heart') && (
                          <div
                            onPointerDown={e => startDrag({ kind: 'core', key: 'heart' }, e)}
                            style={{
                              ...elStyle('heart'),
                              backgroundColor: colors.scoreBg,
                              borderColor: colors.scoreBorder,
                              color: colors.dividerColor
                            }}
                            className={`w-9 h-9 mx-auto rounded-full border flex items-center justify-center shadow-2xs ${selClass('heart')}`}
                          >
                            <HeartHandshake className="w-4 h-4 pointer-events-none" />
                          </div>
                        )}

                        {/* الطالبة الثانية */}
                        {activePair.studentB && !isElementHidden('studentB') && (
                          <div
                            onPointerDown={e => startDrag({ kind: 'core', key: 'studentB' }, e)}
                            style={{
                              ...elStyle('studentB', 15),
                              backgroundColor: colors.studentBg,
                              borderColor: colors.studentBorder
                            }}
                            className={`rounded-2xl border-2 px-4 py-3.5 shadow-2xs flex flex-col items-center gap-1 ${selClass('studentB')}`}
                          >
                            <span style={{ color: colors.dividerColor }} className="text-[10px] font-bold">
                              {config.studentBLabel || 'الرفيقة الثانية'}
                            </span>
                            <span
                              style={{ color: colors.studentText }}
                              className={`font-bold leading-snug privacy-student-name ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                            >
                              {maskName(displayStudentBName)}
                            </span>
                            {config.showIndividualScores && (
                              <span
                                dir="ltr"
                                style={{
                                  direction: 'ltr',
                                  unicodeBidi: 'isolate',
                                  backgroundColor: colors.scoreBg,
                                  borderColor: colors.scoreBorder,
                                  color: colors.scoreText
                                }}
                                className={`mt-1 inline-block px-3 py-0.5 rounded-full border font-mono text-xs font-bold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                              >
                                {maskScore(pairScores.totalB)} / {maskScore(pairScores.maxEach)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* المجموع المشترك للثنائية */}
                      {config.showCombinedScore && !isElementHidden('combinedScore') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'combinedScore' }, e)}
                          style={{
                            ...elStyle('combinedScore', 15),
                            backgroundColor: colors.scoreBg,
                            borderColor: colors.scoreBorder,
                            color: colors.scoreText
                          }}
                          className={`inline-flex items-center gap-2 px-5 py-1.5 rounded-full border-2 shadow-2xs mt-1 ${selClass('combinedScore')}`}
                        >
                          <span className="text-xs font-bold">
                            {activePair.studentB ? (config.combinedScoreLabel || 'مجموع الثنائية:') : (config.soloScoreLabel || 'مجموع النقاط:')}
                          </span>
                          <span
                            dir="ltr"
                            style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                            className={`inline-block font-mono font-extrabold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                          >
                            {maskScore(pairScores.combined)} / {maskScore(pairScores.maxCombined)}
                          </span>
                        </div>
                      )}

                      {/* المجموع الأسبوعي للثنائية (الخميس + الأحد–الأربعاء) */}
                      {config.showWeeklyPairScore !== false &&
                        !isElementHidden('weeklyScore') &&
                        typeof pairScores.weeklyTotal === 'number' &&
                        typeof pairScores.weeklyMax === 'number' && (
                          <div
                            onPointerDown={e => startDrag({ kind: 'core', key: 'weeklyScore' }, e)}
                            style={{
                              ...elStyle('weeklyScore', 13),
                              backgroundColor: colors.pillBg,
                              borderColor: colors.scoreBorder,
                              color: colors.scoreText
                            }}
                            className={`inline-flex flex-wrap items-center justify-center gap-2 px-4 py-1.5 rounded-full border shadow-2xs ${selClass('weeklyScore')}`}
                          >
                            <span className="text-[11px] font-bold">
                              {activePair.studentB
                                ? config.weeklyScoreLabel || 'المجموع الأسبوعي للثنائية:'
                                : 'المجموع الأسبوعي للطالبة:'}
                            </span>
                            <span
                              dir="ltr"
                              style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                              className={`inline-block font-mono font-extrabold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}
                            >
                              {maskScore(pairScores.weeklyTotal)} / {maskScore(pairScores.weeklyMax)}
                            </span>
                          </div>
                        )}

                      {/* العبارة التحفيزية */}
                      {!isElementHidden('quote') && (
                        <p
                          onPointerDown={e => startDrag({ kind: 'core', key: 'quote' }, e)}
                          style={{ ...elStyle('quote', 13), color: colors.footerText }}
                          className={`font-bold leading-relaxed max-w-md px-2 py-1 ${selClass('quote')}`}
                        >
                          {config.footerQuote || DEFAULT_HONOR_CARD_CONFIG.footerQuote}
                        </p>
                      )}

                      {/* ملاحظة إضافية */}
                      {(config.notesText || '').trim().length > 0 && !isElementHidden('notes') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'notes' }, e)}
                          style={{ ...elStyle('notes', 11), color: colors.pillText }}
                          className={`px-3 py-1 rounded-xl border border-dashed max-w-md ${selClass('notes')}`}
                        >
                          {config.notesText}
                        </div>
                      )}

                      {/* توقيعات المعلمة والمشرفة */}
                      {!isElementHidden('signoff') && (
                        <div
                          onPointerDown={e => startDrag({ kind: 'core', key: 'signoff' }, e)}
                          style={{ ...elStyle('signoff', 11), borderColor: colors.innerBorder }}
                          className={`w-full grid grid-cols-2 gap-4 pt-3 mt-1 border-t ${selClass('signoff')}`}
                        >
                          <div className="flex flex-col items-center gap-0.5">
                            <span style={{ color: colors.dividerColor }} className="font-bold">
                              {config.teacherLabel || 'المعلمة'}
                            </span>
                            <span style={{ color: colors.signoffText }} className={`font-bold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}>
                              {isPrivacyMode ? '••••••' : effectiveTeacherName}
                            </span>
                          </div>
                          <div className="flex flex-col items-center gap-0.5">
                            <span style={{ color: colors.dividerColor }} className="font-bold">
                              {config.supervisorLabel || 'المشرفة'}
                            </span>
                            <span style={{ color: colors.signoffText }} className={`font-bold ${isPrivacyMode ? 'blur-xs select-none' : ''}`}>
                              {isPrivacyMode ? '••••••' : effectiveSupervisorName}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* النصوص المخصصة المضافة يدوياً */}
                      {(config.customTexts || []).map(ct => {
                        const isSel = !isExporting && selection?.kind === 'custom' && selection.id === ct.id;
                        return (
                          <div
                            key={ct.id}
                            onPointerDown={e => startDrag({ kind: 'custom', id: ct.id }, e)}
                            style={{
                              transform: `translate(${ct.x}px, ${ct.y}px)`,
                              fontSize: `${ct.fontSize}px`,
                              color: ct.color,
                              fontWeight: ct.bold ? 700 : 500,
                              backgroundColor: ct.bgColor || 'transparent',
                              touchAction: 'none'
                            }}
                            className={`px-3 py-1 rounded-xl ${
                              isSel
                                ? 'ring-2 ring-[#8E5364] ring-dashed cursor-grabbing'
                                : isExporting
                                  ? ''
                                  : 'hover:ring-1 hover:ring-[#8E5364]/45 hover:ring-dashed cursor-grab'
                            }`}
                          >
                            {ct.text}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-10 text-center bg-white rounded-3xl border border-[#E2D5CC] text-xs text-stone-500 w-full">
                لا توجد ثنائيات نشطة في مشكاة الغيم لعرض بطاقات التكريم.
              </div>
            )}
          </div>

          {/* لوحة أدوات التعديل المثبتة جانبياً (مفتوحة افتراضياً ويمكن إظهارها/إخفاؤها) */}
          {isInspectorOpen && (
            <div className="w-full md:w-[340px] lg:w-[380px] shrink-0 bg-white border-t md:border-t-0 md:border-r border-[#E2D5CC] flex flex-col max-h-[46vh] md:max-h-none overflow-hidden">
              {/* تبويبات اللوحة */}
              <div className="grid grid-cols-3 border-b border-[#EFE8E2] bg-[#FCFAF8] p-1.5 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setInspectorTab('texts')}
                  className={`h-8 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                    inspectorTab === 'texts' ? 'bg-[#8E5364] text-white' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>النصوص</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('colors')}
                  className={`h-8 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                    inspectorTab === 'colors' ? 'bg-[#8E5364] text-white' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>الألوان والخط</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('layout')}
                  className={`h-8 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                    inspectorTab === 'layout' ? 'bg-[#8E5364] text-white' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>التحريك والحجم</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
                {inspectorTab === 'texts' && (
                  <>
                    <div className="space-y-1.5 pb-2 border-b border-stone-100">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-stone-700">إظهار نقاط كل رفيقة</span>
                        <input type="checkbox" checked={config.showIndividualScores} onChange={e => updateDesignDraft(c => ({ ...c, showIndividualScores: e.target.checked }))} className="accent-[#8E5364] w-4 h-4 cursor-pointer" />
                      </label>
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-stone-700">إظهار مجموع الثنائية</span>
                        <input type="checkbox" checked={config.showCombinedScore} onChange={e => updateDesignDraft(c => ({ ...c, showCombinedScore: e.target.checked }))} className="accent-[#8E5364] w-4 h-4 cursor-pointer" />
                      </label>
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-[#2D5A43]">إظهار المجموع الأسبوعي للثنائية</span>
                        <input
                          type="checkbox"
                          checked={config.showWeeklyPairScore !== false}
                          onChange={e => updateDesignDraft(c => ({ ...c, showWeeklyPairScore: e.target.checked }))}
                          className="accent-[#2D5A43] w-4 h-4 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* تعديل أسماء العرض على البطاقة فقط (لا يغيّر قاعدة البيانات) */}
                    {activePair && !isPrivacyMode && (
                      <div className="grid grid-cols-1 gap-2 pb-2 border-b border-stone-100">
                        <div>
                          <label className="block text-[11px] font-bold text-[#8E5364] mb-1">اسم الأولى على البطاقة</label>
                          <input
                            type="text"
                            value={pairNameOverrides[activePairKey]?.nameA ?? activePair.studentA.name}
                            onFocus={() => markEditingActive(2000)}
                            onChange={e => updatePairNameOverride(activePairKey, 'nameA', e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] font-bold outline-hidden focus:border-[#8E5364]"
                          />
                        </div>
                        {activePair.studentB && (
                          <div>
                            <label className="block text-[11px] font-bold text-[#8E5364] mb-1">اسم الثانية على البطاقة</label>
                            <input
                              type="text"
                              value={pairNameOverrides[activePairKey]?.nameB ?? activePair.studentB.name}
                              onFocus={() => markEditingActive(2000)}
                              onChange={e => updatePairNameOverride(activePairKey, 'nameB', e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] font-bold outline-hidden focus:border-[#8E5364]"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">اسم المقرأة</label>
                      <input type="text" placeholder={settings?.name || 'مقرأة غيث الغيم'} value={config.academyName || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, academyName: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">عنوان البطاقة</label>
                      <input type="text" value={config.headerTitle} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, headerTitle: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] font-bold outline-hidden focus:border-[#8E5364]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">شريط الحلقة والمسار والتاريخ</label>
                    <input type="text" placeholder="تلقائي حسب الحلقة والتاريخ الهجري" value={config.metaTextOverride || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, metaTextOverride: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">عنوان الخميس / الأسبوع</label>
                    <input type="text" placeholder={periodLabel} value={config.periodTextOverride || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, periodTextOverride: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">مسمى الأولى</label>
                      <input type="text" value={config.studentALabel || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, studentALabel: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">مسمى الثانية</label>
                      <input type="text" value={config.studentBLabel || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, studentBLabel: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">مسمى المجموع الكلي</label>
                    <input type="text" value={config.combinedScoreLabel || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, combinedScoreLabel: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#2D5A43] mb-1">مسمى المجموع الأسبوعي للثنائية</label>
                    <input
                      type="text"
                      placeholder="المجموع الأسبوعي للثنائية:"
                      value={config.weeklyScoreLabel || ''}
                      onFocus={() => markEditingActive(2000)}
                      onChange={e => updateDesignDraft(c => ({ ...c, weeklyScoreLabel: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#C6DFD2] outline-hidden focus:border-[#2D5A43]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">العبارة التحفيزية</label>
                    <textarea rows={2} value={config.footerQuote} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, footerQuote: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364] resize-none" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">ملاحظة إضافية (اختياري)</label>
                    <input type="text" value={config.notesText || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, notesText: e.target.value }))} className="w-full px-3 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] outline-hidden focus:border-[#8E5364]" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">مسمى المعلمة</label>
                      <input type="text" value={config.teacherLabel || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, teacherLabel: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">اسم المعلمة</label>
                      <input type="text" placeholder={autoTeacherName || 'تلقائي'} value={config.teacherOverride || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, teacherOverride: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">مسمى المشرفة</label>
                      <input type="text" value={config.supervisorLabel || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, supervisorLabel: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC]" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">اسم المشرفة</label>
                      <input type="text" placeholder={autoSupervisorName || 'تلقائي'} value={config.supervisorOverride || ''} onFocus={() => markEditingActive(2000)} onChange={e => updateDesignDraft(c => ({ ...c, supervisorOverride: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC]" />
                    </div>
                  </div>

                  {/* إدارة النصوص المخصصة */}
                  <div className="pt-2 border-t border-stone-100 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#8E5364]">النصوص المخصصة ({(config.customTexts || []).length})</span>
                      <button type="button" onClick={addCustomText} className="px-2.5 py-1 rounded-lg bg-[#FBF3EE] border border-[#E5C9D0] text-[#8E5364] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                        <Plus className="w-3 h-3" />
                        <span>إضافة نص</span>
                      </button>
                    </div>
                    {(config.customTexts || []).map(ct => (
                      <div key={ct.id} className="p-2.5 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] space-y-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ct.text}
                            onChange={e => updateCustomText(ct.id, { text: e.target.value })}
                            className="flex-1 px-2 py-1 rounded-lg bg-white border border-stone-200 text-xs font-bold"
                          />
                          <button type="button" onClick={() => deleteCustomText(ct.id)} className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-rose-600 inline-flex items-center justify-center cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <input type="color" value={ct.color} onChange={e => updateCustomText(ct.id, { color: e.target.value })} className="w-7 h-7 rounded cursor-pointer border-0" />
                          <input type="range" min={10} max={32} value={ct.fontSize} onChange={e => updateCustomText(ct.id, { fontSize: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                          <span className="font-mono w-9 text-left">{ct.fontSize}px</span>
                          <label className="inline-flex items-center gap-1 cursor-pointer font-bold">
                            <input type="checkbox" checked={Boolean(ct.bold)} onChange={e => updateCustomText(ct.id, { bold: e.target.checked })} className="accent-[#8E5364]" />
                            <span>عريض</span>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {inspectorTab === 'colors' && (
                <>
                  {/* القوالب الجاهزة */}
                  <div className="space-y-1.5">
                    <span className="font-bold text-[#8E5364] block">قوالب جاهزة</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(Object.keys(THEME_PRESETS) as ThemeKey[]).map(key => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleApplyThemePreset(key)}
                          className={`p-2 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-1 cursor-pointer transition ${
                            config.theme === key ? 'border-[#8E5364] bg-[#FAF2F4] text-[#8E5364]' : 'border-[#EAE0D8] bg-[#FAF7F5] text-stone-600'
                          }`}
                        >
                          <span className={`w-full h-4 rounded-md ${THEME_PRESETS[key].swatch}`} />
                          <span className="truncate">{THEME_PRESETS[key].label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* اختيار الخط (مع خط الثمانية) */}
                  <div className="space-y-1.5 pt-2 border-t border-stone-100">
                    <span className="font-bold text-[#8E5364] block">نوع الخط</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(FONT_OPTIONS) as RafiqatHonorCardConfig['fontFamily'][]).map(fk => (
                        <button
                          key={fk}
                          type="button"
                          onClick={() => updateDesignDraft(c => ({ ...c, fontFamily: fk }))}
                          style={{ fontFamily: FONT_OPTIONS[fk].cssFont }}
                          className={`h-9 rounded-xl border text-xs font-bold cursor-pointer transition ${
                            config.fontFamily === fk ? 'bg-[#8E5364] text-white border-[#8E5364]' : 'bg-[#FAF7F5] text-stone-700 border-[#EAE0D8]'
                          }`}
                        >
                          {FONT_OPTIONS[fk].label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] font-bold text-stone-600 whitespace-nowrap">مقياس البطاقة:</span>
                      <input type="range" min={0.8} max={1.2} step={0.02} value={config.scale || 1} onChange={e => updateDesignDraft(c => ({ ...c, scale: Number(e.target.value) }))} className="flex-1 accent-[#8E5364]" />
                      <span className="font-mono text-[11px] font-bold text-[#8E5364] w-10 text-left">{Math.round((config.scale || 1) * 100)}%</span>
                    </div>
                  </div>

                  {/* تحكم كامل بكل الألوان (Hex + منتقي لوني) */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <span className="font-bold text-[#8E5364] block">تخصيص جميع الألوان</span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {COLOR_FIELDS.map(field => (
                        <div key={field.key} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#FAF7F5] border border-[#EAE0D8]">
                          <span className="text-[11px] font-bold text-stone-700 truncate">{field.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="text"
                              value={colors[field.key]}
                              onChange={e => handleUpdateColor(field.key, e.target.value)}
                              className="w-20 px-1.5 py-0.5 rounded-md bg-white border border-stone-200 font-mono text-[10px] text-center uppercase"
                            />
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(colors[field.key]) ? colors[field.key] : '#8E5364'}
                              onChange={e => handleUpdateColor(field.key, e.target.value)}
                              className="w-7 h-7 rounded-md border border-stone-200 cursor-pointer bg-white p-0.5"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {inspectorTab === 'layout' && (
                <>
                  <div className="space-y-2">
                    <label className="block font-bold text-[#8E5364]">اختيار عنصر للتحريك أو التكبير</label>
                    <select
                      value={selection?.kind === 'core' ? selection.key : selection?.kind === 'custom' ? `custom:${selection.id}` : ''}
                      onChange={e => {
                        const val = e.target.value;
                        if (!val) setSelection(null);
                        else if (val.startsWith('custom:')) setSelection({ kind: 'custom', id: val.replace('custom:', '') });
                        else setSelection({ kind: 'core', key: val as RafiqatCardElementKey });
                      }}
                      className="w-full h-9 px-3 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] font-bold text-stone-800"
                    >
                      <option value="">اضغطي على أي عنصر في البطاقة أو اختاريه هنا...</option>
                      {(Object.keys(CORE_ELEMENT_LABELS) as RafiqatCardElementKey[]).map(k => (
                        <option key={k} value={k}>{CORE_ELEMENT_LABELS[k]}</option>
                      ))}
                      {(config.customTexts || []).map(ct => (
                        <option key={ct.id} value={`custom:${ct.id}`}>نص مخصص: {ct.text.slice(0, 20)}</option>
                      ))}
                    </select>
                  </div>

                  {selection?.kind === 'core' && selectedCoreTransform && (
                    <div className="p-3 rounded-2xl bg-[#FAF7F5] border border-[#E5C9D0] space-y-2.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <strong className="text-[#8E5364] truncate">{CORE_ELEMENT_LABELS[selection.key]}</strong>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => resetElement(selection.key)} className="px-2 py-1 rounded-lg bg-white border border-stone-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer">
                            <RotateCcw className="w-3 h-3" />
                            <span>إعادة ضبط</span>
                          </button>
                          <button type="button" onClick={() => hideCoreElement(selection.key)} className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer">
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">أفقي X</span>
                        <input type="range" min={-200} max={200} value={selectedCoreTransform.x} onChange={e => updateTransform(selection.key, { x: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{selectedCoreTransform.x}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">عمودي Y</span>
                        <input type="range" min={-250} max={250} value={selectedCoreTransform.y} onChange={e => updateTransform(selection.key, { y: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{selectedCoreTransform.y}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">الحجم</span>
                        <input type="range" min={0.6} max={1.6} step={0.05} value={selectedCoreTransform.scale || 1} onChange={e => updateTransform(selection.key, { scale: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{Math.round((selectedCoreTransform.scale || 1) * 100)}%</span>
                      </div>
                      {selection.key !== 'logo' && selection.key !== 'heart' && (
                        <div className="flex items-center gap-2">
                          <span className="w-12 text-[11px] font-bold text-stone-600">الخط</span>
                          <input type="range" min={10} max={36} value={selectedCoreTransform.fontSize || 14} onChange={e => updateTransform(selection.key, { fontSize: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                          <span className="font-mono text-[11px] w-10 text-left">{selectedCoreTransform.fontSize || 14}px</span>
                        </div>
                      )}
                    </div>
                  )}

                  {selection?.kind === 'custom' && selectedCustomObj && (
                    <div className="p-3 rounded-2xl bg-[#FAF7F5] border border-[#E5C9D0] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <strong className="text-[#8E5364]">نص مخصص</strong>
                        <button type="button" onClick={() => deleteCustomText(selectedCustomObj.id)} className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer">
                          <Trash2 className="w-3 h-3" />
                          <span>حذف</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">أفقي X</span>
                        <input type="range" min={-200} max={200} value={selectedCustomObj.x} onChange={e => updateCustomText(selectedCustomObj.id, { x: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{selectedCustomObj.x}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">عمودي Y</span>
                        <input type="range" min={-250} max={250} value={selectedCustomObj.y} onChange={e => updateCustomText(selectedCustomObj.id, { y: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{selectedCustomObj.y}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-[11px] font-bold text-stone-600">الخط</span>
                        <input type="range" min={10} max={36} value={selectedCustomObj.fontSize} onChange={e => updateCustomText(selectedCustomObj.id, { fontSize: Number(e.target.value) })} className="flex-1 accent-[#8E5364]" />
                        <span className="font-mono text-[11px] w-10 text-left">{selectedCustomObj.fontSize}px</span>
                      </div>
                    </div>
                  )}

                  {(config.hiddenElementKeys || []).length > 0 && (
                    <div className="p-3 rounded-2xl bg-[#FAF7F5] border border-[#E2D5CC] space-y-2">
                      <div className="flex items-center justify-between">
                        <strong className="text-stone-700 text-[11px]">العناصر المخفية ({(config.hiddenElementKeys || []).length})</strong>
                        <button
                          type="button"
                          onClick={() => updateDesignDraft(prev => ({ ...prev, hiddenElementKeys: [] }))}
                          className="text-[10px] font-bold text-[#8E5364] hover:underline cursor-pointer"
                        >
                          إظهار الكل
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(config.hiddenElementKeys || []).map(k => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => restoreCoreElement(k)}
                            className="px-2 py-1 rounded-lg bg-white border border-[#E5C9D0] text-[#8E5364] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{CORE_ELEMENT_LABELS[k]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-stone-100 space-y-2">
                    <button
                      type="button"
                      onClick={() => updateDesignDraft(prev => ({ ...prev, transforms: {}, scale: 1 }))}
                      className="w-full h-9 rounded-xl bg-white hover:bg-stone-100 border border-[#E2D5CC] text-stone-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة ضبط جميع المواقع والأحجام</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetAllDesign}
                      className="w-full h-9 rounded-xl bg-[#FAF2F4] hover:bg-[#F3E2E7] border border-[#E5C9D0] text-[#8E5364] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة ضبط التصميم بالكامل</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
