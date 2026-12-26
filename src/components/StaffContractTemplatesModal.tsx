import React, { useEffect, useRef, useState } from 'react';
import { AlignRight, Eye, FileText, ListChecks, RotateCcw, Save, X } from 'lucide-react';
import { ContractClausesEditor } from './ContractClausesEditor';
import {
  InstitutionSettings,
  StaffContractTemplate,
  StaffContractTemplateKey,
  User
} from '../types';
import {
  ALL_CONTRACT_TEMPLATE_KEYS,
  CONTRACT_PLACEHOLDERS,
  CONTRACT_TEMPLATE_META,
  DEFAULT_CONTRACT_TEMPLATES,
  getEffectiveTemplate,
  renderContractBody,
  resolveAdminDisplayName
} from '../utils/staffContracts';
import { formatHijriDate } from '../utils/hijriDate';

interface StaffContractTemplatesModalProps {
  isOpen: boolean;
  initialKey?: StaffContractTemplateKey;
  settings: InstitutionSettings;
  currentUser: User | null;
  onClose: () => void;
  onSaveTemplate: (template: StaffContractTemplate) => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const StaffContractTemplatesModal: React.FC<StaffContractTemplatesModalProps> = ({
  isOpen,
  initialKey = 'mishkat_supervisor',
  settings,
  currentUser,
  onClose,
  onSaveTemplate,
  showToast
}) => {
  const [activeKey, setActiveKey] = useState<StaffContractTemplateKey>(initialKey);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [viewMode, setViewMode] = useState<'clauses' | 'raw' | 'preview'>('clauses');
  const [isSaving, setIsSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveKey(initialKey);
  }, [isOpen, initialKey]);

  useEffect(() => {
    if (!isOpen) return;
    const tpl = getEffectiveTemplate(activeKey, settings);
    setTitle(tpl.title);
    setBody(tpl.body);
  }, [isOpen, activeKey, settings?.staffContractTemplates]);

  if (!isOpen) return null;

  const activeMeta = CONTRACT_TEMPLATE_META[activeKey];
  const adminName = resolveAdminDisplayName(settings);
  const previewText = renderContractBody(body, {
    adminName,
    staffName: 'أ. سارة العتيبي (معاينة)',
    trackName: activeMeta.trackLabel,
    startDate: '1 رجب 1448 هـ',
    endDate: '30 شعبان 1448 هـ',
    signDate: formatHijriDate(new Date())
  });

  const handleInsertPlaceholder = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody(prev => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`;
    setBody(next);
    setTimeout(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    }, 0);
  };

  const handleResetDefault = () => {
    const def = DEFAULT_CONTRACT_TEMPLATES[activeKey];
    setTitle(def.title);
    setBody(def.body);
    showToast('تمت استعادة النص الافتراضي للقالب — اضغطي حفظ لاعتماده سحابياً', 'info');
  };

  const handleSave = async () => {
    const cleanTitle = title.trim() || activeMeta.defaultTitle;
    const cleanBody = body.trim();
    if (!cleanBody) {
      showToast('لا يمكن حفظ قالب فارغ، يرجى إدخال بنود العقد والتعهد', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const updated: StaffContractTemplate = {
        id: `tpl-${activeKey.replace('_', '-')}`,
        key: activeKey,
        trackKey: activeMeta.trackKey,
        roleKey: activeMeta.roleKey,
        title: cleanTitle,
        body: cleanBody,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || adminName
      };
      await onSaveTemplate(updated);
      showToast(`تم حفظ قالب «${cleanTitle}» في السحابة بنجاح`, 'success');
    } catch {
      showToast('تعذر حفظ القالب، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contract-templates-modal-title"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full border border-[#E8DFD8] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#FCFAF8] border-b border-[#E8DFD8] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="contract-templates-modal-title"
                className="text-base sm:text-lg font-bold text-stone-900 font-quran"
              >
                إدارة قوالب العقود والتعهدات
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                تحرير القوالب الأربعة المعتمدة لمشرفات ومعلمات مشكاة الغيم وسقاء الغيم مع تعبئة تلقائية للبيانات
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

        {/* Template Selector Tabs */}
        <div className="px-5 sm:px-6 pt-4 pb-2 border-b border-stone-100 bg-white shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 p-1 bg-[#FAF6F2] rounded-2xl border border-[#E8DFD8]">
            {ALL_CONTRACT_TEMPLATE_KEYS.map(key => {
              const meta = CONTRACT_TEMPLATE_META[key];
              const isSelected = activeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveKey(key)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-[#8E5364] text-white shadow-2xs'
                      : 'text-stone-700 hover:bg-white/80'
                  }`}
                >
                  {meta.shortTabLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                عنوان العقد الرسمي:
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFCEBF] bg-[#FCFAF8] focus:bg-white text-xs sm:text-sm font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefault}
                className="px-3.5 py-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                title="استعادة النص الافتراضي لهذا القالب"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>النص الافتراضي</span>
              </button>
            </div>
          </div>

          {/* Mode Toggle: Clauses Editor / Full Text / Preview */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#FAF6F2] border border-[#E8DFD8]">
              <button
                type="button"
                onClick={() => setViewMode('clauses')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'clauses'
                    ? 'bg-[#8E5364] text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/80'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>البنود والتعديل السريع</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'raw'
                    ? 'bg-[#8E5364] text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/80'
                }`}
              >
                <AlignRight className="w-3.5 h-3.5" />
                <span>النص الكامل</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'bg-[#2D5A43] text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-white/80'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>معاينة بعد التعبئة</span>
              </button>
            </div>

            {viewMode === 'clauses' && (
              <span className="text-[11px] text-stone-500">
                عدّلي أو احذفي أي بند مباشرةً بأيقونات التعديل والحذف، وأضيفي بنوداً جديدة
              </span>
            )}
          </div>

          {viewMode === 'clauses' ? (
            <ContractClausesEditor
              body={body}
              onChangeBody={setBody}
              variant="editor"
              canEdit={true}
              showPlaceholders={true}
            />
          ) : viewMode === 'raw' ? (
            <>
              {/* Placeholder Insert Buttons */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-stone-600">
                  المتغيرات التلقائية (انقري لإدراجها داخل النص):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CONTRACT_PLACEHOLDERS.map(item => (
                    <button
                      key={item.token}
                      type="button"
                      onClick={() => handleInsertPlaceholder(item.token)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#FAF6F2] hover:bg-[#EFE3DA] border border-[#E2D5CC] text-[11px] text-[#7B3F30] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      title={`إدراج ${item.label}`}
                    >
                      <span>{item.label}</span>
                      <span className="font-mono text-[10px] text-stone-500" dir="ltr">
                        {item.token}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  نص العقد والمهام والإقرار:
                </label>
                <textarea
                  ref={textareaRef}
                  rows={14}
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  className="w-full px-4 py-3.5 rounded-2xl border border-[#DFCEBF] bg-white text-xs sm:text-sm text-stone-800 leading-8 focus:outline-none focus:ring-2 focus:ring-[#8E5364] resize-y"
                />
              </div>
            </>
          ) : (
            <div className="p-6 rounded-2xl bg-[#FCFAF8] border border-[#E2D5CC] space-y-4">
              <div className="text-center border-b border-[#E8DFD8] pb-3">
                <div className="text-xs font-semibold text-[#9A5643]">مقرأة غيث الغيم · {activeMeta.trackLabel}</div>
                <h4 className="text-lg font-bold text-stone-900 font-quran mt-1">{title}</h4>
              </div>
              <div className="whitespace-pre-line text-xs sm:text-sm text-stone-800 leading-8">
                {previewText}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 bg-[#FCFAF8] border-t border-[#E8DFD8] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-stone-500">
            يتم حفظ كل قالب في السحابة وتطبيقه تلقائياً على العقود الجديدة غير المعدّلة يدوياً.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 transition cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ القالب في السحابة'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
