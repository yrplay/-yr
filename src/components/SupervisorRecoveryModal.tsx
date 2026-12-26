import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSignature,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';
import { Circle, InstitutionSettings, Track, User } from '../types';
import { scanSupervisorsForRecovery } from '../utils/staffRecovery';

interface SupervisorRecoveryModalProps {
  isOpen: boolean;
  users: User[];
  circles: Circle[];
  tracks: Track[];
  settings: InstitutionSettings;
  activeTrackId: string | null;
  activeTrackName: string;
  onClose: () => void;
  onApplyRecovery: (
    updates: Array<{
      userId: string;
      name: string;
      circleIds: string[];
      trackIds: string[];
      trackId: string;
    }>
  ) => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const SupervisorRecoveryModal: React.FC<SupervisorRecoveryModalProps> = ({
  isOpen,
  users,
  circles,
  tracks,
  settings,
  activeTrackId,
  activeTrackName,
  onClose,
  onApplyRecovery,
  showToast
}) => {
  const [isApplying, setIsApplying] = useState(false);
  const [selectedUnlinkedIds, setSelectedUnlinkedIds] = useState<string[]>([]);
  const [selectedAutoIds, setSelectedAutoIds] = useState<string[] | null>(null);

  const candidates = useMemo(
    () => scanSupervisorsForRecovery({ users, circles, tracks, settings }),
    [users, circles, tracks, settings]
  );

  const autoRecoverable = useMemo(
    () => candidates.filter(c => c.needsSync),
    [candidates]
  );
  const unlinkedOnly = useMemo(
    () => candidates.filter(c => !c.needsSync && c.isCompletelyUnlinked),
    [candidates]
  );

  const effectiveSelectedAutoSet = useMemo(() => {
    if (selectedAutoIds === null) {
      return new Set(autoRecoverable.map(c => c.user.id));
    }
    return new Set(selectedAutoIds);
  }, [selectedAutoIds, autoRecoverable]);

  if (!isOpen) return null;

  const toggleAuto = (id: string) => {
    const next = new Set(effectiveSelectedAutoSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedAutoIds(Array.from(next));
  };

  const toggleUnlinked = (id: string) => {
    setSelectedUnlinkedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const totalSelectedCount =
    autoRecoverable.filter(c => effectiveSelectedAutoSet.has(c.user.id)).length +
    unlinkedOnly.filter(c => selectedUnlinkedIds.includes(c.user.id)).length;

  const handleConfirm = async () => {
    if (totalSelectedCount === 0 || isApplying) return;

    const updates: Array<{
      userId: string;
      name: string;
      circleIds: string[];
      trackIds: string[];
      trackId: string;
    }> = [];

    for (const c of autoRecoverable) {
      if (!effectiveSelectedAutoSet.has(c.user.id)) continue;
      const mergedTrackIds = Array.from(new Set(c.mergedTrackIds));
      const nextTrackId = c.user.trackId || mergedTrackIds[0] || '';
      updates.push({
        userId: c.user.id,
        name: c.user.name,
        circleIds: c.mergedCircleIds,
        trackIds: mergedTrackIds,
        trackId: nextTrackId
      });
    }

    if (activeTrackId) {
      for (const c of unlinkedOnly) {
        if (!selectedUnlinkedIds.includes(c.user.id)) continue;
        updates.push({
          userId: c.user.id,
          name: c.user.name,
          circleIds: c.mergedCircleIds,
          trackIds: [activeTrackId],
          trackId: activeTrackId
        });
      }
    }

    if (updates.length === 0) {
      showToast('لم يتم اختيار أي مشرفة لإعادة الربط', 'info');
      return;
    }

    setIsApplying(true);
    try {
      await onApplyRecovery(updates);
      showToast(
        `تمت استعادة وإعادة ربط ${updates.length} مشرفة بنجاح دون المساس بالعقود أو الملاحظات ✅`,
        'success'
      );
      setSelectedUnlinkedIds([]);
      setSelectedAutoIds(null);
      onClose();
    } catch {
      showToast('تعذرت استعادة الربط، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supervisor-recovery-title"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl max-w-2xl w-full border border-[#E8DFD8] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#FCFAF8] border-b border-[#E8DFD8] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="supervisor-recovery-title"
                className="text-base sm:text-lg font-bold text-stone-900 font-quran"
              >
                استعادة / إعادة ربط المشرفات
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                فحص آمن لسجلات المشرفات والحلقات النشطة والمؤرشفة والعقود لإعادة ربط أي مسار أو حلقة مفقودة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {/* Non-destructive safety guarantee */}
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <span className="font-bold">فحص واستعادة آمنة بدون حذف: </span>
              لن تُحذف أي سجلات، ولن تُعدَّل أو تُمس العقود الموقّعة أو الملاحظات الإدارية أو الرموز السرية أو الصلاحيات.
            </div>
          </div>

          {autoRecoverable.length === 0 && unlinkedOnly.length === 0 ? (
            <div className="py-10 text-center space-y-2.5 bg-[#FCFAF8] rounded-2xl border border-[#EFE8E2]">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-stone-900">
                جميع سجلات المشرفات مرتبطة بشكل سليم
              </div>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                لم يتم العثور على أي مشرفة مفقودة الربط أو غير متزامنة بين الحلقات والمسارات والعقود.
              </p>
            </div>
          ) : (
            <>
              {/* Auto-detected links to recover */}
              {autoRecoverable.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-[#7B3F30]">
                    مشرفات تم رصد روابط مفقودة لهن ({autoRecoverable.length}):
                  </div>
                  <div className="space-y-2">
                    {autoRecoverable.map(c => {
                      const checked = effectiveSelectedAutoSet.has(c.user.id);
                      return (
                        <label
                          key={c.user.id}
                          className={`block p-3.5 rounded-2xl border transition cursor-pointer ${
                            checked
                              ? 'bg-[#FCFAF8] border-[#8E5364]'
                              : 'bg-white border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAuto(c.user.id)}
                              className="w-4 h-4 mt-0.5 accent-[#8E5364] shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs sm:text-sm font-bold text-stone-900">
                                  {c.user.name}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {c.hasSignedContract && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                      <FileSignature className="w-3 h-3" />
                                      <span>عقد موقّع محفوظ</span>
                                    </span>
                                  )}
                                  {c.hasPrivateNotes && (
                                    <span className="px-2 py-0.5 rounded-lg bg-stone-100 text-stone-700 border border-stone-200 text-[10px] font-bold">
                                      ملاحظات محفوظة
                                    </span>
                                  )}
                                </div>
                              </div>

                              <ul className="space-y-0.5 text-[11px] text-stone-600 list-disc list-inside">
                                {c.reasons.map((reason, idx) => (
                                  <li key={idx}>{reason}</li>
                                ))}
                              </ul>

                              {c.recoveredTrackNames.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {c.recoveredTrackNames.map(tn => (
                                    <span
                                      key={tn}
                                      className="px-2 py-0.5 rounded-md bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] text-[10px] font-bold"
                                    >
                                      المسار: {tn}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Unlinked supervisors available for explicit manual re-linking */}
              {unlinkedOnly.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      مشرفات بدون أي ربط بحلقة أو مسار حالياً ({unlinkedOnly.length}):
                    </span>
                  </div>
                  {activeTrackId ? (
                    <p className="text-[11px] text-stone-500">
                      اختاري من ترغبين بإعادة إظهارها وربطها بالمسار الحالي (<strong>{activeTrackName}</strong>) دون تعديل عقودها أو ملاحظاتها.
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-700">
                      حددي مساراً محدداً أولاً (مشكاة الغيم أو سقاء الغيم) إذا رغبتِ في إعادة ربط إحداهن به مباشرة.
                    </p>
                  )}

                  <div className="space-y-2">
                    {unlinkedOnly.map(c => {
                      const checked = selectedUnlinkedIds.includes(c.user.id);
                      return (
                        <label
                          key={c.user.id}
                          className={`block p-3 rounded-2xl border transition ${
                            activeTrackId ? 'cursor-pointer' : 'opacity-75'
                          } ${
                            checked
                              ? 'bg-amber-50/70 border-amber-400'
                              : 'bg-white border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              {activeTrackId && (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleUnlinked(c.user.id)}
                                  className="w-4 h-4 accent-[#9A5643] shrink-0"
                                />
                              )}
                              <div>
                                <div className="text-xs font-bold text-stone-900">{c.user.name}</div>
                                <div className="text-[10px] text-stone-500">
                                  {c.user.email || 'بدون بريد مسجل'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {c.hasSignedContract && (
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  عقد موقّع
                                </span>
                              )}
                              {activeTrackId && (
                                <span className="px-2 py-0.5 rounded-lg bg-[#FAF6F2] text-[#7B3F30] border border-[#E2D5CC] text-[10px] font-bold">
                                  ربط بـ {activeTrackName}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 bg-[#FCFAF8] border-t border-[#E8DFD8] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 transition cursor-pointer"
          >
            إغلاق
          </button>

          {(autoRecoverable.length > 0 || (unlinkedOnly.length > 0 && activeTrackId)) && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={totalSelectedCount === 0 || isApplying}
              className="px-5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isApplying ? 'animate-spin' : ''}`} />
              <span>
                {isApplying
                  ? 'جاري الاستعادة...'
                  : `تنفيذ الاستعادة وإعادة الربط (${totalSelectedCount})`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
