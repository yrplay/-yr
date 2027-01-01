import {
  Circle,
  FinanceBudgetCategory,
  FinanceBudgetConfig,
  FinanceBudgetLine,
  FinanceBudgetMonthEntry,
  InstitutionSettings,
  MishkatBatchRecord,
  Student,
  StudentSubscription,
  Track,
  deduplicateStudentsByName,
  isMishkatBatchArchivedStudent,
  isMishkatTrack,
  isSaqaaTrack,
  isStudentEffectivelyArchived
} from '../types';
import {
  CANONICAL_HIJRI_MONTHS,
  HIJRI_MONTH_VARIANTS,
  calculateSubscriptionStats,
  formatMishkatCycleLabel,
  parseHijriCycle,
  resolveMishkatCycleFee,
  resolveTrackSubscriptionFee,
  toWesternDigits
} from '../services/subscriptionMath';
import { resolveStudentTrackId } from '../services/trackScope';

const LOCAL_FINANCE_BUDGET_KEY = 'ghaym_finance_budget_v1';

export const FINANCE_CATEGORY_META: Record<
  FinanceBudgetCategory,
  { label: string; shortLabel: string; badgeClass: string; order: number }
> = {
  supervisor: {
    label: 'مشرفة',
    shortLabel: 'مشرفة',
    badgeClass: 'bg-[#FBF3EE] text-[#8E5364] border-[#E5C9D0]',
    order: 1
  },
  teacher: {
    label: 'معلمة',
    shortLabel: 'معلمة',
    badgeClass: 'bg-[#F5F1ED] text-[#6B4E3D] border-[#DFD3C8]',
    order: 2
  },
  designer: {
    label: 'مصممة',
    shortLabel: 'مصممة',
    badgeClass: 'bg-[#F8F2F5] text-[#7D4B63] border-[#E4CFD9]',
    order: 3
  },
  emergency: {
    label: 'صندوق الطوارئ',
    shortLabel: 'طوارئ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    order: 4
  },
  personal: {
    label: 'مصروفات شخصية',
    shortLabel: 'شخصية',
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
    order: 5
  },
  custom: {
    label: 'بند مخصص',
    shortLabel: 'مخصص',
    badgeClass: 'bg-[#FDF6F2] text-[#9A5643] border-[#E5C3B3]',
    order: 6
  }
};

export const FINANCE_CATEGORY_ORDER: FinanceBudgetCategory[] = [
  'supervisor',
  'teacher',
  'designer',
  'emergency',
  'personal',
  'custom'
];

export const resolveFinanceTrackKey = (
  track: Pick<Track, 'id' | 'name' | 'code' | 'isCohortMode'> | null | undefined
): string => {
  if (!track) return 'general';
  if (isSaqaaTrack(track)) return 'saqaa';
  if (isMishkatTrack(track)) return 'mishkat';
  return track.id;
};

export const buildHijriMonthKey = (hijriYear: number, monthIndex: number): string => {
  const safeYear = hijriYear >= 1300 ? hijriYear : 1448;
  const safeMonth = Math.min(12, Math.max(1, Math.round(monthIndex) || 1));
  return `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
};

export const formatHijriMonthLabel = (hijriYear: number, monthIndex: number): string => {
  const safeMonth = Math.min(12, Math.max(1, Math.round(monthIndex) || 1));
  return `${CANONICAL_HIJRI_MONTHS[safeMonth - 1]} ${hijriYear}هـ`;
};

export const parseHijriMonthKey = (monthKey: string): { hijriYear: number; monthIndex: number } => {
  const m = /^(\d{4})-(\d{1,2})$/.exec((monthKey || '').trim());
  if (!m) return { hijriYear: 1448, monthIndex: 7 };
  return {
    hijriYear: Number(m[1]) || 1448,
    monthIndex: Math.min(12, Math.max(1, Number(m[2]) || 1))
  };
};

/** Maps a canonical or custom Hijri cycle string (e.g. "من ١٥ رجب إلى ١٥ شعبان ١٤٤٨هـ") to its starting Hijri month key. */
export const resolveCycleToMonthKey = (
  rawCycle: string | undefined | null,
  fallbackHijriYear = 1448,
  fallbackMonthIndex = 7
): string => {
  const trimmed = toWesternDigits(rawCycle || '').trim();
  if (!trimmed) return buildHijriMonthKey(fallbackHijriYear, fallbackMonthIndex);

  const canonical = parseHijriCycle(trimmed, fallbackHijriYear);
  if (canonical) {
    return buildHijriMonthKey(canonical.hijriYear, canonical.monthIndex);
  }

  // Custom span like "الدفعة الأولى: من 17 رجب إلى 15 شعبان 1448 هـ" -> pick earliest mentioned month (start month)
  const matches: Array<{ pos: number; index: number }> = [];
  for (const entry of HIJRI_MONTH_VARIANTS) {
    for (const pattern of entry.patterns) {
      const idx = trimmed.indexOf(pattern);
      if (idx >= 0) {
        matches.push({ pos: idx, index: entry.index });
        break;
      }
    }
  }
  const yearMatch = trimmed.match(/\b(1[345]\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : fallbackHijriYear;
  if (matches.length > 0) {
    matches.sort((a, b) => a.pos - b.pos);
    return buildHijriMonthKey(year, matches[0].index);
  }
  return buildHijriMonthKey(year, fallbackMonthIndex);
};

export const buildDefaultLinesForTrack = (trackKey: string): FinanceBudgetLine[] => {
  const now = new Date().toISOString();
  const base: Array<{ category: FinanceBudgetCategory; label: string }> = [
    { category: 'supervisor', label: 'مشرفة' },
    { category: 'teacher', label: 'معلمة' },
    { category: 'designer', label: 'مصممة' },
    { category: 'emergency', label: 'صندوق الطوارئ' },
    { category: 'personal', label: 'مصروفات شخصية' }
  ];
  return base.map(item => ({
    id: `def-${trackKey}-${item.category}`,
    label: item.label,
    category: item.category,
    trackKey,
    valueType: 'amount',
    value: 0,
    isDefault: true,
    updatedAt: now
  }));
};

export const ensureFinanceBudgetConfig = (
  existing: FinanceBudgetConfig | undefined | null,
  activeTrackKeys: string[],
  fiscalYear = 1448
): FinanceBudgetConfig => {
  const now = new Date().toISOString();
  const normalizedKeys = Array.from(new Set(activeTrackKeys.filter(Boolean)));
  const existingDefaults = Array.isArray(existing?.defaultLines) ? existing!.defaultLines : [];
  const nextDefaultLines = [...existingDefaults];

  normalizedKeys.forEach(tk => {
    const hasAnyForTrack = nextDefaultLines.some(line => line.trackKey === tk);
    if (!hasAnyForTrack) {
      nextDefaultLines.push(...buildDefaultLinesForTrack(tk));
    }
  });

  return {
    defaultLines: nextDefaultLines,
    months: existing?.months && typeof existing.months === 'object' ? { ...existing.months } : {},
    fiscalYear: existing?.fiscalYear || fiscalYear,
    updatedAt: existing?.updatedAt || now
  };
};

export const getEffectiveMonthLines = (
  config: FinanceBudgetConfig,
  monthKey: string,
  trackKeys: string[]
): FinanceBudgetLine[] => {
  const entry = config.months?.[monthKey];
  const baseLines =
    entry?.lines && Array.isArray(entry.lines) && entry.lines.length > 0
      ? entry.lines
      : config.defaultLines || [];

  const result = [...baseLines];
  const allowed = new Set(trackKeys);

  // Guarantee every active track has at least its default lines in this view when no custom month lines exist for it
  trackKeys.forEach(tk => {
    if (!entry?.lines || entry.lines.length === 0) {
      const hasTrack = result.some(l => l.trackKey === tk);
      if (!hasTrack) {
        result.push(...buildDefaultLinesForTrack(tk));
      }
    }
  });

  return result.filter(line => allowed.has(line.trackKey));
};

export const computeLineAmountSar = (
  line: Pick<FinanceBudgetLine, 'valueType' | 'value'>,
  trackRevenue: number
): number => {
  const raw = Number(line.value) || 0;
  if (raw <= 0) return 0;
  if (line.valueType === 'percent') {
    const pct = Math.min(100, Math.max(0, raw));
    return Math.round(((trackRevenue * pct) / 100) * 100) / 100;
  }
  return Math.round(raw * 100) / 100;
};

export interface TrackMonthRevenueResult {
  trackId: string;
  trackKey: string;
  trackName: string;
  liveAmount: number;
  amount: number;
  source: 'override' | 'live_subscriptions' | 'archived_batch' | 'none';
  studentsCount: number;
}

export const computeTrackMonthRevenue = (params: {
  track: Track;
  monthKey: string;
  activeCycleLabel: string;
  activeMonthKey: string;
  students: Student[];
  circles: Circle[];
  tracks: Track[];
  studentSubscriptions: StudentSubscription[];
  settings: InstitutionSettings;
  defaultFee: number;
  todayHijriDay: number;
  knownCustomCycles?: string[];
  revenueOverrides?: Record<string, number>;
}): TrackMonthRevenueResult => {
  const {
    track,
    monthKey,
    activeCycleLabel,
    activeMonthKey,
    students,
    circles,
    tracks,
    studentSubscriptions,
    settings,
    defaultFee,
    todayHijriDay,
    knownCustomCycles = [],
    revenueOverrides
  } = params;

  const trackKey = resolveFinanceTrackKey(track);
  const { hijriYear, monthIndex } = parseHijriMonthKey(monthKey);
  const monthLabel = formatHijriMonthLabel(hijriYear, monthIndex);
  const isMishkat = isMishkatTrack(track);
  const isSaqaa = isSaqaaTrack(track);

  const trackStudentsRaw = (students || []).filter(s => {
    if (isMishkat) {
      if (isMishkatBatchArchivedStudent(s, circles, tracks, settings?.mishkatBatches)) return false;
    } else if (isStudentEffectivelyArchived(s, circles, tracks)) {
      return false;
    }
    return resolveStudentTrackId(s, circles) === track.id;
  });
  const trackStudents = deduplicateStudentsByName(trackStudentsRaw);

  const mishkatCfg = settings?.mishkatCycleConfig;
  const feeInfo = isMishkat
    ? resolveMishkatCycleFee(todayHijriDay, mishkatCfg, defaultFee)
    : resolveTrackSubscriptionFee(track, todayHijriDay, defaultFee);

  // Determine which cycle label matches this monthKey for live subscriptions
  let targetCycle = monthLabel;
  if (monthKey === activeMonthKey && isMishkat && mishkatCfg) {
    targetCycle = formatMishkatCycleLabel(mishkatCfg);
  } else if (monthKey === activeMonthKey && activeCycleLabel) {
    const activeResolvedKey = resolveCycleToMonthKey(activeCycleLabel, hijriYear, monthIndex);
    if (activeResolvedKey === monthKey) {
      targetCycle = activeCycleLabel;
    }
  } else if (isSaqaa && knownCustomCycles.length > 0) {
    const matchedCustom = knownCustomCycles.find(
      c => resolveCycleToMonthKey(c, hijriYear, monthIndex) === monthKey
    );
    if (matchedCustom) targetCycle = matchedCustom;
  }

  // Filter subscriptions belonging to this track (strict isolation!)
  const studentIdSet = new Set(trackStudents.map(s => s.id));
  const trackSubs = (studentSubscriptions || []).filter(sub => {
    if (!sub) return false;
    if (sub.trackId && sub.trackId === track.id) return true;
    return studentIdSet.has(sub.studentId);
  });

  // Primary: calculate live collected revenue for matching cycle
  const matchingCycleSubs = trackSubs.filter(sub => {
    if (!sub.cycleMonth) return monthKey === activeMonthKey;
    return resolveCycleToMonthKey(sub.cycleMonth, hijriYear, monthIndex) === monthKey;
  });

  let liveAmount = 0;
  if (matchingCycleSubs.length > 0) {
    const stStats = calculateSubscriptionStats(
      trackStudents,
      matchingCycleSubs,
      targetCycle,
      targetCycle,
      feeInfo.amount,
      {
        knownCustomCycles,
        fallbackHijriYear: hijriYear,
        getStudentDefaultFee: st =>
          isMishkat
            ? resolveMishkatCycleFee(st.joinDate || st.createdAt, mishkatCfg, defaultFee).amount
            : feeInfo.amount
      }
    );
    // Also include collected amounts from withdrawn students in that exact month if not in active trackStudents
    const activeIds = new Set(trackStudents.map(s => s.id));
    const withdrawnCollected = matchingCycleSubs.reduce((sum, sub) => {
      if (activeIds.has(sub.studentId)) return sum;
      if (sub.status === 'cancelled_before_start' || sub.status === 'exempt') return sum;
      return sum + (Number(sub.paidAmount) || 0);
    }, 0);
    liveAmount = Math.round((stStats.totalCollected + withdrawnCollected) * 100) / 100;
  }

  // Fallback to closed historical batches if no live subscriptions exist for this month
  let source: TrackMonthRevenueResult['source'] = liveAmount > 0 ? 'live_subscriptions' : 'none';
  if (liveAmount === 0 && monthKey !== activeMonthKey) {
    const batchList: MishkatBatchRecord[] = isMishkat
      ? settings?.mishkatBatches || []
      : isSaqaa
      ? settings?.saqaaBatches || []
      : [];
    const matchedBatches = batchList.filter(b => {
      const refText = `${b.name || ''} ${b.cycleLabel || ''} ${b.startDateHijri || ''}`;
      return resolveCycleToMonthKey(refText, hijriYear, monthIndex) === monthKey;
    });
    if (matchedBatches.length > 0) {
      const batchTotal = matchedBatches.reduce((sum, b) => {
        const val =
          b.financialOverrides?.totalCollected !== undefined
            ? Number(b.financialOverrides.totalCollected)
            : Number(b.financialSummary?.totalCollected || 0);
        return sum + (Number.isFinite(val) ? val : 0);
      }, 0);
      if (batchTotal > 0) {
        liveAmount = Math.round(batchTotal * 100) / 100;
        source = 'archived_batch';
      }
    }
  }

  const overrideVal = revenueOverrides?.[trackKey];
  const hasOverride = typeof overrideVal === 'number' && Number.isFinite(overrideVal) && overrideVal >= 0;

  return {
    trackId: track.id,
    trackKey,
    trackName: track.name,
    liveAmount,
    amount: hasOverride ? Math.round(overrideVal * 100) / 100 : liveAmount,
    source: hasOverride ? 'override' : source,
    studentsCount: trackStudents.length
  };
};

export interface FinanceTrackSummary {
  trackId: string;
  trackKey: string;
  trackName: string;
  revenue: number;
  liveRevenue: number;
  revenueSource: TrackMonthRevenueResult['source'];
  studentsCount: number;
  totalDeductions: number;
  net: number;
  ytdRevenue: number;
  ytdDeductions: number;
  ytdNet: number;
  byCategory: Record<FinanceBudgetCategory, number>;
}

export interface FinanceMonthYtdRow {
  monthKey: string;
  monthIndex: number;
  monthLabel: string;
  totalRevenue: number;
  totalDeductions: number;
  net: number;
  cumulativeNet: number;
  cumulativeRevenue: number;
  cumulativeDeductions: number;
  perTrack: Record<string, { revenue: number; deductions: number; net: number }>;
}

export const stripFinanceUndefinedDeep = <T,>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(item => stripFinanceUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v === undefined) return;
      out[k] = stripFinanceUndefinedDeep(v);
    });
    return out as T;
  }
  return value;
};

export const readLocalFinanceBudget = (): FinanceBudgetConfig | undefined => {
  try {
    if (typeof window === 'undefined') return undefined;
    const raw = window.localStorage.getItem(LOCAL_FINANCE_BUDGET_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.defaultLines)) {
      return parsed as FinanceBudgetConfig;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const writeLocalFinanceBudget = (config: FinanceBudgetConfig | undefined | null): void => {
  try {
    if (typeof window === 'undefined' || !config) return;
    window.localStorage.setItem(LOCAL_FINANCE_BUDGET_KEY, JSON.stringify(stripFinanceUndefinedDeep(config)));
  } catch {
    // ignore storage quota errors
  }
};

export const mergeFinanceBudgetConfig = (
  ...sources: Array<FinanceBudgetConfig | undefined | null>
): FinanceBudgetConfig | undefined => {
  const valid = sources.filter(
    (src): src is FinanceBudgetConfig => Boolean(src && typeof src === 'object')
  );
  if (valid.length === 0) return undefined;

  const parseTs = (iso?: string) => (iso ? Date.parse(iso) || 0 : 0);
  // Sort oldest -> newest so latest updateAt wins per month and for defaultLines
  const sorted = [...valid].sort((a, b) => parseTs(a.updatedAt) - parseTs(b.updatedAt));
  const newest = sorted[sorted.length - 1];

  const mergedMonths: Record<string, FinanceBudgetMonthEntry> = {};
  sorted.forEach(cfg => {
    const mMap = cfg.months || {};
    Object.entries(mMap).forEach(([monthKey, entry]) => {
      if (!entry || typeof entry !== 'object') return;
      const prev = mergedMonths[monthKey];
      if (!prev || parseTs(entry.updatedAt) >= parseTs(prev.updatedAt)) {
        mergedMonths[monthKey] = entry;
      }
    });
  });

  // For defaultLines, pick the newest config that has a non-empty defaultLines array
  let chosenDefaultLines: FinanceBudgetLine[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (Array.isArray(sorted[i].defaultLines) && sorted[i].defaultLines.length > 0) {
      chosenDefaultLines = sorted[i].defaultLines;
      break;
    }
  }

  return {
    defaultLines: chosenDefaultLines,
    months: mergedMonths,
    fiscalYear: newest.fiscalYear || 1448,
    updatedAt: newest.updatedAt || new Date().toISOString()
  };
};

export const formatSar = (value: number): string => {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US', { maximumFractionDigits: 2 });
};

export const csvEscapeCell = (value: string | number | undefined | null): string => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const downloadFinanceCsv = (filename: string, rows: Array<Array<string | number>>) => {
  const csvContent =
    '\uFEFF' + rows.map(row => row.map(cell => csvEscapeCell(cell)).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
