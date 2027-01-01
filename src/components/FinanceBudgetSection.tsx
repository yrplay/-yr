import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Download,
  Save,
  RotateCcw,
  Calendar,
  TrendingUp,
  TrendingDown,
  Wallet,
  Layers,
  CheckCircle2,
  AlertCircle,
  Edit3,
  ArrowRight,
  Table2,
  BarChart3,
  Check,
  X
} from 'lucide-react';
import {
  Circle,
  FinanceBudgetCategory,
  FinanceBudgetConfig,
  FinanceBudgetLine,
  FinanceBudgetMonthEntry,
  InstitutionSettings,
  Student,
  StudentSubscription,
  Track,
  isMishkatTrack,
  isSaqaaTrack
} from '../types';
import { CANONICAL_HIJRI_MONTHS } from '../services/subscriptionMath';
import {
  FINANCE_CATEGORY_META,
  FINANCE_CATEGORY_ORDER,
  FinanceMonthYtdRow,
  FinanceTrackSummary,
  buildHijriMonthKey,
  computeLineAmountSar,
  computeTrackMonthRevenue,
  downloadFinanceCsv,
  ensureFinanceBudgetConfig,
  formatHijriMonthLabel,
  formatSar,
  getEffectiveMonthLines,
  parseHijriMonthKey,
  resolveCycleToMonthKey,
  resolveFinanceTrackKey,
  stripFinanceUndefinedDeep
} from '../utils/financeBudget';
import { RenderEntityIcon } from './CircleIconLibrary';

interface FinanceBudgetSectionProps {
  activeTrack: Track | null;
  tracks: Track[];
  circles: Circle[];
  students: Student[];
  studentSubscriptions: StudentSubscription[];
  settings: InstitutionSettings;
  defaultFee: number;
  currency: string;
  activeHijriYear: number;
  activeHijriMonthIndex: number;
  todayHijriDay: number;
  currentCycle: string;
  selectedCycleFilter: string;
  knownCustomCycles: string[];
  isPrivacyMode: boolean;
  onSelectTrack: (trackId: string | null) => void;
  onUpdateSettings: (
    next: Partial<InstitutionSettings>,
    silent?: boolean
  ) => Promise<{ cloudSynced: boolean; queuedOffline: boolean; error?: string }>;
}

export const FinanceBudgetSection: React.FC<FinanceBudgetSectionProps> = ({
  activeTrack,
  tracks,
  circles,
  students,
  studentSubscriptions,
  settings,
  defaultFee,
  currency,
  activeHijriYear,
  activeHijriMonthIndex,
  todayHijriDay,
  currentCycle,
  selectedCycleFilter,
  knownCustomCycles,
  isPrivacyMode,
  onSelectTrack,
  onUpdateSettings
}) => {
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const allActiveTracks = useMemo(
    () => (tracks || []).filter(t => t && !t.isArchived),
    [tracks]
  );

  // Scoped tracks strictly following the active context
  const scopedTracks = useMemo(
    () => (activeTrack ? [activeTrack] : allActiveTracks),
    [activeTrack, allActiveTracks]
  );

  const scopedTrackKeys = useMemo(
    () => scopedTracks.map(t => resolveFinanceTrackKey(t)),
    [scopedTracks]
  );

  const allActiveTrackKeys = useMemo(
    () => allActiveTracks.map(t => resolveFinanceTrackKey(t)),
    [allActiveTracks]
  );

  const trackByKey = useMemo(() => {
    const map = new Map<string, Track>();
    allActiveTracks.forEach(t => {
      map.set(resolveFinanceTrackKey(t), t);
    });
    return map;
  }, [allActiveTracks]);

  const activeMonthKey = useMemo(
    () => buildHijriMonthKey(activeHijriYear, activeHijriMonthIndex),
    [activeHijriYear, activeHijriMonthIndex]
  );

  const initialMonthKey = useMemo(() => {
    if (selectedCycleFilter && selectedCycleFilter !== 'all') {
      return resolveCycleToMonthKey(selectedCycleFilter, activeHijriYear, activeHijriMonthIndex);
    }
    if (currentCycle) {
      return resolveCycleToMonthKey(currentCycle, activeHijriYear, activeHijriMonthIndex);
    }
    return activeMonthKey;
  }, [selectedCycleFilter, currentCycle, activeHijriYear, activeHijriMonthIndex, activeMonthKey]);

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(initialMonthKey);
  const [subTab, setSubTab] = useState<'monthly' | 'annual'>('monthly');
  const [overviewTrackFilter, setOverviewTrackFilter] = useState<string>('all');
  const [editingRevenueTrackKey, setEditingRevenueTrackKey] = useState<string | null>(null);
  const [editingRevenueValue, setEditingRevenueValue] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [applyAsDefault, setApplyAsDefault] = useState(false);

  // Sync month selection when track changes
  useEffect(() => {
    setOverviewTrackFilter('all');
    setEditingRevenueTrackKey(null);
    if (selectedCycleFilter && selectedCycleFilter !== 'all') {
      setSelectedMonthKey(
        resolveCycleToMonthKey(selectedCycleFilter, activeHijriYear, activeHijriMonthIndex)
      );
    }
  }, [activeTrack?.id, selectedCycleFilter, activeHijriYear, activeHijriMonthIndex]);

  const baseConfig = useMemo(
    () => ensureFinanceBudgetConfig(settings?.financeBudget, allActiveTrackKeys, activeHijriYear),
    [settings?.financeBudget, allActiveTrackKeys, activeHijriYear]
  );

  const { hijriYear: selectedYear, monthIndex: selectedMonthIdx } = useMemo(
    () => parseHijriMonthKey(selectedMonthKey),
    [selectedMonthKey]
  );

  const selectedMonthLabel = useMemo(
    () => formatHijriMonthLabel(selectedYear, selectedMonthIdx),
    [selectedYear, selectedMonthIdx]
  );

  // Draft lines for the currently displayed month & scope (edited locally before saving to Firestore)
  const persistedScopedLines = useMemo(
    () => getEffectiveMonthLines(baseConfig, selectedMonthKey, scopedTrackKeys),
    [baseConfig, selectedMonthKey, scopedTrackKeys]
  );

  const [draftLines, setDraftLines] = useState<FinanceBudgetLine[]>(persistedScopedLines);
  const [draftRevenueOverrides, setDraftRevenueOverrides] = useState<Record<string, number>>(
    () => ({ ...(baseConfig.months?.[selectedMonthKey]?.revenueOverrides || {}) })
  );
  const [isDirty, setIsDirty] = useState(false);

  // Refresh local draft whenever persisted config, selected month, or active track changes (if not dirty)
  useEffect(() => {
    if (!isDirty) {
      setDraftLines(persistedScopedLines);
      setDraftRevenueOverrides({ ...(baseConfig.months?.[selectedMonthKey]?.revenueOverrides || {}) });
    }
  }, [persistedScopedLines, baseConfig.months, selectedMonthKey, isDirty]);

  // Reset dirty state cleanly when switching month or track context
  useEffect(() => {
    setIsDirty(false);
    setDraftLines(getEffectiveMonthLines(baseConfig, selectedMonthKey, scopedTrackKeys));
    setDraftRevenueOverrides({ ...(baseConfig.months?.[selectedMonthKey]?.revenueOverrides || {}) });
    setFeedback(null);
  }, [selectedMonthKey, activeTrack?.id]);

  // Build effective config preview incorporating local unsaved draft for live Excel-like recalculations
  const effectivePreviewConfig = useMemo<FinanceBudgetConfig>(() => {
    const existingEntry = baseConfig.months?.[selectedMonthKey];
    const otherTrackLines = getEffectiveMonthLines(
      baseConfig,
      selectedMonthKey,
      allActiveTrackKeys.filter(k => !scopedTrackKeys.includes(k))
    );
    const mergedMonthLines = [...otherTrackLines, ...draftLines];
    const mergedOverrides: Record<string, number> = {
      ...(existingEntry?.revenueOverrides || {})
    };
    scopedTrackKeys.forEach(tk => {
      if (Object.prototype.hasOwnProperty.call(draftRevenueOverrides, tk)) {
        mergedOverrides[tk] = draftRevenueOverrides[tk];
      } else {
        delete mergedOverrides[tk];
      }
    });

    return {
      ...baseConfig,
      months: {
        ...baseConfig.months,
        [selectedMonthKey]: {
          monthKey: selectedMonthKey,
          monthLabel: selectedMonthLabel,
          revenueOverrides: mergedOverrides,
          lines: mergedMonthLines,
          notes: existingEntry?.notes,
          updatedAt: new Date().toISOString()
        }
      }
    };
  }, [baseConfig, selectedMonthKey, selectedMonthLabel, allActiveTrackKeys, scopedTrackKeys, draftLines, draftRevenueOverrides]);

  // Compute all 12 Hijri months of the selected fiscal year (for YTD & annual table)
  const ytdRows = useMemo<FinanceMonthYtdRow[]>(() => {
    let cumulativeRevenue = 0;
    let cumulativeDeductions = 0;
    let cumulativeNet = 0;

    return CANONICAL_HIJRI_MONTHS.map((_, idx) => {
      const monthIndex = idx + 1;
      const mKey = buildHijriMonthKey(selectedYear, monthIndex);
      const mLabel = formatHijriMonthLabel(selectedYear, monthIndex);
      const mEntry = effectivePreviewConfig.months?.[mKey];
      const mLines = getEffectiveMonthLines(effectivePreviewConfig, mKey, scopedTrackKeys);

      let totalRevenue = 0;
      let totalDeductions = 0;
      const perTrack: Record<string, { revenue: number; deductions: number; net: number }> = {};

      scopedTracks.forEach(t => {
        const tk = resolveFinanceTrackKey(t);
        const revInfo = computeTrackMonthRevenue({
          track: t,
          monthKey: mKey,
          activeCycleLabel: currentCycle,
          activeMonthKey,
          students,
          circles,
          tracks: allActiveTracks,
          studentSubscriptions,
          settings,
          defaultFee,
          todayHijriDay,
          knownCustomCycles,
          revenueOverrides: mEntry?.revenueOverrides
        });
        const tLines = mLines.filter(l => l.trackKey === tk);
        const tDed = Math.round(
          tLines.reduce((sum, l) => sum + computeLineAmountSar(l, revInfo.amount), 0) * 100
        ) / 100;
        const tNet = Math.round((revInfo.amount - tDed) * 100) / 100;

        perTrack[tk] = { revenue: revInfo.amount, deductions: tDed, net: tNet };
        totalRevenue += revInfo.amount;
        totalDeductions += tDed;
      });

      totalRevenue = Math.round(totalRevenue * 100) / 100;
      totalDeductions = Math.round(totalDeductions * 100) / 100;
      const net = Math.round((totalRevenue - totalDeductions) * 100) / 100;

      cumulativeRevenue = Math.round((cumulativeRevenue + totalRevenue) * 100) / 100;
      cumulativeDeductions = Math.round((cumulativeDeductions + totalDeductions) * 100) / 100;
      cumulativeNet = Math.round((cumulativeNet + net) * 100) / 100;

      return {
        monthKey: mKey,
        monthIndex,
        monthLabel: mLabel,
        totalRevenue,
        totalDeductions,
        net,
        cumulativeRevenue,
        cumulativeDeductions,
        cumulativeNet,
        perTrack
      };
    });
  }, [
    selectedYear,
    effectivePreviewConfig,
    scopedTrackKeys,
    scopedTracks,
    currentCycle,
    activeMonthKey,
    students,
    circles,
    allActiveTracks,
    studentSubscriptions,
    settings,
    defaultFee,
    todayHijriDay,
    knownCustomCycles
  ]);

  const selectedMonthYtdRow = useMemo(
    () => ytdRows.find(r => r.monthKey === selectedMonthKey) || ytdRows[selectedMonthIdx - 1] || ytdRows[0],
    [ytdRows, selectedMonthKey, selectedMonthIdx]
  );

  // Per-track summaries for the selected month + YTD up to selected month
  const trackSummaries = useMemo<FinanceTrackSummary[]>(() => {
    const mEntry = effectivePreviewConfig.months?.[selectedMonthKey];
    const mLines = getEffectiveMonthLines(effectivePreviewConfig, selectedMonthKey, scopedTrackKeys);

    return scopedTracks.map(t => {
      const tk = resolveFinanceTrackKey(t);
      const revInfo = computeTrackMonthRevenue({
        track: t,
        monthKey: selectedMonthKey,
        activeCycleLabel: currentCycle,
        activeMonthKey,
        students,
        circles,
        tracks: allActiveTracks,
        studentSubscriptions,
        settings,
        defaultFee,
        todayHijriDay,
        knownCustomCycles,
        revenueOverrides: mEntry?.revenueOverrides
      });

      const byCategory: Record<FinanceBudgetCategory, number> = {
        supervisor: 0,
        teacher: 0,
        designer: 0,
        emergency: 0,
        personal: 0,
        custom: 0
      };

      const tLines = mLines.filter(l => l.trackKey === tk);
      let totalDeductions = 0;
      tLines.forEach(line => {
        const amt = computeLineAmountSar(line, revInfo.amount);
        totalDeductions += amt;
        byCategory[line.category] = Math.round(((byCategory[line.category] || 0) + amt) * 100) / 100;
      });
      totalDeductions = Math.round(totalDeductions * 100) / 100;

      // YTD up to selected month (inclusive)
      let ytdRevenue = 0;
      let ytdDeductions = 0;
      let ytdNet = 0;
      ytdRows.forEach(row => {
        if (row.monthIndex <= selectedMonthIdx) {
          const tp = row.perTrack[tk];
          if (tp) {
            ytdRevenue += tp.revenue;
            ytdDeductions += tp.deductions;
            ytdNet += tp.net;
          }
        }
      });

      return {
        trackId: t.id,
        trackKey: tk,
        trackName: t.name,
        revenue: revInfo.amount,
        liveRevenue: revInfo.liveAmount,
        revenueSource: revInfo.source,
        studentsCount: revInfo.studentsCount,
        totalDeductions,
        net: Math.round((revInfo.amount - totalDeductions) * 100) / 100,
        ytdRevenue: Math.round(ytdRevenue * 100) / 100,
        ytdDeductions: Math.round(ytdDeductions * 100) / 100,
        ytdNet: Math.round(ytdNet * 100) / 100,
        byCategory
      };
    });
  }, [
    effectivePreviewConfig,
    selectedMonthKey,
    selectedMonthIdx,
    scopedTrackKeys,
    scopedTracks,
    ytdRows,
    currentCycle,
    activeMonthKey,
    students,
    circles,
    allActiveTracks,
    studentSubscriptions,
    settings,
    defaultFee,
    todayHijriDay,
    knownCustomCycles
  ]);

  const trackSummaryByKey = useMemo(() => {
    const map = new Map<string, FinanceTrackSummary>();
    trackSummaries.forEach(s => map.set(s.trackKey, s));
    return map;
  }, [trackSummaries]);

  // Combined totals strictly within the active scope (All tracks in Overview, Mishkat only in Mishkat, Saqaa only in Saqaa)
  const totals = useMemo(() => {
    const revenue = Math.round(trackSummaries.reduce((s, t) => s + t.revenue, 0) * 100) / 100;
    const deductions = Math.round(trackSummaries.reduce((s, t) => s + t.totalDeductions, 0) * 100) / 100;
    const net = Math.round((revenue - deductions) * 100) / 100;
    const ytdRevenue = Math.round(trackSummaries.reduce((s, t) => s + t.ytdRevenue, 0) * 100) / 100;
    const ytdDeductions = Math.round(trackSummaries.reduce((s, t) => s + t.ytdDeductions, 0) * 100) / 100;
    const ytdNet = Math.round(trackSummaries.reduce((s, t) => s + t.ytdNet, 0) * 100) / 100;

    const byCategory: Record<FinanceBudgetCategory, number> = {
      supervisor: 0,
      teacher: 0,
      designer: 0,
      emergency: 0,
      personal: 0,
      custom: 0
    };
    trackSummaries.forEach(t => {
      FINANCE_CATEGORY_ORDER.forEach(cat => {
        byCategory[cat] = Math.round(((byCategory[cat] || 0) + (t.byCategory[cat] || 0)) * 100) / 100;
      });
    });

    return { revenue, deductions, net, ytdRevenue, ytdDeductions, ytdNet, byCategory };
  }, [trackSummaries]);

  const displayedLines = useMemo(() => {
    const base =
      !activeTrack && overviewTrackFilter !== 'all'
        ? draftLines.filter(l => l.trackKey === overviewTrackFilter)
        : draftLines;

    return [...base].sort((a, b) => {
      const catDiff =
        (FINANCE_CATEGORY_META[a.category]?.order ?? 99) -
        (FINANCE_CATEGORY_META[b.category]?.order ?? 99);
      if (catDiff !== 0) return catDiff;
      return a.trackKey.localeCompare(b.trackKey);
    });
  }, [draftLines, activeTrack, overviewTrackFilter]);

  const displayedSubtotal = useMemo(() => {
    return (
      Math.round(
        displayedLines.reduce((sum, line) => {
          const tRev = trackSummaryByKey.get(line.trackKey)?.revenue ?? 0;
          return sum + computeLineAmountSar(line, tRev);
        }, 0) * 100
      ) / 100
    );
  }, [displayedLines, trackSummaryByKey]);

  const handleUpdateLine = (id: string, patch: Partial<FinanceBudgetLine>) => {
    const now = new Date().toISOString();
    setDraftLines(prev =>
      prev.map(line => (line.id === id ? { ...line, ...patch, updatedAt: now } : line))
    );
    setIsDirty(true);
    setFeedback(null);
  };

  const handleDeleteLine = (id: string) => {
    setDraftLines(prev => prev.filter(line => line.id !== id));
    setIsDirty(true);
    setFeedback(null);
  };

  const handleAddLine = () => {
    const defaultTrackKey = activeTrack
      ? resolveFinanceTrackKey(activeTrack)
      : overviewTrackFilter !== 'all'
      ? overviewTrackFilter
      : scopedTrackKeys[0] || 'mishkat';
    const now = new Date().toISOString();
    const newLine: FinanceBudgetLine = {
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: '',
      category: 'custom',
      trackKey: defaultTrackKey,
      valueType: 'amount',
      value: 0,
      notes: '',
      isDefault: false,
      updatedAt: now
    };
    setDraftLines(prev => [...prev, newLine]);
    setIsDirty(true);
    setFeedback(null);
  };

  const handleSaveRevenueOverride = (trackKey: string) => {
    const num = Math.max(0, Number(editingRevenueValue));
    if (!Number.isFinite(num)) {
      setEditingRevenueTrackKey(null);
      return;
    }
    setDraftRevenueOverrides(prev => ({ ...prev, [trackKey]: Math.round(num * 100) / 100 }));
    setEditingRevenueTrackKey(null);
    setIsDirty(true);
    setFeedback(null);
  };

  const handleResetRevenueOverride = (trackKey: string) => {
    setDraftRevenueOverrides(prev => {
      const next = { ...prev };
      delete next[trackKey];
      return next;
    });
    setIsDirty(true);
    setFeedback(null);
  };

  const handleSaveBudget = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const now = new Date().toISOString();
      const existingEntry = baseConfig.months?.[selectedMonthKey];

      // Preserve untouched tracks' lines cleanly!
      const untouchedTrackLines = getEffectiveMonthLines(
        baseConfig,
        selectedMonthKey,
        allActiveTrackKeys.filter(k => !scopedTrackKeys.includes(k))
      );

      const cleanedDraftLines = draftLines.map(line => ({
        ...line,
        label: (line.label || '').trim() || FINANCE_CATEGORY_META[line.category]?.label || 'بند مخصص',
        value: Math.max(0, Number(line.value) || 0),
        updatedAt: now
      }));

      const nextMonthEntry: FinanceBudgetMonthEntry = {
        monthKey: selectedMonthKey,
        monthLabel: selectedMonthLabel,
        lines: [...untouchedTrackLines, ...cleanedDraftLines],
        revenueOverrides: (() => {
          const merged: Record<string, number> = { ...(existingEntry?.revenueOverrides || {}) };
          scopedTrackKeys.forEach(tk => {
            if (Object.prototype.hasOwnProperty.call(draftRevenueOverrides, tk)) {
              merged[tk] = draftRevenueOverrides[tk];
            } else {
              delete merged[tk];
            }
          });
          return merged;
        })(),
        notes: existingEntry?.notes,
        updatedAt: now
      };

      let nextDefaultLines = [...(baseConfig.defaultLines || [])];
      if (applyAsDefault) {
        const otherDefaults = nextDefaultLines.filter(l => !scopedTrackKeys.includes(l.trackKey));
        nextDefaultLines = [...otherDefaults, ...cleanedDraftLines];
      }

      const nextConfig: FinanceBudgetConfig = stripFinanceUndefinedDeep({
        defaultLines: nextDefaultLines,
        months: {
          ...(baseConfig.months || {}),
          [selectedMonthKey]: nextMonthEntry
        },
        fiscalYear: selectedYear,
        updatedAt: now
      });

      const res = await onUpdateSettings({ financeBudget: nextConfig }, true);
      if (res && res.cloudSynced) {
        setDraftLines(cleanedDraftLines);
        setIsDirty(false);
        setFeedback({ type: 'success', message: 'تم حفظ بيانات الإدارة المالية والميزانية بنجاح ✓' });
      } else if (res && res.queuedOffline) {
        setDraftLines(cleanedDraftLines);
        setIsDirty(false);
        setFeedback({
          type: 'success',
          message: 'تم الحفظ محلياً وسيتم التزامن سحابياً فور توفر الاتصال.'
        });
      } else {
        setFeedback({
          type: 'error',
          message: res?.error
            ? `تعذّر الحفظ في Firestore: ${res.error}`
            : 'تعذّر حفظ بيانات الميزانية سحابياً. حاولي مرة أخرى.'
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message ? `خطأ أثناء الحفظ: ${err.message}` : 'حدث خطأ غير متوقع أثناء الحفظ.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    const scopeTitle = activeTrack ? activeTrack.name : 'كافة المسارات (النظرة العامة)';
    const rows: Array<Array<string | number>> = [];
    rows.push(['التقرير المالي والميزانية', scopeTitle, selectedMonthLabel]);
    rows.push([]);
    rows.push(['الملخص المالي', 'المبلغ (' + currency + ')']);
    rows.push(['إجمالي الاشتراكات المحصّلة', totals.revenue]);
    rows.push(['إجمالي الاستقطاعات والمصروفات', totals.deductions]);
    rows.push(['صافي الشهر', totals.net]);
    rows.push([`التراكمي السنوي حتى ${selectedMonthLabel} (الاشتراكات)`, totals.ytdRevenue]);
    rows.push([`التراكمي السنوي حتى ${selectedMonthLabel} (الاستقطاعات)`, totals.ytdDeductions]);
    rows.push([`التراكمي السنوي حتى ${selectedMonthLabel} (الصافي)`, totals.ytdNet]);
    rows.push([]);

    if (!activeTrack) {
      rows.push(['تفصيل الميزانية حسب المسار']);
      rows.push(['المسار', 'الاشتراكات', 'الاستقطاعات', 'صافي الشهر', 'التراكمي السنوي حتى تاريخه']);
      trackSummaries.forEach(ts => {
        rows.push([ts.trackName, ts.revenue, ts.totalDeductions, ts.net, ts.ytdNet]);
      });
      rows.push([]);
    }

    rows.push(['بنود الاستقطاعات والمصروفات — ' + selectedMonthLabel]);
    rows.push(['المسار', 'البند', 'التصنيف', 'النوع', 'القيمة المدخلة', `المبلغ المحسوب (${currency})`, 'ملاحظات']);
    displayedLines.forEach(line => {
      const tInfo = trackSummaryByKey.get(line.trackKey);
      const tName = tInfo?.trackName || trackByKey.get(line.trackKey)?.name || line.trackKey;
      const calcSar = computeLineAmountSar(line, tInfo?.revenue ?? 0);
      rows.push([
        tName,
        line.label || FINANCE_CATEGORY_META[line.category]?.label || 'بند مخصص',
        FINANCE_CATEGORY_META[line.category]?.label || 'بند مخصص',
        line.valueType === 'percent' ? 'نسبة مئوية (%)' : `مبلغ ثابت (${currency})`,
        line.value,
        calcSar,
        line.notes || ''
      ]);
    });
    rows.push(['', '', '', '', 'إجمالي الاستقطاعات', displayedSubtotal, '']);
    rows.push([]);

    rows.push([`التراكمي السنوي الكامل لعام ${selectedYear}هـ`]);
    if (!activeTrack) {
      const trackHeaderCols = scopedTracks.flatMap(t => [`${t.name} - صافي`]);
      rows.push(['الشهر الهجري', 'إجمالي الاشتراكات', 'إجمالي الاستقطاعات', 'صافي الشهر', 'التراكمي حتى تاريخه', ...trackHeaderCols]);
      ytdRows.forEach(r => {
        const trackVals = scopedTracks.map(t => r.perTrack[resolveFinanceTrackKey(t)]?.net ?? 0);
        rows.push([r.monthLabel, r.totalRevenue, r.totalDeductions, r.net, r.cumulativeNet, ...trackVals]);
      });
    } else {
      rows.push(['الشهر الهجري', 'الاشتراكات', 'الاستقطاعات', 'صافي الشهر', 'التراكمي حتى تاريخه']);
      ytdRows.forEach(r => {
        rows.push([r.monthLabel, r.totalRevenue, r.totalDeductions, r.net, r.cumulativeNet]);
      });
    }

    const safeSlug = activeTrack
      ? isMishkatTrack(activeTrack)
        ? 'mishkat'
        : isSaqaaTrack(activeTrack)
        ? 'saqaa'
        : activeTrack.id
      : 'all-tracks';
    downloadFinanceCsv(`finance-budget-${safeSlug}-${selectedMonthKey}.csv`, rows);
  };

  const scopeBadgeLabel = activeTrack
    ? isMishkatTrack(activeTrack)
      ? 'نطاق معزول: مشكاة الغيم فقط'
      : isSaqaaTrack(activeTrack)
      ? 'نطاق معزول: سقاء الغيم فقط'
      : `نطاق معزول: ${activeTrack.name} فقط`
    : 'الواجهة العامة: كافة المسارات';

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {/* شريط التحكم العلوي: نطاق المسار + اختيار الشهر + تبديل العرض الشهري/السنوي + التصدير والحفظ */}
      <div className="bg-white dark:bg-stone-900 p-4 sm:p-5 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Wallet className="w-5 h-5 text-[#8E5364] shrink-0" />
              <h2 className="text-base sm:text-lg font-bold font-quran text-stone-900 dark:text-stone-100">
                {activeTrack
                  ? `الإدارة المالية والميزانية — ${activeTrack.name}`
                  : 'الإدارة المالية والميزانية (كافة المسارات)'}
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#FBF3EE] text-[#8E5364] border border-[#E5C9D0]">
                {scopeBadgeLabel}
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {activeTrack
                ? `حساب اشتراكات واستقطاعات وصافي وتراكمي سنوي خاص بـ ${activeTrack.name} فقط دون أي تداخل مع المسارات الأخرى.`
                : 'ملخص موحّد لاشتراكات واستقطاعات وصافي كافة المسارات مع تفصيل مستقل لكل مسار وتتبع التراكمي السنوي.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* اختيار الشهر الهجري */}
            <div className="bg-[#FAF7F5] dark:bg-stone-800 px-3 py-2 rounded-2xl border border-[#E2D5CC] dark:border-stone-700 flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-[#8E5364] shrink-0" />
              <select
                value={selectedMonthKey}
                onChange={e => setSelectedMonthKey(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#8E5364] dark:text-[#E8BDC8] outline-hidden cursor-pointer"
                aria-label="اختيار الشهر الهجري للميزانية"
              >
                {CANONICAL_HIJRI_MONTHS.map((mName, idx) => {
                  const key = buildHijriMonthKey(selectedYear, idx + 1);
                  return (
                    <option key={key} value={key} className="bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-100">
                      {mName} {selectedYear}هـ
                    </option>
                  );
                })}
              </select>
            </div>

            {/* تصدير CSV / Excel */}
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3 rounded-xl bg-white hover:bg-[#FAF7F5] text-stone-700 border border-[#E2D5CC] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
              title="تصدير ملف Excel / CSV شامل للميزانية"
            >
              <Download className="w-3.5 h-3.5 text-[#8E5364]" />
              <span>تصدير Excel</span>
            </button>

            {/* حفظ الميزانية */}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveBudget()}
              className={`h-9 px-4 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 ${
                isDirty
                  ? 'bg-[#8E5364] hover:bg-[#744251] text-white ring-2 ring-[#8E5364]/25'
                  : 'bg-[#9A5643] hover:bg-[#824635] text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'جاري الحفظ...' : isDirty ? 'حفظ التعديلات *' : 'حفظ الميزانية'}</span>
            </button>
          </div>
        </div>

        {/* التبديل بين الميزانية الشهرية والتراكمي السنوي */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#FAF7F5] dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700">
            <button
              type="button"
              onClick={() => setSubTab('monthly')}
              className={`h-8 px-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                subTab === 'monthly'
                  ? 'bg-[#8E5364] text-white shadow-2xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-[#8E5364]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>كشف ميزانية {selectedMonthLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('annual')}
              className={`h-8 px-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                subTab === 'annual'
                  ? 'bg-[#8E5364] text-white shadow-2xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-[#8E5364]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>التراكمي السنوي ({selectedYear}هـ)</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={applyAsDefault}
              onChange={e => setApplyAsDefault(e.target.checked)}
              className="accent-[#8E5364] rounded"
            />
            <span>اعتماد البنود عند الحفظ كافتراضي للأشهر القادمة</span>
          </label>
        </div>

        {/* رسالة نجاح أو خطأ واضحة */}
        {feedback && (
          <div
            role="alert"
            className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#EFF6F2] text-[#2D5A43] border-[#C6DFD2]'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="إغلاق الرسالة"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* بطاقات المؤشرات الرئيسية الأربع (تتبع النطاق النشط بدقة) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#2D5A43]" />
            <span>{activeTrack ? `اشتراكات ${activeTrack.name}` : 'إجمالي الاشتراكات (الكل)'}</span>
          </span>
          <p className={`text-xl font-bold font-mono text-[#2D5A43] mt-1.5 inline-block ${privacyBlur}`}>
            {formatSar(totals.revenue)} <span className="text-xs font-sans font-normal text-stone-500">{currency}</span>
          </p>
          <span className="block text-[10px] text-stone-400 mt-0.5">{selectedMonthLabel}</span>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1.5">
            <TrendingDown className="w-3.5 h-3.5 text-[#9A5643]" />
            <span>إجمالي الاستقطاعات</span>
          </span>
          <p className={`text-xl font-bold font-mono text-[#9A5643] mt-1.5 inline-block ${privacyBlur}`}>
            {formatSar(totals.deductions)} <span className="text-xs font-sans font-normal text-stone-500">{currency}</span>
          </p>
          <span className="block text-[10px] text-stone-400 mt-0.5">
            {totals.revenue > 0 ? `${Math.round((totals.deductions / totals.revenue) * 100)}% من الإيراد` : 'مشرفة، معلمة، مصممة، طوارئ، شخصية'}
          </span>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs">
          <span className="text-[11px] font-bold text-stone-500 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#8E5364]" />
            <span>صافي الشهر</span>
          </span>
          <p
            className={`text-xl font-bold font-mono mt-1.5 inline-block ${
              totals.net >= 0 ? 'text-[#2D5A43]' : 'text-rose-700'
            } ${privacyBlur}`}
          >
            {totals.net >= 0 ? '' : '-'}
            {formatSar(Math.abs(totals.net))}{' '}
            <span className="text-xs font-sans font-normal text-stone-500">{currency}</span>
          </p>
          <span className="block text-[10px] text-stone-400 mt-0.5">بعد جميع الاستقطاعات</span>
        </div>

        <div className="bg-[#FAF7F5] dark:bg-stone-800/80 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-700 shadow-2xs">
          <span className="text-[11px] font-bold text-[#722F37] dark:text-[#E8BDC8] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#8E5364]" />
            <span>التراكمي السنوي حتى تاريخه</span>
          </span>
          <p
            className={`text-xl font-bold font-mono mt-1.5 inline-block ${
              totals.ytdNet >= 0 ? 'text-[#8E5364] dark:text-[#E8BDC8]' : 'text-rose-700'
            } ${privacyBlur}`}
          >
            {totals.ytdNet >= 0 ? '' : '-'}
            {formatSar(Math.abs(totals.ytdNet))}{' '}
            <span className="text-xs font-sans font-normal text-stone-500">{currency}</span>
          </p>
          <span className="block text-[10px] text-stone-500 mt-0.5">
            من محرم حتى {selectedMonthLabel}
          </span>
        </div>
      </div>

      {/* تفصيل الميزانية حسب المسار (يظهر حصراً في الواجهة العامة / خارج مسار محدد) */}
      {!activeTrack && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8E5364]" />
              <span>تفصيل الميزانية لكل مسار مستقل</span>
            </h3>
            <span className="text-[11px] text-stone-500">
              {trackSummaries.length} مسارات معتمدة
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {trackSummaries.map(ts => {
              const trackObj = trackByKey.get(ts.trackKey);
              const isEditingThisRev = editingRevenueTrackKey === ts.trackKey;
              return (
                <div
                  key={ts.trackId}
                  className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC] flex items-center justify-center shrink-0">
                        {trackObj ? (
                          <RenderEntityIcon icon={trackObj.icon} className="text-lg" sproutClassName="w-5 h-5 text-[#9A5643]" />
                        ) : (
                          <Wallet className="w-4 h-4 text-[#8E5364]" />
                        )}
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-stone-900 dark:text-stone-100">{ts.trackName}</h4>
                        <span className="text-[10px] text-stone-500">
                          {ts.revenueSource === 'override'
                            ? 'قيمة اشتراكات معدّلة يدوياً'
                            : ts.revenueSource === 'archived_batch'
                            ? 'من سجل الدفعة المؤرشفة'
                            : 'مزامنة تلقائية من الاشتراكات المحصّلة'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectTrack(ts.trackId)}
                      className="px-2.5 py-1 rounded-xl bg-[#FBF3EE] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E5C9D0] text-[10px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <span>عزل المسار</span>
                      <ArrowRight className="w-3 h-3 rotate-180" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-[#EFF6F2] dark:bg-emerald-950/20 border border-[#D4E7DD] dark:border-emerald-900/40">
                      <span className="block text-[9px] font-bold text-[#2D5A43]">الاشتراكات</span>
                      {isEditingThisRev ? (
                        <div className="flex items-center justify-center gap-1 mt-1">
                          <input
                            type="number"
                            min={0}
                            autoFocus
                            value={editingRevenueValue}
                            onChange={e => setEditingRevenueValue(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleSaveRevenueOverride(ts.trackKey);
                              if (e.key === 'Escape') setEditingRevenueTrackKey(null);
                            }}
                            className="w-16 px-1 py-0.5 bg-white border border-[#2D5A43] rounded text-[11px] font-mono font-bold text-center"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRevenueOverride(ts.trackKey)}
                            className="p-0.5 bg-[#2D5A43] text-white rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRevenueTrackKey(ts.trackKey);
                            setEditingRevenueValue(String(ts.revenue));
                          }}
                          title="انقري لتعديل مبلغ اشتراكات المسار يدوياً لهذا الشهر"
                          className={`mt-0.5 font-mono font-bold text-xs text-[#2D5A43] hover:underline cursor-pointer ${privacyBlur}`}
                        >
                          {formatSar(ts.revenue)}
                        </button>
                      )}
                      {ts.revenueSource === 'override' && !isEditingThisRev && (
                        <button
                          type="button"
                          onClick={() => handleResetRevenueOverride(ts.trackKey)}
                          className="block mx-auto text-[9px] text-stone-500 hover:text-[#9A5643] underline mt-0.5 cursor-pointer"
                        >
                          إعادة تلقائي
                        </button>
                      )}
                    </div>

                    <div className="p-2 rounded-xl bg-[#FDF6F2] dark:bg-stone-800 border border-[#ECDAD0] dark:border-stone-700">
                      <span className="block text-[9px] font-bold text-[#9A5643]">الاستقطاعات</span>
                      <span className={`block mt-0.5 font-mono font-bold text-xs text-[#9A5643] ${privacyBlur}`}>
                        {formatSar(ts.totalDeductions)}
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-[#FAF7F5] dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700">
                      <span className="block text-[9px] font-bold text-stone-600 dark:text-stone-300">صافي الشهر</span>
                      <span
                        className={`block mt-0.5 font-mono font-bold text-xs ${
                          ts.net >= 0 ? 'text-[#2D5A43]' : 'text-rose-700'
                        } ${privacyBlur}`}
                      >
                        {formatSar(ts.net)}
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-[#FBF3EE] dark:bg-stone-800 border border-[#E5C9D0] dark:border-stone-700">
                      <span className="block text-[9px] font-bold text-[#8E5364]">التراكمي YTD</span>
                      <span
                        className={`block mt-0.5 font-mono font-bold text-xs ${
                          ts.ytdNet >= 0 ? 'text-[#8E5364]' : 'text-rose-700'
                        } ${privacyBlur}`}
                      >
                        {formatSar(ts.ytdNet)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* عند الدخول لمسار محدد: شريط صغير يتيح تعديل/مزامنة مبلغ اشتراكات المسار لهذا الشهر */}
      {activeTrack && trackSummaries[0] && (
        <div className="bg-[#FAF7F5] dark:bg-stone-800/70 px-4 py-3 rounded-2xl border border-[#E2D5CC] dark:border-stone-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-stone-700 dark:text-stone-200">
              أساس حساب اشتراكات {activeTrack.name} لشهر {selectedMonthLabel}:
            </span>
            {editingRevenueTrackKey === trackSummaries[0].trackKey ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  autoFocus
                  value={editingRevenueValue}
                  onChange={e => setEditingRevenueValue(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleSaveRevenueOverride(trackSummaries[0].trackKey);
                    if (e.key === 'Escape') setEditingRevenueTrackKey(null);
                  }}
                  className="w-24 px-2 py-1 bg-white border border-[#8E5364] rounded-lg font-mono font-bold text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleSaveRevenueOverride(trackSummaries[0].trackKey)}
                  className="p-1 bg-[#2D5A43] text-white rounded-lg cursor-pointer"
                  title="اعتماد"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingRevenueTrackKey(null)}
                  className="p-1 bg-stone-200 text-stone-600 rounded-lg cursor-pointer"
                  title="إلغاء"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <strong className={`font-mono text-[#2D5A43] ${privacyBlur}`}>
                {formatSar(trackSummaries[0].revenue)} {currency}
              </strong>
            )}
            <span className="text-[10px] px-2 py-0.5 rounded-lg bg-white border border-[#E2D5CC] text-stone-600 font-bold">
              {trackSummaries[0].revenueSource === 'override'
                ? 'تعديل يدوي'
                : trackSummaries[0].revenueSource === 'archived_batch'
                ? 'دفعة مؤرشفة'
                : 'مزامنة مباشرة'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {trackSummaries[0].revenueSource === 'override' && (
              <button
                type="button"
                onClick={() => handleResetRevenueOverride(trackSummaries[0].trackKey)}
                className="text-[11px] font-bold text-[#9A5643] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>العودة للمزامنة التلقائية ({formatSar(trackSummaries[0].liveRevenue)} {currency})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingRevenueTrackKey(trackSummaries[0].trackKey);
                setEditingRevenueValue(String(trackSummaries[0].revenue));
              }}
              className="px-2.5 py-1 rounded-xl bg-white hover:bg-[#FBF3EE] border border-[#E2D5CC] text-[#8E5364] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>تعديل يدوي</span>
            </button>
          </div>
        </div>
      )}

      {/* ملخص الاستقطاعات حسب التصنيفات الخمسة الأساسية */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {FINANCE_CATEGORY_ORDER.map(cat => {
          const meta = FINANCE_CATEGORY_META[cat];
          const val = totals.byCategory[cat] || 0;
          if (cat === 'custom' && val === 0 && !displayedLines.some(l => l.category === 'custom')) {
            return null;
          }
          return (
            <div
              key={cat}
              className="bg-white dark:bg-stone-900 px-3 py-2.5 rounded-2xl border border-[#E2D5CC] dark:border-stone-800 shadow-2xs"
            >
              <span className="block text-[10px] font-bold text-stone-500">{meta.label}</span>
              <span className={`block font-mono font-bold text-sm text-stone-800 dark:text-stone-100 mt-0.5 ${privacyBlur}`}>
                {formatSar(val)} <span className="text-[10px] font-sans font-normal text-stone-400">{currency}</span>
              </span>
            </div>
          );
        })}
      </div>

      {/* العرض الشهري: جدول Excel تفاعلي قابل للتعديل المباشر */}
      {subTab === 'monthly' ? (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 overflow-hidden shadow-xs">
          <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Table2 className="w-4 h-4 text-[#8E5364]" />
                <span>جدول الاستقطاعات والمصروفات — {selectedMonthLabel}</span>
              </h3>
              <p className="text-[11px] text-stone-500">
                عدّلي كل صف مباشرة كمبلغ ثابت ({currency}) أو نسبة مئوية (%) من اشتراكات المسار، ثم اضغطي حفظ الميزانية.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!activeTrack && (
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#FAF7F5] border border-[#E2D5CC]">
                  <button
                    type="button"
                    onClick={() => setOverviewTrackFilter('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                      overviewTrackFilter === 'all'
                        ? 'bg-[#8E5364] text-white'
                        : 'text-stone-600 hover:text-[#8E5364]'
                    }`}
                  >
                    الكل
                  </button>
                  {allActiveTracks.map(t => {
                    const tk = resolveFinanceTrackKey(t);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setOverviewTrackFilter(tk)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          overviewTrackFilter === tk
                            ? 'bg-[#8E5364] text-white'
                            : 'text-stone-600 hover:text-[#8E5364]'
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleAddLine}
                className="h-9 px-3.5 rounded-xl bg-[#FBF3EE] hover:bg-[#8E5364] text-[#8E5364] hover:text-white border border-[#E5C9D0] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بند</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead className="bg-[#FAF7F5] dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold border-b border-[#E2D5CC] dark:border-stone-700">
                <tr>
                  <th className="p-3 w-10 text-center">#</th>
                  {!activeTrack && <th className="p-3 min-w-[140px]">المسار</th>}
                  <th className="p-3 min-w-[180px]">البند</th>
                  <th className="p-3 min-w-[130px]">التصنيف</th>
                  <th className="p-3 min-w-[110px] text-center">النوع</th>
                  <th className="p-3 min-w-[115px]">القيمة</th>
                  <th className="p-3 min-w-[120px]">المحسوب ({currency})</th>
                  <th className="p-3 min-w-[170px]">ملاحظات</th>
                  <th className="p-3 w-14 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {displayedLines.map((line, idx) => {
                  const tInfo = trackSummaryByKey.get(line.trackKey);
                  const trackRev = tInfo?.revenue ?? 0;
                  const computedSar = computeLineAmountSar(line, trackRev);

                  return (
                    <tr
                      key={line.id}
                      className="hover:bg-[#FCFAF8] dark:hover:bg-stone-800/40 transition"
                    >
                      <td className="p-2.5 text-center font-mono text-stone-400">{idx + 1}</td>

                      {!activeTrack && (
                        <td className="p-2.5">
                          <select
                            value={line.trackKey}
                            onChange={e => handleUpdateLine(line.id, { trackKey: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg bg-[#FAF7F5] dark:bg-stone-800 border border-[#E2D5CC] dark:border-stone-700 text-[11px] font-bold text-[#722F37] dark:text-[#E8BDC8] outline-hidden focus:border-[#8E5364] cursor-pointer"
                            aria-label="المسار"
                          >
                            {allActiveTracks.map(t => (
                              <option key={t.id} value={resolveFinanceTrackKey(t)}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}

                      <td className="p-2.5">
                        <input
                          type="text"
                          value={line.label}
                          placeholder="اسم البند (مثال: مشرفة)"
                          onChange={e => handleUpdateLine(line.id, { label: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-800 dark:text-stone-100 outline-hidden focus:border-[#8E5364]"
                        />
                      </td>

                      <td className="p-2.5">
                        <select
                          value={line.category}
                          onChange={e =>
                            handleUpdateLine(line.id, {
                              category: e.target.value as FinanceBudgetCategory
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] font-bold text-stone-700 dark:text-stone-200 outline-hidden focus:border-[#8E5364] cursor-pointer"
                          aria-label="تصنيف البند"
                        >
                          {FINANCE_CATEGORY_ORDER.map(cat => (
                            <option key={cat} value={cat}>
                              {FINANCE_CATEGORY_META[cat].label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="p-2.5 text-center">
                        <div className="inline-flex rounded-lg border border-[#E2D5CC] overflow-hidden bg-[#FAF7F5]">
                          <button
                            type="button"
                            onClick={() => handleUpdateLine(line.id, { valueType: 'amount' })}
                            className={`px-2 py-1 text-[10px] font-bold cursor-pointer transition ${
                              line.valueType === 'amount'
                                ? 'bg-[#8E5364] text-white'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            {currency}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateLine(line.id, { valueType: 'percent' })}
                            className={`px-2 py-1 text-[10px] font-bold cursor-pointer transition ${
                              line.valueType === 'percent'
                                ? 'bg-[#8E5364] text-white'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            %
                          </button>
                        </div>
                      </td>

                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          max={line.valueType === 'percent' ? 100 : undefined}
                          step="any"
                          value={line.value}
                          onChange={e =>
                            handleUpdateLine(line.id, {
                              value: Math.max(0, Number(e.target.value) || 0)
                            })
                          }
                          className={`w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-mono font-bold text-xs text-stone-900 dark:text-stone-100 outline-hidden focus:border-[#8E5364] tabular-nums ${privacyBlur}`}
                        />
                      </td>

                      <td className="p-2.5 font-mono font-bold text-[#9A5643] whitespace-nowrap">
                        <span className={privacyBlur}>
                          {formatSar(computedSar)} {currency}
                        </span>
                        {line.valueType === 'percent' && (
                          <span className={`block text-[9px] font-sans font-normal text-stone-400 ${privacyBlur}`}>
                            {line.value}% من {formatSar(trackRev)}
                          </span>
                        )}
                      </td>

                      <td className="p-2.5">
                        <input
                          type="text"
                          value={line.notes || ''}
                          placeholder="ملاحظة اختيارية..."
                          onChange={e => handleUpdateLine(line.id, { notes: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-600 dark:text-stone-300 outline-hidden focus:border-[#8E5364]"
                        />
                      </td>

                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteLine(line.id)}
                          title="حذف البند"
                          aria-label="حذف البند"
                          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {displayedLines.length === 0 && (
                  <tr>
                    <td colSpan={activeTrack ? 8 : 9} className="p-8 text-center text-stone-400 text-xs">
                      لا توجد بنود استقطاع مسجلة لهذا النطاق. اضغطي «+ إضافة بند» للبدء.
                    </td>
                  </tr>
                )}
              </tbody>

              {/* صفوف المجاميع النهائية وصافي الشهر */}
              <tfoot className="bg-[#FAF7F5] dark:bg-stone-800 border-t-2 border-[#E2D5CC] dark:border-stone-700 text-xs font-bold">
                <tr>
                  <td colSpan={activeTrack ? 5 : 6} className="p-3 text-stone-700 dark:text-stone-200">
                    إجمالي الاستقطاعات ({!activeTrack && overviewTrackFilter !== 'all' ? trackByKey.get(overviewTrackFilter)?.name : scopeBadgeLabel})
                  </td>
                  <td className={`p-3 font-mono text-[#9A5643] whitespace-nowrap ${privacyBlur}`}>
                    {formatSar(displayedSubtotal)} {currency}
                  </td>
                  <td colSpan={2} className="p-3 text-[11px] text-stone-500 font-normal">
                    {!activeTrack && overviewTrackFilter === 'all'
                      ? 'يشمل كافة المسارات النشطة'
                      : 'يُخصم من اشتراكات المسار المحدد فقط'}
                  </td>
                </tr>
                <tr className="bg-[#FBF3EE] dark:bg-stone-800/90 border-t border-[#E5C9D0] dark:border-stone-700">
                  <td colSpan={activeTrack ? 5 : 6} className="p-3.5 text-[#722F37] dark:text-[#E8BDC8]">
                    صافي الشهر ({selectedMonthLabel}) — {activeTrack ? activeTrack.name : 'كافة المسارات'}
                  </td>
                  <td
                    className={`p-3.5 font-mono text-sm whitespace-nowrap ${
                      totals.net >= 0 ? 'text-[#2D5A43]' : 'text-rose-700'
                    } ${privacyBlur}`}
                  >
                    {totals.net >= 0 ? '' : '-'}
                    {formatSar(Math.abs(totals.net))} {currency}
                  </td>
                  <td colSpan={2} className={`p-3.5 text-[11px] text-[#8E5364] ${privacyBlur}`}>
                    التراكمي السنوي حتى {selectedMonthLabel}:{' '}
                    <strong className="font-mono">
                      {formatSar(totals.ytdNet)} {currency}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        /* العرض السنوي التراكمي (12 شهراً هجرياً) */
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-[#E2D5CC] dark:border-stone-800 overflow-hidden shadow-xs">
          <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#8E5364]" />
                <span>
                  كشف التراكمي السنوي لعام {selectedYear}هـ — {activeTrack ? activeTrack.name : 'كافة المسارات'}
                </span>
              </h3>
              <p className="text-[11px] text-stone-500 mt-0.5">
                انقري على أي شهر للانتقال مباشرة إلى جدول التعديل الشهري الخاص به.
              </p>
            </div>
            <span className={`text-xs font-bold text-[#8E5364] bg-[#FBF3EE] border border-[#E5C9D0] px-3 py-1 rounded-xl ${privacyBlur}`}>
              صافي العام حتى {selectedMonthLabel}: {formatSar(selectedMonthYtdRow?.cumulativeNet ?? 0)} {currency}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead className="bg-[#FAF7F5] dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold border-b border-[#E2D5CC] dark:border-stone-700">
                <tr>
                  <th className="p-3.5">الشهر الهجري</th>
                  <th className="p-3.5">الاشتراكات</th>
                  <th className="p-3.5">الاستقطاعات</th>
                  <th className="p-3.5">صافي الشهر</th>
                  <th className="p-3.5">التراكمي حتى تاريخه</th>
                  {!activeTrack &&
                    scopedTracks.map(t => (
                      <th key={t.id} className="p-3.5 text-[#722F37]">
                        صافي {t.name}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {ytdRows.map(row => {
                  const isCurrent = row.monthKey === selectedMonthKey;
                  return (
                    <tr
                      key={row.monthKey}
                      onClick={() => {
                        setSelectedMonthKey(row.monthKey);
                        setSubTab('monthly');
                      }}
                      className={`cursor-pointer transition ${
                        isCurrent
                          ? 'bg-[#FBF3EE] dark:bg-stone-800/80 font-bold'
                          : 'hover:bg-[#FCFAF8] dark:hover:bg-stone-800/30'
                      }`}
                    >
                      <td className="p-3.5 font-bold text-stone-800 dark:text-stone-100 whitespace-nowrap">
                        {row.monthLabel}
                        {isCurrent && (
                          <span className="mr-2 px-1.5 py-0.5 rounded bg-[#8E5364] text-white text-[9px]">
                            المحدد
                          </span>
                        )}
                      </td>
                      <td className={`p-3.5 font-mono text-[#2D5A43] ${privacyBlur}`}>
                        {formatSar(row.totalRevenue)} {currency}
                      </td>
                      <td className={`p-3.5 font-mono text-[#9A5643] ${privacyBlur}`}>
                        {formatSar(row.totalDeductions)} {currency}
                      </td>
                      <td
                        className={`p-3.5 font-mono font-bold ${
                          row.net >= 0 ? 'text-[#2D5A43]' : 'text-rose-700'
                        } ${privacyBlur}`}
                      >
                        {formatSar(row.net)} {currency}
                      </td>
                      <td
                        className={`p-3.5 font-mono font-bold ${
                          row.cumulativeNet >= 0 ? 'text-[#8E5364]' : 'text-rose-700'
                        } ${privacyBlur}`}
                      >
                        {formatSar(row.cumulativeNet)} {currency}
                      </td>
                      {!activeTrack &&
                        scopedTracks.map(t => {
                          const tk = resolveFinanceTrackKey(t);
                          const val = row.perTrack[tk]?.net ?? 0;
                          return (
                            <td
                              key={t.id}
                              className={`p-3.5 font-mono ${
                                val >= 0 ? 'text-stone-700 dark:text-stone-200' : 'text-rose-700'
                              } ${privacyBlur}`}
                            >
                              {formatSar(val)}
                            </td>
                          );
                        })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
